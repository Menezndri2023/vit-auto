import { describe, it, expect } from "vitest";
import { createDriver, updateDriver, getDriverPublic } from "../controllers/driverController.js";
import { createBooking } from "../controllers/bookingController.js";
import Driver from "../models/Driver.js";
import Booking from "../models/Booking.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import { normaliserFicheChauffeur, incoherencesTarifs } from "../utils/ficheChauffeur.js";
import { figerModalites, POLITIQUE_COMMUNE_CHAUFFEUR } from "../services/payment/modalites.js";

// Pôle Chauffeur (exploitant, 2026-12-12) : fiche complète, devise du pays,
// règle d'annulation commune, précisions de mission structurées.
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const fiche = (o = {}) => ({
  firstName: "Isaac", lastName: "Bassono", title: "Chauffeur privé Casablanca",
  tarif: 600, disponibilite: "Temps plein", zone: "Casablanca", experience: "5 ans",
  profilePhoto: "https://cdn.example.test/p.jpg", cv: "https://cdn.example.test/cv.pdf",
  licenseDocument: { frontImage: IMG },
  horaires: { jours: ["lun", "mar", "mer"], debut: "08:00", fin: "20:00" },
  inclus: { carburant: false, peage: false, parking: false },
  ...o,
});
const partenaire = (o = {}) => createUser({ role: "partenaire", entityType: "particulier", partnerActivity: "chauffeur", emailVerified: true, country: "MA", ...o });
const publier = async (user, body) => { const m = mockReqRes({ user, body }); await createDriver(m.req, m.res); return m.res; };

describe("Fiche chauffeur — publication", () => {
  it("refuse une fiche qui ne dit pas ce que comprend le prix", async () => {
    const res = await publier(await partenaire(), fiche({ inclus: { carburant: true, peage: null, parking: false } }));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.code).toBe("FICHE_CHAUFFEUR_INCOMPLETE");
    expect(res.body.message).toMatch(/carburant, péage et parking/);
  });

  it("refuse une fiche sans aucun jour de disponibilité", async () => {
    const res = await publier(await partenaire(), fiche({ horaires: { jours: [] } }));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.message).toMatch(/au moins un jour/);
  });

  it("journée : 8 h par défaut, ou le nombre fixé par le chauffeur ; prix de l'heure supplémentaire enregistré", async () => {
    const p = await partenaire();
    const defaut = await publier(p, fiche());
    expect(defaut.status).toHaveBeenCalledWith(201);
    expect(defaut.body.driver.heuresParJournee).toBe(8);
    const p2 = await partenaire();
    const fixe = await publier(p2, fiche({ heuresParJournee: 10, tarifHeureSupEntered: 80, priceEntryCurrency: "MAD", prixDevise: "MAD" }));
    expect(fixe.body.driver.heuresParJournee).toBe(10);
    expect(fixe.body.driver.tarifHeureSup).toBe(80);
    expect(fixe.body.driver.prixDevise).toBe("MAD");
  });

  it("avec véhicule : description exigée, carte grise + assurance facultatives (31/12) ; pièces privées, seule leur présence est publique", async () => {
    const p = await partenaire();
    const sansPieces = await publier(p, fiche({ vehiculePersonnel: true, images: [IMG], vehicule: { marque: "Dacia", modele: "Lodgy", places: 6 } }));
    expect(sansPieces.status).toHaveBeenCalledWith(201);
    const sansPiecesDoc = await Driver.findById(sansPieces.body.driver._id);
    sansPiecesDoc.status = "approved"; await sansPiecesDoc.save();
    const mSans = mockReqRes({ params: { id: String(sansPiecesDoc._id) } });
    await getDriverPublic(mSans.req, mSans.res);
    expect(mSans.res.body.driver.vehiculeAssure).toBeFalsy();
    const sansDescription = await publier(p, fiche({ vehiculePersonnel: true, images: [IMG], vehiculeDocuments: { carteGrise: IMG, assurance: IMG } }));
    expect(sansDescription.body.message).toMatch(/marque, modèle/);

    const ok = await publier(p, fiche({ vehiculePersonnel: true, images: [IMG], vehicule: { marque: "Dacia", modele: "Lodgy", places: 6, bagages: 4 },
      vehiculeDocuments: { carteGrise: IMG, assurance: IMG } }));
    expect(ok.status).toHaveBeenCalledWith(201);
    const d = await Driver.findById(ok.body.driver._id);
    d.status = "approved"; await d.save();
    const m = mockReqRes({ params: { id: String(d._id) } });
    await getDriverPublic(m.req, m.res);
    expect(m.res.body.driver.vehiculeDocuments).toBeUndefined();
    expect(m.res.body.driver.vehiculeAssure).toBe(true);
    expect(m.res.body.driver.vehicule.places).toBe(6);
    // Règle d'annulation commune, montrée avant la réservation.
    expect(m.res.body.annulation.libelle).toMatch(/24 h/);
  });

  it("la devise est celle du pays : une « devise d'affichage » envoyée est ignorée", async () => {
    const res = await publier(await partenaire(), fiche({ currency: "EUR" }));
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.body.driver.currency).toBeNull();
  });

  it("une fiche d'avant le 12/12 reste modifiable sans tout ressaisir ; un ancien choix de devise est effacé", async () => {
    const p = await partenaire();
    const ancienne = await Driver.create({ owner: p._id, status: "approved", firstName: "Isaac", lastName: "Bassono", title: "Ancienne fiche",
      tarif: 500, prixDevise: "MAD", disponibilite: "Temps plein", zone: "Casablanca", experience: "5 ans", currency: "USD",
      profilePhoto: "https://cdn.example.test/p.jpg", cv: "https://cdn.example.test/cv.pdf", country: "MA" });
    const m = mockReqRes({ user: p, params: { id: String(ancienne._id) }, body: { description: "Chauffeur ponctuel, aéroport et longues distances." } });
    await updateDriver(m.req, m.res);
    expect(m.res.body?.message).toBeUndefined();
    const apres = await Driver.findById(ancienne._id).lean();
    expect(apres.currency).toBeNull();
    expect(apres.status).toBe("approved");
  });
});

describe("Fiche chauffeur — contrôles purs", () => {
  it("normaliserFicheChauffeur ne lit que les champs envoyés hors publication", () => {
    expect(normaliserFicheChauffeur({ description: "x" }).champs).toEqual({});
    expect(normaliserFicheChauffeur({ horaires: { jours: ["dim", "lun", "xxx"], debut: "7:00" } }).error).toMatch(/HH:MM/);
    expect(normaliserFicheChauffeur({ horaires: { jours: ["dim", "lun", "lun"] } }).champs.horaires.jours).toEqual(["lun", "dim"]);
    expect(normaliserFicheChauffeur({ permisExpiration: "2020-01-01" }, { exiger: true }).error).toBeTruthy();
  });

  it("incohérences de prix signalées, jamais bloquantes", () => {
    const a = incoherencesTarifs({ forfaitTransfert: { actif: true, prix: 1600, libelle: "Aéroport Marrakech-Ménara" },
      zonesTarifaires: [{ nom: "Aéroport", supplement: 2000 }], tarif: 500, tarifDemiJournee: 650 });
    expect(a).toHaveLength(2);
    expect(a[0]).toMatch(/dépasse le prix de votre transfert/);
    expect(a[1]).toMatch(/demi-journée coûte plus cher/);
  });
});

describe("Réservation d'un chauffeur — règle commune et précisions", () => {
  const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };
  const documents = { identity: { type: "cni", frontImage: IMG } };

  it("règle d'annulation commune figée sur la réservation, quel que soit le choix du partenaire", () => {
    const m = figerModalites({ type: "chauffeur", business: { modalitesPaiement: { chauffeur: { mode: "integral", politiqueAnnulation: "autre" } } }, montantTotal: 500, config: {}, devise: "MAD" });
    expect(m.politiqueAnnulation.code).toBe("commune_chauffeur");
    expect(m.politiqueAnnulation.client).toEqual(POLITIQUE_COMMUNE_CHAUFFEUR.client);
    // L'administrateur général la règle en définissant le modèle du même code.
    const reglee = figerModalites({ type: "chauffeur", business: null, montantTotal: 500, devise: "MAD",
      config: { politiquesAnnulation: { modeles: [{ ...POLITIQUE_COMMUNE_CHAUFFEUR, libelle: "règle de l'admin", client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }] }] } } });
    expect(reglee.politiqueAnnulation.libelle).toBe("règle de l'admin");
    // Location : règle commune PAR DÉFAUT quand le loueur n'en choisit pas (2026-12-12).
    expect(figerModalites({ type: "location", business: null, montantTotal: 500, config: {}, devise: "MAD" }).politiqueAnnulation.code).toBe("commune_location");
    // Activité : règle commune des loisirs PAR DÉFAUT, elle aussi (2026-12-12).
    expect(figerModalites({ type: "activite", business: null, montantTotal: 500, config: {}, devise: "MAD" }).politiqueAnnulation.code).toBe("commune_activite");
    // Pièce : règle commune PAR DÉFAUT, gratuite avant l'expédition (2026-12-13).
    expect(figerModalites({ type: "piece", business: null, montantTotal: 500, config: {}, devise: "MAD" }).politiqueAnnulation.code).toBe("commune_piece");
  });

  it("passagers, bagages et numéro de vol enregistrés ; trop de passagers pour le véhicule : refus clair", async () => {
    const client = await createUser({ role: "client", emailVerified: true });
    const owner = await partenaire();
    const driver = await Driver.create({ owner: owner._id, status: "approved", firstName: "Isaac", lastName: "Bassono", title: "Transferts",
      tarifHeure: 150, prixDevise: "MAD", disponibilite: "Temps plein", zone: "Casablanca", experience: "5 ans", country: "MA",
      vehiculePersonnel: true, vehicule: { marque: "Dacia", modele: "Logan", places: 3 } });
    const date = new Date(Date.now() + 9 * 864e5).toISOString();
    const trop = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents, driverId: String(driver._id), chauffeur: { date, unite: "heure", quantite: 2, passagers: 5 } } });
    await createBooking(trop.req, trop.res);
    expect(trop.res.status).toHaveBeenCalledWith(400);
    expect(trop.res.body.code).toBe("PASSAGERS_TROP_NOMBREUX");

    const ok = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents, driverId: String(driver._id),
      chauffeur: { date, unite: "heure", quantite: 2, passagers: 2, bagages: 3, numeroVol: "at 205" } } });
    await createBooking(ok.req, ok.res);
    expect(ok.res.status).toHaveBeenCalledWith(201);
    const b = await Booking.findById(ok.res.body.booking._id).lean();
    expect(b.chauffeur).toMatchObject({ passagers: 2, bagages: 3, numeroVol: "AT 205" });
    expect(b.modalitesPaiement?.politiqueAnnulation?.code).toBe("commune_chauffeur");

    // Un n° de vol au format inattendu n'est pas perdu : il passe aux précisions.
    const date2 = new Date(Date.now() + 12 * 864e5).toISOString();
    const vol = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents, driverId: String(driver._id),
      chauffeur: { date: date2, unite: "heure", quantite: 1, numeroVol: "vol Royal Air Maroc", notes: "Siège enfant" } } });
    await createBooking(vol.req, vol.res);
    expect(vol.res.status).toHaveBeenCalledWith(201);
    const b2 = await Booking.findById(vol.res.body.booking._id).lean();
    expect(b2.chauffeur.numeroVol).toBeNull();
    expect(b2.chauffeur.notes).toBe("Siège enfant · Vol indiqué : vol Royal Air Maroc");
  });
});
