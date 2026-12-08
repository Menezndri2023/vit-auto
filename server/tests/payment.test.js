import { describe, it, expect } from "vitest";
import { initiatePayment, createPayment, simulatePayment } from "../controllers/paymentController.js";
import Payment from "../models/Payment.js";
import Booking from "../models/Booking.js";
import ServiceRequest from "../models/ServiceRequest.js";
import InsuranceRequest from "../models/InsuranceRequest.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

async function createBookingDoc(overrides = {}) {
  return Booking.create({
    type: "location",
    clientInfo: { firstName: "Jean", lastName: "Client", email: "jean@example.test", passportNumber: "P1234567" },
    montantTotal: 45000,
    ...overrides,
  });
}

describe("paymentController.initiatePayment", () => {
  it("refuse une méthode non prise en charge en ligne", async () => {
    const booking = await createBookingDoc();
    const { req, res } = mockReqRes({ body: { bookingId: booking._id.toString(), method: "cash" } });
    await initiatePayment(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("refuse de payer une réservation déjà payée", async () => {
    const booking = await createBookingDoc({ isPaid: true });
    const { req, res } = mockReqRes({ body: { bookingId: booking._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it("refuse de payer une réservation annulée (audit 2026-10-05)", async () => {
    const booking = await createBookingDoc({ status: "cancelled" });
    const { req, res } = mockReqRes({ body: { bookingId: booking._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.body.code).toBe("BOOKING_INACTIVE");
  });

  it("refuse qu'un client paie la réservation d'un autre compte", async () => {
    const owner = await createUser();
    const intruder = await createUser();
    const booking = await createBookingDoc({ client: owner._id });
    const { req, res } = mockReqRes({ user: intruder, body: { bookingId: booking._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("initie un paiement en mode simulé (aucun fournisseur réel configuré en test)", async () => {
    const booking = await createBookingDoc();
    const { req, res } = mockReqRes({ body: { bookingId: booking._id.toString(), method: "card" } });
    await initiatePayment(req, res);

    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.simulated).toBe(true);
    expect(res.body.checkoutUrl).toBeTruthy();

    const payment = await Payment.findById(res.body.paymentId);
    expect(payment.status).toBe("pending");
  });
});

describe("paymentController.initiatePayment — devis ServiceRequest/InsuranceRequest", () => {
  // Circuit C du référentiel financier v1.0 (2026-11-28) : un service
  // externalisé se règle directement auprès du prestataire, devis approuvé ou non.
  it("refuse de payer en ligne un devis de service, même pas encore approuvé", async () => {
    const client = await createUser();
    const sr = await ServiceRequest.create({ client: client._id, category: "transport" });
    const { req, res } = mockReqRes({ user: client, body: { serviceRequestId: sr._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.body.code).toBe("HORS_PERIMETRE_PAIEMENT");
  });

  it("refuse qu'un client paie le devis d'un autre compte", async () => {
    const owner = await createUser();
    const intruder = await createUser();
    const sr = await ServiceRequest.create({ client: owner._id, category: "garantie", status: "approved", quotedAmountUSD: 120 });
    const { req, res } = mockReqRes({ user: intruder, body: { serviceRequestId: sr._id.toString(), method: "card" } });
    await initiatePayment(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("refuse le paiement en ligne d'un devis approuvé, quelle que soit la catégorie, sans rien créer", async () => {
    const client = await createUser();
    for (const category of ["inspection", "transport", "transit", "douanes", "immatriculation", "garantie"]) {
      const sr = await ServiceRequest.create({ client: client._id, category, status: "approved", quotedAmountUSD: 250 });
      const { req, res } = mockReqRes({ user: client, body: { serviceRequestId: sr._id.toString(), method: "card" } });
      await initiatePayment(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.body.code).toBe("HORS_PERIMETRE_PAIEMENT");
      expect(res.body.message).toMatch(/directement auprès/);
      expect(await Payment.countDocuments({ serviceRequest: sr._id })).toBe(0);
      expect((await ServiceRequest.findById(sr._id).lean()).isPaid).not.toBe(true);
    }
  });

  // Décision Q6 du 2026-11-28 : VIT AUTO présente les offres d'assurance et
  // met en relation, mais n'encaisse aucune prime (suspendu jusqu'à validation).
  it("refuse le paiement en ligne d'une prime InsuranceRequest, même approuvée", async () => {
    const client = await createUser();
    const ir = await InsuranceRequest.create({ client: client._id, type: "auto", status: "approved", premium: 80 });
    const { req, res } = mockReqRes({ user: client, body: { insuranceRequestId: ir._id.toString(), method: "card" } });
    await initiatePayment(req, res);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.body.code).toBe("HORS_PERIMETRE_PAIEMENT");
    expect(await Payment.countDocuments({ insuranceRequest: ir._id })).toBe(0);
  });

  // Paiement d'un devis ouvert AVANT le circuit C (2026-11-28) : s'il se
  // règle, il est toujours appliqué au devis — rien n'est perdu.
  it("un paiement de devis déjà en cours reste appliqué s'il se règle", async () => {
    const client = await createUser();
    const sr = await ServiceRequest.create({ client: client._id, category: "transport", status: "approved", quotedAmountUSD: 60 });
    const ancien = await Payment.create({ serviceRequest: sr._id, amount: 60, devise: "USD", method: "card", status: "pending", simulated: true });

    const { req: reqSim, res: resSim } = mockReqRes({ user: client, params: { id: ancien._id.toString() }, body: { outcome: "success" } });
    await simulatePayment(reqSim, resSim);
    expect(resSim.body.status).toBe("completed");

    const updated = await ServiceRequest.findById(sr._id);
    expect(updated.isPaid).toBe(true);
    expect(updated.paidAt).toBeTruthy();
  });
});

describe("paymentController.createPayment", () => {
  it("refuse un montant qui ne correspond pas à la réservation", async () => {
    const booking = await createBookingDoc({ montantTotal: 45000 });
    const { req, res } = mockReqRes({ body: { booking: booking._id.toString(), amount: 10000, method: "card" } });
    await createPayment(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("masque le numéro de carte sauf les 4 derniers chiffres", async () => {
    const booking = await createBookingDoc({ montantTotal: 45000 });
    const { req, res } = mockReqRes({
      body: { booking: booking._id.toString(), amount: 45000, method: "card", cardLast4: "4242424242424242", cardHolder: "Jean Client" },
    });
    await createPayment(req, res);

    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.body.payment.paymentDetails.cardLast4).toBe("4242");
  });

  it("masque le numéro mobile money sauf les 2 derniers chiffres", async () => {
    const booking = await createBookingDoc({ montantTotal: 45000 });
    const { req, res } = mockReqRes({
      body: { booking: booking._id.toString(), amount: 45000, method: "orange_money", mobileNumber: "0700112233" },
    });
    await createPayment(req, res);

    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.body.payment.paymentDetails.mobileNumber).toMatch(/^\*+33$/);
  });

  it("refuse une méthode de paiement non prise en charge", async () => {
    const booking = await createBookingDoc({ montantTotal: 45000 });
    const { req, res } = mockReqRes({ body: { booking: booking._id.toString(), amount: 45000, method: "bitcoin" } });
    await createPayment(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("refuse un doublon de paiement pour la même réservation", async () => {
    const booking = await createBookingDoc({ montantTotal: 45000 });
    const { req: req1, res: res1 } = mockReqRes({ body: { booking: booking._id.toString(), amount: 45000, method: "cash" } });
    await createPayment(req1, res1);
    expect(res1.status).toHaveBeenCalledWith(202);

    const { req: req2, res: res2 } = mockReqRes({ body: { booking: booking._id.toString(), amount: 45000, method: "cash" } });
    await createPayment(req2, res2);
    expect(res2.status).toHaveBeenCalledWith(409);
  });
});

describe("paymentController.simulatePayment", () => {
  it("un succès simulé marque le paiement complété et la réservation payée", async () => {
    // Le CLIENT de la réservation simule son propre paiement. Ce test envoyait
    // auparavant une requête ANONYME sur une réservation sans compte rattaché —
    // il encodait donc la faille corrigée en 2026-09 (voir le test suivant).
    const client  = await createUser({ role: "client" });
    const booking = await createBookingDoc({ client: client._id });
    const payment = await Payment.create({ booking: booking._id, amount: 45000, method: "card", status: "pending", simulated: true });

    const { req, res } = mockReqRes({ user: client, params: { id: payment._id.toString() }, body: { outcome: "success" } });
    await simulatePayment(req, res);

    expect(res.body.status).toBe("completed");
    const updatedBooking = await Booking.findById(booking._id);
    expect(updatedBooking.isPaid).toBe(true);
  });

  // Faille corrigée (audit sécurité 2026-09) : la garde tolérait l'absence de
  // propriétaire, si bien qu'un ANONYME détenant un identifiant de paiement
  // marquait « payée » la réservation d'un tiers — déclenchant au passage la
  // notification « 💳 Paiement confirmé » et l'envoi du reçu PDF au client.
  it("refuse un anonyme, et refuse un client tiers", async () => {
    const client   = await createUser({ role: "client" });
    const intrus   = await createUser({ role: "client" });
    const booking  = await createBookingDoc({ client: client._id });
    const payment  = await Payment.create({ booking: booking._id, amount: 45000, method: "card", status: "pending", simulated: true });

    const anonyme = mockReqRes({ params: { id: payment._id.toString() }, body: { outcome: "success" } });
    await simulatePayment(anonyme.req, anonyme.res);
    expect(anonyme.res.statusCode).toBe(403);

    const tiers = mockReqRes({ user: intrus, params: { id: payment._id.toString() }, body: { outcome: "success" } });
    await simulatePayment(tiers.req, tiers.res);
    expect(tiers.res.statusCode).toBe(403);

    const inchange = await Booking.findById(booking._id);
    expect(inchange.isPaid).toBeFalsy();
  });

  it("refuse de simuler un paiement lié à un vrai fournisseur", async () => {
    const booking = await createBookingDoc();
    const payment = await Payment.create({ booking: booking._id, amount: 45000, method: "card", status: "pending", simulated: false });

    const { req, res } = mockReqRes({ params: { id: payment._id.toString() }, body: { outcome: "success" } });
    await simulatePayment(req, res);

    expect(res.status).toHaveBeenCalledWith(403);
  });
});

// Liste admin de tous les paiements (2026-10-06) — n'existait pas.
describe("paymentController.adminListPayments", () => {
  it("liste les paiements, filtre par statut, pagine et totalise l'encaissé", async () => {
    const { adminListPayments } = await import("../controllers/paymentController.js");
    const b1 = await createBookingDoc({ reference: "LOC-A" });
    const b2 = await createBookingDoc({ reference: "LOC-B" });
    await Payment.create({ booking: b1._id, amount: 100, devise: "USD", method: "card", status: "completed" });
    await Payment.create({ booking: b2._id, amount: 40, devise: "USD", method: "wave", status: "failed" });

    let m = mockReqRes({ query: {} });
    await adminListPayments(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    expect(m.res.body.total).toBe(2);
    expect(m.res.body.payments[0].booking.reference).toBeTruthy();
    const enc = m.res.body.parStatut.find((x) => x._id.status === "completed");
    expect(enc.montant).toBe(100);

    m = mockReqRes({ query: { status: "failed" } });
    await adminListPayments(m.req, m.res);
    expect(m.res.body.total).toBe(1);
    expect(m.res.body.payments[0].method).toBe("wave");

    m = mockReqRes({ query: { limit: "1", page: "2" } });
    await adminListPayments(m.req, m.res);
    expect(m.res.body.payments.length).toBe(1);
    expect(m.res.body.pages).toBe(2);
  });

  it("ne compte pas dans l'encaissé les espèces remises au partenaire (2026-12-08)", async () => {
    const { adminListPayments } = await import("../controllers/paymentController.js");
    const b1 = await createBookingDoc({ reference: "LOC-C" });
    const b2 = await createBookingDoc({ reference: "LOC-D" });
    await Payment.create({ booking: b1._id, amount: 100, devise: "MAD", method: "card", status: "completed" });
    await Payment.create({ booking: b2._id, amount: 700, devise: "MAD", method: "cash", status: "completed" });

    const m = mockReqRes({ query: {} });
    await adminListPayments(m.req, m.res);
    const termines = m.res.body.parStatut.filter((x) => x._id.status === "completed");
    expect(termines.find((x) => !x._id.especesPartenaire).montant).toBe(100);
    expect(termines.find((x) => x._id.especesPartenaire).montant).toBe(700);
  });
});

// Audit du 2026-10-09 : en production, sans compte marchand, le mode simulé
// laissait un client marquer SA réservation « payée » sans argent.
describe("paiement en ligne en production sans compte marchand", () => {
  const enProduction = async (fn) => {
    const avant = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try { await fn(); } finally { process.env.NODE_ENV = avant; }
  };

  it("refuse d'initier un paiement simulé (503), sans créer de paiement", async () => {
    const client = await createUser({ role: "client" });
    const booking = await createBookingDoc({ client: client._id });
    await enProduction(async () => {
      const { req, res } = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "wave" } });
      await initiatePayment(req, res);
      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.body.code).toBe("PAIEMENT_INDISPONIBLE");
    });
    expect(await Payment.countDocuments({ booking: booking._id })).toBe(0);
  });

  it("refuse de compléter un paiement simulé existant", async () => {
    const client = await createUser({ role: "client" });
    const booking = await createBookingDoc({ client: client._id });
    const p = await Payment.create({ booking: booking._id, amount: 1000, method: "wave", status: "pending", simulated: true, user: client._id });
    await enProduction(async () => {
      const { req, res } = mockReqRes({ user: client, params: { id: p._id.toString() }, body: { outcome: "success" } });
      await simulatePayment(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
    });
    expect((await Payment.findById(p._id).lean()).status).toBe("pending");
  });
});
