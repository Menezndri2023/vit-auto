import { describe, it, expect, beforeEach } from "vitest";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import Vehicle from "../models/Vehicle.js";
import { createVehicle, updateVehicle, getVehicleById } from "../controllers/vehicleController.js";
import * as leads from "../controllers/salesLeadController.js";
import { normaliserFicheVente, controleCreneauEssai, resumeFicheVente, jourDeDate } from "../utils/ficheVente.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Pôle Vente (exploitant, 2026-12-12) : statut administratif, historique,
// technique, commercial obligatoires et affichés ; kilométrage sauf neuf ;
// créneaux d'essai du vendeur, l'acheteur ne propose qu'un créneau possible.

const TAUX = [{ code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 10, active: true }];
const PAYS = [{ code: "MA", name: "Maroc", defaultCurrency: "MAD", active: true }];

const ficheComplete = (extra = {}) => ({
  title: "Peugeot 208", marque: "Peugeot", modele: "208", annee: 2020, type: "vente", etat: "Bon état",
  vehicleType: "Citadine", carburant: "Essence", transmission: "Manuelle", ville: "Casablanca",
  contactNom: "Vendeur", contactTel: "+212600000000", description: "Citadine entretenue, première main.",
  images: ["https://ik.imagekit.io/demo/a.jpg"], prixDevise: "MAD", priceEntryCurrency: "MAD",
  priceForSale: 120000, priceForSaleEntered: 120000, kilometrage: 65000, ficheVente: 2,
  statutAdministratif: "dedouane", carteGriseAuNom: true,
  nombreProprietaires: 1, carnetEntretien: true, accidentDeclare: false,
  puissanceFiscale: 6, visiteTechniqueValide: true, visiteTechniqueDate: "2027-06-30",
  prixNegociable: true, repriseAcceptee: false, garantieMois: 3,
  essaiCreneaux: { jours: ["lun", "mar", "mer", "jeu", "ven"], debut: "09:00", fin: "17:00" },
  ...extra,
});

// Prochaine date (à partir d'après-demain) qui tombe tel jour de la semaine.
const prochain = (jour) => {
  const d = new Date(Date.now() + 2 * 86400000);
  for (let i = 0; i < 7; i++) {
    const iso = new Date(d.getTime() + i * 86400000).toISOString().slice(0, 10);
    if (jourDeDate(iso) === jour) return iso;
  }
  return null;
};

const publier = async (user, body) => {
  const { req, res } = mockReqRes({ user, body });
  await createVehicle(req, res);
  return res;
};

describe("Fiche vente — normalisation", () => {
  it("formulaire actuel : chaque manque est refusé avec un message clair", () => {
    const e = normaliserFicheVente({}, { exiger: true }).erreurs.join(" | ");
    for (const motif of [/statut administratif/, /carte grise/, /propriétaires/, /carnet d'entretien/, /accident/, /puissance fiscale/, /visite technique/, /kilométrage/, /négociable/, /reprise/, /garantie/]) {
      expect(e).toMatch(motif);
    }
  });
  it("véhicule neuf : kilométrage, propriétaires et visite technique non exigés", () => {
    const { erreurs } = normaliserFicheVente(ficheComplete({ etat: "Neuf", kilometrage: "", nombreProprietaires: "", visiteTechniqueValide: "" }), { exiger: true });
    expect(erreurs).toEqual([]);
  });
  it("en modification, l'état de l'annonce compte quand il n'est pas renvoyé", () => {
    const { etat, kilometrage, ...sansEtat } = ficheComplete();
    void etat; void kilometrage;
    expect(normaliserFicheVente(sansEtat, { exiger: true, etat: "Neuf" }).erreurs).toEqual([]);
    expect(normaliserFicheVente(sansEtat, { exiger: true, etat: "Bon état" }).erreurs[0]).toMatch(/kilométrage/);
  });
  it("ancien format (application installée) : rien d'exigé", () => {
    expect(normaliserFicheVente({ title: "x" }).erreurs).toEqual([]);
  });
  it("valeurs hors bornes et créneaux incohérents refusés", () => {
    expect(normaliserFicheVente({ statutAdministratif: "volé" }).erreurs[0]).toMatch(/inconnu/);
    expect(normaliserFicheVente({ garantieMois: 500 }).erreurs[0]).toMatch(/Garantie/);
    expect(normaliserFicheVente({ essaiCreneaux: { jours: [], debut: "09:00", fin: "18:00" } }).erreurs[0]).toMatch(/au moins un jour/);
    expect(normaliserFicheVente({ essaiCreneaux: { jours: ["lun"], debut: "18:00", fin: "09:00" } }).erreurs[0]).toMatch(/heure de fin/);
  });
  it("date de visite technique : le jour saisi, quel que soit le fuseau du serveur", () => {
    const l = resumeFicheVente({ visiteTechniqueValide: true, visiteTechniqueDate: new Date("2027-06-30T00:00:00Z") });
    expect(l).toEqual(["Visite technique valide jusqu'au 30/06/2027"]);
  });
  it("résumé acheteur lisible", () => {
    const l = resumeFicheVente({ ...ficheComplete(), visiteTechniqueDate: null });
    expect(l).toEqual([
      "Dédouané et immatriculé dans le pays", "Carte grise au nom du vendeur", "Première main",
      "Carnet d'entretien disponible", "Aucun accident déclaré", "Puissance fiscale : 6 CV",
      "Visite technique valide", "Prix négociable", "Garantie 3 mois",
      "Essais : lundi, mardi, mercredi, jeudi, vendredi, de 09:00 à 17:00",
    ]);
  });
});

describe("Fiche vente — champs facultatifs (22/12/2026)", () => {
  it("VIN, 1re mise en circulation et équipements : contrôlés, nettoyés, résumés", async () => {
    const { normaliserFicheVente, resumeFicheVente } = await import("../utils/ficheVente.js");
    const ok = normaliserFicheVente({ vin: "vf1 rfb-00x12345678", miseEnCirculation: "2019-03", equipements: ["gps", "gps", "piege", "camera_recul"] });
    expect(ok.erreurs).toEqual([]);
    expect(ok.champs).toMatchObject({ vin: "VF1RFB00X12345678", miseEnCirculation: "2019-03", equipements: ["gps", "camera_recul"] });
    expect(resumeFicheVente(ok.champs)).toEqual(expect.arrayContaining([
      "1re mise en circulation : 03/2019", "Numéro de châssis (VIN) : VF1RFB00X12345678", "Équipements : GPS / navigation, Caméra de recul",
    ]));
    // Facultatifs : jamais exigés, même dans le formulaire actuel.
    expect(normaliserFicheVente({}, { exiger: true }).erreurs.join(" ")).not.toMatch(/VIN|circulation|Équipement/);
    // Valeurs fausses refusées ; vide = effacé.
    expect(normaliserFicheVente({ vin: "VF1RFB00O12345678" }).erreurs[0]).toMatch(/VIN/); // lettre O interdite
    expect(normaliserFicheVente({ vin: "ABC" }).erreurs[0]).toMatch(/VIN/);
    expect(normaliserFicheVente({ miseEnCirculation: "2999-01" }).erreurs[0]).toMatch(/circulation/);
    expect(normaliserFicheVente({ miseEnCirculation: "1930-01" }).erreurs[0]).toMatch(/circulation/);
    expect(normaliserFicheVente({ vin: "", miseEnCirculation: "" }).champs).toEqual({ vin: null, miseEnCirculation: null });
  });
});

describe("Créneaux d'essai du vendeur", () => {
  const c = { jours: ["lun", "mar", "mer", "jeu", "ven"], debut: "09:00", fin: "17:00" };
  it("jour fermé, moment de la journée hors plage, heure libre hors plage : refusés", () => {
    expect(controleCreneauEssai(c, { date: prochain("dim"), slot: "morning" })).toMatch(/dimanche/);
    expect(controleCreneauEssai(c, { date: prochain("lun"), slot: "evening" })).toMatch(/09:00 à 17:00/);
    expect(controleCreneauEssai(c, { date: prochain("lun"), slot: "custom", customSlot: "vers 19h" })).toMatch(/09:00 à 17:00/);
  });
  it("créneau possible ou annonce sans créneaux : accepté", () => {
    expect(controleCreneauEssai(c, { date: prochain("mar"), slot: "afternoon" })).toBeNull();
    expect(controleCreneauEssai(c, { date: prochain("mar"), slot: "custom", customSlot: "10h30" })).toBeNull();
    expect(controleCreneauEssai(null, { date: prochain("dim"), slot: "evening" })).toBeNull();
  });
});

describe("Fiche vente — publication, modification, fiche publique, demande d'essai", () => {
  beforeEach(async () => {
    await ExchangeRate.insertMany(TAUX);
    await CountryConfig.insertMany(PAYS);
  });

  it("fiche complète : tout est enregistré", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const res = await publier(p, ficheComplete());
    expect(res.status).not.toHaveBeenCalledWith(400);
    const v = await Vehicle.findById(res.body.vehicle._id).lean();
    expect(v).toMatchObject({
      prixDevise: "MAD", statutAdministratif: "dedouane", carteGriseAuNom: true, nombreProprietaires: 1,
      carnetEntretien: true, accidentDeclare: false, puissanceFiscale: 6, visiteTechniqueValide: true,
      prixNegociable: true, repriseAcceptee: false, garantieMois: 3,
      essaiCreneaux: { jours: ["lun", "mar", "mer", "jeu", "ven"], debut: "09:00", fin: "17:00" },
    });
    expect(v.visiteTechniqueDate.toISOString().slice(0, 10)).toBe("2027-06-30");
  });

  it("formulaire actuel incomplet : 400 FICHE_VENTE_INCOMPLETE, rien d'enregistré", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const res = await publier(p, ficheComplete({ statutAdministratif: undefined }));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("FICHE_VENTE_INCOMPLETE");
    expect(await Vehicle.countDocuments()).toBe(0);
  });

  it("ancien format sans ces champs : publication toujours possible", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const res = await publier(p, { ...ficheComplete({ ficheVente: undefined, statutAdministratif: undefined, essaiCreneaux: undefined, kilometrage: undefined }) });
    expect(res.status).not.toHaveBeenCalledWith(400);
  });

  it("modifier seulement la description d'une ancienne annonce : jamais refusé", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", type: "vente", priceForSale: 90000, pricePerDay: undefined });
    const { req, res } = mockReqRes({ user: p, params: { id: String(v._id) }, body: { description: "Nouvelle description, véhicule révisé." } });
    await updateVehicle(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
  });

  it("fiche publique : « Bon à savoir » et créneaux d'essai donnés à l'acheteur", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", type: "vente", status: "approved", priceForSale: 90000, pricePerDay: undefined, ...ficheComplete({ visiteTechniqueDate: null }) });
    const { req, res } = mockReqRes({ params: { id: String(v._id) } });
    await getVehicleById(req, res);
    expect(res.body.bonASavoir).toContain("Première main");
    expect(res.body.bonASavoirDetail).toHaveLength(res.body.bonASavoir.length);
    expect(res.body.bonASavoirDetail).toContainEqual({ c: "vente.premiereMain" });
    expect(res.body.essaiCreneaux).toMatchObject({ debut: "09:00", fin: "17:00" });
    expect(res.body.annulation).toBeNull();
  });

  it("VIN, mise en circulation, équipements : enregistrés à la publication et montrés à l'acheteur", async () => {
    const p = await createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, country: "MA" });
    const res = await publier(p, ficheComplete({ vin: "VF3 CCHMZ6KT123456", miseEnCirculation: "2020-05", equipements: ["bluetooth", "regulateur"] }));
    expect(res.status).not.toHaveBeenCalledWith(400);
    const id = String(res.body?.vehicle?._id || res.body?._id);
    const enBase = await Vehicle.findById(id).lean();
    expect(enBase).toMatchObject({ vin: "VF3CCHMZ6KT123456", miseEnCirculation: "2020-05", equipements: ["bluetooth", "regulateur"] });
    await Vehicle.updateOne({ _id: id }, { $set: { status: "approved" } });
    const { req, res: lu } = mockReqRes({ params: { id } });
    await getVehicleById(req, lu);
    expect(lu.body.bonASavoir).toEqual(expect.arrayContaining(["1re mise en circulation : 05/2020", "Équipements : Bluetooth / CarPlay, Régulateur de vitesse"]));
    // VIN faux : refus clair, rien d'enregistré.
    const faux = await publier(p, ficheComplete({ vin: "1234", title: "Renault Clio", marque: "Renault", modele: "Clio" }));
    expect(faux.status).toHaveBeenCalledWith(400);
    expect(faux.body.message).toMatch(/VIN/);
  });

  it("demande d'essai hors des créneaux du vendeur : refus clair ; dans les créneaux : acceptée", async () => {
    const p = await createUser({ role: "partenaire", country: "MA", phone: "+212600000901" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", type: "vente", status: "approved", priceForSale: 90000, pricePerDay: undefined, ville: "Casablanca", essaiCreneaux: { jours: ["lun", "mar", "mer", "jeu", "ven"], debut: "09:00", fin: "17:00" } });
    const corps = (extra) => ({ vehicleId: String(v._id), firstName: "Sara", phone: "+212 6 00 00 09 99", consent: true, country: "MA", ...extra });
    const a = mockReqRes({ body: corps({ date: prochain("dim"), slot: "morning" }) });
    await leads.createLead(a.req, a.res);
    expect(a.res.statusCode).toBe(400);
    expect(a.res.body.code).toBe("CRENEAU_VENDEUR");
    const b = mockReqRes({ body: corps({ date: prochain("mar"), slot: "afternoon" }) });
    await leads.createLead(b.req, b.res);
    expect(b.res.statusCode).toBe(201);
  });
});
