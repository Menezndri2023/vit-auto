import { describe, it, expect, beforeEach, vi } from "vitest";

// WhatsApp : on observe l'appel au modèle approuvé, rien ne part.
const wa = vi.fn(async () => {});
vi.mock("../queue/index.js", async (orig) => {
  const o = await orig();
  return { ...o, dispatch: { ...o.dispatch, nouvelleDemandePartenaire: (...a) => wa(...a) } };
});

const { validateTransaction } = await import("../controllers/bookingController.js");
const { ouvrir, message } = await import("../controllers/litigeController.js");
const { relancerLitigesEchus } = await import("../services/litigeRelances.js");
const { reprendreLitigesExistants, DELAI_REPONSE_LITIGE_H } = await import("../services/litigeService.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: Litige } = await import("../models/Litige.js");
const { default: Notification, TYPES_TRANSACTION } = await import("../models/Notification.js");
const { createUser, createVehicleDoc, createIETransaction } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

// ═══════════════════════════════════════════════════════════════════════════
// LITIGES : DÉLAI DE RÉPONSE ET RELANCE (exploitant, 2026-12-13)
// ═══════════════════════════════════════════════════════════════════════════
// Réservations et logistique : 72 h pour répondre. Échéance passée sans
// réponse de la partie mise en cause : UNE relance (application, e-mail,
// WhatsApp) + alerte admin. Aucune décision automatique.

const appel = async (fn, { user, body = {}, params = {} }) => {
  const m = mockReqRes({ user, body, params });
  m.res.setHeader = () => {};
  await fn(m.req, m.res);
  return m.res;
};
const H = 3600 * 1000;
const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };

async function contestation() {
  const client = await createUser({ role: "client" });
  const partner = await createUser({ role: "partenaire", phone: "+212600000001" });
  const vehicle = await createVehicleDoc({ owner: partner._id });
  const booking = await Booking.create({
    type: "location", status: "waiting_client_validation", client: client._id, clientInfo,
    adminValidation: { status: "approved" }, vehicle: vehicle._id,
    location: { startDate: new Date("2027-03-01"), endDate: new Date("2027-03-03"), days: 2 },
    montantBase: 20000, montantTotal: 20000, commissionRate: 0.1, commissionAmount: 2000, partnerPayout: 18000,
  });
  const r = await appel(validateTransaction, { user: client, params: { id: String(booking._id) }, body: { action: "dispute", disputeReason: "Rayure profonde sur la portière à la prise en main." } });
  expect(r.statusCode).toBe(200);
  const litige = await Litige.findOne({ "transaction.type": "reservation", "transaction.id": booking._id });
  return { client, partner, booking, litige };
}

beforeEach(async () => { await Litige.init(); wa.mockClear(); });

describe("Délai de réponse", () => {
  it("une réservation contestée reçoit une échéance de 72 h ; le partenaire est prévenu sur WhatsApp", async () => {
    expect(DELAI_REPONSE_LITIGE_H).toBe(72);
    const avant = Date.now();
    const { partner, litige } = await contestation();
    const ecart = litige.echeanceReponse.getTime() - avant;
    expect(ecart).toBeGreaterThanOrEqual(72 * H - 1000);
    expect(ecart).toBeLessThanOrEqual(72 * H + 60 * 1000);
    expect(wa).toHaveBeenCalledTimes(1);
    expect(String(wa.mock.calls[0][0])).toBe(String(partner._id));
    expect(wa.mock.calls[0][1].detail).toMatch(/72 h/);
    const n = await Notification.findOne({ user: partner._id, titre: /contestée/i }).lean();
    expect(n.message).toMatch(/72 h/);
  });

  it("les réclamations reprises de l'historique n'ont pas d'échéance (pas de relance rétroactive)", async () => {
    const client = await createUser({ role: "client" });
    const partner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: partner._id });
    const b = await Booking.create({
      type: "location", status: "disputed", client: client._id, clientInfo, adminValidation: { status: "approved" }, vehicle: vehicle._id,
      location: { startDate: new Date("2026-03-01"), endDate: new Date("2026-03-03"), days: 2 },
      montantBase: 100, montantTotal: 100, commissionRate: 0.1, commissionAmount: 10, partnerPayout: 90,
      clientValidation: { disputedAt: new Date("2026-10-01"), disputeReason: "Ancienne contestation" },
    });
    await reprendreLitigesExistants();
    const l = await Litige.findOne({ "transaction.id": b._id }).lean();
    expect(l.echeanceReponse).toBeNull();
    expect(wa).not.toHaveBeenCalled();
  });

  it("Import/Export sans conditions acceptées : pas d'échéance imposée ; WhatsApp au vendeur à l'ouverture", async () => {
    const client = await createUser({ role: "client" });
    const partner = await createUser({ role: "partenaire", phone: "+212600000002" });
    const tx = await createIETransaction({ client: client._id, partner: partner._id, status: "preparing" });
    const r = await appel(ouvrir, { user: client, params: { id: String(tx._id) }, body: { motif: "non_conforme", description: "Couleur différente de l'annonce." } });
    expect(r.statusCode).toBe(201);
    expect(r.body.litige.echeanceReponse).toBeNull();
    expect(wa).toHaveBeenCalledTimes(1);
    expect(String(wa.mock.calls[0][0])).toBe(String(partner._id));
  });

  it("les notifications de réclamation partent par e-mail même si les rappels sont coupés", () => {
    expect(TYPES_TRANSACTION.has("ie_dispute")).toBe(true);
  });
});

describe("Relance à l'échéance", () => {
  it("avant l'échéance : rien", async () => {
    await contestation();
    wa.mockClear();
    expect((await relancerLitigesEchus(new Date(Date.now() + 71 * H))).relances).toBe(0);
    expect(wa).not.toHaveBeenCalled();
  });

  it("échéance passée sans réponse : UNE relance (app + WhatsApp) + alerte admin, état et réservation inchangés", async () => {
    const { partner, booking, litige } = await contestation();
    const admin = await createUser({ role: "admin" });
    wa.mockClear();
    const statutAvant = (await Booking.findById(booking._id)).status;
    const plusTard = new Date(Date.now() + 73 * H);

    expect((await relancerLitigesEchus(plusTard)).relances).toBe(1);
    const l = await Litige.findById(litige._id).lean();
    expect(l.relanceEnvoyeeLe).toEqual(plusTard);
    expect(l.etat).toBe("opened");
    expect(l.issue?.decision ?? null).toBeNull();
    expect(l.actions.some((a) => a.quoi === "relance")).toBe(true);
    expect((await Booking.findById(booking._id)).status).toBe(statutAvant);

    const rappel = await Notification.findOne({ user: partner._id, type: "ie_dispute", titre: /réponse est attendue/i }).lean();
    expect(rappel.message).toContain(litige.reference);
    expect(wa).toHaveBeenCalledTimes(1);
    expect(wa.mock.calls[0][1].detail).toMatch(/délai de réponse dépassé/i);
    const alerte = await Notification.findOne({ user: admin._id, type: "ie_dispute", titre: /sans réponse/i }).lean();
    expect(alerte.message).toContain(litige.reference);

    // Jamais deux relances.
    expect((await relancerLitigesEchus(new Date(Date.now() + 200 * H))).relances).toBe(0);
    expect(wa).toHaveBeenCalledTimes(1);
  });

  it("le partenaire a répondu dans le délai : aucune relance", async () => {
    const { partner, litige } = await contestation();
    expect((await appel(message, { user: partner, params: { litigeId: String(litige._id) }, body: { texte: "La rayure était signalée sur l'état des lieux." } })).statusCode).toBe(200);
    wa.mockClear();
    expect((await relancerLitigesEchus(new Date(Date.now() + 73 * H))).relances).toBe(0);
    expect(wa).not.toHaveBeenCalled();
    expect((await Litige.findById(litige._id)).relanceEnvoyeeLe).toBeNull();
  });

  it("l'équipe a pris le dossier (en examen) : aucune relance", async () => {
    const { litige } = await contestation();
    await Litige.updateOne({ _id: litige._id }, { $set: { etat: "under_review" } });
    expect((await relancerLitigesEchus(new Date(Date.now() + 73 * H))).relances).toBe(0);
  });
});
