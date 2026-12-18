import { describe, it, expect } from "vitest";
import { correspond, verifierAlertes, lienCatalogue, libelleAlerte } from "../services/alertesRecherche.js";
import { creerAlerte, desabonner, mesAlertes } from "../controllers/alerteRechercheController.js";
import AlerteRecherche, { MAX_ALERTES_PAR_COMPTE } from "../models/AlerteRecherche.js";
import Notification from "../models/Notification.js";
import { createUser, createVehicleDoc, createDriverDoc, createActivityDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Alertes de recherche (exploitant, 2026-12-17) : application + e-mail, au
// plus une fois par jour, désabonnement en un clic.

const HEURE = 3600e3;

async function creer(user, corps) {
  const { req, res } = mockReqRes({ user, body: corps });
  await creerAlerte(req, res);
  return res;
}

describe("Alertes de recherche — correspondance", () => {
  it("applique les mêmes critères que le catalogue", () => {
    const v = { type: "location", country: "MA", ville: "Marrakech", vehicleType: "SUV", etat: "Bon état", title: "Dacia Duster" };
    expect(correspond(v, { mode: "Louer", country: "MA", lieu: "marrakech", vehicleType: "SUV" })).toBe(true);
    expect(correspond(v, { mode: "Acheter" })).toBe(false);
    expect(correspond(v, { mode: "Louer", lieu: "Agadir" })).toBe(false);
    expect(correspond(v, { mode: "Louer", vehicleType: "Berline" })).toBe(false);
    expect(correspond(v, { mode: "Louer", country: "FR" })).toBe(false);
    expect(correspond({ ...v, type: "vente", etat: "Neuf" }, { mode: "Acheter", etat: "Occasion" })).toBe(false);
    expect(correspond({ ...v, type: "vente" }, { mode: "Acheter", etat: "Occasion" })).toBe(true);
    expect(lienCatalogue({ mode: "Louer", lieu: "Marrakech", vehicleType: "SUV" })).toBe("/catalogue?mode=Louer&location=Marrakech&type=SUV");
  });
});

describe("Alertes de recherche — envoi", () => {
  it("une notification groupée pour les nouvelles annonces, puis rien avant 24 h", async () => {
    const client = await createUser({ role: "client" });
    const partenaire = await createUser({ role: "partenaire" });
    const r = await creer(client, { mode: "Louer", country: "MA", lieu: "Marrakech" });
    expect(r.statusCode).toBe(201);
    // Annonce antérieure à l'alerte : ignorée.
    await AlerteRecherche.updateOne({ _id: r.body.alerte.id }, { $set: { derniereVerification: new Date(Date.now() - HEURE) } });
    await createVehicleDoc({ owner: partenaire._id, type: "location", status: "approved", country: "MA", ville: "Marrakech", title: "Kia Picanto", createdAt: new Date(Date.now() - 2 * HEURE) });
    await createVehicleDoc({ owner: partenaire._id, type: "location", status: "approved", country: "MA", ville: "Marrakech", title: "Dacia Duster" });
    await createVehicleDoc({ owner: partenaire._id, type: "location", status: "approved", country: "MA", ville: "Agadir", title: "Peugeot 208" });
    await createVehicleDoc({ owner: partenaire._id, type: "location", status: "pending", country: "MA", ville: "Marrakech", title: "En attente" });

    expect((await verifierAlertes()).envoyees).toBe(1);
    const notifs = await Notification.find({ user: client._id, type: "alerte_recherche" }).lean();
    expect(notifs).toHaveLength(1);
    expect(notifs[0].titre).toMatch(/^1 nouvelle annonce/);
    expect(notifs[0].message).toMatch(/Dacia Duster/);
    expect(notifs[0].message).not.toMatch(/Kia Picanto|Peugeot|En attente/);
    expect(notifs[0].message).toMatch(/\/alertes\/desabonner\/[a-f0-9]{48}/);
    expect(notifs[0].lien).toBe("/catalogue?mode=Louer&location=Marrakech");

    // Nouvelle annonce une heure plus tard : rien avant 24 h.
    await createVehicleDoc({ owner: partenaire._id, type: "location", status: "approved", country: "MA", ville: "Marrakech", title: "Renault Clio" });
    expect((await verifierAlertes(new Date(Date.now() + HEURE))).envoyees).toBe(0);
    // Le lendemain : elle part, seule.
    expect((await verifierAlertes(new Date(Date.now() + 25 * HEURE))).envoyees).toBe(1);
    const apres = await Notification.find({ user: client._id, type: "alerte_recherche" }).sort({ createdAt: 1 }).lean();
    expect(apres).toHaveLength(2);
    expect(apres[1].message).toMatch(/Renault Clio/);
    expect(apres[1].message).not.toMatch(/Dacia Duster/);
  });

  it("désabonnement en un clic par le jeton, sans connexion", async () => {
    const client = await createUser({ role: "client" });
    const r = await creer(client, { mode: "Acheter" });
    const a = await AlerteRecherche.findById(r.body.alerte.id).lean();
    const { req, res } = mockReqRes({ params: { jeton: a.jeton } });
    await desabonner(req, res);
    expect(res.statusCode).toBe(200);
    expect((await AlerteRecherche.findById(a._id).lean()).actif).toBe(false);
    const faux = mockReqRes({ params: { jeton: "x".repeat(48) } });
    await desabonner(faux.req, faux.res);
    expect(faux.res.statusCode).toBe(404);
  });

  it(`au plus ${MAX_ALERTES_PAR_COMPTE} alertes actives, sans doublon`, async () => {
    const client = await createUser({ role: "client" });
    const villes = Array.from({ length: MAX_ALERTES_PAR_COMPTE }, (_, i) => `Ville ${i}`);
    for (const lieu of villes) expect((await creer(client, { mode: "Louer", lieu })).statusCode).toBe(201);
    expect((await creer(client, { mode: "Louer", lieu: "Ville 0" })).statusCode).toBe(200); // doublon
    expect((await creer(client, { mode: "Louer", lieu: "Encore une" })).statusCode).toBe(409);
    expect((await creer(client, { mode: "Import" })).statusCode).toBe(400);
    const { req, res } = mockReqRes({ user: client });
    await mesAlertes(req, res);
    expect(res.body.alertes).toHaveLength(MAX_ALERTES_PAR_COMPTE);
  });
});

// Étape 2 (2026-12-17) : prix max dans la devise du pays, sans conversion ;
// pièces, loisirs et chauffeurs.
describe("Alertes de recherche — étape 2", () => {
  it("prix max : comparé seulement dans la devise de l'alerte, jamais converti", () => {
    const c = { mode: "Louer", country: "MA", prixMax: 400, devise: "MAD" };
    const v = { type: "location", country: "MA", prixDevise: "MAD" };
    expect(correspond({ ...v, pricePerDay: 350 }, c)).toBe(true);
    expect(correspond({ ...v, pricePerDay: 450 }, c)).toBe(false);
    // Ancienne annonce en USD : pas comparable, donc signalée (comme au catalogue).
    expect(correspond({ ...v, prixDevise: null, pricePerDay: 450 }, c)).toBe(true);
    expect(correspond({ type: "vente", country: "MA", prixDevise: "MAD", priceForSale: 90000 }, { mode: "Acheter", prixMax: 80000, devise: "MAD" })).toBe(false);
    expect(lienCatalogue(c)).toBe("/catalogue?mode=Louer&prixMax=400");
    expect(libelleAlerte(c)).toMatch(/^Location · ≤ 400 DH\/jour$/);
  });

  it("le serveur fixe la devise du pays ; pas de prix sans pays ni hors véhicules", async () => {
    const client = await createUser({ role: "client" });
    const avec = await creer(client, { mode: "Louer", country: "MA", prixMax: 500 });
    expect(avec.statusCode).toBe(201);
    expect(avec.body.alerte.criteres).toMatchObject({ prixMax: 500, devise: "MAD" });
    const sansPays = await creer(client, { mode: "Acheter", prixMax: 500 });
    expect(sansPays.body.alerte.criteres.prixMax).toBeNull();
    const pieces = await creer(client, { mode: "Pieces", country: "MA", prixMax: 500, categorie: "FREINAGE", vehicleType: "SUV" });
    expect(pieces.statusCode).toBe(201);
    expect(pieces.body.alerte.criteres).toMatchObject({ prixMax: null, devise: null, vehicleType: null });
    const loisirs = await creer(client, { mode: "Autres", categorie: "QUAD" });
    expect(loisirs.body.alerte.criteres.categorie).toBe("QUAD");
    expect(loisirs.body.alerte.libelle).toBe("Loisirs · Quad");
    expect(pieces.body.alerte.libelle).toBe("Pièces · Freinage");
    const faux = await creer(client, { mode: "Autres", categorie: "N'importe quoi" });
    expect(faux.body.alerte.criteres.categorie).toBeNull();
  });

  it("loisirs et chauffeurs : nouvelles fiches publiées signalées, critères respectés", async () => {
    const client = await createUser({ role: "client" });
    const partenaire = await createUser({ role: "partenaire" });
    const rA = await creer(client, { mode: "Autres", country: "MA", categorie: "QUAD" });
    const rC = await creer(client, { mode: "Chauffeur", country: "MA", lieu: "Casablanca" });
    await AlerteRecherche.updateMany({ _id: { $in: [rA.body.alerte.id, rC.body.alerte.id] } }, { $set: { derniereVerification: new Date(Date.now() - HEURE) } });
    await createActivityDoc({ owner: partenaire._id, country: "MA", ville: "Agafay", title: "Quad Agafay" });
    await createActivityDoc({ owner: partenaire._id, country: "MA", title: "Jet ski", activityType: "JETSKI" });
    await createActivityDoc({ owner: partenaire._id, country: "MA", title: "Quad en attente", status: "pending" });
    await createDriverDoc({ owner: partenaire._id, country: "MA", zone: "Casablanca", firstName: "Karim", lastName: "B" });
    await createDriverDoc({ owner: partenaire._id, country: "MA", zone: "Rabat", firstName: "Samir", lastName: "C" });
    // Fiche du client lui-même : jamais signalée.
    await createDriverDoc({ owner: client._id, country: "MA", zone: "Casablanca", firstName: "Moi", lastName: "Meme" });

    expect((await verifierAlertes()).envoyees).toBe(2);
    const notifs = await Notification.find({ user: client._id, type: "alerte_recherche" }).lean();
    const loisirs = notifs.find((n) => n.lien.includes("mode=Autres"));
    const chauffeurs = notifs.find((n) => n.lien.includes("mode=Chauffeur"));
    expect(loisirs.message).toMatch(/Quad Agafay/);
    expect(loisirs.message).not.toMatch(/Jet ski|en attente/);
    expect(loisirs.lien).toBe("/catalogue?mode=Autres&activityType=QUAD");
    expect(chauffeurs.message).toMatch(/Chauffeur pro \(Casablanca\)/);
    expect(chauffeurs.titre).toMatch(/^1 nouvelle annonce/);
  });
});
