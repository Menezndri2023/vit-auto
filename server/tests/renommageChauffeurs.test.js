import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Driver from "../models/Driver.js";
import { renommerChampsChauffeurs } from "../utils/renommageChauffeurs.js";
import { nomsActuelsTarifs } from "../utils/prixTarifs.js";

// Lot 5b, étape 3c (exploitant, 2026-12-04, « zéro conversion ») : les
// montants des chauffeurs sont dans `prixDevise` ; leurs noms en …USD
// deviennent supplement / prix. Valeurs jamais modifiées.
describe("renommage des montants des chauffeurs", () => {
  it("migration : zones et forfait renommés, valeurs intactes, second passage sans effet", async () => {
    const avec = new mongoose.Types.ObjectId();
    const sans = new mongoose.Types.ObjectId();
    await Driver.collection.insertMany([
      { _id: avec, prixDevise: "MAD", zonesTarifaires: [{ nom: "Aéroport", supplementUSD: 50 }, { nom: "Essaouira", supplementUSD: 400 }],
        forfaitTransfert: { actif: true, libelle: "Aéroport ↔ Médina", prixUSD: 250, prixEntered: 250, dureeHeures: 1.5 } },
      { _id: sans, prixDevise: "MAD", zonesTarifaires: [], forfaitTransfert: { actif: false, prixUSD: null } },
    ]);
    expect(await renommerChampsChauffeurs(Driver)).toEqual({ forfaits: 2, zones: 1 });
    const d = await Driver.collection.findOne({ _id: avec });
    expect(d.zonesTarifaires).toEqual([{ nom: "Aéroport", supplement: 50 }, { nom: "Essaouira", supplement: 400 }]);
    expect(d.forfaitTransfert).toEqual({ actif: true, libelle: "Aéroport ↔ Médina", prixEntered: 250, dureeHeures: 1.5, prix: 250 });
    expect((await Driver.collection.findOne({ _id: sans })).forfaitTransfert).toEqual({ actif: false, prix: null });
    expect(await renommerChampsChauffeurs(Driver)).toEqual({ forfaits: 0, zones: 0 });
  });

  it("une page restée ouverte (anciens noms) est comprise ; le nom actuel prime", () => {
    const body = {
      zonesTarifaires: [{ nom: "A", supplementUSD: 50 }, { nom: "B", supplement: 70, supplementUSD: 7 }],
      forfaitTransfert: { actif: true, prixUSD: 250 },
    };
    nomsActuelsTarifs(body);
    expect(body.zonesTarifaires).toEqual([{ nom: "A", supplement: 50 }, { nom: "B", supplement: 70 }]);
    expect(body.forfaitTransfert).toEqual({ actif: true, prix: 250 });
  });
});
