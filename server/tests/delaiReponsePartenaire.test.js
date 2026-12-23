import { describe, it, expect } from "vitest";
import { checkPartnerResponseTimeouts, DELAI_REPONSE_MS, PREMIER_RAPPEL_MS, DERNIER_RAPPEL_MS } from "../utils/partnerResponseReminders.js";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";

// Délai de réponse du loueur : 2 h, jour et nuit (décision du 2026-12-08).
// Il était de 30 min — une demande reçue à 23 h était annulée à 23 h 30.

const MIN = 60 * 1000;

async function demandeTransmiseIlYA(ms) {
  const partner = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client" });
  const vehicle = await createVehicleDoc({ owner: partner._id });
  return Booking.create({
    type: "location",
    client: client._id,
    clientInfo: { firstName: "Client", lastName: "Test", email: "client@vitauto-fixtures.fr", passportNumber: "P1234567" },
    vehicle: vehicle._id,
    status: "pending",
    adminValidation: { status: "approved" },
    partnerNotifiedAt: new Date(Date.now() - ms),
    montantTotal: 900,
    devise: "MAD",
  });
}

describe("Délai de réponse du loueur", () => {
  it("vaut 2 h, avec rappels à 1 h et 1 h 45", () => {
    expect(DELAI_REPONSE_MS).toBe(120 * MIN);
    expect(PREMIER_RAPPEL_MS).toBe(60 * MIN);
    expect(DERNIER_RAPPEL_MS).toBe(105 * MIN);
  });

  it("n'annule plus une demande au bout de 30 minutes", async () => {
    const b = await demandeTransmiseIlYA(31 * MIN);
    await checkPartnerResponseTimeouts();
    const apres = await Booking.findById(b._id).lean();
    expect(apres.status).toBe("pending");
    expect(apres.reminder15SentAt).toBeFalsy();
  });

  it("relance à 1 h, puis à 1 h 45, sans annuler", async () => {
    const b1 = await demandeTransmiseIlYA(61 * MIN);
    const b2 = await demandeTransmiseIlYA(106 * MIN);
    await checkPartnerResponseTimeouts();
    const r1 = await Booking.findById(b1._id).lean();
    const r2 = await Booking.findById(b2._id).lean();
    expect(r1.status).toBe("pending");
    expect(r1.reminder15SentAt).toBeTruthy();
    expect(r1.reminder25SentAt).toBeFalsy();
    expect(r2.status).toBe("pending");
    expect(r2.reminder25SentAt).toBeTruthy();
  });

  it("annule au-delà de 2 h, motif « 2 heures »", async () => {
    const b = await demandeTransmiseIlYA(121 * MIN);
    const r = await checkPartnerResponseTimeouts();
    expect(r.expired).toBe(1);
    const apres = await Booking.findById(b._id).lean();
    expect(apres.status).toBe("cancelled");
    expect(apres.cancelReasonCode).toBe("partner_no_response");
    expect(apres.cancelReason).toContain("2 heures");
  });

  it("prévient le client avec un lien vers la page de suivi de la réservation", async () => {
    const b = await demandeTransmiseIlYA(121 * MIN);
    await checkPartnerResponseTimeouts();
    const n = await Notification.findOne({ user: b.client, type: "booking_cancelled" }).lean();
    expect(n?.lien).toBe(`/suivi/${b._id}`);
  });
});
