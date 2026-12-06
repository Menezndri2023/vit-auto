// ── Renommage des montants des contrats (lot 5b, fin de l'étape 3) ──────────
// Exploitant, 2026-12-04 (« zéro conversion ») : les montants de `terms` sont
// dans `currency` ; leur nom en …XOF datait de l'époque où tout était en
// francs CFA. terms.dailyRateXOF → terms.dailyRate, …, serviceFeeXOF →
// fraisService (même nom que sur la réservation). Valeurs inchangées,
// idempotent.
export const RENOMMAGES_CONTRAT = {
  "terms.dailyRateXOF": "terms.dailyRate",
  "terms.cautionXOF": "terms.caution",
  "terms.serviceFeeXOF": "terms.fraisService",
  "terms.optionsXOF": "terms.options",
  "terms.baseXOF": "terms.base",
  "terms.totalXOF": "terms.total",
  "terms.commissionXOF": "terms.commission",
  "terms.partnerPayoutXOF": "terms.partnerPayout",
};

export async function renommerChampsContrats(Contract) {
  const coll = Contract.collection;
  const filtre = { $or: Object.keys(RENOMMAGES_CONTRAT).map((c) => ({ [c]: { $exists: true } })) };
  const r = await coll.updateMany(filtre, { $rename: RENOMMAGES_CONTRAT });
  return { contrats: r.modifiedCount };
}
