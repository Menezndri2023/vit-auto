import { describe, it, expect } from "vitest";
import DossierImport from "../models/DossierImport.js";
import PricingConfig from "../models/PricingConfig.js";
import * as d from "../controllers/dossierImportController.js";
import * as ie from "../controllers/importExportController.js";
import { tarifsImport, conversionDossier } from "../utils/tarifsImport.js";
import { PACKS, FORMULES_INSPECTION } from "../constants/dossierImport.js";
import { arrondirLocal } from "../utils/montantLocal.js";
import { validerGrillesPays } from "../services/pricingEngine.js";
import { GRILLES_PAYS_DEPART } from "../config/defaultPricingConfig.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 4c-2 (exploitant, 2026-12-04) : packs d'accompagnement et inspections à
// prix FIXE par pays, dans la devise du pays de destination ; les montants
// d'un dossier (devis, assurance, financement) restent dans cette devise.
const appeler = async (fn, opts) => { const { req, res } = mockReqRes(opts); await fn(req, res); return res; };
const corps = (res) => res.json.mock.calls.at(-1)?.[0];

async function dossierVers(client, destCountry, pack = "Silver") {
  const r = await appeler(ie.createRequest, { user: client, body: { firstName: "A", lastName: "B", email: "a@vitauto-fixtures.fr", serviceType: "import", pack, sourceCountry: "AE", destCountry } });
  return DossierImport.findById(corps(r).dossier._id).lean();
}

describe("grille de l'accompagnement import", () => {
  it("Maroc en DH ; Sénégal, Bénin, Togo reprennent la Côte d'Ivoire en FCFA ; jamais de dollars", async () => {
    expect(await tarifsImport("MA")).toMatchObject({ devise: "MAD", packs: { Silver: 3900, Gold: 8900, Platinum: 17900, Executive: null }, inspections: { standard: 900, premium: 2200, expertise: 4900 } });
    for (const p of ["CI", "SN", "BJ", "TG"]) {
      expect(await tarifsImport(p)).toMatchObject({ devise: "XOF", packs: { Silver: 230000, Gold: 530000, Platinum: 1070000 }, inspections: { standard: 55000, premium: 130000, expertise: 290000 } });
    }
  });

  it("une grille saisie par l'admin l'emporte sur les valeurs de départ", async () => {
    await PricingConfig.collection.insertOne({ key: "global", grillesPays: { ...GRILLES_PAYS_DEPART, MA: { ...GRILLES_PAYS_DEPART.MA, importAssist: { ...GRILLES_PAYS_DEPART.MA.importAssist, Silver: 3500 } } } });
    expect((await tarifsImport("MA")).packs.Silver).toBe(3500);
  });

  it("la validation admin des grilles conserve l'accompagnement import", () => {
    const { valeur, erreurs } = validerGrillesPays({ MA: { devise: "MAD", importAssist: { Silver: 3900, standard: 900 } } });
    expect(erreurs).toEqual([]);
    expect(valeur.MA.importAssist).toMatchObject({ Silver: 3900, standard: 900, Gold: null });
  });
});

describe("dossier d'import dans la devise du pays", () => {
  it("demande vers le Maroc : pack Gold à 8 900 DH, devis, assurance et financement en DH", async () => {
    const client = await createUser({ role: "client" });
    const dossier = await dossierVers(client, "MA", "Gold");
    expect(dossier.pack).toMatchObject({ code: "Gold", prix: 8900, devise: "MAD" });
    expect(dossier.devis.devise).toBe("MAD");
    expect(dossier.assurance.devise).toBe("MAD");
    expect(dossier.financement.devise).toBe("MAD");
  });

  it("inspection premium sur un pack Silver : 2 200 DH au devis ; incluse dans Gold", async () => {
    const client = await createUser({ role: "client" });
    const silver = await dossierVers(client, "MA");
    const r = await appeler(d.demanderInspection, { user: client, params: { id: String(silver._id) }, body: { formule: "premium" } });
    expect(corps(r).dossier.devis.lignes.find((l) => l.cle === "inspection").montant).toBe(2200);
    const client2 = await createUser({ role: "client" });
    const gold = await dossierVers(client2, "MA", "Gold");
    await appeler(d.demanderInspection, { user: client2, params: { id: String(gold._id) }, body: { formule: "premium" } });
    expect((await DossierImport.findById(gold._id).lean()).inspection.prix).toBe(0);
  });

  it("ancien dossier encore en USD : l'inspection garde l'ancien prix en dollars, jamais des DH dans un devis en USD", async () => {
    const client = await createUser({ role: "client" });
    const dossier = await dossierVers(client, "MA");
    await DossierImport.updateOne({ _id: dossier._id }, { $set: { "devis.devise": "USD" } });
    const r = await appeler(d.demanderInspection, { user: client, params: { id: String(dossier._id) }, body: { formule: "standard" } });
    expect(corps(r).dossier.devis.lignes.find((l) => l.cle === "inspection").montant).toBe(90);
  });

  it("le référentiel donne les prix du pays demandé, dans sa devise", async () => {
    const client = await createUser({ role: "client" });
    const r = corps(await appeler(d.referentiel, { user: client, query: { pays: "CI" } }));
    expect(r.devise).toBe("XOF");
    expect(r.packs.Silver).toEqual({ prix: 230000, devise: "XOF" });
    expect(r.formulesInspection.expertise).toMatchObject({ prix: 290000, devise: "XOF" });
  });
});

describe("migration des dossiers en USD", () => {
  const tarifs = { devise: "MAD", packs: { Silver: 3900, Gold: 8900, Platinum: 17900, Executive: null }, inspections: { standard: 900, premium: 2200, expertise: 4900 } };
  const opts = { arrondir: arrondirLocal, PACKS, FORMULES_INSPECTION };

  it("pack à régler à l'ancien prix → grille ; inspection catalogue → grille ; assurance convertie ; devis recalculé", () => {
    const set = conversionDossier({
      pack: { code: "Silver", prix: 390, devise: "USD", statut: "a_regler" },
      inspection: { formule: "premium", prix: 220 },
      assurance: { devise: "USD", prime: 150.5, valeurAssuree: 20000 },
      financement: { devise: "USD", montantDemande: 10000 },
      budget: { montant: 25000, devise: "USD" },
      devis: { devise: "USD", lignes: [{ libelle: "Inspection premium", montant: 220, cle: "inspection" }, { libelle: "Assurance", montant: 150.5, cle: "assurance" }, { libelle: "Fret", montant: 1000, cle: null }], total: 1370.5 },
    }, tarifs, 10.15, opts);
    expect(set).toMatchObject({
      "pack.prix": 3900, "pack.devise": "MAD", "inspection.prix": 2200, "devis.devise": "MAD",
      "assurance.prime": 1528, "assurance.valeurAssuree": 203000, "assurance.devise": "MAD",
      "financement.montantDemande": 101500, "budget.montant": 253750,
    });
    expect(set["devis.lignes"].map((l) => l.montant)).toEqual([2200, 1528, 10150]);
    expect(set["devis.total"]).toBe(13878);
  });

  it("pack déjà déclaré ou réglé : laissé dans sa devise (rattaché à un règlement)", () => {
    const set = conversionDossier({ pack: { code: "Gold", prix: 890, devise: "USD", statut: "regle" }, devis: { devise: "USD", lignes: [] } }, tarifs, 10.15, opts);
    expect(set["pack.prix"]).toBeUndefined();
    expect(set["devis.devise"]).toBe("MAD");
  });

  it("dossier déjà dans la devise du pays : rien à faire", () => {
    expect(conversionDossier({ devis: { devise: "MAD" } }, tarifs, 10.15, opts)).toBeNull();
  });
});
