// ── Préavis de la grille de l'Espace Gratuit (exploitant, 23/12/2026) ──
//
// La grille gratuit (location, chauffeur, loisirs 15 %, vente 3 %, pièces et
// leasing 7 %, import-export 5 %) s'applique dès l'inscription aux comptes
// créés depuis `commissions.gratuitDepuis`. Les comptes plus anciens la
// paient à partir de `commissions.gratuitAnciensDepuis` (fin de l'Offre
// Partenaire Fondateur, 01/07/2027). Le préavis part 30 jours AVANT cette date,
// jamais au déploiement (exploitant, 25/12/2026) : chacun de ceux qu'elle
// concerne (ni Offre Partenaire Fondateur en cours ni abonnement actif) est
// prévenu UNE fois, dans l'application et par e-mail, avec SES taux
// d'aujourd'hui et ceux qui s'appliqueront.
// Rien ne change pour les réservations déjà conclues (commissionFigee).
import PricingConfig from "../models/PricingConfig.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { CLAUSE_COMPTE_DE_TEST } from "../utils/comptesDeTest.js";
import { sendEmail } from "../config/email.js";
import { baseEmail } from "./communication/templates/shared/base.js";
import { escapeHtml } from "./communication/templates/shared/components.js";
import { commissionsDuPartenaire, getConfig, datesGrilleGratuit } from "./pricingEngine.js";
import { etatOffre } from "./offreFondateur.js";
import { EMAIL_COMPTE_DEMO } from "./demo/annoncesDemo.js";
import { runOnceMigration } from "../utils/runOnceMigration.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";

const ANCIENNE_DATE = "2027-07-01T00:00:00.000Z";
const JOUR = 24 * 3600 * 1000;

// Ligne de commission par métier du partenaire (mêmes libellés que « Ma formule »).
export const LIBELLE_METIER = {
  location: "Location", chauffeur: "Chauffeur", activite: "Loisirs", essai: "Vente de véhicules",
  piece: "Pièces", leasing: "Leasing / crédit", import_export: "Autres prestations import-export",
};
const METIERS_PAR_ACTIVITE = {
  loueur: ["location"], vendeur: ["essai", "leasing"], exportateur: ["import_export"],
  chauffeur: ["chauffeur"], loisirs: ["activite"], pieces: ["piece"],
};
const pct = (t) => `${(Math.round(t * 1000) / 10).toLocaleString("fr-FR")} %`;
export const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" });

/**
 * Passage à la grille gratuit « dès maintenant » : un document de
 * configuration qui porte encore l'ancienne date (01/07/2027) prend les
 * dates du lot 3 ; la fin du préavis n'est jamais à moins de 30 jours.
 * Une date choisie par l'administration n'est pas touchée.
 */
export async function appliquerDatesGrilleGratuite(maintenant = new Date()) {
  const doc = await PricingConfig.findOne({ key: "global" }).select("commissions.gratuitDepuis").lean();
  if (!doc) return { modifie: false };
  const actuelle = doc.commissions?.gratuitDepuis ? new Date(doc.commissions.gratuitDepuis).toISOString() : null;
  if (actuelle && actuelle !== ANCIENNE_DATE) return { modifie: false };
  const defaut = DEFAULT_PRICING_CONFIG.commissions;
  const nouveaux = new Date(defaut.gratuitDepuis);
  const minimum = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate()) + 31 * JOUR);
  const anciens = new Date(Math.max(new Date(defaut.gratuitAnciensDepuis).getTime(), minimum.getTime()));
  await PricingConfig.updateOne({ key: "global" }, { $set: {
    "commissions.gratuitDepuis": nouveaux, "commissions.gratuitAnciensDepuis": anciens,
  } });
  return { modifie: true, nouveaux, anciens };
}

// Métiers du partenaire présents dans ses taux (tous, à défaut).
function metiersDe(p, grille) {
  const activites = [p.partnerActivity || p.activity, ...(p.partnerActivities || [])].filter(Boolean);
  const choisis = [...new Set(activites.flatMap((a) => METIERS_PAR_ACTIVITE[a] || []))].filter((m) => grille[m] != null);
  return choisis.length ? choisis : Object.keys(grille);
}

/** Texte du préavis pour un partenaire : lignes « métier : avant → après ». */
export function textePreavis({ commissions, metiers, offreOuverte, finOffre }) {
  const date = dateFr(commissions.aPartirDu);
  const lignes = metiers
    .filter((m) => commissions.future[m] != null && commissions.future[m] !== commissions.actuelle[m])
    .map((m) => ({ metier: LIBELLE_METIER[m] || m, avant: pct(commissions.actuelle[m]), apres: pct(commissions.future[m]) }));
  const resume = lignes.map((l) => `${l.metier} ${l.avant} → ${l.apres}`).join(", ");
  const garder = offreOuverte
    ? `Pour garder vos taux actuels : l'Offre Partenaire Fondateur (gratuite, ouverte jusqu'au ${dateFr(finOffre)}) ou l'Espace Pro.`
    : "Pour garder vos taux actuels : l'Espace Pro.";
  return {
    date, lignes,
    titre: `Votre commission évolue le ${date}`,
    message: `Sans offre ni abonnement, la grille de l'Espace Gratuit s'appliquera à votre compte à partir du ${date} : ${resume}. Vos réservations déjà conclues gardent leur taux. ${garder}`,
  };
}

// Corps de l'e-mail (même présentation que le préavis de grille versionnée,
// services/grilleTarifaire.js).
export function corpsEmailPreavis({ prenom, texte, offreOuverte, finOffre, lien }) {
  const lignes = texte.lignes.map((l) => `<li>${escapeHtml(l.metier)} : ${escapeHtml(l.avant)} aujourd'hui → <strong>${escapeHtml(l.apres)}</strong> à partir du ${escapeHtml(texte.date)}</li>`).join("");
  const garder = offreOuverte
    ? `<li><strong>Offre Partenaire Fondateur</strong> : gratuite, ouverte jusqu'au ${escapeHtml(finOffre)}, Espace Pro offert 12 mois et commission réduite ;</li><li><strong>Espace Pro</strong> : abonnement Pro ou Premium.</li>`
    : "<li><strong>Espace Pro</strong> : abonnement Pro ou Premium.</li>";
  return `<p>Bonjour ${escapeHtml(prenom || "")},</p>
<p>VIT AUTO applique désormais une grille de commission propre à l'Espace Gratuit. Votre compte ayant été créé avant ce changement, vous bénéficiez d'un préavis de 30 jours : <strong>vos taux actuels restent valables jusqu'au ${escapeHtml(texte.date)}</strong>.</p>
<p>Sans offre ni abonnement, à partir du ${escapeHtml(texte.date)} :</p>
<ul>${lignes}</ul>
<p>Les réservations et transactions déjà créées gardent leur taux. Vous pouvez garder vos taux actuels avec :</p>
<ul>${garder}</ul>
<p><a href="${lien}">Voir ma formule</a> · <a href="${process.env.APP_URL || "https://vit-auto.com"}/conditions-partenaires">Conditions partenaires</a></p>
<p>Pour toute question, répondez simplement à cet e-mail. Vous ne recevrez pas d'autre message à ce sujet.</p>`;
}

/** Prévient une fois chaque partenaire dont la commission changera à la fin du préavis. */
export async function envoyerPreavisGrilleGratuite(maintenant = new Date()) {
  const partenaires = await User.find({
    role: "partenaire", isActive: { $ne: false }, deletedAt: null,
    email: { $ne: EMAIL_COMPTE_DEMO }, $nor: [CLAUSE_COMPTE_DE_TEST],
  }).select("_id firstName email country partnerActivity activity partnerActivities").limit(0).lean();
  const offre = await etatOffre(maintenant);
  const finOffre = offre.ouverte ? dateFr(offre.finInscriptions) : null;
  const lien = `${process.env.APP_URL || "https://vit-auto.com"}/profile?onglet=formule`;
  let prevenus = 0, emails = 0;
  for (const p of partenaires) {
    const commissions = await commissionsDuPartenaire(p._id, maintenant).catch(() => null);
    if (!commissions?.future) continue; // nouveau compte, fondateur ou abonné : rien ne change
    const texte = textePreavis({ commissions, metiers: metiersDe(p, commissions.actuelle), offreOuverte: offre.ouverte, finOffre: offre.finInscriptions });
    if (!texte.lignes.length) continue;
    await Notification.create({ user: p._id, type: "conditions_tarifaires", titre: texte.titre, message: texte.message, lien: "/profile?onglet=formule", skipEmail: true })
      .catch((e) => logger.error("[Préavis grille gratuite] notification :", e.message));
    prevenus += 1;
    if (!p.email) continue;
    const r = await sendEmail({
      to: p.email, subject: `VIT AUTO — ${texte.titre}`, template: "conditions_tarifaires", userId: p._id,
      html: baseEmail({ title: escapeHtml(texte.titre), preheader: escapeHtml(`Vos taux actuels restent valables jusqu'au ${texte.date}`), body: corpsEmailPreavis({ prenom: p.firstName, texte, offreOuverte: offre.ouverte, finOffre, lien }), country: p.country }),
    }).catch((e) => { logger.error("[Préavis grille gratuite] e-mail :", e.message); return null; });
    if (r !== null) emails += 1;
  }
  return { prevenus, emails, examines: partenaires.length };
}

// Le préavis part une seule fois, dans les 30 jours qui précèdent la date des
// comptes anciens. Le marqueur porte cette date : si l'administration la
// déplace, les partenaires sont prévenus de la nouvelle date.
export const PREAVIS_JOURS = 30;
export async function preavisGrilleGratuiteSiEcheance(maintenant = new Date()) {
  const { anciens } = datesGrilleGratuit(await getConfig());
  if (Number.isNaN(anciens.getTime())) return { envoye: false, raison: "date_invalide" };
  if (maintenant.getTime() < anciens.getTime() - PREAVIS_JOURS * JOUR) return { envoye: false, raison: "trop_tot" };
  if (maintenant.getTime() >= anciens.getTime()) return { envoye: false, raison: "date_passee" };
  let r = null;
  await runOnceMigration(`preavis-grille-gratuite-${anciens.toISOString().slice(0, 10)}`, async () => {
    r = await envoyerPreavisGrilleGratuite(maintenant);
  });
  return r ? { envoye: true, ...r } : { envoye: false, raison: "deja_envoye" };
}

let _interval = null;
export function startPreavisGrilleGratuiteScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("preavisGrilleGratuite", 30 * 60 * 1000, () => preavisGrilleGratuiteSiEcheance())
    .then((x) => { if (x?.result?.envoye) logger.info(`[Préavis grille gratuite] ${x.result.prevenus} partenaire(s) prévenu(s) (${x.result.emails} e-mail(s)) sur ${x.result.examines}.`); })
    .catch(nonBloquant("preavisGrilleGratuite"));
  setTimeout(cycle, 9 * 60 * 1000);
  _interval = setInterval(cycle, 24 * 3600 * 1000);
}
