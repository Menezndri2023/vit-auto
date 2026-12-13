import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import { genererFacturesMensuelles, generatePartnerInvoice } from "../controllers/invoiceController.js";
import { updateBookingStatus } from "../controllers/bookingController.js";
import { moisAvecReste } from "../services/finance/facturationCommissions.js";
import Booking from "../models/Booking.js";
import Invoice from "../models/Invoice.js";
import CommissionLedger from "../models/CommissionLedger.js";
import { createUser, createVehicleDoc, createDriverDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Pôle Finance (exploitant, 13/12/2026) : commissions de vente et d'import-
// export dans la facture mensuelle ; une facture par devise ; rien ne reste
// non facturé (clôture sans paidAt, oubli de plus de deux mois).
const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };
const JUIN = { month: 6, year: 2027 };

async function partenaireAvecVehicule() {
  const owner = await createUser({ role: "partenaire" });
  const vehicle = await createVehicleDoc({ owner: owner._id });
  const client = await createUser({ role: "client" });
  return { owner, vehicle, client };
}
const resa = (vehicle, client, over = {}) => Booking.create({
  type: "location", status: "completed", client: client._id, clientInfo, vehicle: vehicle._id,
  invoiced: false, paidAt: new Date(2027, 5, 10), montantTotal: 1000, commissionAmount: 80, commissionRate: 0.08,
  partnerPayout: 920, devise: "MAD", ...over,
});
const registre = (partnerId, over = {}) => CommissionLedger.create({
  transactionId: new mongoose.Types.ObjectId().toString(), transactionType: "sale", partnerId,
  grossAmount: 150000, commissionRate: 2, commissionAmount: 3000, currency: "MAD",
  type: "platform_fee", status: "confirmed", confirmedAt: new Date(2027, 5, 20), ...over,
});

describe("Facture mensuelle — une facture par devise", () => {
  it("DH et euros le même mois → deux factures, aucune conversion, tout marqué facturé", async () => {
    const { owner, vehicle, client } = await partenaireAvecVehicule();
    await resa(vehicle, client);
    await resa(vehicle, client, { devise: "EUR", montantTotal: 100, commissionAmount: 8 });
    const r = await genererFacturesMensuelles(JUIN.month, JUIN.year);
    expect(r.generated).toBe(2);
    const factures = await Invoice.find({ partner: owner._id }).sort({ devise: 1 }).lean();
    expect(factures.map((f) => [f.devise, f.totalCommission])).toEqual([["EUR", 8], ["MAD", 80]]);
    expect(await Booking.countDocuments({ invoiced: false })).toBe(0);
  });

  it("bouton admin : plusieurs devises → une facture par devise (plus de refus DEVISES_MULTIPLES)", async () => {
    const { owner, vehicle, client } = await partenaireAvecVehicule();
    await resa(vehicle, client);
    await resa(vehicle, client, { devise: "USD", montantTotal: 50, commissionAmount: 5 });
    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ user: admin, body: { partnerId: String(owner._id), ...JUIN } });
    await generatePartnerInvoice(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.invoices.map((f) => f.devise).sort()).toEqual(["MAD", "USD"]);
    expect(res.body.invoice).toBeTruthy();
  });
});

describe("Commissions de vente et d'import-export facturées", () => {
  it("vente confirmée et import-export du mois → lignes « vente » / « import-export », registre lié à la facture", async () => {
    const { owner, vehicle, client } = await partenaireAvecVehicule();
    await resa(vehicle, client);
    const vente = await registre(owner._id);
    const ie = await registre(owner._id, { transactionType: "import_export", status: "pending", confirmedAt: null, createdAt: new Date(2027, 5, 22), currency: "MAD", commissionAmount: 1200, grossAmount: 60000 });
    await genererFacturesMensuelles(JUIN.month, JUIN.year);
    const f = await Invoice.findOne({ partner: owner._id, devise: "MAD" }).lean();
    expect(f.totalCommission).toBe(80 + 3000 + 1200);
    expect(f.lines.map((l) => l.serviceType).sort()).toEqual(["import-export", "location", "vente"]);
    const ligneVente = f.lines.find((l) => l.serviceType === "vente");
    expect(ligneVente.commissionRate).toBe(0.02);
    expect(ligneVente.montantTransaction).toBe(150000);
    expect((await CommissionLedger.findById(vente._id).lean()).invoice?.toString()).toBe(f._id.toString());
    expect((await CommissionLedger.findById(ie._id).lean()).invoice?.toString()).toBe(f._id.toString());
  });

  it("une vente seule (sans réservation) donne aussi sa facture", async () => {
    const owner = await createUser({ role: "partenaire" });
    await registre(owner._id);
    const r = await genererFacturesMensuelles(JUIN.month, JUIN.year);
    expect(r.generated).toBe(1);
    expect((await Invoice.findOne({ partner: owner._id }).lean()).totalCommission).toBe(3000);
  });

  it("non facturé : vente non confirmée, annulée, hors fenêtre (0), ligne de réservation du registre, autre mois", async () => {
    const owner = await createUser({ role: "partenaire" });
    await registre(owner._id, { status: "pending" });
    await registre(owner._id, { status: "cancelled" });
    await registre(owner._id, { commissionAmount: 0 });
    await registre(owner._id, { transactionType: "booking" });
    await registre(owner._id, { confirmedAt: new Date(2027, 6, 2) });
    const r = await genererFacturesMensuelles(JUIN.month, JUIN.year);
    expect(r.generated).toBe(0);
  });

  it("idempotent : une seconde génération ne refacture rien", async () => {
    const owner = await createUser({ role: "partenaire" });
    await registre(owner._id);
    await genererFacturesMensuelles(JUIN.month, JUIN.year);
    const r = await genererFacturesMensuelles(JUIN.month, JUIN.year);
    expect(r.generated).toBe(0);
    expect(await Invoice.countDocuments({ partner: owner._id })).toBe(1);
  });
});

describe("Rien ne reste non facturé", () => {
  it("le rattrapage trouve un mois ancien (au-delà des deux derniers) encore à facturer", async () => {
    const { vehicle, client } = await partenaireAvecVehicule();
    await resa(vehicle, client, { paidAt: new Date(2027, 0, 15) });
    const owner2 = await createUser({ role: "partenaire" });
    await registre(owner2._id, { confirmedAt: new Date(2027, 2, 3) });
    const mois = await moisAvecReste(new Date(2027, 7, 5));
    expect(mois).toEqual([{ month: 1, year: 2027 }, { month: 3, year: 2027 }]);
    expect(await moisAvecReste(new Date(2027, 0, 20))).toEqual([]); // mois en cours : pas encore clos
  });

  it("mission chauffeur clôturée par le partenaire (driver_arrived → completed) : datée, donc facturable", async () => {
    const owner = await createUser({ role: "partenaire" });
    const driver = await createDriverDoc({ owner: owner._id });
    const client = await createUser({ role: "client" });
    const b = await Booking.create({
      type: "chauffeur", status: "driver_arrived", client: client._id, clientInfo, driver: driver._id,
      montantTotal: 600, commissionAmount: 60, commissionRate: 0.1, devise: "MAD", adminValidation: { status: "approved" },
    });
    const { req, res } = mockReqRes({ user: owner, params: { id: b._id.toString() }, body: { status: "completed" } });
    await updateBookingStatus(req, res);
    expect(res.statusCode).toBe(200);
    const apres = await Booking.findById(b._id).lean();
    expect(apres.status).toBe("completed");
    expect(apres.paidAt).toBeTruthy();
  });
});

describe("Commissions dues affichées au partenaire — par devise", () => {
  it("getMyPayouts renvoie un total par devise, jamais une somme convertie", async () => {
    const { getMyPayouts } = await import("../controllers/commissionLedgerController.js");
    const owner = await createUser({ role: "partenaire" });
    await registre(owner._id);
    await registre(owner._id, { currency: "EUR", commissionAmount: 24 });
    const { req, res } = mockReqRes({ user: owner, query: {} });
    await getMyPayouts(req, res);
    const parDevise = Object.fromEntries(res.body.parDevise.creance.map((x) => [x.devise, x.confirmed]));
    expect(parDevise).toEqual({ MAD: 3000, EUR: 24 });
  });
});
