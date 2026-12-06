import { describe, it, expect } from "vitest";
import { bulkUpdateVehicles } from "../controllers/vehicleController.js";
import Vehicle from "../models/Vehicle.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// La sélection multiple ne permettait jusqu'ici QUE la suppression
// (bulkDeleteVehicles) — aucun ajustement de prix ni pause de disponibilité
// en masse. Manque réel trouvé en audit.
describe("vehicleController.bulkUpdateVehicles", () => {
  it("refuse sans identifiants", async () => {
    const owner = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user: owner, body: { priceAdjustPercent: 10 } });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("refuse sans action fournie", async () => {
    const owner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: owner._id });
    const { req, res } = mockReqRes({ user: owner, body: { ids: [vehicle._id.toString()] } });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("ajuste le prix de plusieurs véhicules (+10%)", async () => {
    const owner = await createUser({ role: "partenaire" });
    const v1 = await createVehicleDoc({ owner: owner._id, pricePerDay: 10000 });
    const v2 = await createVehicleDoc({ owner: owner._id, pricePerDay: 20000 });

    const { req, res } = mockReqRes({
      user: owner, body: { ids: [v1._id.toString(), v2._id.toString()], priceAdjustPercent: 10 },
    });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.updatedCount).toBe(2);

    expect((await Vehicle.findById(v1._id)).pricePerDay).toBe(11000);
    expect((await Vehicle.findById(v2._id)).pricePerDay).toBe(22000);
  });

  it("ne modifie que les véhicules du partenaire connecté, même si d'autres IDs sont fournis", async () => {
    const owner   = await createUser({ role: "partenaire" });
    const stranger = await createUser({ role: "partenaire" });
    const mine    = await createVehicleDoc({ owner: owner._id, pricePerDay: 10000 });
    const notMine = await createVehicleDoc({ owner: stranger._id, pricePerDay: 10000 });

    const { req, res } = mockReqRes({
      user: owner, body: { ids: [mine._id.toString(), notMine._id.toString()], priceAdjustPercent: 20 },
    });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.updatedCount).toBe(1);
    expect((await Vehicle.findById(notMine._id)).pricePerDay).toBe(10000);
  });

  it("met en pause manuelle plusieurs véhicules (available forcé à false)", async () => {
    const owner = await createUser({ role: "partenaire" });
    const v1 = await createVehicleDoc({ owner: owner._id });
    const v2 = await createVehicleDoc({ owner: owner._id });

    const { req, res } = mockReqRes({
      user: owner, body: { ids: [v1._id.toString(), v2._id.toString()], manuallyPaused: true },
    });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode).toBe(200);

    const saved1 = await Vehicle.findById(v1._id);
    expect(saved1.manuallyPaused).toBe(true);
    expect(saved1.available).toBe(false);
  });

  it("reprend la disponibilité après une pause manuelle", async () => {
    const owner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: owner._id });
    vehicle.manuallyPaused = true;
    vehicle.available = false;
    await vehicle.save();

    const { req, res } = mockReqRes({ user: owner, body: { ids: [vehicle._id.toString()], manuallyPaused: false } });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode).toBe(200);

    const saved = await Vehicle.findById(vehicle._id);
    expect(saved.manuallyPaused).toBe(false);
    expect(saved.available).toBe(true);
  });

  // Conditions de location en lot (audit commercial du 2026-12-06, 1.2).
  it("renseigne la caution, la réservation instantanée et la durée minimale de toute une flotte", async () => {
    const owner = await createUser({ role: "partenaire", country: "MA" });
    const l1 = await createVehicleDoc({ owner: owner._id, type: "location", prixDevise: "MAD", caution: 0, instantBook: false });
    const l2 = await createVehicleDoc({ owner: owner._id, type: "location", prixDevise: "MAD", caution: 0, instantBook: false });
    const enEuros = await createVehicleDoc({ owner: owner._id, type: "location", prixDevise: "EUR", caution: 0 });
    const vente = await createVehicleDoc({ owner: owner._id, type: "vente", prixDevise: "MAD", priceForSale: 90000 });
    const autre = await createVehicleDoc({ owner: (await createUser({ role: "partenaire" }))._id, type: "location", prixDevise: "MAD", caution: 0 });

    const { req, res } = mockReqRes({ user: owner, body: {
      ids: [l1, l2, enEuros, vente, autre].map((v) => String(v._id)),
      caution: 5000, cautionDevise: "mad", instantBook: true, dureeMinLocation: 2,
    } });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    expect(res.body.ignorees).toEqual({ vente: 1, autreDevise: 1 });

    for (const v of [l1, l2]) {
      expect(await Vehicle.findById(v._id).lean()).toMatchObject({ caution: 5000, instantBook: true, dureeMinLocation: 2 });
    }
    // Autre devise : caution inchangée, le reste appliqué.
    expect(await Vehicle.findById(enEuros._id).lean()).toMatchObject({ caution: 0, instantBook: true, dureeMinLocation: 2 });
    // Vente et annonce d'un autre partenaire : intactes.
    expect((await Vehicle.findById(vente._id).lean()).instantBook).not.toBe(true);
    expect((await Vehicle.findById(autre._id).lean()).caution).toBe(0);
  });

  it("refuse une caution sans devise, négative, ou une durée minimale invalide", async () => {
    const owner = await createUser({ role: "partenaire" });
    const v = await createVehicleDoc({ owner: owner._id, type: "location" });
    for (const body of [{ caution: 100 }, { caution: -1, cautionDevise: "MAD" }, { dureeMinLocation: 0 }, { dureeMinLocation: 1.5 }]) {
      const { req, res } = mockReqRes({ user: owner, body: { ids: [String(v._id)], ...body } });
      await bulkUpdateVehicles(req, res);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
    }
  });

  it("accepte une caution très élevée : le montant est la décision du partenaire", async () => {
    const owner = await createUser({ role: "partenaire" });
    const v = await createVehicleDoc({ owner: owner._id, type: "location", prixDevise: "MAD" });
    const { req, res } = mockReqRes({ user: owner, body: { ids: [String(v._id)], caution: 900000, cautionDevise: "MAD" } });
    await bulkUpdateVehicles(req, res);
    expect(res.statusCode).toBe(200);
    expect((await Vehicle.findById(v._id).lean()).caution).toBe(900000);
  });
});
