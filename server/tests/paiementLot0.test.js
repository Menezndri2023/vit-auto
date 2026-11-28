import { describe, it, expect, vi, beforeEach } from "vitest";

// Paiement, phase 2, lot 0 (2026-11-28) : contrôle des montants reçus,
// journal des événements des prestataires, tentatives abandonnées,
// remboursements en attente, périmètre du paiement en ligne.
// Aucun appel réseau : les prestataires sont simulés.

vi.mock("../services/payment/providers/stripeProvider.js", () => ({
  isConfigured: vi.fn(() => false),
  createCheckout: vi.fn(),
  verifyWebhookSignature: vi.fn(),
  refund: vi.fn(async () => ({ providerRefundId: "re_lot0", statut: "succeeded" })),
  expirerCheckout: vi.fn(async () => {}),
}));
vi.mock("../services/payment/providers/waveProvider.js", () => ({
  isConfigured: vi.fn(() => false),
  createCheckout: vi.fn(),
  verifyWebhookSignature: vi.fn(),
  refund: vi.fn(),
}));

const { stripeWebhook, waveWebhook, initiatePayment } = await import("../controllers/paymentController.js");
const { refundPayment } = await import("../services/payment/refundService.js");
const stripeProvider = await import("../services/payment/providers/stripeProvider.js");
const waveProvider = await import("../services/payment/providers/waveProvider.js");
const { default: Payment } = await import("../models/Payment.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: ServiceRequest } = await import("../models/ServiceRequest.js");
const { default: EvenementPrestataire } = await import("../models/EvenementPrestataire.js");
const { default: AuditLog } = await import("../models/AuditLog.js");
await import("../models/Vehicle.js");
const { ecartMontant, toStripeAmount } = await import("../services/payment/montants.js");
const { createUser } = await import("./helpers/fixtures.js");
// Index uniques (« un paiement actif par commande », « un événement par
// prestataire ») recréés avant chaque test : la base est vidée après chacun
// (tests/setup.js). En production, ils existent dès le démarrage.
beforeEach(async () => {
  await Payment.createIndexes();
  await EvenementPrestataire.createIndexes();
});
const { mockReqRes } = await import("./helpers/mockReqRes.js");

async function reservation(overrides = {}) {
  const client = await createUser({ role: "client" });
  const booking = await Booking.create({
    type: "location", client: client._id,
    clientInfo: { firstName: "Jean", lastName: "Client", email: "jean@example.test", passportNumber: "P1234567" },
    montantTotal: 120, devise: "USD", ...overrides,
  });
  return { client, booking };
}

const sessionStripe = (paymentId, { id = "evt_1", type = "checkout.session.completed", amount_total = 12000, currency = "usd", payment_status = "paid", session = "cs_1" } = {}) => ({
  id, type, data: { object: { id: session, metadata: { paymentId }, amount_total, currency, payment_status } },
});

describe("montants.ecartMontant", () => {
  it("accepte un montant et une devise identiques (casse de la devise indifférente)", () => {
    expect(ecartMontant({ attendu: 12000, recu: 12000, deviseAttendue: "USD", deviseRecue: "usd" })).toBeNull();
  });
  it("signale un montant différent, une autre devise, ou une notification sans montant", () => {
    expect(ecartMontant({ attendu: 12000, recu: 100, deviseAttendue: "USD", deviseRecue: "usd" })).toMatch(/montant/);
    expect(ecartMontant({ attendu: 12000, recu: 12000, deviseAttendue: "USD", deviseRecue: "eur" })).toMatch(/devise/);
    expect(ecartMontant({ attendu: 12000, recu: undefined, deviseAttendue: "USD", deviseRecue: "usd" })).toMatch(/absent/);
  });
  it("convertit en centimes sauf devise sans décimale", () => {
    expect(toStripeAmount(120, "USD")).toBe(12000);
    expect(toStripeAmount(5000, "XOF")).toBe(5000);
  });
});

describe("Webhook Stripe : montant contrôlé et événement journalisé", () => {
  it("ne confirme pas un paiement dont le montant reçu diffère, et le consigne", async () => {
    const { booking } = await reservation();
    const payment = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "pending" });
    stripeProvider.verifyWebhookSignature.mockImplementation(() => sessionStripe(payment._id.toString(), { id: "evt_mismatch", amount_total: 100 }));
    const { req, res } = mockReqRes({});
    await stripeWebhook(req, res);

    expect(res.body).toEqual({ received: true });
    expect((await Payment.findById(payment._id)).status).toBe("pending");
    expect((await Booking.findById(booking._id)).isPaid).toBe(false);
    expect(await AuditLog.countDocuments({ action: "payment.amount_mismatch", resourceId: payment._id.toString() })).toBe(1);
    const ev = await EvenementPrestataire.findOne({ prestataire: "stripe", evenementId: "evt_mismatch" });
    expect(ev.resultat).toBe("montant_incorrect");
  });

  it("ne confirme pas une session close sans paiement effectif (payment_status ≠ paid)", async () => {
    const { booking } = await reservation();
    const payment = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "pending" });
    stripeProvider.verifyWebhookSignature.mockImplementation(() => sessionStripe(payment._id.toString(), { id: "evt_unpaid", payment_status: "unpaid" }));
    const { req, res } = mockReqRes({});
    await stripeWebhook(req, res);
    expect((await Payment.findById(payment._id)).status).toBe("pending");
    expect((await EvenementPrestataire.findOne({ evenementId: "evt_unpaid" })).traite).toBe(false);
  });

  it("confirme le bon montant une seule fois : le même événement rejoué est écarté", async () => {
    const { booking } = await reservation();
    const payment = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "pending" });
    stripeProvider.verifyWebhookSignature.mockImplementation(() => sessionStripe(payment._id.toString(), { id: "evt_ok" }));
    for (let i = 0; i < 2; i++) {
      const { req, res } = mockReqRes({});
      await stripeWebhook(req, res);
      expect(res.body).toEqual({ received: true });
    }
    expect((await Payment.findById(payment._id)).status).toBe("completed");
    const ev = await EvenementPrestataire.findOne({ prestataire: "stripe", evenementId: "evt_ok" });
    expect(ev.resultat).toBe("complete");
    expect(ev.tentatives).toBe(2);
  });

  it("un échec annoncé en retard ne rétrograde pas un paiement remboursé", async () => {
    const { booking } = await reservation();
    const payment = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "refunded", refundedAmount: 120 });
    stripeProvider.verifyWebhookSignature.mockImplementation(() => sessionStripe(payment._id.toString(), { id: "evt_late_expire", type: "checkout.session.expired" }));
    const { req, res } = mockReqRes({});
    await stripeWebhook(req, res);
    expect((await Payment.findById(payment._id)).status).toBe("refunded");
  });
});

describe("Webhook Wave : enveloppe { id, type, data } et montant contrôlé", () => {
  it("confirme une session réglée au bon montant, avec l'identifiant de SESSION comme référence", async () => {
    const { booking } = await reservation();
    const payment = await Payment.create({ booking: booking._id, amount: 5000, devise: "XOF", method: "wave", status: "pending" });
    waveProvider.verifyWebhookSignature.mockImplementation(() => ({
      id: "AE_evt_1", type: "checkout.session.completed",
      data: { id: "cos-123", client_reference: payment._id.toString(), payment_status: "succeeded", amount: "5000", currency: "XOF" },
    }));
    const { req, res } = mockReqRes({ body: Buffer.from("{}") });
    await waveWebhook(req, res);
    const p = await Payment.findById(payment._id);
    expect(p.status).toBe("completed");
    expect(p.transactionId).toBe("cos-123");
  });

  it("ne confirme pas une session réglée dans une autre devise", async () => {
    const { booking } = await reservation();
    const payment = await Payment.create({ booking: booking._id, amount: 5000, devise: "XOF", method: "wave", status: "pending" });
    waveProvider.verifyWebhookSignature.mockImplementation(() => ({
      id: "AE_evt_2", type: "checkout.session.completed",
      data: { id: "cos-124", client_reference: payment._id.toString(), payment_status: "succeeded", amount: "5000", currency: "USD" },
    }));
    const { req, res } = mockReqRes({ body: Buffer.from("{}") });
    await waveWebhook(req, res);
    expect((await Payment.findById(payment._id)).status).toBe("pending");
  });
});

describe("initiatePayment : tentatives abandonnées et périmètre", () => {
  it("remplace une tentative en attente quand le client change de moyen de paiement", async () => {
    const { client, booking } = await reservation();
    const ancienne = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "wave", status: "pending" });
    const { req, res } = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "card" } });
    await initiatePayment(req, res);

    expect(res.body.paymentId).toBeTruthy();
    expect(res.body.paymentId.toString()).not.toBe(ancienne._id.toString());
    const a = await Payment.findById(ancienne._id);
    expect(a.status).toBe("expired");
    expect(a.expireLe).toBeTruthy();
  });

  it("remplace une tentative dont le montant ne correspond plus à la commande", async () => {
    const { client, booking } = await reservation({ montantTotal: 150 });
    const ancienne = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "pending" });
    const { req, res } = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect((await Payment.findById(ancienne._id)).status).toBe("expired");
    expect((await Payment.findById(res.body.paymentId)).amount).toBe(150);
  });

  it("réutilise une tentative récente, au même moyen et au même montant", async () => {
    const { client, booking } = await reservation();
    // Même montant de règlement (lot 3) : une tentative sans montant de règlement
    // enregistré (antérieure) est remplacée plutôt que réutilisée.
    const recente = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "pending", reglement: { montant: 120, devise: "USD" } });
    const { req, res } = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect(res.body.paymentId.toString()).toBe(recente._id.toString());
  });

  it("un règlement tardif d'une tentative abandonnée n'est pas confirmé en double : consigné et signalé", async () => {
    const { client, booking } = await reservation();
    const ancienne = await Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "pending" });
    const { req, res } = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "wave" } });
    await initiatePayment(req, res); // l'ancienne est abandonnée, une nouvelle est en attente

    stripeProvider.verifyWebhookSignature.mockImplementation(() => sessionStripe(ancienne._id.toString(), { id: "evt_tardif", session: "cs_old" }));
    const w = mockReqRes({});
    await stripeWebhook(w.req, w.res);

    const a = await Payment.findById(ancienne._id);
    expect(a.status).toBe("expired");
    expect(a.encaissementTardif.recuLe).toBeTruthy();
    expect(a.encaissementTardif.reference).toBe("cs_old");
    expect(await Payment.countDocuments({ booking: booking._id, status: "completed" })).toBe(0);
  });

  it("refuse l'achat direct d'un véhicule (essai) et le leasing, même interrupteurs ouverts", async () => {
    for (const type of ["essai", "leasing"]) {
      const { client, booking } = await reservation({ type });
      const { req, res } = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "card" } });
      await initiatePayment(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.body.code).toBe("HORS_PERIMETRE_PAIEMENT");
      expect(await Payment.countDocuments({ booking: booking._id })).toBe(0);
    }
  });

  it("refuse le paiement d'un devis de financement", async () => {
    const client = await createUser();
    const sr = await ServiceRequest.create({ client: client._id, category: "financement", status: "approved", quotedAmountUSD: 900 });
    const { req, res } = mockReqRes({ user: client, body: { serviceRequestId: sr._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });
});

describe("Remboursement Stripe en attente puis confirmé ou refusé", () => {
  const initial = process.env.ENCAISSEMENT_TIERS_AUTORISE;
  beforeEach(() => { process.env.ENCAISSEMENT_TIERS_AUTORISE = initial; stripeProvider.isConfigured.mockReturnValue(true); });

  async function paiementRegle() {
    const { booking } = await reservation();
    return Payment.create({ booking: booking._id, amount: 120, devise: "USD", method: "card", status: "completed", transactionId: "cs_paid" });
  }
  const evenementRemboursement = (id, refundId, status) => ({ id, type: "refund.updated", data: { object: { id: refundId, status } } });

  it("un remboursement laissé « pending » par Stripe est tracé en attente, puis effectué par le webhook", async () => {
    const payment = await paiementRegle();
    stripeProvider.refund.mockResolvedValueOnce({ providerRefundId: "re_pend", statut: "pending" });
    const r = await refundPayment({ paymentId: payment._id, actorType: "ADMIN" });
    expect(r.ok).toBe(true);
    let p = await Payment.findById(payment._id);
    expect(p.refundedAmount).toBe(120);
    expect(p.remboursements[0].statut).toBe("en_attente");

    stripeProvider.verifyWebhookSignature.mockImplementation(() => evenementRemboursement("evt_re_ok", "re_pend", "succeeded"));
    const w = mockReqRes({});
    await stripeWebhook(w.req, w.res);
    p = await Payment.findById(payment._id);
    expect(p.remboursements[0].statut).toBe("effectue");
    expect(p.status).toBe("refunded");
  });

  it("un remboursement refusé ensuite par Stripe est retiré du montant remboursé", async () => {
    const payment = await paiementRegle();
    stripeProvider.refund.mockResolvedValueOnce({ providerRefundId: "re_fail", statut: "pending" });
    await refundPayment({ paymentId: payment._id, amount: 50, actorType: "ADMIN" });

    stripeProvider.verifyWebhookSignature.mockImplementation(() => evenementRemboursement("evt_re_fail", "re_fail", "failed"));
    for (let i = 0; i < 2; i++) { const w = mockReqRes({}); await stripeWebhook(w.req, w.res); }
    const p = await Payment.findById(payment._id);
    expect(p.remboursements[0].statut).toBe("echoue");
    expect(p.refundedAmount).toBe(0);
    expect(p.status).toBe("completed");
  });

  it("un remboursement refusé immédiatement par Stripe n'enregistre rien", async () => {
    const payment = await paiementRegle();
    stripeProvider.refund.mockResolvedValueOnce({ providerRefundId: "re_ko", statut: "failed" });
    const r = await refundPayment({ paymentId: payment._id, actorType: "ADMIN" });
    expect(r.ok).toBe(false);
    const p = await Payment.findById(payment._id);
    expect(p.refundedAmount).toBe(0);
    expect(p.remboursements).toHaveLength(0);
  });
});
