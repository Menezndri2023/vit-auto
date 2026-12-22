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

  // Après l'inscription : la vérification d'identité, puis l'espace
  // partenaire et sa liste « Démarrer comme partenaire » (2026-12-14). L'Offre
  // Partenaire (Founding) y est proposée à part, facultative et temporaire :
  // elle n'est plus un passage obligé ni un canal de vérification. Le
  // chauffeur dépose identité, permis et CV dans le formulaire de sa fiche.
  // Lot C (21/12/2026) : tous les partenaires, chauffeurs compris, arrivent
  // sur leur espace : la carte « Démarrer comme partenaire » montre tout le
  // chemin (identité, coordonnées, première annonce) avec un bouton par étape.
  // Arriver directement sur /kyc cachait la suite — ceux qui s'arrêtaient là
  // ne voyaient jamais leur espace.
  const postRegistrationRedirect = "/vendor/dashboard";

  return {
    kyc: { required: !driverRequired, docs: driverRequired ? [] : ["identity"] },
    driver: { required: driverRequired, docs: driverRequired ? DRIVER_DOCS : [] },
    business: { required: businessRequired, docs: businessRequired ? BUSINESS_DOCS : [] },
    postRegistrationRedirect,
  };
}
