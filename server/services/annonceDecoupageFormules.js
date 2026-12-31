// Découpage des formules (exploitant 31/12/2026) : le partage de la vitrine,
// « Ma flotte », le fichier clients et la gestion de plusieurs entreprises
// passent à l'Espace Pro, pour TOUS les partenaires, tout de suite.
// L'exploitant a demandé que les partenaires concernés soient prévenus par
// l'application ET par e-mail. Envoi UNE fois (runOnceMigration) aux seuls
// partenaires pour qui ces outils se ferment : abonnés et Fondateurs actifs
// ne reçoivent rien, rien ne change pour eux.
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import { CLAUSE_COMPTE_DE_TEST } from "../utils/comptesDeTest.js";
import { sendEmail } from "../config/email.js";
import { baseEmail } from "./communication/templates/shared/base.js";
import { escapeHtml } from "./communication/templates/shared/components.js";
import { etatOffre } from "./offreFondateur.js";
import { outilOuvert } from "./planAccess.js";
import { EMAIL_COMPTE_DEMO } from "./demo/annoncesDemo.js";

export const TITRE_ANNONCE = "Votre Espace Gratuit évolue";
export const MESSAGE_ANNONCE = "Pour mieux distinguer les formules, le partage de votre vitrine (lien, adresse courte, QR code), Ma flotte, le fichier clients et la gestion de plusieurs entreprises sont désormais inclus dans l'Espace Pro. Rien n'est supprimé : vos annonces, vos réservations, votre page publique et vos données restent en place, et l'Espace Gratuit garde tout ce qu'il faut pour traiter vos réservations.";

const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" });

export function corpsEmailAnnonce({ prenom, offreOuverte, finOffre, lien }) {
  const ouvrir = offreOuverte
    ? `<li><strong>Offre Partenaire Fondateur</strong> : gratuite, ouverte jusqu'au ${escapeHtml(finOffre)}, Espace Pro offert 12 mois et commission réduite ;</li><li><strong>Espace Pro</strong> : abonnement Pro ou Premium.</li>`
    : "<li><strong>Espace Pro</strong> : abonnement Pro ou Premium.</li>";
  return `<p>Bonjour ${escapeHtml(prenom || "")},</p>
<p>Pour rendre les formules plus claires, VIT AUTO réserve désormais à l'Espace Pro les outils de gestion avancés :</p>
<ul>
<li>le partage de votre vitrine : lien à envoyer, adresse courte, QR code, liens par canal ;</li>
<li>Ma flotte : vue d'ensemble, prospects et devis, showroom, statistiques, score de confiance ;</li>
<li>le fichier clients : historique, clients réguliers, confirmation automatique, avis de clients servis hors du site ;</li>
<li>la gestion de plusieurs entreprises (vous gardez la vôtre).</li>
</ul>
<p><strong>Rien n'est supprimé.</strong> Vos annonces, vos réservations, votre page publique et vos données restent en place. L'Espace Gratuit garde tout ce qu'il faut pour traiter et gérer vos réservations : publication dans votre quota, commandes, calendrier, messagerie, avis, reçus et import de votre flotte par fichier.</p>
<p>Pour retrouver ces outils :</p>
<ul>${ouvrir}</ul>
<p><a href="${lien}">Voir les formules</a></p>
<p>Pour toute question, répondez simplement à cet e-mail. Vous ne recevrez pas d'autre message à ce sujet.</p>`;
}

/** Prévient une fois chaque partenaire pour qui les outils passés au Pro se ferment. */
export async function annoncerDecoupageFormules(maintenant = new Date()) {
  const partenaires = await User.find({
    role: "partenaire", isActive: { $ne: false }, deletedAt: null, teamOf: null,
    email: { $ne: EMAIL_COMPTE_DEMO }, $nor: [CLAUSE_COMPTE_DE_TEST],
  }).select("_id role teamOf firstName email country").lean();
  const offre = await etatOffre(maintenant);
  const finOffre = offre.ouverte ? dateFr(offre.finInscriptions) : null;
  const lien = `${process.env.APP_URL || "https://vit-auto.com"}/plans`;
  let prevenus = 0, emails = 0;
  for (const p of partenaires) {
    const verdict = await outilOuvert(p, "maFlotte", { maintenant: () => maintenant }).catch(() => null);
    if (!verdict || verdict.ouvert) continue; // abonné ou Fondateur : rien ne change
    await Notification.create({ user: p._id, type: "conditions_tarifaires", titre: TITRE_ANNONCE, message: MESSAGE_ANNONCE, lien: "/plans", skipEmail: true })
      .catch((e) => logger.error("[Découpage formules] notification :", e.message));
    prevenus += 1;
    if (!p.email) continue;
    const r = await sendEmail({
      to: p.email, subject: `VIT AUTO — ${TITRE_ANNONCE}`, template: "conditions_tarifaires", userId: p._id,
      html: baseEmail({ title: escapeHtml(TITRE_ANNONCE), preheader: "Rien n'est supprimé : vos annonces, réservations et données restent en place", body: corpsEmailAnnonce({ prenom: p.firstName, offreOuverte: offre.ouverte, finOffre, lien }), country: p.country }),
    }).catch((e) => { logger.error("[Découpage formules] e-mail :", e.message); return null; });
    if (r !== null) emails += 1;
  }
  return { prevenus, emails, examines: partenaires.length };
}
