import { describe, it, expect, beforeEach } from "vitest";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import Vehicle from "../models/Vehicle.js";
import Booking from "../models/Booking.js";
import {
  annonceEnUSD, conversionVersDevise, deviseDesPrix, normaliserSaisiePrix, deviseDeLAnnonce, montantAnnonceEnUSD,
} from "../utils/prixAnnonce.js";
import { createVehicle, updateVehicle, updateSeasonalRates, updatePromotion, getVehicles } from "../controllers/vehicleController.js";
import { createBooking } from "../controllers/bookingController.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 2 du retrait de l'USD (exploitant, 2026-12-03) : les montants d'une
// annonce sont enregistrés dans la devise de son pays ; le dollar n'est plus
// qu'un pivot de calcul (réservations encore en USD jusqu'au lot 3).
const TAUX = [
  { code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 10, active: true },
  { code: "EUR", name: "Euro", symbol: "€", rateFromUSD: 0.9, active: true },
  { code: "XOF", name: "Franc CFA", symbol: "FCFA", rateFromUSD: 600, active: true },
];
const PAYS = [
  { code: "MA", name: "Maroc", defaultCurrency: "MAD", active: true },
  { code: "FR", name: "France", defaultCurrency: "EUR", active: true },
  { code: "CI", name: "Côte d'Ivoire", defaultCurrency: "XOF", active: true },
];

const FAKE_DOC_IMAGE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const documents = { identity: { type: "cni", frontImage: FAKE_DOC_IMAGE }, license: { frontImage: FAKE_DOC_IMAGE } };
const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };

const annonceMinimale = (extra = {}) => ({
  title: "Dacia Logan", marque: "Dacia", modele: "Logan", annee: 2022, type: "location",
  vehicleType: "Berline", carburant: "Diesel", transmission: "Manuelle", ville: "Casablanca",
  contactNom: "Agence", contactTel: "+212600000000", description: "Berline économique, entretenue, climatisée.",
  images: ["https://ik.imagekit.io/demo/a.jpg"], ...extra,
});

describe("prixAnnonce — utilitaire", () => {
  beforeEach(async () => {
    await ExchangeRate.insertMany(TAUX);
    await CountryConfig.insertMany(PAYS);
  });

  it("devise des montants : prixDevise, USD pour une annonce pas encore convertie", () => {
    expect(deviseDesPrix({ prixDevise: "mad" })).toBe("MAD");
    expect(deviseDesPrix({})).toBe("USD");
  });

  it("devise d'une annonce = devise de son pays", async () => {
    expect(await deviseDeLAnnonce({ country: "FR" })).toBe("EUR");
    expect(await deviseDeLAnnonce({ country: "CI" })).toBe("XOF");
    expect(await deviseDeLAnnonce({})).toBe("MAD");
  });

  it("la saisie tapée fait foi ; un montant seul est lu en USD (ancien format) ou dans prixDevise", async () => {
    const tape = await normaliserSaisiePrix({ pricePerDay: 30.25, pricePerDayEntered: 300, priceEntryCurrency: "MAD", caution: 500 }, "MAD");
    expect(tape.pricePerDay).toBe(300);
    expect(tape.pricePerDayEntered).toBe(300);
    expect(tape.caution).toBe(5000); // 500 USD (ancien format) → 5 000 DH
    expect(tape.prixDevise).toBe("MAD");

    const enDH = await normaliserSaisiePrix({ pricePerDay: 450, prixDevise: "MAD" }, "MAD");
    expect(enDH.pricePerDay).toBe(450);

    const leasing = await normaliserSaisiePrix({ leasing: { disponible: true, apportInitial: 1000, mensualite: 250.5 } }, "EUR");
    expect(leasing.leasing).toMatchObject({ disponible: true, apportInitial: 900, mensualite: 225.45 });
  });

  it("annonceEnUSD : pivot de calcul, jamais enregistré", async () => {
    const v = { prixDevise: "MAD", pricePerDay: 300, caution: 5000, seasonalRates: [{ pricePerDay: 400 }], promotions: [{ type: "fixed", value: 100 }, { type: "percent", value: 10 }], leasing: { apportInitial: 20000, mensualite: 3000 } };
    const usd = await annonceEnUSD(v);
    expect(usd.pricePerDay).toBe(30);
    expect(usd.caution).toBe(500);
    expect(usd.seasonalRates[0].pricePerDay).toBe(40);
    expect(usd.promotions[0].value).toBe(10);
    expect(usd.promotions[1].value).toBe(10); // pourcentage inchangé
    expect(usd.leasing).toMatchObject({ apportInitial: 2000, mensualite: 300 });
    expect(v.pricePerDay).toBe(300); // l'annonce reçue n'est pas modifiée
    expect(await montantAnnonceEnUSD({}, 42)).toBe(42);
  });

  it("conversion d'une ancienne annonce : montant exact saisi repris, sinon taux du jour arrondi", async () => {
    const set = await conversionVersDevise({
      pricePerDay: 30.25, pricePerDayEntered: 300, priceEntryCurrency: "MAD",
      caution: 812.34, cautionEntered: null, pricePerMonth: 700,
      seasonalRates: [{ pricePerDay: 45.37, pricePerDayEntered: 450, priceEntryCurrency: "MAD" }, { pricePerDay: 50 }],
      promotions: [{ type: "fixed", value: 12.34 }],
    }, "MAD");
    expect(set).toMatchObject({ prixDevise: "MAD", currency: "MAD", priceEntryCurrency: "MAD", pricePerDay: 300, caution: 8123, pricePerMonth: 7000 });
    expect(set.seasonalRates.map((r) => r.pricePerDay)).toEqual([450, 500]);
    expect(set.promotions[0].value).toBe(123);

    const eur = await conversionVersDevise({ pricePerDay: 111.11, priceEntryCurrency: null }, "EUR");
    expect(eur.pricePerDay).toBe(100); // 111,11 × 0,9 = 99,999 → 100,00 €
    expect(await conversionVersDevise({ prixDevise: "MAD", priceEntryCurrency: "MAD", pricePerDay: 300 }, "MAD")).toBeNull();
  });
});

describe("Annonces dans la devise de leur pays — parcours", () => {
  beforeEach(async () => {
    await ExchangeRate.insertMany(TAUX);
    await CountryConfig.insertMany(PAYS);
  });

  it("publication au Maroc : 300 DH tapés = 300 DH enregistrés, aucun USD", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const { req, res } = mockReqRes({ user: p, body: annonceMinimale({ pricePerDay: 30.25, pricePerDayEntered: 300, cautionEntered: 5000, caution: 504.2, priceEntryCurrency: "MAD" }) });
    await createVehicle(req, res);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v).toMatchObject({ prixDevise: "MAD", currency: "MAD", pricePerDay: 300, pricePerDayEntered: 300, caution: 5000 });
  });

  it("publication en France : montants en euros", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "FR" });
    const { req, res } = mockReqRes({ user: p, body: annonceMinimale({ ville: "Nice", pricePerDayEntered: 45, pricePerDay: 50, priceEntryCurrency: "EUR" }) });
    await createVehicle(req, res);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v).toMatchObject({ prixDevise: "EUR", pricePerDay: 45 });
  });

  it("sans taux pour la devise du pays, la publication passe quand même (ancien format USD)", async () => {
    await ExchangeRate.deleteMany({ code: "XOF" });
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "CI" });
    const { req, res } = mockReqRes({ user: p, body: annonceMinimale({ ville: "Abidjan", pricePerDay: 40 }) });
    await createVehicle(req, res);
    expect(res.status).not.toHaveBeenCalledWith(503);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v.prixDevise ?? null).toBeNull();
    expect(v.pricePerDay).toBe(40);
  });

  it("modifier une ancienne annonce en USD la convertit entièrement dans la devise du pays", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", pricePerDay: 30, caution: 500, pricePerDayEntered: 300, priceEntryCurrency: "MAD" });
    const { req, res } = mockReqRes({ user: p, params: { id: String(v._id) }, body: { title: "Dacia Logan diesel" } });
    await updateVehicle(req, res);
    const apres = await Vehicle.findById(v._id).lean();
    expect(apres).toMatchObject({ prixDevise: "MAD", pricePerDay: 300, caution: 5000, title: "Dacia Logan diesel" });

    // Nouveau prix tapé en DH : enregistré tel quel.
    const r2 = mockReqRes({ user: p, params: { id: String(v._id) }, body: { pricePerDay: 35, pricePerDayEntered: 350, priceEntryCurrency: "MAD" } });
    await updateVehicle(r2.req, r2.res);
    expect((await Vehicle.findById(v._id).lean()).pricePerDay).toBe(350);
  });

  it("tarifs saisonniers et remise fixe dans la devise de l'annonce", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", prixDevise: "MAD", currency: "MAD", priceEntryCurrency: "MAD", pricePerDay: 300 });
    const s = mockReqRes({ user: p, params: { id: String(v._id) }, body: { rules: [{ startMonth: 7, startDay: 1, endMonth: 8, endDay: 31, pricePerDay: 45.5, pricePerDayEntered: 450, priceEntryCurrency: "MAD" }] } });
    await updateSeasonalRates(s.req, s.res);
    const r = mockReqRes({ user: p, params: { id: String(v._id) }, body: { prixDevise: "MAD", rules: [{ type: "fixed", value: 200, minDays: 3 }] } });
    await updatePromotion(r.req, r.res);
    const apres = await Vehicle.findById(v._id).lean();
    expect(apres.seasonalRates[0]).toMatchObject({ pricePerDay: 450, priceEntryCurrency: "MAD" });
    expect(apres.promotions[0].value).toBe(200);
  });

  // Formulaires sans pivot USD (2026-12-06) : tout part tel que tapé, avec
  // `prixDevise` — leasing et crédit compris, jamais relus en USD.
  it("formulaire de vente : prix, apport et mensualité tapés en DH enregistrés tels quels", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const { req, res } = mockReqRes({ user: p, body: annonceMinimale({
      type: "vente", priceForSale: 150000, priceForSaleEntered: 150000, priceEntryCurrency: "MAD", prixDevise: "MAD",
      leasing: { disponible: true, apportInitial: 30000, mensualite: 3500, duree: 36, tauxInteret: 8 },
      credit: { disponible: true, apportInitial: 20000, mensualite: 4200, duree: 48, tauxInteret: 7 },
    }) });
    await createVehicle(req, res);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v).toMatchObject({ prixDevise: "MAD", priceForSale: 150000 });
    expect(v.leasing).toMatchObject({ apportInitial: 30000, mensualite: 3500 });
    expect(v.credit).toMatchObject({ apportInitial: 20000, mensualite: 4200 });
  });

  it("formulaire de modification et saisons : montants tapés + prixDevise, sans conversion", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", prixDevise: "MAD", currency: "MAD", priceEntryCurrency: "MAD", pricePerDay: 300, caution: 5000 });
    const m = mockReqRes({ user: p, params: { id: String(v._id) }, body: {
      pricePerDay: 320, pricePerDayEntered: 320, caution: 4000, cautionEntered: 4000, pricePerWeek: 1900, pricePerWeekEntered: 1900,
      priceEntryCurrency: "MAD", prixDevise: "MAD",
    } });
    await updateVehicle(m.req, m.res);
    const s = mockReqRes({ user: p, params: { id: String(v._id) }, body: { prixDevise: "MAD", rules: [{ startMonth: 7, startDay: 1, endMonth: 8, endDay: 31, pricePerDay: 450, pricePerDayEntered: 450, priceEntryCurrency: "MAD" }] } });
    await updateSeasonalRates(s.req, s.res);
    const apres = await Vehicle.findById(v._id).lean();
    expect(apres).toMatchObject({ prixDevise: "MAD", pricePerDay: 320, caution: 4000, pricePerWeek: 1900 });
    expect(apres.seasonalRates[0].pricePerDay).toBe(450);
  });

  it("filtre de prix du catalogue : bornes en USD comparées dans la devise de chaque annonce", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" } });
    const base = { owner: p._id, status: "approved", available: true, type: "location" };
    await createVehicleDoc({ ...base, title: "DH 300", country: "MA", prixDevise: "MAD", pricePerDay: 300 }); // 30 USD
    await createVehicleDoc({ ...base, title: "EUR 90", country: "FR", prixDevise: "EUR", pricePerDay: 90 }); // 100 USD
    await createVehicleDoc({ ...base, title: "USD 20", country: "MA", pricePerDay: 20 }); // ancienne annonce
    const { req, res } = mockReqRes({ query: { maxPrice: "50", limit: "50" } });
    await getVehicles(req, res);
    const titres = (res.body.vehicles || res.body.data || []).map((v) => v.title).sort();
    expect(titres).toEqual(["DH 300", "USD 20"]);
  });

  it("réservation : montant et caution en DH, sans conversion (lot 3b-2)", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const client = await createUser({ role: "client", emailVerified: true });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", prixDevise: "MAD", currency: "MAD", pricePerDay: 300, caution: 5000 });
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "location", clientInfo, documents, vehicleId: String(v._id), location: { days: 2, startDate: "2027-05-10", endDate: "2027-05-12" } },
    });
    await createBooking(req, res);
    const b = await Booking.findOne({ vehicle: v._id }).lean();
    expect(b).toBeTruthy();
    // Lot 3b-2 : la réservation est dans la devise de l'annonce, plus en USD.
    expect(b).toMatchObject({ devise: "MAD", montantBase: 600, cautionAmount: 5000 });
  });
});
