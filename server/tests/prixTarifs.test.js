import { describe, it, expect, beforeEach } from "vitest";
import { normaliserSaisieTarifs, conversionTarifsVersDevise, tarifsEnUSD } from "../utils/prixTarifs.js";
import { createBooking } from "../controllers/bookingController.js";
import { updateDriver } from "../controllers/driverController.js";
import { updateActivity } from "../controllers/activityController.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import { createUser, createDriverDoc, createActivityDoc, donnerPalier } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 3b-1 (exploitant, 2026-12-03 : « zéro conversion ») : les tarifs des
// chauffeurs et des activités sont enregistrés dans la devise de leur pays,
// comme les annonces de véhicule depuis le lot 2.
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };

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

describe("normaliserSaisieTarifs", () => {
  it("chauffeur : le montant tapé fait foi (tarifs, zone, transfert), dans la devise du pays", async () => {
    const s = await normaliserSaisieTarifs({
      tarifHeure: 9.87, tarifHeureEntered: 100, priceEntryCurrency: "MAD",
      zonesTarifaires: [{ nom: "Aéroport", supplementEntered: 50, supplement: 4.99 }],
      forfaitTransfert: { actif: true, libelle: "Aéroport ↔ Médina", prix: 29.9, prixEntered: 300 },
    }, "chauffeur", "MAD");
    expect(s).toMatchObject({ tarifHeure: 100, tarifHeureEntered: 100, prixDevise: "MAD", priceEntryCurrency: "MAD" });
    expect(s.zonesTarifaires).toEqual([{ nom: "Aéroport", supplement: 50 }]);
    expect(s.forfaitTransfert).toMatchObject({ prix: 300, prixEntered: 300 });
  });

  it("ancien format (application installée) : un montant seul est lu en USD et converti une fois", async () => {
    const s = await normaliserSaisieTarifs({ tarif: 20 }, "chauffeur", "MAD");
    expect(s).toMatchObject({ tarif: 200, prixDevise: "MAD" });
  });

  it("activité : prix, essai et paliers de groupe saisis en euros restent en euros", async () => {
    const s = await normaliserSaisieTarifs({
      price: 44.44, priceEntered: 40, priceEntryCurrency: "EUR", prixDevise: "EUR",
      essaiPrice: 10, tarifsGroupe: [{ aPartirDe: 4, prixParPersonne: 35 }],
    }, "activite", "EUR");
    expect(s).toMatchObject({ price: 40, priceEntered: 40, essaiPrice: 10, prixDevise: "EUR" });
    expect(s.tarifsGroupe).toEqual([{ aPartirDe: 4, prixParPersonne: 35 }]);
  });

  // Formulaires sans pivot USD (2026-12-06) : chaque montant part tel que tapé,
  // avec `prixDevise` — un champ vidé (null) reste vide, jamais converti.
  it("formulaire chauffeur : montants tapés en DH + prixDevise, enregistrés tels quels", async () => {
    const s = await normaliserSaisieTarifs({
      tarif: 400, tarifEntered: 400, tarifDemiJournee: null, tarifDemiJourneeEntered: null,
      tarifMois: 8000, tarifMoisEntered: 8000, priceEntryCurrency: "MAD", prixDevise: "MAD",
      zonesTarifaires: [{ nom: "Aéroport", supplementEntered: 50, supplement: 50 }],
      forfaitTransfert: { actif: true, libelle: "Aéroport", prix: 300, prixEntered: 300 },
    }, "chauffeur", "MAD");
    expect(s).toMatchObject({ tarif: 400, tarifMois: 8000, tarifDemiJournee: null, prixDevise: "MAD" });
    expect(s.zonesTarifaires).toEqual([{ nom: "Aéroport", supplement: 50 }]);
    expect(s.forfaitTransfert).toMatchObject({ prix: 300 });
  });

  it("formulaire activité : prix tapé en euros + prixDevise, sans aucune conversion", async () => {
    const s = await normaliserSaisieTarifs({
      price: 40, priceEntered: 40, priceEntryCurrency: "EUR", prixDevise: "EUR", essaiPrice: 15,
    }, "activite", "EUR");
    expect(s).toMatchObject({ price: 40, priceEntered: 40, essaiPrice: 15, prixDevise: "EUR" });
  });
});

describe("conversionTarifsVersDevise (migration)", () => {
  it("reprend le montant exact tapé en DH, convertit le reste au taux, arrondi au dirham", async () => {
    const set = await conversionTarifsVersDevise({
      tarifHeure: 9.87, tarifHeureEntered: 100, tarif: 40, priceEntryCurrency: "MAD",
      zonesTarifaires: [{ nom: "Aéroport", supplement: 5.04 }],
      forfaitTransfert: { actif: true, prix: 30, prixEntered: 300 },
    }, "chauffeur", "MAD");
    expect(set).toMatchObject({ prixDevise: "MAD", tarifHeure: 100, tarif: 400, "forfaitTransfert.prix": 300 });
    expect(set.zonesTarifaires).toEqual([{ nom: "Aéroport", supplement: 50 }]);
  });

  it("fiche déjà dans sa devise : rien à faire", async () => {
    expect(await conversionTarifsVersDevise({ prixDevise: "MAD", tarif: 400 }, "chauffeur", "MAD")).toBeNull();
  });
});

describe("tarifsEnUSD et réservations dans la devise des tarifs (lot 3b-2)", () => {
  it("ramène une fiche en DH au pivot USD sans la modifier", async () => {
    const fiche = { prixDevise: "MAD", price: 400, tarifsGroupe: [{ aPartirDe: 4, prixParPersonne: 300 }] };
    const usd = await tarifsEnUSD(fiche, "activite");
    expect(usd.price).toBe(40);
    expect(usd.tarifsGroupe[0].prixParPersonne).toBe(30);
    expect(fiche.price).toBe(400);
  });

  it("réservation d'un chauffeur marocain : 4 h à 100 DH + zone à 50 DH = 450 DH, enregistrés en DH", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true });
    await donnerPalier(owner, "individuel_plus");
    const driver = await createDriverDoc({ owner: owner._id, country: "MA", prixDevise: "MAD", tarifHeure: 100 });
    await Driver.updateOne({ _id: driver._id }, { $set: { zonesTarifaires: [{ nom: "Aéroport", supplement: 50 }] } });
    const client = await createUser({ role: "client", emailVerified: true });
    const { req, res } = mockReqRes({ user: client, body: {
      type: "chauffeur", clientInfo, documents: { identity: { type: "cni", frontImage: IMG } },
      driverId: driver._id.toString(), chauffeur: { date: "2027-03-01T09:00:00.000Z", heures: 4, zone: "Aéroport", destination: "Hôtel Atlas" },
    } });
    await createBooking(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.booking).toMatchObject({ devise: "MAD", montantBase: 450 });
  });

  it("réservation d'une activité en euros : 2 participants à 45 € = 90 €", async () => {
    const activity = await createActivityDoc({ country: "FR", prixDevise: "EUR", price: 45 });
    const client = await createUser({ role: "client", emailVerified: true });
    const { req, res } = mockReqRes({ user: client, body: {
      type: "activite", clientInfo, activityId: activity._id.toString(),
      activite: { date: "2027-06-01T10:00:00.000Z", participants: 2 },
    } });
    await createBooking(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.booking).toMatchObject({ devise: "EUR", montantBase: 90 });
  });
});

describe("modification d'une fiche encore en USD", () => {
  it("chauffeur : toucher une zone convertit toute la fiche dans la devise du pays", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true });
    await donnerPalier(owner, "individuel_plus");
    const driver = await createDriverDoc({ owner: owner._id, country: "MA", tarifHeure: 12, tarif: 80 });
    const { req, res } = mockReqRes({ user: owner, params: { id: driver._id.toString() }, body: {
      zonesTarifaires: [{ nom: "Aéroport", supplementEntered: 60 }], priceEntryCurrency: "MAD",
    } });
    await updateDriver(req, res);
    expect(res.statusCode).toBe(200);
    const d = await Driver.findById(driver._id).lean();
    expect(d).toMatchObject({ prixDevise: "MAD", tarifHeure: 120, tarif: 800 });
    expect(d.zonesTarifaires[0].supplement).toBe(60);
  });

  it("activité : un nouveau prix tapé en euros est enregistré tel quel", async () => {
    const owner = await createUser({ role: "partenaire" });
    const activity = await createActivityDoc({ owner: owner._id, country: "FR", price: 50 });
    const { req, res } = mockReqRes({ user: owner, params: { id: activity._id.toString() }, body: {
      price: 50, priceEntered: 39, priceEntryCurrency: "EUR",
    } });
    await updateActivity(req, res);
    expect(res.statusCode).toBe(200);
    const a = await Activity.findById(activity._id).lean();
    expect(a).toMatchObject({ prixDevise: "EUR", price: 39 });
  });
});
