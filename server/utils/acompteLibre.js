// ── Acompte à la décision du partenaire (exploitant, 2026-12-05) ────────────
// « Pas de seuil d'acompte pour tous les services, à la décision des
// partenaires » : les limites par service que fixait VIT AUTO (acompte min. et
// max. en %, montant minimal, moments du solde, délai maximal) sont retirées
// de la configuration. L'interrupteur général `acomptesAutorises` reste.
// Renvoie les anciennes limites, pour la trace. Idempotent.
export async function retirerLimitesAcompte(PricingConfig) {
  const coll = PricingConfig.collection;
  const docs = await coll.find({ "modalitesPaiement.parService": { $exists: true } }).project({ "modalitesPaiement.parService": 1 }).toArray();
  if (!docs.length) return { configs: 0, anciennes: [] };
  const r = await coll.updateMany({ "modalitesPaiement.parService": { $exists: true } }, { $unset: { "modalitesPaiement.parService": "" } });
  return { configs: r.modifiedCount, anciennes: docs.map((d) => d.modalitesPaiement?.parService ?? null) };
}
