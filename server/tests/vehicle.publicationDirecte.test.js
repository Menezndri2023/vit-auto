import { describe, it, expect } from "vitest";
import { createVehicle, updateVehicle } from "../controllers/vehicleController.js";
import Vehicle from "../models/Vehicle.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Publication directe des annonces véhicule (exploitant, 16/12 puis 23/12/2026).
// Un partenaire vérifié publie une annonce complète : elle est en ligne tout de
// suite, comme une activité ou une pièce. Le 23/12, un loueur vérifié voyait
// ses annonces attendre 72 h et l'administrateur les validait à la main.

const annonceComplete = (extra = {}) => ({
  title: "Toyota Yaris Cross 2024 en très bon état",
  marque: "Toyota", modele: "Yaris Cross", annee: 2024,
  pricePerDay: 40, contactNom: "Kouassi", contactTel: "+2250700000000",
  ville: "Abidjan", type: "location", carburant: "Hybride", transmission: "Automatique",
  images: ["https://ik.imagekit.io/vitauto/a.jpg", "https://ik.imagekit.io/vitauto/b.jpg"],
  etat: "Bon état", vehicleType: "SUV", nombrePlaces: 5, couleur: "Gris", caution: 200,
  description: "Véhicule récent et parfaitement entretenu, climatisation, boîte automatique, "
    + "cinq places confortables. Idéal aussi bien pour la ville que pour les longs trajets. "
    + "Carnet d'entretien à jour, pneus neufs, livraison possible à Abidjan.",
  ...extra,
});

const partenaireVerifie = () => createUser({
  role: "partenaire", sellerType: "particulier", entityType: "particulier", partnerActivity: "loueur",
  kycStatus: "VERIFIE", emailVerified: true, validationPartenaire: { statut: "valide", mode: "auto" },
});

describe("Annonce véhicule — publication directe d'un partenaire vérifié", () => {
  it("complète : en ligne dès sa création, sans date de publication", async () => {
    const p = await partenaireVerifie();
    const { req, res } = mockReqRes({ user: p, body: annonceComplete() });
    await createVehicle(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.body.validation.status).toBe("approved");
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v.status).toBe("approved");
    expect(v.available).toBe(true);
    expect(v.publicationPlanifieeA).toBeNull();
  });

  it("incomplète : reste en attente d'un administrateur", async () => {
    const p = await partenaireVerifie();
    const { req, res } = mockReqRes({ user: p, body: { title: "Voiture", type: "location", marque: "Kia", modele: "Picanto", annee: 2019 } });
    await createVehicle(req, res);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v.status).toBe("pending");
    expect(v.available).toBe(false);
  });

  it("modifier une annonce publiée et complète la laisse en ligne", async () => {
    const p = await partenaireVerifie();
    const v = await Vehicle.create({ ...annonceComplete(), owner: p._id, status: "approved", available: true });
    const { req, res } = mockReqRes({ user: p, params: { id: String(v._id) }, body: { couleur: "Blanc" } });
    await updateVehicle(req, res);
    const apres = await Vehicle.findById(v._id).lean();
    expect(apres.couleur).toBe("Blanc");
    expect(apres.status).toBe("approved");
    expect(apres.available).toBe(true);
  });

  it("une annonce rejetée par un administrateur repasse par lui, même complète", async () => {
    const p = await partenaireVerifie();
    const v = await Vehicle.create({ ...annonceComplete(), owner: p._id, status: "rejected", available: false });
    const { req, res } = mockReqRes({ user: p, params: { id: String(v._id) }, body: { couleur: "Blanc" } });
    await updateVehicle(req, res);
    expect((await Vehicle.findById(v._id).lean()).status).toBe("pending");
  });
});
