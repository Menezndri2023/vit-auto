import { describe, it, expect, beforeEach } from "vitest";

// Paiement, lot 7 (2026-11-28) : réglages de paiement saisis par l'exploitant
// (contrôle d'ensemble, erreurs lisibles), file des remboursements proposés et
// décision de l'équipe, reçu de chaque paiement (acompte, solde, intégral).
// Aucun appel réseau : remboursements manuels avec référence.

const { updatePricingSection } = await import("../controllers/businessConfigController.js");
const { listerRemboursementsProposes, classerRemboursementAdmin, rembourserReservationAdmin, recuDuPaiement } = await import("../controllers/paymentController.js");
const { validerSectionPaiement } = await import("../services/payment/configPaiement.js");
const { generateReceiptPDFBuffer } = await import("../utils/pdfGenerator.js");
const { paymentReceiptTemplate } = await import("../services/communication/templates/email/Booking.js");
const { default: PricingConfig } = await import("../models/PricingConfig.js");
const { default: PartnerBusiness } = await import("../models/PartnerBusiness.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: Payment } = await import("../models/Payment.js");
const { DEFAULT_PRICING_CONFIG } = await import("../config/defaultPricingConfig.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

beforeEach(async () => {
  await Payment.createIndexes();
  await PricingConfig.deleteMany({});
  await PricingConfig.create({ ...DEFAULT_PRICING_CONFIG, key: "global" });
});

async function patcher(section, body) {
  const admin = await createUser({ role: "admin" });
  const { req, res } = mockReqRes({ user: admin, params: { section }, body });
  await updatePricingSection(req, res);
  return res;
}

const POLITIQUE = { code: "souple", libelle: "Souple", client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }], partenaire: 100 };

describe("Réglages de paiement saisis par l'exploitant", () => {
  it("bornes d'acompte : un champ vide reste non fixé, minimum > maximum refusé avec un message lisible", async () => {
    let res = await patcher("modalitesPaiement", { acomptesAutorises: true, parService: { location: { acompteMinPct: "60", acompteMaxPct: "30", echeancesSolde: ["au_debut"] } } });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.message).toMatch(/Location : l'acompte minimal dépasse/);

    res = await patcher("modalitesPaiement", { acomptesAutorises: true, parService: { location: { acompteMinPct: "20", acompteMaxPct: "" } } });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.message).toMatch(/à la fois/);

    res = await patcher("modalitesPaiement", { acomptesAutorises: true, parService: { location: { acompteMinPct: "20", acompteMaxPct: "40", acompteMinUSD: "", echeancesSolde: ["au_debut", "au_debut"], joursAvantDebutMax: "" } } });
    expect(res.status).not.toHaveBeenCalledWith(400);
    const c = await PricingConfig.findOne({ key: "global" }).lean();
    expect(c.modalitesPaiement.acomptesAutorises).toBe(true);
    expect(c.modalitesPaiement.parService.location).toMatchObject({ acompteMinPct: 20, acompteMaxPct: 40, acompteMinUSD: null, echeancesSolde: ["au_debut"], joursAvantDebutMax: null });
    // Services non saisis : rien d'inventé.
    expect(c.modalitesPaiement.parService.chauffeur.acompteMinPct).toBeNull();
  });

  it("une borne posée exige au moins un moment pour le solde", async () => {
    const r = await validerSectionPaiement("modalitesPaiement", { parService: { piece: { acompteMinPct: 10, acompteMaxPct: 30 } } });
    expect(r.erreurs.join(" ")).toMatch(/Pièces : indiquez au moins un moment/);
  });

  it("politiques : code requis, doublons refusés, paliers triés, cas vide = à décider (null)", async () => {
    let res = await patcher("politiquesAnnulation", { modeles: [{ code: "x y", libelle: "" }] });
    expect(res.status).toHaveBeenCalledWith(400);
    res = await patcher("politiquesAnnulation", { modeles: [POLITIQUE, { ...POLITIQUE, libelle: "Autre" }] });
    expect(res.body.message).toMatch(/en double : souple/);

    res = await patcher("politiquesAnnulation", { modeles: [{ code: "stricte", libelle: "Stricte", client: [{ heuresAvantDebutMin: "24", remboursementPct: "50" }, { heuresAvantDebutMin: "", remboursementPct: "" }, { heuresAvantDebutMin: "168", remboursementPct: "100" }], partenaire: "100", vitauto: "", fraisServiceRemboursables: null }] });
    expect(res.status).not.toHaveBeenCalledWith(400);
    const m = (await PricingConfig.findOne({ key: "global" }).lean()).politiquesAnnulation.modeles[0];
    expect(m.client).toEqual([{ heuresAvantDebutMin: 168, remboursementPct: 100 }, { heuresAvantDebutMin: 24, remboursementPct: 50 }]);
    expect(m).toMatchObject({ partenaire: 100, vitauto: null, indisponibilite: null, fraisServiceRemboursables: null, actif: true });
  });

  it("une politique choisie par un partenaire ne peut pas être supprimée, seulement désactivée", async () => {
    await patcher("politiquesAnnulation", { modeles: [POLITIQUE] });
    const owner = await createUser({ role: "partenaire" });
    await PartnerBusiness.create({ owner: owner._id, companyName: "Loc", country: "MA", ville: "Rabat", modalitesPaiement: { location: { mode: "integral", politiqueAnnulation: "souple" } } });

    let res = await patcher("politiquesAnnulation", { modeles: [] });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.message).toMatch(/à désactiver plutôt qu'à supprimer : souple/);

    res = await patcher("politiquesAnnulation", { modeles: [{ ...POLITIQUE, actif: false }] });
    expect(res.status).not.toHaveBeenCalledWith(400);
  });

  it("activation par pays : code pays et prestataires contrôlés", async () => {
    let res = await patcher("activationPaiement", { parPays: { Maroc: ["stripe"] } });
    expect(res.body.message).toMatch(/Code pays invalide/);
    res = await patcher("activationPaiement", { parPays: { ma: ["stripe", "inconnu"] } });
    expect(res.body.message).toMatch(/MA : prestataire inconnu \(inconnu\)/);
    res = await patcher("activationPaiement", { parPays: { ma: ["charipay"], sn: [] } });
    expect(res.status).not.toHaveBeenCalledWith(400);
    const c = await PricingConfig.findOne({ key: "global" }).lean();
    expect(c.activationPaiement.parPays).toEqual({ MA: ["charipay"], SN: [] });
  });

  it("une valeur refusée par le schéma donne un 400, pas une erreur serveur", async () => {
    const res = await patcher("boostsMAD", { "24h": -5, "7d": 1, "30d": 1, international: 1 });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.message).toMatch(/Valeur refusée/);
  });
});

async function reservationAnnulee({ regle = 200, propose = 120, aDecider = false } = {}) {
  const client = await createUser({ role: "client" });
  const owner = await createUser({ role: "partenaire" });
  const vehicle = await createVehicleDoc({ owner: owner._id, country: "MA" });
  const booking = await Booking.create({
    type: "location", client: client._id, vehicle: vehicle._id, status: "cancelled", cancelledAt: new Date(), cancelledBy: "client",
    clientInfo: { firstName: "Jean", lastName: "Client", email: "jean@example.test", passportNumber: "P1234567" },
    montantTotal: 200, devise: "USD",
    remboursementPropose: { montant: aDecider ? null : propose, regle, pct: aDecider ? null : 60, cas: "client", explication: "test", aDecider, calculeLe: new Date(), executeLe: null },
  });
  const acompte = await Payment.create({ booking: booking._id, amount: 60, nature: "acompte", method: "cash", status: "completed", createdAt: new Date(Date.now() - 5000) });
  const solde = await Payment.create({ booking: booking._id, amount: 140, nature: "solde", method: "cash", status: "completed" });
  return { booking, acompte, solde };
}

describe("Remboursements proposés : file et décision de l'équipe", () => {
  it("liste les propositions à décider, puis les décisions, avec qui a décidé", async () => {
    const a = await reservationAnnulee();
    const admin = await createUser({ role: "admin", firstName: "Awa", lastName: "Finance" });
    let { req, res } = mockReqRes({ user: admin, query: {} });
    await listerRemboursementsProposes(req, res);
    expect(res.body.remboursements.map((b) => String(b._id))).toEqual([String(a.booking._id)]);

    ({ req, res } = mockReqRes({ user: admin, params: { bookingId: String(a.booking._id) }, body: { montant: 120, reason: "Barème souple", preuve: { reference: "VIR-77" } } }));
    await rembourserReservationAdmin(req, res);
    expect(res.body.ok).toBe(true);

    ({ req, res } = mockReqRes({ user: admin, query: {} }));
    await listerRemboursementsProposes(req, res);
    expect(res.body.remboursements).toHaveLength(0);
    ({ req, res } = mockReqRes({ user: admin, query: { etat: "decides" } }));
    await listerRemboursementsProposes(req, res);
    const p = res.body.remboursements[0].remboursementPropose;
    expect(p).toMatchObject({ decision: "rembourse", montantExecute: 120, motifDecision: "Barème souple" });
    expect(p.decidePar).toMatchObject({ firstName: "Awa" });
  });

  it("une décision prise ne s'exécute pas une seconde fois", async () => {
    const { booking, solde } = await reservationAnnulee();
    const admin = await createUser({ role: "admin" });
    const corps = { montant: 120, preuve: { reference: "VIR-1" } };
    let { req, res } = mockReqRes({ user: admin, params: { bookingId: String(booking._id) }, body: corps });
    await rembourserReservationAdmin(req, res);
    expect(res.body.ok).toBe(true);
    ({ req, res } = mockReqRes({ user: admin, params: { bookingId: String(booking._id) }, body: corps }));
    await rembourserReservationAdmin(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.body.message).toMatch(/déjà prise/);
    expect((await Payment.findById(solde._id)).refundedAmount).toBe(120);
  });

  it("classer sans remboursement exige un motif et ne touche à aucun paiement", async () => {
    const { booking, acompte } = await reservationAnnulee({ aDecider: true });
    const admin = await createUser({ role: "admin" });
    let { req, res } = mockReqRes({ user: admin, params: { bookingId: String(booking._id) }, body: { motif: "" } });
    await classerRemboursementAdmin(req, res);
    expect(res.status).toHaveBeenCalledWith(409);

    ({ req, res } = mockReqRes({ user: admin, params: { bookingId: String(booking._id) }, body: { motif: "Prestation consommée, accord du client" } }));
    await classerRemboursementAdmin(req, res);
    expect(res.body.ok).toBe(true);
    const b = await Booking.findById(booking._id).lean();
    expect(b.remboursementPropose).toMatchObject({ decision: "aucun", motifDecision: "Prestation consommée, accord du client" });
    expect(b.remboursementPropose.executeLe).toBeTruthy();
    expect((await Payment.findById(acompte._id)).refundedAmount).toBe(0);

    ({ req, res } = mockReqRes({ user: admin, params: { bookingId: String(booking._id) }, body: { motif: "Encore une fois" } }));
    await classerRemboursementAdmin(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
  });
});

describe("Reçu de chaque paiement", () => {
  const etat = { totalDu: 200, regle: 60, reste: 140 };

  it("acompte converti : montant réglé et situation dans la devise encaissée, au taux enregistré", () => {
    const payment = { _id: "6650f0a1b2c3d4e5f6a7b8c9", nature: "acompte", amount: 60, devise: "USD", method: "card",
      reglement: { montant: 600, devise: "MAD", taux: 10, source: "BAM", conversion: true }, transaction: { montant: 60, devise: "USD" } };
    const r = recuDuPaiement(payment, etat);
    expect(r).toMatchObject({ nature: "acompte", montant: 600, devise: "MAD", totalDu: 2000, dejaRegle: 600, reste: 1400, referencePaiement: "F6A7B8C9" });
    expect(r.conversion).toMatchObject({ taux: 10, source: "BAM", deviseTransaction: "USD" });
  });

  it("sans montant de règlement : devise interne du paiement, aucune conversion annoncée", () => {
    const r = recuDuPaiement({ _id: "6650f0a1b2c3d4e5f6a7b8c9", nature: "integral", amount: 200, devise: "XOF", method: "wave" }, { totalDu: 200, regle: 200, reste: 0 });
    expect(r).toMatchObject({ montant: 200, devise: "XOF", reste: 0, conversion: null });
  });

  it("le PDF et l'e-mail d'un acompte disent « acompte » et le reste à payer", async () => {
    const recu = { nature: "acompte", montant: 600, devise: "MAD", totalDu: 2000, dejaRegle: 600, reste: 1400, methode: "card", date: new Date(), referencePaiement: "ABC12345", conversion: null };
    const buffer = await generateReceiptPDFBuffer({ reference: "VA-LOC-1", type: "location", clientInfo: { firstName: "Jean" }, montantTotal: 200, devise: "USD", recuPaiement: recu });
    expect(buffer.length).toBeGreaterThan(1000);
    const html = paymentReceiptTemplate({ firstName: "Jean", vehicleName: "Clio", booking: { reference: "VA-LOC-1" }, recu });
    expect(html).toMatch(/Acompte confirmé/);
    expect(html).toMatch(/Reste à payer/);
    expect(html).toMatch(/1[\s\u202f\u00a0]400 MAD/);
    expect(html).toMatch(/Solde à venir/);
  });
});
