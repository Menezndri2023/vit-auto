import { describe, it, expect, beforeEach } from "vitest";
import { createPart, updatePart, updatePartStatus, quoteShipping, importParts } from "../controllers/partController.js";
import { createBooking } from "../controllers/bookingController.js";
import SparePart from "../models/SparePart.js";
import Booking from "../models/Booking.js";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import { calculerLivraisonPiece } from "../services/partShipping.js";
import { conversionPiece } from "../utils/prixPiece.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 4a (exploitant, 2026-12-03 : « zéro conversion ») : une pièce détachée
// est saisie, enregistrée et commandée dans la devise de son pays — DH au
// Maroc, € en France —, frais d'importation et livraison compris. Le dollar
// n'est plus qu'un ancien format, lu et converti une seule fois.
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const clientInfo = { firstName: "Awa", lastName: "Koné", email: "awa@example.test", phone: "+212600000010" };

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

const partenaire = (country = "MA") => createUser({ role: "partenaire", isFounder: true, partnerActivity: "pieces", country });
const piece = (extra = {}) => ({
  category: "FREINAGE", title: "Plaquettes avant", condition: "neuf", compatibility: [{ marque: "Dacia" }],
  stock: 5, ville: "Casablanca", images: [IMG], ...extra,
});

async function publier(owner, body) {
  const { req, res } = mockReqRes({ user: owner, body });
  await createPart(req, res);
  expect(res.statusCode).toBe(201);
  const admin = await createUser({ role: "admin" });
  const ok = mockReqRes({ user: admin, params: { id: String(res.body.part._id) }, body: { status: "approved" } });
  await updatePartStatus(ok.req, ok.res);
  return SparePart.findById(res.body.part._id).lean();
}

describe("saisie d'une pièce dans la devise de son pays", () => {
  it("formulaire à jour : montants tapés en DH enregistrés tels quels", async () => {
    const p = await publier(await partenaire(), piece({
      prixDevise: "MAD", price: 380,
      saleMode: "import", importInfo: { originCountry: "FR", leadTimeDays: 15, feesUSD: 250, depositPercent: 50 },
      shipping: { mode: "forfait", forfaitUSD: 40, freeAboveUSD: 1500, deliveryDaysMin: 1, deliveryDaysMax: 3 },
    }));
    expect(p).toMatchObject({ prixDevise: "MAD", currency: "MAD", price: 380, priceEntered: 380, priceEntryCurrency: "MAD" });
    expect(p.importInfo.feesUSD).toBe(250);
    expect(p.shipping).toMatchObject({ forfaitUSD: 40, freeAboveUSD: 1500 });
  });

  it("ancien format (montants en USD sans devise) : converti une fois en DH, arrondi au dirham", async () => {
    const p = await publier(await partenaire(), piece({ price: 38.07, shipping: { mode: "forfait", forfaitUSD: 4, freeAboveUSD: null } }));
    expect(p).toMatchObject({ prixDevise: "MAD", price: 381 });
    expect(p.shipping.forfaitUSD).toBe(40);
  });

  it("ancien format avec le montant exact tapé en DH : ce montant fait foi", async () => {
    const p = await publier(await partenaire(), piece({ price: 38.07, priceEntered: 380, priceEntryCurrency: "MAD" }));
    expect(p).toMatchObject({ prixDevise: "MAD", price: 380 });
  });

  it("partenaire français : en euros, au centime", async () => {
    const p = await publier(await partenaire("FR"), piece({ prixDevise: "EUR", price: 42.5 }));
    expect(p).toMatchObject({ country: "FR", prixDevise: "EUR", price: 42.5 });
  });

  it("modification d'une ancienne pièce en USD : convertie en entier, la saisie en DH s'y applique", async () => {
    const owner = await partenaire();
    const ancienne = await SparePart.create({
      owner: owner._id, category: "FREINAGE", title: "Disques", price: 60, country: "MA", status: "approved", images: [IMG],
      shipping: { mode: "forfait", forfaitUSD: 5, freeAboveUSD: 100, zones: [{ countries: ["FR"], forfaitUSD: 20, freeAboveUSD: null }] },
    });
    const { req, res } = mockReqRes({ user: owner, params: { id: String(ancienne._id) }, body: { prixDevise: "MAD", price: 650 } });
    await updatePart(req, res);
    expect(res.statusCode).toBe(200);
    const p = await SparePart.findById(ancienne._id).lean();
    expect(p).toMatchObject({ prixDevise: "MAD", price: 650 });
    expect(p.shipping).toMatchObject({ forfaitUSD: 50, freeAboveUSD: 1000 });
    expect(p.shipping.zones[0].forfaitUSD).toBe(200);
  });

  it("import de catalogue sans colonne devise : montants lus dans la devise du pays", async () => {
    const owner = await partenaire();
    const csv = "titre;categorie;prix;forfait_livraison;photos\nPlaquettes;Freinage;400;40;https://exemple.com/a.jpg\n";
    const { req, res } = mockReqRes({ user: owner, body: { fileBase64: Buffer.from(csv).toString("base64"), fileName: "p.csv" } });
    await importParts(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.crees).toBe(1);
    const p = await SparePart.findOne({ owner: owner._id }).lean();
    expect(p).toMatchObject({ prixDevise: "MAD", price: 400 });
    expect(p.shipping.forfaitUSD).toBe(40);
  });
});

describe("commande d'une pièce dans sa devise", () => {
  const pieceDH = async () => publier(await partenaire(), piece({
    prixDevise: "MAD", price: 380, shipping: { mode: "forfait", forfaitUSD: 40, freeAboveUSD: 1500, deliveryDaysMin: 1, deliveryDaysMax: 3 },
  }));

  it("livraison : forfait en DH, offerte au-delà du seuil en DH", async () => {
    const p = await pieceDH();
    expect(await calculerLivraisonPiece(p, { quantity: 2, destCountry: "MA" })).toMatchObject({ feeUSD: 40, devise: "MAD" });
    expect(await calculerLivraisonPiece(p, { quantity: 4, destCountry: "MA" })).toMatchObject({ feeUSD: 0, devise: "MAD" });
  });

  it("devis affiché au client : en DH, avec sa devise", async () => {
    const p = await pieceDH();
    const { req, res } = mockReqRes({ params: { id: String(p._id) }, query: { quantity: "2", country: "MA" } });
    await quoteShipping(req, res);
    expect(res.body).toMatchObject({ devise: "MAD", sousTotal: 760, total: 800 });
  });

  it("commande : enregistrée en DH, commission et reversement au dirham", async () => {
    const p = await pieceDH();
    const client = await createUser({ role: "client", emailVerified: true, country: "MA" });
    const { req, res } = mockReqRes({ user: client, body: {
      type: "piece", clientInfo, partId: String(p._id),
      piece: { quantity: 2, delivery: { address: "12 rue X", ville: "Casablanca", country: "MA" } },
    } });
    await createBooking(req, res);
    expect(res.statusCode).toBe(201);
    const b = await Booking.findById(res.body.booking._id).lean();
    expect(b).toMatchObject({ devise: "MAD", montantBase: 760, montantTotal: 800 });
    expect(b.piece).toMatchObject({ unitPriceUSD: 380, unitPriceEntered: 380, currency: "MAD" });
    expect(b.piece.delivery.feeUSD).toBe(40);
    expect(Number.isInteger(b.commissionAmount)).toBe(true);
    expect(b.commissionAmount + b.partnerPayout).toBe(800);
  });
});

describe("migration des anciennes pièces", () => {
  it("montant exact saisi repris ; frais et livraison convertis ; déjà à jour = rien", async () => {
    const set = await conversionPiece({
      price: 38.07, priceEntered: 380, priceEntryCurrency: "MAD",
      importInfo: { feesUSD: 25 }, shipping: { forfaitUSD: 4.5, freeAboveUSD: null, zones: [] },
    }, "MAD");
    expect(set).toMatchObject({ prixDevise: "MAD", price: 380, priceEntered: 380, "importInfo.feesUSD": 250, "shipping.forfaitUSD": 45, "shipping.freeAboveUSD": null });
    expect(await conversionPiece({ prixDevise: "MAD", price: 380 }, "MAD")).toBeNull();
  });
});
