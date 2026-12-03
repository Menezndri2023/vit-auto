import { describe, it, expect } from "vitest";
import { termesEnDirhams } from "../utils/contratEnDirhams.js";
import { createContract } from "../controllers/contractController.js";
import ExchangeRate from "../models/ExchangeRate.js";
import Booking from "../models/Booking.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Contrat en dirhams (décision de l'exploitant, 2026-12-02) : montants figés
// au taux du jour, arrondis au dirham, taux et source conservés.
const MAD = { code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 9.9174, active: true };

describe("termesEnDirhams", () => {
  it("convertit chaque montant au taux MAD, arrondi au dirham, et garde le taux", async () => {
    await ExchangeRate.create(MAD);
    const r = await termesEnDirhams({ dailyRateXOF: 45, totalXOF: 135.5, cautionXOF: 500, startDate: "2026-12-10", conditions: "x" });
    expect(r.currency).toBe("MAD");
    expect(r.terms.dailyRateXOF).toBe(446);   // 45 × 9,9174 = 446,28
    expect(r.terms.totalXOF).toBe(1344);      // 135,5 × 9,9174 = 1343,8
    expect(r.terms.cautionXOF).toBe(4959);    // 500 × 9,9174 = 4958,7
    expect(r.terms.startDate).toBe("2026-12-10"); // non-montants intacts
    expect(r.terms.conditions).toBe("x");
    expect(r.tauxChange).toMatchObject({ de: "USD", vers: "MAD", taux: 9.9174 });
    expect(r.tauxChange.source).toBeTruthy();
  });

  it("montant absent : laissé absent (pas de 0 inventé)", async () => {
    await ExchangeRate.create(MAD);
    const r = await termesEnDirhams({ totalXOF: 10, optionsXOF: undefined, commissionXOF: null });
    expect(r.terms.optionsXOF).toBeUndefined();
    expect(r.terms.commissionXOF).toBeNull();
  });

  it("sans taux MAD actif : rien n'est converti, le contrat reste en USD", async () => {
    await ExchangeRate.create({ ...MAD, active: false });
    const r = await termesEnDirhams({ totalXOF: 135.5 });
    expect(r).toEqual({ terms: { totalXOF: 135.5 }, currency: "USD", tauxChange: null });
  });

  it("devise source autre que l'USD : aucune conversion", async () => {
    await ExchangeRate.create(MAD);
    const r = await termesEnDirhams({ totalXOF: 135.5 }, "EUR");
    expect(r).toEqual({ terms: { totalXOF: 135.5 }, currency: "EUR", tauxChange: null });
  });
});

describe("createContract : contrat en dirhams", () => {
  it("fige les montants en DH et le taux ; la réservation reste en USD", async () => {
    await ExchangeRate.create({ ...MAD, rateFromUSD: 10 });
    const client = await createUser();
    const owner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: owner._id, pricePerDay: 40 });
    const booking = await Booking.create({
      type: "location", client: client._id, vehicle: vehicle._id, status: "confirmed",
      clientInfo: { firstName: client.firstName, lastName: client.lastName, email: client.email, passportNumber: "P1234567" },
      montantTotal: 120, commissionRate: 0.02, commissionAmount: 2.4,
    });

    const { req, res } = mockReqRes({ user: owner, body: { bookingId: booking._id.toString() } });
    await createContract(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.contract.currency).toBe("MAD");
    expect(res.body.contract.terms.totalXOF).toBe(1200);
    expect(res.body.contract.terms.commissionXOF).toBe(24);
    expect(res.body.contract.tauxChange.taux).toBe(10);

    const relu = await Booking.findById(booking._id).lean();
    expect(relu.montantTotal).toBe(120);
  });
});
