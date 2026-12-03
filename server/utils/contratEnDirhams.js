import { getRateDetails } from "../services/currencyEngine.js";

// Contrat en DIRHAMS (décision de l'exploitant, 2026-12-02 : « le contrat en
// DH »). Les montants d'une réservation sont stockés en USD ; le contrat, lui,
// est le document remis au client : il les fige en dirhams au taux du jour de
// sa création, arrondis au dirham, et garde le taux et sa source (même règle
// que les paiements, décision Q4 du 2026-11-28 : jamais de conversion sans
// taux tracé). Les montants du contrat ne servent qu'à l'affichage (page,
// PDF, liste admin) — commissions et reversements se calculent sur la
// réservation, jamais sur le contrat.
//
// Sans taux MAD actif : rien n'est converti, le contrat reste en USD et le dit
// (mieux vaut un contrat en dollars qu'un montant en dirhams deviné).
export const MONTANTS_CONTRAT = [
  "dailyRateXOF", "cautionXOF", "serviceFeeXOF", "optionsXOF", "baseXOF", "totalXOF",
  "commissionXOF", "partnerPayoutXOF", "apportInitial", "mensualite", "totalLeasing",
];

export async function termesEnDirhams(termesUSD, deviseSource = "USD") {
  if (deviseSource !== "USD") return { terms: termesUSD, currency: deviseSource, tauxChange: null };
  const taux = await getRateDetails("MAD").catch(() => null);
  if (!taux?.taux) return { terms: termesUSD, currency: "USD", tauxChange: null };
  const terms = { ...termesUSD };
  for (const k of MONTANTS_CONTRAT) {
    if (terms[k] != null && Number.isFinite(Number(terms[k]))) terms[k] = Math.round(Number(terms[k]) * taux.taux);
  }
  return {
    terms,
    currency: "MAD",
    tauxChange: { de: "USD", vers: "MAD", taux: taux.taux, source: taux.source, tauxDu: taux.tauxDu || null },
  };
}
