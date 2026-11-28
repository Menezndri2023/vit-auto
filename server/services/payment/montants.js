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

// Ce que le prestataire encaisse réellement (lot 3, 2026-11-28) : le montant
// de règlement s'il a été calculé (devise de l'annonce ou conversion acceptée
// par le client), sinon le montant interne historique.
export const montantARegler = (payment) => payment?.reglement?.montant ?? payment?.amount;
export const deviseARegler = (payment) => payment?.reglement?.devise || payment?.devise || "XOF";

// Arrondi propre à la devise : entier pour une devise sans décimale (XOF…).
export const arrondiDevise = (montant, devise) =>
  ZERO_DECIMAL_CURRENCIES.has(String(devise || "").toUpperCase()) ? Math.round(montant) : Math.round(montant * 100) / 100;

/**
 * Ramène un montant interne (USD) à la devise de règlement du paiement, au
 * taux enregistré à l'encaissement — pour un remboursement. Le remboursement
 * du solde entier rend exactement le montant encaissé (aucun écart d'arrondi).
 */
export function versDeviseReglement(payment, montantUSD) {
  const taux = payment?.reglement?.taux;
  if (!taux || payment?.reglement?.montant == null) return montantUSD;
  const restantUSD = Number(payment.amount || 0) - Number(payment.refundedAmount || 0);
  if (montantUSD >= restantUSD) {
    const dejaRegle = arrondiDevise(Number(payment.refundedAmount || 0) * taux, payment.reglement.devise);
    return arrondiDevise(payment.reglement.montant - dejaRegle, payment.reglement.devise);
  }
  return arrondiDevise(montantUSD * taux, payment.reglement.devise);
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
