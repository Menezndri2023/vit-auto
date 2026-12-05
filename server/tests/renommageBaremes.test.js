import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import ImportCostConfig from "../models/ImportCostConfig.js";
import ShippingLaneRate from "../models/ShippingLaneRate.js";
import { renommerChampsBaremes } from "../utils/renommageBaremes.js";
import { nomsActuelsBareme } from "../utils/deviseImport.js";

// Lot 5b, étape 3d (exploitant, 2026-12-04, « zéro conversion ») : les
// montants des barèmes d'import sont dans `devise` ; leurs noms en …USD
// perdent ce suffixe. Valeurs jamais modifiées.
describe("renommage des montants des barèmes d'import", () => {
  it("migration : barème et liaison renommés, valeurs intactes, second passage sans effet", async () => {
    const b = new mongoose.Types.ObjectId();
    const l = new mongoose.Types.ObjectId();
    await ImportCostConfig.collection.insertOne({
      _id: b, country: "Maroc", devise: "MAD", transitFixedFeeUSD: 1500, redevancesFixedFeeUSD: 1000,
      portFeesFixedUSD: 3000, deliveryFixedFeeUSD: 2000, defaultSeaFreightUSD: 12000, defaultInlandTransportUSD: 1500,
    });
    await ShippingLaneRate.collection.insertOne({ _id: l, sourceCountry: "France", destCountry: "Maroc", devise: "MAD", seaFreightUSD: 10000, inlandTransportUSD: 1000 });

    expect(await renommerChampsBaremes(ImportCostConfig, ShippingLaneRate)).toEqual({ baremes: 1, liaisons: 1 });
    const c = await ImportCostConfig.collection.findOne({ _id: b });
    expect(c).toMatchObject({ transitFixedFee: 1500, redevancesFixedFee: 1000, portFeesFixed: 3000, deliveryFixedFee: 2000, defaultSeaFreight: 12000, defaultInlandTransport: 1500 });
    expect(Object.keys(c).filter((k) => k.endsWith("USD"))).toEqual([]);
    const v = await ShippingLaneRate.collection.findOne({ _id: l });
    expect(v).toMatchObject({ seaFreight: 10000, inlandTransport: 1000 });
    expect(v.seaFreightUSD).toBeUndefined();

    expect(await renommerChampsBaremes(ImportCostConfig, ShippingLaneRate)).toEqual({ baremes: 0, liaisons: 0 });
  });

  it("une page admin restée ouverte (anciens noms) est comprise ; le nom actuel prime", () => {
    const body = { country: "Maroc", transitFixedFeeUSD: 1500, portFeesFixed: 3000, portFeesFixedUSD: 9 };
    nomsActuelsBareme(body);
    expect(body).toEqual({ country: "Maroc", transitFixedFee: 1500, portFeesFixed: 3000 });
  });
});
