// Pièces qu'un partenaire peut avoir à fournir, avec leur libellé et la page
// où les déposer. Source unique (services/validationPartenaire.js les exige,
// utils/publishingGate.js les cite dans un refus de publication, les relances
// les listent). Sans dépendance : importable partout sans cycle.
//
// Lot C (21/12/2026) : registre et pièce du représentant se déposent sur
// place dans « Mon dossier » (/vendor/dossier) ; l'ancien lien vers
// /partner-certification (certification en 8 niveaux) envoyait le partenaire
// dans un parcours qui ne dit pas ce qui manque.
export const DOCUMENTS_PARTENAIRE = {
  contact:               { libelle: "Adresse e-mail ou numéro de téléphone confirmé", lien: "/profile" },
  permis:                { libelle: "Permis de conduire", lien: "/vendor?type=chauffeur" },
  cv:                    { libelle: "CV", lien: "/vendor?type=chauffeur" },
  identite:              { libelle: "Pièce d'identité et selfie (vérification d'identité)", lien: "/kyc" },
  registre:              { libelle: "Registre de commerce (RCCM, patente ou équivalent)", lien: "/vendor/dossier" },
  identite_representant: { libelle: "Pièce d'identité du représentant légal", lien: "/vendor/dossier" },
};
