// ── Dossiers d'un compte supprimé (exploitant, 24/12/2026 « Mon poste fiable ») ──
//
// La suppression d'un compte (admin ou par l'utilisateur lui-même) retirait ses
// annonces et ses fiches, mais laissait ses DOSSIERS ouverts : vérification
// partenaire, dossier Partenaire Fondateur, profil exportateur. Ils restaient
// comptés dans « Mon poste » comme des décisions à prendre, sur des comptes qui
// n'existaient plus (relevé du 24/12 : 3 des 5 tâches de l'administrateur).
//
// Ils sont FERMÉS, jamais supprimés : un statut qui sort des files d'attente,
// réversible, et l'historique reste consultable.
import PartnerVerification from "../models/PartnerVerification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import User from "../models/User.js";

const MOTIF = "Compte supprimé";
const VERIF_OUVERTES = ["en_cours", "en_attente"];
const FONDATEUR_OUVERTS = ["brouillon", "soumis", "en_review", "loi_envoyee", "loi_signee", "accord_envoye", "info_demandee"];

/** Ferme les dossiers encore ouverts d'un ou plusieurs comptes. */
export async function fermerDossiersDesComptes(userIds) {
  const ids = (Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean);
  if (!ids.length) return { verifications: 0, fondateurs: 0, exportateurs: 0 };
  const maintenant = new Date();
  const [v, f, e] = await Promise.all([
    PartnerVerification.updateMany({ userId: { $in: ids }, status: { $in: VERIF_OUVERTES } }, { $set: { status: "suspendu" } }),
    PartnerOnboarding.updateMany(
      { userId: { $in: ids }, status: { $in: FONDATEUR_OUVERTS } },
      { $set: { status: "retire", isFoundingPartner: false, retrait: { le: maintenant, par: null, motif: MOTIF } } },
    ),
    ImporterPartnerProfile.updateMany({ userId: { $in: ids }, status: "pending" }, { $set: { status: "suspended" } }),
  ]);
  return { verifications: v.modifiedCount, fondateurs: f.modifiedCount, exportateurs: e.modifiedCount };
}

/** Dossiers ouverts dont le compte n'existe plus (rattrapage unique). */
export async function fermerDossiersOrphelins() {
  const [v, f, e] = await Promise.all([
    PartnerVerification.distinct("userId", { status: { $in: VERIF_OUVERTES } }),
    PartnerOnboarding.distinct("userId", { status: { $in: FONDATEUR_OUVERTS } }),
    ImporterPartnerProfile.distinct("userId", { status: "pending" }),
  ]);
  const candidats = [...new Set([...v, ...f, ...e].filter(Boolean).map(String))];
  if (!candidats.length) return { verifications: 0, fondateurs: 0, exportateurs: 0 };
  const existants = new Set((await User.find({ _id: { $in: candidats } }).select("_id").lean()).map((u) => String(u._id)));
  return fermerDossiersDesComptes(candidats.filter((id) => !existants.has(id)));
}
