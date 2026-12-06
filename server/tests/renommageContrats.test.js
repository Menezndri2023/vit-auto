import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Contract from "../models/Contract.js";
import { renommerChampsContrats } from "../utils/renommageContrats.js";

// Fin de l'étape 3 (exploitant, 2026-12-04, « zéro conversion ») : les
// montants du contrat sont dans `currency` ; leurs noms en …XOF perdent ce
// suffixe (serviceFeeXOF → fraisService). Valeurs jamais modifiées.
describe("renommage des montants des contrats", () => {
  it("tous les montants renommés, valeurs et autres champs intacts, second passage sans effet", async () => {
    const _id = new mongoose.Types.ObjectId();
    await Contract.collection.insertOne({
      _id, currency: "MAD",
      terms: { days: 3, dailyRateXOF: 446, cautionXOF: 5000, serviceFeeXOF: 12, optionsXOF: 100, baseXOF: 1338, totalXOF: 1450, commissionRate: 0.1, commissionXOF: 134, partnerPayoutXOF: 1316, mensualite: 0 },
    });
    expect(await renommerChampsContrats(Contract)).toEqual({ contrats: 1 });
    const c = await Contract.collection.findOne({ _id });
    expect(c.terms).toEqual({ days: 3, commissionRate: 0.1, mensualite: 0, dailyRate: 446, caution: 5000, fraisService: 12, options: 100, base: 1338, total: 1450, commission: 134, partnerPayout: 1316 });
    expect(await renommerChampsContrats(Contract)).toEqual({ contrats: 0 });
  });
});
