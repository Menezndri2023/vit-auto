import { describe, it, expect } from "vitest";
import { updateBookingStatus, lireSuiviLivraison, partagerPositionLivraison } from "../controllers/bookingController.js";
import Booking from "../models/Booking.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Suivi de livraison (exploitant, 2026-11-29) : parcours concordant pour le
// client et le partenaire, position du livreur pendant le trajet seulement.

const appeler = async (fn, { user, params = {}, body = {} }) => {
  const { req, res } = mockReqRes({ user, params, body });
  await fn(req, res);
  return res;
};

async function locationLivree() {
  const partenaire = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client" });
  const v = await createVehicleDoc({ owner: partenaire._id });
  const b = await Booking.create({
    type: "location", vehicle: v._id, client: client._id, status: "confirmed",
    adminValidation: { status: "approved" },
    clientInfo: { firstName: "A", lastName: "B", email: "a@vitauto-fixtures.fr", passportNumber: "P1234567" },
    location: { startDate: new Date(Date.now() + 86400000), endDate: new Date(Date.now() + 3 * 86400000), days: 2, pickupMethod: "livraison",
      pickupPosition: { lat: 33.5731, lng: -7.5898, address: "Bd Zerktouni, Casablanca" } },
    delivery: { status: "confirmed" },
  });
  return { partenaire, client, b };
}

describe("Suivi de livraison — location livrée", () => {
  it("« En route » depuis le tableau de bord passe la livraison en route ; position, distance et arrivée estimée pour le client ; effacée à la remise", async () => {
    const { partenaire, client, b } = await locationLivree();
    const id = String(b._id);

    // Avant le départ : aucun partage possible.
    let res = await appeler(partagerPositionLivraison, { user: partenaire, params: { id }, body: { lat: 33.6, lng: -7.6 } });
    expect(res.statusCode).toBe(409);

    res = await appeler(updateBookingStatus, { user: partenaire, params: { id }, body: { status: "in_progress" } });
    expect(res.statusCode ?? 200).toBeLessThan(400);
    expect((await Booking.findById(id).lean()).delivery.status).toBe("on_the_way");

    res = await appeler(partagerPositionLivraison, { user: partenaire, params: { id }, body: { lat: 33.5951, lng: -7.6187, precision: 12 } });
    expect(res.body.ok).toBe(true);
    expect(res.body.distanceKm).toBeGreaterThan(2);
    expect(res.body.etaMinutes).toBeGreaterThan(0);

    // Le client voit les étapes, la position et l'estimation ; un tiers non.
    res = await appeler(lireSuiviLivraison, { user: client, params: { id } });
    expect(res.body.etapes.find((e) => e.courante).cle).toBe("en_route");
    expect(res.body.position).toMatchObject({ lat: 33.5951, lng: -7.6187 });
    expect(res.body.peutPartager).toBe(false);
    const intrus = await createUser({ role: "client" });
    expect((await appeler(lireSuiviLivraison, { user: intrus, params: { id } })).statusCode).toBe(403);
    expect((await appeler(partagerPositionLivraison, { user: client, params: { id }, body: { lat: 1, lng: 1 } })).statusCode).toBe(403);

    // Remise du véhicule : livraison « livrée », position effacée.
    await appeler(updateBookingStatus, { user: partenaire, params: { id }, body: { status: "client_arrived" } });
    const apres = await Booking.findById(id).lean();
    expect(apres.delivery.status).toBe("delivered");
    expect(apres.suiviLivraison?.position?.lat ?? null).toBeNull();
    res = await appeler(lireSuiviLivraison, { user: client, params: { id } });
    expect(res.body.position).toBeNull();
    expect(res.body.etapes.find((e) => e.courante)?.cle).toBe("remise");
  });

  it("une réservation retirée en agence n'a pas de suivi de livraison", async () => {
    const { client, b } = await locationLivree();
    await Booking.updateOne({ _id: b._id }, { "location.pickupMethod": "retrait" });
    expect((await appeler(lireSuiviLivraison, { user: client, params: { id: String(b._id) } })).statusCode).toBe(409);
  });
});
