// Filtre de l'onglet Comptes (19/12/2026), sorti du composant pour le
// rechargement à chaud (react-refresh) et les tests.

// Métiers partenaires (server/constants/partnerTaxonomy.js ACTIVITIES).
export const METIERS = [
  ["loueur", "Loueurs"], ["vendeur", "Vendeurs"], ["exportateur", "Exportateurs"],
  ["chauffeur", "Chauffeurs"], ["loisirs", "Loisirs"], ["pieces", "Pièces détachées"],
];
// Filtre « rôle » de l'onglet Comptes : un rôle de compte, ou « metier:<x> ».
// `proprietairesChauffeurs` : identifiants des comptes qui publient au moins
// une fiche chauffeur — comptés comme « Chauffeurs » même sans ce métier déclaré.
export function compteCorrespondAuFiltre(u, filtre, proprietairesChauffeurs = new Set()) {
  if (!filtre || filtre === "all") return true;
  if (filtre.startsWith("metier:")) {
    const m = filtre.slice(7);
    if (m === "chauffeur" && proprietairesChauffeurs.has(String(u._id))) return true;
    return u.role === "partenaire" && (u.partnerActivity === m || (u.partnerActivities || []).includes(m));
  }
  return u.role === filtre;
}

// Métiers déclarés d'un partenaire, en clair (« Loueurs » → « Loueur »).
const SINGULIER = { loueur: "Loueur", vendeur: "Vendeur", exportateur: "Exportateur", chauffeur: "Chauffeur", loisirs: "Loisirs", pieces: "Pièces détachées" };
export function metiersDuCompte(u) {
  if (u?.role !== "partenaire") return [];
  return [...new Set([u.partnerActivity, ...(u.partnerActivities || [])].filter(Boolean))].map((m) => SINGULIER[m] || m);
}
