import { describe, it, expect, beforeEach } from "vitest";

// Circuit d'argent (audit du 28/12/2026) :
//  1. le registre des commissions suit la facture — réglée, annulée, contestée,
//     rouverte ; avant, une facture réglée laissait la créance « en attente »
//     et le partenaire voyait encore la somme dans « Commissions dues » ;
//  2. la numérotation des factures ne redonne jamais un numéro pris — avant,
//     « nombre + 1 » heurtait l'index unique et le partenaire n'était pas facturé.

const { genererFacturesMensuelles, markInvoicePaid, changerStatutFacture } = await import("../controllers/invoiceController.js");
const { getMyPayouts } = await import("../controllers/commissionLedgerController.js");
const { adminForceComplete } = await import("../controllers/bookingController.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: Invoice } = await import("../models/Invoice.js");
const { default: CommissionLedger } = await import("../models/CommissionLedger.js");
const { default: PricingConfig } = await import("../models/PricingConfig.js");
const { DEFAULT_PRICING_CONFIG } = await import("../config/defaultPricingConfig.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };
const JUIN = { month: 6, year: 2027 };

async function appeler(fn, { user = null, params = {}, body = {}, query = {} } = {}) {
  const { req, res } = mockReqRes({ user, params, body, query });
  await fn(req, res);
  return res;
}

// Réservation terminée en juin + sa créance au registre (règlement direct).
async function reservationAvecCreance() {
  const owner = await createUser({ role: "partenaire" });
  const vehicle = await createVehicleDoc({ owner: owner._id });
  const client = await createUser({ role: "client" });
  const b = await Booking.create({
    type: "location", status: "completed", client: client._id, clientInfo, vehicle: vehicle._id,
    invoiced: false, paidAt: new Date(2027, 5, 10), montantTotal: 650, commissionAmount: 65, commissionRate: 0.1,
    partnerPayout: 585, devise: "MAD",
  });
  const ligne = await CommissionLedger.create({
    transactionId: String(b._id), transactionType: "booking", partnerId: owner._id,
    grossAmount: 650, commissionRate: 10, commissionAmount: 65, currency: "MAD", type: "platform_fee", status: "pending",
  });
  return { owner, booking: b, ligne };
}

let admin;
beforeEach(async () => {
  await PricingConfig.deleteMany({});
  await PricingConfig.create({ ...DEFAULT_PRICING_CONFIG, key: "global" });
  admin = await createUser({ role: "admin", adminScope: ["super_admin"] });
});

describe("Le registre suit la facture de commission", () => {
  it("facture émise → créance rattachée ; facture réglée → créance réglée, plus rien de « dû » côté partenaire", async () => {
    const { owner, ligne } = await reservationAvecCreance();
    await genererFacturesMensuelles(JUIN.month, JUIN.year);
    const f = await Invoice.findOne({ partner: owner._id }).lean();
    expect(f.totalCommission).toBe(65);
    expect(String((await CommissionLedger.findById(ligne._id).lean()).invoice)).toBe(String(f._id));

    const res = await appeler(markInvoicePaid, { user: admin, params: { id: String(f._id) }, body: { paymentMethod: "virement" } });
    expect(res.statusCode).toBe(200);
    expect((await Invoice.findById(f._id).lean()).status).toBe("paid");
    const apres = await CommissionLedger.findById(ligne._id).lean();
    expect(apres.status).toBe("paid");
    expect(apres.paidAt).toBeTruthy();

    const vue = await appeler(getMyPayouts, { user: owner, query: {} });
    const mad = vue.body.parDevise.creance.find((x) => x.devise === "MAD");
    expect(mad.pending + mad.confirmed).toBe(0);
    expect(mad.paid).toBe(65);
  });

  it("contestée → créance contestée ; rouverte → de nouveau due ; annulée → créance annulée", async () => {
    const { owner, ligne } = await reservationAvecCreance();
    await genererFacturesMensuelles(JUIN.month, JUIN.year);
    const f = await Invoice.findOne({ partner: owner._id }).lean();
    const statut = async () => (await CommissionLedger.findById(ligne._id).lean()).status;

    await appeler(changerStatutFacture, { user: admin, params: { id: String(f._id) }, body: { statut: "disputed", motif: "Client conteste le montant" } });
    expect(await statut()).toBe("disputed");
    await appeler(changerStatutFacture, { user: admin, params: { id: String(f._id) }, body: { statut: "reouverte", motif: "Contestation tranchée" } });
    expect(await statut()).toBe("pending");
    await appeler(changerStatutFacture, { user: admin, params: { id: String(f._id) }, body: { statut: "cancelled", motif: "Geste commercial" } });
    expect(await statut()).toBe("cancelled");
  });

  it("une vente confirmée rouverte revient à « confirmée », jamais à « en attente »", async () => {
    const owner = await createUser({ role: "partenaire" });
    const vente = await CommissionLedger.create({
      transactionId: "000000000000000000000abc", transactionType: "sale", partnerId: owner._id,
      grossAmount: 150000, commissionRate: 2, commissionAmount: 3000, currency: "MAD",
      type: "platform_fee", status: "confirmed", confirmedAt: new Date(2027, 5, 20),
    });
    await genererFacturesMensuelles(JUIN.month, JUIN.year);
    const f = await Invoice.findOne({ partner: owner._id }).lean();
    await appeler(changerStatutFacture, { user: admin, params: { id: String(f._id) }, body: { statut: "disputed", motif: "Vente annulée ?" } });
    await appeler(changerStatutFacture, { user: admin, params: { id: String(f._id) }, body: { statut: "reouverte", motif: "Vente confirmée" } });
    expect((await CommissionLedger.findById(vente._id).lean()).status).toBe("confirmed");
  });

  it("un reversement (partner_direct) n'est jamais touché par la facture", async () => {
    const { owner, booking } = await reservationAvecCreance();
    const reversement = await CommissionLedger.create({
      transactionId: "x-" + String(booking._id), transactionType: "booking", partnerId: owner._id,
      grossAmount: 650, commissionRate: 10, commissionAmount: 585, currency: "MAD", type: "partner_direct", status: "pending",
    });
    await genererFacturesMensuelles(JUIN.month, JUIN.year);
    const f = await Invoice.findOne({ partner: owner._id }).lean();
    await appeler(changerStatutFacture, { user: admin, params: { id: String(f._id) }, body: { statut: "cancelled", motif: "Geste commercial" } });
    expect((await CommissionLedger.findById(reversement._id).lean()).status).toBe("pending");
  });
});

describe("Numérotation des factures", () => {
  it("un trou dans la numérotation ne bloque plus la facture (numéro suivant le plus grand)", async () => {
    const autre = await createUser({ role: "partenaire" });
    // Une seule facture 2027, mais numérotée 000001… l'ancien « nombre + 1 »
    // redonnait 000002, déjà pris ci-dessous → refus, lu comme « déjà facturé ».
    await Invoice.create({ reference: "FACT-2027-000002", partner: autre._id, month: 5, year: 2027, lines: [], totalCommission: 10, devise: "MAD", dueDate: new Date() });
    const { owner } = await reservationAvecCreance();
    const r = await genererFacturesMensuelles(JUIN.month, JUIN.year);
    expect(r.generated).toBe(1);
    const f = await Invoice.findOne({ partner: owner._id }).lean();
    expect(f.reference).toBe("FACT-2027-000003");
  });
});

describe("Clôture forcée par l'administration", () => {
  async function enAttenteDeValidation() {
    const owner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: owner._id });
    const client = await createUser({ role: "client" });
    return Booking.create({
      type: "location", status: "waiting_client_validation", client: client._id, clientInfo, vehicle: vehicle._id,
      montantTotal: 650, commissionRate: 0.1, commissionFigee: true, devise: "MAD",
      transaction: { finalAmount: 600, paymentMethod: "cash", recordedAt: new Date() },
    });
  }

  it("sans montant fourni : la commission part de la transaction déclarée (600), pas du devis (650)", async () => {
    const b = await enAttenteDeValidation();
    const res = await appeler(adminForceComplete, { user: admin, params: { id: String(b._id) }, body: { note: "client injoignable" } });
    expect(res.statusCode).toBe(200);
    const apres = await Booking.findById(b._id).lean();
    expect(apres.montantTotal).toBe(600);
    expect(apres.commissionAmount).toBe(60);
    expect(apres.transaction.finalAmount).toBe(600);
  });

  it("montant arbitré : transaction, commission et facture partent du même chiffre, l'ancien reste tracé", async () => {
    const b = await enAttenteDeValidation();
    await appeler(adminForceComplete, { user: admin, params: { id: String(b._id) }, body: { finalAmount: 620, devise: "MAD", note: "accord des parties" } });
    const apres = await Booking.findById(b._id).lean();
    expect(apres.commissionAmount).toBe(62);
    expect(apres.transaction.finalAmount).toBe(620);
    expect(apres.transaction.comment).toMatch(/600 → 620/);
  });
});
