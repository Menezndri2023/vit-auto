// Ventes conclues par demande d'essai, regroupées PAR DEVISE (lot 4b,
// « zéro conversion », 2026-12-03) : jamais un total qui additionne des DH et
// des euros. Partagé par les statistiques (salesLeadController) et le rapport
// hebdomadaire (weeklyFunnelReport).
import { arrondirLocal } from "./montantLocal.js";

/** Ventes regroupées par devise : [{ devise, ventes, revenue, commission }], la plus fréquente d'abord. */
export function ventesParDevise(sold) {
  const groupes = new Map();
  for (const l of sold) {
    // Vente déclarée : prix final dans sa devise ; ancienne demande sans
    // devise de vente : ancien montant USD, présenté comme tel.
    const devise = String(l.sale?.currency || (l.sale?.finalPriceUSD != null ? "USD" : "") || "USD").toUpperCase();
    const g = groupes.get(devise) || { devise, ventes: 0, revenue: 0, commission: 0 };
    g.ventes += 1;
    g.revenue += Number(l.sale?.currency ? l.sale.finalPrice : l.sale?.finalPriceUSD) || 0;
    const commission = l.commission?.amount != null
      ? l.commission.amount
      : l.sale?.currency && l.sale?.finalPrice != null && l.commission?.rate != null && l.commission?.amountUSD
        ? l.sale.finalPrice * l.commission.rate
        : (l.commission?.amountUSD || 0);
    g.commission += Number(commission) || 0;
    groupes.set(devise, g);
  }
  return [...groupes.values()]
    .map((g) => ({ ...g, revenue: arrondirLocal(g.revenue, g.devise), commission: arrondirLocal(g.commission, g.devise) }))
    .sort((a, b) => b.ventes - a.ventes || b.revenue - a.revenue);
}
