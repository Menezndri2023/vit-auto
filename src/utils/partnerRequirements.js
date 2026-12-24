// Miroir frontend de server/utils/partnerRequirements.js — mêmes règles, pour
// que Register.jsx calcule la redirection post-inscription sans aller-retour
// serveur supplémentaire. Toute évolution des règles doit être répercutée des
// deux côtés (pas de dossier partagé entre server/ et src/ dans ce repo).
import { requiresDriverDocs, requiresBusinessDocs } from "../constants/partnerTaxonomy.js";

const BUSINESS_DOCS = ["businessRegistration", "businessLicense", "exportLicense", "taxCertificate", "proofOfAddress"];
// Chauffeur : permis, et CV seulement s'il est proposé au mois ou à l'embauche
// (exploitant, 24/12/2026 — server/services/validationPartenaire.js décide).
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
