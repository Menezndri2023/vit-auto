// ── Renommage des montants des pièces détachées (lot 5b, étape 3a) ──────────
// Exploitant, 2026-12-04 (« zéro conversion ») : depuis le lot 4a, ces
// montants sont dans la devise de la pièce (`prixDevise`) ; leur nom en …USD
// était trompeur. importInfo.feesUSD → importInfo.fees, shipping.forfaitUSD →
// shipping.forfait, shipping.freeAboveUSD → shipping.freeAbove, y compris
// dans chaque zone tarifaire. Valeurs inchangées, idempotent.
export async function renommerChampsPieces(SparePart) {
  const coll = SparePart.collection;
  const simples = await coll.updateMany(
    { $or: [{ "importInfo.feesUSD": { $exists: true } }, { "shipping.forfaitUSD": { $exists: true } }, { "shipping.freeAboveUSD": { $exists: true } }] },
    { $rename: { "importInfo.feesUSD": "importInfo.fees", "shipping.forfaitUSD": "shipping.forfait", "shipping.freeAboveUSD": "shipping.freeAbove" } },
  );
  let zones = 0;
  for await (const p of coll.find({ "shipping.zones": { $elemMatch: { $or: [{ forfaitUSD: { $exists: true } }, { freeAboveUSD: { $exists: true } }] } } })) {
    const nouvelles = p.shipping.zones.map((z) => {
      const { forfaitUSD, freeAboveUSD, ...reste } = z;
      return {
        ...reste,
        ...(forfaitUSD !== undefined && reste.forfait === undefined ? { forfait: forfaitUSD } : {}),
        ...(freeAboveUSD !== undefined && reste.freeAbove === undefined ? { freeAbove: freeAboveUSD } : {}),
      };
    });
    await coll.updateOne({ _id: p._id }, { $set: { "shipping.zones": nouvelles } });
    zones += 1;
  }
  return { pieces: simples.modifiedCount, zones };
}
