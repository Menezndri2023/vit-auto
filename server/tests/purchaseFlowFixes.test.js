import { describe, it, expect } from "vitest";
import { createBooking, updateBookingStatus, validateTransaction } from "../controllers/bookingController.js";
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };
// Restructuration réservation (2026-09) : un essai exige désormais une pièce
// d'identité + permis (le client conduit seul) — voir booking.create.test.js.
const FAKE_DOC_IMAGE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const bookingDocuments = { identity: { type: "cni", frontImage: FAKE_DOC_IMAGE }, license: { frontImage: FAKE_DOC_IMAGE } };

// 4 bugs réels confirmés par audit du flux essai/achat/leasing :
// 1. véhicule vendu jamais retiré de la disponibilité
// 2. booking leasing/crédit accepté même si le partenaire ne l'a jamais activé
// 3. décision financement (admin) n'empêchait jamais la progression du booking
// 4. essai acceptable sur un véhicule qui n'est pas à vendre
describe("Corrections flux essai/achat (audit)", () => {
  // Booking Engine (2026-09) : createBooking exige désormais un client
  // authentifié et vérifié (Niveau 1) — voir bookingController.createBooking.
  const verifiedClient = () => createUser({ role: "client", emailVerified: true });

  it("refuse un essai sur un véhicule qui n'est pas à vendre (type location)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ type: "location" });
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "essai", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), essai: { preferredDate: new Date(Date.now() + 7 * 86400000).toISOString() } },
    });
    await createBooking(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("refuse une demande de leasing si le véhicule n'a pas activé le leasing", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ type: "vente", leasing: { disponible: false } });
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "leasing", clientInfo, vehicleId: vehicle._id.toString(), leasing: { financingType: "leasing", apportInitial: 5000 } },
    });
    await createBooking(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("refuse une demande de crédit si le véhicule n'a pas activé le crédit", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ type: "vente", credit: { disponible: false } });
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "leasing", clientInfo, vehicleId: vehicle._id.toString(), leasing: { financingType: "credit", apportInitial: 5000 } },
    });
    await createBooking(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("accepte une demande de leasing quand le véhicule l'a activé", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ type: "vente", leasing: { disponible: true, apportInitial: 3000, mensualite: 400, duree: 36, tauxInteret: 8 } });
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "leasing", clientInfo, vehicleId: vehicle._id.toString(), leasing: { financingType: "leasing", apportInitial: 5000 } },
    });
    await createBooking(req, res);
    expect(res.statusCode).not.toBe(400);
  });

  it("leasing : aucun paiement enregistré, même si le client en envoie un (référentiel financier v1.0, Q6)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ type: "vente", leasing: { disponible: true, apportInitial: 3000, mensualite: 400, duree: 36, tauxInteret: 8 } });
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "leasing", clientInfo, vehicleId: vehicle._id.toString(), leasing: { financingType: "leasing", apportInitial: 5000 }, payment: { method: "mtn", mobileNumber: "+2250700000000" } },
    });
    await createBooking(req, res);
    expect(res.statusCode).not.toBe(400);
    const Payment = (await import("../models/Payment.js")).default;
    expect(await Payment.findOne({ booking: res.body.booking._id })).toBeNull();
    expect(res.body.booking.payment).toBeFalsy();
  });

  it("bloque la progression d'un booking leasing tant que le financement n'est pas accepté", async () => {
    const owner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: owner._id, type: "vente", leasing: { disponible: true } });
    const booking = await Booking.create({
      type: "leasing", status: "pending", vehicle: vehicle._id,
      // Gate admin obligatoire (audit 2026-08) : ce test vérifie le blocage
      // par financement non accepté, pas la validation admin — déjà approuvée.
      adminValidation: { status: "approved" },
      clientInfo, leasing: { financingType: "leasing", decision: "en_etude" },
    });

    const { req, res } = mockReqRes({ user: owner, params: { id: booking._id.toString() }, body: { status: "confirmed" } });
    await updateBookingStatus(req, res);
    expect(res.statusCode).toBe(409);
  });

  it("autorise la progression une fois le financement accepté", async () => {
    const owner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: owner._id, type: "vente", leasing: { disponible: true } });
    const booking = await Booking.create({
      type: "leasing", status: "pending", vehicle: vehicle._id,
      adminValidation: { status: "approved" },
      clientInfo, leasing: { financingType: "leasing", decision: "accepte" },
    });

    const { req, res } = mockReqRes({ user: owner, params: { id: booking._id.toString() }, body: { status: "confirmed" } });
    await updateBookingStatus(req, res);
    expect(res.statusCode).not.toBe(409);
  });

  it("retire un véhicule vendu (type vente) de la disponibilité après validation", async () => {
    const client = await createUser();
    const vehicle = await createVehicleDoc({ type: "vente", available: true });
    const booking = await Booking.create({
      type: "essai", status: "waiting_client_validation", client: client._id,
      clientInfo, vehicle: vehicle._id,
    });

    const { req, res } = mockReqRes({ user: client, params: { id: booking._id.toString() }, body: { action: "validate" } });
    await validateTransaction(req, res);
    expect(res.statusCode).toBe(200);

    const saved = await Vehicle.findById(vehicle._id);
    expect(saved.status).toBe("sold");
    expect(saved.available).toBe(false);
  });

  it("ne marque pas comme vendu un véhicule de type location (essai réservé au type vente)", async () => {
    // Ce cas ne peut normalement plus se produire (createBooking bloque
    // désormais l'essai sur un véhicule non "vente"), mais on vérifie que le
    // garde-fou de markVehicleSoldIfApplicable est bien redondant/sûr si un
    // booking existant (créé avant ce correctif) devait quand même être validé.
    const client = await createUser();
    const vehicle = await createVehicleDoc({ type: "location", available: true });
    const booking = await Booking.create({
      type: "essai", status: "waiting_client_validation", client: client._id,
      clientInfo, vehicle: vehicle._id,
    });

    const { req, res } = mockReqRes({ user: client, params: { id: booking._id.toString() }, body: { action: "validate" } });
    await validateTransaction(req, res);
    expect(res.statusCode).toBe(200);

    const saved = await Vehicle.findById(vehicle._id);
    expect(saved.status).not.toBe("sold");
  });
});
