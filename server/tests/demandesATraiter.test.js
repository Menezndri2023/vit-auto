import { describe, it, expect, vi } from "vitest";

// Lot D2/D4 (22/12/2026) : « À traiter » réunit toutes les demandes qui
// attendent la réponse du partenaire ; refus import-export notifié au client
// par les trois canaux.
const { getMesDemandesATraiter } = await import("../controllers/usersController.js");
const { cancelTransaction } = await import("../controllers/ieTransactionController.js");
const { createBooking } = await import("../controllers/bookingController.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: SalesLead } = await import("../models/SalesLead.js");
const { default: Notification } = await import("../models/Notification.js");
const { default: IETransaction } = await import("../models/IETransaction.js");
const queue = await import("../queue/index.js");
const { createUser, createVehicleDoc, createListing, createIETransaction } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");
const { DELAI_REPONSE_MS } = await import("../utils/partnerResponseReminders.js");

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

async function reservation(owner, { approuvee = true } = {}) {
  const client = await createUser({ role: "client", emailVerified: true });
  const vehicle = await createVehicleDoc({ owner: owner._id, pricePerDay: 900, title: "Dacia Duster" });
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
  const notifie = new Date(Date.now() - 30 * 60000);
  await Booking.findByIdAndUpdate(res.body.booking._id, { $set: {
    "adminValidation.status": approuvee ? "approved" : "pending", partnerNotifiedAt: approuvee ? notifie : null,
  } });
  return { id: String(res.body.booking._id), notifie };
}

const lister = async (user) => {
  const { req, res } = mockReqRes({ user });
  await getMesDemandesATraiter(req, res);
  expect(res.statusCode).toBe(200);
  return res.body.demandes;
};

describe("« À traiter » — demandes en attente de réponse", () => {
  it("réunit réservation, essai et import-export du partenaire, la plus pressée d'abord", async () => {
    const p = await createUser({ role: "partenaire" });
    const { id, notifie } = await reservation(p);
    await reservation(p, { approuvee: false }); // pas encore transmise : invisible
    const v = await createVehicleDoc({ owner: p._id, priceForSale: 15000 });
    await SalesLead.create({ vehicle: v._id, partner: p._id, status: "SENT_TO_PARTNER", reference: `VA-ESS-${Date.now()}`,
      client: { firstName: "Awa", lastName: "Diallo", phone: "+221771234567", email: "awa@vitauto-fixtures.fr" }, listingSnapshot: { title: "Kia Sportage" } });
    const listing = await createListing({ partner: p._id, title: "Hilux 2022" });
    await createIETransaction({ listing: listing._id, partner: p._id, status: "reserved" });
    await createIETransaction({ listing: listing._id, partner: p._id, status: "confirmed" }); // déjà traitée

    const d = await lister(p);
    expect(d.map((x) => x.type)).toEqual(["reservation", "essai", "import_export"]);
    const r = d[0];
    expect(r.id).toBe(id);
    expect(r).toMatchObject({ libelle: "Location", titre: "Dacia Duster", client: "Salma B.", accepter: "direct", refuser: "motif" });
    expect(new Date(r.expireLe).getTime()).toBe(notifie.getTime() + DELAI_REPONSE_MS);
    expect(r.detail).toMatch(/2027-09-01/);
    expect(d[1]).toMatchObject({ titre: "Kia Sportage", client: "Awa D.", accepter: "ouvrir", lien: "/vendor/dashboard?tab=opportunites" });
    expect(d[2]).toMatchObject({ titre: "Hilux 2022", accepter: "direct", refuser: "motif" });
    // Jamais de coordonnées du client dans cette liste.
    expect(JSON.stringify(d)).not.toMatch(/@|\+221/);
  });

  it("n'affiche rien des autres partenaires ; un client reçoit une liste vide", async () => {
    const p = await createUser({ role: "partenaire" });
    const autre = await createUser({ role: "partenaire" });
    await reservation(autre);
    expect(await lister(p)).toEqual([]);
    expect(await lister(await createUser({ role: "client" }))).toEqual([]);
  });
});

describe("Import-export — refus du fournisseur (D4)", () => {
  it("le client est prévenu dans l'application, par e-mail garanti et sur WhatsApp", async () => {
    const espion = vi.spyOn(queue, "enqueue");
    const p = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client", phone: "+212611223344", notif_emailReminders: false });
    const listing = await createListing({ partner: p._id });
    const tx = await createIETransaction({ listing: listing._id, partner: p._id, client: client._id, status: "reserved" });

    const { req, res } = mockReqRes({ user: p, params: { id: String(tx._id) }, body: { reason: "Véhicule plus disponible" } });
    await cancelTransaction(req, res);
    expect(res.statusCode).toBe(200);
    expect((await IETransaction.findById(tx._id).lean()).status).toBe("cancelled");

    const n = await Notification.findOne({ user: client._id, titre: "Réservation refusée par le fournisseur" }).lean();
    expect(n.type).toBe("ie_reservation"); // type transaction : e-mail même rappels coupés
    expect(n.message).toMatch(/Motif : Véhicule plus disponible/);
    const wa = espion.mock.calls.find(([, nom]) => nom === "ie_reservation_refusee_wa");
    expect(wa?.[2]).toMatchObject({ to: "+212611223344", template: "suivi_demande_client" });
    expect(wa[2].components[1].parameters[0].text).toBe(`import-export/transaction/${tx._id}`);
    espion.mockRestore();
  });

  it("annulation par le client : le fournisseur est prévenu comme avant", async () => {
    const p = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client" });
    const tx = await createIETransaction({ partner: p._id, client: client._id, status: "reserved" });
    const { req, res } = mockReqRes({ user: client, params: { id: String(tx._id) }, body: { reason: "Changement de projet" } });
    await cancelTransaction(req, res);
    expect(res.statusCode).toBe(200);
    expect(await Notification.exists({ user: p._id, titre: "Transaction annulée" })).toBeTruthy();
  });
});
