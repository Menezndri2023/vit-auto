// ── Relance unique : identité non vérifiée, relances automatiques épuisées ──
//
// L'identité est exigée de tous les partenaires depuis le 13/12/2026. Les
// partenaires qui avaient reçu leurs 3 relances automatiques AVANT cette règle
// ne sont plus relancés par le cycle quotidien (utils/partnerReminders.js).
// Exploitant, 14/12/2026 : texte et 7 destinataires validés, une relance
// unique sur les trois canaux — application, e-mail (filet de Notification,
// qui respecte « Rappels par e-mail ») et WhatsApp (modèle approuvé
// nouvelle_demande_partenaire, silencieux sans numéro).
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { evaluerPartenaire, DOCUMENTS_PARTENAIRE } from "./validationPartenaire.js";
import { pieceDocument } from "../constants/documentsPartenaire.js";
import { EMAIL_COMPTE_DEMO } from "./demo/annoncesDemo.js";
import { dispatch } from "../queue/index.js";
import { nonBloquant } from "../utils/nonBloquant.js";

export const TITRE_RELANCE_IDENTITE = "Une étape reste à faire sur votre compte VIT AUTO";
export const RELANCES_AUTOMATIQUES_MAX = 3;

export function messageRelanceIdentite({ prenom, pieces }) {
  return [
    `Bonjour ${prenom || ""}`.trim() + ",",
    `La vérification d'identité est désormais demandée à tous les partenaires VIT AUTO. Il vous reste à fournir : ${pieces.join(", ")}.`,
    "Vos annonces restent en ligne. Une fois votre identité vérifiée, elles afficheront le badge « Identité vérifiée », qui rassure vos clients.",
    "Déposez vos pièces depuis « Mon dossier » : vit-auto.com/vendor/dossier",
    "L'équipe VIT AUTO reste joignable 7j/7 : contact@vit-auto.com",
  ].join("\n\n");
}

export async function destinatairesRelanceIdentite() {
  const partenaires = await User.find({
    role: "partenaire", deletedAt: null, isActive: { $ne: false },
    isTestAccount: { $ne: true }, teamOf: { $in: [null] },
    email: { $ne: EMAIL_COMPTE_DEMO },
    kycStatus: { $ne: "VERIFIE" },
    "validationPartenaire.relances.nombre": { $gte: RELANCES_AUTOMATIQUES_MAX },
  }).select("_id firstName").limit(0).lean();

  const liste = [];
  for (const p of partenaires) {
    const r = await evaluerPartenaire(p._id);
    if (!r || r.statut === "suspendu" || !r.manquants.length) continue;
    liste.push({ user: p._id, prenom: p.firstName, pieces: r.manquants.map((c) => pieceDocument(c, { entityType: r.entite })?.libelle || c) });
  }
  return liste;
}

export async function relancerIdentite() {
  const liste = await destinatairesRelanceIdentite();
  for (const d of liste) {
    await Notification.create({
      user: d.user,
      type: "dossier_partenaire",
      titre: TITRE_RELANCE_IDENTITE,
      message: messageRelanceIdentite(d),
      lien: "/vendor/dossier",
    });
    dispatch.nouvelleDemandePartenaire(d.user, {
      demande: "une étape à terminer sur votre compte",
      detail: `vérification d'identité demandée à tous les partenaires. À fournir : ${d.pieces.join(", ")}. Vos annonces restent en ligne`,
      reference: "Mon dossier",
    }).catch(nonBloquant("relanceIdentite"));
  }
  return liste.length;
}
