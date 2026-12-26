// ── Demande de pièce aux partenaires « vérifiés » sans document ─────────────
//
// Constat du 14/12/2026 : 5 partenaires portent le statut « identité
// vérifiée » (validation manuelle d'un admin, ou ancienne signature
// Fondateur) sans aucune pièce ni selfie enregistrés. Exploitant, 14/12 :
// option recommandée — ils GARDENT leur statut et leur badge, la pièce et le
// selfie leur sont demandés pour compléter le dossier, comme pour tous.
// Texte et destinataires validés ; trois canaux : application, e-mail (filet
// de Notification) et WhatsApp (modèle nouvelle_demande_partenaire).
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { EMAIL_COMPTE_DEMO } from "./demo/annoncesDemo.js";
import { EMAIL_REVIEW_PARTENAIRE } from "./compteReviewApple.js";
import { identiteComplete } from "../utils/statutIdentite.js";
import { dispatch } from "../queue/index.js";
import { nonBloquant } from "../utils/nonBloquant.js";

export const TITRE_DOSSIER_IDENTITE = "Complétez votre dossier d'identité VIT AUTO";

export function messageDossierIdentite({ prenom }) {
  return [
    `Bonjour ${prenom || ""}`.trim() + ",",
    "Votre compte est vérifié et vos annonces gardent le badge « Identité vérifiée ». Pour que votre dossier soit complet, comme pour tous les partenaires VIT AUTO, merci de déposer une photo de votre pièce d'identité et un selfie.",
    "Cela prend deux minutes depuis « Mon dossier » : vit-auto.com/vendor/dossier",
    "L'équipe VIT AUTO reste joignable 7j/7 : contact@vit-auto.com",
  ].join("\n\n");
}

export async function verifiesSansPiece() {
  const partenaires = await User.find({
    role: "partenaire", deletedAt: null, isActive: { $ne: false },
    isTestAccount: { $ne: true }, teamOf: { $in: [null] },
    email: { $nin: [EMAIL_COMPTE_DEMO, EMAIL_REVIEW_PARTENAIRE] },
    $or: [{ kycStatus: "VERIFIE" }, { "identity.status": "verified" }],
    kycSubmittedAt: null,
  }).select("_id firstName identity.selfie identity.frontImage identity.backImage").limit(0).lean();
  return partenaires.filter((p) => !identiteComplete(p.identity));
}

export async function demanderPieceAuxVerifies() {
  const liste = await verifiesSansPiece();
  for (const p of liste) {
    await Notification.create({
      user: p._id,
      type: "dossier_partenaire",
      titre: TITRE_DOSSIER_IDENTITE,
      message: messageDossierIdentite({ prenom: p.firstName }),
      lien: "/vendor/dossier",
    });
    dispatch.nouvelleDemandePartenaire(p._id, {
      demande: "une demande pour compléter votre dossier",
      detail: "votre compte reste vérifié et vos annonces gardent leur badge. Merci de déposer une photo de votre pièce d'identité et un selfie, comme tous les partenaires",
      reference: "Mon dossier",
    }).catch(nonBloquant("relanceIdentiteVerifies"));
  }
  return liste.length;
}
