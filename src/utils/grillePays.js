// Grilles fixes par pays (exploitant, 2026-12-03 : « zéro conversion ») —
// miroir de grilleDuPays (server/services/pricingEngine.js). Abonnements et
// mises en avant ont un prix propre à chaque pays, dans sa devise : jamais
// convertis. Repli : le pays, sinon un pays de même devise, sinon le Maroc.
export const GRILLES_PAYS_REPLI = {
  MA: { devise: "MAD", abonnements: { individuel_plus: 99, business: 199, exportateur: 499 }, boosts: { "24h": 20, "7d": 50, "30d": 120, international: 200 } },
};

export function grilleDuPays(grilles, pays, deviseDuPays = null) {
  const g = grilles && Object.keys(grilles).length ? grilles : GRILLES_PAYS_REPLI;
  const code = String(pays || "").toUpperCase();
  if (g[code]) return { pays: code, ...g[code] };
  const devise = String(deviseDuPays || "").toUpperCase();
  const meme = devise && Object.entries(g).find(([, v]) => String(v?.devise || "").toUpperCase() === devise);
  if (meme) return { pays: meme[0], ...meme[1] };
  return g.MA ? { pays: "MA", ...g.MA } : null;
}
