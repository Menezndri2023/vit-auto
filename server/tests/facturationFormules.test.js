import { describe, it, expect } from "vitest";
import { activatePlan, purchaseBoost, getCommandesFacturees, adminAnnulerCommande } from "../controllers/subscriptionController.js";
import { genererFacturesMensuelles } from "../controllers/invoiceController.js";
import { suspendreFormulesImpayees, reporterSurFactureMensuelle, DELAI_SUSPENSION_JOURS } from "../services/finance/facturationFormules.js";
import { saisirReglement, sommesDuesDuPartenaire } from "../services/finance/reglementsVitAuto.js";
import { planEffectif } from "../services/planAccess.js";
import Subscription from "../models/Subscription.js";
import CommissionLedger from "../models/CommissionLedger.js";
import Invoice from "../models/Invoice.js";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";
import ReglementVitAuto from "../models/ReglementVitAuto.js";
import Vehicle from "../models/Vehicle.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Formules et mises en avant sur la facture mensuelle (exploitant, 01/01/2027) :
// activées à la commande, reprises sur la facture du mois avec les
// commissions, formule suspendue 15 jours après l'échéance d'une facture
// impayée et rétablie à son règlement ; annulables par l'administration tant
// qu'elles ne sont pas facturées.

const JOUR = 864e5;

async function appeler(fn, { user = null, params = {}, body = {} } = {}) {
  const { req, res } = mockReqRes({ user, params, body });
  await fn(req, res);
  return res;
}
const commander = (user, corps = {}) => appeler(activatePlan, { user, body: { planTier: "business", ...corps } });

async function abonner(user, plan, joursRestants, extra = {}) {
  await Subscription.findOneAndUpdate(
    { vendor: user._id },
    { $set: { vendor: user._id, plan, planDetails: { isActive: true, startDate: new Date(Date.now() - 20 * JOUR), endDate: new Date(Date.now() + joursRestants * JOUR), isTrial: false, ...extra } } },
    { upsert: true },
  );
}

const factureImpayee = (partner, { joursApresEcheance, total = 199 }) => Invoice.create({
  reference: `FACT-TEST-${Math.random().toString(36).slice(2, 8)}`,
  partner: partner._id, month: 1, year: 2026, devise: "MAD",
  lines: [{ serviceType: "abonnement", bookingRef: "VA-ABO-TEST", commissionAmount: total, montantTransaction: total, devise: "MAD" }],
  totalCommission: total, status: "pending",
  dueDate: new Date(Date.now() - joursApresEcheance * JOUR),
});

describe("Commande : formule active, montant sur la facture du mois", () => {
  it("la facture du mois reprend la formule, la mise en avant et les commissions, en une seule facture par devise", async () => {
    const partner = await createUser({ role: "partenaire", country: "MA" });
    const vehicle = await createVehicleDoc({ owner: partner._id });
    const maintenant = new Date();
    await Booking.create({
      type: "location", vehicle: vehicle._id, status: "completed", invoiced: false, paidAt: maintenant,
      clientInfo: { firstName: "Client", lastName: "Test", email: "client@vitauto-fixtures.fr", passportNumber: "P1234567" },
      montantTotal: 1000, commissionRate: 0.1, commissionAmount: 100, devise: "MAD",
    });
    const abo = await commander(partner, { dureeMois: 6 });
    expect(abo.statusCode).toBe(201);
    const bst = await appeler(purchaseBoost, { user: partner, body: { vehicleId: String(vehicle._id), tier: "une_30" } });
    expect(bst.statusCode).toBe(201);

    const r = await genererFacturesMensuelles(maintenant.getMonth() + 1, maintenant.getFullYear());
    expect(r.generated).toBe(1);
    const facture = await Invoice.findOne({ partner: partner._id }).lean();
    expect(facture.devise).toBe("MAD");
    const types = facture.lines.map((l) => l.serviceType).sort();
    expect(types).toEqual(["abonnement", "location", "mise_en_avant"]);
    const ligneAbo = facture.lines.find((l) => l.serviceType === "abonnement");
    expect(ligneAbo).toMatchObject({ libelle: "Abonnement Pro — 6 mois", bookingRef: abo.body.commande.reference, commissionAmount: abo.body.commande.montant });
    expect(facture.totalCommission).toBe(100 + abo.body.commande.montant + bst.body.commande.montant);
    // Inscriptions rattachées à la facture : jamais refacturées.
    expect(await CommissionLedger.countDocuments({ partnerId: partner._id, transactionType: { $in: ["subscription", "boost"] }, invoice: facture._id })).toBe(2);
    expect((await sommesDuesDuPartenaire(partner._id)).aFacturer).toHaveLength(0);
    expect((await genererFacturesMensuelles(maintenant.getMonth() + 1, maintenant.getFullYear())).generated).toBe(0);
  });

  it("une formule offerte à 100 % (montant nul) n'est pas inscrite", async () => {
    const partner = await createUser({ role: "partenaire", country: "MA" });
    const { inscrireAuRegistre } = await import("../services/finance/facturationFormules.js");
    expect(await inscrireAuRegistre({ partnerId: partner._id, type: "subscription", entreeId: partner._id, montant: 0, devise: "MAD" })).toBeNull();
    expect(await CommissionLedger.countDocuments({ partnerId: partner._id })).toBe(0);
  });
});

describe("Impayé : suspension 15 jours après l'échéance, rétablissement au règlement", () => {
  it("suspend une seule fois, bloque une nouvelle commande, puis rétablit au règlement complet", async () => {
    const admin = await createUser({ role: "admin" });
    const partner = await createUser({ role: "partenaire", country: "MA" });
    await abonner(partner, "business", 40);
    const f = await factureImpayee(partner, { joursApresEcheance: DELAI_SUSPENSION_JOURS + 1 });

    expect((await suspendreFormulesImpayees()).suspendues).toBe(1);
    let sub = await Subscription.findOne({ vendor: partner._id }).lean();
    expect(sub.planDetails.isActive).toBe(false);
    expect(String(sub.planDetails.suspendueImpaye.facture)).toBe(String(f._id));
    expect(await planEffectif(partner._id)).toBe("free");
    expect(await Notification.countDocuments({ user: partner._id, titre: "Formule Pro suspendue" })).toBe(1);
    expect((await suspendreFormulesImpayees()).suspendues, "une seule fois").toBe(0);

    const refus = await commander(partner);
    expect(refus.statusCode).toBe(409);
    expect(refus.body.code).toBe("FACTURE_IMPAYEE");

    await saisirReglement({ admin, cible: { type: "facture_commission", id: String(f._id) }, saisie: { montantConfirme: 199, referenceBancaire: "RLV-1", sourceRapprochement: "releve_bancaire" } });
    sub = await Subscription.findOne({ vendor: partner._id }).lean();
    expect(sub.planDetails.isActive).toBe(true);
    expect(sub.planDetails.suspendueImpaye.facture).toBeNull();
    expect(await planEffectif(partner._id)).toBe("business");
    expect(await Notification.countDocuments({ user: partner._id, titre: "Formule Pro rétablie" })).toBe(1);
  });

  it("ne suspend ni avant 15 jours, ni un essai, ni une facture contestée", async () => {
    const a = await createUser({ role: "partenaire" });
    await abonner(a, "business", 40);
    await factureImpayee(a, { joursApresEcheance: DELAI_SUSPENSION_JOURS - 1 });
    const b = await createUser({ role: "partenaire" });
    await abonner(b, "business", 20, { isTrial: true });
    await factureImpayee(b, { joursApresEcheance: 30 });
    const c = await createUser({ role: "partenaire" });
    await abonner(c, "business", 40);
    const fc = await factureImpayee(c, { joursApresEcheance: 30 });
    await Invoice.updateOne({ _id: fc._id }, { $set: { status: "disputed" } });

    expect((await suspendreFormulesImpayees()).suspendues).toBe(0);
    for (const u of [a, b, c]) expect((await Subscription.findOne({ vendor: u._id }).lean()).planDetails.isActive).toBe(true);
  });
});

describe("Administration : annuler une commande pas encore facturée", () => {
  it("liste la commande, exige un motif, retire la formule et ne la facture jamais", async () => {
    const admin = await createUser({ role: "admin" });
    const partner = await createUser({ role: "partenaire", country: "MA" });
    const abo = await commander(partner);
    const liste = await appeler(getCommandesFacturees, { user: admin });
    const cmd = liste.body.commandes.find((c) => c.reference === abo.body.commande.reference);
    expect(cmd).toMatchObject({ type: "abonnement", libelle: "Abonnement Pro — 1 mois", montant: 199, devise: "MAD" });

    expect((await appeler(adminAnnulerCommande, { user: admin, params: { ledgerId: String(cmd.id) }, body: {} })).statusCode).toBe(400);
    const res = await appeler(adminAnnulerCommande, { user: admin, params: { ledgerId: String(cmd.id) }, body: { motif: "Commande passée par erreur" } });
    expect(res.statusCode).toBe(200);
    const sub = await Subscription.findOne({ vendor: partner._id }).lean();
    expect(sub.planDetails.isActive).toBe(false);
    expect(sub.paymentHistory[0].status).toBe("annule");
    expect((await CommissionLedger.findById(cmd.id).lean()).status).toBe("cancelled");
    const m = new Date();
    expect((await genererFacturesMensuelles(m.getMonth() + 1, m.getFullYear())).generated).toBe(0);
    expect((await appeler(adminAnnulerCommande, { user: admin, params: { ledgerId: String(cmd.id) }, body: { motif: "Encore une fois" } })).statusCode).toBe(409);
  });

  it("renouvellement annulé : la période déjà acquise reste jusqu'à son terme", async () => {
    const admin = await createUser({ role: "admin" });
    const partner = await createUser({ role: "partenaire", country: "MA" });
    await abonner(partner, "business", 10);
    const avant = (await Subscription.findOne({ vendor: partner._id }).lean()).planDetails.endDate;
    const abo = await commander(partner);
    const ligne = await CommissionLedger.findOne({ reference: abo.body.commande.reference }).lean();
    await appeler(adminAnnulerCommande, { user: admin, params: { ledgerId: String(ligne._id) }, body: { motif: "Renouvellement non souhaité" } });
    const apres = (await Subscription.findOne({ vendor: partner._id }).lean()).planDetails;
    expect(apres.isActive).toBe(true);
    expect(new Date(apres.endDate).getTime()).toBe(new Date(avant).getTime());
  });

  it("mise en avant annulée : arrêtée sur l'annonce ; une commande déjà facturée se traite sur la facture", async () => {
    const admin = await createUser({ role: "admin" });
    const partner = await createUser({ role: "partenaire", country: "MA" });
    const vehicle = await createVehicleDoc({ owner: partner._id });
    const bst = await appeler(purchaseBoost, { user: partner, body: { vehicleId: String(vehicle._id), tier: "une_30" } });
    const ligne = await CommissionLedger.findOne({ reference: bst.body.commande.reference }).lean();
    await appeler(adminAnnulerCommande, { user: admin, params: { ledgerId: String(ligne._id) }, body: { motif: "Annonce retirée" } });
    expect((await Vehicle.findById(vehicle._id).lean()).sponsoredUntil ?? null).toBeNull();

    const abo = await commander(partner);
    const m = new Date();
    await genererFacturesMensuelles(m.getMonth() + 1, m.getFullYear());
    const facturee = await CommissionLedger.findOne({ reference: abo.body.commande.reference }).lean();
    expect(facturee.invoice).toBeTruthy();
    const res = await appeler(adminAnnulerCommande, { user: admin, params: { ledgerId: String(facturee._id) }, body: { motif: "Trop tard" } });
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/figure déjà sur une facture/);
  });
});

describe("Reprise : commande « confirmée » sans paiement reçu", () => {
  async function commandeConfirmee(partner, { referenceBancaire = null } = {}) {
    const sub = await Subscription.create({
      vendor: partner._id, plan: "business",
      planDetails: { isActive: true, startDate: new Date(), endDate: new Date(Date.now() + 30 * JOUR), montant: 199, devise: "MAD" },
      paymentHistory: [{ planTier: "business", amount: 199, devise: "MAD", method: "virement", status: "completed", dureeMois: 1, paidAt: new Date() }],
    });
    const entree = sub.paymentHistory[0];
    entree.reference = `VA-ABO-2027-${String(entree._id).slice(-8).toUpperCase()}`;
    await sub.save();
    await ReglementVitAuto.create({
      cible: { type: "abonnement", subscription: sub._id, entree: entree._id },
      partenaire: partner._id, reference: entree.reference, origine: "saisie_admin", statut: "confirme",
      montantConfirme: 199, deviseConfirmee: "MAD", montantImpute: 199, referenceBancaire,
      sourceRapprochement: referenceBancaire ? "releve_bancaire" : "confirmation_admin",
    });
    return entree.reference;
  }

  it("retire la confirmation, garde la formule et inscrit le montant ; un vrai virement n'est jamais repris", async () => {
    const p = await createUser({ role: "partenaire" });
    const ref = await commandeConfirmee(p);
    const q = await createUser({ role: "partenaire" });
    const refVirement = await commandeConfirmee(q, { referenceBancaire: "RLV-REEL" });

    const bilan = await reporterSurFactureMensuelle([ref, refVirement, "VA-ABO-INCONNUE"]);
    expect(bilan.map((b) => b.fait)).toEqual([true, false, false]);

    const sub = await Subscription.findOne({ vendor: p._id }).lean();
    expect(sub.planDetails.isActive).toBe(true);
    expect(sub.paymentHistory[0]).toMatchObject({ status: "facture", facturation: "facture_mensuelle" });
    expect((await ReglementVitAuto.findOne({ reference: ref }).lean()).statut).toBe("rejete");
    expect(await CommissionLedger.countDocuments({ reference: ref, transactionType: "subscription", commissionAmount: 199, status: "pending" })).toBe(1);
    expect(await Notification.countDocuments({ user: p._id, titre: "Votre abonnement sera sur votre facture mensuelle" })).toBe(1);

    expect((await ReglementVitAuto.findOne({ reference: refVirement }).lean()).statut).toBe("confirme");
    expect((await Subscription.findOne({ vendor: q._id }).lean()).paymentHistory[0].status).toBe("completed");
    // Rejouée : rien de plus.
    expect((await reporterSurFactureMensuelle([ref]))[0].fait).toBe(false);
  });
});
