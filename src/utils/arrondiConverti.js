// Un prix CONVERTI n'est qu'une indication : pas de centimes au-delà de 100
// (« 30,25 $ » reste lisible, « 2 974,83 DH » non), et jamais de centimes en
// dirham ou en franc CFA. Le prix saisi par le partenaire, lui, est affiché
// tel quel.
const SANS_CENTIMES = ["MAD", "XOF", "XAF", "GNF", "NGN", "GHS", "KES", "TND", "DZD", "EGP"];
export function arrondiConverti(montant, code) {
  const n = Number(montant);
  if (!Number.isFinite(n)) return n;
  if (SANS_CENTIMES.includes(code) || Math.abs(n) >= 100) return Math.round(n);
  return Math.round(n * 100) / 100;
}

// Arrondi d'un montant DANS sa devise (miroir de arrondirLocal,
// server/utils/montantLocal.js) : à l'unité pour le dirham et le franc CFA,
// au centime pour l'euro et le dollar — l'aperçu suit le calcul du serveur.
export function arrondiDevise(montant, code) {
  const n = Number(montant);
  if (!Number.isFinite(n)) return n;
  return SANS_CENTIMES.includes(String(code || "").toUpperCase()) ? Math.round(n) : Math.round(n * 100) / 100;
}
