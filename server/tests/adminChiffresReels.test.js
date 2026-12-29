import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import User from "../models/User.js";
import Subscription from "../models/Subscription.js";
import { getAdminStats } from "../controllers/usersController.js";
import { getAnalytics } from "../controllers/analyticsController.js";
import { getAdminVitrines } from "../controllers/pmsController.js";
import { adminStats as statsFondateurs } from "../controllers/partnerOnboardingController.js";
import { createUser, createVehicleDoc, createActivityDoc, makeTestPartnerBusiness } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Audit de l'administration du 29/12/2026, mesuré sur une copie de la
// production : la Vue d'ensemble annonçait 29 partenaires et 461 annonces
// quand la Direction en comptait 22 et 406 (comptes de test et annonces de
// démonstration mêlés), l'onglet Vitrines restait vide pour 22 partenaires
// réels (il ne lisait que les showrooms de l'espace pro, 0 en production), et
// un dossier Fondateur dont le compte n'existait plus comptait parmi les actifs,
// et le compte de démonstration (140 annonces de démonstration) passait pour un
// partenaire réel.

async function semer() {
  const loueur = await createUser({ role: "partenaire", firstName: "Karim", lastName: "Atlas", country: "MA", partnerActivity: "loueur" });
  const vide = await createUser({ role: "partenaire", firstName: "Sara", lastName: "Vide", country: "MA", partnerActivity: "loisirs" });
  const testeur = await createUser({ role: "partenaire", firstName: "Compte", lastName: "Test", isTestAccount: true });
  const demo = await createUser({ role: "partenaire", email: "demonstration@vit-auto.com" });
  await createVehicleDoc({ owner: demo._id, demo: true });
  const client = await createUser({ role: "client" });
  const clientTest = await createUser({ role: "client", isTestAccount: true });
  await makeTestPartnerBusiness(loueur._id, { companyName: "Atlas Location" });
  await createVehicleDoc({ owner: loueur._id });
  await createVehicleDoc({ owner: loueur._id });
  await createVehicleDoc({ owner: loueur._id, demo: true });
  await createVehicleDoc({ owner: testeur._id });
  await createActivityDoc({ owner: loueur._id, available: true });
  await Booking.collection.insertMany([
    { type: "location", status: "completed", client: client._id, montantTotal: 1200, devise: "MAD", createdAt: new Date(), updatedAt: new Date() },
    { type: "location", status: "completed", client: clientTest._id, montantTotal: 9999, devise: "MAD", createdAt: new Date(), updatedAt: new Date() },
  ]);
  return { loueur, vide, testeur };
}

describe("Administration : chiffres réels (comptes de test et démonstrations exclus)", () => {
  it("Vue d'ensemble : partenaires, véhicules et commandes réels, exclusions annoncées", async () => {
    await semer();
    const { req, res } = mockReqRes({ query: {} });
    await getAdminStats(req, res);
    expect(res.body.users.partenaires).toBe(2);
    expect(res.body.users.clients).toBe(1);
    expect(res.body.vehicles.approved).toBe(2);
    expect(res.body.bookings.total).toBe(1);
    expect(res.body.bookings.completed).toBe(1);
    expect(res.body.bookings.byType).toEqual([{ _id: "location", count: 1 }]);
    expect(res.body.exclus).toEqual({ comptesTest: 2, annoncesDemo: 2 });
  });

  it("Statistiques : inscriptions et chiffre d'affaires sans les comptes de test ni les administrateurs", async () => {
    await semer();
    await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ query: {} });
    await getAnalytics(req, res);
    expect(res.body.monthlyUsers.reduce((n, m) => n + m.count, 0)).toBe(3);
    expect(res.body.byCurrency).toEqual([{ currency: "MAD", total: 1200, count: 1 }]);
    expect(res.body.monthlyBookings.reduce((n, m) => n + m.count, 0)).toBe(1);
  });

  it("Vitrines : tous les partenaires réels, offres en ligne par métier, adresse de la page", async () => {
    const { loueur, vide } = await semer();
    const { req, res } = mockReqRes({ query: {} });
    await getAdminVitrines(req, res);
    expect(res.body.resume).toMatchObject({ partenaires: 2, avecOffresEnLigne: 1, sansOffre: 1, offresEnLigne: 4, showrooms: 0 });
    const [premier, second] = res.body.vitrines;
    expect(String(premier._id)).toBe(String(loueur._id));
    expect(premier.entreprise).toBe("Atlas Location");
    expect(premier.offres).toMatchObject({ vehicules: 3, activites: 1, total: 4 });
    expect(premier.adresse).toBe(`/partner/${loueur._id}`);
    expect(String(second._id)).toBe(String(vide._id));
    expect(second.offres.total).toBe(0);
    expect(res.body.vitrines.some((v) => v.nom === "Test")).toBe(false);
    expect(res.body.vitrines.some((v) => v.email === "demonstration@vit-auto.com")).toBe(false);
    expect(premier.formule).toEqual({ code: "free", libelle: "Gratuit", origine: "gratuit", jusqua: null });
    expect(res.body.resume.parFormule).toEqual({ gratuit: 2 });
  });

  it("Vitrines : formule en vigueur — Offre Fondateur en cours = Pro offert, abonnement payant actif", async () => {
    const { loueur, vide } = await semer();
    await PartnerOnboarding.collection.insertOne({ isFoundingPartner: true, status: "accord_signe", partnerType: "agence_location", userId: loueur._id, commissions: { lockedAt: new Date() } });
    await User.updateOne({ _id: loueur._id }, { isFounder: true });
    const fin = new Date(Date.now() + 90 * 86400000);
    await Subscription.collection.insertOne({ vendor: vide._id, plan: "exportateur", planDetails: { isActive: true, endDate: fin } });
    const { req, res } = mockReqRes({ query: {} });
    await getAdminVitrines(req, res);
    const de = (id) => res.body.vitrines.find((v) => String(v._id) === String(id)).formule;
    expect(de(loueur._id)).toMatchObject({ code: "business", libelle: "Pro", origine: "fondateur" });
    expect(new Date(de(loueur._id).jusqua) > new Date(Date.now() + 300 * 86400000)).toBe(true);
    expect(de(vide._id)).toMatchObject({ code: "exportateur", libelle: "Premium", origine: "abonnement" });
    expect(res.body.resume.parFormule).toEqual({ fondateur: 1, Premium: 1 });
  });

  it("Fondateurs actifs : un dossier dont le compte n'existe plus n'est pas compté", async () => {
    const { loueur } = await semer();
    const verrou = { isFoundingPartner: true, status: "accord_signe", partnerType: "agence_location", commissions: { lockedAt: new Date() } };
    await PartnerOnboarding.collection.insertMany([
      { ...verrou, userId: loueur._id },
      { ...verrou, userId: new mongoose.Types.ObjectId() },
    ]);
    const { req, res } = mockReqRes({ query: {} });
    await statsFondateurs(req, res);
    expect(res.body.total).toBe(2);
    expect(res.body.activeFounders).toBe(1);
  });
});
