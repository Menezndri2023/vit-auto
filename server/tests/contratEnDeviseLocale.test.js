import { describe, it, expect } from "vitest";
import { termesEnDeviseLocale, deviseLocaleAnnonce } from "../utils/contratEnDeviseLocale.js";
import { createContract } from "../controllers/contractController.js";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import Booking from "../models/Booking.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Contrat dans la devise du pays de l'annonce (décision de l'exploitant,
// 2026-12-03) : Maroc → dirham, France → euro, Côte d'Ivoire → FCFA.
const MAD = { code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 9.9174, active: true };
const EUR = { code: "EUR", name: "Euro", symbol: "€", rateFromUSD: 0.9147, active: true };
const XOF = { code: "XOF", name: "Franc CFA", symbol: "FCFA", rateFromUSD: 600, active: true };
const PAYS = [
  { code: "MA", name: "Maroc", defaultCurrency: "MAD", active: true },
  { code: "FR", name: "France", defaultCurrency: "EUR", active: true },
  { code: "CI", name: "Côte d'Ivoire", defaultCurrency: "XOF", active: true },
];

describe("deviseLocaleAnnonce", () => {
  it("devise figée de l'annonce, sinon devise de son pays, sinon dirham", async () => {
    await CountryConfig.insertMany(PAYS);
    expect(await deviseLocaleAnnonce({ country: "FR" })).toBe("EUR");
    expect(await deviseLocaleAnnonce({ country: "CI" })).toBe("XOF");
    expect(await deviseLocaleAnnonce({ country: "MA" })).toBe("MAD");
    expect(await deviseLocaleAnnonce({ country: "FR", currency: "MAD" })).toBe("MAD");
    expect(await deviseLocaleAnnonce({ country: "ZZ" })).toBe("MAD");
    expect(await deviseLocaleAnnonce(null)).toBe("MAD");
  });

  it("accepte l'identifiant d'une annonce", async () => {
    await CountryConfig.insertMany(PAYS);
    const v = await createVehicleDoc({ country: "FR" });
    expect(await deviseLocaleAnnonce(v._id)).toBe("EUR");
  });
});

describe("termesEnDeviseLocale", () => {
  it("dirham : arrondi au dirham, taux gardé", async () => {
    await ExchangeRate.create(MAD);
    const r = await termesEnDeviseLocale({ dailyRateXOF: 45, totalXOF: 135.5, cautionXOF: 500, startDate: "2026-12-10" }, { deviseCible: "MAD" });
    expect(r.currency).toBe("MAD");
    expect(r.terms.dailyRateXOF).toBe(446);   // 45 × 9,9174 = 446,28
    expect(r.terms.totalXOF).toBe(1344);      // 135,5 × 9,9174 = 1343,8
    expect(r.terms.cautionXOF).toBe(4959);
    expect(r.terms.startDate).toBe("2026-12-10");
    expect(r.tauxChange).toMatchObject({ de: "USD", vers: "MAD", taux: 9.9174 });
  });

  it("euro : au centime près", async () => {
    await ExchangeRate.create(EUR);
    const r = await termesEnDeviseLocale({ totalXOF: 135.5 }, { deviseCible: "EUR" });
    expect(r.currency).toBe("EUR");
    expect(r.terms.totalXOF).toBe(123.94);    // 135,5 × 0,9147 = 123,94
  });

  it("FCFA : sans décimale", async () => {
    await ExchangeRate.create(XOF);
    const r = await termesEnDeviseLocale({ totalXOF: 135.55 }, { deviseCible: "XOF" });
    expect(r.terms.totalXOF).toBe(81330);
  });

  it("montant absent : laissé absent (pas de 0 inventé)", async () => {
    await ExchangeRate.create(MAD);
    const r = await termesEnDeviseLocale({ totalXOF: 10, optionsXOF: undefined, commissionXOF: null }, { deviseCible: "MAD" });
    expect(r.terms.optionsXOF).toBeUndefined();
    expect(r.terms.commissionXOF).toBeNull();
  });

  it("sans taux actif : rien n'est converti, le contrat reste en USD", async () => {
    await ExchangeRate.create({ ...EUR, active: false });
    const r = await termesEnDeviseLocale({ totalXOF: 135.5 }, { deviseCible: "EUR" });
    expect(r).toEqual({ terms: { totalXOF: 135.5 }, currency: "USD", tauxChange: null });
  });

  it("montants source dans une autre devise que l'USD : aucune conversion", async () => {
    await ExchangeRate.create(MAD);
    const r = await termesEnDeviseLocale({ totalXOF: 135.5 }, { deviseCible: "MAD", deviseSource: "EUR" });
    expect(r).toEqual({ terms: { totalXOF: 135.5 }, currency: "EUR", tauxChange: null });
  });
});

describe("createContract : devise du pays de l'annonce", () => {
  const reserver = async (pays) => {
    const client = await createUser();
    const owner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: owner._id, pricePerDay: 40, country: pays });
    const booking = await Booking.create({
      type: "location", client: client._id, vehicle: vehicle._id, status: "confirmed",
      clientInfo: { firstName: client.firstName, lastName: client.lastName, email: client.email, passportNumber: "P1234567" },
      montantTotal: 120, commissionRate: 0.02, commissionAmount: 2.4,
    });
    const { req, res } = mockReqRes({ user: owner, body: { bookingId: booking._id.toString() } });
    await createContract(req, res);
    return { res, booking };
  };

  it("annonce au Maroc → contrat en dirhams ; la réservation reste en USD", async () => {
    await ExchangeRate.create({ ...MAD, rateFromUSD: 10 });
    await CountryConfig.insertMany(PAYS);
    const { res, booking } = await reserver("MA");
    expect(res.statusCode).toBe(201);
    expect(res.body.contract.currency).toBe("MAD");
    expect(res.body.contract.terms.totalXOF).toBe(1200);
    expect(res.body.contract.terms.commissionXOF).toBe(24);
    expect(res.body.contract.tauxChange.taux).toBe(10);
    expect((await Booking.findById(booking._id).lean()).montantTotal).toBe(120);
  });

  it("annonce en France → contrat en euros", async () => {
    await ExchangeRate.insertMany([MAD, { ...EUR, rateFromUSD: 0.9 }]);
    await CountryConfig.insertMany(PAYS);
    const { res } = await reserver("FR");
    expect(res.body.contract.currency).toBe("EUR");
    expect(res.body.contract.terms.totalXOF).toBe(108);
  });
});
