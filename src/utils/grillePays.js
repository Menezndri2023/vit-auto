// Grilles fixes par pays (exploitant, 2026-12-03 : « zéro conversion ») —
// miroir de grilleDuPays (server/services/pricingEngine.js). Abonnements et
// mises en avant ont un prix propre à chaque pays, dans sa devise : jamais
// convertis. Repli : le pays, sinon un pays de même devise, sinon le Maroc.
// Miroir de GRILLES_PAYS_DEPART (server/config/defaultPricingConfig.js) :
// repli tant que /api/pricing/config n'a pas répondu. Options de location et
// fidélité (lot 3b-2) : prix par jour / par location dans la devise du pays ;
// 100 points = `uniteParPoint` unités de cette devise (1 % de remise).
export const GRILLES_PAYS_REPLI = {
  MA: { devise: "MAD", abonnements: { individuel_plus: 99, business: 199, exportateur: 499 }, boosts: { "24h": 20, "7d": 50, "30d": 120, international: 200 },
    options: { gps: 167, babySeat: 117, insurance: 250, driver: 833, additionalDriver: 0, unlimitedMileage: 0, airportDelivery: 0 }, fidelite: { uniteParPoint: 10 },
    importAssist: { Silver: 3900, Gold: 8900, Platinum: 17900, standard: 900, premium: 2200, expertise: 4900, creditMin: 1100, creditMax: 22000 },
    publicites: { banner: 100, homepage_feature: 200, category_promo: 150, seo: 250 },
    fraisService: { min: 10, max: 250 }, fraisEstimationImport: { min: 3300, max: 16500 } },
  FR: { devise: "EUR", abonnements: { individuel_plus: 9, business: 19, exportateur: 49 }, boosts: { "24h": 2, "7d": 5, "30d": 11, international: 19 },
    options: { gps: 15, babySeat: 10.5, insurance: 22.5, driver: 75, additionalDriver: 0, unlimitedMileage: 0, airportDelivery: 0 }, fidelite: { uniteParPoint: 1 },
    publicites: { banner: 9, homepage_feature: 19, category_promo: 14, seo: 23 },
    fraisService: { min: 1, max: 23 }, fraisEstimationImport: { min: 300, max: 1500 } },
  CI: { devise: "XOF", abonnements: { individuel_plus: 6000, business: 12000, exportateur: 30000 }, boosts: { "24h": 1200, "7d": 3000, "30d": 7000, international: 12000 },
    options: { gps: 10000, babySeat: 7000, insurance: 15000, driver: 50000, additionalDriver: 0, unlimitedMileage: 0, airportDelivery: 0 }, fidelite: { uniteParPoint: 600 },
    importAssist: { Silver: 230000, Gold: 530000, Platinum: 1070000, standard: 55000, premium: 130000, expertise: 290000, creditMin: 65000, creditMax: 1300000 },
    publicites: { banner: 6000, homepage_feature: 12000, category_promo: 9000, seo: 15000 },
    fraisService: { min: 600, max: 15000 }, fraisEstimationImport: { min: 200000, max: 1000000 } },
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

/**
 * Grille dont la devise est `devise` (miroir de uniteParPoint,
 * server/utils/fideliteDevise.js) : le pays donné s'il a cette devise, sinon
 * un pays de même devise. null si aucune (ancienne annonce en USD).
 */
export function grilleDeDevise(grilles, devise, pays = null) {
  const d = String(devise || "").toUpperCase();
  if (!d || d === "USD") return null;
  const g = grilles && Object.keys(grilles).length ? grilles : GRILLES_PAYS_REPLI;
  const code = String(pays || "").toUpperCase();
  if (g[code] && String(g[code].devise || "").toUpperCase() === d) return { pays: code, ...g[code] };
  const meme = Object.entries(g).find(([, v]) => String(v?.devise || "").toUpperCase() === d);
  return meme ? { pays: meme[0], ...meme[1] } : null;
}
