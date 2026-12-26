// ── Avertissement unique : partenaires au-delà du quota d'annonces ─────────
//
// Les quotas par palier s'appliquent depuis le 11/12/2026 (immunités de
// lancement supprimées). Les partenaires qui avaient déjà plus d'annonces
// actives que leur quota les gardent toutes (rien n'est retiré, voir
// services/quotaAnnonces.js) mais ne peuvent plus en ajouter : ils en sont
// prévenus une fois.
//
// Exploitant, 14/12/2026 : texte et 6 destinataires validés, envoi sur les
// trois canaux — application, e-mail (filet de Notification, qui respecte la
// préférence « Rappels par e-mail ») et WhatsApp (modèle approuvé
// nouvelle_demande_partenaire, silencieux sans numéro).
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { planEffectif } from "./planAccess.js";
import { annoncesActives, fondateurActif } from "./quotaAnnonces.js";
import { quotaAnnoncesDuPlan } from "../constants/planFeatures.js";
import { ACTIVITIES, SECTEUR_LABELS } from "../constants/partnerTaxonomy.js";
import { EMAIL_COMPTE_DEMO } from "./demo/annoncesDemo.js";
import { dispatch } from "../queue/index.js";
import { nonBloquant } from "../utils/nonBloquant.js";
// Enregistre le compteur des pièces détachées (enregistrerCompteur) : sans lui,
// le secteur « pièces » compterait zéro annonce.
import "../controllers/partController.js";

export const TITRE_AVERTISSEMENT_QUOTA = "Vos annonces VIT AUTO restent en ligne";

export function messageAvertissementQuota({ prenom, actives, secteur, quota }) {
  const espace = quota === 5 ? "5 avec l'Espace Gratuit, 100 avec l'Espace Pro" : `${quota} avec votre formule actuelle`;
  return [
    `Bonjour ${prenom || ""}`.trim() + ",",
    `Depuis le 11 décembre, chaque formule VIT AUTO comprend un nombre d'annonces actives par secteur : ${espace}.`,
    `Vous avez aujourd'hui ${actives} annonces actives en ${secteur} : elles restent toutes en ligne, rien n'est retiré.`,
    "Pour publier une nouvelle annonce, vous pouvez archiver une annonce existante depuis « Mes annonces », ou passer à l'Espace Pro : vit-auto.com/plans.",
    "L'équipe VIT AUTO reste joignable 7j/7 : contact@vit-auto.com",
  ].join("\n\n");
}

// Paramètres du modèle WhatsApp : « Bonjour {{1}}, vous avez reçu {{2}} sur
// VIT AUTO : {{3}}. Référence : {{4}}. … »
export function whatsappAvertissementQuota({ actives, label, quota }) {
  return {
    demande: "une information sur vos annonces",
    detail: `${actives} annonces actives en ${label} pour ${quota} incluses dans votre formule. Elles restent toutes en ligne, rien n'est retiré. Pour en publier une nouvelle, archivez-en une ou passez à l'Espace Pro (vit-auto.com/plans)`,
    reference: "Mes annonces",
  };
}

// Liste les dépassements (un par partenaire et par secteur au-delà du quota).
export async function depassementsDeQuota(now = new Date()) {
  const partenaires = await User.find({
    role: "partenaire", deletedAt: null, isActive: { $ne: false },
    isTestAccount: { $ne: true }, teamOf: { $in: [null] },
    // Compte maison des démonstrations : ce n'est pas un partenaire.
    email: { $ne: EMAIL_COMPTE_DEMO },
  }).select("_id firstName").limit(0).lean();

  const resultat = [];
  for (const p of partenaires) {
    if (await fondateurActif(p._id, now)) continue;
    const quota = quotaAnnoncesDuPlan(await planEffectif(p._id, now));
    if (quota === null) continue;
    for (const secteur of ACTIVITIES) {
      const actives = await annoncesActives(p._id, secteur);
      if (actives > quota) resultat.push({ user: p._id, prenom: p.firstName, secteur, label: SECTEUR_LABELS[secteur] || secteur, actives, quota });
    }
  }
  return resultat;
}

export async function avertirDepassementsQuota(now = new Date()) {
  const liste = await depassementsDeQuota(now);
  for (const d of liste) {
    await Notification.create({
      user: d.user,
      type: "info",
      titre: TITRE_AVERTISSEMENT_QUOTA,
      message: messageAvertissementQuota({ prenom: d.prenom, actives: d.actives, secteur: d.label, quota: d.quota }),
      lien: "/vendor/dashboard?tab=annonces",
    });
    dispatch.nouvelleDemandePartenaire(d.user, whatsappAvertissementQuota(d)).catch(nonBloquant("avertissementQuota"));
  }
  return liste.length;
}
