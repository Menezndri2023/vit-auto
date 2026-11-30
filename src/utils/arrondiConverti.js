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
