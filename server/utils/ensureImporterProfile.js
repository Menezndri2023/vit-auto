import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import { refusDePublication } from "./publishingGate.js";

// ── Auto-provisionnement du profil exportateur ───────────────────────────────
// Publier une annonce Import/Export exigeait autrefois une candidature
// « Importateur » séparée (/importer-apply). Le profil est désormais créé
// automatiquement, déjà « verified », la première fois qu'un partenaire
// autorisé à publier accède à l'Import/Export :
//   · Founding Partner — badge or, données reprises du dossier signé ;
//   · tout autre partenaire qui remplit la règle de publication commune
//     (utils/publishingGate.js : validé pour son métier et son entité,
//     particulier vérifié, certifié ou autorisé par l'exploitant) — badge
//     argent. Décision de l'exploitant (2026-12-11) : l'Offre Partenaire Fondateur est
//     facultative, l'export suit la même règle que la location et la vente.
//
// Un profil refusé ou suspendu par un administrateur le reste : aucune
// réactivation automatique (renvoie null, l'appelant refuse la publication).
export const PROFIL_EXPORT_BLOQUE = {
  code: "IMPORTER_PROFILE_BLOCKED",
  message: "Votre profil exportateur est suspendu ou refusé. Contactez le support VIT AUTO.",
};

export async function ensureImporterProfile(user) {
  if (!user) return null;
  const fondateur = !!user.isFounder;
  if (!fondateur && (user.role !== "partenaire" || refusDePublication(user, "publier une annonce d'export"))) return null;

  const existant = await ImporterPartnerProfile.findOne({ userId: user._id });
  if (existant) {
    if (["rejected", "suspended"].includes(existant.status)) return null;
    if (existant.status !== "verified") {
      existant.status = "verified";
      if (!existant.badgeLevel || existant.badgeLevel === "none") existant.badgeLevel = fondateur ? "gold" : "silver";
      existant.reviewedAt = new Date();
      await existant.save();
    }
    return existant;
  }

  const onboarding = fondateur ? await PartnerOnboarding.findOne({ userId: user._id }).lean() : null;
  const entite = onboarding ? null : await PartnerBusiness.findOne({ owner: user._id }).sort({ isDefault: -1, createdAt: 1 }).select("companyName").lean();
  const nomPersonne = `${user.firstName || ""} ${user.lastName || ""}`.trim();

  return ImporterPartnerProfile.create({
    userId:       user._id,
    companyName:  onboarding?.companyInfo?.legalName || entite?.companyName || nomPersonne || "Partenaire VIT AUTO",
    address:      onboarding?.companyInfo?.address || "",
    city:         "",
    country:      onboarding?.companyInfo?.registrationCountry || user.country || "",
    website:      onboarding?.companyInfo?.website || "",
    activityType: ["export"], // partenaires de la niche = exportateurs (2026-10-07)
    status:       "verified",
    badgeLevel:   fondateur ? "gold" : "silver",
    submittedAt:  new Date(),
    reviewedAt:   new Date(),
  });
}
