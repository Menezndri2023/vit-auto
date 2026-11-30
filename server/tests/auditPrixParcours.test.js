import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createBooking } from "../controllers/bookingController.js";
import { getListings } from "../controllers/importExportController.js";
import { etatSequestre, declarerReglementDirect, createReservation, createDirectPurchase } from "../controllers/ieTransactionController.js";
import IETransaction from "../models/IETransaction.js";
import ImportCostConfig from "../models/ImportCostConfig.js";
import ExchangeRate from "../models/ExchangeRate.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import Notification from "../models/Notification.js";
import Chat from "../models/Chat.js";
import { calculerEtatMaintenance } from "../utils/maintenanceWatchdog.js";
import { cacheClear } from "../utils/catalogCache.js";
import { codeDePays } from "../utils/countries.js";
import { createUser, createListing, createIETransaction, createDriverDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Audit de lancement (2026-11-30) : prix, catalogue export, parcours
// d'importation jusqu'à la livraison, parcours chauffeur.
const appel = async (fn, opts) => { const m = mockReqRes(opts); await fn(m.req, m.res); return m.res; };
const ANNEE = new Date().getFullYear();
const MAROC = { country: "Maroc", active: true, maxVehicleAgeYears: 5, customsDutyPercent: 17.5, vatPercent: 20 };

describe("Chauffeur : seul un profil approuvé est réservable", () => {
  for (const status of ["pending", "rejected", "archived"]) {
    it(`profil ${status} → 409, aucune réservation`, async () => {
      const client = await createUser({ role: "client", emailVerified: true });
      const driver = await createDriverDoc({ status });
      const date = new Date(Date.now() + 7 * 864e5).toISOString();
      const res = await appel(createBooking, { user: client, body: {
        type: "chauffeur", driverId: String(driver._id), chauffeur: { date, unite: "heure", quantite: 2 },
        clientInfo: { firstName: "A", lastName: "B", email: "a@example.test", passportNumber: "P1" },
      } });
      expect(res.statusCode).toBe(409);
      expect(res.body.message).toBe("Chauffeur non disponible.");
    });
  }
});

describe("Catalogue export : la limite d'âge légale du pays du visiteur", () => {
  beforeEach(() => cacheClear());

  it("un visiteur marocain ne voit pas un véhicule de plus de 5 ans à importer ; il voit le récent et celui situé au Maroc", async () => {
    await ImportCostConfig.create(MAROC);
    const recent = await createListing({ year: ANNEE - 2, availableIn: ["Maroc"], sourceCountry: "Chine", currency: "USD" });
    const ancien = await createListing({ year: ANNEE - 8, availableIn: ["Maroc"], sourceCountry: "Chine", currency: "USD" });
    const local = await createListing({ year: ANNEE - 9, availableIn: [], sourceCountry: "Maroc", currency: "USD" });
    const res = await appel(getListings, { query: { country: "MA" } });
    const ids = res.body.listings.map((l) => String(l._id));
    expect(ids).toContain(String(recent._id));
    expect(ids).toContain(String(local._id));
    expect(ids).not.toContain(String(ancien._id));
    expect(res.body.total).toBe(2);
  });

  it("pays sans limite d'âge : tout reste visible ; les cinq destinations d'Afrique de l'Ouest sont reconnues", async () => {
    const ancien = await createListing({ year: ANNEE - 8, availableIn: ["Togo"], sourceCountry: "Chine", currency: "USD" });
    const ailleurs = await createListing({ year: ANNEE - 1, availableIn: ["Maroc"], sourceCountry: "Chine", currency: "USD" });
    const ids = (await appel(getListings, { query: { country: "TG" } })).body.listings.map((l) => String(l._id));
    expect(ids).toEqual([String(ancien._id)]);
    expect(ids).not.toContain(String(ailleurs._id));
    expect(["BJ", "TG", "GN", "GH", "NG"].map((c) => codeDePays(c))).toEqual(["BJ", "TG", "GN", "GH", "NG"]);
    expect(codeDePays("Bénin")).toBe("BJ");
    expect(codeDePays("cote d'ivoire")).toBe("CI");
  });
});

describe("Import : une importation interdite n'est ni réservable ni achetable", () => {
  it("réservation et achat direct refusés (IMPORT_INTERDIT), sans transaction ni conversation créées", async () => {
    await ImportCostConfig.create(MAROC);
    const client = await createUser({ role: "client", emailVerified: true });
    const listing = await createListing({ year: ANNEE - 8, availableIn: ["Maroc"], sourceCountry: "Chine", currency: "USD", stockQty: 1 });
    const chatsAvant = await Chat.countDocuments();
    const r = await appel(createReservation, { user: client, body: { listingId: String(listing._id), destCountry: "Maroc" } });
    expect(r.status).toHaveBeenCalledWith(409);
    expect(r.body).toMatchObject({ code: "IMPORT_INTERDIT", message: expect.stringContaining("5 ans") });
    const d = await appel(createDirectPurchase, { user: client, body: { listingId: String(listing._id), destCountry: "Maroc" } });
    expect(d.status).toHaveBeenCalledWith(409);
    expect(d.body.code).toBe("IMPORT_INTERDIT");
    expect(await IETransaction.countDocuments({ listing: listing._id })).toBe(0);
    expect(await Chat.countDocuments()).toBe(chatsAvant);
  });
});

describe("Import, règlement direct : la confirmation du vendeur lance la logistique", () => {
  beforeEach(() => { etatSequestre.actif = false; });
  afterEach(() => { etatSequestre.actif = true; });

  const pret = async (extra = {}) => {
    const client = await createUser({ role: "client" });
    const partner = await createUser({ role: "partenaire", isFounder: true });
    const tx = await createIETransaction({ client: client._id, partner: partner._id, status: "payment_pending", destCountry: "Maroc",
      reglementDirect: { etat: "payment_declared", declareParAcheteurLe: new Date() }, ...extra });
    return { client, partner, tx };
  };

  it("transitaire marocain (pays en CODE) assigné pour une destination donnée par son NOM ; rapport d'inspection demandé", async () => {
    const { partner, tx } = await pret();
    const transitaire = await createUser({ role: "partenaire", firstName: "Hamid" });
    await PartnerOnboarding.create({ userId: transitaire._id, partnerType: "transitaire_logistique", status: "actif", country: "MA" });
    const r = await appel(declarerReglementDirect, { user: partner, params: { id: String(tx._id) }, body: {} });
    expect(r.status).not.toHaveBeenCalledWith(409);
    const apres = await IETransaction.findById(tx._id).lean();
    expect(apres.status).toBe("preparing");
    expect(apres.assignment).toMatchObject({ mode: "transitaire", autoAssigned: true });
    expect(String(apres.assignment.assignedTo)).toBe(String(transitaire._id));
    expect(await Notification.countDocuments({ user: transitaire._id })).toBeGreaterThan(0);
    expect(await Notification.findOne({ user: partner._id, titre: /inspection/i }).lean()).toBeTruthy();
  });

  it("un dossier déjà confié par un admin n'est pas réattribué", async () => {
    const agent = await createUser({ role: "admin" });
    const { partner, tx } = await pret({ assignment: { mode: "agent", assignedTo: agent._id, assignedAt: new Date() } });
    const transitaire = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({ userId: transitaire._id, partnerType: "transitaire_logistique", status: "actif", country: "MA" });
    await appel(declarerReglementDirect, { user: partner, params: { id: String(tx._id) }, body: {} });
    const apres = await IETransaction.findById(tx._id).lean();
    expect(apres.assignment.mode).toBe("agent");
    expect(String(apres.assignment.assignedTo)).toBe(String(agent._id));
  });
});

describe("Veille : taux de change vieillissants", () => {
  it("ok quand les taux sont récents ; attention au-delà de 30 jours ; critique au-delà de 90", async () => {
    const maintenant = new Date();
    await ExchangeRate.create({ code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 10, active: true });
    const c = (await calculerEtatMaintenance(maintenant)).find((x) => x.id === "taux_de_change");
    expect(c).toMatchObject({ niveau: "ok", valeur: 0 });

    await ExchangeRate.collection.updateOne({ code: "MAD" }, { $set: { updatedAt: new Date(maintenant - 45 * 864e5) } });
    const a = (await calculerEtatMaintenance(maintenant)).find((x) => x.id === "taux_de_change");
    expect(a).toMatchObject({ niveau: "attention", valeur: 1 });
    expect(a.detail).toContain("MAD");

    await ExchangeRate.collection.updateOne({ code: "MAD" }, { $set: { updatedAt: new Date(maintenant - 130 * 864e5) } });
    expect((await calculerEtatMaintenance(maintenant)).find((x) => x.id === "taux_de_change").niveau).toBe("critique");
  });
});
