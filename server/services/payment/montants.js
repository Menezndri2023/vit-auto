// Montants attendus par les prestataires et contrôle des montants qu'ils
// annoncent (paiement, phase 2, lot 0 — 2026-11-28).
//
// Un webhook signé prouve QUI parle, pas QUOI : avant ce contrôle, Stripe et
// Wave confirmaient un paiement sans comparer le montant ni la devise reçus à
// ceux enregistrés (seul PayDunya le faisait). Un paiement n'est désormais
// confirmé que si le prestataire annonce exactement ce qui a été demandé.

// Stripe attend le montant dans la plus petite unité de la devise (centimes) —
// SAUF pour les devises « zéro décimale » qu'il liste explicitement (dont le
// XOF/XAF), où le montant s'envoie tel quel.
// https://stripe.com/docs/currencies#zero-decimal
export const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG",
  "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);

export function toStripeAmount(amount, currency) {
  const cur = (currency || "XOF").toUpperCase();
  return ZERO_DECIMAL_CURRENCIES.has(cur) ? Math.round(amount) : Math.round(amount * 100);
}

// Wave et Orange Money reçoivent un montant entier dans la devise du paiement
// (voir waveProvider.createCheckout / orangeMoneyProvider.createCheckout).
export const montantEntier = (amount) => Math.round(Number(amount));

/**
 * Compare le montant et la devise annoncés par le prestataire à ceux attendus.
 * Renvoie null si tout concorde, sinon la description de l'écart. Un montant
 * ou une devise absents de la notification sont un écart : on ne confirme
 * jamais ce qu'on n'a pas pu vérifier.
 */
export function ecartMontant({ attendu, recu, deviseAttendue, deviseRecue }) {
  if (recu == null || recu === "" || !deviseRecue) return "montant ou devise absent de la notification";
  if (String(deviseRecue).toUpperCase() !== String(deviseAttendue || "").toUpperCase()) {
    return `devise ${String(deviseRecue).toUpperCase()} au lieu de ${String(deviseAttendue || "").toUpperCase()}`;
  }
  if (!Number.isFinite(Number(recu)) || Number(recu) !== Number(attendu)) return `montant ${recu} au lieu de ${attendu}`;
  return null;
}
