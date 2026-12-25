import { describe, it, expect, beforeEach } from "vitest";
import {
  resolveCommissionRate, computeServiceFee, getServiceConfig,
} from "../services/pricingEngine.js";
import PricingConfig from "../models/PricingConfig.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import Subscription from "../models/Subscription.js";
import { createUser } from "./helpers/fixtures.js";
import { sansGrilleGratuite } from "./helpers/grilleStandard.js";

// Grille standard : depuis le 26/12/2026, un compte sans offre ni abonnement
// paie la grille gratuit (tests/helpers/grilleStandard.js).
sansGrilleGratuite();

const seedPricingConfig = () => PricingConfig.create({
  key: "global",
  commissions: {
    standard: { vente: 0.03, location: 0.15, chauffeur: 0.10, import_export: 0.03, leasing: 0.05 },
    premium:  { vente: 0.02, location: 0.12, chauffeur: 0.08, import_export: 0.02, leasing: 0.04 },
  },
  foundingPartner: {
    durationMonths: 12,
    // `chauffeur` volontairement DIFFÉRENT du standard (0.10) : à valeur égale,
    // une assertion ne prouverait pas quel barème a été appliqué.
    entreprise:  { location: 0.10, vente: 0.015, import_export: 0.015, chauffeur: 0.08 },
    particulier: { location: 0.10, vente: 0.02, import_export: null, chauffeur: 0.08 },
  },
  serviceFee: { actif: true, minUSD: 1, percent: 0.005, maxUSD: 25 },   // barème testé ACTIF (suspendu en production)
  boosts: { "24h": 2, "7d": 5, "30d": 12, international: 20 },
  subscriptions: {
    individuel_plus: { priceUSD: 9.99 },
    business:         { priceUSD: 19.99 },
    exportateur:      { priceUSD: 49.99 },
  },
  services: { inspection: { enabled: true, commissionRate: 0.05, fixedFeeUSD: 0 } },
  ads: { banner: { priceUSD: 10, durationDays: 7 } },
});

beforeEach(async () => {
  await seedPricingConfig();
});

describe("resolveCommissionRate", () => {
  it("renvoie le taux standard pour un partenaire sans abonnement ni statut fondateur", async () => {
    const owner = await createUser({ role: "partenaire" });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.15);
    expect(await resolveCommissionRate("essai", owner._id)).toBe(0.03); // "essai" → vente
    expect(await resolveCommissionRate("chauffeur", owner._id)).toBe(0.10);
    expect(await resolveCommissionRate("leasing", owner._id)).toBe(0.05);
  });

  it("renvoie le taux premium si le partenaire a un abonnement payant actif", async () => {
    const owner = await createUser({ role: "partenaire" });
    await Subscription.create({
      vendor: owner._id, plan: "business",
      planDetails: { isActive: true, endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
    });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.12);
    expect(await resolveCommissionRate("essai", owner._id)).toBe(0.02);
  });

  it("un abonnement 'free' n'active PAS le taux premium", async () => {
    const owner = await createUser({ role: "partenaire" });
    await Subscription.create({ vendor: owner._id, plan: "free" });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.15);
  });

  it("un abonnement payant expiré retombe au taux standard", async () => {
    const owner = await createUser({ role: "partenaire" });
    await Subscription.create({
      vendor: owner._id, plan: "business",
      planDetails: { isActive: true, endDate: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.15);
  });

  it("un abonnement payant avec isActive=false n'active PAS le taux premium", async () => {
    const owner = await createUser({ role: "partenaire" });
    await Subscription.create({
      vendor: owner._id, plan: "business",
      planDetails: { isActive: false, endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
    });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.15);
  });

  it("applique le taux Founding Partner actif (profil entreprise) sur location/vente", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true });
    await PartnerOnboarding.create({
      userId: owner._id, isFoundingPartner: true, legalEntityType: "entreprise",
      commissions: { lockedAt: new Date() },
    });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.10);
    expect(await resolveCommissionRate("essai", owner._id)).toBe(0.015);
  });

  it("applique le taux Founding Partner (profil particulier), différent de entreprise", async () => {
    const owner = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({
      userId: owner._id, isFoundingPartner: true, legalEntityType: "particulier",
      commissions: { lockedAt: new Date() },
    });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.10);
    expect(await resolveCommissionRate("essai", owner._id)).toBe(0.02);
  });

  it("couvre le chauffeur, mais jamais le leasing", async () => {
    // Le chauffeur était exclu de la faveur fondateur ; le barème arrêté le
    // 2026-09-09 le couvre. Le leasing en reste dehors — aucun taux fondateur
    // n'est défini pour lui, il retombe donc au standard.
    const owner = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({
      userId: owner._id, isFoundingPartner: true, legalEntityType: "entreprise",
      commissions: { lockedAt: new Date() },
    });
    expect(await resolveCommissionRate("chauffeur", owner._id)).toBe(0.08); // taux fondateur
    expect(await resolveCommissionRate("leasing", owner._id)).toBe(0.05);   // taux standard
  });

  it("retombe au taux standard après expiration de la fenêtre Founding Partner", async () => {
    const owner = await createUser({ role: "partenaire" });
    const thirteenMonthsAgo = new Date(Date.now() - 13 * 30.4375 * 24 * 60 * 60 * 1000);
    await PartnerOnboarding.create({
      userId: owner._id, isFoundingPartner: true, legalEntityType: "entreprise",
      commissions: { lockedAt: thirteenMonthsAgo },
    });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.15); // standard, pas 0.10
    expect(await resolveCommissionRate("essai", owner._id)).toBe(0.03);
  });

  it("lockedAt absent (Accord pas encore signé) n'accorde AUCUNE réduction", async () => {
    // Règle INVERSÉE le 2026-09-09. Ce test affirmait l'inverse — une fenêtre
    // active en l'absence de date — sans en donner la raison. Or la fenêtre
    // fondateur dure douze mois « à compter de la signature » : sans date de
    // signature, il n'y a pas de point de départ, donc pas de fenêtre, et un
    // dossier resté en brouillon obtenait le tarif réduit À VIE sans qu'aucun
    // accord n'ait jamais été conclu. Un compte était dans ce cas en
    // production.
    //
    // Le parcours réel n'est pas affecté : le contrôleur pose
    // `isFoundingPartner` et `commissions.lockedAt` au même instant, à la
    // signature (partnerOnboardingController).
    const owner = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({
      userId: owner._id, isFoundingPartner: true, legalEntityType: "entreprise",
      commissions: { lockedAt: null },
    });
    expect(await resolveCommissionRate("location", owner._id)).toBe(0.15);
  });

  it("import_export : Founding Partner entreprise a un taux dédié, particulier retombe au standard/premium", async () => {
    const entrepriseOwner = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({
      userId: entrepriseOwner._id, isFoundingPartner: true, legalEntityType: "entreprise",
      commissions: { lockedAt: new Date() },
    });
    expect(await resolveCommissionRate("import_export", entrepriseOwner._id)).toBe(0.015);

    const particulierOwner = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({
      userId: particulierOwner._id, isFoundingPartner: true, legalEntityType: "particulier",
      commissions: { lockedAt: new Date() },
    });
    expect(await resolveCommissionRate("import_export", particulierOwner._id)).toBe(0.03); // standard, pas de taux fondateur particulier pour import_export
  });
});

// Lot 5b-1 : minimum et plafond de la grille du pays, dans sa devise
// (Maroc 10–250 DH, France 1–23 €, Côte d'Ivoire 600–15 000 FCFA).
describe("computeServiceFee", () => {
  it("applique le minimum du pays pour un petit montant", async () => {
    expect(await computeServiceFee(50, "MAD")).toBe(10); // 0,5 % de 50 = 0,25 < 10 DH
  });

  it("applique le pourcentage pour un montant intermédiaire", async () => {
    expect(await computeServiceFee(4000, "MAD")).toBe(20); // 0,5 % de 4 000 = 20 DH
  });

  it("applique le plafond du pays pour un gros montant", async () => {
    expect(await computeServiceFee(100000, "MAD")).toBe(250); // 500 > 250 DH
    expect(await computeServiceFee(100000, "EUR")).toBe(23);
    expect(await computeServiceFee(10000000, "XOF")).toBe(15000);
  });
});

describe("getters de configuration", () => {
  it("getServiceConfig renvoie la valeur seedée, sans frais fixe en dollars (lot 5b)", async () => {
    expect(await getServiceConfig("inspection")).toMatchObject({ enabled: true, commissionRate: 0.05 });
    expect((await getServiceConfig("inspection")).fixedFeeUSD).toBeUndefined();
  });
});
