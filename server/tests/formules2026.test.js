import { describe, it, expect } from "vitest";
import { planEffectif } from "../services/planAccess.js";
import { rangDeClassement, synchroniserRangAnnonces } from "../services/fondateur.js";
import { resolveCommissionRate, grilleGratuit, commissionsDuPartenaire } from "../services/pricingEngine.js";
import { getMySubscription, activatePlan } from "../controllers/subscriptionController.js";
import { PLAN_RANK } from "../constants/subscriptionPlans.js";
import Vehicle from "../models/Vehicle.js";
import PricingConfig from "../models/PricingConfig.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { createUser, createVehicleDoc, donnerPalier, rendreFondateur } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Formules du 2026-12-11 (exploitant) : Gratuit, Espace Pro (Pro / Premium),
// Offre Partenaire = l'Espace Pro offert 12 mois + commission réduite.

describe("Offre Partenaire = Espace Pro offert", () => {
  it("un fondateur en cours a le plan effectif Pro ; un abonné Premium garde le Premium", async () => {
    const f = await createUser({ role: "partenaire" });
    await rendreFondateur(f);
    expect(await planEffectif(f._id)).toBe("business");

    const fp = await createUser({ role: "partenaire" });
    await rendreFondateur(fp);
    await donnerPalier(fp, "exportateur");
    expect(await planEffectif(fp._id)).toBe("exportateur");

    // Douze mois écoulés : retour au gratuit.
    const ancien = await createUser({ role: "partenaire" });
    await rendreFondateur(ancien, { signeLe: new Date(Date.now() - 400 * 24 * 3600 * 1000) });
    expect(await planEffectif(ancien._id)).toBe("free");
  });

  it("un fondateur reçoit les 4 mises en avant incluses du Pro, un gratuit aucune", async () => {
    const f = await createUser({ role: "partenaire" });
    await rendreFondateur(f);
    const a = mockReqRes({ user: f });
    await getMySubscription(a.req, a.res);
    expect(a.res.body.includedBoosts).toMatchObject({ total: 4, restants: 4 });

    const g = await createUser({ role: "partenaire" });
    const b = mockReqRes({ user: g });
    await getMySubscription(b.req, b.res);
    expect(b.res.body.includedBoosts.total).toBe(0);

    const prem = await createUser({ role: "partenaire" });
    await donnerPalier(prem, "exportateur");
    const c = mockReqRes({ user: prem });
    await getMySubscription(c.req, c.res);
    expect(c.res.body.includedBoosts.total).toBe(10);
  });

  it("classement : un fondateur est classé Pro jusqu'à la fin de son offre, dès la signature", async () => {
    const f = await createUser({ role: "partenaire" });
    const v = await createVehicleDoc({ owner: f._id });
    await rendreFondateur(f);
    const rang = await synchroniserRangAnnonces(f._id);
    expect(rang.ownerPlanRank).toBe(PLAN_RANK.business);
    const relu = await Vehicle.findById(v._id).lean();
    expect(relu.ownerPlanRank).toBe(PLAN_RANK.business);
    expect(relu.ownerPlanUntil.getTime()).toBeGreaterThan(Date.now() + 300 * 24 * 3600 * 1000);

    // Un abonné Premium fondateur garde le rang Premium.
    const r = await rangDeClassement(f._id, "exportateur", new Date(Date.now() + 30 * 24 * 3600 * 1000));
    expect(r.ownerPlanRank).toBe(PLAN_RANK.exportateur);
    // Sans offre ni abonnement : rang 0.
    const g = await createUser({ role: "partenaire" });
    expect(await rangDeClassement(g._id, "free", null)).toEqual({ ownerPlanRank: 0, ownerPlanUntil: null });
  });

  it("l'ancien Essentiel n'est plus en vente", async () => {
    const p = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user: p, body: { planTier: "individuel_plus", paymentMethod: "virement" } });
    await activatePlan(req, res);
    expect(res.statusCode).toBe(400);
  });
});

// Grille GRATUIT dès maintenant (exploitant, 23/12/2026) : comptes créés
// depuis `gratuitDepuis` la paient dès l'inscription ; comptes plus anciens
// à la fin du préavis (`gratuitAnciensDepuis`). Dates posées par chaque test,
// indépendantes de l'horloge.
const JOUR = 24 * 3600 * 1000;
async function poserDates(nouveaux, anciens) {
  await PricingConfig.updateOne({ key: "global" }, { $set: {
    "commissions.standard": DEFAULT_PRICING_CONFIG.commissions.standard,
    "commissions.premium": DEFAULT_PRICING_CONFIG.commissions.premium,
    "commissions.gratuitDepuis": nouveaux, "commissions.gratuitAnciensDepuis": anciens,
    foundingPartner: DEFAULT_PRICING_CONFIG.foundingPartner,
  } }, { upsert: true });
}
async function compteAncien(joursAvant = 10) {
  const u = await createUser({ role: "partenaire" });
  const createdAt = new Date(Date.now() - joursAvant * JOUR);
  await u.collection.updateOne({ _id: u._id }, { $set: { createdAt } });
  u.createdAt = createdAt; // l'objet renvoyé reflète la date réellement en base
  return u;
}

describe("Grille de commission GRATUIT (dès maintenant, préavis pour les comptes existants)", () => {
  it("nouveau compte gratuit : 15/15/15/3/7/7 dès l'inscription ; abonné et fondateur gardent la grille standard", async () => {
    await poserDates(new Date(Date.now() - JOUR), new Date(Date.now() + 30 * JOUR));
    const g = await createUser({ role: "partenaire" });
    const attendu = { location: 0.15, chauffeur: 0.15, activite: 0.15, essai: 0.03, piece: 0.07, leasing: 0.07, import_export: 0.05 };
    for (const [type, taux] of Object.entries(attendu)) {
      expect(await resolveCommissionRate(type, g._id), type).toBe(taux);
    }

    const abonne = await createUser({ role: "partenaire" });
    await donnerPalier(abonne, "business");
    expect(await resolveCommissionRate("location", abonne._id)).toBe(0.10);

    const f = await createUser({ role: "partenaire" });
    await rendreFondateur(f);
    expect(await resolveCommissionRate("location", f._id)).toBe(0.10);
    // Leasing hors barème fondateur : grille actuelle, pas la grille gratuit.
    expect(await resolveCommissionRate("leasing", f._id)).toBe(0.05);
  });

  it("compte créé avant : grille standard pendant le préavis, grille gratuit à sa fin", async () => {
    const anciens = new Date(Date.now() + 30 * JOUR);
    await poserDates(new Date(Date.now() - JOUR), anciens);
    const a = await compteAncien();
    expect(await resolveCommissionRate("location", a._id)).toBe(0.10);
    expect(await resolveCommissionRate("essai", a._id)).toBe(0.02);
    expect(await resolveCommissionRate("location", a._id, new Date(anciens.getTime() + 1000))).toBe(0.15);
    expect(grilleGratuit(await PricingConfig.findOne({ key: "global" }).lean(), new Date(), a.createdAt)).toBeNull();
    // Date d'effet des anciens jamais avant celle des nouveaux.
    expect(grilleGratuit({ commissions: { gratuitDepuis: new Date(Date.now() + JOUR), gratuitAnciensDepuis: new Date(Date.now() - JOUR) } }, new Date(), null)).toBeNull();
  });

  it("carte « Ma formule » : grille future seulement pour un compte en préavis", async () => {
    const anciens = new Date(Date.now() + 30 * JOUR);
    await poserDates(new Date(Date.now() - JOUR), anciens);
    const a = await compteAncien();
    const ca = await commissionsDuPartenaire(a._id);
    expect(ca.actuelle).toMatchObject({ location: 0.10, essai: 0.02, piece: 0.05, import_export: 0.03 });
    expect(ca.future).toMatchObject({ location: 0.15, chauffeur: 0.15, activite: 0.15, essai: 0.03, piece: 0.07, leasing: 0.07, import_export: 0.05 });
    expect(new Date(ca.aPartirDu).toISOString()).toBe(anciens.toISOString());

    // Nouveau compte : la grille gratuit est déjà l'actuelle, rien à venir ;
    // les taux qu'il aurait avec l'Espace Pro sont joints.
    const n = await createUser({ role: "partenaire" });
    expect(await commissionsDuPartenaire(n._id)).toEqual({ actuelle: ca.future, avecPro: ca.actuelle });

    const abonne = await compteAncien();
    await donnerPalier(abonne, "business");
    const cb = await commissionsDuPartenaire(abonne._id);
    expect(cb.actuelle.location).toBe(0.10);
    expect(cb.future).toBeUndefined();

    const f = await compteAncien();
    await rendreFondateur(f);
    const cf = await commissionsDuPartenaire(f._id);
    expect(cf.actuelle.location).toBe(DEFAULT_PRICING_CONFIG.foundingPartner.entreprise.location);
    expect(cf.future).toBeUndefined();

    // Renvoyée par /api/subscriptions/me.
    const { req, res } = mockReqRes({ user: a });
    await getMySubscription(req, res);
    expect(res.body.commissions.future.location).toBe(0.15);
  });

  it("un document de configuration sans grille gratuit ni dates retombe sur les valeurs par défaut ; l'admin peut la modifier", async () => {
    // Document « production » antérieur : ni commissions.gratuit ni dates.
    await PricingConfig.collection.insertOne({ key: "global", commissions: {
      standard: DEFAULT_PRICING_CONFIG.commissions.standard, premium: DEFAULT_PRICING_CONFIG.commissions.premium,
    }, foundingPartner: DEFAULT_PRICING_CONFIG.foundingPartner });
    const g = await createUser({ role: "partenaire" });
    const APRES = new Date(new Date(DEFAULT_PRICING_CONFIG.commissions.gratuitAnciensDepuis).getTime() + 1000);
    expect(await resolveCommissionRate("location", g._id, APRES)).toBe(0.15);

    await PricingConfig.updateOne({ key: "global" }, { $set: { "commissions.gratuit.location": 0.12 } });
    const relu = await PricingConfig.findOne({ key: "global" }).lean();
    expect(relu.commissions.gratuit.location).toBe(0.12); // déclaré au schéma (Mongoose strict)
    expect(await resolveCommissionRate("location", g._id, APRES)).toBe(0.12);
  });
});
