// Booking Engine — Remboursements (2026-09). Point d'entrée UNIQUE pour tout
// remboursement, automatique ou manuel — même principe que
// server/services/bookingActionService.js (Phase 1) : dashboard, annulation
// automatique et résolution de litige appellent tous cette même fonction,
// jamais une logique dupliquée.
import Payment from "../../models/Payment.js";
import Notification from "../../models/Notification.js";
import logger from "../../utils/logger.js";
import * as stripeProvider from "./providers/stripeProvider.js";
import * as waveProvider from "./providers/waveProvider.js";
import { encaissementPourTiersOuvert } from "../../config/featureFlags.js";
import { validateDocumentDataUri } from "../../utils/imageValidation.js";
import { uploadDocument, FOLDERS } from "../../config/imagekit.js";
import { versDeviseReglement, arrondiDevise } from "./montants.js";
import { formaterMontant } from "../../utils/montantLocal.js";

/**
 * Devise et taux de la transaction d'une réservation : ceux de son
 * encaissement le plus récent (tous ses paiements sont dans la devise de
 * l'annonce). { devise: "USD", taux: null } si aucun taux n'a été gardé.
 */
export function deviseTransactionDe(paiements) {
  const p = (paiements || []).find((x) => x?.reglement?.taux && x?.reglement?.devise);
  return p ? { devise: String(p.reglement.devise).toUpperCase(), taux: p.reglement.taux } : { devise: "USD", taux: null };
}

/** Montant interne (USD) écrit dans la devise de la transaction. */
export const montantTransaction = (usd, tx) =>
  tx?.taux ? formaterMontant(Number(usd || 0) * tx.taux, tx.devise) : formaterMontant(usd, "USD");

// Import dynamique pour éviter un cycle (paymentController.js pourrait un
// jour appeler ce service directement) — même pattern que
// bookingActionService.js.
async function getPaymentController() {
  return import("../../controllers/paymentController.js");
}

// method → { provider, supportsPartial }. Tout ce qui n'apparaît pas ici
// (orange_money, cash, mtn, moov, virement, paypal, applepay, test) reste
// toujours manuel — aucune API stable/vérifiable disponible pour ces
// méthodes (voir orangeMoneyProvider.js, qui documente lui-même que le
// contrat varie par pays et n'a jamais pu être testé).
const AUTOMATIC_PROVIDERS = {
  card: { provider: stripeProvider, supportsPartial: true },
  wave: { provider: waveProvider,   supportsPartial: false },
};

/**
 * Rembourse (total ou partiel) un Payment déjà réglé.
 * @param {string} paymentId
 * @param {number} [amount] - montant à rembourser (USD) ; par défaut, tout le solde restant.
 * @param {string} [reason]
 * @param {string} [actorId] - utilisateur à l'origine du remboursement (admin, ou null si automatique).
 * @param {"SYSTEM"|"ADMIN"|"PARTNER"|"CLIENT"} [actorType]
 * @returns {{ ok: boolean, automatic?: boolean, payment?: object, message?: string }}
 */
const MAX_PREUVE_OCTETS = 8 * 1024 * 1024;

// preuve = { reference, effectueLe?, nom?, fichier? (data URI image/PDF) } —
// null si absente, { erreur } si invalide.
async function preparerPreuve(preuve, paymentId) {
  if (!preuve) return null;
  const reference = String(preuve.reference || "").trim();
  if (!reference) return null;
  if (reference.length > 120) return { erreur: "Référence trop longue (120 caractères au plus)." };
  let effectueLe = new Date();
  if (preuve.effectueLe) {
    effectueLe = new Date(preuve.effectueLe);
    if (Number.isNaN(effectueLe.getTime()) || effectueLe > new Date()) return { erreur: "Date du remboursement invalide (elle ne peut pas être dans le futur)." };
  }
  let fichier = null;
  if (preuve.fichier) {
    const check = validateDocumentDataUri(preuve.fichier, MAX_PREUVE_OCTETS);
    if (!check.ok) return { erreur: check.message };
    const envoi = await uploadDocument(preuve.fichier, `${FOLDERS.docs}/remboursements`, `remboursement_${String(paymentId).slice(-8)}_${Date.now()}`);
    if (!envoi?.url) return { erreur: "Dépôt du justificatif indisponible pour le moment : réessayez, ou enregistrez la référence seule." };
    fichier = { nom: String(preuve.nom || "Justificatif de remboursement").trim().slice(0, 200), url: envoi.url, type: check.detectedType || null };
  }
  return { reference, effectueLe, fichier };
}

export async function refundPayment({ paymentId, amount, reason, actorId = null, actorType = "SYSTEM", preuve = null }) {
  if (!paymentId) return { ok: false, message: "Aucun paiement associé." };
  // Aucune décision AUTOMATIQUE de remboursement tant que l'encaissement pour
  // compte de tiers est fermé (exploitant, 2026-10-31) : une annulation par le
  // client ou le partenaire ne rembourse plus d'elle-même ; elle signale le cas
  // (refund_needed) et l'équipe décide (refundPaymentAdmin, acteur ADMIN). Le
  // paiement n'est pas touché.
  if (actorType !== "ADMIN" && !encaissementPourTiersOuvert()) {
    return { ok: false, decisionRequise: true, message: "Remboursement à décider par l'équipe VIT AUTO." };
  }

  const payment = await Payment.findById(paymentId);
  if (!payment) return { ok: false, message: "Paiement introuvable." };
  // Un règlement tardif d'une tentative abandonnée (encaissementTardif) est de
  // l'argent réellement reçu : il se rembourse comme un paiement confirmé.
  const encaisse = ["completed", "partially_refunded"].includes(payment.status)
    || (payment.status === "expired" && !!payment.encaissementTardif?.recuLe);
  if (!encaisse) {
    return { ok: false, message: `Statut actuel du paiement ("${payment.status}") — remboursement impossible.` };
  }

  const alreadyRefunded = payment.refundedAmount || 0;
  const remaining = Math.round((payment.amount - alreadyRefunded) * 100) / 100;
  if (remaining <= 0) {
    return { ok: false, message: "Ce paiement est déjà intégralement remboursé." };
  }
  let refundAmount = amount != null ? Math.min(Number(amount), remaining) : remaining;
  if (!(refundAmount > 0)) return { ok: false, message: "Montant de remboursement invalide." };

  // Encaissé par PayDunya : pas de remboursement par API, l'admin rembourse
  // depuis son espace marchand (mode manuel ci-dessous).
  const gatewayConfig = payment.fournisseur === "paydunya" ? null : AUTOMATIC_PROVIDERS[payment.method];
  // Un remboursement partiel demandé sur une méthode qui ne le supporte pas
  // (Wave) retombe en manuel plutôt que de rembourser plus que ce qui a été
  // demandé — jamais de décision financière silencieuse à la place de l'admin.
  const canAutomate = gatewayConfig
    && gatewayConfig.provider.isConfigured()
    && (gatewayConfig.supportsPartial || refundAmount >= remaining);

  // Preuve d'un remboursement manuel (2026-11-01) : sans la référence de
  // l'opération réellement effectuée hors plateforme, rien n'est enregistré —
  // le paiement n'est jamais marqué remboursé sur la seule foi d'un clic.
  const preuveManuelle = await preparerPreuve(preuve, paymentId);
  if (preuveManuelle?.erreur) return { ok: false, message: preuveManuelle.erreur };

  let automatic = false;
  let referenceAuto = null;
  let statutPrestataire = "effectue";
  if (canAutomate) {
    try {
      const r = await gatewayConfig.provider.refund({ payment, amount: refundAmount });
      // Statut annoncé par le prestataire (2026-11-28) : refusé tout de suite =
      // rien n'est enregistré ; en attente = enregistré « en_attente », confirmé
      // ou annulé ensuite par son webhook (appliquerStatutRemboursement).
      const st = String(r?.statut || "succeeded").toLowerCase();
      if (["failed", "canceled", "cancelled"].includes(st)) {
        return { ok: false, message: "Le prestataire a refusé le remboursement : rien n'a été remboursé ni enregistré." };
      }
      if (st !== "succeeded") statutPrestataire = "en_attente";
      referenceAuto = r?.providerRefundId || null;
      automatic = true;
    } catch (err) {
      logger.error("[refundService] Échec remboursement fournisseur", { paymentId, method: payment.method, error: err.message });
      // Échec réseau/API : rien n'a été remboursé. On ne bascule en manuel que
      // si l'admin fournit la preuve d'un remboursement fait par lui-même.
      if (!preuveManuelle) {
        return { ok: false, preuveRequise: true, message: "Le remboursement automatique a échoué : rien n'a été remboursé ni enregistré. Remboursez hors plateforme puis enregistrez la référence de l'opération." };
      }
    }
  }
  if (!automatic && !preuveManuelle) {
    return { ok: false, preuveRequise: true, message: "Remboursement manuel : indiquez la référence de l'opération effectuée (virement, reçu mobile money…). Rien n'a été enregistré." };
  }

  const newRefundedAmount = Math.round((alreadyRefunded + refundAmount) * 100) / 100;
  const newStatus = statutApresRemboursement(payment.amount, newRefundedAmount);
  const trace = automatic
    ? { montant: refundAmount, mode: "automatique", reference: referenceAuto || `${payment.method}-${Date.now()}`, effectueLe: new Date(), enregistrePar: actorId, motif: reason || null, statut: statutPrestataire }
    : { montant: refundAmount, mode: "manuel", reference: preuveManuelle.reference, preuve: preuveManuelle.fichier || undefined, effectueLe: preuveManuelle.effectueLe, enregistrePar: actorId, motif: reason || null };

  // Concurrence optimiste : le filtre inclut le montant déjà remboursé lu en
  // tête de fonction — si un autre remboursement s'est glissé entre-temps
  // (autre onglet admin, double-clic), cette écriture échoue proprement au
  // lieu d'écraser silencieusement le montant réel remboursé.
  const updated = await Payment.findOneAndUpdate(
    { _id: paymentId, refundedAmount: alreadyRefunded },
    {
      $set: { status: newStatus, refundedAmount: newRefundedAmount, refundedAt: trace.effectueLe, refundReason: reason || payment.refundReason || null },
      $push: { remboursements: trace },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!updated) {
    return { ok: false, message: "Ce paiement vient d'être modifié par une autre action — réessayez." };
  }

  logger.info("[refundService] Remboursement enregistré", { paymentId, amount: refundAmount, automatic, actorType, actorId });

  // Notification client — réutilise le type "refund_processed", déjà déclaré
  // dans Notification.js mais jamais utilisé jusqu'ici.
  const { resolvePaymentTarget } = await getPaymentController();
  const { doc } = await resolvePaymentTarget(updated);
  const clientId = doc?.client;
  if (clientId) {
    const enAttente = trace.statut === "en_attente";
    const titre = enAttente ? "💸 Remboursement en cours" : "💸 Remboursement effectué";
    // Montant remboursé (USD interne) écrit dans la devise de l'encaissement,
    // au taux de l'encaissement (03/12) ; en USD si ce taux n'a pas été gardé.
    const montantRendu = payment.reglement?.taux && payment.reglement?.devise
      ? formaterMontant(versDeviseReglement(payment, refundAmount), payment.reglement.devise)
      : formaterMontant(refundAmount, "USD");
    const message = enAttente
      ? `Votre remboursement de ${montantRendu} est en cours de traitement par le prestataire de paiement.`
      : automatic
      ? `Votre remboursement de ${montantRendu} a été traité.`
      : `Votre remboursement de ${montantRendu} a été effectué par notre équipe (référence ${trace.reference}).`;
    const notifDoc = await Notification.create({ user: clientId, type: "refund_processed", titre, message, lien: "/dashboard" }).catch(() => null);
    if (notifDoc && global._io) {
      global._io.to(`user_${clientId}`).emit("notification_new", {
        _id: notifDoc._id, type: "refund_processed", titre, message, lien: "/dashboard", lu: false, createdAt: notifDoc.createdAt,
      });
    }
  }

  return { ok: true, automatic, payment: updated };
}

// `sansRemboursement` : statut d'un paiement dont plus rien n'est remboursé —
// « expired » pour un règlement tardif d'une tentative abandonnée.
function statutApresRemboursement(montant, rembourse, sansRemboursement = "completed") {
  if (rembourse <= 0) return sansRemboursement;
  return rembourse >= montant ? "refunded" : "partially_refunded";
}

/**
 * Applique le statut final d'un remboursement annoncé par le prestataire
 * (webhook refund.updated de Stripe) — 2026-11-28.
 * - réussi : la trace passe de « en_attente » à « effectue » ;
 * - échoué / annulé : la trace passe à « echoue », son montant est retiré de
 *   refundedAmount et l'équipe est alertée (le client n'a rien reçu).
 * Idempotent : un statut déjà appliqué n'est pas réappliqué.
 * @returns {"rembourse"|"remboursement_echoue"|"ignore"}
 */
export async function appliquerStatutRemboursement({ providerRefundId, statut }) {
  if (!providerRefundId) return "ignore";
  const st = String(statut || "").toLowerCase();

  if (st === "succeeded") {
    const r = await Payment.updateOne(
      { remboursements: { $elemMatch: { reference: providerRefundId, statut: "en_attente" } } },
      { $set: { "remboursements.$.statut": "effectue" } },
    );
    return r.modifiedCount ? "rembourse" : "ignore";
  }
  if (!["failed", "canceled", "cancelled"].includes(st)) return "en_attente";

  const payment = await Payment.findOne({ "remboursements.reference": providerRefundId });
  const trace = payment?.remboursements?.find((t) => t.reference === providerRefundId);
  if (!payment || !trace || trace.statut === "echoue") return "ignore";

  const restant = Math.max(Math.round(((payment.refundedAmount || 0) - trace.montant) * 100) / 100, 0);
  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, refundedAmount: payment.refundedAmount, remboursements: { $elemMatch: { reference: providerRefundId, statut: { $ne: "echoue" } } } },
    { $set: { "remboursements.$.statut": "echoue", refundedAmount: restant, status: statutApresRemboursement(payment.amount, restant, payment.encaissementTardif?.recuLe ? "expired" : "completed") } },
    { returnDocument: "after" },
  );
  if (!updated) throw new Error("Paiement modifié pendant la mise à jour du remboursement — renvoi du prestataire attendu.");

  logger.warn("[refundService] Remboursement refusé par le prestataire", { paymentId: payment._id.toString(), providerRefundId, montant: trace.montant });
  const { notifyAdmins } = await import("../../utils/notifyAdmins.js");
  notifyAdmins("warning", "Remboursement refusé par le prestataire",
    `Paiement ${payment._id} : le remboursement ${providerRefundId} (${trace.montant} ${payment.devise || "USD"}) a échoué chez le prestataire. Le client n'a rien reçu : à reprendre.`,
    "/admin?tab=paiements").catch(() => {});
  return "remboursement_echoue";
}

/**
 * Étape 3 — exécution, après DÉCISION de l'équipe (lot 8, 2026-11-28) :
 * rembourse `montant` (USD) sur les paiements confirmés d'une réservation, du
 * plus récent au plus ancien (solde avant acompte). Chaque paiement passe par
 * refundPayment (automatique si le prestataire le permet, sinon preuve).
 * @returns {{ ok, rembourse, details[], message? }}
 */
export async function rembourserReservation({ bookingId, montant, devise = null, reason, actorId, preuve = null }) {
  const { default: Booking } = await import("../../models/Booking.js");
  const booking = await Booking.findById(bookingId);
  if (!booking) return { ok: false, message: "Réservation introuvable." };
  const paiements = await Payment.find({ booking: booking._id, status: { $in: ["completed", "partially_refunded"] } }).sort({ createdAt: -1 });
  // Montant saisi dans la devise de la transaction (exploitant, 2026-12-03 :
  // « un client marocain se fait rembourser dans sa devise »), ramené à
  // l'unité interne au taux de l'encaissement. Sans arrondi intermédiaire :
  // le prestataire rend ainsi exactement le montant saisi.
  const tx = deviseTransactionDe(paiements);
  let voulu;
  if (montant != null && devise && String(devise).toUpperCase() === tx.devise && tx.taux) {
    const local = Number(montant);
    const disponibleLocal = paiements.reduce((s, p) => s + versDeviseReglement(p, p.amount - (p.refundedAmount || 0)), 0);
    if (local > arrondiDevise(disponibleLocal, tx.devise) + 1e-9) return { ok: false, message: `Au plus ${formaterMontant(disponibleLocal, tx.devise)} peuvent être remboursés sur cette réservation.` };
    voulu = Math.abs(local - disponibleLocal) < 0.005
      ? Math.round(paiements.reduce((s, p) => s + p.amount - (p.refundedAmount || 0), 0) * 100) / 100
      : local / tx.taux;
  } else if (montant != null && devise && String(devise).toUpperCase() !== "USD") {
    return { ok: false, message: `Montant à saisir en ${tx.devise}, la devise de la transaction.` };
  } else {
    voulu = Math.round(Number(montant ?? booking.remboursementPropose?.montant) * 100) / 100;
  }
  if (!(voulu > 0)) return { ok: false, message: "Montant de remboursement à fixer (aucune proposition chiffrée)." };
  if (booking.remboursementPropose?.executeLe) return { ok: false, message: "La décision de remboursement de cette réservation est déjà prise." };
  const dejaFait = Number(booking.remboursementPropose?.montantExecute || 0);

  const disponible = Math.round(paiements.reduce((s, p) => s + p.amount - (p.refundedAmount || 0), 0) * 100) / 100;
  if (voulu > disponible + 1e-9) return { ok: false, message: `Au plus ${montantTransaction(disponible, tx)} peuvent être remboursés sur cette réservation.` };

  let reste = voulu;
  const details = [];
  for (const p of paiements) {
    if (reste <= 0) break;
    const part = Math.min(Math.round((p.amount - (p.refundedAmount || 0)) * 100) / 100, reste);
    if (!(part > 0)) continue;
    const r = await refundPayment({ paymentId: p._id, amount: part, reason, actorId, actorType: "ADMIN", preuve });
    details.push({ paymentId: p._id, nature: p.nature, montant: part, ok: r.ok, automatic: r.automatic, message: r.message });
    if (!r.ok) {
      const fait = Math.round((voulu - reste) * 100) / 100;
      // Exécution interrompue : ce qui est déjà parti est consigné, la
      // proposition reste ouverte pour le reste (aucun double remboursement).
      if (fait > 0) await Booking.updateOne({ _id: booking._id }, { $set: { "remboursementPropose.montantExecute": Math.round((dejaFait + fait) * 100) / 100 } });
      return { ok: false, rembourse: fait, details, message: r.message, preuveRequise: r.preuveRequise };
    }
    reste = Math.round((reste - part) * 100) / 100;
  }
  await Booking.updateOne({ _id: booking._id }, { $set: {
    "remboursementPropose.executeLe": new Date(),
    "remboursementPropose.decision": "rembourse",
    "remboursementPropose.montantExecute": Math.round((dejaFait + voulu) * 100) / 100,
    "remboursementPropose.motifDecision": reason ? String(reason).slice(0, 500) : null,
    "remboursementPropose.decidePar": actorId || null,
  } });
  return { ok: true, rembourse: voulu, details };
}

/**
 * Décision « aucun remboursement » (lot 7) : la proposition est close sans
 * mouvement d'argent, avec un motif obligatoire (politique à 0 %, prestation
 * consommée, accord amiable déjà réglé hors plateforme…).
 */
export async function classerSansRemboursement({ bookingId, motif, actorId }) {
  const { default: Booking } = await import("../../models/Booking.js");
  const texte = String(motif || "").trim();
  if (texte.length < 5) return { ok: false, message: "Indiquez le motif de la décision (5 caractères au moins)." };
  const r = await Booking.updateOne(
    { _id: bookingId, "remboursementPropose.regle": { $gt: 0 }, "remboursementPropose.executeLe": null },
    { $set: {
      "remboursementPropose.executeLe": new Date(),
      "remboursementPropose.decision": "aucun",
      "remboursementPropose.motifDecision": texte.slice(0, 500),
      "remboursementPropose.decidePar": actorId || null,
    } },
  );
  if (!r.matchedCount) return { ok: false, message: "Aucune proposition de remboursement en attente pour cette réservation." };
  return { ok: true };
}
