import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import {
  purchaseBoost, getDisponibiliteBoost, getBilansBoosts,
} from "../controllers/subscriptionController.js";
import { getDrivers, getDriverPublic } from "../controllers/driverController.js";
import { getActivityById } from "../controllers/activityController.js";
import Subscription from "../models/Subscription.js";
import Notification from "../models/Notification.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import Booking from "../models/Booking.js";
import {
  classerCatalogue, cleRotation, tournerSponsorises, disponibilite,
  calculerBilan, envoyerBilansMisesEnAvant, texteBilan,
} from "../services/miseEnAvant.js";
import { PLACES_MISE_EN_AVANT, PERIODE_ROTATION_MS } from "../constants/miseEnAvant.js";
import { traduireTexteNotification } from "../utils/traduireNotification.js";
import { cacheClear, cacheGet, cacheSet } from "../utils/catalogCache.js";
import { createUser, createDriverDoc, createActivityDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Mises en avant, lot F3b (02/01/2027 — exploitant : « tres bien jsuis
// d'accord ») : places limitées par emplacement et par pays, prochaine date
// libre quand c'est complet, rotation équitable, bilan chiffré (visites,
// affichages sponsorisés, demandes) envoyé à la fin et consultable dans
// Statistiques.

const JOUR = 24 * 3600 * 1000;
const dans30j = () => new Date(Date.now() + 30 * JOUR);

const abonne = async (plan) => {
  const p = await createUser({ role: "partenaire", country: "MA" });
  await Subscription.create({ vendor: p._id, plan, planDetails: { startDate: new Date(), endDate: dans30j(), isActive: true } });
  return p;
};
const appeler = async (handler, opts) => {
  const { req, res } = mockReqRes(opts);
  await handler(req, res);
  return res;
};
const commander = (p, body) => appeler(purchaseBoost, { user: p, body });
// Attend la fin des écritures « jamais attendues » (compteurs non bloquants).
const laisserEcrire = () => new Promise((r) => setTimeout(r, 150));

/** Remplit un emplacement « À la une » chauffeurs du Maroc, fins échelonnées. */
async function remplirChauffeursMA(n, { pays = "MA" } = {}) {
  const fins = [];
  for (let i = 0; i < n; i++) {
    const fin = new Date(Date.now() + (i + 2) * JOUR);
    fins.push(fin);
    await createDriverDoc({ country: pays, sponsoredUntil: fin, boostLevel: 2, boostNiveau: "une" });
  }
  // Le pays d'un chauffeur est hérité du partenaire : on le pose après coup.
  await Driver.updateMany({}, { $set: { country: pays } });
  return fins;
}

beforeEach(() => cacheClear());

describe("Places limitées par emplacement", () => {
  it("emplacement complet : commande refusée (409) avec la prochaine date libre, rien d'enregistré", async () => {
    const places = PLACES_MISE_EN_AVANT.une.chauffeur;
    const fins = await remplirChauffeursMA(places);
    const p = await abonne("business");
    const d = await createDriverDoc({ owner: p._id });
    await Driver.updateOne({ _id: d._id }, { $set: { country: "MA" } });

    const res = await commander(p, { cible: "chauffeur", annonceId: String(d._id), tier: "une_7" });
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe("EMPLACEMENT_COMPLET");
    expect(res.body.places).toBe(places);
    // La première place se libère à la fin la plus proche.
    expect(new Date(res.body.prochaineDateLibre).getTime()).toBe(fins[0].getTime());
    expect(res.body.message).toMatch(/prochaine place libre le/);
    expect((await Driver.findById(d._id).lean()).sponsoredUntil ?? null).toBeNull();
    const sub = await Subscription.findOne({ vendor: p._id }).lean();
    expect(sub.boosts || [], "quota inclus non consommé").toHaveLength(0);
  });

  it("les places sont comptées par pays : un emplacement plein en France ne bloque pas le Maroc", async () => {
    await remplirChauffeursMA(PLACES_MISE_EN_AVANT.une.chauffeur, { pays: "FR" });
    const p = await abonne("business");
    const d = await createDriverDoc({ owner: p._id });
    await Driver.updateOne({ _id: d._id }, { $set: { country: "MA" } });
    const res = await commander(p, { cible: "chauffeur", annonceId: String(d._id), tier: "une_7" });
    expect(res.statusCode).toBe(201);
  });

  it("« À la une » et « Accueil » ont chacun leurs places ; une place se libère à la date de fin", async () => {
    const maintenant = new Date();
    const act = await createActivityDoc({ country: "MA", sponsoredUntil: new Date(Date.now() + JOUR), boostLevel: 3, boostNiveau: "accueil" });
    const accueil = await disponibilite({ cible: "activite", niveau: "accueil", pays: "MA", maintenant });
    expect(accueil).toMatchObject({ places: PLACES_MISE_EN_AVANT.accueil.activite, occupees: 1, libre: true });
    const une = await disponibilite({ cible: "activite", niveau: "une", pays: "MA", maintenant });
    expect(une.occupees).toBe(0);
    // Après la date de fin, la place est de nouveau libre (aucune tâche planifiée).
    const apres = await disponibilite({ cible: "activite", niveau: "accueil", pays: "MA", maintenant: new Date(Date.now() + 2 * JOUR) });
    expect(apres.occupees).toBe(0);
    expect(String(act._id)).toBeTruthy();
  });

  it("GET disponibilite : places libres des deux niveaux (véhicules/loisirs), « Accueil » absent pour un chauffeur", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const a = await createActivityDoc({ owner: p._id, country: "MA" });
    const r1 = await appeler(getDisponibiliteBoost, { user: p, query: { cible: "activite", annonceId: String(a._id) } });
    expect(r1.statusCode).toBe(200);
    expect(r1.body.une).toMatchObject({ places: PLACES_MISE_EN_AVANT.une.activite, occupees: 0, libre: true });
    expect(r1.body.accueil).toMatchObject({ places: PLACES_MISE_EN_AVANT.accueil.activite, libre: true });
    const d = await createDriverDoc({ owner: p._id });
    const r2 = await appeler(getDisponibiliteBoost, { user: p, query: { cible: "chauffeur", annonceId: String(d._id) } });
    expect(r2.body.accueil).toBeNull();
    // Annonce d'un autre partenaire : 404, identifiant malformé : 400.
    const autre = await createDriverDoc();
    expect((await appeler(getDisponibiliteBoost, { user: p, query: { cible: "chauffeur", annonceId: String(autre._id) } })).statusCode).toBe(404);
    expect((await appeler(getDisponibiliteBoost, { user: p, query: { cible: "chauffeur", annonceId: "xyz" } })).statusCode).toBe(400);
  });
});

describe("Rotation équitable", () => {
  const sponso = (id, niveau = 2) => ({ _id: id, owner: new mongoose.Types.ObjectId(), sponsoredUntil: new Date(Date.now() + JOUR), boostLevel: niveau });

  it("même ordre pendant une heure, ordre différent au fil des heures ; le niveau supérieur reste devant", async () => {
    const ids = Array.from({ length: 5 }, () => new mongoose.Types.ObjectId());
    const liste = [...ids.map((id) => sponso(id)), { _id: new mongoose.Types.ObjectId(), owner: new mongoose.Types.ObjectId() }];
    const h0 = new Date("2027-01-02T10:05:00Z");
    const ordre = (m) => classerCatalogue(liste, new Map(), { maintenant: m }).map((d) => String(d._id));
    expect(ordre(h0)).toEqual(ordre(new Date(h0.getTime() + 20 * 60 * 1000)));
    const premiers = new Set();
    for (let h = 0; h < 24; h++) premiers.add(ordre(new Date(h0.getTime() + h * PERIODE_ROTATION_MS))[0]);
    expect(premiers.size, "plusieurs annonces passent en tête au fil de la journée").toBeGreaterThan(1);
    // L'annonce non mise en avant reste derrière toutes les autres.
    expect(ordre(h0).at(-1)).toBe(String(liste.at(-1)._id));
    // Un niveau « Accueil » (3) passe toujours devant « À la une » (2).
    const accueil = sponso(new mongoose.Types.ObjectId(), 3);
    for (let h = 0; h < 6; h++) {
      expect(classerCatalogue([...liste, accueil], new Map(), { maintenant: new Date(h0.getTime() + h * PERIODE_ROTATION_MS) })[0]._id).toBe(accueil._id);
    }
    expect(typeof cleRotation(ids[0], h0)).toBe("number");
  });

  it("page triée en base : seuls les blocs mis en avant de même niveau tournent, le reste ne bouge pas", () => {
    const a = { _id: "a", sponsorise: true, boostLevel: 3 };
    const b = { _id: "b", sponsorise: true, boostLevel: 2 };
    const c = { _id: "c", sponsorise: true, boostLevel: 2 };
    const x = { _id: "x", sponsorise: false };
    const y = { _id: "y", sponsorise: false };
    for (let h = 0; h < 10; h++) {
      const r = tournerSponsorises([a, b, c, x, y], new Date(Date.UTC(2027, 0, 2, h))).map((d) => d._id);
      expect(r[0]).toBe("a");
      expect(new Set(r.slice(1, 3))).toEqual(new Set(["b", "c"]));
      expect(r.slice(3)).toEqual(["x", "y"]);
    }
  });
});

describe("Compteurs du bilan", () => {
  it("activation : relevé des compteurs de départ sur la commande, catalogue vidé du cache", async () => {
    const p = await abonne("business");
    const d = await createDriverDoc({ owner: p._id });
    await Driver.updateOne({ _id: d._id }, { $set: { vues: 40, affichagesSponsorises: 7 } });
    cacheSet("drivers:test", ["ancien"]);
    expect(cacheGet("drivers:test")).toEqual(["ancien"]);
    const res = await commander(p, { cible: "chauffeur", annonceId: String(d._id), tier: "une_7" });
    expect(res.statusCode).toBe(201);
    expect(cacheGet("drivers:test"), "la mise en avant apparaît tout de suite").toBeUndefined();
    const b = (await Subscription.findOne({ vendor: p._id }).lean()).boosts.at(-1);
    expect(b.bilan).toMatchObject({ vuesDepart: 40, affichagesDepart: 7 });
  });

  it("catalogue des chauffeurs : un affichage compté par chauffeur mis en avant servi, y compris depuis le cache", async () => {
    const mis = await createDriverDoc({ country: "MA", sponsoredUntil: new Date(Date.now() + JOUR), boostLevel: 2, boostNiveau: "une" });
    const normal = await createDriverDoc({ country: "MA" });
    await appeler(getDrivers, { query: {} });
    await appeler(getDrivers, { query: {} }); // deuxième réponse servie par le cache
    await laisserEcrire();
    expect((await Driver.findById(mis._id).lean()).affichagesSponsorises).toBe(2);
    expect((await Driver.findById(normal._id).lean()).affichagesSponsorises || 0).toBe(0);
  });

  it("visites : fiche chauffeur et fiche loisir comptées pour un visiteur, jamais pour le propriétaire", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const d = await createDriverDoc({ owner: p._id });
    const a = await createActivityDoc({ owner: p._id });
    const visiteur = await createUser({ role: "client" });
    await appeler(getDriverPublic, { params: { id: String(d._id) }, user: visiteur });
    await appeler(getDriverPublic, { params: { id: String(d._id) } });
    await appeler(getDriverPublic, { params: { id: String(d._id) }, user: p });
    await appeler(getActivityById, { params: { id: String(a._id) }, user: visiteur });
    await appeler(getActivityById, { params: { id: String(a._id) }, user: p });
    await laisserEcrire();
    expect((await Driver.findById(d._id).lean()).vues).toBe(2);
    expect((await Activity.findById(a._id).lean()).vues).toBe(1);
  });

  it("calcul : visites et affichages gagnés depuis le début, demandes pendant et sur la même durée avant", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const a = await createActivityDoc({ owner: p._id, vues: 130, affichagesSponsorises: 500 });
    const debut = new Date(Date.now() - 7 * JOUR);
    const boost = {
      cible: "activite", annonce: a._id, tier: "une_7", startDate: debut, endDate: new Date(),
      bilan: { vuesDepart: 100, affichagesDepart: 200 },
    };
    const client = await createUser({ role: "client" });
    const resa = (jours) => Booking.collection.insertOne({ type: "activite", activity: a._id, client: client._id, createdAt: new Date(Date.now() - jours * JOUR) });
    await resa(1); await resa(3); await resa(9); await resa(20);
    const c = await calculerBilan(boost);
    expect(c).toEqual({ vues: 30, affichages: 300, demandes: 2, demandesAvant: 1 });
  });
});

describe("Bilan de fin", () => {
  async function boostTermine({ mesure = true, finIlYA = JOUR } = {}) {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const a = await createActivityDoc({ owner: p._id, title: "Balade à dos de dromadaire", vues: 60, affichagesSponsorises: 90 });
    const fin = new Date(Date.now() - finIlYA);
    await Subscription.create({
      vendor: p._id,
      boosts: [{
        cible: "activite", annonce: a._id, tier: "une_7", isActive: true, montant: 0,
        startDate: new Date(fin.getTime() - 7 * JOUR), endDate: fin,
        bilan: mesure ? { vuesDepart: 10, affichagesDepart: 40 } : {},
      }],
    });
    return p;
  }

  it("envoyé une seule fois (application + e-mail par le filet), chiffres figés sur la commande", async () => {
    const p = await boostTermine();
    expect(await envoyerBilansMisesEnAvant()).toEqual({ bilansMisesEnAvant: 1 });
    expect(await envoyerBilansMisesEnAvant(), "pas deux fois").toEqual({ bilansMisesEnAvant: 0 });
    const notifs = await Notification.find({ user: p._id, titre: "Bilan de votre mise en avant" }).lean();
    expect(notifs).toHaveLength(1);
    expect(notifs[0].message).toBe(texteBilan({ libelle: "« À la une » 7 jours", titre: "Balade à dos de dromadaire", vues: 50, affichages: 50, demandes: 0, demandesAvant: 0 }).message);
    expect(notifs[0].lien).toBe("/vendor/dashboard?tab=statistiques");
    const b = (await Subscription.findOne({ vendor: p._id }).lean()).boosts[0];
    expect(b.bilan).toMatchObject({ vues: 50, affichages: 50, demandes: 0 });
    expect(b.bilan.envoyeLe).toBeTruthy();
  });

  it("rien pour une mise en avant sans relevé de départ (commandée avant F3b), ni pour une fin trop ancienne", async () => {
    await boostTermine({ mesure: false });
    await boostTermine({ finIlYA: 5 * JOUR });
    expect(await envoyerBilansMisesEnAvant()).toEqual({ bilansMisesEnAvant: 0 });
  });

  it("traduit dans les cinq langues (libellé du palier compris)", () => {
    const { message } = texteBilan({ libelle: "« Accueil » 15 jours", titre: "Dacia Logan", vues: 3, affichages: 12, demandes: 1, demandesAvant: 0 });
    expect(traduireTexteNotification(message, "en")).toBe("Your featured placement “Home page” 15 days for “Dacia Logan” has ended. Listing visits: 3; sponsored impressions: 12; requests received: 1 (0 over the same period just before). Details in My space › Statistics.");
    for (const l of ["ar", "es", "zh"]) expect(traduireTexteNotification(message, l)).not.toBe(message);
    expect(traduireTexteNotification("Votre mise en avant « À la une » 7 jours est active jusqu'au 09/01/2027.", "es"))
      .toBe("Su destacado «Portada» 7 días está activo hasta el 09/01/2027.");
  });

  it("Statistiques : historique avec chiffres figés, en cours à date, « non mesurée » avant F3b", async () => {
    const p = await boostTermine();
    await envoyerBilansMisesEnAvant();
    const a2 = await createActivityDoc({ owner: p._id, title: "Quad", vues: 5 });
    const sub = await Subscription.findOne({ vendor: p._id });
    sub.boosts.push(
      { cible: "activite", annonce: a2._id, tier: "accueil_15", isActive: true, startDate: new Date(Date.now() - JOUR), endDate: new Date(Date.now() + 14 * JOUR), bilan: { vuesDepart: 2, affichagesDepart: 0 } },
      { cible: "activite", annonce: a2._id, tier: "une_30", isActive: true, startDate: new Date(Date.now() - 40 * JOUR), endDate: new Date(Date.now() - 10 * JOUR) },
    );
    await sub.save();
    const res = await appeler(getBilansBoosts, { user: p });
    expect(res.statusCode).toBe(200);
    const [enCours, termine, ancien] = res.body.bilans;
    expect(enCours).toMatchObject({ titre: "Quad", niveau: "accueil", palier: "accueil_15", enCours: true, chiffres: { vues: 3, affichages: 0, demandes: 0 } });
    expect(termine).toMatchObject({ titre: "Balade à dos de dromadaire", enCours: false, chiffres: { vues: 50, affichages: 50 } });
    expect(ancien.chiffres).toBeNull();
  });
});
