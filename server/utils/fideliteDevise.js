// Fidélité dans la devise de la réservation (exploitant, 2026-12-03 : « zéro
// conversion » — lot 3b-2). Un point se gagne et se dépense selon la grille du
// pays (PricingConfig.grillesPays[pays].fidelite.uniteParPoint) :
//   1 point gagné par `uniteParPoint` dépensés, et 100 points valent
//   `uniteParPoint` (1 % rendu) — Maroc : 1 point par 10 DH, 100 points = 10 DH.
// Réservation en USD (ancienne annonce) : règle historique, 100 points = 1 USD.
// Un solde de points n'a pas de devise : il vaut ce que la grille du pays de
// la réservation en donne, jamais un taux de change.
import { grilleDuPays } from "../services/pricingEngine.js";
import { POINTS_PER_USD } from "../constants/loyaltyTiers.js";

/** Unités de `devise` pour gagner 1 point (et valeur de 100 points) ; null = fidélité indisponible dans cette devise. */
export async function uniteParPoint(devise) {
  const d = String(devise || "USD").toUpperCase();
  if (d === "USD") return 100 / POINTS_PER_USD;
  const grille = await grilleDuPays(d).catch(() => null);
  const u = Number(grille?.fidelite?.uniteParPoint);
  return grille && String(grille.devise).toUpperCase() === d && u > 0 ? u : null;
}

/** Valeur d'un point dans `devise` (null si indisponible). */
export async function valeurPoint(devise) {
  const u = await uniteParPoint(devise);
  return u ? u / 100 : null;
}
