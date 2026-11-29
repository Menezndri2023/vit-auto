import { describe, it, expect } from "vitest";
import { traiterClotures, repondreClient, codeRemisePourClient, confirmerRemise, suspendre, sante } from "../services/controle/controleCommercial.js";
import { createBooking, recordTransaction, getPartnerBookings, getBookingDetail } from "../controllers/bookingController.js";
import { sendMessage } from "../controllers/chatController.js";
import Booking from "../models/Booking.js";
import Chat from "../models/Chat.js";
import CommissionLedger from "../models/CommissionLedger.js";
import AttributionClient from "../models/AttributionClient.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Contrôle VIT AUTO (exploitant, 2026-11-29) : la commission naît d'une trace
// même quand le partenaire ne clôture pas ; contournements tracés.

const J = 86400000;
const clientInfo = { firstName: "A", lastName: "B", email: "a@vitauto-fixtures.fr", passportNumber: "P1234567" };

async function locationConfirmee({ finDans = -2 * J } = {}) {
  const partenaire = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client", emailVerified: true });
  const v = await createVehicleDoc({ owner: partenaire._id, pricePerDay: 50 });
  const fin = new Date(Date.now() + finDans);
  const b = await Booking.create({
    type: "location", vehicle: v._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" },
    clientInfo, montantTotal: 150, devise: "USD", reference: `R-${Math.random().toString(36).slice(2, 8)}`,
    location: { startDate: new Date(fin.getTime() - 3 * J), endDate: fin, days: 3 },
  });
  return { partenaire, client, v, b };
}

describe("Clôture forcée et validation automatique", () => {
  it("fin dépassée : demande de clôture ; client « oui » + partenaire muet 72 h → clôture sur le montant réservé, commission enregistrée", async () => {
    const { client, b } = await locationConfirmee();
    let bilan = await traiterClotures(new Date());
    expect(bilan.demandes).toBe(1);
    expect((await Booking.findById(b._id).lean()).controle.clotureDemandeeLe).toBeTruthy();
    expect((await traiterClotures(new Date())).demandes).toBe(0); // une seule fois

    const r = await repondreClient({ bookingId: b._id, user: client, aEuLieu: true });
    expect(r.statut).toBe(200);
    // 72 h plus tard, toujours rien du partenaire.
    bilan = await traiterClotures(new Date(Date.now() + 73 * 3600 * 1000));
    expect(bilan.cloturesDefaut).toBe(1);
    const apres = await Booking.findById(b._id).lean();
    expect(apres.status).toBe("completed");
    expect(apres.controle.clotureParDefautLe).toBeTruthy();
    expect(apres.commissionAmount).toBeGreaterThan(0);
    await new Promise((x) => setTimeout(x, 50));
    expect(await CommissionLedger.countDocuments({ transactionId: String(b._id) })).toBeGreaterThan(0);
  });

  it("client « non » : jamais de clôture par défaut", async () => {
    const { client, b } = await locationConfirmee();
    await traiterClotures(new Date());
    await repondreClient({ bookingId: b._id, user: client, aEuLieu: false });
    const bilan = await traiterClotures(new Date(Date.now() + 80 * 3600 * 1000));
    expect(bilan.cloturesDefaut).toBe(0);
    expect((await Booking.findById(b._id).lean()).status).toBe("confirmed");
  });

  it("montant déclaré, client muet 72 h → validé automatiquement", async () => {
    const { partenaire, b } = await locationConfirmee();
    await Booking.updateOne({ _id: b._id }, { status: "client_arrived" });
    const { req, res } = mockReqRes({ user: partenaire, params: { id: String(b._id) }, body: { finalAmount: 140, paymentMethod: "cash" } });
    await recordTransaction(req, res);
    expect((await Booking.findById(b._id).lean()).status).toBe("waiting_client_validation");
    expect((await traiterClotures(new Date(Date.now() + 10 * 3600 * 1000))).validationsAuto).toBe(0);
    const bilan = await traiterClotures(new Date(Date.now() + 73 * 3600 * 1000));
    expect(bilan.validationsAuto).toBe(1);
    const apres = await Booking.findById(b._id).lean();
    expect(apres.status).toBe("completed");
    expect(apres.controle.validationAutoLe).toBeTruthy();
  });
});

describe("Anti-contournement", () => {
  it("partenaire suspendu : nouvelle réservation refusée ; client rattaché au partenaire à chaque demande", async () => {
    const admin = await createUser({ role: "admin" });
    const partenaire = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client", emailVerified: true });
    const v = await createVehicleDoc({ owner: partenaire._id });
    const corps = { type: "location", vehicleId: String(v._id), clientInfo, documents: { identity: { type: "cni", frontImage: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" }, license: { frontImage: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" } }, location: { days: 2, startDate: "2027-06-10", endDate: "2027-06-12" } };

    let r = mockReqRes({ user: client, body: corps });
    await createBooking(r.req, r.res);
    expect(r.res.statusCode ?? 200).toBeLessThan(400);
    await new Promise((x) => setTimeout(x, 50));
    expect(await AttributionClient.countDocuments({ client: client._id, partenaire: partenaire._id })).toBe(1);

    expect((await suspendre({ partenaireId: partenaire._id, admin, active: true, motif: "Facture d'octobre impayée" })).statut).toBe(200);
    r = mockReqRes({ user: client, body: { ...corps, location: { days: 2, startDate: "2027-07-10", endDate: "2027-07-12" } } });
    await createBooking(r.req, r.res);
    expect(r.res.statusCode).toBe(409);
    expect(r.res.body.code).toBe("PARTENAIRE_SUSPENDU");
    expect((await suspendre({ partenaireId: partenaire._id, admin, active: true, motif: "" })).statut).toBe(400);
  });

  it("code de remise : donné au client, saisi par le partenaire ; mauvais code compté", async () => {
    const { partenaire, client, b } = await locationConfirmee({ finDans: 3 * J });
    const c = await codeRemisePourClient({ bookingId: b._id, user: client });
    expect(c.code).toMatch(/^\d{6}$/);
    expect((await codeRemisePourClient({ bookingId: b._id, user: partenaire })).statut).toBe(403);
    expect((await confirmerRemise({ bookingId: b._id, user: partenaire, code: "000000" === c.code ? "111111" : "000000" })).statut).toBe(400);
    const ok = await confirmerRemise({ bookingId: b._id, user: partenaire, code: c.code });
    expect(ok.statut).toBe(200);
    expect((await Booking.findById(b._id).lean()).controle.remiseConfirmeeLe).toBeTruthy();
  });

  it("messagerie : coordonnées masquées avant confirmation, libres après", async () => {
    const { partenaire, client, b } = await locationConfirmee({ finDans: 3 * J });
    await Booking.updateOne({ _id: b._id }, { status: "pending" });
    const chat = await Chat.create({ type: "client_partner", participants: [client._id, partenaire._id], booking: b._id });
    let r = mockReqRes({ user: client, params: { id: String(chat._id) }, body: { content: "Appelez-moi au 06 12 34 56 78 ou ali@gmail.com" } });
    await sendMessage(r.req, r.res);
    let dernier = (await Chat.findById(chat._id).lean()).messages.at(-1).content;
    expect(dernier).not.toMatch(/06 12 34/);
    expect(dernier).not.toMatch(/ali@gmail/);
    expect((await Booking.findById(b._id).lean()).controle.coordonneesMasquees).toBe(2);

    await Booking.updateOne({ _id: b._id }, { status: "confirmed" });
    r = mockReqRes({ user: client, params: { id: String(chat._id) }, body: { content: "Je suis au 06 12 34 56 78" } });
    await sendMessage(r.req, r.res);
    dernier = (await Chat.findById(chat._id).lean()).messages.at(-1).content;
    expect(dernier).toMatch(/06 12 34 56 78/);

    // Fiche de réservation (audit 2026-11-30) : même règle que la messagerie.
    await Booking.updateOne({ _id: b._id }, { status: "pending", "clientInfo.phone": "+212600000999" });
    const lirePartenaire = async () => {
      const x = mockReqRes({ user: partenaire, query: {} });
      await getPartnerBookings(x.req, x.res);
      return x.res.body.bookings.find((y) => String(y._id) === String(b._id));
    };
    const lireDetail = async (user) => {
      const x = mockReqRes({ user, params: { id: String(b._id) } });
      await getBookingDetail(x.req, x.res);
      return x.res.body.booking;
    };
    let vue = await lirePartenaire();
    expect(vue.clientInfo.phone).toBeNull();
    expect(vue.clientInfo.email).toBeNull();
    expect(vue.clientInfo.firstName).toBe("A");
    expect(vue.contactsMasques).toBe(true);
    expect((await lireDetail(partenaire)).clientInfo.phone).toBeNull();
    await Booking.updateOne({ _id: b._id }, { status: "confirmed" });
    vue = await lirePartenaire();
    expect(vue.clientInfo.phone).toBe("+212600000999");
    expect(vue.contactsMasques).toBeUndefined();
    expect((await lireDetail(partenaire)).clientInfo.phone).toBe("+212600000999");

    // Le tableau de santé voit la tentative.
    const lignes = await sante();
    expect(lignes.find((l) => l.partenaire === String(partenaire._id))?.coordonneesMasquees).toBe(2);
  });
});
