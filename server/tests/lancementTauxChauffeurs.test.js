import { describe, it, expect, afterEach } from "vitest";
import ExchangeRate from "../models/ExchangeRate.js";
import Notification from "../models/Notification.js";
import Booking from "../models/Booking.js";
import Driver from "../models/Driver.js";
import { synchroniserTauxDeChange } from "../services/tauxDeChangeAuto.js";
import { getRateDetails } from "../services/currencyEngine.js";
import { upsertExchangeRate } from "../controllers/businessConfigController.js";
import { createBooking, updateBookingStatus, markDriverArrived, completeMission } from "../controllers/bookingController.js";
import { checkAndSendChauffeurReminders } from "../utils/bookingReminders.js";
import { updateDriver, getDriverPublic, tarifManquant, normaliserForfaitTransfert } from "../controllers/driverController.js";
import { delaisReponseChauffeurs, libelleDelai } from "../services/delaiReponse.js";
import { lireSuivi, majPosition } from "../services/livraison/suiviLivraison.js";
import { calculerEtatMaintenance } from "../utils/maintenanceWatchdog.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lancement commercial (2026-11-30) : taux de change automatiques, parcours
// chauffeur (tarif obligatoire, transfert à prix fixe, zone, délai de
// réponse, suivi GPS du chauffeur en route).
const appel = async (fn, opts) => { const m = mockReqRes(opts); await fn(m.req, m.res); return m.res; };
const devise = (code, rateFromUSD, extra = {}) => ExchangeRate.create({ code, name: code, symbol: code, rateFromUSD, active: true, ...extra });
const fauxFetch = (rates, { ok = true, result = "success" } = {}) => async () => ({
  ok, status: ok ? 200 : 503,
  json: async () => ({ result, time_last_update_unix: 1764460800, rates: { USD: 1, ...rates } }),
});

describe("Taux de change automatiques", () => {
  afterEach(() => { delete process.env.TAUX_AUTO; });

  it("met à jour les devises suivies, laisse un taux figé, refuse une variation suspecte et prévient l'admin", async () => {
    await createUser({ role: "admin", isActive: true });
    await devise("MAD", 9.9174);
    await devise("GHS", 15.0);                                   // marché : 1,2 → +1150 % (réponse corrompue)
    await devise("EUR", 0.95, { autoUpdate: false });            // figé par l'admin
    const bilan = await synchroniserTauxDeChange({ force: true, fetchImpl: fauxFetch({ MAD: 10.040897, GHS: 1.2, EUR: 0.914315 }) });

    expect(bilan.ok).toBe(true);
    expect(bilan.misesAJour.map((m) => m.code)).toEqual(["MAD"]);
    expect(bilan.suspectes).toEqual([expect.objectContaining({ code: "GHS", ancien: 15, propose: 1.2 })]);
    const mad = await ExchangeRate.findOne({ code: "MAD" }).lean();
    expect(mad.rateFromUSD).toBe(10.0409);
    expect(mad.source).toBe("ExchangeRate-API");
    expect((await ExchangeRate.findOne({ code: "GHS" }).lean()).rateFromUSD).toBe(15);
    expect((await ExchangeRate.findOne({ code: "EUR" }).lean()).rateFromUSD).toBe(0.95);
    await new Promise((r) => setTimeout(r, 50));
    expect(await Notification.findOne({ titre: "Taux de change à vérifier" }).lean()).toBeTruthy();

    // La provenance suit le taux jusque sur les paiements.
    expect((await getRateDetails("MAD")).source).toContain("ExchangeRate-API");
    expect((await getRateDetails("EUR")).source).toContain("Configuration métier");
  });

  it("un seul passage par jour ; source injoignable = rien de modifié ; interrupteur TAUX_AUTO=off", async () => {
    await devise("MAD", 9.9);
    const marche = fauxFetch({ MAD: 10 });
    expect((await synchroniserTauxDeChange({ fetchImpl: marche })).misesAJour).toHaveLength(1);
    expect((await synchroniserTauxDeChange({ fetchImpl: marche })).tropTot).toBe(true);

    const panne = await synchroniserTauxDeChange({ force: true, fetchImpl: fauxFetch({}, { ok: false }) });
    expect(panne).toMatchObject({ ok: false, misesAJour: [] });
    expect((await ExchangeRate.findOne({ code: "MAD" }).lean()).rateFromUSD).toBe(10);

    process.env.TAUX_AUTO = "off";
    expect((await synchroniserTauxDeChange({ force: true, fetchImpl: fauxFetch({ MAD: 11 }) })).desactive).toBe(true);
  });

  it("un taux saisi par l'admin est marqué « manuel » ; la veille tolère 3 jours pour un taux automatique, 30 pour un taux figé", async () => {
    const admin = await createUser({ role: "admin" });
    await devise("MAD", 9.9, { source: "ExchangeRate-API" });
    await appel(upsertExchangeRate, { user: admin, body: { code: "MAD", rateFromUSD: 10.2 } });
    expect((await ExchangeRate.findOne({ code: "MAD" }).lean()).source).toBe("manuel");

    const maintenant = new Date();
    await devise("XOF", 600);
    await devise("EUR", 0.92, { autoUpdate: false });
    await ExchangeRate.collection.updateMany({}, { $set: { updatedAt: new Date(maintenant - 5 * 864e5) } });
    const c = (await calculerEtatMaintenance(maintenant)).find((x) => x.id === "taux_de_change");
    expect(c.niveau).toBe("attention");
    expect(c.detail).toContain("MAD");
    expect(c.detail).toContain("XOF");
    expect(c.detail).not.toContain("EUR");
  });
});

describe("Chauffeur : au moins un prix, transfert à prix fixe", () => {
  it("règles pures", () => {
    expect(tarifManquant({})).toBe(true);
    expect(tarifManquant({ tarifMois: 300 })).toBe(false);
    expect(tarifManquant({ forfaitTransfert: { actif: true, prix: 25 } })).toBe(false);
    expect(tarifManquant({ forfaitTransfert: { actif: false, prix: 25 } })).toBe(true);
    expect(normaliserForfaitTransfert({ actif: true, libelle: "Aéroport ↔ Médina" }).error).toMatch(/prix/);
    expect(normaliserForfaitTransfert({ actif: true, prix: 25 }).error).toMatch(/trajet/);
    expect(normaliserForfaitTransfert({ actif: true, prix: 25, libelle: "Aéroport", dureeHeures: 99 }).forfait.dureeHeures).toBe(2);
  });

  it("un profil ne peut pas retirer son dernier prix ; il peut le remplacer par un transfert", async () => {
    const owner = await createUser({ role: "partenaire" });
    const d = await createDriverDoc({ owner: owner._id, tarifHeure: 10 });
    let r = await appel(updateDriver, { user: owner, params: { id: String(d._id) }, body: { tarifHeure: null } });
    expect(r.statusCode).toBe(400);
    expect(r.body.code).toBe("TARIF_REQUIS");

    r = await appel(updateDriver, { user: owner, params: { id: String(d._id) }, body: {
      tarifHeure: null, forfaitTransfert: { actif: true, libelle: "Aéroport Ménara ↔ Médina", prix: 25, prixEntered: 250, dureeHeures: 1.5 },
    } });
    expect(r.statusCode).toBe(200);
    const apres = await Driver.findById(d._id).lean();
    expect(apres.tarifHeure).toBeNull();
    expect(apres.forfaitTransfert).toMatchObject({ actif: true, prix: 25, prixEntered: 250, dureeHeures: 1.5 });
  });

  it("transfert réservé au prix fixe (aller-retour = 2 trajets) + supplément de zone ; 3 trajets refusés ; sans forfait refusé", async () => {
    const client = await createUser({ role: "client", emailVerified: true });
    const avec = await createDriverDoc({
      forfaitTransfert: { actif: true, libelle: "Aéroport ↔ ville", prix: 25, dureeHeures: 1.5 },
      zonesTarifaires: [{ nom: "Essaouira", supplement: 40 }],
    });
    const date = new Date(Date.now() + 9 * 864e5).toISOString();
    const clientInfo = { firstName: "A", lastName: "B", email: "a@example.test", passportNumber: "P1" };
    let r = await appel(createBooking, { user: client, body: { type: "chauffeur", driverId: String(avec._id), clientInfo,
      chauffeur: { date, unite: "transfert", quantite: 2, zone: "Essaouira", destination: "Essaouira, port", lieuDepartPosition: { lat: 31.6, lng: -8.03 } } } });
    expect(r.statusCode).toBe(201);
    expect(r.body.booking.montantBase).toBe(25 * 2 + 40);
    expect(r.body.booking.chauffeur).toMatchObject({ unite: "transfert", quantite: 2, heures: 3, zone: "Essaouira", supplementZone: 40 });
    expect(r.body.booking.chauffeur.lieuDepartPosition).toMatchObject({ lat: 31.6, lng: -8.03 });

    // Destination et précisions saisies par le client (2026-12-10) : gardées,
    // bornées, coordonnées masquées avant l'acceptation du chauffeur.
    r = await appel(createBooking, { user: client, body: { type: "chauffeur", driverId: String(avec._id), clientInfo,
      chauffeur: { date: new Date(Date.now() + 15 * 864e5).toISOString(), unite: "transfert", quantite: 1,
        lieuDepart: "  Aéroport Ménara  ", destination: "Riad Yasmine, Médina", notes: "Vol AT 205, 2 valises. Appelez-moi au 06 12 34 56 78", } } });
    expect(r.statusCode).toBe(201);
    expect(r.body.booking.chauffeur).toMatchObject({ lieuDepart: "Aéroport Ménara", destination: "Riad Yasmine, Médina" });
    expect(r.body.booking.chauffeur.notes).toBe("Vol AT 205, 2 valises. Appelez-moi au [coordonnées masquées]");

    r = await appel(createBooking, { user: client, body: { type: "chauffeur", driverId: String(avec._id), clientInfo,
      chauffeur: { date: new Date(Date.now() + 12 * 864e5).toISOString(), unite: "transfert", quantite: 3, destination: "Médina" } } });
    expect(r.statusCode).toBe(400);
    expect(r.body.code).toBe("TRANSFERT_QUANTITE");

    // Lot D (2026-12-11) : transfert ou zone aéroport sans destination refusés.
    r = await appel(createBooking, { user: client, body: { type: "chauffeur", driverId: String(avec._id), clientInfo,
      chauffeur: { date: new Date(Date.now() + 20 * 864e5).toISOString(), unite: "transfert", quantite: 1 } } });
    expect(r.statusCode).toBe(400);
    expect(r.body.code).toBe("DESTINATION_REQUISE");

    const sans = await createDriverDoc();
    r = await appel(createBooking, { user: client, body: { type: "chauffeur", driverId: String(sans._id), clientInfo,
      chauffeur: { date, unite: "transfert", quantite: 1, lieuDepartPosition: { lat: "abc", lng: 2 } } } });
    expect(r.statusCode).toBe(400);
    expect(r.body.code).toBe("DRIVER_RATE_UNAVAILABLE");
  });
});

describe("Chauffeur : délai de réponse mesuré", () => {
  it("horodaté à la première décision du partenaire ; médiane publiée à partir de 3 réponses", async () => {
    const owner = await createUser({ role: "partenaire" });
    const d = await createDriverDoc({ owner: owner._id });
    const client = await createUser({ role: "client" });
    const b = await Booking.create({ type: "chauffeur", driver: d._id, client: client._id, status: "pending", montantBase: 10, montantTotal: 10,
      adminValidation: { status: "approved" },   // transmission directe au partenaire
      clientInfo: { firstName: "A", lastName: "B", email: "a@example.test" }, chauffeur: { date: new Date(Date.now() + 864e5), heures: 1 } });
    const r = await appel(updateBookingStatus, { user: owner, params: { id: String(b._id) }, body: { status: "confirmed" } });
    expect(r.statusCode, JSON.stringify(r.body)).toBeLessThan(400);
    expect((await Booking.findById(b._id).lean()).partnerRespondedAt).toBeTruthy();

    expect((await delaisReponseChauffeurs([d._id])).size).toBe(0);      // 1 seule réponse : rien d'affiché
    const t0 = Date.now() - 864e5;
    for (const min of [10, 30, 400]) {
      await Booking.collection.insertOne({ type: "chauffeur", driver: d._id, status: "confirmed", createdAt: new Date(t0), partnerRespondedAt: new Date(t0 + min * 60000) });
    }
    const delai = (await delaisReponseChauffeurs([d._id])).get(String(d._id));
    expect(delai.reponses).toBe(4);
    expect(delai.repondVite).toBe(true);
    expect(delai.medianeMinutes).toBeLessThanOrEqual(60);
    const pub = await appel(getDriverPublic, { params: { id: String(d._id) } });
    expect(pub.body.driver.delaiReponse).toMatchObject({ repondVite: true, libelle: expect.stringContaining("moins") });
    expect(libelleDelai(180)).toBe("en 3 h environ");
  });
});

describe("Chauffeur : parcours unique client ↔ chauffeur ↔ carte (2026-12-10)", () => {
  const missionDans = async (ms, statut = "confirmed") => {
    const owner = await createUser({ role: "partenaire" });
    const d = await createDriverDoc({ owner: owner._id });
    const client = await createUser({ role: "client" });
    const b = await Booking.create({ type: "chauffeur", driver: d._id, client: client._id, status: statut, montantBase: 10, montantTotal: 10,
      adminValidation: { status: "approved" },
      clientInfo: { firstName: "A", lastName: "B", email: "a@example.test" },
      chauffeur: { date: new Date(Date.now() + ms), heures: 2, lieuDepart: "Riad Dar Anika", lieuDepartPosition: { lat: 31.63, lng: -7.99 } } });
    return { owner, client, b, id: String(b._id) };
  };

  it("départ « je pars » = étape « Chauffeur en route » chez le client, position partagée ; « client à bord » l'efface ; messages au bon vocabulaire", async () => {
    const { owner, client, b, id } = await missionDans(3600e3);
    let s = await lireSuivi({ id: b._id, user: client });
    expect(s.type).toBe("chauffeur");
    expect(s.etapes.map((e) => e.libelle)).toEqual(["Demande envoyée", "Mission acceptée", "Chauffeur en route", "Mission en cours", "Destination atteinte", "Validation", "Mission terminée"]);
    expect(s.etapes[1]).toMatchObject({ cle: "acceptee", courante: true });
    await expect(majPosition({ id: b._id, user: owner, lat: 31.6, lng: -8 })).rejects.toThrow(/trajet/);

    let r = await appel(updateBookingStatus, { user: owner, params: { id }, body: { status: "preparing" } });
    expect(r.statusCode ?? 200).toBeLessThan(400);
    const msg = await Notification.findOne({ user: client._id }).sort({ createdAt: -1 }).lean();
    expect(msg.titre).toBe("🚗 Votre chauffeur est en route");
    expect(msg.message).not.toMatch(/véhicule|prépare/);

    s = await lireSuivi({ id: b._id, user: owner });
    expect(s.enRoute).toBe(true);
    expect(s.peutPartager).toBe(true);
    await expect(majPosition({ id: b._id, user: client, lat: 31.6, lng: -8 })).rejects.toThrow();   // le client ne publie pas de position
    const maj = await majPosition({ id: b._id, user: owner, lat: 31.6, lng: -8.0 });
    expect(maj.ok).toBe(true);
    // Lot D : trace du partage (qui, quand), jamais la position.
    const trace = (await Booking.findById(b._id).lean()).auditTrail.filter((e) => e.action.startsWith("gps_"));
    expect(trace).toHaveLength(1);
    expect(trace[0]).toMatchObject({ action: "gps_partage_demarre", actorType: "PARTNER" });
    expect(JSON.stringify(trace)).not.toMatch(/31\.6|lat/);
    s = await lireSuivi({ id: b._id, user: client });
    expect(s.etapes.find((e) => e.courante).cle).toBe("en_route");
    expect(s.position).toMatchObject({ lat: 31.6, lng: -8 });
    expect(s.destination.adresse).toBe("Riad Dar Anika");

    r = await appel(updateBookingStatus, { user: owner, params: { id }, body: { status: "in_progress" } });
    expect(r.statusCode ?? 200).toBeLessThan(400);
    const apres = await Booking.findById(b._id).lean();
    expect(apres.suiviLivraison?.position?.lat ?? null).toBeNull();
    s = await lireSuivi({ id: b._id, user: client });
    expect(s.etapes.find((e) => e.courante).cle).toBe("a_bord");
    expect(s.enRoute).toBe(false);
    const msg2 = await Notification.findOne({ user: client._id }).sort({ createdAt: -1 }).lean();
    expect(msg2.titre).toBe("🧑‍✈️ Mission en cours");
  });

  it("trop tôt : ni départ plus de 3 h avant, ni démarrage plus de 1 h avant (mission de test démarrée la veille)", async () => {
    const { owner, id } = await missionDans(23 * 3600e3);
    const r = await appel(updateBookingStatus, { user: owner, params: { id }, body: { status: "preparing" } });
    expect(r.statusCode).toBe(409);
    expect(r.body.code).toBe("TROP_TOT");
    expect((await Booking.findById(id).lean()).status).toBe("confirmed");

    const m2 = await missionDans(2 * 3600e3, "preparing");
    const r2 = await appel(updateBookingStatus, { user: m2.owner, params: { id: m2.id }, body: { status: "in_progress" } });
    expect(r2.statusCode).toBe(409);
    const admin = await createUser({ role: "admin" });
    const r3 = await appel(updateBookingStatus, { user: admin, params: { id: m2.id }, body: { status: "in_progress" } });
    expect(r3.statusCode ?? 200).toBeLessThan(400);   // l'administration garde la main
  });

  it("« mon chauffeur est arrivé » côté client = mission en cours ; le client peut ensuite la clore", async () => {
    const { client, b, id } = await missionDans(30 * 60e3, "preparing");
    let r = await appel(markDriverArrived, { user: client, params: { id } });
    expect(r.statusCode).toBe(200);
    expect((await Booking.findById(b._id).lean()).status).toBe("in_progress");
    r = await appel(markDriverArrived, { user: client, params: { id } });   // second appui : sans effet
    expect(r.statusCode).toBe(200);
    // Lot D (test réel du 2026-12-11) : pas de clôture avant l'heure prévue.
    r = await appel(completeMission, { user: client, params: { id } });
    expect(r.statusCode).toBe(409);
    expect(r.body.code).toBe("TROP_TOT");
    expect((await Booking.findById(b._id).lean()).status).toBe("in_progress");

    await Booking.updateOne({ _id: b._id }, { $set: { "chauffeur.date": new Date(Date.now() - 60e3) } });
    r = await appel(completeMission, { user: client, params: { id } });
    expect(r.statusCode).toBe(200);
    const fini = await Booking.findById(b._id).lean();
    expect(fini.status).toBe("completed");
    // Arrivée et clôture tracées, au nom du client.
    const actions = fini.auditTrail.filter((e) => e.actorType === "CLIENT").map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["status_in_progress", "status_completed"]));
  });

  it("rappel avant mission : client et chauffeur prévenus une seule fois, dans les 3 h", async () => {
    const { owner, client, b } = await missionDans(2 * 3600e3);
    await missionDans(10 * 3600e3);   // trop loin : pas de rappel
    expect(await checkAndSendChauffeurReminders()).toBe(1);
    expect(await Notification.exists({ user: client._id, titre: "🧑‍✈️ Votre chauffeur arrive bientôt" })).toBeTruthy();
    const n = await Notification.findOne({ user: owner._id, titre: "⏰ Mission dans moins de 3 h" }).lean();
    expect(n.message).toContain("Je pars chercher le client");
    expect(n.lien).toBe("/vendor/dashboard?tab=commandes");
    expect((await Booking.findById(b._id).lean()).pickupReminderSentAt).toBeTruthy();
    expect(await checkAndSendChauffeurReminders()).toBe(0);
  });
});

