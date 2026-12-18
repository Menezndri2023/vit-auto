// Filtre « prix max » du catalogue dans la DEVISE DU PAYS (2026-12-17, règle
// « zéro conversion ») : on compare le montant de l'annonce tel qu'il est
// enregistré, seulement s'il est dans la devise du pays affiché. Une annonce
// dans une autre devise (ancienne annonce en USD, autre pays) n'est jamais
// convertie : elle n'est pas comparable, et reste visible.
import { deviseDesPrix } from "./prixAnnonce";

/** Montant comparable de l'annonce (location : par jour ; achat : prix de vente), ou null. */
export function prixComparable(v, mode, devise) {
  if (!v || !devise || deviseDesPrix(v) !== devise) return null;
  const m = Number(mode === "Acheter" ? v.priceForSale : v.pricePerDay);
  return Number.isFinite(m) && m > 0 ? m : null;
}

/** Pas « rond » pour un curseur allant jusqu'à `max` (~100 crans). */
export function pasArrondi(max) {
  const brut = Math.max(1, max / 100);
  const p = 10 ** Math.floor(Math.log10(brut));
  return [1, 2, 5, 10].map((k) => k * p).find((x) => x >= brut);
}

/** Borne haute du curseur : le prix le plus élevé des annonces affichables, arrondi au pas. */
export function bornesPrix(annonces, mode, devise) {
  const prix = (annonces || []).map((v) => prixComparable(v, mode, devise)).filter((x) => x != null);
  if (!prix.length) return null;
  const haut = Math.max(...prix);
  const pas = pasArrondi(haut);
  return { max: Math.ceil(haut / pas) * pas, pas };
}

/** L'annonce passe-t-elle le filtre ? (aucun filtre, ou montant non comparable : oui) */
export function passeFiltrePrix(v, mode, devise, prixMax) {
  if (prixMax == null) return true;
  const m = prixComparable(v, mode, devise);
  return m == null || m <= prixMax;
}
