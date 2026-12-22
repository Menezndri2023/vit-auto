import { describe, it, expect, vi } from "vitest";

// Lot D3 (22/12/2026) : le partenaire accepte ou refuse une réservation depuis
// l'e-mail — lien signé, page de confirmation, usage unique, délai de réponse.
const { createBooking, getReponseEmail, postReponseEmail } = await import("../controllers/bookingController.js");
const { creerJetonReponse, lireJetonReponse, etatReponse } = await import("../services/reponseParEmail.js");
const { genericNotificationTemplate } = await import("../services/communication/templates/email/GenericNotification.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: Notification } = await import("../models/Notification.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

async function reservation() {
  const p = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client", emailVerified: true });
  const vehicle = await createVehicleDoc({ owner: p._id, pricePerDay: 900, title: "Dacia Duster" });
  const { req, res } = mockReqRes({
    user: client,
    body: {
      type: "location", vehicleId: vehicle._id.toString(),
      clientInfo: { firstName: "Salma", lastName: "Bennani", email: "salma@vitauto-fixtures.fr", passportNumber: "P7654321" },
      documents: { identity: { type: "cni", frontImage: IMG }, license: { frontImage: IMG } },
      location: { days: 3, startDate: "2027-09-01", endDate: "2027-09-04", pickupMethod: "retrait" },
    },
  });
  await createBooking(req, res);
  expect(res.statusCode).toBe(201);
  const id = String(res.body.booking._id);
  const b = await Booking.findById(id).lean();
  expect(b.adminValidation.status).toBe("approved"); // transmission directe
  return { p, id };
}

const jetonDe = (id, p, minutes = 60) => creerJetonReponse({ bookingId: id, partnerId: p._id, expireLe: new Date(Date.now() + minutes * 60000) });
async function lire(j) { const { req, res } = mockReqRes({ query: { j } }); await getReponseEmail(req, res); return res; }
async function repondre(body) { const { req, res } = mockReqRes({ body }); await postReponseEmail(req, res); return res; }

describe("Jeton de réponse", () => {
  it("se relit à l'identique et refuse toute retouche", () => {
    const j = creerJetonReponse({ bookingId: "a".repeat(24), partnerId: "b".repeat(24), expireLe: new Date("2027-01-01T10:00:00Z") });
    expect(lireJetonReponse(j)).toEqual({ bookingId: "a".repeat(24), partnerId: "b".repeat(24), expireLe: new Date("2027-01-01T10:00:00Z") });
    const [charge, sig] = j.split(".");
    const autre = Buffer.from(JSON.stringify({ b: "c".repeat(24), u: "b".repeat(24), e: Date.now() + 1e9 })).toString("base64url");
    expect(lireJetonReponse(`${autre}.${sig}`)).toBeNull();
    expect(lireJetonReponse(`${charge}.${sig.slice(0, -2)}xx`)).toBeNull();
    expect(lireJetonReponse("n'importe quoi")).toBeNull();
  });
});

describe("Réponse depuis l'e-mail", () => {
  it("l'e-mail de transmission porte Accepter / Refuser vers la page de confirmation", async () => {
    const { p, id } = await reservation();
    const n = await vi.waitFor(async () => {
      const x = await Notification.findOne({ user: p._id, type: "booking_admin_approved" }).lean();
      expect(x).toBeTruthy();
      return x;
    });
    expect(n.boutonsEmail.map((b) => b.libelle)).toEqual(["Accepter", "Refuser"]);
    const url = new URL(n.boutonsEmail[0].url);
    expect(url.pathname).toBe("/reponse-reservation");
    expect(url.searchParams.get("choix")).toBe("accepter");
    expect(lireJetonReponse(url.searchParams.get("j"))).toMatchObject({ bookingId: id, partnerId: String(p._id) });

    const html = genericNotificationTemplate({ firstName: "Ali", titre: n.titre, message: n.message, lien: n.lien, boutons: n.boutonsEmail });
    expect(html).toContain(n.boutonsEmail[0].url);
    expect(html).toContain(">\n          Refuser");
    // Un lien hors du site n'est jamais rendu.
    const piege = genericNotificationTemplate({ titre: "x", message: "y", boutons: [{ libelle: "Accepter", url: "https://evil.example/x", style: "principal" }] });
    expect(piege).not.toContain("evil.example");
  });

  it("ouvrir le lien n'agit pas ; confirmer accepte, une seule fois", async () => {
    const { p, id } = await reservation();
    const j = jetonDe(id, p);
    const r1 = await lire(j);
    expect(r1.body).toMatchObject({ etat: "a_traiter", titre: "Dacia Duster", client: "Salma B.", detail: "Du 2027-09-01 au 2027-09-04" });
    expect(JSON.stringify(r1.body)).not.toMatch(/salma@|Bennani/);
    expect((await Booking.findById(id).lean()).status).toBe("pending");

    const ok = await repondre({ j, choix: "accepter" });
    expect(ok.statusCode).toBe(200);
    expect((await Booking.findById(id).lean()).status).toBe("confirmed");

    const encore = await repondre({ j, choix: "refuser", motif: "autre" });
    expect(encore.statusCode).toBe(409);
    expect((await Booking.findById(id).lean()).status).toBe("confirmed");
    expect((await lire(j)).body).toMatchObject({ etat: "deja_traitee", statut: "confirmed" });
  });

  it("refuser exige un motif de partenaire valide", async () => {
    const { p, id } = await reservation();
    const j = jetonDe(id, p);
    expect((await repondre({ j, choix: "refuser" })).statusCode).toBe(400);
    expect((await repondre({ j, choix: "refuser", motif: "partner_no_response" })).statusCode).toBe(400);
    const ok = await repondre({ j, choix: "refuser", motif: "vehicule_indisponible" });
    expect(ok.statusCode).toBe(200);
    const b = await Booking.findById(id).lean();
    expect(b.status).toBe("cancelled");
    expect(b.cancelReasonCode).toBe("vehicule_indisponible");
  });

  it("délai dépassé, jeton d'un autre partenaire ou falsifié : aucune action", async () => {
    const { p, id } = await reservation();
    const expire = jetonDe(id, p, -1);
    expect((await etatReponse(expire)).etat).toBe("expire");
    expect((await repondre({ j: expire, choix: "accepter" })).statusCode).toBe(410);

    const intrus = await createUser({ role: "partenaire" });
    expect((await lire(jetonDe(id, intrus))).statusCode).toBe(400);
    expect((await repondre({ j: jetonDe(id, intrus), choix: "accepter" })).statusCode).toBe(400);
    expect((await repondre({ j: "faux.jeton", choix: "accepter" })).statusCode).toBe(400);
    expect((await Booking.findById(id).lean()).status).toBe("pending");
  });
});
