import { describe, it, expect, vi, beforeEach } from "vitest";

// Paiement, lot 9 (préparation, 2026-11-28) : parcours complet en bac à sable,
// de bout en bout, à travers les points d'entrée réels — l'exploitant fixe les
// bornes et une politique, le partenaire choisit ses modalités, la réservation
// les fige, le client règle l'acompte puis le solde (un reçu à chaque fois),
// le partenaire annule, la proposition de remboursement suit la politique
// acceptée, la finance l'exécute. Prestataire simulé : aucun argent réel.
// Ce test devra être rejoué avec ChariPay en bac à sable (lot 4).

const { updatePricingSection } = await import("../controllers/businessConfigController.js");
const { updateModalitesPaiement } = await import("../controllers/partnerBusinessController.js");
const { initiatePayment, simulatePayment, listerRemboursementsProposes, rembourserReservationAdmin } = await import("../controllers/paymentController.js");
const { modalitesPourReservation } = await import("../services/payment/modalites.js");
const { proposerRemboursement } = await import("../services/payment/annulation.js");
const { dispatch } = await import("../queue/index.js");
const { default: Payment } = await import("../models/Payment.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: PricingConfig } = await import("../models/PricingConfig.js");
const { default: PartnerBusiness } = await import("../models/PartnerBusiness.js");
const { default: EvenementPrestataire } = await import("../models/EvenementPrestataire.js");
const { DEFAULT_PRICING_CONFIG } = await import("../config/defaultPricingConfig.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

beforeEach(async () => {
  await Payment.createIndexes();
  await EvenementPrestataire.createIndexes();
  await PricingConfig.deleteMany({});
  await PricingConfig.create({ ...DEFAULT_PRICING_CONFIG, key: "global" });
});

async function appeler(fn, { user, params = {}, body = {}, query = {} }) {
  const { req, res } = mockReqRes({ user, params, body, query });
  await fn(req, res);
  return res;
}

describe("Parcours de paiement complet, bac à sable", () => {
  it("bornes → choix du partenaire → acompte → solde → annulation → proposition → remboursement", async () => {
    const recus = vi.spyOn(dispatch, "transactionReceiptReady").mockResolvedValue(undefined);
    const admin = await createUser({ role: "admin" });
    const partenaire = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client" });

    // 1. L'exploitant fixe les bornes et publie une politique.
    let res = await appeler(updatePricingSection, { user: admin, params: { section: "modalitesPaiement" }, body: { acomptesAutorises: true, parService: { location: { acompteMinPct: 20, acompteMaxPct: 50, echeancesSolde: ["au_debut"] } } } });
    expect(res.status).not.toHaveBeenCalledWith(400);
    res = await appeler(updatePricingSection, { user: admin, params: { section: "politiquesAnnulation" }, body: { modeles: [{ code: "souple", libelle: "Souple", client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }], partenaire: 100, indisponibilite: 100, fraisServiceRemboursables: true }] } });
    expect(res.status).not.toHaveBeenCalledWith(400);

    // 2. Le partenaire choisit ses modalités ; hors bornes, refus.
    const entreprise = await PartnerBusiness.create({ owner: partenaire._id, companyName: "Loc Rabat", country: "MA", ville: "Rabat", isDefault: true });
    res = await appeler(updateModalitesPaiement, { user: partenaire, params: { id: String(entreprise._id) }, body: { service: "location", choix: { mode: "acompte", acomptePct: 70, echeanceSolde: "au_debut" } } });
    expect(res.status).toHaveBeenCalledWith(400);
    res = await appeler(updateModalitesPaiement, { user: partenaire, params: { id: String(entreprise._id) }, body: { service: "location", choix: { mode: "acompte", acomptePct: 30, echeanceSolde: "au_debut", politiqueAnnulation: "souple" } } });
    expect(res.status).not.toHaveBeenCalledWith(400);

    // 3. La réservation fige ce choix (ce que le client accepte).
    const vehicule = await createVehicleDoc({ owner: partenaire._id, business: entreprise._id, country: "MA" });
    const modalites = await modalitesPourReservation({ type: "location", annonce: vehicule, ownerId: partenaire._id, montantTotal: 200 });
    expect(modalites).toMatchObject({ mode: "acompte", acomptePct: 30, acompteMontant: 60, source: "partenaire" });
    expect(modalites.politiqueAnnulation.code).toBe("souple");
    const booking = await Booking.create({
      type: "location", client: client._id, vehicle: vehicule._id, status: "confirmed",
      clientInfo: { firstName: "Jean", lastName: "Client", email: "jean@example.test", passportNumber: "P1234567" },
      montantTotal: 200, devise: "USD", commissionAmount: 20,
      location: { startDate: new Date(Date.now() + 10 * 86_400_000), endDate: new Date(Date.now() + 12 * 86_400_000), days: 2 },
      modalitesPaiement: modalites,
    });

    // 4. Acompte : la réservation n'est pas « payée », reçu d'acompte.
    res = await appeler(initiatePayment, { user: client, body: { bookingId: String(booking._id), method: "card" } });
    expect(res.body).toMatchObject({ nature: "acompte" });
    await appeler(simulatePayment, { user: client, params: { id: String(res.body.paymentId) }, body: { outcome: "success" } });
    let b = await Booking.findById(booking._id);
    expect(b.isPaid).toBe(false);
    expect(recus).toHaveBeenCalledTimes(1);
    expect(recus.mock.calls[0][0].recuPaiement).toMatchObject({ nature: "acompte", montant: 60, reste: 140 });

    // 5. Solde : payée, second reçu.
    res = await appeler(initiatePayment, { user: client, body: { bookingId: String(booking._id), method: "card" } });
    expect(res.body).toMatchObject({ nature: "solde" });
    await appeler(simulatePayment, { user: client, params: { id: String(res.body.paymentId) }, body: { outcome: "success" } });
    b = await Booking.findById(booking._id);
    expect(b.isPaid).toBe(true);
    expect(recus).toHaveBeenCalledTimes(2);
    expect(recus.mock.calls[1][0].recuPaiement).toMatchObject({ nature: "solde", montant: 140, reste: 0 });

    // 6. Le partenaire annule (véhicule indisponible) : proposition, rien remboursé.
    await Booking.updateOne({ _id: booking._id }, { $set: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "partenaire", cancelReasonCode: "vehicule_indisponible" } });
    b = await Booking.findById(booking._id);
    await proposerRemboursement(b, { par: "partenaire", motif: "vehicule_indisponible", statutAvant: "confirmed" });
    b = await Booking.findById(booking._id).lean();
    expect(b.remboursementPropose).toMatchObject({ cas: "indisponibilite", montant: 200, pct: 100, aDecider: false, executeLe: null });
    const paiements = await Payment.find({ booking: booking._id }).lean();
    expect(paiements.every((p) => (p.refundedAmount || 0) === 0)).toBe(true);

    // 7. La finance la voit, l'exécute ; plus rien à décider ensuite.
    res = await appeler(listerRemboursementsProposes, { user: admin });
    expect(res.body.remboursements.map((x) => String(x._id))).toContain(String(booking._id));
    res = await appeler(rembourserReservationAdmin, { user: admin, params: { bookingId: String(booking._id) }, body: { reason: "Politique souple, indisponibilité", preuve: { reference: "BAC-A-SABLE-1" } } });
    expect(res.body.ok).toBe(true);
    expect(res.body.rembourse).toBe(200);
    b = await Booking.findById(booking._id).lean();
    expect(b.remboursementPropose).toMatchObject({ decision: "rembourse", montantExecute: 200 });
    const apres = await Payment.find({ booking: booking._id }).lean();
    expect(apres.reduce((s, p) => s + (p.refundedAmount || 0), 0)).toBe(200);
    res = await appeler(listerRemboursementsProposes, { user: admin });
    expect(res.body.remboursements.map((x) => String(x._id))).not.toContain(String(booking._id));
    recus.mockRestore();
  });
});
