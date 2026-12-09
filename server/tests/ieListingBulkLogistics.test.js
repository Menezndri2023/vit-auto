import { describe, it, expect } from "vitest";
import { updateListingsLogisticsBulk } from "../controllers/importExportController.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { createUser, createListing, createImporterProfile } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Saisie groupée de l'Incoterm (2026-12-09) : un exportateur de plusieurs
// centaines d'annonces ne pouvait le renseigner qu'annonce par annonce, et
// aucune ne l'avait. Les conditions logistiques sont appliquées en une fois,
// SANS repasser les annonces en modération (sinon tout son catalogue
// disparaîtrait d'un coup), et uniquement sur SES annonces.

// Un seul profil exportateur par partenaire (index unique userId).
async function exportateur() {
  const user = await createUser({ role: "partenaire", isFounder: true });
  const profil = await createImporterProfile(user._id, { status: "verified" });
  const annonce = (over = {}) => createListing({ partner: user._id, importerProfile: profil._id, ...over });
  return { user, annonce };
}

async function appliquer(user, body) {
  const { req, res } = mockReqRes({ user, body });
  await updateListingsLogisticsBulk(req, res);
  return res;
}

describe("Saisie groupée de l'Incoterm des annonces export", () => {
  it("applique l'Incoterm et le fret à ses annonces sans les retirer du catalogue", async () => {
    const { user: ex, annonce } = await exportateur();
    const a = await annonce();
    const b = await annonce({ status: "pending" });
    const vendue = await annonce({ status: "sold" });
    const autre = await createListing();

    const res = await appliquer(ex, { incoterm: "fob", shippingType: "maritime", estimatedShippingCost: 1500, shippingCostCurrency: "USD", estimatedDelay: "30-45 jours" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ modifiees: 2, ignorees: 0, incoterm: "FOB" });

    const apresA = await ImportExportListing.findById(a._id).lean();
    expect(apresA).toMatchObject({ incoterm: "FOB", shippingType: "maritime", estimatedShippingCost: 1500, shippingCostCurrency: "USD", estimatedDelay: "30-45 jours", status: "approved" });
    expect((await ImportExportListing.findById(b._id).lean()).status).toBe("pending");
    expect((await ImportExportListing.findById(vendue._id).lean()).incoterm).toBeFalsy();
    expect((await ImportExportListing.findById(autre._id).lean()).incoterm).toBeFalsy();
  });

  it("par défaut, ne touche pas une annonce qui a déjà son Incoterm", async () => {
    const { user: ex, annonce } = await exportateur();
    const deja = await annonce({ incoterm: "EXW" });
    const sans = await annonce();
    const res = await appliquer(ex, { incoterm: "CIF" });
    expect(res.body).toMatchObject({ modifiees: 1 });
    expect((await ImportExportListing.findById(deja._id).lean()).incoterm).toBe("EXW");
    expect((await ImportExportListing.findById(sans._id).lean()).incoterm).toBe("CIF");

    const tout = await appliquer(ex, { incoterm: "CIF", seulementSansIncoterm: false });
    expect(tout.body).toMatchObject({ modifiees: 2 });
    expect((await ImportExportListing.findById(deja._id).lean()).incoterm).toBe("CIF");
  });

  it("une règle maritime n'est jamais posée sur une annonce en transport aérien", async () => {
    const { user: ex, annonce } = await exportateur();
    const air = await annonce({ shippingType: "aerien" });
    const mer = await annonce();
    const res = await appliquer(ex, { incoterm: "FOB" });
    expect(res.body).toMatchObject({ modifiees: 1, ignorees: 1 });
    expect((await ImportExportListing.findById(air._id).lean()).incoterm).toBeFalsy();
    expect((await ImportExportListing.findById(mer._id).lean()).incoterm).toBe("FOB");

    expect((await appliquer(ex, { incoterm: "FOB", shippingType: "aerien" })).statusCode).toBe(400);
  });

  it("refuse un Incoterm inconnu et un fret sans devise", async () => {
    const { user: ex, annonce } = await exportateur();
    await annonce();
    expect((await appliquer(ex, { incoterm: "XYZ" })).statusCode).toBe(400);
    expect((await appliquer(ex, { incoterm: "FOB", estimatedShippingCost: 900 })).statusCode).toBe(400);
    expect((await appliquer(ex, { incoterm: "FOB", estimatedShippingCost: -5, shippingCostCurrency: "USD" })).statusCode).toBe(400);
  });

  it("retire la règle choisie des variantes de prix, où elle ferait doublon", async () => {
    const { user: ex, annonce } = await exportateur();
    const l = await annonce({ incotermPricing: [{ incoterm: "FOB", price: 20000 }, { incoterm: "CIF", price: 23000 }] });
    await appliquer(ex, { incoterm: "FOB" });
    const apres = await ImportExportListing.findById(l._id).lean();
    expect(apres.incoterm).toBe("FOB");
    expect(apres.incotermPricing).toEqual([{ incoterm: "CIF", price: 23000 }]);
  });
});

// Ports nommés par l'Incoterm (2026-12-09) : « FOB Shanghai », « CIF Casablanca ».
describe("Ports de départ et d'arrivée des annonces export", () => {
  it("la saisie groupée enregistre les ports, sans effacer un port déjà saisi quand le champ est vide", async () => {
    const { user: ex, annonce } = await exportateur();
    const a = await annonce();
    const b = await annonce({ portDepart: "Tianjin" });
    await appliquer(ex, { incoterm: "CIF", portsArrivee: "Casablanca, Abidjan , casablanca,  Dakar" });
    const apresA = await ImportExportListing.findById(a._id).lean();
    expect(apresA.portsArrivee).toEqual(["Casablanca", "Abidjan", "Dakar"]);
    expect(apresA.portDepart).toBeFalsy();
    expect((await ImportExportListing.findById(b._id).lean()).portDepart).toBe("Tianjin");

    await appliquer(ex, { incoterm: "FOB", portDepart: "  Shanghai ", seulementSansIncoterm: false });
    expect((await ImportExportListing.findById(b._id).lean())).toMatchObject({ incoterm: "FOB", portDepart: "Shanghai" });
  });

  it("l'édition d'une annonce enregistre les ports, et un champ absent garde l'existant", async () => {
    const { updateListing } = await import("../controllers/importExportController.js");
    const { user: ex, annonce } = await exportateur();
    const l = await annonce({ portDepart: "Ningbo", portsArrivee: ["Casablanca"] });
    const maj = async (body) => {
      const { req, res } = mockReqRes({ user: ex, params: { id: String(l._id) }, body });
      await updateListing(req, res);
      expect(res.statusCode).toBe(200);
      return ImportExportListing.findById(l._id).lean();
    };
    expect(await maj({ description: "Très bon état, carnet complet." })).toMatchObject({ portDepart: "Ningbo", portsArrivee: ["Casablanca"] });
    expect(await maj({ portDepart: "Shanghai", portsArrivee: ["Casablanca", "Tanger Med"] })).toMatchObject({ portDepart: "Shanghai", portsArrivee: ["Casablanca", "Tanger Med"] });
  });
});
