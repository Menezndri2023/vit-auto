// ── Formules et mises en avant sur la facture mensuelle (01/01/2027) ───────
//
// Décision de l'exploitant du 01/01/2027 : aucun moyen de paiement n'est
// branché et les clients paient le partenaire directement ; exiger un virement
// AVANT d'activer une formule faisait attendre le partenaire (et risquait de
// le perdre). Désormais :
//   · la commande active la formule (ou la mise en avant) tout de suite ;
//   · son montant est inscrit au registre (CommissionLedger, platform_fee,
//     transactionType « subscription » ou « boost ») ;
//   · la facture mensuelle le reprend avec les commissions du mois — une seule
//     facture par devise (services/finance/facturationCommissions.js) ;
//   · une facture restée impayée 15 jours après son échéance suspend la
//     formule payée (retour aux droits du Gratuit, rien n'est supprimé) ; le
//     règlement de la facture la rétablit jusqu'à sa date de fin.
import logger from "../../utils/logger.js";
import CommissionLedger from "../../models/CommissionLedger.js";
import Invoice from "../../models/Invoice.js";
import Subscription from "../../models/Subscription.js";
import Notification from "../../models/Notification.js";
import { notifyAdmins } from "../../utils/notifyAdmins.js";
import { nonBloquant } from "../../utils/nonBloquant.js";
import { formaterMontant } from "../../utils/montantLocal.js";
import { LIBELLE_PLAN } from "../../constants/planFeatures.js";
import { LIBELLES_PALIER } from "../../constants/miseEnAvant.js";
import { planActifDe } from "../planAccess.js";
import { synchroniserRangAnnonces } from "../fondateur.js";

export const DELAI_SUSPENSION_JOURS = 15;
const JOUR_MS = 24 * 3600 * 1000;

const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « janvier 2027 » : mois dont la facture reprendra une commande passée à `date`. */
export const moisDeFacturation = (date = new Date()) => `${MOIS_FR[date.getMonth()]} ${date.getFullYear()}`;

/** Échéance de cette facture : le 15 du mois suivant (comme facturationCommissions). */
export const echeanceDeFacturation = (date = new Date()) => new Date(date.getFullYear(), date.getMonth() + 1, 15);

export const libelleAbonnement = (planTier, dureeMois) =>
  `Abonnement ${LIBELLE_PLAN[planTier] || planTier} — ${dureeMois} mois`;

export const libelleMiseEnAvant = (tier) => tier === "pack_une_5"
  ? "Mises en avant — pack de 5 « À la une » 7 jours"
  : `Mise en avant ${LIBELLES_PALIER[tier] || tier}`;

/**
 * Inscrit une commande au registre, pour la prochaine facture mensuelle.
 * Idempotent (index unique transactionId + transactionType) : une commande
 * n'est jamais inscrite deux fois. Montant nul (code promo à 100 %) : rien.
 */
export async function inscrireAuRegistre({ partnerId, type, entreeId, montant, devise, reference, libelle, date = new Date() }) {
  if (!(Number(montant) > 0)) return null;
  if (!["subscription", "boost"].includes(type)) throw new Error(`Type de commande inconnu : ${type}`);
  return CommissionLedger.findOneAndUpdate(
    { transactionId: String(entreeId), transactionType: type },
    { $setOnInsert: {
      partnerId, grossAmount: montant, commissionRate: 100, commissionAmount: montant, currency: devise,
      type: "platform_fee", status: "pending", reference, libelle, createdAt: date, updatedAt: date,
    } },
    { upsert: true, returnDocument: "after" },
  );
}

/**
 * Commandes inscrites et pas encore facturées — « à facturer » côté partenaire,
 * « annulables » côté administration.
 */
export async function commandesAFacturer({ partnerId = null } = {}) {
  const filtre = { transactionType: { $in: ["subscription", "boost"] }, status: "pending", invoice: null };
  if (partnerId) filtre.partnerId = partnerId;
  return CommissionLedger.find(filtre).sort({ createdAt: -1 }).limit(500).lean();
}

/** Formule payée suspendue pour impayé ? (bloque une nouvelle commande) */
export const suspendueImpaye = (sub) => Boolean(sub?.planDetails?.suspendueImpaye?.facture);

async function prevenir(userId, titre, message, lien = "/vendor/dashboard?tab=finances") {
  const doc = await Notification.create({ user: userId, type: "system", titre, message, lien }).catch(() => null);
  if (doc && global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", { _id: doc._id, type: doc.type, titre, message, lien, lu: false, createdAt: doc.createdAt });
  }
}

/**
 * Suspend la formule PAYÉE des partenaires dont une facture reste impayée
 * 15 jours après son échéance. Une fois par facture : la formule suspendue
 * garde la référence de la facture en cause, effacée à son règlement.
 * L'offre Partenaire Fondateur n'est pas concernée (elle n'est pas facturée).
 */
export async function suspendreFormulesImpayees(maintenant = new Date()) {
  const limite = new Date(maintenant.getTime() - DELAI_SUSPENSION_JOURS * JOUR_MS);
  const factures = await Invoice.find({
    status: { $in: ["pending", "partially_paid", "overdue"] },
    dueDate: { $lt: limite },
  }).sort({ dueDate: 1 }).select("partner reference dueDate totalCommission montantRegle devise").lean();

  let suspendues = 0;
  const vus = new Set();
  for (const f of factures) {
    const cle = String(f.partner);
    if (vus.has(cle)) continue;
    vus.add(cle);
    const sub = await Subscription.findOne({ vendor: f.partner });
    if (!sub || !planActifDe(sub) || sub.planDetails.isTrial || suspendueImpaye(sub)) continue;

    const r = await Subscription.updateOne(
      { _id: sub._id, "planDetails.isActive": true, "planDetails.suspendueImpaye.facture": { $in: [null, undefined] } },
      { $set: {
        "planDetails.isActive": false,
        "planDetails.suspendueImpaye": { facture: f._id, reference: f.reference, le: maintenant },
      } },
    );
    if (!r.modifiedCount) continue;
    suspendues += 1;
    await synchroniserRangAnnonces(f.partner, maintenant).catch(nonBloquant("facturationFormules"));
    const reste = Math.max((f.totalCommission || 0) - (f.montantRegle || 0), 0);
    const formule = LIBELLE_PLAN[sub.plan] || sub.plan;
    await prevenir(f.partner, `Formule ${formule} suspendue`,
      `Votre facture ${f.reference} (${formaterMontant(reste, f.devise)} restant à régler) n'est pas réglée ${DELAI_SUSPENSION_JOURS} jours après son échéance : votre formule ${formule} est suspendue et votre compte revient aux droits de l'Espace Gratuit. Rien n'est supprimé : tout redevient actif dès le règlement de la facture.`);
    await notifyAdmins("dossier_admin", "Formule suspendue pour impayé",
      `Facture ${f.reference} impayée ${DELAI_SUSPENSION_JOURS} jours après l'échéance : formule ${formule} suspendue.`,
      "/admin?tab=factures").catch(nonBloquant("facturationFormules"));
  }
  if (suspendues) logger.info(`[facturationFormules] ${suspendues} formule(s) suspendue(s) pour impayé`);
  return { suspendues };
}

/**
 * Au règlement complet d'une facture : rétablit la formule qu'elle avait fait
 * suspendre, jusqu'à sa date de fin (une formule échue entre-temps ne revient
 * pas — il faut la renouveler).
 */
export async function retablirFormuleApresReglement(invoice, maintenant = new Date()) {
  if (invoice?.status !== "paid") return false;
  const sub = await Subscription.findOne({ vendor: invoice.partner, "planDetails.suspendueImpaye.facture": invoice._id });
  if (!sub) return false;
  const encoreValable = sub.planDetails.endDate && new Date(sub.planDetails.endDate) > maintenant;
  await Subscription.updateOne({ _id: sub._id }, {
    $set: { "planDetails.isActive": Boolean(encoreValable), "planDetails.suspendueImpaye": { facture: null, reference: null, le: null } },
  });
  await synchroniserRangAnnonces(invoice.partner, maintenant).catch(nonBloquant("facturationFormules"));
  const formule = LIBELLE_PLAN[sub.plan] || sub.plan;
  await prevenir(invoice.partner, encoreValable ? `Formule ${formule} rétablie` : "Facture réglée",
    encoreValable
      ? `Merci : la facture ${invoice.reference} est réglée, votre formule ${formule} est de nouveau active jusqu'au ${new Date(sub.planDetails.endDate).toLocaleDateString("fr-FR")}.`
      : `Merci : la facture ${invoice.reference} est réglée. Votre formule ${formule} est arrivée à son terme : renouvelez-la depuis Mon compte › Ma formule.`,
    "/profile?onglet=formule");
  return Boolean(encoreValable);
}

/**
 * Reprise ponctuelle (accord de l'exploitant, 01/01/2027) : une commande
 * d'abonnement « confirmée » par l'administration SANS paiement reçu (le
 * bouton valait « argent reçu », il a été compris comme « accepter la
 * demande »). Sa confirmation est retirée (règlement → « rejeté », motif
 * consigné), la formule reste active, et le montant part au registre pour la
 * facture du mois de la commande. Ne touche que les références données, et
 * seulement si le seul règlement est une confirmation admin sans référence
 * bancaire — un vrai virement rapproché n'est jamais repris.
 */
export async function reporterSurFactureMensuelle(references = []) {
  const ReglementVitAuto = (await import("../../models/ReglementVitAuto.js")).default;
  const bilan = [];
  for (const reference of references) {
    const sub = await Subscription.findOne({ "paymentHistory.reference": reference });
    const entree = sub?.paymentHistory.find((h) => h.reference === reference);
    if (!entree || entree.status !== "completed") { bilan.push({ reference, fait: false, raison: "commande absente ou non confirmée" }); continue; }
    const reglements = await ReglementVitAuto.find({ "cible.type": "abonnement", "cible.entree": entree._id, statut: "confirme" });
    const confirmationSeule = reglements.length > 0 && reglements.every((r) => r.origine === "saisie_admin" && !r.referenceBancaire && !r.preuve?.url);
    if (!confirmationSeule) { bilan.push({ reference, fait: false, raison: "règlement réel ou absent : rien n'est repris" }); continue; }
    for (const r of reglements) {
      r.statut = "rejete";
      r.motifRejet = "Confirmation sans paiement reçu : montant reporté sur la facture mensuelle (décision de l'exploitant du 01/01/2027).";
      await r.save();
    }
    entree.status = "facture";
    entree.facturation = "facture_mensuelle";
    await sub.save();
    await inscrireAuRegistre({
      partnerId: sub.vendor, type: "subscription", entreeId: entree._id, montant: entree.amount, devise: entree.devise,
      reference, libelle: libelleAbonnement(entree.planTier, entree.dureeMois || 1), date: entree.paidAt || new Date(),
    });
    await prevenir(sub.vendor, "Votre abonnement sera sur votre facture mensuelle",
      `Bonne nouvelle : plus besoin de virement avant d'utiliser votre formule. Votre ${libelleAbonnement(entree.planTier, entree.dureeMois || 1)} (${formaterMontant(entree.amount, entree.devise)}) reste active et figurera sur votre facture de ${moisDeFacturation(entree.paidAt || new Date())}, à régler avant le ${echeanceDeFacturation(entree.paidAt || new Date()).toLocaleDateString("fr-FR")}.`);
    bilan.push({ reference, fait: true });
  }
  logger.info(`[facturationFormules] reprise des commandes confirmées sans paiement : ${JSON.stringify(bilan)}`);
  return bilan;
}
