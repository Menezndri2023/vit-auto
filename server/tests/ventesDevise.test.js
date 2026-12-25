import { describe, it, expect, beforeEach } from "vitest";
import SalesLead from "../models/SalesLead.js";
import CommissionLedger from "../models/CommissionLedger.js";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import * as c from "../controllers/salesLeadController.js";
import * as svc from "../services/salesLeadService.js";
import { ventesParDevise } from "../utils/ventesParDevise.js";
import { calculerResume, composerMessage } from "../utils/weeklyFunnelReport.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { sansGrilleGratuite } from "./helpers/grilleStandard.js";

// Grille standard : depuis le 26/12/2026, un compte sans offre ni abonnement
// paie la grille gratuit (tests/helpers/grilleStandard.js).
sansGrilleGratuite();

// Lot 4b (exploitant, 2026-12-03 : « zéro conversion ») : une demande de vente
// garde le prix de l'annonce dans SA devise ; la vente déclarée, sa commission
// et sa ligne du registre restent dans la devise de la vente ; les
// statistiques ne mélangent jamais deux devises.
const tomorrow = () => { const d = new Date(Date.now() + 2 * 86400000); return d.toISOString().slice(0, 10); };
let seq = 0;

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

async function demande({ country = "MA", devise = "MAD", prix = 180000 } = {}) {
  const partner = await createUser({ role: "partenaire", phone: `+2126000${String(++seq).padStart(5, "0")}`, country });
  const vehicle = await createVehicleDoc({ owner: partner._id, type: "vente", priceForSale: prix, pricePerDay: undefined, country, prixDevise: devise, ville: "Casablanca" });
  const { req, res } = mockReqRes({ body: {
    vehicleId: String(vehicle._id), firstName: "Yassine", lastName: "B.", phone: "+212 6 00 00 00 99",
    city: "Casablanca", date: tomorrow(), slot: "morning", consent: true,
  } });
  await c.createLead(req, res);
  expect(res.statusCode).toBe(201);
  return { partner, vehicle, lead: await SalesLead.findOne({ reference: res.body.lead.reference }) };
}

describe("demande de vente dans la devise de l'annonce", () => {
  it("prix figé en DH, sans équivalent en dollars", async () => {
    const { lead } = await demande();
    expect(lead.listingSnapshot).toMatchObject({ price: 180000, currency: "MAD" });
    expect(lead.listingSnapshot.priceUSD).toBeUndefined(); // champ retiré (lot 5b)
  });

  it("aucun seuil de prix : le prix de l'annonce ne change pas la qualification (exploitant, 04/12)", async () => {
    for (const prix of [90000, 450000, 5000000]) {
      const { lead } = await demande({ prix });
      expect(lead.qualification.reasons).not.toEqual(expect.arrayContaining(["medium_value"]));
      expect(lead.qualification.reasons).not.toEqual(expect.arrayContaining(["high_value"]));
      expect(lead.qualification.level).toBe(1);
    }
  });

  it("annonce française : prix figé en euros", async () => {
    const { lead } = await demande({ country: "FR", devise: "EUR", prix: 15000 });
    expect(lead.listingSnapshot).toMatchObject({ price: 15000, currency: "EUR" });
  });

  it("vente déclarée sans devise : celle de l'annonce ; commission au dirham et registre en DH", async () => {
    const { partner, lead } = await demande();
    await SalesLead.updateOne({ _id: lead._id }, { $set: { status: "NEGOTIATION" } });
    const m = mockReqRes({ params: { id: String(lead._id) }, user: partner, body: { finalPrice: 172500 } });
    await c.partnerDeclareSale(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    const l = await SalesLead.findById(lead._id).lean();
    expect(l.sale).toMatchObject({ finalPrice: 172500, currency: "MAD" });
    expect(l.commission).toMatchObject({ amount: 3450, devise: "MAD" });
    expect(l.sale.finalPriceUSD).toBeUndefined();
    expect(l.commission.amountUSD).toBeUndefined();
    const ledger = await CommissionLedger.findOne({ transactionId: String(lead._id) }).lean();
    expect(ledger).toMatchObject({ grossAmount: 172500, commissionAmount: 3450, currency: "MAD" });
  });
});

describe("statistiques par devise", () => {
  const vendue = (devise, finalPrice, amount) => ({ status: "SOLD", sale: { finalPrice, currency: devise }, commission: { rate: 0.02, amount, devise } });

  it("DH et euros jamais additionnés ; la devise principale est la plus fréquente", () => {
    const stats = c.computeStats([vendue("MAD", 150000, 3000), vendue("MAD", 90000, 1800), vendue("EUR", 12000, 240)]);
    expect(stats).toMatchObject({ devise: "MAD", revenue: 240000, commission: 4800 });
    expect(stats.parDevise).toEqual([
      { devise: "MAD", ventes: 2, revenue: 240000, commission: 4800 },
      { devise: "EUR", ventes: 1, revenue: 12000, commission: 240 },
    ]);
  });

  it("ancienne vente reprise en USD (lot 5b) : comptée dans la colonne USD, jamais mêlée aux DH", () => {
    const r = ventesParDevise([
      { sale: { finalPrice: 100000, currency: "MAD" }, commission: { rate: 0.02, amount: 2000, devise: "MAD" } },
      { sale: { finalPrice: 5000, currency: "USD" }, commission: { rate: 0.02, amount: 100, devise: "USD" } },
    ]);
    expect(r).toEqual(expect.arrayContaining([
      { devise: "MAD", ventes: 1, revenue: 100000, commission: 2000 },
      { devise: "USD", ventes: 1, revenue: 5000, commission: 100 },
    ]));
  });

  it("rapport hebdomadaire : chiffre d'affaires écrit par devise", async () => {
    const { partner, lead } = await demande();
    await svc.partnerAccept(lead, { actorId: partner._id, time: "10:00" });
    await svc.declareSale(lead, { actorId: partner._id, finalPrice: 170000 });
    await SalesLead.updateOne({ _id: lead._id }, { $set: { status: "SOLD" } });
    const depuis = new Date(Date.now() - 7 * 86400000);
    const jusqua = new Date(Date.now() + 86400000);
    const r = await calculerResume(depuis, jusqua, {});
    expect(r.parDevise[0]).toMatchObject({ devise: "MAD", revenue: 170000, commission: 3400 });
    expect(composerMessage(r, depuis, jusqua)).toMatch(/CA généré 170\s000 DH/);
  });
});

describe("filtre admin par prix", () => {
  it("bornes en DH comparées aux seules demandes en DH", async () => {
    await demande({ prix: 180000 });
    await demande({ prix: 90000 });
    await demande({ country: "FR", devise: "EUR", prix: 150000 });
    const admin = await createUser({ role: "admin", adminScopes: ["super_admin"] });
    const { req, res } = mockReqRes({ user: admin, query: { minPrice: "100000" } });
    await c.adminList(req, res);
    const liste = res.body.leads || res.body.data || [];
    expect(liste.map((l) => l.listingSnapshot.price)).toEqual([180000]);
  });
});
