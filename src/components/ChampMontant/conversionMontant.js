// Conversions de ChampMontant (fichier séparé : règle react-refresh).
// `taux` = unités de la devise locale pour 1 USD.
export const usdVersLocal = (usd, taux) => {
  if (usd === "" || usd == null || !Number.isFinite(Number(usd))) return "";
  return String(Math.round(Number(usd) * taux * 100) / 100);
};
export const localVersUsd = (montant, taux) => {
  if (montant === "" || montant == null || !Number.isFinite(Number(montant)) || !taux) return "";
  return Math.round((Number(montant) / taux) * 1e6) / 1e6;
};
