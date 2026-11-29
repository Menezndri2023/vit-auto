import { describe, it, expect } from "vitest";
import { getVehicles, getPublicStats, resetPublicStatsCache } from "../controllers/vehicleController.js";
import { getDrivers } from "../controllers/driverController.js";
import { createBooking } from "../controllers/bookingController.js";
import { semerDemos, nettoyerDemos, marquerCompteRevue, COMPTE_REVUE_APPLE } from "../services/demo/annoncesDemo.js";
import { synchroniserDisponibilites } from "../services/disponibiliteVehicules.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import Booking from "../models/Booking.js";
import CountryConfig from "../models/CountryConfig.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Annonces de démonstration (exploitant, 2026-11-29) et disponibilité tenue
// à jour dans le temps (vérification du même jour).

const pays = async (...codes) => {
  for (const code of codes) {
    await CountryConfig.updateOne({ code }, { $setOnInsert: { code, name: code, defaultCurrency: "USD", active: true } }, { upsert: true });
  }
};
const liste = async (handler, query) => {
  const { req, res } = mockReqRes({ query });
  await handler(req, res);
  return res.body.vehicles || res.body.drivers || res.body;
};

describe("Annonces de démonstration", () => {
  it("une par pays et service sans annonce réelle ; aucune là où une annonce réelle existe ; idempotent", async () => {
    await pays("SN", "MA");
    const partenaire = await createUser({ role: "partenaire" });
    await createVehicleDoc({ owner: partenaire._id, country: "MA", type: "location" });
    const { crees } = await semerDemos();
    expect(crees).toBe(9); // SN : 5 services ; MA : tous sauf la location
    expect(await Vehicle.countDocuments({ country: "MA", type: "location", demo: true })).toBe(0);
    expect(await Driver.countDocuments({ country: "SN", demo: true })).toBe(1);
    expect(await Activity.countDocuments({ country: "SN", demo: true })).toBe(1);
    expect(await SparePart.countDocuments({ country: "SN", demo: true })).toBe(1);
    expect((await semerDemos()).crees).toBe(0);
  });

  it("visibles seulement sans annonce réelle ; jamais comptées ; jamais réservables ; retirées quand une annonce réelle arrive", async () => {
    await pays("SN");
    await semerDemos();
    let annonces = await liste(getVehicles, { country: "SN" });
    expect(annonces.length).toBeGreaterThan(0);
    expect(annonces.every((v) => v.demo)).toBe(true);

    resetPublicStatsCache();
    const { req, res } = mockReqRes({});
    await getPublicStats(req, res);
    expect(res.body.paysCouverts).not.toContain("SN");
    expect(res.body.catalogueVehicles).toBe(0);

    const client = await createUser({ role: "client", emailVerified: true });
    const demo = await Vehicle.findOne({ country: "SN", type: "location", demo: true });
    const r = mockReqRes({ user: client, body: { type: "location", vehicleId: String(demo._id), clientInfo: { firstName: "A", lastName: "B", email: "a@vitauto-fixtures.fr", passportNumber: "P1234567" }, location: { days: 2, startDate: "2027-04-10", endDate: "2027-04-12" } } });
    await createBooking(r.req, r.res);
    expect(r.res.statusCode).toBe(409);
    expect(r.res.body.code).toBe("ANNONCE_DEMONSTRATION");
    expect(await Booking.countDocuments({ vehicle: demo._id })).toBe(0);

    // Une annonce réelle arrive au Sénégal : les démonstrations disparaissent
    // de la recherche à l'instant, puis sont supprimées par le nettoyage.
    const partenaire = await createUser({ role: "partenaire" });
    await createVehicleDoc({ owner: partenaire._id, country: "SN", type: "location" });
    annonces = await liste(getVehicles, { country: "SN" });
    expect(annonces.some((v) => v.demo)).toBe(false);
    expect((await nettoyerDemos()).supprimees).toBeGreaterThan(0);
    expect(await Vehicle.countDocuments({ country: "SN", type: "location", demo: true })).toBe(0);

    // Chauffeurs : toujours aucun réel au Sénégal → la démonstration reste.
    const chauffeurs = await liste(getDrivers, { country: "SN" });
    expect(chauffeurs.length).toBe(1);
    expect(chauffeurs[0].demo).toBe(true);
  });

  it("les annonces du compte de vérification Apple sont marquées démonstration", async () => {
    const revue = await createUser({ role: "partenaire", _id: COMPTE_REVUE_APPLE });
    await createVehicleDoc({ owner: revue._id, country: "CI" });
    expect(await marquerCompteRevue()).toBe(1);
    expect(await Vehicle.countDocuments({ owner: revue._id, demo: true })).toBe(1);
  });
});

describe("Disponibilité des véhicules dans le temps", () => {
  it("indisponible le jour où la location commence, de nouveau disponible après", async () => {
    const owner = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client" });
    const v = await createVehicleDoc({ owner: owner._id, available: true });
    await Booking.create({ type: "location", vehicle: v._id, client: client._id, status: "confirmed", clientInfo: { firstName: "A", lastName: "B", email: "a@vitauto-fixtures.fr", passportNumber: "P1234567" },
      location: { startDate: new Date("2027-05-10T10:00:00Z"), endDate: new Date("2027-05-12T10:00:00Z"), days: 2 } });

    await synchroniserDisponibilites(new Date("2027-05-01T12:00:00Z"));
    expect((await Vehicle.findById(v._id).lean()).available).toBe(true);
    await synchroniserDisponibilites(new Date("2027-05-11T12:00:00Z"));
    expect((await Vehicle.findById(v._id).lean()).available).toBe(false);
    await synchroniserDisponibilites(new Date("2027-05-20T12:00:00Z"));
    expect((await Vehicle.findById(v._id).lean()).available).toBe(true);

    // Une pause manuelle n'est jamais levée par la synchro.
    await Vehicle.updateOne({ _id: v._id }, { manuallyPaused: true });
    await synchroniserDisponibilites(new Date("2027-05-20T12:00:00Z"));
    expect((await Vehicle.findById(v._id).lean()).available).toBe(false);
  });
});
