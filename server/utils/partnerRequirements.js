// Résolveur unique des exigences documentaires par {activity, entityType}.
// Point de vérité unique consommé par : la redirection post-inscription
// (authController.js/Register.jsx), le gating de publication chauffeur
// (driverController.js missingDriverDocs) et l'étape StepDocuments du wizard
// Founding Partner (PartnerOnboardingPortal.jsx) — pour ne jamais avoir trois
// implémentations séparées de la même règle "quels documents sont requis".
import { requiresDriverDocs, requiresBusinessDocs } from "../constants/partnerTaxonomy.js";

// Documents d'entité déjà modélisés dans PartnerOnboarding.legalDocs — la
// liste ici sert d'affichage/validation, pas de nouveau schéma.
const BUSINESS_DOCS = ["businessRegistration", "businessLicense", "exportLicense", "taxCertificate", "proofOfAddress"];
// Chauffeur : permis + CV, rien d'autre (règle de l'exploitant, 2026-10-09 —
// voir server/services/validationPartenaire.js, qui décide de la validation).
const DRIVER_DOCS = ["cv", "driverLicense"];

export function resolveRequirements({ activity, entityType }) {
  const driverRequired = requiresDriverDocs(activity);
  const businessRequired = requiresBusinessDocs(entityType);

  // Le Founding Partner est le parcours de TOUS les partenaires (décision de
  // l'exploitant, 2026-12-11) : particulier comme société, après l'identité.
  // Le chauffeur dépose son permis et son CV dans le formulaire de sa fiche :
  // aucun passage préalable par la vérification d'identité (l'offre lui est
  // proposée dans son espace, carte « Démarrer comme partenaire »).
  const postRegistrationRedirect = driverRequired ? "/vendor?type=chauffeur" : "/kyc?next=partner-onboarding";

  return {
    kyc: { required: !driverRequired, docs: driverRequired ? [] : ["identity"] },
    driver: { required: driverRequired, docs: driverRequired ? DRIVER_DOCS : [] },
    business: { required: businessRequired, docs: businessRequired ? BUSINESS_DOCS : [] },
    postRegistrationRedirect,
  };
}
