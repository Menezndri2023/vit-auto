import { describe, it, expect, beforeEach } from "vitest";
import {
  getMySubscription, activatePlan, purchaseBoost,
  getPendingSubscriptionRequests, adminApprovePlanPayment, adminRejectPlanPayment,
  adminApproveBoost,
} from "../controllers/subscriptionController.js";
import Subscription from "../models/Subscription.js";
import CommissionLedger from "../models/CommissionLedger.js";
import Vehicle from "../models/Vehicle.js";
import PricingConfig from "../models/PricingConfig.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import { GRILLES_PAYS_DEPART } from "../config/defaultPricingConfig.js";
import { grilleDuPays, validerGrillesPays } from "../services/pricingEngine.js";

beforeEach(async () => {
  await PricingConfig.create({
    key: "global",
    commissions: { standard: { vente: 0.03, location: 0.15, chauffeur: 0.10, import_export: 0.03, leasing: 0.05 }, premium: { vente: 0.02, location: 0.12, chauffeur: 0.08, import_export: 0.02, leasing: 0.04 } },
    foundingPartner: { durationMonths: 12, entreprise: { location: 0.10, vente: 0.015, import_export: 0.015 }, particulier: { location: 0.10, vente: 0.02, import_export: null } },
    serviceFee: { minUSD: 1, percent: 0.005, maxUSD: 25 },
    boosts: { "24h": 2, "7d": 5, "30d": 12, international: 20 },
    subscriptions: { individuel_plus: { priceUSD: 9.99 }, business: { priceUSD: 19.99 }, exportateur: { priceUSD: 49.99 } },
    // Grilles fixes par pays (2026-12-03, « zéro conversion ») — valeurs de départ.
    grillesPays: GRILLES_PAYS_DEPART,
  });
});

describe("getMySubscription", () => {
  it("crée un abonnement gratuit par défaut au premier accès, avec la tarification live", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user: { id: vendor._id } });
    await getMySubscription(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.subscription.plan).toBe("free");
    // Compte sans pays : grille du Maroc, en DH, jamais de dollars.
    expect(res.body.pricing.plans.business).toEqual({ montant: 199, devise: "MAD" });
    // Mises en avant du 01/01/2027 (lot F3a) : « À la une » 7 jours à 49 DH.
    expect(res.body.pricing.boosts.une_7).toEqual({ montant: 49, devise: "MAD" });
    expect(res.body.pricing.boosts.pack_une_5).toEqual({ montant: 199, devise: "MAD" });
    expect(res.body.pricing.boosts["24h"], "ancien palier plus proposé").toBeUndefined();

    const count = await Subscription.countDocuments({ vendor: vendor._id });
    expect(count).toBe(1);
  });
});

// Depuis le 01/01/2027 (exploitant) : la commande active la formule ou la mise
// en avant, et son montant est inscrit au registre pour la facture mensuelle.
describe("activatePlan / purchaseBoost — activation immédiate, facturée au mois", () => {
  it("activatePlan active la formule au prix de la grille et l'inscrit au registre, rien n'est payé", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user: { id: vendor._id }, body: { planTier: "business" } });
    await activatePlan(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.subscription.plan).toBe("business");
    expect(res.body.subscription.planDetails.isActive).toBe(true);
    expect(res.body.subscription.paymentHistory).toHaveLength(1);
    expect(res.body.subscription.paymentHistory[0].status).toBe("facture");
    expect(res.body.subscription.paymentHistory[0].facturation).toBe("facture_mensuelle");
    const ligne = await CommissionLedger.findOne({ partnerId: vendor._id, transactionType: "subscription" }).lean();
    expect(ligne).toMatchObject({ type: "platform_fee", status: "pending", commissionAmount: 199, currency: "MAD", invoice: null, reference: res.body.commande.reference });
    expect(res.body.subscription.paymentHistory[0].amount).toBe(199);
    expect(res.body.subscription.paymentHistory[0].devise).toBe("MAD");
    expect(res.body.subscription.paymentHistory[0].planTier).toBe("business");
  });

  it("grille du Maroc : la commande est passée en MAD, au prix exact", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user: { id: vendor._id }, body: { planTier: "business", paymentMethod: "support" } });
    await activatePlan(req, res);
    expect(res.statusCode).toBe(201);
    const ligne = res.body.subscription.paymentHistory[0];
    expect(ligne.amount).toBe(199);
    expect(ligne.devise).toBe("MAD");
    expect(res.body.commande).toMatchObject({ montant: 199, devise: "MAD" });
    expect(res.body.message).toContain("199 DH");
    expect(res.body.message).toMatch(/figurera sur votre facture de/);
    expect(res.body.message).not.toContain("USD");
  });

  it("refuse un palier de plan invalide", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user: { id: vendor._id }, body: { planTier: "pro" } });
    await activatePlan(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("purchaseBoost refuse un véhicule qui n'appartient pas à l'appelant", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const otherOwner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: otherOwner._id });

    const { req, res } = mockReqRes({ user: { id: vendor._id }, body: { vehicleId: vehicle._id.toString(), tier: "une_7" } });
    await purchaseBoost(req, res);
    expect(res.statusCode).toBe(404);
  });

  it("refuse un palier de boost invalide", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: vendor._id });
    const { req, res } = mockReqRes({ user: { id: vendor._id }, body: { vehicleId: vehicle._id.toString(), tier: "60d" } });
    await purchaseBoost(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("refuse un ancien palier (24 h, internationale) : plus commandable depuis le 01/01/2027", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: vendor._id });
    for (const tier of ["24h", "7d", "30d", "international"]) {
      const { req, res } = mockReqRes({ user: { id: vendor._id }, body: { vehicleId: vehicle._id.toString(), tier } });
      await purchaseBoost(req, res);
      expect(res.statusCode, tier).toBe(400);
    }
  });

  it("purchaseBoost active la mise en avant au prix du palier et l'inscrit au registre", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: vendor._id });

    const { req, res } = mockReqRes({ user: { id: vendor._id }, body: { vehicleId: vehicle._id.toString(), tier: "accueil_30" } });
    await purchaseBoost(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.subscription.boosts).toHaveLength(1);
    expect(res.body.subscription.boosts[0].isActive).toBe(true);
    expect(res.body.subscription.boosts[0].paidAt ?? null, "rien n'est payé").toBeNull();
    expect(new Date((await Vehicle.findById(vehicle._id).lean()).sponsoredUntil).getTime()).toBeGreaterThan(Date.now());
    expect(await CommissionLedger.countDocuments({ partnerId: vendor._id, transactionType: "boost", commissionAmount: 299 })).toBe(1);
    expect(res.body.subscription.boosts[0].tier).toBe("accueil_30");
    expect(res.body.subscription.boosts[0]).toMatchObject({ montant: 299, devise: "MAD", cible: "vehicule" });
  });
});

describe("adminApprovePlanPayment / adminRejectPlanPayment", () => {
  it("approuve un paiement pending → active le plan correspondant", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const sub = await Subscription.create({
      vendor: vendor._id,
      paymentHistory: [{ planTier: "exportateur", amount: 49.99, method: "card", status: "pending", period: "2026-07" }],
    });
    const paymentId = sub.paymentHistory[0]._id.toString();

    const { req, res } = mockReqRes({ params: { subscriptionId: sub._id.toString(), paymentId } });
    await adminApprovePlanPayment(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.subscription.plan).toBe("exportateur");
    expect(res.body.subscription.planDetails.isActive).toBe(true);
    expect(res.body.subscription.planDetails.montant).toBe(49.99);
    expect(res.body.subscription.planDetails.priceUSD).toBeUndefined();
  });

  it("approuve une commande en MAD : montant et devise conservés, aucun prix en dollars inventé", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const sub = await Subscription.create({
      vendor: vendor._id,
      paymentHistory: [{ planTier: "business", amount: 199, devise: "MAD", method: "support", status: "pending", period: "2026-12" }],
    });
    const { req, res } = mockReqRes({ params: { subscriptionId: sub._id.toString(), paymentId: sub.paymentHistory[0]._id.toString() } });
    await adminApprovePlanPayment(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.subscription.planDetails).toMatchObject({ isActive: true, montant: 199, devise: "MAD" });
    expect(res.body.subscription.planDetails.priceUSD).toBeUndefined();
  });

  it("409 si le paiement n'est plus en attente (déjà traité)", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const sub = await Subscription.create({
      vendor: vendor._id,
      paymentHistory: [{ planTier: "business", amount: 19.99, method: "card", status: "completed", period: "2026-07" }],
    });
    const paymentId = sub.paymentHistory[0]._id.toString();

    const { req, res } = mockReqRes({ params: { subscriptionId: sub._id.toString(), paymentId } });
    await adminApprovePlanPayment(req, res);
    expect(res.statusCode).toBe(409);
  });

  it("rejette une demande pending sans jamais activer le plan", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const sub = await Subscription.create({
      vendor: vendor._id,
      paymentHistory: [{ planTier: "individuel_plus", amount: 9.99, method: "card", status: "pending", period: "2026-07" }],
    });
    const paymentId = sub.paymentHistory[0]._id.toString();

    const { req, res } = mockReqRes({ params: { subscriptionId: sub._id.toString(), paymentId } });
    await adminRejectPlanPayment(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.subscription.paymentHistory[0].status).toBe("failed");
    expect(res.body.subscription.plan).toBe("free");
  });
});

describe("adminApproveBoost", () => {
  it("active un boost pending selon la durée de son palier, refuse un second appel", async () => {
    const vendor = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: vendor._id });
    const sub = await Subscription.create({
      vendor: vendor._id,
      boosts: [{ vehicle: vehicle._id, tier: "24h", isActive: false }],
    });
    const boostId = sub.boosts[0]._id.toString();

    const { req, res } = mockReqRes({ params: { subscriptionId: sub._id.toString(), boostId } });
    await adminApproveBoost(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.subscription.boosts[0].isActive).toBe(true);
    expect(res.body.subscription.boosts[0].paidAt).toBeTruthy();
    const start = new Date(res.body.subscription.boosts[0].startDate).getTime();
    const end   = new Date(res.body.subscription.boosts[0].endDate).getTime();
    expect(end - start).toBe(24 * 60 * 60 * 1000); // palier "24h"

    const { req: req2, res: res2 } = mockReqRes({ params: { subscriptionId: sub._id.toString(), boostId } });
    await adminApproveBoost(req2, res2);
    expect(res2.statusCode).toBe(409);
  });
});

describe("getPendingSubscriptionRequests (admin)", () => {
  it("liste les abonnements avec un paiement pending ou un boost inactif", async () => {
    const vendor1 = await createUser({ role: "partenaire" });
    const vendor2 = await createUser({ role: "partenaire" });
    await Subscription.create({ vendor: vendor1._id, paymentHistory: [{ planTier: "business", amount: 19.99, status: "pending" }] });
    await Subscription.create({ vendor: vendor2._id, plan: "business", planDetails: { isActive: true } });

    const { req, res } = mockReqRes({});
    await getPendingSubscriptionRequests(req, res);
    expect(res.body.subscriptions).toHaveLength(1);
    expect(res.body.subscriptions[0].vendor._id.toString()).toBe(vendor1._id.toString());
  });
});

describe("Règlement d'une commande d'abonnement en dirhams", () => {
  it("le montant dû est exprimé dans la devise de la commande, côté partenaire comme côté admin", async () => {
    const { chargerCible, sommesDuesDuPartenaire } = await import("../services/finance/reglementsVitAuto.js");
    const vendor = await createUser({ role: "partenaire" });
    const sub = await Subscription.create({
      vendor: vendor._id,
      paymentHistory: [{ planTier: "individuel_plus", amount: 99, devise: "MAD", method: "support", status: "pending", period: "2026-12", reference: "AB-TEST-1" }],
    });
    const cible = await chargerCible({ type: "abonnement", id: String(sub._id), entree: String(sub.paymentHistory[0]._id) });
    expect(cible).toMatchObject({ devise: "MAD", du: 99 });
    const dues = await sommesDuesDuPartenaire(vendor._id);
    const ligne = JSON.stringify(dues);
    expect(ligne).toContain('"devise":"MAD"');
    expect(ligne).not.toMatch(/"devise":"USD"[^}]*"reference":"AB-TEST-1"/);
  });
});

// Grilles fixes par pays (exploitant, 2026-12-03 : « zéro conversion ») :
// chaque pays a ses prix, dans sa devise ; aucun taux n'intervient.
describe("abonnements et mises en avant : grille fixe du pays du partenaire", () => {
  it("un partenaire français commande en euros, un ivoirien en FCFA, un marocain en DH — prix de la grille, tels quels", async () => {
    const fr = await createUser({ role: "partenaire", country: "FR" });
    const ci = await createUser({ role: "partenaire", country: "CI" });
    const ma = await createUser({ role: "partenaire", country: "MA" });

    let r = mockReqRes({ user: fr });
    await getMySubscription(r.req, r.res);
    expect(r.res.body.pricing.plans.business).toEqual({ montant: 19, devise: "EUR" });
    expect(r.res.body.pricing.boosts.accueil_30).toEqual({ montant: 29, devise: "EUR" });

    r = mockReqRes({ user: fr, body: { planTier: "business", paymentMethod: "support" } });
    await activatePlan(r.req, r.res);
    expect(r.res.body.subscription.paymentHistory[0]).toMatchObject({ amount: 19, devise: "EUR" });
    expect(r.res.body.message).toContain("19 €");

    r = mockReqRes({ user: ci, body: { planTier: "business", paymentMethod: "support" } });
    await activatePlan(r.req, r.res);
    expect(r.res.body.commande).toMatchObject({ montant: 12000, devise: "XOF" });

    r = mockReqRes({ user: ma, body: { planTier: "business", paymentMethod: "support" } });
    await activatePlan(r.req, r.res);
    expect(r.res.body.commande).toMatchObject({ montant: 199, devise: "MAD" });
  });

  it("une grille modifiée en admin s'applique telle quelle (aucun taux de change lu)", async () => {
    await PricingConfig.updateOne({ key: "global" }, { $set: { "grillesPays.FR.abonnements.business": 24 } });
    const fr = await createUser({ role: "partenaire", country: "FR" });
    const r = mockReqRes({ user: fr, body: { planTier: "business", paymentMethod: "support" } });
    await activatePlan(r.req, r.res);
    expect(r.res.body.commande).toMatchObject({ montant: 24, devise: "EUR" });
  });

  it("une mise en avant payante est commandée au prix de la grille du pays, sans prix en dollars", async () => {
    const fr = await createUser({ role: "partenaire", country: "FR" });
    const vehicle = await createVehicleDoc({ owner: fr._id });
    const { req, res } = mockReqRes({ user: fr, body: { vehicleId: vehicle._id.toString(), tier: "une_7", paymentMethod: "support" } });
    await purchaseBoost(req, res);
    expect(res.statusCode).toBe(201);
    const b = res.body.subscription.boosts[0];
    expect(b).toMatchObject({ montant: 5, devise: "EUR" });
    expect(b.priceUSD).toBeUndefined();
    expect(res.body.commande).toMatchObject({ montant: 5, devise: "EUR", type: "boost" });
  });

  it("palier vide dans la grille du pays : indisponible (503), jamais converti d'un autre pays", async () => {
    await PricingConfig.updateOne({ key: "global" }, { $set: { "grillesPays.FR.abonnements.exportateur": null } });
    const fr = await createUser({ role: "partenaire", country: "FR" });
    const r = mockReqRes({ user: fr, body: { planTier: "exportateur", paymentMethod: "support" } });
    await activatePlan(r.req, r.res);
    expect(r.res.statusCode).toBe(503);
  });
});

describe("grilleDuPays — repli", () => {
  const preparerPays = async () => {
    const { default: ExchangeRate } = await import("../models/ExchangeRate.js");
    const { default: CountryConfig } = await import("../models/CountryConfig.js");
    await ExchangeRate.insertMany([
      { code: "MAD", name: "Dirham", symbol: "DH", rateFromUSD: 10, active: true },
      { code: "XOF", name: "Franc CFA", symbol: "FCFA", rateFromUSD: 600, active: true },
      { code: "KES", name: "Shilling", symbol: "KSh", rateFromUSD: 130, active: true },
    ]);
    await CountryConfig.insertMany([
      { code: "SN", name: "Sénégal", defaultCurrency: "XOF" },
      { code: "KE", name: "Kenya", defaultCurrency: "KES" },
    ]);
  };

  it("pays sans grille, même devise qu'un pays doté : sa grille (Sénégal → Côte d'Ivoire, FCFA)", async () => {
    await preparerPays();
    expect(await grilleDuPays("SN")).toMatchObject({ pays: "CI", devise: "XOF" });
  });

  it("pays sans grille ni devise partagée : grille du Maroc, en DH", async () => {
    await preparerPays();
    expect(await grilleDuPays("KE")).toMatchObject({ pays: "MA", devise: "MAD" });
  });
});

describe("validerGrillesPays (section admin)", () => {
  it("normalise codes et montants", () => {
    const { valeur, erreurs } = validerGrillesPays({ ma: { devise: "mad", abonnements: { business: "199" }, boosts: { "24h": 20 } } });
    expect(erreurs).toEqual([]);
    expect(valeur.MA).toMatchObject({ devise: "MAD", abonnements: { business: 199, individuel_plus: null }, boosts: { "24h": 20 } });
  });
  it("refuse un montant négatif, une devise invalide et l'absence du Maroc", () => {
    expect(validerGrillesPays({ MA: { devise: "MAD", abonnements: { business: -1 } } }).erreurs.length).toBe(1);
    expect(validerGrillesPays({ MA: { devise: "DH" } }).erreurs.join(" ")).toMatch(/devise invalide/);
    expect(validerGrillesPays({ FR: { devise: "EUR" } }).erreurs.join(" ")).toMatch(/Maroc/);
  });
});
