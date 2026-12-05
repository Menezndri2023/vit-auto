// ── Renommage des montants des réservations (lot 5b, étape 3b) ──────────────
// Exploitant, 2026-12-04 (« zéro conversion ») : depuis le lot 3b-2, tous les
// montants d'une réservation sont dans `devise` ; leur nom en …USD (ou …FCFA)
// était trompeur. Valeurs inchangées, idempotent.
export const RENOMMAGES_RESERVATION = {
  "piece.unitPriceUSD": "piece.unitPrice",
  "piece.importFeesUSD": "piece.importFees",
  "piece.depositUSD": "piece.deposit",
  "piece.delivery.feeUSD": "piece.delivery.fee",
  "chauffeur.supplementZoneUSD": "chauffeur.supplementZone",
  "chauffeur.contrat.mensualiteUSD": "chauffeur.contrat.mensualite",
  serviceFeeFCFA: "fraisService",
};

export async function renommerChampsReservations(Booking) {
  const coll = Booking.collection;
  const champs = {};
  // Un champ à la fois, filtré sur son existence : le parent est alors
  // forcément un objet (un `chauffeur.contrat` nul ferait échouer $rename).
  for (const [ancien, nouveau] of Object.entries(RENOMMAGES_RESERVATION)) {
    const r = await coll.updateMany({ [ancien]: { $exists: true } }, { $rename: { [ancien]: nouveau } });
    champs[nouveau] = r.modifiedCount;
  }
  let echeanciers = 0;
  for await (const b of coll.find({ "chauffeur.contrat.echeances.montantUSD": { $exists: true } })) {
    const echeances = b.chauffeur.contrat.echeances.map((e) => {
      const { montantUSD, ...reste } = e;
      return montantUSD !== undefined && reste.montant === undefined ? { ...reste, montant: montantUSD } : reste;
    });
    await coll.updateOne({ _id: b._id }, { $set: { "chauffeur.contrat.echeances": echeances } });
    echeanciers += 1;
  }
  return { champs, echeanciers };
}
