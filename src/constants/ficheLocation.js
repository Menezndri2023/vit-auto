// Fiche location — libellés partagés entre le formulaire de publication
// (VendorSubmit) et la fiche publique (VehicleDetails). La fiche affichait la
// valeur technique « meme_niveau » au lieu de son libellé (26/12/2026).
export const POLITIQUES_CARBURANT = [
  ["plein_plein", "Plein au départ, plein au retour"],
  ["meme_niveau", "Même niveau au retour qu'au départ"],
  ["prepaye", "Plein prépayé, rendu au niveau souhaité"],
];

/** Libellé d'une politique carburant ; un ancien texte libre est rendu tel quel. */
export const libellePolitiqueCarburant = (code) =>
  POLITIQUES_CARBURANT.find(([c]) => c === code)?.[1] || code || "";
