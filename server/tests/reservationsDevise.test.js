import { describe, it, expect, beforeEach } from "vitest";
import { createBooking, adminForceComplete, modifyBookingDates, getPartnerStats, getPartnerAnalytics } from "../controllers/bookingController.js";
import { generatePartnerInvoice } from "../controllers/invoiceController.js";
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import { montantContrat, construireEcheancier } from "../services/miseADisposition.js";
import { figerModalites } from "../services/payment/modalites.js";
import { getConfig } from "../services/pricingEngine.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 3b-2 (exploitant, 2026-12-03 : « zéro conversion ») : une réservation
// est calculée, enregistrée et facturée dans la devise de l'annonce — DH au
// Maroc, € en France — jamais en USD. Les statistiques ne mélangent jamais
// deux devises.
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };
const documents = { identity: { type: "cni", frontImage: IMG }, license: { frontImage: IMG } };

beforeEach(async () => {
  await ExchangeRate.insertMany([
    { code: "MAD", name: "Dirham", symbol: "DH", rateFromUSD: 10, active: true },
    { code: "EUR", name: "Euro", symbol: "€", rateFromUSD: 0.9, active: true },
  ]);
  await CountryConfig.insertMany([
    { code: "MA", name: "Maroc", defaultCurrency: "MAD" },
    { code: "FR", name: "France", defaultCurrency: "EUR" },
  ]);
});

const louer = async ({ vehicle, client, body = {} }) => {
  const { req, res } = mockReqRes({ user: client, body: {
    type: "location", clientInfo, documents, vehicleId: vehicle._id.toString(),
    location: { days: 3, startDate: "2027-05-01", endDate: "2027-05-04" }, ...body,
  } });
  await createBooking(req, res);
  return res;
};

describe("réservation dans la devise de l'annonce", () => {
  it("location marocaine : 3 jours à 400 DH + GPS de la grille (167 DH/jour) = 1 701 DH, enregistrés en DH", async () => {
    const vehicle = await createVehicleDoc({ country: "MA", prixDevise: "MAD", pricePerDay: 400, caution: 3000 });
    const client = await createUser({ role: "client", emailVerified: true });
    const res = await louer({ vehicle, client, body: { location: { days: 3, startDate: "2027-05-01", endDate: "2027-05-04", options: { gps: true } } } });
    expect(res.statusCode).toBe(201);
    const b = await Booking.findById(res.body.booking._id).lean();
    expect(b).toMatchObject({ devise: "MAD", montantBase: 1200, montantOptions: 501, montantTotal: 1701, cautionAmount: 3000 });
    // Commission et reversement arrondis au dirham, jamais en dollars.
    expect(Number.isInteger(b.commissionAmount)).toBe(true);
    expect(b.partnerPayout + b.commissionAmount).toBe(1701);
  });

  it("location française : 2 jours à 45 € = 90 €", async () => {
    const vehicle = await createVehicleDoc({ country: "FR", prixDevise: "EUR", pricePerDay: 45 });
    const client = await createUser({ role: "client", emailVerified: true });
    const res = await louer({ vehicle, client, body: { location: { days: 2, startDate: "2027-05-01", endDate: "2027-05-03" } } });
    expect(res.statusCode).toBe(201);
    expect(res.body.booking).toMatchObject({ devise: "EUR", montantBase: 90, montantTotal: 90 });
  });

  it("fidélité au Maroc : 100 points = 10 DH, remise plafonnée à 20 % du montant", async () => {
    const vehicle = await createVehicleDoc({ country: "MA", prixDevise: "MAD", pricePerDay: 400 });
    const client = await createUser({ role: "client", emailVerified: true, loyaltyPoints: 5000 });
    const res = await louer({ vehicle, client, body: { pointsToRedeem: 5000 } });
    expect(res.statusCode).toBe(201);
    // 20 % de 1 200 DH = 240 DH = 2 400 points ; le reste du solde est conservé.
    expect(res.body.booking).toMatchObject({ devise: "MAD", loyaltyDiscount: 240, montantTotal: 960 });
    expect((await User.findById(client._id).lean()).loyaltyPoints).toBe(2600);
  });

  it("annonce encore en USD (avant conversion) : réservation en USD comme avant", async () => {
    const vehicle = await createVehicleDoc({ pricePerDay: 40 });
    const client = await createUser({ role: "client", emailVerified: true });
    const res = await louer({ vehicle, client });
    expect(res.statusCode).toBe(201);
    expect(res.body.booking).toMatchObject({ devise: "USD", montantBase: 120 });
  });
});

describe("après la réservation : tout reste dans sa devise", () => {
  const resaDH = async (extra = {}) => {
    const owner = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client", emailVerified: true });
    const vehicle = await createVehicleDoc({ owner: owner._id, country: "MA", prixDevise: "MAD", pricePerDay: 400 });
    const booking = await Booking.create({
      type: "location", status: "pending", client: client._id, clientInfo, vehicle: vehicle._id, devise: "MAD",
      location: { startDate: new Date("2027-06-01"), endDate: new Date("2027-06-03"), days: 2 },
      montantBase: 800, montantTotal: 800, commissionRate: 0.1, commissionAmount: 80, partnerPayout: 720, ...extra,
    });
    return { owner, client, vehicle, booking };
  };

  it("changement de dates : tarif de l'annonce en DH, sans conversion", async () => {
    const { client, booking } = await resaDH();
    const { req, res } = mockReqRes({ user: client, params: { id: String(booking._id) }, body: { startDate: "2027-07-01", endDate: "2027-07-04" } });
    await modifyBookingDates(req, res);
    expect(res.statusCode).toBe(200);
    expect(await Booking.findById(booking._id).lean()).toMatchObject({ devise: "MAD", montantBase: 1200, montantTotal: 1200, commissionAmount: 120 });
  });

  it("montant final saisi en DH (écran à jour) : pris tel quel ; sans devise (ancienne appli, USD) : ramené en DH", async () => {
    const admin = await createUser({ role: "admin" });
    const a = await resaDH({ status: "in_progress" });
    const r1 = mockReqRes({ user: admin, params: { id: String(a.booking._id) }, body: { finalAmount: 950, devise: "MAD", note: "test" } });
    await adminForceComplete(r1.req, r1.res);
    expect(await Booking.findById(a.booking._id).lean()).toMatchObject({ montantTotal: 950, devise: "MAD" });

    const b = await resaDH({ status: "in_progress" });
    const r2 = mockReqRes({ user: admin, params: { id: String(b.booking._id) }, body: { finalAmount: 95, note: "ancienne appli" } });
    await adminForceComplete(r2.req, r2.res);
    expect((await Booking.findById(b.booking._id).lean()).montantTotal).toBe(950);
  });

  it("statistiques partenaire : totaux dans la devise principale, jamais additionnés avec une autre", async () => {
    const { owner, vehicle } = await resaDH({ status: "completed", adminValidation: { status: "approved" } });
    const client = await createUser({ role: "client" });
    await Booking.create({
      type: "location", status: "completed", client: client._id, clientInfo, vehicle: vehicle._id, devise: "MAD",
      adminValidation: { status: "approved" }, montantTotal: 1000, commissionAmount: 100, partnerPayout: 900,
    });
    await Booking.create({
      type: "location", status: "completed", client: client._id, clientInfo, vehicle: vehicle._id, devise: "USD",
      adminValidation: { status: "approved" }, montantTotal: 50, commissionAmount: 5, partnerPayout: 45,
    });
    const { req, res } = mockReqRes({ user: owner, query: {} });
    await getPartnerStats(req, res);
    expect(res.body).toMatchObject({ devise: "MAD", totalRevenue: 1800, totalCommission: 180, totalPayout: 1620 });
    expect(res.body.parDevise).toEqual(expect.arrayContaining([expect.objectContaining({ devise: "USD", revenue: 50 })]));
  });

  // Correctif du 13/12/2026 : à égalité de commandes, la devise retenue
  // dépendait de l'ordre de la base — les statistiques affichaient des DH et
  // l'analytique des € pour le même partenaire. Désormais : devise du pays.
  const deuxDevises = async (country) => {
    const owner = await createUser({ role: "partenaire", country });
    const vehicle = await createVehicleDoc({ owner: owner._id });
    const client = await createUser({ role: "client" });
    for (const [devise, montantTotal, partnerPayout] of [["EUR", 300, 276], ["MAD", 2400, 2208]]) {
      await Booking.create({
        type: "location", status: "completed", client: client._id, clientInfo, vehicle: vehicle._id, devise,
        adminValidation: { status: "approved" }, montantTotal, commissionAmount: montantTotal - partnerPayout, partnerPayout,
      });
    }
    return owner;
  };

  it("égalité de commandes entre deux devises : la devise du pays du partenaire l'emporte, partout", async () => {
    for (const [country, attendue, autre] of [["MA", "MAD", "EUR"], ["FR", "EUR", "MAD"]]) {
      const owner = await deuxDevises(country);
      const s = mockReqRes({ user: owner, query: {} });
      await getPartnerStats(s.req, s.res);
      const a = mockReqRes({ user: owner, query: {} });
      await getPartnerAnalytics(a.req, a.res);
      expect(s.res.body.devise).toBe(attendue);
      expect(a.res.body.devise).toBe(attendue);
      expect(s.res.body.parDevise.map((x) => x.devise).sort()).toEqual(["EUR", "MAD"]);
      expect(a.res.body.monthlyRevenue.map((m) => m.devise)).toEqual([attendue]);
      expect(a.res.body.monthlyParDevise.map((m) => m.devise)).toEqual([autre]);
    }
  });

  it("analytique : les véhicules rentables de chaque devise apparaissent, chacun dans sa devise", async () => {
    const owner = await deuxDevises("MA");
    const { req, res } = mockReqRes({ user: owner, query: {} });
    await getPartnerAnalytics(req, res);
    expect(res.body.topVehicles.map((v) => [v.devise, v.revenue])).toEqual([["MAD", 2208], ["EUR", 276]]);
  });

  // Règle de l'exploitant du 13/12/2026 : plus de refus — une facture PAR
  // devise, chacune dans sa devise, jamais additionnées ni converties.
  it("facture mensuelle : une facture par devise quand les commandes sont en plusieurs devises (aucune conversion)", async () => {
    const { owner, vehicle } = await resaDH({ status: "completed", paidAt: new Date(2027, 5, 10), invoiced: false });
    const client = await createUser({ role: "client" });
    await Booking.create({
      type: "location", status: "completed", client: client._id, clientInfo, vehicle: vehicle._id, devise: "USD",
      paidAt: new Date(2027, 5, 12), invoiced: false, montantTotal: 50, commissionAmount: 5, partnerPayout: 45,
    });
    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ user: admin, body: { partnerId: String(owner._id), month: 6, year: 2027 } });
    await generatePartnerInvoice(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.invoices.map((f) => [f.devise, f.totalCommission]).sort()).toEqual([["MAD", 80], ["USD", 5]]);
    expect(await Booking.countDocuments({ invoiced: false })).toBe(0);
  });

  it("facture mensuelle en DH quand toutes les commandes sont en DH", async () => {
    const { owner } = await resaDH({ status: "completed", paidAt: new Date(2027, 5, 10), invoiced: false });
    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ user: admin, body: { partnerId: String(owner._id), month: 6, year: 2027 } });
    await generatePartnerInvoice(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.invoice).toMatchObject({ devise: "MAD", totalCommission: 80 });
  });
});

describe("services en devise locale", () => {
  it("contrat chauffeur au mois : mensualité et échéances arrondies au dirham", () => {
    const devis = montantContrat({ tarifMois: 7999, miseADisposition: { active: true, paliers: [{ aPartirDeMois: 3, remisePourcent: 7 }] } }, 3, "MAD");
    expect(Number.isInteger(devis.mensualite)).toBe(true);
    const ech = construireEcheancier({ debut: new Date("2027-01-01"), dureeMois: 3, mensualite: devis.mensualite, supplementInitial: 50, devise: "MAD" });
    expect(ech.reduce((s, e) => s + e.montant, 0)).toBe(devis.total + 50);
  });

  it("acompte : pourcentage arrondi au dirham, sans aucun plancher", async () => {
    // Acomptes ouverts ; aucune limite fixée par VIT AUTO (exploitant, 05/12).
    const config = { ...(await getConfig()), modalitesPaiement: { acomptesAutorises: true } };
    const business = { modalitesPaiement: { location: { mode: "acompte", acomptePct: 10, echeanceSolde: "au_debut" } } };
    // 10 % de 20 $ = 2 $ ; 10 % de 1 701 DH = 170 DH.
    expect(figerModalites({ type: "location", business, montantTotal: 20, config }).acompteMontant).toBe(2);
    expect(figerModalites({ type: "location", business, montantTotal: 1701, config, devise: "MAD" }).acompteMontant).toBe(170);
  });
});
