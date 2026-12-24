// ── Invitation à adhérer en ligne (exploitant, 24/12/2026 « Mon poste fiable ») ──
//
// L'adhésion à l'Offre Partenaire Fondateur se signe en ligne depuis le lot 2
// (active dès la signature). Les partenaires restés dans l'ancien circuit
// (candidature soumise, LOI ou accord envoyés, informations demandées) n'ont
// plus d'interlocuteur : personne n'examinera leur dossier. Ils sont invités
// UNE fois, sur les trois canaux, à adhérer en ligne.
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import User from "../models/User.js";
import logger from "../utils/logger.js";
import { etatOffre } from "./offreFondateur.js";
import { statutPartenaire, CHAMPS_REFERENTIEL } from "../utils/referentielStatuts.js";
import { EMAIL_COMPTE_DEMO } from "./demo/annoncesDemo.js";

export const STATUTS_ANCIEN_CIRCUIT = ["soumis", "en_review", "loi_envoyee", "loi_signee", "accord_envoye", "info_demandee"];

// Textes de l'invitation : un partenaire vérifié adhère tout de suite, les
// autres commencent par leur vérification d'identité.
export function messageInvitation(verifie) {
  return verifie
    ? {
      titre: "🤝 L'Offre Partenaire Fondateur se signe en ligne",
      message: "Votre compte est vérifié : adhérez en ligne en 3 étapes, l'offre est active dès votre signature (Espace Pro offert 12 mois, badge Partenaire Fondateur, commission réduite).",
      whatsapp: { demande: "l'Offre Partenaire Fondateur, désormais en ligne", detail: "Votre compte est vérifié : adhérez en 3 étapes, l'offre est active dès votre signature.", reference: "Offre Fondateur" },
    }
    : {
      titre: "🤝 L'Offre Partenaire Fondateur se signe en ligne",
      message: "Faites vérifier votre identité, puis adhérez en ligne en 3 étapes : l'offre est active dès votre signature (Espace Pro offert 12 mois, badge Partenaire Fondateur, commission réduite).",
      whatsapp: { demande: "l'Offre Partenaire Fondateur, désormais en ligne", detail: "Vérifiez votre identité, puis adhérez en 3 étapes : l'offre est active dès votre signature.", reference: "Offre Fondateur" },
    };
}

/** Invite une fois chaque partenaire resté dans l'ancien circuit. */
export async function inviterAncienCircuit() {
  if (!(await etatOffre()).ouverte) return { invites: 0, ignores: 0, offreFermee: true };
  const userIds = await PartnerOnboarding.distinct("userId", { status: { $in: STATUTS_ANCIEN_CIRCUIT }, isFoundingPartner: { $ne: true } });
  const partenaires = await User.find({
    _id: { $in: userIds }, role: "partenaire", isActive: { $ne: false }, deletedAt: null,
    isFounder: { $ne: true }, isTestAccount: { $ne: true }, email: { $ne: EMAIL_COMPTE_DEMO },
  }).select(`${CHAMPS_REFERENTIEL} firstName email`).lean();

  const { sendReminder } = await import("../utils/partnerReminders.js");
  let invites = 0;
  for (const p of partenaires) {
    const verifie = statutPartenaire(p).partenaireVerifie;
    const texte = messageInvitation(verifie);
    const ok = await sendReminder({
      userId: p._id, companyName: null, missingDocs: [], portalPath: "/partner-onboarding",
      titre: texte.titre, message: texte.message, whatsapp: texte.whatsapp, offreFondateur: { verifie },
    }).catch((e) => { logger.error("inviterAncienCircuit:", e.message); return false; });
    if (ok) invites += 1;
  }
  return { invites, ignores: userIds.length - partenaires.length, offreFermee: false };
}
