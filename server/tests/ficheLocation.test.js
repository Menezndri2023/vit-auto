import { describe, it, expect, beforeEach } from "vitest";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import Vehicle from "../models/Vehicle.js";
import { createVehicle, updateVehicle, getVehicleById, getVehicleRentalConditions } from "../controllers/vehicleController.js";
import { createBooking } from "../controllers/bookingController.js";
import { normaliserFicheLocation, resumeConditionsLocation } from "../utils/ficheLocation.js";
import { fraisLivraisonLoueur, resolveDeliveryFee } from "../services/deliveryFee.js";
import { figerModalites, politiqueApplicable, POLITIQUE_COMMUNE_LOCATION } from "../services/payment/modalites.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Pôle Location (exploitant, 2026-12-12) : kilométrage, carburant, assurance,
// âge + années de permis obligatoires et affichés ; livraison au choix du
// loueur ; règle d'annulation commune par défaut.

const TAUX = [{ code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 10, active: true }];
const PAYS = [{ code: "MA", name: "Maroc", defaultCurrency: "MAD", active: true }];
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const ficheComplete = (extra = {}) => ({
  title: "Dacia Logan", marque: "Dacia", modele: "Logan", annee: 2022, type: "location",
  vehicleType: "Berline", carburant: "Diesel", transmission: "Manuelle", ville: "Casablanca",
  contactNom: "Agence", contactTel: "+212600000000", description: "Berline économique, entretenue, climatisée.",
  images: ["https://ik.imagekit.io/demo/a.jpg"], prixDevise: "MAD", priceEntryCurrency: "MAD",
  pricePerDay: 300, pricePerDayEntered: 300, ficheLocation: 2,
  kmIllimite: false, kmParJour: 200, prixKmSup: 2, prixKmSupEntered: 2,
  fuelPolicy: "plein_plein", insuranceIncluded: true, franchise: 5000, franchiseEntered: 5000,
  ageMin: 23, permisAnneesMin: 2,
  livraisonActive: true, livraisonForfait: 100, livraisonForfaitEntered: 100, livraisonRayonVilleKm: 15,
  livraisonPrixKm: 4, livraisonPrixKmEntered: 4, livraisonRayonMaxKm: 60,
  ...extra,
});

const publier = async (user, body) => {
  const { req, res } = mockReqRes({ user, body });
  await createVehicle(req, res);
  return res;
};

describe("Fiche location — normalisation", () => {
  it("formulaire actuel : chaque manque est refusé avec un message clair", () => {
    const { erreurs } = normaliserFicheLocation({}, { exiger: true });
    expect(erreurs.join(" | ")).toMatch(/kilométrage/);
    expect(erreurs.join(" | ")).toMatch(/carburant/);
    expect(erreurs.join(" | ")).toMatch(/assurance/);
    expect(erreurs.join(" | ")).toMatch(/âge minimum/);
    expect(erreurs.join(" | ")).toMatch(/années de permis/);
    expect(erreurs.join(" | ")).toMatch(/livrez/);
  });
  it("kilométrage limité sans km ni prix du km : refusé ; illimité efface les km", () => {
    expect(normaliserFicheLocation({ ...ficheComplete(), kmParJour: "" }, { exiger: true }).erreurs[0]).toMatch(/km inclus par jour/);
    expect(normaliserFicheLocation({ ...ficheComplete(), prixKmSup: "", prixKmSupEntered: "" }, { exiger: true }).erreurs[0]).toMatch(/kilomètre supplémentaire/);
    expect(normaliserFicheLocation({ ...ficheComplete(), kmIllimite: true }, { exiger: true }).champs.kmParJour).toBeNull();
  });
  it("ancien format (application installée) : rien d'exigé, texte libre de carburant conservé", () => {
    const { champs, erreurs } = normaliserFicheLocation({ fuelPolicy: "Plein/Plein" });
    expect(erreurs).toEqual([]);
    expect(champs.fuelPolicy).toBe("Plein/Plein");
  });
  it("livraison : distance maximale inférieure au rayon du forfait refusée", () => {
    expect(normaliserFicheLocation({ ...ficheComplete(), livraisonRayonMaxKm: 10 }, { exiger: true }).erreurs[0]).toMatch(/distance maximale/);
  });
  it("résumé client lisible", () => {
    const l = resumeConditionsLocation({ kmIllimite: false, kmParJour: 200, prixKmSup: 2, fuelPolicy: "plein_plein", insuranceIncluded: true, franchise: 5000, ageMin: 23, permisAnneesMin: 2 }, "DH");
    expect(l.map((x) => x.replace(/[\u202f\u00a0]/g, " "))).toEqual(["200 km inclus par jour, puis 2 DH / km", "Carburant : plein au départ, plein au retour", "Assurance incluse (franchise 5 000 DH)", "Conducteur : 23 ans minimum, 2 ans de permis"]);
  });
});

describe("Fiche location — publication et modification", () => {
  beforeEach(async () => {
    await ExchangeRate.insertMany(TAUX);
    await CountryConfig.insertMany(PAYS);
  });

  it("fiche complète : tout est enregistré, montants en DH tels que tapés", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const res = await publier(p, ficheComplete());
    expect(res.status).not.toHaveBeenCalledWith(400);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v).toMatchObject({
      prixDevise: "MAD", kmIllimite: false, kmParJour: 200, prixKmSup: 2, fuelPolicy: "plein_plein",
      insuranceIncluded: true, franchise: 5000, ageMin: 23, permisAnneesMin: 2,
      livraisonActive: true, livraisonForfait: 100, livraisonRayonVilleKm: 15, livraisonPrixKm: 4, livraisonRayonMaxKm: 60,
    });
  });

  it("formulaire actuel incomplet : 400 FICHE_LOCATION_INCOMPLETE, rien d'enregistré", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const res = await publier(p, ficheComplete({ fuelPolicy: undefined }));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("FICHE_LOCATION_INCOMPLETE");
    expect(await Vehicle.countDocuments()).toBe(0);
  });

  it("ancien format sans ces champs : publication toujours possible (application installée)", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const { ficheLocation, kmIllimite, kmParJour, fuelPolicy, insuranceIncluded, permisAnneesMin, livraisonActive, ...ancien } = ficheComplete();
    void ficheLocation; void kmIllimite; void kmParJour; void fuelPolicy; void insuranceIncluded; void permisAnneesMin; void livraisonActive;
    const res = await publier(p, ancien);
    expect(res.status).not.toHaveBeenCalledWith(400);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v.livraisonActive ?? null).toBeNull();
  });

  it("modifier seulement la description d'une ancienne annonce : jamais refusé", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", prixDevise: "MAD", priceEntryCurrency: "MAD", pricePerDay: 300 });
    const { req, res } = mockReqRes({ user: p, params: { id: String(v._id) }, body: { description: "Nouvelle description, véhicule révisé." } });
    await updateVehicle(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
  });

  it("fiche publique : la règle d'annulation applicable est donnée avant la réservation", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", status: "approved" });
    const { req, res } = mockReqRes({ params: { id: String(v._id) } });
    await getVehicleById(req, res);
    expect(res.body.annulation.code).toBe("commune_location");
    expect(res.body.annulation.libelle).toMatch(/48 h/);
  });

  it("fiche publique : « Bon à savoir » en texte français ET en codes traduisibles, même ordre (2026-12-27)", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", status: "approved", prixDevise: "MAD",
      kmIllimite: false, kmParJour: 250, prixKmSup: 2, insuranceIncluded: true, franchise: 3000, livraisonActive: false });
    const { req, res } = mockReqRes({ params: { id: String(v._id) } });
    await getVehicleById(req, res);
    expect(res.body.bonASavoir).toEqual(expect.arrayContaining(["250 km inclus par jour, puis 2 DH / km", "Retrait en agence uniquement, pas de livraison"]));
    expect(res.body.bonASavoirDetail).toHaveLength(res.body.bonASavoir.length);
    const i = res.body.bonASavoir.indexOf("250 km inclus par jour, puis 2 DH / km");
    expect(res.body.bonASavoirDetail[i]).toEqual({ c: "loc.kmJour", v: { km: 250 }, plus: [{ c: "loc.puisKm", v: { prix: "2 DH" } }] });
    expect(res.body.bonASavoirDetail).toContainEqual({ c: "loc.retraitAgence" });
  });
});

describe("Livraison au choix du loueur", () => {
  const annonce = { livraisonActive: true, livraisonForfait: 100, livraisonRayonVilleKm: 15, livraisonPrixKm: 4, livraisonRayonMaxKm: 60, prixDevise: "MAD" };
  it("forfait en ville, prix au km au-delà, refus au-delà de la distance maximale", () => {
    expect(fraisLivraisonLoueur(annonce, 10)).toMatchObject({ fee: 100, currency: "MAD", horsZone: false });
    expect(fraisLivraisonLoueur(annonce, 25)).toMatchObject({ fee: 140, horsZone: false });
    expect(fraisLivraisonLoueur(annonce, 80)).toMatchObject({ horsZone: true, fee: null });
  });
  it("sans prix au km : rien au-delà du rayon du forfait ; annonce d'avant : non concernée", () => {
    expect(fraisLivraisonLoueur({ ...annonce, livraisonPrixKm: null }, 20).horsZone).toBe(true);
    expect(fraisLivraisonLoueur({ livraisonActive: null }, 5)).toBeNull();
  });
  it("le calcul serveur prend le prix du loueur avant le barème du pays", async () => {
    const r = await resolveDeliveryFee({ clientLat: 33.5731, clientLng: -7.5898, vehicleLat: 33.5731, vehicleLng: -7.6, countryCode: "MA", vehicle: annonce });
    expect(r).toMatchObject({ fee: 100, currency: "MAD", source: "loueur" });
  });

  it("réservation avec livraison sur une annonce en retrait seul : refus clair", async () => {
    const client = await createUser({ role: "client", emailVerified: true });
    const v = await createVehicleDoc({ livraisonActive: false, coordonnees: { lat: 33.57, lng: -7.59 } });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", vehicleId: String(v._id),
        clientInfo: { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" },
        documents: { identity: { type: "cni", frontImage: IMG }, license: { frontImage: IMG } },
        location: { days: 2, startDate: "2027-03-01", endDate: "2027-03-03", pickupMethod: "livraison", pickupPosition: { lat: 33.58, lng: -7.6 } },
      },
    });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("LIVRAISON_NON_PROPOSEE");
  });
});

describe("Livraison sans distance calculable", () => {
  it("annonce non géolocalisée : le forfait du loueur s'applique, jamais une livraison offerte par accident", async () => {
    const client = await createUser({ role: "client", emailVerified: true });
    const v = await createVehicleDoc({ livraisonActive: true, livraisonForfait: 15000, livraisonRayonVilleKm: 15 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", vehicleId: String(v._id),
        clientInfo: { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" },
        documents: { identity: { type: "cni", frontImage: IMG }, license: { frontImage: IMG } },
        location: { days: 2, startDate: "2027-03-01", endDate: "2027-03-03", pickupMethod: "livraison", pickupPosition: { lat: 33.58, lng: -7.6 } },
      },
    });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.body.booking.location.deliveryFee).toBe(15000);
  });
});

describe("Annulation d'une location — règle commune par défaut", () => {
  it("sans choix du loueur : règle commune ; un modèle choisi par le loueur prime", () => {
    expect(politiqueApplicable("location", null, {}).code).toBe("commune_location");
    expect(POLITIQUE_COMMUNE_LOCATION.client[0]).toEqual({ heuresAvantDebutMin: 48, remboursementPct: 100 });
    const config = { politiquesAnnulation: { modeles: [{ code: "souple", libelle: "souple", client: [{ heuresAvantDebutMin: 24, remboursementPct: 100 }], actif: true }] } };
    const m = figerModalites({ type: "location", business: { modalitesPaiement: { location: { mode: "integral", politiqueAnnulation: "souple" } } }, montantTotal: 300, config, devise: "MAD" });
    expect(m.politiqueAnnulation.code).toBe("souple");
  });
  it("l'administrateur général règle la règle commune par le modèle du même code", () => {
    const config = { politiquesAnnulation: { modeles: [{ ...POLITIQUE_COMMUNE_LOCATION, libelle: "règle de l'admin" }] } };
    expect(politiqueApplicable("location", null, config).libelle).toBe("règle de l'admin");
  });

  it("page de réservation : modalités de paiement en texte français ET en codes traduisibles (2026-12-27)", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", status: "approved", prixDevise: "MAD" });
    const { req, res } = mockReqRes({ params: { id: String(v._id) } });
    await getVehicleRentalConditions(req, res);
    const { modalitesPaiement, modalitesPaiementDetail } = res.body.conditions;
    expect(modalitesPaiement).toEqual(["Paiement intégral.", `Annulation : ${POLITIQUE_COMMUNE_LOCATION.libelle}.`]);
    expect(modalitesPaiementDetail).toEqual([
      { c: "mod.integral" },
      { c: "mod.annulation", v: { ann: "commune_location", libelle: POLITIQUE_COMMUNE_LOCATION.libelle } },
    ]);
  });
});
