import { describe, it, expect, beforeEach } from "vitest";
import ImportCostConfig from "../models/ImportCostConfig.js";
import ShippingLaneRate from "../models/ShippingLaneRate.js";
import ExchangeRate from "../models/ExchangeRate.js";
import { computeImportCost, ventilerDevis } from "../services/importCostEngine.js";
import { conversionBareme, CHAMPS_BAREME, deviseDestination } from "../utils/deviseImport.js";
import * as c from "../controllers/importCostController.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import { createUser } from "./helpers/fixtures.js";

// Lot 4c (exploitant, 2026-12-03 : « zéro conversion », sauf l'import-export
// vers la devise du client) : le devis d'importation est calculé et rendu dans
// la devise du pays de destination ; les frais du barème y sont saisis
// directement ; seul le prix de l'exportateur (et un fret coté ailleurs) est
// converti, une fois.

const ANNEE = new Date().getFullYear();

beforeEach(async () => {
  await ImportCostConfig.deleteMany({});
  await ShippingLaneRate.deleteMany({});
  await ExchangeRate.deleteMany({});
  await ExchangeRate.insertMany([
    { code: "MAD", name: "Dirham", symbol: "DH", rateFromUSD: 10, active: true },
    { code: "EUR", name: "Euro", symbol: "€", rateFromUSD: 0.9, active: true },
  ]);
});

const MAROC = {
  country: "Maroc", devise: "MAD",
  customsDutyPercent: 17.5, parafiscalPercent: 0.25, vatPercent: 20,
  transitFixedFeeUSD: 1500, redevancesFixedFeeUSD: 1000, portFeesFixedUSD: 3000,
  deliveryFixedFeeUSD: 2000, insurancePercent: 1, defaultSeaFreightUSD: 12000,
  defaultInlandTransportUSD: 1500,
};

describe("devis dans la devise du client", () => {
  it("barème en DH, annonce en euros : devis en DH, frais du barème jamais convertis", async () => {
    await ImportCostConfig.create(MAROC);
    const r = await computeImportCost({ vehiclePrice: 9000, currency: "EUR", sourceCountry: "Chine", destCountry: "Maroc", vehicleYear: ANNEE });
    expect(r.available).toBe(true);
    expect(r.currency).toBe("MAD");
    expect(r.prixVendeur).toEqual({ montant: 9000, devise: "EUR" });
    expect(r.breakdown.vehiclePrice).toBe(100000);        // 9 000 € → 100 000 DH (taux du jour)
    expect(r.breakdown.portFees).toBe(3000);              // saisi en DH, inchangé
    expect(r.breakdown.delivery).toBe(2000);
    expect(r.breakdown.seaFreight).toBe(12000);
    expect(r.breakdown.inlandTransport).toBe(1500);
    expect(r.breakdown.transit).toBe(2500);
    expect(Number.isInteger(r.grandTotal)).toBe(true);    // au dirham près
  });

  it("le total est la somme exacte des lignes affichées, et la ventilation aussi", async () => {
    await ImportCostConfig.create(MAROC);
    const r = await computeImportCost({ vehiclePrice: 12345, currency: "EUR", sourceCountry: "Chine", destCountry: "Maroc", vehicleYear: ANNEE });
    const b = r.breakdown;
    expect(r.grandTotal).toBe(b.vehiclePrice + b.inlandTransport + b.seaFreight + b.insurance + b.portFees + b.customs + b.delivery + b.commission);
    const v = ventilerDevis(r);
    expect(v.exportateur + v.logistique + v.droitsTaxes + v.fraisVitAuto).toBe(r.grandTotal);
    expect(v.fraisVitAuto).toBe(0);
    expect(v.prixVendeur).toEqual({ montant: 12345, devise: "EUR" });
  });

  it("annonce déjà dans la devise du client : aucune conversion", async () => {
    await ImportCostConfig.create(MAROC);
    await ExchangeRate.deleteMany({});
    const r = await computeImportCost({ vehiclePrice: 180000, currency: "MAD", destCountry: "Maroc", vehicleYear: ANNEE });
    expect(r.available).toBe(true);
    expect(r.breakdown.vehiclePrice).toBe(180000);
    expect(r.tauxConversion).toBeNull();
  });

  it("liaison de fret cotée dans une autre devise : convertie vers celle du client", async () => {
    await ImportCostConfig.create(MAROC);
    await ShippingLaneRate.create({ sourceCountry: "Chine", destCountry: "Maroc", devise: "EUR", seaFreightUSD: 900, inlandTransportUSD: 90 });
    const r = await computeImportCost({ vehiclePrice: 100000, currency: "MAD", sourceCountry: "Chine", destCountry: "Maroc", vehicleYear: ANNEE });
    expect(r.breakdown.seaFreight).toBe(10000);
    expect(r.breakdown.inlandTransport).toBe(1000);
  });

  it("ancien barème en USD : lu en dollars et rendu en DH", async () => {
    await ImportCostConfig.create({ ...MAROC, devise: null, portFeesFixedUSD: 300, deliveryFixedFeeUSD: 200 });
    const r = await computeImportCost({ vehiclePrice: 100000, currency: "MAD", destCountry: "Maroc", vehicleYear: ANNEE });
    expect(r.currency).toBe("MAD");
    expect(r.breakdown.portFees).toBe(3000);
    expect(r.breakdown.delivery).toBe(2000);
  });

  it("ancien barème et devise du pays sans taux : devis dans la devise de l'annonce, jamais refusé", async () => {
    await ImportCostConfig.create({ ...MAROC, devise: null });
    await ExchangeRate.deleteMany({ code: "MAD" });
    const r = await computeImportCost({ vehiclePrice: 10000, currency: "USD", destCountry: "Maroc", vehicleYear: ANNEE });
    expect(r.available).toBe(true);
    expect(r.currency).toBe("USD");
  });

  it("barème en DH antérieur au champ du transport par défaut : 150 $US convertis, jamais 150 DH", async () => {
    await ImportCostConfig.collection.insertOne({ ...MAROC, defaultInlandTransportUSD: undefined, active: true });
    await ImportCostConfig.collection.updateOne({ country: "Maroc" }, { $unset: { defaultInlandTransportUSD: "" } });
    const r = await computeImportCost({ vehiclePrice: 100000, currency: "MAD", destCountry: "Maroc", vehicleYear: ANNEE });
    expect(r.breakdown.inlandTransport).toBe(1500);
  });

  it("limite d'âge : refus même sans aucun taux de change", async () => {
    await ImportCostConfig.create({ ...MAROC, maxVehicleAgeYears: 5 });
    await ExchangeRate.deleteMany({});
    const r = await computeImportCost({ vehiclePrice: 9000, currency: "EUR", destCountry: "Maroc", vehicleYear: ANNEE - 8 });
    expect(r).toMatchObject({ available: false, importAllowed: false, reason: "AGE_LIMIT" });
  });
});

describe("devise d'une destination", () => {
  it("nom libre ou code, jamais le dirham par défaut pour un pays inconnu", async () => {
    expect(await deviseDestination("Maroc")).toBe("MAD");
    expect(await deviseDestination("Côte d'Ivoire")).toBe("XOF");
    expect(await deviseDestination("SN")).toBe("XOF");
    expect(await deviseDestination("Nigeria")).toBe("NGN");
    expect(await deviseDestination("Ouganda")).toBeNull();
  });

  it("migration : montants USD convertis et arrondis au dirham, devise posée", async () => {
    const set = await conversionBareme({ transitFixedFeeUSD: 150.4, portFeesFixedUSD: 300, devise: null }, CHAMPS_BAREME, "MAD");
    expect(set).toMatchObject({ devise: "MAD", transitFixedFeeUSD: 1504, portFeesFixedUSD: 3000 });
    expect(await conversionBareme({ transitFixedFeeUSD: 1500, devise: "MAD" }, CHAMPS_BAREME, "MAD")).toBeNull();
  });
});

describe("administration des barèmes", () => {
  it("nouveau barème : montants saisis en DH ; ceux laissés vides = valeurs génériques converties", async () => {
    const admin = await createUser({ role: "admin", adminScopes: ["super_admin"] });
    const { req, res } = mockReqRes({ user: admin, body: { country: "Maroc", customsDutyPercent: 17.5, portFeesFixedUSD: 2500 } });
    await c.upsertCostConfig(req, res);
    expect(res.statusCode).toBe(200);
    const conf = await ImportCostConfig.findOne({ country: "Maroc" }).lean();
    expect(conf).toMatchObject({ devise: "MAD", portFeesFixedUSD: 2500, transitFixedFeeUSD: 1500, defaultSeaFreightUSD: 12000 });
  });

  it("ancien barème en USD modifié en partie : les montants non saisis sont convertis, jamais relus comme des DH", async () => {
    await ImportCostConfig.create({ ...MAROC, devise: null, transitFixedFeeUSD: 150, portFeesFixedUSD: 300 });
    const admin = await createUser({ role: "admin", adminScopes: ["super_admin"] });
    const { req, res } = mockReqRes({ user: admin, body: { country: "Maroc", vatPercent: 20, portFeesFixedUSD: 2800 } });
    await c.upsertCostConfig(req, res);
    expect(res.statusCode).toBe(200);
    const conf = await ImportCostConfig.findOne({ country: "Maroc" }).lean();
    expect(conf).toMatchObject({ devise: "MAD", transitFixedFeeUSD: 1500, portFeesFixedUSD: 2800 });
  });

  it("nouvelle liaison : dans la devise du barème de destination", async () => {
    await ImportCostConfig.create(MAROC);
    const admin = await createUser({ role: "admin", adminScopes: ["super_admin"] });
    const { req, res } = mockReqRes({ user: admin, body: { sourceCountry: "Chine", destCountry: "Maroc", seaFreightUSD: 11000 } });
    await c.createLaneRate(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.lane).toMatchObject({ devise: "MAD", seaFreightUSD: 11000 });
  });
});
