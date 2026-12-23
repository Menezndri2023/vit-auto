// Pièces qu'un partenaire peut avoir à fournir, avec leur libellé et la page
// où les déposer. Source unique (services/validationPartenaire.js les exige,
// utils/publishingGate.js les cite dans un refus de publication, les relances
// les listent). Sans dépendance : importable partout sans cycle.
//
// Lot C (21/12/2026) : le registre se dépose sur place dans « Mon dossier »
// (/vendor/dossier). Le représentant d'une entreprise passe par la
// vérification d'identité (/kyc, pièce + selfie) depuis le 23/12/2026 : une
// photo de pièce déposée au dossier ne prouvait pas qui tient le compte.
export const DOCUMENTS_PARTENAIRE = {
  contact:               { libelle: "Adresse e-mail ou numéro de téléphone confirmé", lien: "/profile" },
  permis:                { libelle: "Permis de conduire", lien: "/vendor?type=chauffeur" },
  cv:                    { libelle: "CV", lien: "/vendor?type=chauffeur" },
  identite:              { libelle: "Pièce d'identité et selfie (vérification d'identité)", lien: "/kyc" },
  registre:              { libelle: "Registre de commerce (RCCM, patente ou équivalent)", lien: "/vendor/dossier" },
  identite_representant: { libelle: "Pièce d'identité et selfie du représentant légal (vérification d'identité)", lien: "/kyc" },
};
