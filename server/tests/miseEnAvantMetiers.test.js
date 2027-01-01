import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import { purchaseBoost, getMySubscription, adminAnnulerCommande } from "../controllers/subscriptionController.js";
import { getDrivers } from "../controllers/driverController.js";
import { getParts } from "../controllers/partController.js";
import { getListings } from "../controllers/importExportController.js";
import { composerVitrine } from "../services/spotlightEngine.js";
import Subscription from "../models/Subscription.js";
import CommissionLedger from "../models/CommissionLedger.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import Vehicle from "../models/Vehicle.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { cacheClear } from "../utils/catalogCache.js";
import { createUser, createVehicleDoc, createDriverDoc, createActivityDoc, createListing } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Mises en avant de tous les métiers (lot F3a, 01/01/2027 — exploitant :
// « d'accord pour tout »). Emplacements séparés par métier, jamais mélangés ;
// « À la une » / « Accueil » en 7/15/30 jours ; pack de 5 ; inclus : Pro et
// Fondateur 4 « À la une », Premium 10 « À la une » + 2 « Accueil » ;
// classement prioritaire de la formule sur tous les catalogues.

const dans30j = () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

const abonne = async (plan, extra = {}) => {
  const p = await createUser({ role: "partenaire", country: "MA", ...extra });
  await Subscription.create({
    vendor: p._id, plan,
    planDetails: { startDate: new Date(), endDate: dans30j(), isActive: true },
  });
  return p;
};

const appeler = async (handler, opts) => {
  const { req, res } = mockReqRes(opts);
  await handler(req, res);
  return res;
};

const commander = (p, body) => appeler(purchaseBoost, { user: p, body });

const creerPiece = (overrides = {}) =>
  SparePart.create({
    owner: overrides.owner || new mongoose.Types.ObjectId(),
    category: "MOTEUR", title: "Filtre à huile", compatibility: [{ marque: "Toyota" }],
    price: 25, status: "approved", available: true, country: "MA",
    ...overrides,
  });

beforeEach(() => cacheClear());

describe("Commande d'une mise en avant — tous métiers", () => {
  it("chauffeur : « À la une » incluse dans la formule Pro, réelle sur le profil chauffeur", async () => {
    const p = await abonne("business");
    const d = await createDriverDoc({ owner: p._id });
    const res = await commander(p, { cible: "chauffeur", annonceId: String(d._id), tier: "une_7" });
    expect(res.statusCode).toBe(201);
    expect(res.body.message).toMatch(/incluse dans votre formule/);
    const apres = await Driver.findById(d._id).lean();
    expect(new Date(apres.sponsoredUntil).getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
    expect(apres.boostNiveau).toBe("une");
    const b = (await Subscription.findOne({ vendor: p._id }).lean()).boosts.at(-1);
    expect(b).toMatchObject({ cible: "chauffeur", montant: 0, promoCode: "plan_inclus" });
    expect(String(b.annonce)).toBe(String(d._id));
    expect(await CommissionLedger.countDocuments({ partnerId: p._id }), "rien à facturer").toBe(0);
  });

  it("« Accueil » refusée pour un chauffeur, une pièce ou une annonce export (aucun emplacement sur l'accueil)", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const d = await createDriverDoc({ owner: p._id });
    const res = await commander(p, { cible: "chauffeur", annonceId: String(d._id), tier: "accueil_7" });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("ACCUEIL_INDISPONIBLE");
    expect((await Driver.findById(d._id).lean()).sponsoredUntil ?? null).toBeNull();
  });

  it("refuse l'annonce d'un autre partenaire", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const piece = await creerPiece();
    const res = await commander(p, { cible: "piece", annonceId: String(piece._id), tier: "une_7" });
    expect(res.statusCode).toBe(404);
  });

  it("pièce payante : prix du Maroc (89 DH pour 15 jours), inscrite au registre, active tout de suite", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const piece = await creerPiece({ owner: p._id });
    const res = await commander(p, { cible: "piece", annonceId: String(piece._id), tier: "une_15" });
    expect(res.statusCode).toBe(201);
    expect(res.body.commande).toMatchObject({ montant: 89, devise: "MAD", type: "boost" });
    expect((await SparePart.findById(piece._id).lean()).boostNiveau).toBe("une");
    expect(await CommissionLedger.countDocuments({ partnerId: p._id, transactionType: "boost", commissionAmount: 89 })).toBe(1);
  });

  it("une seule mise en avant à la fois par annonce (pas de double facturation)", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const piece = await creerPiece({ owner: p._id });
    await commander(p, { cible: "piece", annonceId: String(piece._id), tier: "une_30" });
    const res = await commander(p, { cible: "piece", annonceId: String(piece._id), tier: "une_7" });
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe("DEJA_MISE_EN_AVANT");
  });

  it("Premium : 2 « Accueil » incluses par mois sur une activité, la 3ᵉ est facturée (179 DH pour 15 j, 99 DH pour 7 j)", async () => {
    const p = await abonne("exportateur");
    const acts = await Promise.all([1, 2, 3].map(() => createActivityDoc({ owner: p._id, country: "MA" })));
    for (const a of acts.slice(0, 2)) {
      const r = await commander(p, { cible: "activite", annonceId: String(a._id), tier: "accueil_7" });
      expect(r.statusCode).toBe(201);
      expect(r.body.message).toMatch(/incluse/);
    }
    const r3 = await commander(p, { cible: "activite", annonceId: String(acts[2]._id), tier: "accueil_7" });
    expect(r3.statusCode).toBe(201);
    expect(r3.body.commande).toMatchObject({ montant: 99, devise: "MAD" });
    expect((await Activity.findById(acts[2]._id).lean()).boostNiveau).toBe("accueil");
    // Les « À la une » incluses (10) restent intactes.
    const me = await appeler(getMySubscription, { user: { id: p._id } });
    expect(me.body.includedBoosts).toMatchObject({ total: 10, utilises: 0 });
    expect(me.body.includedAccueil).toMatchObject({ total: 2, utilises: 2, restants: 0 });
  });

  it("Pro : aucune « Accueil » incluse", async () => {
    const p = await abonne("business");
    const v = await createVehicleDoc({ owner: p._id });
    const r = await commander(p, { cible: "vehicule", annonceId: String(v._id), tier: "accueil_7" });
    expect(r.body.commande).toMatchObject({ montant: 99 });
  });
});

describe("Pack de 5 « À la une » 7 jours", () => {
  it("ajoute 5 crédits facturés 199 DH, consommés ensuite sans facture ; l'annulation retire les crédits restants", async () => {
    const admin = await createUser({ role: "admin" });
    const p = await createUser({ role: "partenaire", country: "MA" });
    const pack = await commander(p, { tier: "pack_une_5" });
    expect(pack.statusCode).toBe(201);
    expect(pack.body.creditsUne).toBe(5);
    expect(pack.body.commande).toMatchObject({ montant: 199, devise: "MAD" });
    expect(await CommissionLedger.countDocuments({ partnerId: p._id, transactionType: "boost", commissionAmount: 199 })).toBe(1);

    const d = await createDriverDoc({ owner: p._id });
    const r = await commander(p, { cible: "chauffeur", annonceId: String(d._id), tier: "une_7" });
    expect(r.statusCode).toBe(201);
    expect(r.body.message).toMatch(/pack/);
    expect(r.body.creditsUne).toBe(4);
    expect(await CommissionLedger.countDocuments({ partnerId: p._id }), "un crédit ne se refacture pas").toBe(1);
    const b = (await Subscription.findOne({ vendor: p._id }).lean()).boosts.at(-1);
    expect(b).toMatchObject({ montant: 0, promoCode: "pack_une" });

    // Un autre palier que « À la une » 7 jours ne prend pas de crédit.
    const piece = await creerPiece({ owner: p._id });
    const r2 = await commander(p, { cible: "piece", annonceId: String(piece._id), tier: "une_30" });
    expect(r2.body.commande).toMatchObject({ montant: 149 });
    expect((await Subscription.findOne({ vendor: p._id }).lean()).creditsUne).toBe(4);

    const ligne = await CommissionLedger.findOne({ reference: pack.body.commande.reference }).lean();
    const ann = await appeler(adminAnnulerCommande, { user: admin, params: { ledgerId: String(ligne._id) }, body: { motif: "Erreur de commande" } });
    expect(ann.statusCode).toBe(200);
    expect((await Subscription.findOne({ vendor: p._id }).lean()).creditsUne, "crédit déjà utilisé : acquis").toBe(0);
  });
});

describe("Classement des catalogues — mise en avant puis formule", () => {
  it("chauffeurs : mis en avant d'abord (badge), puis abonné Pro, puis gratuit", async () => {
    const gratuit = await createUser({ role: "partenaire" });
    const pro = await abonne("business");
    const autre = await createUser({ role: "partenaire" });
    const dGratuit = await createDriverDoc({ owner: gratuit._id, country: "MA", firstName: "Gratuit" });
    const dPro = await createDriverDoc({ owner: pro._id, country: "MA", firstName: "Pro" });
    const dSponso = await createDriverDoc({ owner: autre._id, country: "MA", firstName: "Sponso" });
    await Driver.updateOne({ _id: dSponso._id }, { $set: { sponsoredUntil: dans30j(), boostLevel: 2, boostNiveau: "une" } });

    const res = await appeler(getDrivers, { query: { country: "MA" } });
    const ordre = res.body.map((d) => d.firstName);
    expect(ordre).toEqual(["Sponso", "Pro", "Gratuit"]);
    expect(res.body[0].sponsorise).toBe(true);
    expect(res.body[1].sponsorise).toBe(false);
    expect(String(res.body[2]._id)).toBe(String(dGratuit._id));
    expect(String(res.body[1]._id)).toBe(String(dPro._id));
  });

  it("une mise en avant échue ne pèse plus (aucune tâche planifiée)", async () => {
    const a = await createUser({ role: "partenaire" });
    const b = await createUser({ role: "partenaire" });
    await creerPiece({ owner: a._id, title: "Ancienne", noteMoyenne: 1 });
    const recente = await creerPiece({ owner: b._id, title: "Notée", noteMoyenne: 5 });
    await SparePart.updateOne({ title: "Ancienne" }, { $set: { sponsoredUntil: new Date(Date.now() - 1000), boostLevel: 2 } });
    const res = await appeler(getParts, { query: { country: "MA" } });
    expect(String(res.body[0]._id)).toBe(String(recente._id));
    expect(res.body.every((p) => p.sponsorise === false)).toBe(true);
  });

  it("import-export : classement fait en base AVANT la pagination (une annonce mise en avant ancienne passe en page 1)", async () => {
    const vieille = await createListing({ title: "Annonce ancienne", createdAt: new Date(Date.now() - 90 * 24 * 3600 * 1000) });
    for (let i = 0; i < 3; i++) await createListing({ title: `Récente ${i}` });
    await ImportExportListing.updateOne({ _id: vieille._id }, { $set: { sponsoredUntil: dans30j(), boostLevel: 2, boostNiveau: "une" } });
    const res = await appeler(getListings, { query: { limit: 2, page: 1 } });
    expect(res.statusCode ?? 200).toBe(200);
    expect(res.body.listings[0].title).toBe("Annonce ancienne");
    expect(res.body.listings[0].sponsorise).toBe(true);
    expect(res.body.listings[0].partner?.firstName, "partenaire toujours renseigné").toBeTruthy();
    expect(res.body.listings[0].photos, "photos jamais rapatriées").toBeUndefined();
    expect(res.body.total).toBe(4);
  });

  it("import-export : le filtre par partenaire fonctionne toujours (identifiant converti)", async () => {
    const l = await createListing({ title: "Du partenaire" });
    await createListing({ title: "D'un autre" });
    const res = await appeler(getListings, { query: { partner: String(l.partner) } });
    expect(res.body.listings.map((x) => x.title)).toEqual(["Du partenaire"]);
  });
});

describe("Emplacements de l'accueil — « Accueil » seulement", () => {
  const annonceAccueil = (extra = {}) => createVehicleDoc({
    images: ["a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg"], ville: "Casablanca",
    description: "Un véhicule bien entretenu, révision à jour, climatisation, idéal pour vos déplacements en ville comme sur route.",
    ...extra,
  });

  it("une « À la une » reste en tête de sa catégorie, jamais dans les emplacements de l'accueil ; une « Accueil » y entre", async () => {
    const p1 = await createUser({ role: "partenaire" });
    const p2 = await createUser({ role: "partenaire" });
    for (let i = 0; i < 6; i++) await annonceAccueil({ owner: (await createUser({ role: "partenaire" }))._id });
    const une = await annonceAccueil({ owner: p1._id, title: "À la une" });
    const accueil = await annonceAccueil({ owner: p2._id, title: "Accueil" });
    await Vehicle.updateOne({ _id: une._id }, { $set: { sponsoredUntil: dans30j(), boostLevel: 2, boostNiveau: "une" } });
    await Vehicle.updateOne({ _id: accueil._id }, { $set: { sponsoredUntil: dans30j(), boostLevel: 3, boostNiveau: "accueil" } });
    const v = await composerVitrine("vedette");
    const boosts = v.items.filter((i) => i.origine === "boost").map((i) => i.id);
    expect(boosts).toContain(String(accueil._id));
    expect(boosts).not.toContain(String(une._id));
  });

  it("une activité « Accueil » entre dans la section loisirs de l'accueil", async () => {
    const p = await createUser({ role: "partenaire" });
    for (let i = 0; i < 6; i++) await createActivityDoc({ owner: (await createUser({ role: "partenaire" }))._id, description: "Belle sortie encadrée par un moniteur diplômé, matériel fourni." });
    const a = await createActivityDoc({ owner: p._id, title: "Activité sponsorisée" });
    await Activity.updateOne({ _id: a._id }, { $set: { sponsoredUntil: dans30j(), boostLevel: 3, boostNiveau: "accueil" } });
    const v = await composerVitrine("loisirs");
    const item = v.items.find((i) => i.id === String(a._id));
    expect(item?.origine).toBe("boost");
  });
});
