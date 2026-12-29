import { paiementsOuverts, PAYMENTS_DISABLED_MESSAGE, encaissementPourTiersOuvert, ENCAISSEMENT_TIERS_MESSAGE } from "../config/featureFlags.js";
import { noterEvenementSecurite } from "../utils/journalSecurite.js";
import crypto from "crypto";
import logger from "../utils/logger.js";
import Payment from "../models/Payment.js";
import Booking from "../models/Booking.js";
import ServiceRequest from "../models/ServiceRequest.js";
import InsuranceRequest from "../models/InsuranceRequest.js";
import IETransaction from "../models/IETransaction.js";
import Notification from "../models/Notification.js";
import AuditLog from "../models/AuditLog.js";
import { initiateCheckout, stripeProvider, waveProvider, orangeMoneyProvider, paydunyaProvider, methodeDisponible, simulationAutorisee, abandonnerCheckout, fournisseurEffectif, fournisseurActivePourPays } from "../services/payment/gateway.js";
import { traiterUneFois } from "../services/payment/journalEvenements.js";
import { ecartMontant, toStripeAmount, montantEntier, montantARegler, deviseARegler, arrondiDevise } from "../services/payment/montants.js";
import { etatReglement, montantPourNature } from "../services/payment/reglement.js";
import { deviseAnnonce, calculerReglement, DevisError } from "../services/payment/devises.js";
import { resumeModalites } from "../services/payment/modalites.js";
import { getConfig } from "../services/pricingEngine.js";
import { completeIEEscrowPayment } from "./ieTransactionController.js";
import { dispatch } from "../queue/index.js";
import { captureException } from "../config/sentry.js";
import { isMalformedObjectId } from "../utils/objectId.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { signedDocumentUrl } from "../config/imagekit.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { usdEnDevise } from "../utils/montantLocal.js";
// Trace un changement d'état financier (webhook fournisseur ou simulation
// sandbox) — ces événements n'ont pas de req.user (appels serveur-à-serveur),
// donc on log directement plutôt que via logAction(req, ...). Ne doit jamais
// bloquer le webhook si l'écriture échoue.
async function logPaymentEvent(action, payment, source) {
  try {
    await AuditLog.create({
      userId: null,
      userRole: "system",
      action,
      resource: "Payment",
      resourceId: payment._id?.toString?.() ?? null,
      changes: { after: { status: payment.status, amount: payment.amount, method: payment.method, source } },
      success: true,
    });
  } catch (err) {
    logger.error("logPaymentEvent:", err.message);
  }
}

// Moyens de paiement disponibles au choix du client pour les services
// domestiques (location/vente/essai/chauffeur/assurance/services) — carte,
// espèces et mobile money international. Espèces exclu volontairement du
// flux Import/Export (achat international, voir ieTransactionController.js/
// IETransactionTracking.jsx — virement/mobile_money/crypto/lc uniquement, pas
// de remise en main propre possible pour un container à l'international).
const ALLOWED_METHODS = ["card", "cash", "orange_money", "wave", "mtn", "moov", "paypal"];
const ONLINE_METHODS  = ["card", "orange_money", "wave", "mtn", "moov"];

// ── Helpers partagés (webhooks + simulation) ────────────────────────────────
// Cible d'un paiement — exactement un des trois (voir Payment.pre("validate")).
// ServiceRequest/InsuranceRequest couvrent le paiement d'un devis approuvé
// (assurance, transport, garantie...), qui n'avait auparavant aucun moyen de
// règlement depuis l'interface client.
export async function resolvePaymentTarget(payment) {
  if (payment.booking)           return { type: "booking",           doc: await Booking.findById(payment.booking).populate("vehicle", "title") };
  if (payment.serviceRequest)    return { type: "serviceRequest",    doc: await ServiceRequest.findById(payment.serviceRequest) };
  if (payment.insuranceRequest)  return { type: "insuranceRequest",  doc: await InsuranceRequest.findById(payment.insuranceRequest) };
  return { type: null, doc: null };
}

// Propriétaire de la cible (client) — utilisé pour les contrôles d'accès de
// getPaymentStatus/simulatePayment, génériques aux 3 types de cible.
async function getTargetOwnerId(payment) {
  if (payment.booking)          return (await Booking.findById(payment.booking).select("client"))?.client ?? null;
  if (payment.serviceRequest)   return (await ServiceRequest.findById(payment.serviceRequest).select("client"))?.client ?? null;
  if (payment.insuranceRequest) return (await InsuranceRequest.findById(payment.insuranceRequest).select("client"))?.client ?? null;
  return null;
}

// Statuts d'une commande qui ne peut plus être payée.
const STATUTS_NON_PAYABLES = ["cancelled", "transaction_not_concluded", "client_absent"];

// ── Périmètre du paiement en ligne (décisions de l'exploitant, 2026-11-28) ──
// Seuls la location (avec ou sans chauffeur), les chauffeurs, les activités et
// les pièces détachées entrent dans le système de paiement. Restent exclus,
// quels que soient les interrupteurs : l'achat direct d'un véhicule (essai),
// le leasing / financement et les primes d'assurance (encaissement suspendu
// jusqu'à validation du cadre réglementaire, contractuel et technique), ainsi
// que les services soumis à agrément. L'Import/Export n'utilise pas cette route.
export const TYPES_RESERVATION_PAYABLES = ["location", "chauffeur", "activite", "piece"];
const HORS_PERIMETRE = { code: "HORS_PERIMETRE_PAIEMENT", message: "Ce service ne se règle pas en ligne sur VIT AUTO : réglez-le directement auprès du partenaire." };
const HORS_PERIMETRE_SERVICE = { code: "HORS_PERIMETRE_PAIEMENT", message: "Ce service est exécuté par un prestataire : réglez son devis directement auprès de lui. VIT AUTO n'encaisse pas le prix des services externalisés." };

// Une tentative en attente n'est réutilisée que si elle porte le même moyen,
// le même montant, la même devise et a moins de 30 minutes ; sinon elle est
// abandonnée (« expired ») et remplacée — avant, une page ouverte la veille
// ou à l'ancien montant restait réutilisée indéfiniment.
export const DUREE_VIE_TENTATIVE_MS = 30 * 60 * 1000;
const tentativeReutilisable = (payment, { method, amount, devise, reglement = null }) =>
  payment.method === method
  && Number(payment.amount) === Number(amount)
  && (payment.devise || "USD") === (devise || "USD")
  && (!reglement || (Number(payment.reglement?.montant) === Number(reglement.montant) && payment.reglement?.devise === reglement.devise))
  && Date.now() - new Date(payment.createdAt).getTime() < DUREE_VIE_TENTATIVE_MS;

const arrondi2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * Prépare un paiement sans rien écrire (lots 1 et 3, 2026-11-28) : cible et
 * droits, nature (intégral, acompte, solde) et montant CALCULÉ depuis le reste
 * à payer, devise de l'annonce et montant de règlement chez le prestataire,
 * ventilation. Partagé par POST /payments/devis et POST /payments/initiate,
 * pour que le client paie exactement ce qu'on lui a montré.
 * @returns {{ erreur: { status, body } } | object}
 */
async function preparerPaiement(req, { bookingId, serviceRequestId, insuranceRequestId, method, nature: natureDemandee }) {
  const err = (status, body) => ({ erreur: { status, body } });
  if (!ONLINE_METHODS.includes(method)) {
    return err(400, { message: `Méthode non prise en charge par le paiement en ligne. Acceptées : ${ONLINE_METHODS.join(", ")}` });
  }
  // Aucun compte marchand pour ce moyen et simulation fermée (production) :
  // on le dit tout de suite, sans créer de paiement en attente.
  if (!methodeDisponible(method)) {
    return err(503, { code: "PAIEMENT_INDISPONIBLE", message: "Le paiement en ligne n'est pas encore ouvert pour ce moyen. Réglez selon les instructions de la réservation." });
  }
  const targetCount = [bookingId, serviceRequestId, insuranceRequestId].filter(Boolean).length;
  if (targetCount !== 1) return err(400, { message: "Fournissez exactement une cible : bookingId, serviceRequestId ou insuranceRequestId." });
  // Sans ce contrôle, une cible malformée lève un CastError → 500.
  if ([bookingId, serviceRequestId, insuranceRequestId].some(isMalformedObjectId)) return err(400, { message: "Identifiant de cible invalide." });
  // Prime d'assurance : encaissement suspendu (décision Q6 du 2026-11-28).
  // VIT AUTO présente l'offre et met en relation ; il n'encaisse pas. Les
  // primes déjà payées avant restent lisibles (resolvePaymentTarget).
  if (insuranceRequestId) return err(403, HORS_PERIMETRE);
  // Services externalisés (inspection, transport, transit, douanes,
  // immatriculation, garantie — et financement, change, séquestre) : circuit C
  // du référentiel financier v1.0 (2026-11-28). Exécutés par un tiers, ils se
  // règlent directement auprès de lui ; VIT AUTO facilite la demande, le devis
  // et le suivi, sans encaisser le prix. Les devis déjà payés avant restent
  // lisibles (reçus, historique).
  if (serviceRequestId) return err(403, HORS_PERIMETRE_SERVICE);

  let target, ownerId, paymentField, alreadyPaidMsg, nature = "integral", amount, etat = null, devisAnnonce = { devise: "USD", pays: null };
  {
    // Seule cible restante : une réservation (devis de service et primes d'assurance refusés ci-dessus).
    target = await Booking.findById(bookingId);
    if (!target) return err(404, { message: "Réservation introuvable." });
    paymentField = "booking"; alreadyPaidMsg = "Cette réservation est déjà payée."; ownerId = target.client;
    if (!TYPES_RESERVATION_PAYABLES.includes(target.type)) return err(403, HORS_PERIMETRE);
    if (target.isPaid) return err(409, { message: alreadyPaidMsg });
    // Une commande annulée ou refusée ne se paie plus : l'argent était
    // capté sans que personne ne soit prévenu (audit du 2026-10-05).
    if (STATUTS_NON_PAYABLES.includes(target.status) || target.adminValidation?.status === "rejected") {
      return err(409, { message: "Cette réservation n'est plus active (annulée ou refusée) : aucun paiement n'est possible.", code: "BOOKING_INACTIVE" });
    }
    etat = await etatReglement(target);
    nature = natureDemandee || etat.natureSuivante;
    const calc = montantPourNature(etat, nature);
    if (calc.erreur) return err(409, { code: "NATURE_INVALIDE", message: calc.erreur, natureSuivante: etat.natureSuivante });
    amount = calc.montant;
    devisAnnonce = await deviseAnnonce(target);
    // Commande libellée dans une autre devise que l'USD (anciennes commandes) :
    // ses montants sont déjà dans cette devise, qui reste celle de la transaction.
    if (target.devise && target.devise !== "USD") devisAnnonce.devise = String(target.devise).toUpperCase();
  }

  // Si la cible appartient à un compte, exiger d'être ce client (ou admin).
  if (ownerId && (!req.user || (!agitEnAdmin(req, "finance") && ownerId.toString() !== req.user._id.toString()))) {
    return err(403, { message: "Accès refusé. Vous ne pouvez payer que vos propres demandes." });
  }

  // Unité interne des montants de la commande (USD, ou devise d'une ancienne commande).
  const deviseInterne = String((paymentField === "booking" ? target.devise : "USD") || "USD").toUpperCase();
  const fournisseur = fournisseurEffectif(method);
  if (!fournisseur) return err(503, { code: "PAIEMENT_INDISPONIBLE", message: "Le paiement en ligne n'est pas encore ouvert pour ce moyen." });
  const config = await getConfig();
  if (!fournisseurActivePourPays(fournisseur.nom, devisAnnonce.pays, config)) {
    return err(503, { code: "PAIEMENT_NON_ACTIVE_PAYS", message: "Ce moyen de paiement n'est pas encore ouvert dans le pays de l'annonce." });
  }
  let calcul;
  try {
    calcul = await calculerReglement({ montant: amount, deviseMontant: deviseInterne, deviseTransaction: devisAnnonce.devise, capacites: fournisseur.capacites });
  } catch (e) {
    if (e instanceof DevisError) return err(503, { code: e.code, message: e.message });
    throw e;
  }

  // Ventilation (Q5/Q7) : part de ce paiement dans le total dû, au prorata.
  let ventilation = null;
  if (paymentField === "booking" && etat?.totalDu > 0) {
    const ratio = amount / etat.totalDu;
    const frais = Math.max(etat.totalDu - Number(target.montantTotal || 0), 0);
    ventilation = {
      commissionVitAuto: arrondi2(Number(target.commissionAmount || 0) * ratio),
      partPartenaire: arrondi2(Math.max(Number(target.montantTotal || 0) - Number(target.commissionAmount || 0), 0) * ratio),
      fraisServiceClient: arrondi2(frais * ratio),
    };
  }
  return { target, paymentField, ownerId, alreadyPaidMsg, nature, amount, devise: deviseInterne, etat, fournisseur, ventilation, modalites: target.modalitesPaiement || null, ...calcul };
}

// Ce que le client voit avant de payer (aucune donnée interne du prestataire).
function devisPublic(prep) {
  return {
    nature: prep.nature,
    montant: prep.amount,
    deviseMontant: prep.devise,
    transaction: prep.transaction,
    reglement: { montant: prep.reglement.montant, devise: prep.reglement.devise, conversion: prep.reglement.conversion, taux: prep.reglement.taux, source: prep.reglement.source, tauxDu: prep.reglement.tauxDu, fraisConversion: prep.reglement.fraisConversion },
    fournisseur: prep.fournisseur.nom,
    etat: prep.etat ? { totalDu: prep.etat.totalDu, regle: prep.etat.regle, reste: prep.etat.reste, mode: prep.etat.mode, acompteDu: prep.etat.acompteDu, acompteRegle: prep.etat.acompteRegle, natureSuivante: prep.etat.natureSuivante } : null,
    modalites: prep.modalites ? resumeModalites(prep.modalites, { devise: "USD" }) : null,
  };
}

// Montant ou devise annoncés par le prestataire différents de ceux demandés :
// le paiement n'est PAS confirmé, l'équipe est alertée.
async function signalerMontantIncorrect(payment, source, ecart) {
  await noterEvenementSecurite("paiement_incoherent", { details: { paymentId: payment._id.toString(), source, ecart } });
  await AuditLog.create({
    userId: null, userRole: "system", action: "payment.amount_mismatch", resource: "Payment",
    resourceId: payment._id.toString(), changes: { after: { source, ecart, amount: payment.amount, devise: payment.devise } }, success: false,
  }).catch(nonBloquant("paymentController"));
  notifyAdmins("warning", "Paiement non confirmé : montant inattendu",
    `Paiement ${payment._id} (${payment.amount} ${payment.devise || "USD"}) : ${source} annonce ${ecart}. Rien n'a été confirmé ; vérifiez dans l'espace du prestataire.`,
    "/admin?tab=paiements").catch(nonBloquant("paymentController"));
  return `montant_incorrect: ${ecart}`;
}

async function completePayment(payment, { providerRef, source = payment.method } = {}) {
  // Vérification + écriture atomiques (bug réel corrigé en audit) : un simple
  // check en mémoire (if payment.status === "completed") puis save() séparés
  // laissait une fenêtre où deux livraisons concurrentes du même webhook
  // (retry fournisseur classique) passaient toutes deux le contrôle avant
  // qu'aucune n'ait écrit — pas de double paiement (le statut final converge
  // bien), mais l'email de reçu PDF et la notification "paiement confirmé"
  // partaient deux fois au client. findOneAndUpdate sur un seul document est
  // nativement atomique, aucune transaction nécessaire ici.
  let updated;
  try {
    updated = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $in: ["pending", "failed", "expired"] } },
      { $set: { status: "completed", ...(providerRef ? { transactionId: providerRef } : {}), webhookReceivedAt: new Date() } },
      { returnDocument: "after" }
    );
  } catch (err) {
    // Règlement d'une tentative abandonnée alors qu'une autre est active (index
    // « un paiement actif par cible ») : l'argent est reçu, mais le confirmer
    // ferait deux paiements. Il est consigné et l'équipe décide (2026-11-28).
    if (err?.code !== 11000) throw err;
    await Payment.updateOne(
      { _id: payment._id },
      { $set: { "encaissementTardif.recuLe": new Date(), "encaissementTardif.reference": providerRef || null, ...(providerRef ? { transactionId: providerRef } : {}), webhookReceivedAt: new Date() } },
    );
    logPaymentEvent("payment.late_success_conflict", payment, source);
    notifyAdmins("warning", "Règlement reçu sur une tentative abandonnée",
      `Paiement ${payment._id} (${payment.amount} ${payment.devise || "USD"}) réglé après son remplacement par une autre tentative : double encaissement possible, à vérifier et rembourser si besoin.`,
      "/admin?tab=paiements").catch(nonBloquant("paymentController"));
    return payment;
  }
  // Déjà complété (ou remboursé) entre-temps — idempotent, effets de bord non rejoués.
  if (!updated) return payment;
  // Bug réel corrigé (audit régression) : réassigner le paramètre local
  // `payment = updated` ne mettait à jour QUE la référence locale à cette
  // fonction — l'appelant (ex. simulatePayment, qui lit payment.status après
  // l'appel pour construire sa réponse HTTP) gardait l'ancien objet en
  // mémoire, jamais muté. `.set()` applique les nouveaux champs sur le MÊME
  // objet Mongoose que l'appelant référence déjà.
  payment.set(updated.toObject());
  logPaymentEvent("payment.completed", payment, source);

  const { type, doc } = await resolvePaymentTarget(payment);

  if (type === "booking" && doc && !doc.isPaid) {
    const booking = doc;
    // Lot 1 (2026-11-28) : « payée » seulement quand le reste à payer, calculé
    // depuis les paiements confirmés, est nul. Un acompte seul ne suffit pas.
    const etat = await etatReglement(booking);
    if (payment.nature === "acompte" && !booking.acompteRegleLe) booking.acompteRegleLe = new Date();
    const solde = etat.reste <= 0;
    if (solde) {
      booking.isPaid = true;
      booking.paidAt = new Date();
    }
    await booking.save();
    // Paiement arrivé APRÈS une annulation (paiement lancé avant, ou
    // fournisseur en retard) : l'argent est encaissé, il faut le rendre.
    if (STATUTS_NON_PAYABLES.includes(booking.status)) {
      notifyAdmins("warning", "💸 Paiement reçu sur une réservation annulée",
        `${booking.reference || booking._id} — ${payment.amount ?? ""} ${payment.devise || booking.devise || ""} encaissé alors que la commande est « ${booking.status} » : remboursement à effectuer.`,
        "/admin?tab=paiements").catch(nonBloquant("paymentController"));
    }
    if (booking.client) {
      const titre   = solde ? "💳 Paiement confirmé" : "💳 Acompte confirmé";
      // Reste à payer (USD interne) écrit dans la devise de l'annonce (03/12).
      const reste = solde ? null
        : await usdEnDevise(etat.reste, payment.transaction?.devise || (await deviseAnnonce(booking).catch(() => ({}))).devise);
      const message = solde
        ? `Votre paiement pour la réservation ${booking.reference || ""} a été confirmé.`
        : `Votre acompte pour la réservation ${booking.reference || ""} a été confirmé. Reste à régler : ${reste}.`;
      const notifDoc = await Notification.create({
        user: booking.client, type: "payment_received", titre, message, lien: `/dashboard`,
      }).catch(() => null);
      if (notifDoc && global._io) {
        global._io.to(`user_${booking.client}`).emit("notification_new", {
          _id: notifDoc._id, type: "payment_received", titre, message, lien: "/dashboard", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    }

    // Reçu PDF automatique par email — même mécanisme que pour le règlement
    // en espèces (bookingController.validateTransaction). Le sous-objet
    // `transaction.paymentMethod` n'est renseigné que par le workflow partenaire
    // (recordTransaction) : pour un paiement en ligne on retombe sur la méthode
    // réelle du Payment pour que le reçu affiche le bon mode de règlement.
    // Lot 7 (2026-11-28) : un reçu pour CHAQUE paiement confirmé — acompte,
    // solde ou intégral — qui dit ce que ce paiement a réglé et ce qui reste dû.
    const base = booking.toObject();
    const bookingForReceipt = {
      ...base,
      transaction: booking.transaction?.paymentMethod ? base.transaction : { ...(base.transaction || {}), paymentMethod: payment.method },
      recuPaiement: recuDuPaiement(payment, etat),
    };
    dispatch.transactionReceiptReady(bookingForReceipt, booking.clientInfo?.email, booking.client).catch(nonBloquant("paymentController"));
  } else if (type === "serviceRequest" && doc && !doc.isPaid) {
    doc.isPaid = true;
    doc.paidAt = new Date();
    await doc.save();
    const titre   = "💳 Paiement confirmé";
    const message = `Votre paiement pour la demande de service (${doc.category}) a été confirmé.`;
    const lien    = `/services/${doc.category}`;
    const notifDoc = await Notification.create({
      user: doc.client, type: "payment_received", titre, message, lien,
    }).catch(() => null);
    if (notifDoc && global._io) {
      global._io.to(`user_${doc.client}`).emit("notification_new", {
        _id: notifDoc._id, type: "payment_received", titre, message, lien, lu: false, createdAt: notifDoc.createdAt,
      });
    }
  } else if (type === "insuranceRequest" && doc && !doc.isPaid) {
    doc.isPaid = true;
    doc.paidAt = new Date();
    await doc.save();
    const titre   = "💳 Paiement confirmé";
    const message = "Votre paiement de la prime d'assurance a été confirmé.";
    const lien    = "/insurance-request";
    const notifDoc = await Notification.create({
      user: doc.client, type: "payment_received", titre, message, lien,
    }).catch(() => null);
    if (notifDoc && global._io) {
      global._io.to(`user_${doc.client}`).emit("notification_new", {
        _id: notifDoc._id, type: "payment_received", titre, message, lien, lu: false, createdAt: notifDoc.createdAt,
      });
    }
  }
  return payment;
}

async function failPayment(payment, reason) {
  // Même correctif atomique que completePayment ci-dessus — ne jamais
  // rétrograder un paiement déjà confirmé, et ne jamais renvoyer deux fois la
  // notification d'échec sur un webhook rejoué.
  const updated = await Payment.findOneAndUpdate(
    // Seule une tentative en attente peut échouer : un échec annoncé en retard
    // ne rétrograde ni un paiement confirmé ou remboursé, ni une tentative
    // abandonnée.
    { _id: payment._id, status: "pending" },
    { $set: { status: "failed", webhookReceivedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!updated) return payment;
  // Même correctif que completePayment ci-dessus — muter le même objet
  // Mongoose que l'appelant référence déjà, pas seulement la variable locale.
  payment.set(updated.toObject());
  logPaymentEvent("payment.failed", payment, reason);

  const { doc } = await resolvePaymentTarget(payment);
  if (doc?.client) {
    const isBooking = !!payment.booking;
    const titre   = "❌ Paiement échoué";
    const message = isBooking
      ? `Le paiement pour la réservation ${doc.reference || ""} a échoué${reason ? ` (${reason})` : ""}. Vous pouvez réessayer.`
      : `Le paiement de votre devis a échoué${reason ? ` (${reason})` : ""}. Vous pouvez réessayer.`;
    const notifDoc = await Notification.create({
      user: doc.client, type: "payment_failed", titre, message, lien: "/dashboard",
    }).catch(() => null);
    if (notifDoc && global._io) {
      global._io.to(`user_${doc.client}`).emit("notification_new", {
        _id: notifDoc._id, type: "payment_failed", titre, message, lien: "/dashboard", lu: false, createdAt: notifDoc.createdAt,
      });
    }
  }
  return payment;
}

// ── Initier un paiement en ligne (carte/Orange Money/Wave) ──────────────────
// Cible : bookingId (réservation) OU serviceRequestId/insuranceRequestId (devis
// approuvé — voir Payment.serviceRequest/insuranceRequest). Exactement une des
// trois doit être fournie.
// ── Devis avant paiement (lot 3, 2026-11-28) ────────────────────────────────
// Montant, devise de l'annonce, devise de règlement, taux et source, frais de
// conversion connus, reste à payer : à afficher au client AVANT qu'il paie.
// N'écrit rien.
export const devisPaiement = async (req, res) => {
  try {
    if (!paiementsOuverts()) return res.status(503).json({ code: "PAYMENTS_DISABLED", message: PAYMENTS_DISABLED_MESSAGE });
    if (!encaissementPourTiersOuvert()) return res.status(503).json({ code: "ENCAISSEMENT_TIERS_SUSPENDU", message: ENCAISSEMENT_TIERS_MESSAGE });
    const prep = await preparerPaiement(req, req.body || {});
    if (prep.erreur) return res.status(prep.erreur.status).json(prep.erreur.body);
    res.json({ devis: devisPublic(prep) });
  } catch (err) {
    logger.error("devisPaiement:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const initiatePayment = async (req, res) => {
  try {
    // Interrupteur unique des paiements (config/featureFlags.js) : un compte
    // marchand configuré ne suffit plus à encaisser tant que PAYMENTS_ENABLED
    // n'est pas ouvert — il le permettait jusqu'au 2026-10-30.
    if (!paiementsOuverts()) {
      return res.status(503).json({ code: "PAYMENTS_DISABLED", message: PAYMENTS_DISABLED_MESSAGE });
    }
    // Toutes les cibles de cette route (réservation, devis de service, prime
    // d'assurance) sont dues à un tiers : refusé tant que l'encaissement pour
    // compte de tiers n'est pas validé (config/featureFlags.js). Aucun Payment créé.
    if (!encaissementPourTiersOuvert()) {
      return res.status(503).json({ code: "ENCAISSEMENT_TIERS_SUSPENDU", message: ENCAISSEMENT_TIERS_MESSAGE });
    }
    const { method } = req.body;
    const prep = await preparerPaiement(req, req.body);
    if (prep.erreur) return res.status(prep.erreur.status).json(prep.erreur.body);
    const { target, paymentField, nature, amount, devise, transaction, reglement, ventilation } = prep;
    const alreadyPaidMsg = prep.alreadyPaidMsg;

    // Conversion : jamais silencieuse (décision Q4). Le client doit avoir vu
    // et accepté EXACTEMENT ce montant dans cette devise (POST /payments/devis).
    if (reglement.conversion) {
      const accepte = req.body.accepteConversion === true
        && Number(req.body.montantAccepte) === Number(reglement.montant)
        && String(req.body.deviseAcceptee || "").toUpperCase() === reglement.devise;
      if (!accepte) {
        return res.status(409).json({ code: "CONVERSION_A_ACCEPTER", message: `Ce moyen de paiement règle en ${reglement.devise} : ${reglement.montant} ${reglement.devise} au lieu de ${transaction.montant} ${transaction.devise}. Confirmez ce montant pour continuer.`, devis: devisPublic(prep) });
      }
      reglement.accepteLe = new Date();
    }

    // Tentatives en attente pour cette cible : celle de même nature est
    // réutilisée si rien n'a changé ; toutes les autres sont abandonnées (un
    // client qui passe de l'acompte au paiement intégral, de la carte à Wave…).
    let payment = null;
    for (const p of await Payment.find({ [paymentField]: target._id, status: "pending" })) {
      if (!payment && (p.nature || "integral") === nature && tentativeReutilisable(p, { method, amount, devise, reglement })) { payment = p; continue; }
      const abandonne = await Payment.findOneAndUpdate(
        { _id: p._id, status: "pending" },
        { $set: { status: "expired", expireLe: new Date() } },
        { returnDocument: "after" },
      );
      if (!abandonne) return res.status(409).json({ message: "Un paiement vient d'être confirmé pour cette commande. Actualisez la page." });
      await abandonnerCheckout(abandonne);
    }
    if (await Payment.exists({ [paymentField]: target._id, nature, status: "completed" })) {
      return res.status(409).json({ message: alreadyPaidMsg });
    }
    if (!payment) {
      try {
        payment = await Payment.create({
          [paymentField]: target._id,
          amount,
          devise: devise || "USD",
          nature,
          transaction,
          reglement,
          ventilation,
          method,
          status: "pending",
        });
      } catch (err) {
        // Une autre tentative vient d'être créée ou confirmée (double clic,
        // règlement tardif) : jamais deux paiements actifs de même nature.
        if (err?.code === 11000) return res.status(409).json({ message: "Un paiement est déjà en cours pour cette commande. Actualisez la page." });
        throw err;
      }
      if (paymentField === "booking") {
        target.payment = payment._id;
        await target.save();
      }
    }

    // Les fournisseurs (stripe/wave/orangeMoney) n'utilisent que `.reference`
    // (avec repli sur l'ID) et `._id` du second argument — une réservation
    // réelle ou un objet minimal font également l'affaire pour un devis.
    const bookingArg = paymentField === "booking" ? target : { _id: target._id, reference: target._id.toString().slice(-8).toUpperCase() };
    const { checkoutUrl, providerRef, simulated, webhookToken, fournisseur, montantXOF } = await initiateCheckout({ payment, booking: bookingArg });
    payment.checkoutUrl   = checkoutUrl;
    payment.transactionId = providerRef;
    payment.simulated     = simulated;
    if (fournisseur) { payment.fournisseur = fournisseur; payment.montantFournisseur = montantXOF ?? null; }
    // Uniquement renseigné par orangeMoneyProvider.createCheckout — voir sa
    // vérification dans orangeMoneyWebhook ci-dessous.
    if (webhookToken) payment.webhookToken = webhookToken;
    await payment.save();

    res.json({ checkoutUrl, paymentId: payment._id, simulated, nature, transaction, reglement: { montant: reglement.montant, devise: reglement.devise, conversion: reglement.conversion } });
  } catch (err) {
    logger.error("initiatePayment:", err);
    // Le CORPS COMPLET partait chez Sentry sur toute erreur : montant, méthode,
    // identifiants de cible et, selon la méthode, le numéro Mobile Money du
    // client — données personnelles répliquées chez un tiers, hors de la
    // politique de rétention de la plateforme. Seuls les champs utiles au
    // diagnostic sont conservés (même approche que la ligne voisine 518).
    captureException(err, {
      controller: "paymentController.initiatePayment",
      method:     req.body?.method,
      target:     req.body?.bookingId || req.body?.serviceRequestId || req.body?.insuranceRequestId || null,
    });
    res.status(500).json({ message: "Erreur lors de l'initialisation du paiement." });
  }
};

// ── Statut d'un paiement (page de retour après redirection) ────────────────
export const getPaymentStatus = async (req, res) => {
  try {
    const payment = await Payment.findById(req.params.id).select("status simulated amount devise method booking serviceRequest insuranceRequest");
    if (!payment) return res.status(404).json({ message: "Paiement introuvable." });

    // Contrairement à ses routes sœurs (initiatePayment/simulatePayment), cette
    // route ne vérifiait aucune propriété — n'importe qui connaissant/devinant
    // un ObjectId de Payment pouvait consulter son montant, sa méthode et son
    // statut. Même garde que simulatePayment : exige d'être le client de la
    // cible (ou admin) dès qu'elle appartient à un compte ; une réservation
    // invité (sans client) reste consultable par quiconque détient l'ID,
    // comme pour le reste du flux de paiement invité.
    // Garde FERMÉE (audit sécurité 2026-09). Elle tolérait auparavant l'absence
    // de propriétaire : une cible « invité » (sans compte client rattaché)
    // restait accessible à quiconque en détenait l'identifiant. Cette tolérance
    // avait un sens tant que la réservation invité existait ; depuis que
    // POST /api/bookings exige un compte vérifié, elle ne couvre plus que des
    // dossiers historiques — et laissait un anonyme marquer « payée » la
    // réservation d'un tiers (déclenchant notification et reçu PDF au client).
    const ownerId = await getTargetOwnerId(payment);
    const isAdmin = agitEnAdmin(req, "finance");
    if (!isAdmin && (!req.user || !ownerId || ownerId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    // PayDunya : si le rappel n'est pas encore arrivé, on lit le statut à la
    // source — le client qui revient de la page de paiement voit tout de suite
    // « payé ».
    if (payment.status === "pending" && payment.fournisseur === "paydunya" && payment.transactionId) {
      await appliquerStatutPaydunya(payment.transactionId).catch((e) => logger.warn("[PayDunya] lecture du statut :", e.message));
      const frais = await Payment.findById(payment._id).select("status simulated amount devise method booking serviceRequest insuranceRequest");
      return res.json({ payment: frais });
    }
    res.json({ payment });
  } catch (err) {
    logger.error("getPaymentStatus:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Simuler l'issue d'un paiement (mode sandbox uniquement) ────────────────
export const simulatePayment = async (req, res) => {
  try {
    const { outcome } = req.body; // "success" | "fail"
    const payment = await Payment.findById(req.params.id);
    if (!payment) return res.status(404).json({ message: "Paiement introuvable." });
    if (!payment.simulated) {
      return res.status(403).json({ message: "Ce paiement utilise un vrai fournisseur — impossible de le simuler." });
    }
    if (!simulationAutorisee()) {
      return res.status(403).json({ message: "Simulation de paiement désactivée en production." });
    }
    if (payment.status !== "pending") {
      return res.status(409).json({ message: "Ce paiement n'est plus en attente." });
    }

    // Route non authentifiée à l'origine : n'importe qui connaissant/devinant
    // un ObjectId de Payment pouvait marquer la cible d'un tiers comme payée
    // gratuitement. Même garde que initiatePayment ci-dessus — exige d'être
    // le client de la cible (ou admin) dès qu'elle appartient à un compte ;
    // une réservation invité (sans client) reste simulable par quiconque
    // détient l'ID, comme n'importe quel flux de paiement invité.
    // Garde FERMÉE (audit sécurité 2026-09). Elle tolérait auparavant l'absence
    // de propriétaire : une cible « invité » (sans compte client rattaché)
    // restait accessible à quiconque en détenait l'identifiant. Cette tolérance
    // avait un sens tant que la réservation invité existait ; depuis que
    // POST /api/bookings exige un compte vérifié, elle ne couvre plus que des
    // dossiers historiques — et laissait un anonyme marquer « payée » la
    // réservation d'un tiers (déclenchant notification et reçu PDF au client).
    const ownerId = await getTargetOwnerId(payment);
    const isAdmin = agitEnAdmin(req, "finance");
    if (!isAdmin && (!req.user || !ownerId || ownerId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    if (outcome === "success") await completePayment(payment, { providerRef: `sim_${payment._id}`, source: "simulation" });
    else await failPayment(payment, "simulated_failure");

    res.json({ status: payment.status });
  } catch (err) {
    logger.error("simulatePayment:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PayDunya (agrégateur, 2026-10-09) ───────────────────────────────────────
// Le rappel prouve son origine par `hash` (SHA-512 de la clé principale), puis
// le statut est TOUJOURS relu chez PayDunya et le montant comparé à celui
// envoyé : un rappel forgé ou rejoué ne peut rien valider.
async function appliquerStatutPaydunya(token) {
  const payment = await Payment.findOne({ transactionId: token, fournisseur: "paydunya" }).select("status amount devise method booking serviceRequest insuranceRequest montantFournisseur transactionId");
  if (!payment || payment.status !== "pending") return payment;
  const st = await paydunyaProvider.confirm(token);
  if (st.paymentId && st.paymentId !== payment._id.toString()) throw new Error("Facture PayDunya rattachée à un autre paiement.");
  if (st.status === "completed") {
    if (payment.montantFournisseur != null && Math.round(st.montant) !== Math.round(payment.montantFournisseur)) {
      throw new Error(`Montant PayDunya inattendu (${st.montant} au lieu de ${payment.montantFournisseur}).`);
    }
    await completePayment(payment, { providerRef: token, source: "paydunya" });
  } else if (st.status === "cancelled" || st.status === "failed") {
    await failPayment(payment, st.failReason || `paydunya_${st.status}`);
  }
  return payment;
}

export const paydunyaWebhook = async (req, res) => {
  try {
    const data = req.body?.data || req.body || {};
    if (!paydunyaProvider.verifierHash(data.hash)) return res.status(401).json({ message: "Rappel non authentifié." });
    const token = data.invoice?.token || data.token;
    if (!token) return res.status(400).json({ message: "Facture absente." });
    // Le statut est relu chez PayDunya et le montant comparé (appliquerStatutPaydunya) ;
    // le journal évite de retraiter un rappel déjà appliqué.
    await traiterUneFois({ prestataire: "paydunya", evenementId: `${token}:${data.status || "notification"}`, type: data.status || null }, async () => {
      const p = await appliquerStatutPaydunya(String(token));
      if (!p) return "ignore: facture inconnue";
      return { completed: "complete", failed: "echec", pending: "en_attente" }[p.status] || "ignore";
    });
    res.json({ received: true });
  } catch (err) {
    logger.error("paydunyaWebhook:", err.message);
    captureException(err, { controller: "paymentController.paydunyaWebhook" });
    res.status(400).json({ message: "Rappel invalide." });
  }
};

// ── Webhooks fournisseurs ────────────────────────────────────────────────────
// Chaque notification signée passe par le journal (traiterUneFois : une seule
// application par événement) et, pour une confirmation, par le contrôle du
// montant et de la devise (2026-11-28).
export const stripeWebhook = async (req, res) => {
  try {
    const event = stripeProvider.verifyWebhookSignature(req.body, req.headers["stripe-signature"]);
    const obj = event.data?.object || {};
    const evenementId = event.id || `${event.type}:${obj.id}`;

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired") {
      const paymentId = obj.metadata?.paymentId || obj.client_reference_id;
      const payment = paymentId && isMalformedObjectId(paymentId) === false && await Payment.findById(paymentId);
      if (payment) {
        await traiterUneFois({ prestataire: "stripe", evenementId, type: event.type, payment: payment._id }, async () => {
          if (event.type === "checkout.session.expired") {
            await failPayment(payment, "session_expired");
            return "echec";
          }
          // Session close sans paiement effectif (moyen asynchrone encore en cours).
          if (obj.payment_status !== "paid") return `en_attente: payment_status ${obj.payment_status ?? "absent"}`;
          const ecart = ecartMontant({
            attendu: toStripeAmount(montantARegler(payment), deviseARegler(payment)), recu: obj.amount_total,
            deviseAttendue: deviseARegler(payment), deviseRecue: obj.currency,
          });
          if (ecart) return signalerMontantIncorrect(payment, "stripe_webhook", ecart);
          await completePayment(payment, { providerRef: obj.id, source: "stripe_webhook" });
          return "complete";
        });
      } else if (paymentId && event.type === "checkout.session.completed") {
        // Aucun Payment (flux réservation classique) trouvé pour cet ID — il
        // s'agit peut-être d'un escrow Import/Export, qui n'utilise pas le
        // modèle Payment (voir ieTransactionController.payEscrow). Hors du
        // périmètre de cette mission : comportement inchangé.
        const tx = await IETransaction.findById(paymentId);
        if (tx) await completeIEEscrowPayment(tx, obj.id);
      }
    } else if (["refund.updated", "refund.failed", "charge.refund.updated"].includes(event.type)) {
      // Statut final d'un remboursement resté « en attente » (refundService).
      const { appliquerStatutRemboursement } = await import("../services/payment/refundService.js");
      await traiterUneFois({ prestataire: "stripe", evenementId, type: event.type }, () =>
        appliquerStatutRemboursement({ providerRefundId: obj.id, statut: obj.status }));
    }
    res.json({ received: true });
  } catch (err) {
    logger.error("stripeWebhook:", err.message);
    captureException(err, { controller: "paymentController.stripeWebhook" });
    res.status(400).json({ message: "Webhook invalide." });
  }
};

export const waveWebhook = async (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : req.body;
    const event = waveProvider.verifyWebhookSignature(rawBody, req.headers["wave-signature"]);
    // Wave enveloppe la session dans { id, type, data } ; l'ancienne forme à
    // plat (session seule) reste acceptée. L'identifiant de SESSION (et non
    // celui de l'événement) est celui qu'attend le remboursement.
    const enveloppe = event?.data && typeof event.data === "object";
    const session = enveloppe ? event.data : event;
    const etat = session.payment_status || session.checkout_status;
    const evenementId = enveloppe && event.id ? event.id : `${session.id}:${etat}`;
    const paymentId = session.client_reference;
    const payment = paymentId && isMalformedObjectId(paymentId) === false && await Payment.findById(paymentId);
    if (payment) {
      await traiterUneFois({ prestataire: "wave", evenementId, type: event.type || etat || null, payment: payment._id }, async () => {
        if (session.payment_status === "succeeded" || session.checkout_status === "complete") {
          const ecart = ecartMontant({
            attendu: montantEntier(montantARegler(payment)), recu: session.amount,
            deviseAttendue: deviseARegler(payment), deviseRecue: session.currency,
          });
          if (ecart) return signalerMontantIncorrect(payment, "wave_webhook", ecart);
          await completePayment(payment, { providerRef: session.id, source: "wave_webhook" });
          return "complete";
        }
        if (session.payment_status === "failed" || session.checkout_status === "expired") {
          await failPayment(payment, etat);
          return "echec";
        }
        return `ignore: ${etat ?? "état absent"}`;
      });
    }
    res.json({ received: true });
  } catch (err) {
    logger.error("waveWebhook:", err.message);
    captureException(err, { controller: "paymentController.waveWebhook" });
    res.status(400).json({ message: "Webhook invalide." });
  }
};

export const orangeMoneyWebhook = async (req, res) => {
  try {
    const body = orangeMoneyProvider.verifyWebhookPayload(req.body);
    const payment = !isMalformedObjectId(body.order_id) && await Payment.findById(body.order_id).select("+webhookToken");
    if (payment) {
      // Orange Money ne signe pas ses callbacks (voir orangeMoneyProvider.js) —
      // sans cette vérification, quiconque connaît/devine un order_id peut
      // simuler un paiement réussi en appelant directement ce webhook. Un
      // paiement sans webhookToken (créé avant ce correctif, ou jamais passé
      // par le vrai fournisseur) est rejeté par prudence.
      const expectedToken = payment.webhookToken;
      const providedToken = String(req.query.wt || "");
      const a = Buffer.from(expectedToken || "");
      const b = Buffer.from(providedToken);
      const tokenValid = !!expectedToken && a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!tokenValid) {
        await noterEvenementSecurite("webhook_rejete", { req, details: { paymentId: payment._id.toString(), fournisseur: "orange_money" } });
        return res.status(401).json({ message: "Jeton de notification invalide." });
      }
      // La notification Orange Money ne porte pas le montant : seul le jeton
      // secret à usage unique la rattache au paiement (limite documentée dans
      // docs/paiement-phase1-audit.md).
      const statut = String(body.status).toUpperCase();
      await traiterUneFois({ prestataire: "orange_money", evenementId: `${body.txnid || body.order_id}:${statut}`, type: statut, payment: payment._id }, async () => {
        if (["SUCCESS", "SUCCESSFUL"].includes(statut)) {
          await completePayment(payment, { providerRef: body.txnid || body.order_id, source: "orange_money_webhook" });
          return "complete";
        }
        await failPayment(payment, body.status);
        return "echec";
      });
    }
    res.json({ received: true });
  } catch (err) {
    logger.error("orangeMoneyWebhook:", err.message);
    captureException(err, { controller: "paymentController.orangeMoneyWebhook" });
    res.status(400).json({ message: "Webhook invalide." });
  }
};

// ── Créer un enregistrement de paiement ─────────────────────────────────────
export const createPayment = async (req, res) => {
  try {
    const { booking: bookingId, amount: rawAmount, method, mobileNumber, cardLast4, cardHolder, provider } = req.body;
    const amount = Number(rawAmount);

    // Validation stricte des champs requis
    if (!bookingId)          return res.status(400).json({ message: "bookingId requis." });
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: "Montant invalide." });
    if (!method || !ALLOWED_METHODS.includes(method))
      return res.status(400).json({ message: `Méthode de paiement invalide. Acceptées : ${ALLOWED_METHODS.join(", ")}` });

    // Vérifier que la réservation existe et n'est pas déjà payée
    const booking = await Booking.findById(bookingId);
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.isPaid) return res.status(409).json({ message: "Cette réservation est déjà payée." });

    // Vérifier la propriété : si la réservation a un client assigné, seul ce client (ou un admin) peut payer
    if (booking.client) {
      if (!req.user) {
        return res.status(401).json({ message: "Connectez-vous pour payer cette réservation." });
      }
      if (!agitEnAdmin(req, "finance") && booking.client.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Accès refusé. Vous ne pouvez payer que vos propres réservations." });
      }
    }

    // Vérifier que le montant correspond au montant attendu (± 0.01 USD pour arrondi)
    if (Math.abs(amount - booking.montantTotal) > 0.01) {
      return res.status(400).json({
        message: `Montant incorrect. Attendu : ${booking.montantTotal} ${booking.devise || "USD"}, reçu : ${amount} ${booking.devise || "USD"}.`,
      });
    }

    // Construire les détails de paiement sans données sensibles en clair
    const paymentDetails = {};
    if (["orange_money", "wave", "mtn", "moov"].includes(method) && mobileNumber) {
      paymentDetails.mobileNumber = mobileNumber.replace(/\d(?=\d{2})/g, "*"); // masquer sauf 2 derniers chiffres
      paymentDetails.provider = method;
    }
    if (method === "card") {
      // Le client ne transmet déjà plus que les 4 derniers chiffres (troncature
      // faite dans le navigateur) — le numéro complet ne doit jamais atteindre
      // le serveur, sans quoi la plateforme entrerait inutilement dans le
      // périmètre PCI-DSS.
      paymentDetails.cardLast4 = cardLast4 ? String(cardLast4).slice(-4) : null;
      paymentDetails.cardHolder = cardHolder || null;
      paymentDetails.provider = provider || "card";
    }

    // Empêche la création de plusieurs paiements en attente pour la même réservation
    // (double-clic/retry) — condition unique appliquée aussi en base (index ci-dessous).
    const existingPending = await Payment.findOne({ booking: bookingId, status: { $in: ["pending", "completed"] } });
    if (existingPending) {
      return res.status(409).json({ message: "Un paiement est déjà enregistré pour cette réservation." });
    }

    // Aucun prestataire de paiement réel n'est branché à ce jour (pas de vérification
    // cryptographique de webhook) : on enregistre la demande en "pending" plutôt que de
    // confirmer automatiquement la réservation. Un partenaire/admin doit valider la
    // réception réelle des fonds via recordTransaction/partnerConfirm avant confirmation.
    const payment = await Payment.create({
      booking: bookingId,
      amount,
      devise:  booking.devise || "USD",
      method,
      status:  "pending",
      paymentDetails,
    });

    booking.payment = payment._id;
    await booking.save();

    res.status(202).json({
      payment,
      booking: { _id: booking._id, status: booking.status, isPaid: false },
      message: "Paiement enregistré, en attente de confirmation par le partenaire.",
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Un paiement est déjà enregistré pour cette réservation." });
    }
    logger.error("createPayment:", err);
    captureException(err, { controller: "paymentController.createPayment", bookingId: req.body?.booking });
    res.status(500).json({ message: "Erreur serveur lors du paiement." });
  }
};

// ── Remboursement — filet admin (Booking Engine, 2026-09) ───────────────────
// Pour les cas où aucune automatisation n'a pu s'appliquer (Orange Money,
// espèces...) et où l'admin a traité le remboursement lui-même hors
// plateforme — enregistre l'action réelle au lieu du toast "refund_needed"
// sans suite qui existait jusqu'ici. Voir server/services/payment/refundService.js
// pour la logique (identique à celle utilisée automatiquement ailleurs).
// Depuis le 2026-11-01, un remboursement manuel exige `preuve.reference` (et
// accepte une date et un justificatif) : sans elle, rien n'est enregistré.
export const refundPaymentAdmin = async (req, res) => {
  try {
    const { amount, reason, preuve } = req.body || {};
    const { refundPayment } = await import("../services/payment/refundService.js");
    const result = await refundPayment({
      paymentId: req.params.id, amount, reason, actorId: req.user._id, actorType: "ADMIN", preuve,
    });
    if (!result.ok) return res.status(409).json({ message: result.message, ...(result.preuveRequise ? { code: "PREUVE_REQUISE" } : {}) });
    res.json({ payment: result.payment, automatic: result.automatic });
  } catch (err) {
    logger.error("refundPaymentAdmin:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Obtenir les paiements d'une réservation (auth) ───────────────────────────
// ── Frais du prestataire (lot 6, décision Q5 du 2026-11-28) ─────────────────
// À la charge de VIT GLOBAL, enregistrés à part sur le paiement : ils ne
// modifient ni le montant payé par le client ni la part du partenaire.
// Saisis depuis le relevé du prestataire tant qu'aucun ne les transmet.
export const enregistrerFraisPrestataire = async (req, res) => {
  try {
    const montant = Number(req.body?.montant);
    const devise = String(req.body?.devise || "").toUpperCase().trim();
    if (!(montant >= 0) || !/^[A-Z]{3}$/.test(devise)) return res.status(400).json({ message: "Indiquez un montant positif et une devise (code à 3 lettres)." });
    const payment = await Payment.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ["completed", "partially_refunded", "refunded"] } },
      { $set: { fraisPrestataire: { montant: Math.round(montant * 100) / 100, devise, source: "saisie admin", chargeDe: "vit_global" } } },
      { returnDocument: "after" },
    );
    if (!payment) return res.status(404).json({ message: "Paiement encaissé introuvable." });
    await AuditLog.create({ userId: req.user._id, userRole: "admin", action: "payment.frais_prestataire", resource: "Payment", resourceId: payment._id.toString(), changes: { after: payment.fraisPrestataire }, success: true }).catch(nonBloquant("paymentController"));
    res.json({ payment });
  } catch (err) {
    logger.error("enregistrerFraisPrestataire:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Remboursement d'une réservation annulée, après décision (lot 8) ─────────
// Montant proposé à l'annulation par défaut (Booking.remboursementPropose),
// ou montant fixé par l'admin quand le cas était « à décider ».
export const rembourserReservationAdmin = async (req, res) => {
  try {
    const { montant, devise, reason, preuve } = req.body || {};
    const { rembourserReservation } = await import("../services/payment/refundService.js");
    const result = await rembourserReservation({ bookingId: req.params.bookingId, montant, devise, reason, actorId: req.user._id, preuve });
    if (!result.ok) return res.status(409).json({ message: result.message, details: result.details, ...(result.preuveRequise ? { code: "PREUVE_REQUISE" } : {}) });
    res.json(result);
  } catch (err) {
    logger.error("rembourserReservationAdmin:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

/**
 * Contenu du reçu d'un paiement (lot 7) : montant réellement réglé, dans la
 * devise encaissée, et situation de la réservation ramenée à cette devise au
 * taux enregistré sur le paiement (montants internes en USD).
 */
export function recuDuPaiement(payment, etat) {
  const devise = deviseARegler(payment);
  const taux = payment.reglement?.taux;
  const conv = (x) => arrondiDevise(Number(x || 0) * (taux || 1), taux ? devise : (payment.devise || devise));
  return {
    nature: payment.nature || "integral",
    montant: montantARegler(payment),
    devise: taux ? devise : (payment.devise || devise),
    totalDu: conv(etat.totalDu),
    dejaRegle: conv(etat.regle),
    reste: conv(etat.reste),
    methode: payment.method,
    date: payment.webhookReceivedAt || new Date(),
    referencePaiement: String(payment._id).slice(-8).toUpperCase(),
    conversion: payment.reglement?.conversion ? { taux, source: payment.reglement.source || null, deviseTransaction: payment.transaction?.devise || null, montantTransaction: payment.transaction?.montant ?? null } : null,
  };
}

// ── ADMIN : remboursements proposés à l'annulation (lot 7, 2026-11-28) ──────
// GET ?etat=a_decider (défaut) | decides. Montants internes en USD, et
// `enDevise` : les mêmes dans la devise de la transaction, au taux de
// l'encaissement (2026-12-03) — c'est ce que l'équipe lit et saisit.
export const listerRemboursementsProposes = async (req, res) => {
  try {
    const decides = req.query.etat === "decides";
    const filtre = { "remboursementPropose.regle": { $gt: 0 }, "remboursementPropose.executeLe": decides ? { $ne: null } : null };
    const bookings = await Booking.find(filtre)
      .select("reference type status client montantTotal devise cancelledAt cancelledBy cancelReasonCode cancelReason remboursementPropose modalitesPaiement.mode modalitesPaiement.politiqueAnnulation.libelle")
      .populate("client", "firstName lastName email")
      .populate("remboursementPropose.decidePar", "firstName lastName")
      .sort(decides ? { "remboursementPropose.executeLe": -1 } : { "remboursementPropose.calculeLe": 1 })
      .limit(200).lean();
    const { deviseTransactionDe } = await import("../services/payment/refundService.js");
    const paiements = await Payment.find({ booking: { $in: bookings.map((b) => b._id) }, status: { $in: ["completed", "partially_refunded", "refunded"] } })
      .select("booking reglement createdAt").sort({ createdAt: -1 }).lean();
    const parReservation = new Map();
    for (const p of paiements) {
      const k = String(p.booking);
      if (!parReservation.has(k)) parReservation.set(k, []);
      parReservation.get(k).push(p);
    }
    for (const b of bookings) {
      const tx = deviseTransactionDe(parReservation.get(String(b._id)));
      const conv = (x) => (x == null ? null : tx.taux ? arrondiDevise(Number(x) * tx.taux, tx.devise) : x);
      const rp = b.remboursementPropose || {};
      b.enDevise = { devise: tx.devise, taux: tx.taux, montant: conv(rp.montant), regle: conv(rp.regle), montantExecute: conv(rp.montantExecute) };
    }
    res.json({ remboursements: bookings });
  } catch (err) {
    logger.error("listerRemboursementsProposes:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /booking/:bookingId/refund/classer { motif } : décision « aucun remboursement ».
export const classerRemboursementAdmin = async (req, res) => {
  try {
    const { classerSansRemboursement } = await import("../services/payment/refundService.js");
    const r = await classerSansRemboursement({ bookingId: req.params.bookingId, motif: req.body?.motif, actorId: req.user._id });
    if (!r.ok) return res.status(409).json({ message: r.message });
    await AuditLog.create({ userId: req.user._id, userRole: "admin", action: "booking.refund_declined", resource: "Booking", resourceId: req.params.bookingId, changes: { after: { motif: String(req.body?.motif || "").slice(0, 500) } }, success: true }).catch(nonBloquant("paymentController"));
    res.json({ ok: true, message: "Proposition close sans remboursement." });
  } catch (err) {
    logger.error("classerRemboursementAdmin:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const getBookingPayment = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const booking = await Booking.findById(bookingId).populate("payment");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });

    const isOwner  = booking.client?.toString() === req.user._id.toString();
    const isAdmin  = agitEnAdmin(req, "finance");
    if (!isOwner && !isAdmin) return res.status(403).json({ message: "Accès refusé." });

    // Lot 1 : reste à payer calculé et historique des paiements (acompte, solde).
    const etat = await etatReglement(booking);
    const paiements = await Payment.find({ booking: booking._id, status: { $ne: "expired" } })
      .select("nature amount devise status method transaction.montant transaction.devise reglement.montant reglement.devise reglement.conversion refundedAmount createdAt")
      .sort({ createdAt: 1 }).lean();
    res.json({
      payment: booking.payment || null,
      reglement: { totalDu: etat.totalDu, regle: etat.regle, reste: etat.reste, mode: etat.mode, acompteDu: etat.acompteDu, acompteRegle: etat.acompteRegle, natureSuivante: etat.natureSuivante },
      modalites: booking.modalitesPaiement?.mode ? resumeModalites(booking.modalitesPaiement) : null,
      paiements,
    });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── ADMIN : GET /api/payments/admin/list — tous les paiements ──────────────
// Il n'existait AUCUNE liste des paiements côté admin (audit du 2026-10-05) :
// l'argent encaissé ou échoué n'était visible que commande par commande.
// Les paiements Import/Export (séquestre) restent dans l'onglet Escrow.
export const adminListPayments = async (req, res) => {
  try {
    const { status, method, page = 1, limit = 50 } = req.query;
    const filtre = {};
    if (status && ["pending", "completed", "failed", "refunded", "partially_refunded", "expired"].includes(status)) filtre.status = status;
    if (method && typeof method === "string") filtre.method = method;
    const parPage = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const pageNum = Math.max(Number(page) || 1, 1);

    const [payments, total, parStatut] = await Promise.all([
      Payment.find(filtre)
        .populate("booking", "reference type status montantTotal devise client")
        .populate("serviceRequest", "reference category status")
        .populate("insuranceRequest", "reference status")
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * parPage)
        .limit(parPage)
        .lean(),
      Payment.countDocuments(filtre),
      // `especesPartenaire` : un règlement en espèces est remis AU PARTENAIRE
      // (recordTransaction) — VIT AUTO n'encaisse rien pour des tiers. Le
      // compter dans « Encaissé » gonflait un chiffre d'argent jamais reçu
      // (constat du 2026-12-08) : il est totalisé à part.
      Payment.aggregate([{ $group: { _id: { status: "$status", devise: "$devise", especesPartenaire: { $eq: ["$method", "cash"] } }, n: { $sum: 1 }, montant: { $sum: "$amount" } } }]),
    ]);
    // Justificatifs de remboursement : dossier privé, lus par URL signée.
    for (const p of payments) {
      for (const r of p.remboursements || []) if (r.preuve?.url) r.preuve.url = signedDocumentUrl(r.preuve.url);
    }
    res.json({ payments, total, page: pageNum, pages: Math.max(1, Math.ceil(total / parPage)), parStatut });
  } catch (err) {
    logger.error("adminListPayments:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
