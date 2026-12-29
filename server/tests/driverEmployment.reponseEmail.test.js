import { describe, it, expect, vi } from "vitest";

// Réponse à une proposition d'embauche (2026-12-29, accord de l'exploitant) :
// le client est prévenu dans l'application ET par e-mail, même s'il a coupé
// « Rappels par e-mail » — la réponse est une transaction (TYPES_TRANSACTION),
// comme une réservation. On mocke le transport bas niveau (sendEmail) pour
// que la vraie chaîne notification → filet e-mail → modèle s'exécute.
const sendEmailMock = vi.fn().mockResolvedValue({ messageId: "test", provider: "console" });
vi.mock("../services/communication/channels/EmailChannel.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, sendEmail: (...args) => sendEmailMock(...args) };
});

const { createEmploymentRequest, respondToEmploymentRequest } = await import("../controllers/driverEmploymentController.js");
const { default: Notification, TYPES_TRANSACTION } = await import("../models/Notification.js");
const { createUser, createDriverDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

async function attendre(predicat, { timeout = 15000, interval = 20 } = {}) {
  const debut = Date.now();
  while (Date.now() - debut < timeout) {
    if (await predicat()) return;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`condition non remplie après ${timeout} ms`);
}

const proposer = async () => {
  const partner = await createUser({ role: "partenaire" });
  const driver = await createDriverDoc({ owner: partner._id, proposeEmploi: true });
  const employer = await createUser({ role: "client", notif_emailReminders: false });
  const { req, res } = mockReqRes({ user: employer, body: { driverId: driver._id.toString(), contractType: "cdd", startDate: "2027-01-01", endDate: "2027-06-30", proposedSalary: 4000, currency: "MAD" } });
  await createEmploymentRequest(req, res);
  return { partner, employer, request: res.body.request };
};

describe("Proposition d'embauche — réponse notifiée au client par e-mail", () => {
  it("la réponse est un type de transaction", () => {
    expect(TYPES_TRANSACTION.has("employment_response")).toBe(true);
  });

  it.each([["accept", /acceptée/], ["decline", /refusée/]])("%s : notification de transaction et e-mail au client, rappels coupés compris", async (action, titre) => {
    const { partner, employer, request } = await proposer();
    const { req, res } = mockReqRes({ user: partner, params: { id: request._id }, body: { action, reason: "Poste déjà pourvu" } });
    await respondToEmploymentRequest(req, res);
    expect(res.body.request.status).toBe(action === "accept" ? "accepted" : "declined");

    const notifs = await Notification.find({ user: employer._id }).lean();
    expect(notifs).toHaveLength(1);
    expect(notifs[0].type).toBe("employment_response");
    expect(notifs[0].titre).toMatch(titre);

    await attendre(() => sendEmailMock.mock.calls.some(([arg]) => arg?.to === employer.email));
  });
});
