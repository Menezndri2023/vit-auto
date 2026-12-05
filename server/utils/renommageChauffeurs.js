// ── Renommage des montants des chauffeurs (lot 5b, étape 3c) ────────────────
// Exploitant, 2026-12-04 (« zéro conversion ») : depuis le lot 3b-1, ces
// montants sont dans `prixDevise` ; leur nom en …USD était trompeur.
// zonesTarifaires[].supplementUSD → supplement, forfaitTransfert.prixUSD →
// forfaitTransfert.prix. Valeurs inchangées, idempotent.
export async function renommerChampsChauffeurs(Driver) {
  const coll = Driver.collection;
  const forfaits = await coll.updateMany(
    { "forfaitTransfert.prixUSD": { $exists: true } },
    { $rename: { "forfaitTransfert.prixUSD": "forfaitTransfert.prix" } },
  );
  let zones = 0;
  for await (const d of coll.find({ "zonesTarifaires.supplementUSD": { $exists: true } })) {
    const nouvelles = d.zonesTarifaires.map((z) => {
      const { supplementUSD, ...reste } = z;
      return supplementUSD !== undefined && reste.supplement === undefined ? { ...reste, supplement: supplementUSD } : reste;
    });
    await coll.updateOne({ _id: d._id }, { $set: { zonesTarifaires: nouvelles } });
    zones += 1;
  }
  return { forfaits: forfaits.modifiedCount, zones };
}
