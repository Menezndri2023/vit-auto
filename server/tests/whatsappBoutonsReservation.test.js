import { describe, it, expect, vi, beforeEach } from "vitest";

// Lot D1 (22/12/2026) : les boutons « Accepter / Refuser » du modèle Meta
// new_booking_partner arrivent en `type: "button"` (button.payload) — seule la
// forme `interactive` était lue, le clic du partenaire restait sans effet.
// L'envoi WhatsApp réel est simulé (aucun appel à Meta).
const mockSendViaWhatsApp = vi.fn();
vi.mock("../services/communication/CommunicationService.js", async (orig) => ({
  ...(await orig()),
  sendViaWhatsApp: mockSendViaWhatsApp,
}));

const { receiveWebhook, idBouton, memeNumero } = await import("../controllers/whatsappController.js");
const { createBooking } = await import("../controllers/bookingController.js");
const { default: Booking } = await import("../models/Booking.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

async function reservationEnAttente(telephonePartenaire) {
  const owner = await createUser({ role: "partenaire", phone: telephonePartenaire });
  const client = await createUser({ role: "client", emailVerified: true });
  const vehicle = await createVehicleDoc({ owner: owner._id, pricePerDay: 1000 });
  const { req, res } = mockReqRes({
    user: client,
    body: {
      type: "location", vehicleId: vehicle._id.toString(),
      clientInfo: { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" },
      documents: { identity: { type: "cni", frontImage: IMG }, license: { frontImage: IMG } },
      location: { days: 2, startDate: "2027-08-10", endDate: "2027-08-12", pickupMethod: "retrait" },
    },
  });
  await createBooking(req, res);
  // Transmise au partenaire (validation système), comme en production.
  await Booking.findByIdAndUpdate(res.body.booking._id, { $set: { "adminValidation.status": "approved" } });
  return { owner, booking: await Booking.findById(res.body.booking._id) };
}

// Clic sur un bouton de MODÈLE Meta (forme réelle du webhook).
const clicModele = (from, payload, texte = "Accepter") => Buffer.from(JSON.stringify({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ field: "messages", value: {
    messaging_product: "whatsapp", metadata: { phone_number_id: "principal" },
    messages: [{ from, type: "button", button: { payload, text: texte } }],
  } }] }],
}));

async function recevoir(corps) {
  const { req, res } = mockReqRes({ body: corps });
  await receiveWebhook(req, res);
  expect(res.statusCode).toBe(200);
  // Le traitement continue après la réponse 200 envoyée à Meta.
  await vi.waitFor(() => expect(mockSendViaWhatsApp).toHaveBeenCalled(), { timeout: 5000 });
}

beforeEach(() => {
  mockSendViaWhatsApp.mockReset();
  mockSendViaWhatsApp.mockResolvedValue({ sent: true, provider: "whatsapp_api" });
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_PROSPECTION_PHONE_ID;
});

describe("WhatsApp — briques", () => {
  it("lit l'identifiant du bouton sous ses deux formes", () => {
    expect(idBouton({ type: "button", button: { payload: "ACCEPT_x" } })).toBe("ACCEPT_x");
    expect(idBouton({ type: "interactive", interactive: { button_reply: { id: "REJECT_y" } } })).toBe("REJECT_y");
    expect(idBouton({ type: "text" })).toBeNull();
  });

  it("reconnaît un même numéro écrit avec ou sans indicatif", () => {
    expect(memeNumero("0612345678", "212612345678")).toBe(true);
    expect(memeNumero("+212 6 12-34-56-78", "212612345678")).toBe(true);
    expect(memeNumero("+212612345679", "212612345678")).toBe(false);
    expect(memeNumero("", "212612345678")).toBe(false);
  });
});

describe("WhatsApp — Accepter / Refuser depuis le message de nouvelle réservation", () => {
  it("« Accepter » (bouton de modèle) confirme la réservation et répond au partenaire", async () => {
    const { booking } = await reservationEnAttente("+212612000001");
    await recevoir(clicModele("212612000001", `ACCEPT_${booking._id}`));
    const maj = await Booking.findById(booking._id).lean();
    expect(maj.status).toBe("confirmed");
    expect(mockSendViaWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ to: "212612000001", text: expect.stringMatching(/confirmée/) }));
  });

  it("partenaire enregistré sans indicatif (numéro local) : reconnu", async () => {
    const { booking } = await reservationEnAttente("0612000002");
    await recevoir(clicModele("212612000002", `ACCEPT_${booking._id}`));
    expect((await Booking.findById(booking._id).lean()).status).toBe("confirmed");
  });

  it("« Refuser » annule la réservation avec le motif « véhicule indisponible »", async () => {
    const { booking } = await reservationEnAttente("+212612000003");
    await recevoir(clicModele("212612000003", `REJECT_${booking._id}`, "Refuser"));
    const maj = await Booking.findById(booking._id).lean();
    expect(maj.status).toBe("cancelled");
    expect(maj.cancelReasonCode || maj.cancellation?.reasonCode).toBe("vehicule_indisponible");
    expect(mockSendViaWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringMatching(/refusée/) }));
  });

  it("numéro qui n'est pas celui du propriétaire : rien ne change, message d'aide", async () => {
    const { booking } = await reservationEnAttente("+212612000004");
    await recevoir(clicModele("212699999999", `ACCEPT_${booking._id}`));
    expect((await Booking.findById(booking._id).lean()).status).toBe(booking.status);
    expect(mockSendViaWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringMatching(/espace partenaire/) }));
  });
});
