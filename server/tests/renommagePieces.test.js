import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import SparePart from "../models/SparePart.js";
import CountryConfig from "../models/CountryConfig.js";
import ExchangeRate from "../models/ExchangeRate.js";
import { createPart } from "../controllers/partController.js";
import { renommerChampsPieces } from "../utils/renommagePieces.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 5b, étape 3a (exploitant, 2026-12-04, « zéro conversion ») : les
// montants des pièces sont dans la devise de la pièce ; leurs noms en …USD
// deviennent fees / forfait / freeAbove. Valeurs jamais modifiées.
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

beforeEach(async () => {
  await ExchangeRate.insertMany([{ code: "MAD", name: "Dirham", symbol: "DH", rateFromUSD: 10, active: true }]);
  await CountryConfig.insertMany([{ code: "MA", name: "Maroc", defaultCurrency: "MAD" }]);
});

describe("renommage des montants des pièces", () => {
  it("migration : champs et zones renommés, valeurs intactes, second passage sans effet", async () => {
    const _id = new mongoose.Types.ObjectId();
    await SparePart.collection.insertOne({
      _id, prixDevise: "MAD", price: 380,
      importInfo: { originCountry: "FR", feesUSD: 250 },
      shipping: { mode: "forfait", forfaitUSD: 40, freeAboveUSD: 1500, zones: [{ countries: ["MA"], forfaitUSD: 30, freeAboveUSD: null }] },
    });
    expect(await renommerChampsPieces(SparePart)).toEqual({ pieces: 1, zones: 1 });
    const p = await SparePart.collection.findOne({ _id });
    expect(p.importInfo).toEqual({ originCountry: "FR", fees: 250 });
    expect(p.shipping).toEqual({ mode: "forfait", forfait: 40, freeAbove: 1500, zones: [{ countries: ["MA"], forfait: 30, freeAbove: null }] });
    expect(await renommerChampsPieces(SparePart)).toEqual({ pieces: 0, zones: 0 });
  });

  it("une page restée ouverte qui envoie encore les anciens noms est comprise", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, partnerActivity: "pieces", country: "MA" });
    const { req, res } = mockReqRes({ user: owner, body: {
      category: "FREINAGE", title: "Plaquettes", condition: "neuf", compatibility: [{ marque: "Dacia" }], stock: 5, ville: "Casablanca", images: [IMG],
      prixDevise: "MAD", price: 380, saleMode: "import",
      importInfo: { originCountry: "FR", leadTimeDays: 15, feesUSD: 250, depositPercent: 50 },
      shipping: { mode: "forfait", forfaitUSD: 40, freeAboveUSD: 1500, deliveryDaysMin: 1, deliveryDaysMax: 3 },
    } });
    await createPart(req, res);
    expect(res.statusCode).toBe(201);
    const p = await SparePart.findById(res.body.part._id).lean();
    expect(p.importInfo.fees).toBe(250);
    expect(p.shipping).toMatchObject({ forfait: 40, freeAbove: 1500 });
    expect(p.shipping.forfaitUSD).toBeUndefined();
  });
});
