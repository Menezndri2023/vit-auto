import { describe, it, expect, beforeEach } from "vitest";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import Vehicle from "../models/Vehicle.js";
import Booking from "../models/Booking.js";
import { createVehicle } from "../controllers/vehicleController.js";
import { createBooking, setFinancingDecision } from "../controllers/bookingController.js";
import {
  normaliserOffreFinancement, conditionsDeLAnnonce, normaliserSituation, resumeOffreFinancement,
} from "../utils/ficheLeasing.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Pôle Leasing / Crédit (exploitant, 2026-12-13) : organisme, frais de dossier,
// option d'achat et kilométrage obligatoires et affichés ; conditions toujours
// relues sur l'annonce ; situation déclarée du client ; le VENDEUR statue.

const TAUX = [{ code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 10, active: true }];
const PAYS = [{ code: "MA", name: "Maroc", defaultCurrency: "MAD", active: true }];
const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };
const offreLeasing = (extra = {}) => ({
  disponible: true, apportInitial: 20000, mensualite: 3500, duree: 48, tauxInteret: 6,
  organisme: "Banque Exemple", fraisDossier: 1500, optionAchat: 30000, kmAnnuel: 20000, prixKmSup: 2, ...extra,
});
const annonce = (extra = {}) => ({
  title: "Peugeot 208", marque: "Peugeot", modele: "208", annee: 2020, type: "vente", etat: "Bon état",
  vehicleType: "Citadine", carburant: "Essence", transmission: "Manuelle", ville: "Casablanca",
  contactNom: "Vendeur", contactTel: "+212600000000", description: "Citadine entretenue, première main.",
  images: ["https://ik.imagekit.io/demo/a.jpg"], prixDevise: "MAD", priceEntryCurrency: "MAD",
  priceForSale: 120000, priceForSaleEntered: 120000, ...extra,
});
const situation = { profession: "Enseignante", revenusMensuels: 12000, anciennete: "plus_3_ans" };

describe("utils/ficheLeasing", () => {
  it("offre activée du formulaire actuel : chaque manque signalé ; offre désactivée : rien d'exigé", () => {
    expect(normaliserOffreFinancement("leasing", { disponible: true }, { exiger: true }).erreurs).toHaveLength(7);
    expect(normaliserOffreFinancement("credit", { disponible: true }, { exiger: true }).erreurs).toHaveLength(4);
    expect(normaliserOffreFinancement("leasing", { disponible: false }, { exiger: true }).erreurs).toEqual([]);
    expect(normaliserOffreFinancement("leasing", offreLeasing(), { exiger: true }).erreurs).toEqual([]);
    expect(normaliserOffreFinancement("credit", { disponible: true, mensualite: 3000, duree: 48, fraisDossier: 0, organisme: "Banque" }, { exiger: true }).erreurs).toEqual([]);
  });

  it("valeurs contrôlées même en ancien format", () => {
    expect(normaliserOffreFinancement("leasing", { fraisDossier: -5 }).erreurs).toHaveLength(1);
    expect(normaliserOffreFinancement("leasing", { kmAnnuel: 50 }).erreurs).toHaveLength(1);
  });

  it("conditions figées = celles de l'annonce ; option d'achat et km réservés au leasing", () => {
    const v = { leasing: offreLeasing(), credit: { apportInitial: 10000, mensualite: 2500, duree: 60, tauxInteret: 7, organisme: "B", fraisDossier: 0, optionAchat: 999 } };
    expect(conditionsDeLAnnonce(v, "leasing")).toMatchObject({ apportInitial: 20000, mensualite: 3500, duree: 48, totalLeasing: 188000, optionAchat: 30000, kmAnnuel: 20000 });
    expect(conditionsDeLAnnonce(v, "credit")).toMatchObject({ financingType: "credit", totalLeasing: 160000, optionAchat: null, kmAnnuel: null });
  });

  it("situation déclarée : profession, revenus, ancienneté", () => {
    expect(normaliserSituation({}, { exiger: true }).erreurs).toHaveLength(3);
    expect(normaliserSituation({ ...situation, revenusMensuels: "12000" }, { exiger: true })).toEqual({ situation, erreurs: [] });
    expect(normaliserSituation({}).erreurs).toEqual([]);
  });

  it("résumé « Bon à savoir », mention de réserve comprise", () => {
    // toLocaleString("fr-FR") sépare les milliers par une espace insécable.
    expect(resumeOffreFinancement(offreLeasing(), "leasing", (x) => `${x} DH`).map((l) => l.replace(/\s/g, " "))).toEqual([
      "Organisme financeur : Banque Exemple", "Frais de dossier : 1500 DH",
      "Option d'achat en fin de contrat : 30000 DH", "Kilométrage inclus : 20 000 km par an (km supplémentaire : 2 DH)",
      "Sous réserve d'acceptation du dossier par l'organisme financeur.",
    ]);
    expect(resumeOffreFinancement({ fraisDossier: 0 }, "credit")[0]).toBe("Sans frais de dossier");
    expect(resumeOffreFinancement({}, "credit")).toEqual([]);
  });
});

describe("Leasing — publication de l'offre", () => {
  beforeEach(async () => {
    await ExchangeRate.insertMany(TAUX);
    await CountryConfig.insertMany(PAYS);
  });
  const publier = async (body) => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const { req, res } = mockReqRes({ user: p, body });
    await createVehicle(req, res);
    return res;
  };

  it("formulaire actuel : offre complète enregistrée dans la devise de l'annonce", async () => {
    const res = await publier(annonce({ ficheLeasing: 2, leasing: offreLeasing() }));
    expect(res.status).not.toHaveBeenCalledWith(400);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v.prixDevise).toBe("MAD");
    expect(v.leasing).toMatchObject({ organisme: "Banque Exemple", fraisDossier: 1500, optionAchat: 30000, kmAnnuel: 20000, prixKmSup: 2, mensualite: 3500 });
  });

  it("formulaire actuel incomplet : 400 FICHE_LEASING_INCOMPLETE", async () => {
    const res = await publier(annonce({ ficheLeasing: 2, leasing: offreLeasing({ organisme: "", optionAchat: undefined }) }));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("FICHE_LEASING_INCOMPLETE");
    expect(res.body.erreurs).toHaveLength(2);
    expect(await Vehicle.countDocuments({})).toBe(0);
  });

  it("ancien format (application installée) : publie toujours", async () => {
    const res = await publier(annonce({ leasing: { disponible: true, apportInitial: 20000, mensualite: 3500, duree: 48 } }));
    expect(res.status).not.toHaveBeenCalledWith(400);
  });
});

describe("Leasing — demande du client et décision du vendeur", () => {
  async function demande(extraLeasing = {}) {
    const owner = await createUser({ role: "partenaire", country: "MA" });
    const vehicle = await createVehicleDoc({ owner: owner._id, type: "vente", prixDevise: "MAD", leasing: offreLeasing() });
    const client = await createUser({ role: "client", emailVerified: true });
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "leasing", clientInfo, vehicleId: vehicle._id.toString(), leasing: { financingType: "leasing", apportInitial: 1, mensualite: 1, duree: 999, tauxInteret: 0, demandeFinancement: 2, situation, ...extraLeasing } },
    });
    await createBooking(req, res);
    return { owner, client, vehicle, res };
  }

  it("les conditions viennent de l'annonce, jamais du client ; situation enregistrée", async () => {
    const { res } = await demande();
    expect(res.statusCode).toBe(201);
    const b = await Booking.findById(res.body.booking._id).lean();
    expect(b.leasing).toMatchObject({ apportInitial: 20000, mensualite: 3500, duree: 48, tauxInteret: 6, totalLeasing: 188000, organisme: "Banque Exemple", optionAchat: 30000 });
    expect(b.leasing.situation).toEqual(situation);
    expect(b.montantBase).toBe(20000);
  });

  it("demande du formulaire actuel sans situation : 400 SITUATION_A_DECLARER", async () => {
    const { res } = await demande({ situation: { profession: "" } });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("SITUATION_A_DECLARER");
  });

  it("le vendeur accepte : financement accepté, demande confirmée", async () => {
    const { owner, res } = await demande();
    const id = res.body.booking._id.toString();
    const m = mockReqRes({ user: owner, params: { id }, body: { decision: "accepte" } });
    await setFinancingDecision(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    const b = await Booking.findById(id).lean();
    expect(b.leasing.decision).toBe("accepte");
    expect(b.status).toBe("confirmed");
  });

  it("le vendeur refuse : demande annulée, motif « financement refusé »", async () => {
    const { owner, res } = await demande();
    const id = res.body.booking._id.toString();
    const m = mockReqRes({ user: owner, params: { id }, body: { decision: "refuse", note: "Taux d'endettement trop élevé" } });
    await setFinancingDecision(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    const b = await Booking.findById(id).lean();
    expect(b.leasing.decision).toBe("refuse");
    expect(b.status).toBe("cancelled");
    expect(b.cancelReasonCode).toBe("financement_refuse");
  });

  it("un autre partenaire ne peut pas statuer ; l'admin général peut intervenir", async () => {
    const { res } = await demande();
    const id = res.body.booking._id.toString();
    const intrus = await createUser({ role: "partenaire", country: "MA" });
    let m = mockReqRes({ user: intrus, params: { id }, body: { decision: "accepte" } });
    await setFinancingDecision(m.req, m.res);
    expect(m.res.statusCode).toBe(403);
    const admin = await createUser({ role: "admin" });
    m = mockReqRes({ user: admin, params: { id }, body: { decision: "accepte" } });
    await setFinancingDecision(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    expect((await Booking.findById(id).lean()).status).toBe("confirmed");
  });
});
