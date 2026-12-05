// Ventes conclues par demande d'essai, regroupées PAR DEVISE (lot 4b,
// « zéro conversion », 2026-12-03) : jamais un total qui additionne des DH et
// des euros. Partagé par les statistiques (salesLeadController) et le rapport
// hebdomadaire (weeklyFunnelReport).
import { arrondirLocal } from "./montantLocal.js";

/** Ventes regroupées par devise : [{ devise, ventes, revenue, commission }], la plus fréquente d'abord. */
export function ventesParDevise(sold) {
  const groupes = new Map();
  for (const l of sold) {
    // Prix final dans la devise de la vente ; les anciennes ventes en USD ont
    // été reprises telles quelles (currency « USD », lot 5b 3-0).
    const devise = String(l.sale?.currency || "USD").toUpperCase();
    const g = groupes.get(devise) || { devise, ventes: 0, revenue: 0, commission: 0 };
    g.ventes += 1;
    g.revenue += Number(l.sale?.finalPrice) || 0;
    g.commission += Number(l.commission?.amount) || 0;
    groupes.set(devise, g);
  }
  return [...groupes.values()]
    .map((g) => ({ ...g, revenue: arrondirLocal(g.revenue, g.devise), commission: arrondirLocal(g.commission, g.devise) }))
    .sort((a, b) => b.ventes - a.ventes || b.revenue - a.revenue);
}
