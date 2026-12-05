import { describe, it, expect, vi, beforeEach } from "vitest";

// Paiement, lots 1, 2, 3, 6 et 8 (2026-11-28) : acompte et solde, modalités
// choisies par le partenaire dans les bornes de VIT AUTO, devise de l'annonce
// et conversion acceptée, frais du prestataire, annulation → calcul →
// exécution séparés. Aucun appel réseau : Wave est simulé.

vi.mock("../services/payment/providers/waveProvider.js", () => ({
  isConfigured: vi.fn(() => false),
  capacites: { nom: "wave", devises: ["XOF"], pays: ["SN", "CI"], remboursementTotal: true, remboursementPartiel: false, split: false },
  createCheckout: vi.fn(async ({ payment }) => ({ checkoutUrl: `https://wave.test/${payment._id}`, providerRef: `cos-${payment._id}` })),
  verifyWebhookSignature: vi.fn(),
  refund: vi.fn(),
}));

const { initiatePayment, devisPaiement, simulatePayment, getBookingPayment, rembourserReservationAdmin, enregistrerFraisPrestataire } = await import("../controllers/paymentController.js");
const { updateModalitesPaiement } = await import("../controllers/partnerBusinessController.js");
const waveProvider = await import("../services/payment/providers/waveProvider.js");
const { etatReglement, montantPourNature, totalDuClient } = await import("../services/payment/reglement.js");
const { validerChoix, figerModalites, modalitesPourReservation, resumeModalites } = await import("../services/payment/modalites.js");
const { calculerReglement } = await import("../services/payment/devises.js");
const { calculerRemboursement, casAnnulation, proposerRemboursement } = await import("../services/payment/annulation.js");
const { default: Payment } = await import("../models/Payment.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: PricingConfig } = await import("../models/PricingConfig.js");
const { default: ExchangeRate } = await import("../models/ExchangeRate.js");
const { default: EvenementPrestataire } = await import("../models/EvenementPrestataire.js");
const { DEFAULT_PRICING_CONFIG } = await import("../config/defaultPricingConfig.js");
const { createUser, createVehicleDoc, makeTestPartnerBusiness } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

beforeEach(async () => {
  await Payment.createIndexes();
  await EvenementPrestataire.createIndexes();
  waveProvider.isConfigured.mockReturnValue(false);
});

const POLITIQUE = {
  code: "souple", libelle: "Souple", client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }, { heuresAvantDebutMin: 0, remboursementPct: 50 }],
  partenaire: 100, vitauto: 100, indisponibilite: 100, prestationCommencee: 0, soldeImpaye: null, fraisServiceRemboursables: true, actif: true,
};
async function configAvecBornes(extra = {}) {
  await PricingConfig.deleteMany({});
  await PricingConfig.create({
    ...DEFAULT_PRICING_CONFIG, key: "global",
    modalitesPaiement: { acomptesAutorises: true },
    politiquesAnnulation: { modeles: [POLITIQUE] },
    ...extra,
  });
}

async function reservation({ montantTotal = 200, modalites = null, startInHours = 24 * 10, currency = null } = {}) {
  const client = await createUser({ role: "client" });
  const owner = await createUser({ role: "partenaire" });
  const vehicle = await createVehicleDoc({ owner: owner._id, currency, country: "MA" });
  const booking = await Booking.create({
    type: "location", client: client._id, vehicle: vehicle._id,
    clientInfo: { firstName: "Jean", lastName: "Client", email: "jean@example.test", passportNumber: "P1234567" },
    montantTotal, devise: "USD", commissionAmount: montantTotal * 0.1,
    location: { startDate: new Date(Date.now() + startInHours * 3_600_000), endDate: new Date(Date.now() + (startInHours + 48) * 3_600_000), days: 2 },
    ...(modalites ? { modalitesPaiement: modalites } : {}),
  });
  return { client, owner, vehicle, booking };
}

const ACOMPTE_30 = { mode: "acompte", acomptePct: 30, acompteMontant: 60, echeanceSolde: "au_debut", source: "partenaire", figeLe: new Date(), politiqueAnnulation: POLITIQUE };

async function payer(client, booking, body = {}) {
  const { req, res } = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "card", ...body } });
  await initiatePayment(req, res);
  return res;
}
async function simulerSucces(client, paymentId) {
  const { req, res } = mockReqRes({ user: client, params: { id: paymentId.toString() }, body: { outcome: "success" } });
  await simulatePayment(req, res);
  return res;
}

describe("Lot 1 — reste à payer calculé, acompte puis solde", () => {
  it("montantPourNature : acompte d'abord, intégral seulement avant tout règlement, solde après l'acompte", () => {
    const etat = { reste: 200, encaisse: 0, mode: "acompte", acompteDu: 60, acompteRegle: false };
    expect(montantPourNature(etat, "acompte").montant).toBe(60);
    expect(montantPourNature(etat, "integral").montant).toBe(200);
    expect(montantPourNature(etat, "solde").erreur).toBeTruthy();
    const apres = { reste: 140, encaisse: 60, mode: "acompte", acompteDu: 60, acompteRegle: true };
    expect(montantPourNature(apres, "solde").montant).toBe(140);
    expect(montantPourNature(apres, "integral").erreur).toBeTruthy();
    expect(montantPourNature(apres, "acompte").erreur).toBeTruthy();
  });

  it("un acompte confirmé ne rend pas la réservation « payée » ; le solde, si", async () => {
    const { client, booking } = await reservation({ modalites: ACOMPTE_30 });
    const r1 = await payer(client, booking);
    expect(r1.body.nature).toBe("acompte");
    expect((await Payment.findById(r1.body.paymentId)).amount).toBe(60);
    await simulerSucces(client, r1.body.paymentId);

    let b = await Booking.findById(booking._id);
    expect(b.isPaid).toBe(false);
    expect(b.acompteRegleLe).toBeTruthy();
    expect((await etatReglement(b)).reste).toBe(140);

    const r2 = await payer(client, booking);
    expect(r2.body.nature).toBe("solde");
    expect((await Payment.findById(r2.body.paymentId)).amount).toBe(140);
    await simulerSucces(client, r2.body.paymentId);
    b = await Booking.findById(booking._id);
    expect(b.isPaid).toBe(true);
    expect((await etatReglement(b)).reste).toBe(0);
  });

  it("le client peut tout régler d'un coup avant l'acompte ; l'autre tentative en attente est abandonnée", async () => {
    const { client, booking } = await reservation({ modalites: ACOMPTE_30 });
    const r1 = await payer(client, booking);
    const r2 = await payer(client, booking, { nature: "integral" });
    expect((await Payment.findById(r2.body.paymentId)).amount).toBe(200);
    expect((await Payment.findById(r1.body.paymentId)).status).toBe("expired");
  });

  it("refuse une nature impossible (solde avant l'acompte)", async () => {
    const { client, booking } = await reservation({ modalites: ACOMPTE_30 });
    const res = await payer(client, booking, { nature: "solde" });
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.body.code).toBe("NATURE_INVALIDE");
  });

  it("GET /payments/booking/:id renvoie le reste à payer et l'historique", async () => {
    const { client, booking } = await reservation({ modalites: ACOMPTE_30 });
    const r1 = await payer(client, booking);
    await simulerSucces(client, r1.body.paymentId);
    const { req, res } = mockReqRes({ user: client, params: { bookingId: booking._id.toString() } });
    await getBookingPayment(req, res);
    expect(res.body.reglement.reste).toBe(140);
    expect(res.body.reglement.natureSuivante).toBe("solde");
    expect(res.body.paiements).toHaveLength(1);
    expect(res.body.modalites[0]).toMatch(/Acompte de 30 %/);
  });

  it("frais de service client actifs : ajoutés au total dû, jamais retirés au partenaire", async () => {
    await PricingConfig.deleteMany({});
    await PricingConfig.create({ ...DEFAULT_PRICING_CONFIG, key: "global", serviceFee: { actif: true, minUSD: 1, percent: 0.005, maxUSD: 25 } });
    const { booking } = await reservation();
    booking.fraisService = 1;
    expect(await totalDuClient(booking)).toBe(201);
  });
});

describe("Lot 2 — modalités choisies librement par le partenaire (aucune limite VIT AUTO, 05/12)", () => {
  it("acomptes fermés par l'exploitant : l'acompte est refusé, le paiement intégral reste possible", () => {
    const r = validerChoix("location", { mode: "acompte", acomptePct: 30, echeanceSolde: "au_debut" }, DEFAULT_PRICING_CONFIG);
    expect(r.erreurs[0]).toMatch(/pas encore ouvert les acomptes/);
    expect(validerChoix("location", { mode: "integral" }, DEFAULT_PRICING_CONFIG).erreurs).toHaveLength(0);
  });

  it("acomptes ouverts : tout pourcentage de 1 à 99 et tout moment du solde, sans limite par service", async () => {
    await configAvecBornes();
    const config = (await PricingConfig.findOne({ key: "global" }).lean());
    for (const service of ["location", "chauffeur", "activite", "piece"]) {
      for (const [pct, ech] of [[1, "avant_debut"], [30, "au_debut"], [99, "a_la_fin"]]) {
        expect(validerChoix(service, { mode: "acompte", acomptePct: pct, echeanceSolde: ech, joursAvantDebut: 45 }, config).erreurs).toEqual([]);
      }
    }
    expect(validerChoix("location", { mode: "acompte", acomptePct: 100, echeanceSolde: "au_debut" }, config).erreurs[0]).toMatch(/entre 1 et 99/);
    expect(validerChoix("location", { mode: "acompte", acomptePct: 0, echeanceSolde: "au_debut" }, config).erreurs[0]).toMatch(/entre 1 et 99/);
    expect(validerChoix("location", { mode: "acompte", acomptePct: 30, echeanceSolde: "" }, config).erreurs[0]).toMatch(/moment du solde/);
    expect(validerChoix("location", { mode: "acompte", acomptePct: 30, echeanceSolde: "avant_debut", joursAvantDebut: -1 }, config).erreurs[0]).toMatch(/jours avant le début/);
    expect(validerChoix("location", { mode: "integral", politiqueAnnulation: "inconnue" }, config).erreurs[0]).toMatch(/Politique/);
  });

  it("le choix est figé sur la réservation (montant d'acompte, politique copiée en entier)", async () => {
    await configAvecBornes();
    const config = await PricingConfig.findOne({ key: "global" }).lean();
    const m = figerModalites({ type: "location", business: { modalitesPaiement: { location: { mode: "acompte", acomptePct: 20, echeanceSolde: "avant_debut", joursAvantDebut: 3, politiqueAnnulation: "souple" } } }, montantTotal: 200, config });
    expect(m).toMatchObject({ mode: "acompte", acomptePct: 20, acompteMontant: 40, echeanceSolde: "avant_debut", joursAvantDebut: 3, source: "partenaire" });
    expect(m.politiqueAnnulation.client).toHaveLength(2);
    expect(resumeModalites(m)[0]).toMatch(/au plus tard 3 jour/);
  });

  it("aucun plancher en montant ; acomptes refermés depuis le choix → paiement intégral", async () => {
    await configAvecBornes();
    const config = await PricingConfig.findOne({ key: "global" }).lean();
    expect(figerModalites({ type: "location", business: { modalitesPaiement: { location: { mode: "acompte", acomptePct: 10, echeanceSolde: "au_debut" } } }, montantTotal: 20, config }).acompteMontant).toBe(2);
    expect(figerModalites({ type: "location", business: { modalitesPaiement: { location: { mode: "acompte", acomptePct: 90, echeanceSolde: "au_debut" } } }, montantTotal: 200, config }).acompteMontant).toBe(180);
    const ferme = { ...config, modalitesPaiement: { acomptesAutorises: false } };
    expect(figerModalites({ type: "location", business: { modalitesPaiement: { location: { mode: "acompte", acomptePct: 90, echeanceSolde: "au_debut" } } }, montantTotal: 200, config: ferme }).mode).toBe("integral");
  });

  it("modalitesPourReservation lit l'entité par défaut du partenaire ; la route partenaire revalide le choix", async () => {
    await configAvecBornes();
    const owner = await createUser({ role: "partenaire" });
    const business = await makeTestPartnerBusiness(owner._id, { country: "MA" });
    const ko = mockReqRes({ user: owner, params: { id: business._id.toString() }, body: { service: "location", choix: { mode: "acompte", acomptePct: 120, echeanceSolde: "au_debut" } } });
    await updateModalitesPaiement(ko.req, ko.res);
    expect(ko.res.status).toHaveBeenCalledWith(400);
    const ok = mockReqRes({ user: owner, params: { id: business._id.toString() }, body: { service: "location", choix: { mode: "acompte", acomptePct: 70, echeanceSolde: "au_debut", politiqueAnnulation: "souple" } } });
    await updateModalitesPaiement(ok.req, ok.res);
    expect(ok.res.status).not.toHaveBeenCalledWith(400);
    const m = await modalitesPourReservation({ type: "location", annonce: { business: null }, ownerId: owner._id, montantTotal: 100 });
    expect(m).toMatchObject({ mode: "acompte", acomptePct: 70, acompteMontant: 70 });
    expect(m.politiqueAnnulation.code).toBe("souple");
  });
});

describe("Lot 3 — devise de l'annonce, conversion affichée et acceptée", () => {
  beforeEach(async () => {
    await ExchangeRate.create({ code: "MAD", name: "Dirham", symbol: "DH", rateFromUSD: 10 });
    await ExchangeRate.create({ code: "XOF", name: "Franc CFA", symbol: "F", rateFromUSD: 600 });
  });

  it("prestataire qui prend la devise de l'annonce : aucune conversion, taux et source tracés", async () => {
    const r = await calculerReglement({ montantUSD: 20, deviseTransaction: "MAD", capacites: { devises: ["MAD", "USD"] } });
    expect(r.transaction).toEqual({ montant: 200, devise: "MAD" });
    expect(r.reglement).toMatchObject({ montant: 200, devise: "MAD", conversion: false, taux: 10 });
    expect(r.reglement.source).toBeTruthy();
  });

  it("prestataire qui ne la prend pas : montant converti, conversion signalée, frais non communiqués dits", async () => {
    const r = await calculerReglement({ montantUSD: 20, deviseTransaction: "MAD", capacites: { devises: ["XOF"] } });
    expect(r.reglement).toMatchObject({ montant: 12000, devise: "XOF", conversion: true, taux: 600 });
    expect(r.reglement.fraisConversion).toMatch(/non communiqués/);
  });

  it("devise sans taux actif : paiement refusé plutôt qu'un taux deviné", async () => {
    await expect(calculerReglement({ montantUSD: 20, deviseTransaction: "EUR", capacites: null })).rejects.toThrow(/Aucun taux/);
  });

  it("le paiement ne part pas tant que le client n'a pas accepté le montant converti", async () => {
    waveProvider.isConfigured.mockReturnValue(true);
    const { client, booking } = await reservation({ montantTotal: 20, currency: "MAD" });

    const d = mockReqRes({ user: client, body: { bookingId: booking._id.toString(), method: "wave" } });
    await devisPaiement(d.req, d.res);
    expect(d.res.body.devis.transaction).toEqual({ montant: 200, devise: "MAD" });
    expect(d.res.body.devis.reglement).toMatchObject({ montant: 12000, devise: "XOF", conversion: true });
    expect(await Payment.countDocuments({ booking: booking._id })).toBe(0);

    const refus = await payer(client, booking, { method: "wave" });
    expect(refus.status).toHaveBeenCalledWith(409);
    expect(refus.body.code).toBe("CONVERSION_A_ACCEPTER");
    expect(await Payment.countDocuments({ booking: booking._id })).toBe(0);

    const ok = await payer(client, booking, { method: "wave", accepteConversion: true, montantAccepte: 12000, deviseAcceptee: "XOF" });
    const p = await Payment.findById(ok.body.paymentId);
    expect(p.reglement).toMatchObject({ montant: 12000, devise: "XOF", conversion: true, taux: 600 });
    expect(p.reglement.accepteLe).toBeTruthy();
    expect(p.transaction.devise).toBe("MAD");
    expect(waveProvider.createCheckout).toHaveBeenCalled();
  });

  it("table d'activation par pays : un prestataire non listé pour le pays de l'annonce est refusé", async () => {
    waveProvider.isConfigured.mockReturnValue(true);
    await PricingConfig.deleteMany({});
    await PricingConfig.create({ ...DEFAULT_PRICING_CONFIG, key: "global", activationPaiement: { parPays: { MA: ["charipay"] } } });
    const { client, booking } = await reservation({ montantTotal: 20, currency: "MAD" });
    const res = await payer(client, booking, { method: "wave", accepteConversion: true, montantAccepte: 12000, deviseAcceptee: "XOF" });
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.body.code).toBe("PAIEMENT_NON_ACTIVE_PAYS");
  });
});

describe("Lot 6 — ventilation et frais du prestataire", () => {
  it("chaque paiement garde sa ventilation ; les frais du prestataire sont à part, à la charge de VIT GLOBAL", async () => {
    const { client, booking } = await reservation({ modalites: ACOMPTE_30 });
    const r = await payer(client, booking);
    const p = await Payment.findById(r.body.paymentId);
    expect(p.ventilation).toMatchObject({ commissionVitAuto: 6, partPartenaire: 54, fraisServiceClient: 0 });
    await simulerSucces(client, p._id);

    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ user: admin, params: { id: p._id.toString() }, body: { montant: 1.8, devise: "usd" } });
    await enregistrerFraisPrestataire(req, res);
    const apres = await Payment.findById(p._id);
    expect(apres.fraisPrestataire).toMatchObject({ montant: 1.8, devise: "USD", chargeDe: "vit_global" });
    expect(apres.amount).toBe(60);
    expect(apres.ventilation.partPartenaire).toBe(54);
  });
});

describe("Lot 8 — annulation, calcul, exécution", () => {
  it("cas d'annulation selon qui annule, le motif et l'état de la prestation", () => {
    const b = { location: { startDate: new Date(Date.now() + 3_600_000) } };
    expect(casAnnulation({ booking: b, par: "client", statutAvant: "confirmed" })).toBe("client");
    expect(casAnnulation({ booking: b, par: "client", statutAvant: "in_progress" })).toBe("prestation_commencee");
    expect(casAnnulation({ booking: b, par: "partenaire", motif: "vehicule_indisponible" })).toBe("indisponibilite");
    expect(casAnnulation({ booking: b, par: "partenaire", motif: "solde_non_regle" })).toBe("solde_impaye");
    expect(casAnnulation({ booking: b, par: "admin" })).toBe("vitauto");
  });

  it("calcule d'après la politique acceptée : palier client, cas non prévu → à décider, sans politique → à décider", async () => {
    const tot = await reservation({ modalites: ACOMPTE_30, startInHours: 24 * 5 });
    await Payment.create({ booking: tot.booking._id, amount: 60, nature: "acompte", method: "card", status: "completed" });
    let p = await calculerRemboursement({ booking: tot.booking, cas: "client" });
    expect(p).toMatchObject({ montant: 60, pct: 100, aDecider: false });

    const tard = await reservation({ modalites: ACOMPTE_30, startInHours: 5 });
    await Payment.create({ booking: tard.booking._id, amount: 60, nature: "acompte", method: "card", status: "completed" });
    expect((await calculerRemboursement({ booking: tard.booking, cas: "client" })).montant).toBe(30);
    expect((await calculerRemboursement({ booking: tard.booking, cas: "solde_impaye" })).aDecider).toBe(true);

    const sans = await reservation();
    await Payment.create({ booking: sans.booking._id, amount: 200, method: "card", status: "completed" });
    p = await calculerRemboursement({ booking: sans.booking, cas: "client" });
    expect(p).toMatchObject({ montant: null, aDecider: true });
  });

  it("l'annulation enregistre une proposition sans rien rembourser ; l'admin l'exécute sur acompte et solde", async () => {
    const { booking } = await reservation({ modalites: ACOMPTE_30, startInHours: 24 * 5 });
    const acompte = await Payment.create({ booking: booking._id, amount: 60, nature: "acompte", method: "cash", status: "completed", createdAt: new Date(Date.now() - 2000) });
    const solde = await Payment.create({ booking: booking._id, amount: 140, nature: "solde", method: "cash", status: "completed" });

    await proposerRemboursement(booking, { par: "partenaire", motif: "erreur_annonce", statutAvant: "confirmed" });
    let b = await Booking.findById(booking._id);
    expect(b.remboursementPropose).toMatchObject({ montant: 200, pct: 100, cas: "partenaire", aDecider: false });
    expect((await Payment.findById(acompte._id)).refundedAmount).toBe(0);

    const admin = await createUser({ role: "admin" });
    const sansPreuve = mockReqRes({ user: admin, params: { bookingId: booking._id.toString() }, body: {} });
    await rembourserReservationAdmin(sansPreuve.req, sansPreuve.res);
    expect(sansPreuve.res.status).toHaveBeenCalledWith(409);

    const { req, res } = mockReqRes({ user: admin, params: { bookingId: booking._id.toString() }, body: { preuve: { reference: "VIR-2026-001" } } });
    await rembourserReservationAdmin(req, res);
    expect(res.body.ok).toBe(true);
    expect((await Payment.findById(solde._id)).status).toBe("refunded");
    expect((await Payment.findById(acompte._id)).status).toBe("refunded");
    b = await Booking.findById(booking._id);
    expect(b.remboursementPropose.executeLe).toBeTruthy();
  });

  it("refuse de rembourser plus que ce qui a été réglé", async () => {
    const { booking } = await reservation();
    await Payment.create({ booking: booking._id, amount: 50, method: "cash", status: "completed" });
    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ user: admin, params: { bookingId: booking._id.toString() }, body: { montant: 80, preuve: { reference: "X" } } });
    await rembourserReservationAdmin(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.body.message).toMatch(/Au plus 50/);
  });

  // Remboursement dans la devise de la transaction (exploitant, 2026-12-03) :
  // l'équipe saisit des DH, le client est remboursé exactement de ce montant.
  it("rembourse un montant saisi en DH, au taux de l'encaissement, sans écart d'arrondi", async () => {
    const { booking } = await reservation();
    const reglement = { montant: 1983.48, devise: "MAD", taux: 9.9174, source: "test" };
    const p = await Payment.create({ booking: booking._id, amount: 200, method: "cash", status: "completed", reglement, transaction: { montant: 1983.48, devise: "MAD" } });
    const admin = await createUser({ role: "admin" });

    let r = mockReqRes({ user: admin, params: { bookingId: booking._id.toString() }, body: { montant: 2500, devise: "MAD", preuve: { reference: "X" } } });
    await rembourserReservationAdmin(r.req, r.res);
    expect(r.res.status).toHaveBeenCalledWith(409);
    expect(r.res.body.message).toMatch(/Au plus 1 983 DH/);

    r = mockReqRes({ user: admin, params: { bookingId: booking._id.toString() }, body: { montant: 500, devise: "EUR", preuve: { reference: "X" } } });
    await rembourserReservationAdmin(r.req, r.res);
    expect(r.res.status).toHaveBeenCalledWith(409);

    r = mockReqRes({ user: admin, params: { bookingId: booking._id.toString() }, body: { montant: 500, devise: "MAD", preuve: { reference: "VIR-DH-1" } } });
    await rembourserReservationAdmin(r.req, r.res);
    expect(r.res.body.ok).toBe(true);
    const apres = await Payment.findById(p._id);
    expect(apres.status).toBe("partially_refunded");
    expect(apres.refundedAmount).toBeCloseTo(500 / 9.9174, 2);
    const { default: Notification } = await import("../models/Notification.js");
    const notif = await Notification.findOne({ type: "refund_processed" }).sort({ createdAt: -1 }).lean();
    expect(notif.message).toContain("500 DH");
  });
});
