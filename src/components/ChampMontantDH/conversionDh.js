// Conversions de ChampMontantDH (fichier séparé : règle react-refresh).
export const usdVersDh = (usd, taux) => {
  if (usd === "" || usd == null || !Number.isFinite(Number(usd))) return "";
  return String(Math.round(Number(usd) * taux * 100) / 100);
};
export const dhVersUsd = (dh, taux) => {
  if (dh === "" || dh == null || !Number.isFinite(Number(dh)) || !taux) return "";
  return Math.round((Number(dh) / taux) * 1e6) / 1e6;
};
