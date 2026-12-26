// Ville + adresse d'une annonce, sans répéter la ville quand l'adresse la
// contient déjà (« Marrakech, 100 rue …, Marrakech » sur la fiche, 26/12/2026).
const sansAccents = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function lieuAffiche(ville, adresse) {
  if (!adresse) return ville || "";
  if (!ville || sansAccents(adresse).includes(sansAccents(ville))) return adresse;
  return `${ville}, ${adresse}`;
}
