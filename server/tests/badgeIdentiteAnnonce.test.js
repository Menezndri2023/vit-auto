import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import Vehicle from "../models/Vehicle.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";

// Décision de l'exploitant (14/12/2026) : le badge « Vérifié » d'une annonce
// ne s'affiche que si l'identité du partenaire est RÉELLEMENT vérifiée. Ni la
// certification ni l'Offre Partenaire ne l'ouvrent. Le public reçoit un
// booléen `identiteVerifiee`, jamais le statut KYC lui-même.
let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });

const CASA = { type: "Point", coordinates: [-7.5898, 33.5731] };

async function deuxAnnonces() {
  const verifie = await createUser({ role: "partenaire", country: "MA", kycStatus: "VERIFIE", firstName: "Verifie" });
  // Fondateur certifié mais identité NON vérifiée : pas de badge.
  const nonVerifie = await createUser({ role: "partenaire", country: "MA", kycStatus: "EN_ATTENTE", firstName: "Attente", certificationBadge: "fondateur", isFounder: true });
  const a = await createVehicleDoc({ owner: verifie._id, country: "MA", ville: "Casablanca" });
  const b = await createVehicleDoc({ owner: nonVerifie._id, country: "MA", ville: "Casablanca" });
  await Vehicle.updateMany({ _id: { $in: [a._id, b._id] } }, { $set: { location: CASA } });
  await Vehicle.syncIndexes(); // $geoNear exige l'index 2dsphere (absent d'une base de test neuve)
  return { a, b };
}

const parId = (liste, id) => liste.find((v) => String(v._id) === String(id));

describe("Badge « identité vérifiée » sur les annonces", () => {
  it("catalogue, recherche par proximité et fiche : vrai seulement si l'identité est vérifiée, statut KYC jamais livré", async () => {
    const { a, b } = await deuxAnnonces();

    const liste = await request(app).get("/api/vehicles?country=MA").set("x-country", "MA");
    expect(liste.status).toBe(200);
    expect(parId(liste.body.vehicles, a._id).owner.identiteVerifiee).toBe(true);
    expect(parId(liste.body.vehicles, b._id).owner.identiteVerifiee).toBe(false);

    const proches = await request(app).get("/api/vehicles?country=MA&lat=33.5731&lng=-7.5898&radiusKm=20").set("x-country", "MA");
    expect(proches.status).toBe(200);
    expect(parId(proches.body.vehicles, a._id).owner.identiteVerifiee).toBe(true);
    expect(parId(proches.body.vehicles, b._id).owner.identiteVerifiee).toBe(false);

    const ficheA = await request(app).get(`/api/vehicles/${a._id}`);
    const ficheB = await request(app).get(`/api/vehicles/${b._id}`);
    const corpsA = ficheA.body.vehicle || ficheA.body;
    const corpsB = ficheB.body.vehicle || ficheB.body;
    expect(corpsA.owner.identiteVerifiee).toBe(true);
    expect(corpsB.owner.identiteVerifiee).toBe(false);

    for (const corps of [liste.body, proches.body, ficheA.body, ficheB.body]) {
      const t = JSON.stringify(corps); const m = t.match(/.{0,80}("kycStatus"|"VERIFIE"|"EN_ATTENTE").{0,40}/);
      expect(m && m[0]).toBeNull();
    }
  });
});

// Badge « Entreprise vérifiée » (21/12/2026) : registre de commerce contrôlé
// par l'équipe. Même principe : un booléen, jamais le reste de la validation
// partenaire (pièces manquantes, relances, dates).
describe("Badge « entreprise vérifiée » sur les annonces et la page publique", () => {
  it("catalogue, proximité, fiche et page partenaire : booléen seul, validationPartenaire jamais livré", async () => {
    const { a, b } = await deuxAnnonces();
    const User = (await import("../models/User.js")).default;
    const proA = (await Vehicle.findById(a._id).lean()).owner;
    await User.updateOne({ _id: proA }, { $set: { "validationPartenaire.entrepriseVerifiee": true, "validationPartenaire.manquants": ["contact"], "validationPartenaire.statut": "valide" } });

    const liste = await request(app).get("/api/vehicles?country=MA").set("x-country", "MA");
    expect(parId(liste.body.vehicles, a._id).owner.entrepriseVerifiee).toBe(true);
    expect(parId(liste.body.vehicles, b._id).owner.entrepriseVerifiee).toBe(false);

    const proches = await request(app).get("/api/vehicles?country=MA&lat=33.5731&lng=-7.5898&radiusKm=20").set("x-country", "MA");
    expect(parId(proches.body.vehicles, a._id).owner.entrepriseVerifiee).toBe(true);
    expect(parId(proches.body.vehicles, b._id).owner.entrepriseVerifiee).toBe(false);

    const ficheA = await request(app).get(`/api/vehicles/${a._id}`);
    expect((ficheA.body.vehicle || ficheA.body).owner.entrepriseVerifiee).toBe(true);

    const profil = await request(app).get(`/api/users/${proA}/public`);
    expect(profil.status).toBe(200);
    expect(profil.body.entrepriseVerifiee).toBe(true);

    for (const corps of [liste.body, proches.body, ficheA.body, profil.body]) {
      expect(JSON.stringify(corps)).not.toMatch(/validationPartenaire|"manquants"|"relances"/);
    }
  });
});
