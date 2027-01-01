// ── Rappels d'échéance des formules (exploitant, 01/01/2027) ────────────────
//
// Une formule payée (Pro, Premium) ou un essai s'ARRÊTE à sa date de fin si le
// partenaire ne clique pas sur « Renouveler » : aucun renouvellement
// automatique. Pour qu'il ne le découvre pas après coup, il est prévenu :
//   - 7 jours puis 3 jours avant la fin (formules et essais) ;
//   - une fois la formule terminée (dans les 2 jours qui suivent) ;
//   - 30 jours avant la fin de l'Offre Partenaire Fondateur, qui comprend
//     l'Espace Pro : il peut alors commander la formule Pro, qui prendra le
//     relais à la fin de l'offre (voir activatePlan).
// Chaque rappel part UNE fois (clé enregistrée avant l'envoi), dans
// l'application et par e-mail — type « formule_echeance », envoyé même à qui a
// coupé les rappels par e-mail (TYPES_TRANSACTION). WhatsApp : pas encore, il
// faut un modèle de message approuvé par Meta.
import Subscription from "../models/Subscription.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import { LIBELLE_PLAN } from "../constants/planFeatures.js";
import { idsFondateursActifs, finOffreFondateur } from "./fondateur.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";

const JOUR = 24 * 3600 * 1000;
export const RAPPELS_JOURS = [7, 3];
export const RAPPEL_FONDATEUR_JOURS = 30;
// Fenêtre du message « formule terminée » : au-delà, le partenaire a déjà vu
// son compte changer — un message tardif n'apprendrait plus rien.
const FIN_RECENTE_JOURS = 2;

const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" });
const jours = (n) => `${n} jour${n > 1 ? "s" : ""}`;
const cle = (type, date) => `${type}:${new Date(date).toISOString().slice(0, 10)}`;

/** Textes des rappels (exportés pour les tests). */
export function texteRappel(type, { plan, fin, essai = false, joursRestants = 0 }) {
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

/** Un passage : envoie les rappels dus, une fois chacun. */
export async function envoyerRappelsFormules(maintenant = new Date()) {
  const t = maintenant.getTime();
  const bilan = { j7: 0, j3: 0, fin: 0, f30: 0 };

  // 1. Formules et essais qui se terminent dans les 7 jours.
  const bientot = await Subscription.find({
    plan: { $ne: "free" }, "planDetails.isActive": true,
    "planDetails.endDate": { $gt: maintenant, $lte: new Date(t + RAPPELS_JOURS[0] * JOUR) },
  }).select("vendor plan planDetails rappelsEnvoyes").lean();
  for (const sub of bientot) {
    const fin = new Date(sub.planDetails.endDate);
    const joursRestants = Math.max(1, Math.ceil((fin.getTime() - t) / JOUR));
    // Le rappel le plus proche seulement : à 2 jours de la fin, un « J-7 »
    // jamais parti (serveur arrêté) ne part plus — seul le « J-3 » a un sens.
    const type = joursRestants <= RAPPELS_JOURS[1] ? "j3" : "j7";
    if (!await reserver(Subscription, { _id: sub._id }, cle(type, fin))) continue;
    await prevenir(sub.vendor, texteRappel(type, { plan: sub.plan, fin, essai: !!sub.planDetails.isTrial, joursRestants }), "/plans")
      .then(() => { bilan[type] += 1; })
      .catch((e) => logger.error(`[Rappels formules] ${type} :`, e.message));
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
  }
  return bilan;
}

let _interval = null;
export function startRappelsFormulesScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("rappelsFormules", 30 * 60 * 1000, () => envoyerRappelsFormules())
    .then((x) => {
      const b = x?.result;
      if (b && b.j7 + b.j3 + b.fin + b.f30 > 0) logger.info(`[Rappels formules] J-7 : ${b.j7}, J-3 : ${b.j3}, terminées : ${b.fin}, Fondateur J-30 : ${b.f30}.`);
    })
    .catch(nonBloquant("rappelsFormules"));
  setTimeout(cycle, 11 * 60 * 1000);
  _interval = setInterval(cycle, 6 * 3600 * 1000);
}
