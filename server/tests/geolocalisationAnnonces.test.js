import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";

// Géolocalisation des annonces (2026-12-16) :
//  · le point GPS (`location`, recherche par proximité) suit les coordonnées à
//    CHAQUE modification, pas seulement à la création (findByIdAndUpdate ne
//    passe pas par pre("save")) ;
//  · une annonce sans coordonnées (349 sur 458 en production) calcule ses
//    frais de livraison depuis l'agence du loueur au lieu de les refuser.
let app, Vehicle, PartnerBusiness, createUser, createVehicleDoc;
beforeAll(async () => {
  ({ default: app } = await import("../server.js"));
  ({ default: Vehicle } = await import("../models/Vehicle.js"));
  ({ default: PartnerBusiness } = await import("../models/PartnerBusiness.js"));
  ({ createUser, createVehicleDoc } = await import("./helpers/fixtures.js"));
});

const CASA = { lat: 33.5731, lng: -7.5898 };
const RABAT = { lat: 34.0209, lng: -6.8416 };

describe("Vehicle.location suit les coordonnées", () => {
  it("création : point GPS posé depuis coordonnees", async () => {
    const v = await createVehicleDoc({ coordonnees: CASA, country: "MA" });
    expect(v.location.coordinates).toEqual([CASA.lng, CASA.lat]);
  });

  it("findByIdAndUpdate (champ direct ou $set) : le point suit la nouvelle adresse", async () => {
    const v = await createVehicleDoc({ coordonnees: CASA, country: "MA" });
    await Vehicle.findByIdAndUpdate(v._id, { coordonnees: RABAT });
    expect((await Vehicle.findById(v._id).lean()).location.coordinates).toEqual([RABAT.lng, RABAT.lat]);
    await Vehicle.updateOne({ _id: v._id }, { $set: { coordonnees: CASA } });
    expect((await Vehicle.findById(v._id).lean()).location.coordinates).toEqual([CASA.lng, CASA.lat]);
  });

  it("coordonnées effacées ou invalides : le point disparaît (jamais un point faux)", async () => {
    const v = await createVehicleDoc({ coordonnees: CASA, country: "MA" });
    await Vehicle.findByIdAndUpdate(v._id, { coordonnees: { lat: null, lng: null } });
    expect((await Vehicle.findById(v._id).lean()).location).toBeUndefined();
  });

  it("une modification sans coordonnées ne touche pas au point", async () => {
    const v = await createVehicleDoc({ coordonnees: CASA, country: "MA" });
    await Vehicle.findByIdAndUpdate(v._id, { title: "Autre titre" });
    expect((await Vehicle.findById(v._id).lean()).location.coordinates).toEqual([CASA.lng, CASA.lat]);
  });

  it("la recherche « près de moi » du serveur trouve l'annonce à sa NOUVELLE adresse", async () => {
    const v = await createVehicleDoc({ coordonnees: CASA, country: "MA", title: `Proximité ${Date.now()}` });
    await Vehicle.findByIdAndUpdate(v._id, { coordonnees: RABAT });
    // La base de test est vidée (index compris) après chaque test : $geoNear
    // exige l'index 2dsphere. En production il existe (location_2dsphere).
    await Vehicle.syncIndexes();
    const res = await request(app).get(`/api/vehicles?lat=${RABAT.lat}&lng=${RABAT.lng}&radiusKm=5&country=MA`);
    expect(res.status).toBe(200);
    const ids = (res.body.vehicles || res.body.data || []).map((x) => String(x._id));
    expect(ids).toContain(String(v._id));
  });
});

describe("GET /api/geo/delivery-fee — annonce sans coordonnées", () => {
  it("repli sur l'agence du loueur : un montant au lieu d'un refus", async () => {
    const owner = await createUser({ role: "partenaire", country: "MA" });
    const agence = await PartnerBusiness.create({ owner: owner._id, companyName: "Agence test", country: "MA", ville: "Casablanca", coordonnees: CASA });
    const v = await createVehicleDoc({ owner: owner._id, business: agence._id, country: "MA" });
    expect(v.coordonnees?.lat ?? null).toBeNull();
    const res = await request(app).get(`/api/geo/delivery-fee?clientLat=${RABAT.lat}&clientLng=${RABAT.lng}&vehicleId=${v._id}`);
    expect(res.status).toBe(200);
    expect(res.body.distanceKm).toBeGreaterThan(80);
    expect(res.body.distanceKm).toBeLessThan(100);
  });

  it("ni annonce ni agence géolocalisées : refus explicite (400), pas d'erreur serveur", async () => {
    const v = await createVehicleDoc({ country: "MA" });
    const res = await request(app).get(`/api/geo/delivery-fee?clientLat=${RABAT.lat}&clientLng=${RABAT.lng}&vehicleId=${v._id}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("ADRESSE_DEPART_INCONNUE"); // l'écran affiche « à convenir avec le loueur »
  });

  it("identifiant d'annonce mal formé : jamais une erreur 500", async () => {
    const res = await request(app).get(`/api/geo/delivery-fee?clientLat=${RABAT.lat}&clientLng=${RABAT.lng}&vehicleId=pas-un-id`);
    expect(res.status).toBeLessThan(500);
  });
});
