// ── Échéance des formules : reconduction et rappels (exploitant, 01/01/2027) ─
//
// Reconduction automatique (décision du 01/01/2027, après la facture
// mensuelle) : à sa date de fin, une formule payée (Pro, Premium) repart pour
// la MÊME durée, au prix de la grille du pays, sur la facture du mois où la
// nouvelle période démarre — SAUF si le partenaire a arrêté le renouvellement
// (Mon compte › Ma formule) ou si une facture échue reste impayée. Un essai
// n'est jamais reconduit ; une commande passée avant cette décision non plus
// (`renouvellementAuto` faux tant que le partenaire ne l'active pas).
// Rappels, une fois chacun, dans l'application et par e-mail :
//   - 7 jours puis 3 jours avant la fin : « se renouvelle le … » ou « se
//     termine le … » (arrêtée, bloquée par un impayé, essai) ;
//   - une fois la formule terminée sans reconduction (dans les 2 jours) ;
//   - 30 jours avant la fin de l'Offre Partenaire Fondateur.
// WhatsApp (modèle approuvé `rappel_formule_partenaire`, « se termine le …
// Renouvelez-la ») : seulement quand la formule va VRAIMENT s'arrêter — un
// partenaire dont la formule se reconduit n'a rien à faire.
import Subscription from "../models/Subscription.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import Invoice from "../models/Invoice.js";
import User from "../models/User.js";
import { LIBELLE_PLAN } from "../constants/planFeatures.js";
import { moisFactures, DUREES_ABONNEMENT } from "../constants/subscriptionPlans.js";
import { getSubscriptionOffer } from "./pricingEngine.js";
import { formaterMontant } from "../utils/montantLocal.js";
import { referenceCommande } from "./finance/reglementsVitAuto.js";
import { inscrireAuRegistre, libelleAbonnement, moisDeFacturation } from "./finance/facturationFormules.js";
import { idsFondateursActifs, finOffreFondateur } from "./fondateur.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { envoyerBilansMisesEnAvant } from "./miseEnAvant.js";
import { nonBloquant } from "../utils/nonBloquant.js";

const JOUR = 24 * 3600 * 1000;
export const RAPPELS_JOURS = [7, 3];
export const RAPPEL_FONDATEUR_JOURS = 30;
// Fenêtre du message « formule terminée » : au-delà, le partenaire a déjà vu
// son compte changer — un message tardif n'apprendrait plus rien.
const FIN_RECENTE_JOURS = 2;
// La reconduction part dans les 12 heures qui précèdent la fin (le cycle
// tourne toutes les 6 h) : la nouvelle période s'ajoute à la date de fin,
// sans un jour perdu ni un jour de coupure.
const AVANCE_RECONDUCTION_MS = 12 * 3600 * 1000;
const PLANS_RECONDUCTIBLES = ["business", "exportateur"];

const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" });
const jours = (n) => `${n} jour${n > 1 ? "s" : ""}`;
const cle = (type, date) => `${type}:${new Date(date).toISOString().slice(0, 10)}`;

/** Textes des rappels (exportés pour les tests). */
export function texteRappel(type, { plan, fin, essai = false, joursRestants = 0, auto = false, impaye = null, duree = 1, montant = "", mois = "" }) {
  const nom = LIBELLE_PLAN[plan] || plan;
  const date = dateFr(fin);
  if (type === "fin") {
    return {
      titre: essai ? `Votre essai ${nom} est terminé` : `Votre formule ${nom} est terminée`,
      message: `${essai ? `Votre essai de la formule ${nom}` : `Votre formule ${nom}`} s'est arrêtée le ${date}, sans renouvellement. Vos annonces restent en ligne ; les outils et avantages de la formule ${nom} ne sont plus actifs. Pour la reprendre (1, 6 ou 12 mois) : page Tarifs.`,
    };
  }
  if (type === "f30") {
    return {
      titre: `Votre Offre Partenaire Fondateur se termine le ${date}`,
      message: `L'Espace Pro vous est offert jusqu'au ${date} (dans ${jours(joursRestants)}). Pour le garder ensuite, commandez dès maintenant la formule Pro (1, 6 ou 12 mois) : elle prendra le relais le ${date}, sans interruption, et figurera sur la facture mensuelle du mois où elle démarre. Sans commande, votre compte passera à l'Espace Gratuit à cette date.`,
    };
  }
  if (type === "reconduite") {
    return {
      titre: `Votre formule ${nom} est renouvelée`,
      message: `Votre formule ${nom} est renouvelée pour ${duree} mois, jusqu'au ${date}. Le montant (${montant}) figurera sur votre facture de ${mois}. Pour arrêter le renouvellement automatique : Mon compte › Ma formule.`,
    };
  }
  if (auto && !essai) {
    return {
      titre: `Votre formule ${nom} se renouvelle le ${date}`,
      message: `Votre formule ${nom} se renouvelle automatiquement le ${date} (dans ${jours(joursRestants)}) pour ${duree} mois (${montant}), sur votre facture mensuelle. Rien à faire pour la garder. Pour l'arrêter, avant cette date : Mon compte › Ma formule.`,
    };
  }
  if (impaye && !essai) {
    return {
      titre: `Votre formule ${nom} se termine le ${date}`,
      message: `Votre formule ${nom} se termine le ${date} (dans ${jours(joursRestants)}) : elle ne peut pas être renouvelée tant que la facture ${impaye} n'est pas réglée. Réglez-la avant cette date (Tableau de bord › Finances) pour que votre formule continue sans interruption.`,
    };
  }
  return essai
    ? {
      titre: `Votre essai ${nom} se termine le ${date}`,
      message: `Votre essai de la formule ${nom} se termine le ${date} (dans ${jours(joursRestants)}). Pour continuer sans interruption, choisissez la formule ${nom} (1, 6 ou 12 mois) sur la page Tarifs : elle est active dès la commande et figure sur votre facture mensuelle.`,
    }
    : {
      titre: `Votre formule ${nom} se termine le ${date}`,
      message: `Votre formule ${nom} se termine le ${date} (dans ${jours(joursRestants)}). Sans renouvellement, elle s'arrête à cette date. Pour la prolonger de 1, 6 ou 12 mois, cliquez sur « Renouveler ma formule » : la nouvelle période s'ajoute au ${date}, sans perdre un jour, et figure sur votre facture mensuelle.`,
    };
}

// Réserve la clé AVANT l'envoi : deux passages simultanés n'envoient jamais
// deux fois le même rappel (le second ne trouve plus la clé absente).
async function reserver(Modele, filtre, valeur) {
  const r = await Modele.updateOne({ ...filtre, rappelsEnvoyes: { $ne: valeur } }, { $addToSet: { rappelsEnvoyes: valeur } });
  return r.modifiedCount === 1;
}

async function prevenir(userId, { titre, message }, lien) {
  const doc = await Notification.create({ user: userId, type: "formule_echeance", titre, message, lien });
  if (global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", { _id: doc._id, type: doc.type, titre, message, lien, lu: false, createdAt: doc.createdAt });
  }
}

/** Référence de la plus ancienne facture échue non réglée du partenaire, ou null. */
export async function factureEchueImpayee(partnerId, maintenant = new Date()) {
  const f = await Invoice.findOne({ partner: partnerId, status: { $in: ["pending", "partially_paid", "overdue"] }, dueDate: { $lt: maintenant } })
    .sort({ dueDate: 1 }).select("reference").lean();
  return f ? (f.reference || "en attente") : null;
}

// Durée de la dernière commande de cette formule (1, 6 ou 12 mois).
function dureeDerniereCommande(sub) {
  const h = [...(sub.paymentHistory || [])].reverse()
    .find((e) => e.planTier === sub.plan && ["facture", "completed"].includes(e.status));
  return DUREES_ABONNEMENT.includes(h?.dureeMois) ? h.dureeMois : 1;
}

// Prix de la reconduction : grille du pays, dans sa devise (aucune conversion).
async function prixReconduction(sub) {
  const u = await User.findById(sub.vendor).select("country").lean();
  const offre = await getSubscriptionOffer(sub.plan, String(u?.country || "MA").toUpperCase());
  if (!offre) return null;
  const duree = dureeDerniereCommande(sub);
  return { duree, montant: offre.montant * moisFactures(duree), devise: offre.devise };
}

// WhatsApp : modèle approuvé `rappel_formule_partenaire` (silencieux sans numéro).
async function whatsappFinProche(userId, formule, fin) {
  const { dispatch } = await import("../queue/index.js");
  await dispatch.rappelFormulePartenaire(userId, { formule, date: dateFr(fin) });
}

/**
 * Reconduit les formules payées qui arrivent à leur fin (renouvellement
 * automatique actif, aucune facture échue impayée). Chacune une fois par
 * période (clé « reconduite:<fin> »).
 */
export async function reconduireFormules(maintenant = new Date()) {
  const t = maintenant.getTime();
  const subs = await Subscription.find({
    plan: { $in: PLANS_RECONDUCTIBLES }, renouvellementAuto: true,
    "planDetails.isActive": true, "planDetails.isTrial": { $ne: true },
    "planDetails.suspendueImpaye.facture": null,
    "planDetails.endDate": { $gt: new Date(t - FIN_RECENTE_JOURS * JOUR), $lte: new Date(t + AVANCE_RECONDUCTION_MS) },
  });
  let reconduites = 0, bloquees = 0;
  const { activerPlanPaye } = await import("../controllers/subscriptionController.js");
  for (const sub of subs) {
    const fin = new Date(sub.planDetails.endDate);
    if (await factureEchueImpayee(sub.vendor, maintenant)) { bloquees += 1; continue; }
    const prix = await prixReconduction(sub);
    if (!prix) { logger.error(`[Reconduction] tarif introuvable pour ${sub.plan} (${sub.vendor})`); continue; }
    if (!await reserver(Subscription, { _id: sub._id }, cle("reconduite", fin))) continue;

    const demarre = new Date(Math.max(t, fin.getTime()));
    sub.paymentHistory.push({
      planTier: sub.plan, amount: prix.montant, devise: prix.devise, method: "reconduction",
      paidAt: maintenant, status: "pending", dureeMois: prix.duree, facturation: "facture_mensuelle",
      period: `${demarre.getFullYear()}-${String(demarre.getMonth() + 1).padStart(2, "0")}`,
    });
    const entree = sub.paymentHistory[sub.paymentHistory.length - 1];
    entree.reference = referenceCommande("abonnement", entree);
    sub.rappelsEnvoyes.addToSet(cle("reconduite", fin));
    await sub.save();

    const r = await activerPlanPaye(sub, entree, { statutFinal: "facture", reconduction: true });
    if (!r.ok) { logger.error(`[Reconduction] activation refusée (${sub.vendor}) : ${r.message}`); continue; }
    await inscrireAuRegistre({
      partnerId: sub.vendor, type: "subscription", entreeId: entree._id, montant: prix.montant, devise: prix.devise,
      reference: entree.reference, libelle: libelleAbonnement(sub.plan, prix.duree), date: demarre,
    });
    await prevenir(sub.vendor, texteRappel("reconduite", {
      plan: sub.plan, fin: r.subscription.planDetails.endDate, duree: prix.duree,
      montant: formaterMontant(prix.montant, prix.devise), mois: moisDeFacturation(demarre),
    }), "/profile?onglet=formule").catch((e) => logger.error("[Reconduction] notification :", e.message));
    reconduites += 1;
  }
  return { reconduites, bloquees };
}

/** Un passage : envoie les rappels dus, une fois chacun. */
export async function envoyerRappelsFormules(maintenant = new Date()) {
  const t = maintenant.getTime();
  const bilan = { j7: 0, j3: 0, fin: 0, f30: 0 };

  // 1. Formules et essais qui se terminent dans les 7 jours.
  const bientot = await Subscription.find({
    plan: { $ne: "free" }, "planDetails.isActive": true,
    "planDetails.endDate": { $gt: maintenant, $lte: new Date(t + RAPPELS_JOURS[0] * JOUR) },
  }).select("vendor plan planDetails rappelsEnvoyes renouvellementAuto paymentHistory").lean();
  for (const sub of bientot) {
    const fin = new Date(sub.planDetails.endDate);
    const joursRestants = Math.max(1, Math.ceil((fin.getTime() - t) / JOUR));
    // Le rappel le plus proche seulement : à 2 jours de la fin, un « J-7 »
    // jamais parti (serveur arrêté) ne part plus — seul le « J-3 » a un sens.
    const type = joursRestants <= RAPPELS_JOURS[1] ? "j3" : "j7";
    if (!await reserver(Subscription, { _id: sub._id }, cle(type, fin))) continue;
    const essai = !!sub.planDetails.isTrial;
    const reconductible = !essai && sub.renouvellementAuto && PLANS_RECONDUCTIBLES.includes(sub.plan);
    const impaye = reconductible ? await factureEchueImpayee(sub.vendor, maintenant) : null;
    const auto = reconductible && !impaye;
    const prix = auto ? await prixReconduction(sub) : null;
    const texte = texteRappel(type, {
      plan: sub.plan, fin, essai, joursRestants, auto, impaye,
      duree: prix?.duree, montant: prix ? formaterMontant(prix.montant, prix.devise) : "",
    });
    await prevenir(sub.vendor, texte, auto ? "/profile?onglet=formule" : "/plans")
      .then(() => { bilan[type] += 1; })
      .catch((e) => logger.error(`[Rappels formules] ${type} :`, e.message));
    if (!auto) await whatsappFinProche(sub.vendor, LIBELLE_PLAN[sub.plan] || sub.plan, fin).catch(nonBloquant("rappelsFormules"));
  }

  // 2. Formules arrivées à leur terme depuis moins de 2 jours, non
  // renouvelées. Rien ne désactive une formule à son terme (c'est la date qui
  // compte) : `isActive` encore vrai écarte une formule retirée par
  // l'administration ou suspendue pour impayé, qui ont eu leur propre message.
  const terminees = await Subscription.find({
    plan: { $ne: "free" }, "planDetails.isActive": true,
    "planDetails.endDate": { $gt: new Date(t - FIN_RECENTE_JOURS * JOUR), $lte: maintenant },
    "planDetails.suspendueImpaye.facture": null,
  }).select("vendor plan planDetails rappelsEnvoyes").lean();
  for (const sub of terminees) {
    const fin = new Date(sub.planDetails.endDate);
    if (!await reserver(Subscription, { _id: sub._id }, cle("fin", fin))) continue;
    await prevenir(sub.vendor, texteRappel("fin", { plan: sub.plan, fin, essai: !!sub.planDetails.isTrial }), "/plans")
      .then(() => { bilan.fin += 1; })
      .catch((e) => logger.error("[Rappels formules] fin :", e.message));
  }

  // 3. Offre Partenaire Fondateur qui se termine dans les 30 jours.
  for (const userId of await idsFondateursActifs(maintenant)) {
    const fin = await finOffreFondateur(userId);
    if (!fin || fin.getTime() <= t || fin.getTime() - t > RAPPEL_FONDATEUR_JOURS * JOUR) continue;
    // Relais déjà commandé : une formule payée court au-delà de l'offre.
    const sub = await Subscription.findOne({ vendor: userId }).select("plan planDetails").lean();
    if (sub && sub.plan !== "free" && sub.planDetails?.isActive && new Date(sub.planDetails.endDate) > fin) continue;
    if (!await reserver(PartnerOnboarding, { userId, isFoundingPartner: true }, cle("f30", fin))) continue;
    const joursRestants = Math.max(1, Math.ceil((fin.getTime() - t) / JOUR));
    await prevenir(userId, texteRappel("f30", { plan: "business", fin, joursRestants }), "/plans")
      .then(() => { bilan.f30 += 1; })
      .catch((e) => logger.error("[Rappels formules] fondateur :", e.message));
    await whatsappFinProche(userId, "Offre Partenaire Fondateur", fin).catch(nonBloquant("rappelsFormules"));
  }
  return bilan;
}

let _interval = null;
export function startRappelsFormulesScheduler() {
  if (_interval) return;
  // La reconduction passe AVANT les rappels : une formule reconduite ne
  // reçoit pas de message « terminée ».
  // Bilans des mises en avant terminées (lot F3b) : même cycle, même verrou.
  const cycle = () => avecVerrou("rappelsFormules", 30 * 60 * 1000, async () => ({
    ...await reconduireFormules(), ...await envoyerRappelsFormules(), ...await envoyerBilansMisesEnAvant(),
  }))
    .then((x) => {
      const b = x?.result;
      if (b && b.reconduites + b.bloquees + b.j7 + b.j3 + b.fin + b.f30 + b.bilansMisesEnAvant > 0) logger.info(`[Formules] reconduites : ${b.reconduites}, bloquées (impayé) : ${b.bloquees}, J-7 : ${b.j7}, J-3 : ${b.j3}, terminées : ${b.fin}, Fondateur J-30 : ${b.f30}, bilans de mise en avant : ${b.bilansMisesEnAvant}.`);
    })
    .catch(nonBloquant("rappelsFormules"));
  setTimeout(cycle, 11 * 60 * 1000);
  _interval = setInterval(cycle, 6 * 3600 * 1000);
}
