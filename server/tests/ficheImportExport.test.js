import { describe, it, expect, vi } from "vitest";

// Devis figé : l'achat direct exige un barème, sans intérêt pour ces tests.
vi.mock("../services/importCostEngine.js", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    computeImportCostForListing: vi.fn(async () => ({
      available: true, importAllowed: true, incotermRetenu: "FOB",
      breakdown: { vehiclePrice: 25000, inlandTransport: 0, seaFreight: 1500, insurance: 100, portFees: 300, customs: 2000, delivery: 0, commission: 0 },
      borneByBuyer: { inlandTransport: false, seaFreight: true, insurance: true, portFees: true, customs: true, delivery: false },
      totalServices: 3900, grandTotal: 28900, currency: "USD", computedAt: new Date(),
    })),
  };
});

import { createListing as createListingCtrl, updateListing, getListingById } from "../controllers/importExportController.js";
import { createDirectPurchase } from "../controllers/ieTransactionController.js";
import ImportExportListing from "../models/ImportExportListing.js";
import IETransaction from "../models/IETransaction.js";
import Notification from "../models/Notification.js";
import { controlerFicheIE, bonASavoirIE, nettoyerVin, VERSION_FICHE_IE } from "../utils/ficheImportExport.js";
import { createUser, createImporterProfile, createListing } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

const ficheComplete = (over = {}) => ({
  title: "Toyota Land Cruiser 2021", make: "Toyota", model: "Land Cruiser", year: 2021,
  sourceCountry: "Chine", availableIn: ["Côte d'Ivoire"], price: 25000, currency: "USD",
  condition: "occasion", mileage: 42000,
  incoterm: "FOB", portDepart: "Shanghai",
  shippingType: "maritime", estimatedDelay: "30-45 jours",
  exportDocumentsAvailable: ["facture", "certificat d'origine"], vin: "jtmhv05j604123456",
  ficheIE: VERSION_FICHE_IE,
  ...over,
});

async function exportateur() {
  const user = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" } });
  await createImporterProfile(user._id, { status: "verified" });
  return user;
}

describe("Fiche import-export — contrôle pur", () => {
  it("une fiche vide liste les 6 manques (Incoterm, km, délai, transport, documents, VIN)", () => {
    const champs = controlerFicheIE({}).map((e) => e.field);
    expect(champs).toEqual(["incoterm", "mileage", "estimatedDelay", "shippingType", "exportDocumentsAvailable", "vin"]);
  });

  it("le lieu nommé suit l'Incoterm : départ pour FOB, arrivée pour CIF", () => {
    expect(controlerFicheIE(ficheComplete({ portDepart: "" })).map((e) => e.field)).toEqual(["portDepart"]);
    const cif = controlerFicheIE(ficheComplete({ incoterm: "CIF", portDepart: "", portsArrivee: "" }));
    expect(cif.map((e) => e.field)).toEqual(["portsArrivee"]);
    expect(controlerFicheIE(ficheComplete({ incoterm: "CIF", portDepart: "", portsArrivee: "Casablanca, Abidjan" }))).toEqual([]);
  });

  it("kilométrage exigé sauf neuf ; numéro de cadre japonais accepté", () => {
    expect(controlerFicheIE(ficheComplete({ mileage: 0 })).map((e) => e.field)).toEqual(["mileage"]);
    expect(controlerFicheIE(ficheComplete({ mileage: 0, condition: "neuf" }))).toEqual([]);
    expect(controlerFicheIE(ficheComplete({ vin: "ZVW30-1234567" }))).toEqual([]);
    expect(controlerFicheIE(ficheComplete({ vin: "abc" })).map((e) => e.field)).toEqual(["vin"]);
    expect(nettoyerVin(" jtm hv05 ")).toBe("JTMHV05");
  });

  it("une modification partielle se juge sur les valeurs effectives", () => {
    const existant = ficheComplete();
    expect(controlerFicheIE({ price: 26000 }, existant)).toEqual([]);
    expect(controlerFicheIE({ vin: "" }, existant).map((e) => e.field)).toEqual(["vin"]);
  });

  it("bon à savoir : Incoterm avec son lieu, km, livraison, documents, châssis", () => {
    const lignes = bonASavoirIE(ficheComplete({ vin: "JTMHV05J604123456" }));
    expect(lignes[0]).toMatch(/^Prix FOB Shanghai : /);
    expect(lignes.join("\n").replace(/\s/g, " ")).toContain("Kilométrage déclaré : 42 000 km.");
    expect(lignes).toContain("Livraison par transport maritime, délai estimé : 30-45 jours.");
    expect(lignes).toContain("Documents d'export fournis : facture, certificat d'origine.");
    expect(lignes).toContain("Numéro de châssis communiqué : JTMHV05J604123456.");
  });
});

describe("Annonce import-export — publication", () => {
  it("fiche incomplète avec ficheIE: 2 → 400 FICHE_IE_INCOMPLETE, rien en base", async () => {
    const user = await exportateur();
    const { req, res } = mockReqRes({ user, body: ficheComplete({ vin: "", estimatedDelay: "" }) });
    await createListingCtrl(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("FICHE_IE_INCOMPLETE");
    expect(res.body.erreurs.map((e) => e.field)).toEqual(["estimatedDelay", "vin"]);
    expect(await ImportExportListing.countDocuments({ partner: user._id })).toBe(0);
  });

  it("sans drapeau (iOS 1.1, anciens appels) : la fiche n'est pas exigée", async () => {
    const user = await exportateur();
    const ancien = ficheComplete();
    for (const k of ["ficheIE", "vin", "estimatedDelay", "exportDocumentsAvailable"]) delete ancien[k];
    const { req, res } = mockReqRes({ user, body: ancien });
    await createListingCtrl(req, res);
    expect(res.statusCode).toBe(201);
  });

  it("fiche complète → publiée directement (approved), VIN nettoyé", async () => {
    const user = await exportateur();
    const { req, res } = mockReqRes({ user, body: ficheComplete({ estimatedShippingCost: "" }) });
    await createListingCtrl(req, res);
    expect(res.statusCode).toBe(201);
    const saved = await ImportExportListing.findById(res.body.listing._id).lean();
    expect(saved.status).toBe("approved");
    expect(saved.approvedAt).toBeTruthy();
    expect(saved.vin).toBe("JTMHV05J604123456");
    // Fret laissé vide = non renseigné, jamais « 0 » (transport faussement offert).
    expect(saved.estimatedShippingCost).toBeNull();
  });

  it("modification : reste publiée ; une annonce refusée par l'admin repasse en revue", async () => {
    const user = await exportateur();
    const { req, res } = mockReqRes({ user, body: ficheComplete() });
    await createListingCtrl(req, res);
    const id = res.body.listing._id;

    const maj = mockReqRes({ user, params: { id }, body: { price: 26000, ficheIE: 2 } });
    await updateListing(maj.req, maj.res);
    expect(maj.res.statusCode).toBe(200);
    expect((await ImportExportListing.findById(id).lean()).status).toBe("approved");

    const casse = mockReqRes({ user, params: { id }, body: { vin: "", ficheIE: 2 } });
    await updateListing(casse.req, casse.res);
    expect(casse.res.statusCode).toBe(400);
    expect(casse.res.body.code).toBe("FICHE_IE_INCOMPLETE");

    await ImportExportListing.updateOne({ _id: id }, { status: "rejected" });
    const apresRefus = mockReqRes({ user, params: { id }, body: { price: 25500, ficheIE: 2 } });
    await updateListing(apresRefus.req, apresRefus.res);
    expect((await ImportExportListing.findById(id).lean()).status).toBe("pending");
  });

  it("le détail public renvoie bonASavoir et la règle d'annulation", async () => {
    const listing = await createListing(ficheComplete({ vin: "JTMHV05J604123456" }));
    const { req, res } = mockReqRes({ params: { id: listing._id.toString() } });
    await getListingById(req, res);
    expect(res.body.bonASavoir[0]).toMatch(/^Prix FOB Shanghai/);
    expect(res.body.bonASavoirDetail).toHaveLength(res.body.bonASavoir.length);
    expect(res.body.bonASavoirDetail[0]).toEqual({ c: "ie.prixLieu", v: { inc: "FOB", lieu: "Shanghai" } });
    expect(res.body.annulation.code).toBe("commune_import");
  });
});

describe("Achat direct — transmis directement à l'exportateur", () => {
  it("approuvé d'office, chat ouvert, exportateur notifié", async () => {
    const listing = await createListing({ incoterm: "FOB", shippingType: "maritime" });
    const client = await createUser();
    const { req, res } = mockReqRes({ user: client, body: { listingId: listing._id.toString(), destCountry: "Côte d'Ivoire" } });
    await createDirectPurchase(req, res);
    expect(res.statusCode).toBe(201);
    const tx = await IETransaction.findById(res.body.transaction._id).lean();
    expect(tx.adminValidation.status).toBe("approved");
    expect(tx.adminValidation.validatedBy).toBeNull();
    expect(tx.status).toBe("payment_pending");
    expect(tx.chat).toBeTruthy();
    const notifPartenaire = await Notification.findOne({ user: listing.partner, type: "ie_direct_purchase_approved" }).lean();
    expect(notifPartenaire).toBeTruthy();
  });
});
