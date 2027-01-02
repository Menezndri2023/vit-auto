import { describe, it, expect } from "vitest";
import { tableauFinance, releveDeCompte, derniersMois, bornesReleve } from "../services/finance/tableauFinance.js";
import { adminTableau, adminReleve, adminRelevePdf, monReleve, monRelevePdf } from "../controllers/reglementController.js";
import { generateRelevePDFBuffer } from "../utils/pdfGenerator.js";
import Invoice from "../models/Invoice.js";
import Booking from "../models/Booking.js";
import CommissionLedger from "../models/CommissionLedger.js";
import ReglementVitAuto from "../models/ReglementVitAuto.js";
import Subscription from "../models/Subscription.js";
import mongoose from "mongoose";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Tableau de bord financier et relevé de compte (lot F4, 02/01/2027) : par
// devise, jamais de conversion ; encaissé = règlements CONFIRMÉS seulement ;
// comptes de test exclus ; relevé = factures (débit) et règlements (crédit)
// avec solde courant.

const JOUR = 864e5;
const maintenant = new Date();
const annee = maintenant.getUTCFullYear();
const moisCourant = maintenant.getUTCMonth() + 1;
const cleCourante = `${annee}-${String(moisCourant).padStart(2, "0")}`;
let n = 0;

const facture = (partner, extra = {}) => Invoice.create({
  reference: `FACT-F4-${++n}-${Math.random().toString(36).slice(2, 6)}`,
  partner: partner._id, month: moisCourant, year: annee, devise: "MAD",
  lines: [{ serviceType: "location", bookingRef: "VA-T", commissionAmount: 100, montantTransaction: 1000, devise: "MAD" }],
  totalCommission: 100, status: "pending", dueDate: new Date(Date.now() + 10 * JOUR),
  // Entité distincte : plusieurs factures du même mois sans heurter l'index unique.
  businessId: new mongoose.Types.ObjectId(), ...extra,
});
const reglement = (partner, extra = {}) => ReglementVitAuto.create({
  partenaire: partner._id, reference: "R-F4", origine: "saisie_admin", statut: "confirme",
  cible: { type: "facture_commission" }, deviseDu: "MAD", montantConfirme: 60, deviseConfirmee: "MAD", montantImpute: 60,
  verifieLe: new Date(), dateOperation: new Date(), ...extra,
});

async function appeler(fn, { user, params = {}, query = {} } = {}) {
  const { req, res } = mockReqRes({ user, params, query });
  await fn(req, res);
  return res;
}

describe("Tableau de bord financier — par devise", () => {
  it("à facturer, facturé, encaissé, reste dû et retards, séparés par devise ; comptes de test exclus", async () => {
    const p = await createUser({ role: "partenaire", country: "MA", business: { companyName: "Loueur Casa" } });
    const pFr = await createUser({ role: "partenaire", country: "FR" });
    const pTest = await createUser({ role: "partenaire", email: "audit@example.com" });
    const v = await createVehicleDoc({ owner: p._id });

    // À facturer : une réservation terminée non facturée, une formule, une mise en avant.
    await Booking.create({
      type: "location", vehicle: v._id, status: "completed", invoiced: false, paidAt: maintenant,
      clientInfo: { firstName: "C", lastName: "T", email: "c@vitauto-fixtures.fr", passportNumber: "P1234567" },
      montantTotal: 1000, commissionRate: 0.1, commissionAmount: 100, devise: "MAD",
    });
    const registre = (type, montant, devise = "MAD", partnerId = p._id) => CommissionLedger.create({
      transactionId: `t-${++n}`, transactionType: type, partnerId, grossAmount: montant, commissionRate: 100,
      commissionAmount: montant, currency: devise, type: "platform_fee", status: "pending",
    });
    await registre("subscription", 199);
    await registre("boost", 49);
    await registre("boost", 10, "EUR", pFr._id);
    await registre("subscription", 999, "MAD", pTest._id); // compte de test : ignoré

    // Factures : une à jour, une en retard (échéance passée), une annulée, une de test.
    await facture(p, { totalCommission: 300 });
    await facture(p, { totalCommission: 150, montantRegle: 50, status: "partially_paid", dueDate: new Date(Date.now() - 20 * JOUR) });
    await facture(p, { totalCommission: 5000, status: "cancelled" });
    await facture(pTest, { totalCommission: 7777 });
    await facture(pFr, { devise: "EUR", totalCommission: 30 });

    // Encaissé : confirmé net de remboursement ; déclaré = en vérification seulement.
    await reglement(p, { montantConfirme: 50, montantImpute: 50 });
    await reglement(p, { cible: { type: "boost" }, montantConfirme: 49, montantImpute: 49, montantRembourse: 9 });
    await reglement(p, { statut: "declare", montantDeclare: 300, deviseDeclaree: "MAD", montantConfirme: null, montantImpute: null });
    await reglement(pTest, { montantConfirme: 4444, montantImpute: 4444 });

    await Subscription.create({ vendor: p._id, planDetails: { isActive: true, suspendueImpaye: { facture: (await facture(p, { totalCommission: 1, year: annee - 3 }))._id } } });

    const t = await tableauFinance({ maintenant });
    const mad = t.devises.find((d) => d.devise === "MAD");
    const eur = t.devises.find((d) => d.devise === "EUR");
    expect(t.devises.map((d) => d.devise).sort()).toEqual(["EUR", "MAD"]);

    expect(mad.aFacturer).toEqual({ commissions: 100, abonnements: 199, misesEnAvant: 49, total: 348, lignes: 3 });
    expect(eur.aFacturer.total).toBe(10);
    // Facturé du mois : 300 + 150 (+ 1, facture d'il y a 3 ans hors période) ; annulée et test exclues.
    expect(mad.moisCourant.facture).toBe(450);
    expect(mad.mois).toHaveLength(12);
    expect(mad.mois.at(-1)).toEqual({ mois: cleCourante, facture: 450, encaisse: 90 });
    expect(mad.moisCourant.encaisse).toBe(90); // 50 + (49 - 9)
    expect(mad.periode.encaisseParNature).toMatchObject({ factures: 50, misesEnAvant: 40 });
    // Reste dû : 300 + 100 (150 - 50) + 1 ; en retard : 100 (+ 1 sans échéance ? non : échéance future par défaut).
    expect(mad.resteDu).toEqual({ total: 401, enRetard: 100, factures: 3, facturesEnRetard: 1 });
    expect(mad.enVerification).toEqual({ montant: 300, nombre: 1 });
    expect(eur.resteDu.total).toBe(30);
    expect(t.formulesSuspendues).toBe(1);

    // Débiteurs : le partenaire en retard d'abord, par devise, avec nom et jours de retard.
    expect(t.debiteurs[0]).toMatchObject({ devise: "MAD", reste: 401, enRetard: 100, factures: 3 });
    expect(t.debiteurs[0].partenaire.nom).toBe("Loueur Casa");
    expect(t.debiteurs[0].joursDeRetard).toBeGreaterThanOrEqual(19);
    expect(t.debiteurs.some((d) => d.partenaire._id === String(pTest._id))).toBe(false);
    expect(t.exclus.comptesTest).toBeGreaterThanOrEqual(1);
  });

  it("douze derniers mois, du plus ancien au mois en cours, à cheval sur l'année", () => {
    const m = derniersMois(new Date("2027-01-15T12:00:00Z"), 12);
    expect(m[0]).toBe("2026-02");
    expect(m.at(-1)).toBe("2027-01");
    expect(new Set(m).size).toBe(12);
  });

  it("accès : réservé au poste Finance par la route ; réponse du contrôleur bornée à 3–24 mois", async () => {
    const admin = await createUser({ role: "admin" });
    const res = await appeler(adminTableau, { user: admin, query: { mois: "99" } });
    expect(res.statusCode).toBe(200);
    expect(res.body.mois).toHaveLength(24);
    const routes = (await import("../routes/reglements.js")).default.stack
      .filter((l) => l.route?.path === "/admin/tableau");
    expect(routes).toHaveLength(1);
    // authenticate + authorizeAdmin + requireAdminScope("finance") + contrôleur
    expect(routes[0].route.stack.length).toBe(4);
  });
});

describe("Relevé de compte du partenaire", () => {
  it("factures en débit, règlements confirmés en crédit, solde courant ; déclaré et autres partenaires absents", async () => {
    const p = await createUser({ role: "partenaire" });
    const autre = await createUser({ role: "partenaire" });
    const j = (k) => new Date(Date.now() - k * JOUR);
    const f1 = await facture(p, { totalCommission: 300, createdAt: j(40) });
    await facture(p, { totalCommission: 120, createdAt: j(10) });
    await facture(p, { devise: "EUR", totalCommission: 25, createdAt: j(5) });
    await facture(autre, { totalCommission: 999, createdAt: j(5) });
    await reglement(p, { cible: { type: "facture_commission", invoice: f1._id }, montantImpute: 200, montantConfirme: 200, dateOperation: j(30), referenceBancaire: "VIR-881" });
    await reglement(p, { statut: "declare", montantDeclare: 120, dateOperation: j(2) });

    const r = await releveDeCompte(p._id, {});
    expect(r.devises.map((c) => c.devise)).toEqual(["EUR", "MAD"]);
    const mad = r.devises.find((c) => c.devise === "MAD");
    expect(mad.soldeOuverture).toBe(0);
    expect(mad.lignes.map((l) => [l.nature, l.debit, l.credit, l.solde])).toEqual([
      ["facture", 300, 0, 300],
      ["reglement", 0, 200, 100],
      ["facture", 120, 0, 220],
    ]);
    expect(mad.lignes[1].libelle).toContain("VIR-881");
    expect(mad).toMatchObject({ totalDebit: 420, totalCredit: 200, soldeCloture: 220 });
    expect(r.devises.find((c) => c.devise === "EUR").soldeCloture).toBe(25);

    // Période : ce qui précède entre dans le solde d'ouverture.
    const depuis = new Date(Date.now() - 20 * JOUR).toISOString().slice(0, 10);
    const r2 = await releveDeCompte(p._id, { depuis });
    const mad2 = r2.devises.find((c) => c.devise === "MAD");
    expect(mad2.soldeOuverture).toBe(100);
    expect(mad2.lignes).toHaveLength(1);
    expect(mad2.soldeCloture).toBe(220);
  });

  it("facture annulée : débit puis crédit du même montant ; remboursement retiré du payé : débit", async () => {
    const p = await createUser({ role: "partenaire" });
    await facture(p, { totalCommission: 80, status: "cancelled", createdAt: new Date(Date.now() - 9 * JOUR),
      decisionStatut: { statut: "cancelled", motif: "Doublon", le: new Date(Date.now() - 8 * JOUR) } });
    const f = await facture(p, { totalCommission: 100, createdAt: new Date(Date.now() - 7 * JOUR) });
    await reglement(p, { cible: { type: "facture_commission", invoice: f._id }, montantImpute: 100, montantConfirme: 100, dateOperation: new Date(Date.now() - 6 * JOUR),
      remboursements: [{ montant: 40, devise: "MAD", montantDesimpute: 40, referenceBancaire: "RMB-1", motif: "Erreur de ligne", le: new Date(Date.now() - 3 * JOUR) }] });
    const mad = (await releveDeCompte(p._id, {})).devises[0];
    expect(mad.lignes.map((l) => l.nature)).toEqual(["facture", "annulation", "facture", "reglement", "remboursement"]);
    expect(mad.lignes[1].libelle).toContain("Doublon");
    expect(mad.soldeCloture).toBe(40);
  });

  it("ancienne commande réglée par virement : débit de la commande et crédit du règlement, solde nul", async () => {
    const p = await createUser({ role: "partenaire" });
    await reglement(p, { cible: { type: "abonnement", entree: p._id }, libelle: "Abonnement Pro", montantDu: 199, montantImpute: 199, montantConfirme: 199 });
    const mad = (await releveDeCompte(p._id, {})).devises[0];
    expect(mad.lignes.map((l) => [l.nature, l.debit, l.credit])).toEqual([["commande", 199, 0], ["reglement", 0, 199]]);
    expect(mad.soldeCloture).toBe(0);
  });

  it("bornes de période : dates invalides ignorées, fin incluse", () => {
    const m = new Date("2027-01-02T10:00:00Z");
    const a = bornesReleve({ depuis: "n'importe quoi", jusqua: "2026-12-31" }, m);
    expect(a.fin.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(a.debut.toISOString()).toBe("2026-01-01T00:00:00.000Z"); // janvier → décembre 2026
    const b = bornesReleve({}, m);
    expect(b.debut.toISOString()).toBe("2026-02-01T00:00:00.000Z");
  });

  it("le partenaire ne lit que SON relevé ; l'admin lit celui d'un partenaire ; PDF produit", async () => {
    const p = await createUser({ role: "partenaire", documentsPro: { raisonSociale: "Garage Atlas SARL" } });
    const autre = await createUser({ role: "partenaire" });
    await facture(autre, { totalCommission: 999 });
    await facture(p, { totalCommission: 50 });
    const mien = await appeler(monReleve, { user: p });
    expect(mien.statusCode).toBe(200);
    expect(mien.body.devises[0].soldeCloture).toBe(50);

    const admin = await createUser({ role: "admin" });
    const lu = await appeler(adminReleve, { user: admin, params: { partnerId: String(autre._id) } });
    expect(lu.body.partenaire.nom).toBeTruthy();
    const moi = await appeler(adminReleve, { user: admin, params: { partnerId: String(p._id) } });
    expect(moi.body.partenaire.nom).toBe("Garage Atlas SARL");
    expect(lu.body.devises[0].soldeCloture).toBe(999);
    expect((await appeler(adminReleve, { user: admin, params: { partnerId: "abc" } })).statusCode).toBe(400);
    expect((await appeler(adminRelevePdf, { user: admin, params: { partnerId: String(admin._id).replace(/.$/, (c) => (c === "0" ? "1" : "0")) } })).statusCode).toBe(404);

    const releve = await releveDeCompte(p._id, {});
    const pdf = await generateRelevePDFBuffer(releve, { nom: "Garage Atlas", email: "g@vitauto-fixtures.fr" });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(1500);
    // Long relevé : plusieurs pages sans erreur.
    const long = { ...releve, devises: [{ ...releve.devises[0], lignes: Array.from({ length: 120 }, (_, i) => ({ ...releve.devises[0].lignes[0], libelle: `Facture ${i}`, solde: i })) }] };
    const gros = await generateRelevePDFBuffer(long, { nom: "Garage Atlas" });
    expect((gros.toString("latin1").match(/\/Type \/Page\b/g) || []).length).toBeGreaterThan(2);
    expect(typeof monRelevePdf).toBe("function");
  });
});
