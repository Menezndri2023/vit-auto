import { describe, it, expect } from "vitest";
import { importDrivers } from "../controllers/driverController.js";
import Driver from "../models/Driver.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import { lireLigneChauffeur, manquesChauffeur, MODELE_IMPORT_CHAUFFEURS } from "../services/importChauffeurs.js";
import { parseUploadedFile } from "../services/vehicleImportService.js";

// Import de profils chauffeurs par fichier (lot I4, 01/01/2027).
const enB64 = (texte) => "data:text/csv;base64," + Buffer.from(texte, "utf8").toString("base64");
const ENTETE = MODELE_IMPORT_CHAUFFEURS.split("\n")[0];
const societe = (o = {}) => createUser({ role: "partenaire", entityType: "entreprise", sellerType: "entreprise", partnerActivity: "chauffeur", kycStatus: "VERIFIE", emailVerified: true, country: "MA", ...o });
const importer = async (user, texte, body = {}) => {
  const m = mockReqRes({ user, body: { fileBase64: enB64(texte), fileName: "chauffeurs.csv", ...body } });
  await importDrivers(m.req, m.res);
  return m.res;
};

describe("Import de chauffeurs — lecture d'une ligne", () => {
  it("lit les deux lignes du modèle : fiche complète, langues, permis, véhicule, tarifs", async () => {
    const lignes = await parseUploadedFile(Buffer.from(MODELE_IMPORT_CHAUFFEURS, "utf8"), "modele.csv");
    expect(lignes).toHaveLength(2);
    const youssef = lireLigneChauffeur(lignes[0]);
    expect(youssef.corps).toMatchObject({
      firstName: "Youssef", lastName: "Benali", ville: "Casablanca", villesCouvertes: ["Rabat", "Marrakech"], longueDistance: true,
      experience: "8 ans", langues: ["Français", "Arabe", "Anglais"], permisCategorie: ["B"], vehiculePersonnel: true,
      tarif: 600, tarifDemiJournee: 350, tarifHeure: 90, tarifHeureSup: 80, devise: "MAD",
      inclus: { carburant: true, peage: false, parking: false },
    });
    expect(youssef.corps.horaires).toMatchObject({ jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "08:00", fin: "20:00" });
    expect(youssef.corps.vehicule).toMatchObject({ marque: "Toyota", modele: "Corolla", places: 4 });
    expect(youssef.photos).toEqual(["https://exemple.com/corolla.jpg"]);
    // Société : permis de chaque chauffeur facultatif → les deux lignes du modèle sont publiables.
    expect(manquesChauffeur(youssef, { permisFacultatif: true }).manques).toEqual([]);
    const hamid = lireLigneChauffeur(lignes[1]);
    expect(hamid.corps).toMatchObject({ vehiculePersonnel: false, permisCategorie: ["B", "D"], tarifMois: 9000, disponibilite: "En semaine" });
    expect(hamid.photos).toEqual([]);
    expect(manquesChauffeur(hamid, { permisFacultatif: true }).manques).toEqual([]);
    // Chauffeur indépendant : le permis se joint dans le formulaire.
    expect(manquesChauffeur(hamid, { permisFacultatif: false }).manques).toEqual(["Permis de conduire à joindre dans le formulaire"]);
  });
});

describe("Import de chauffeurs — enregistrement", () => {
  it("société : lignes complètes enregistrées et publiées, ligne incomplète renvoyée avec son brouillon (sans photo)", async () => {
    const p = await societe();
    const res = await importer(p, [
      ENTETE,
      MODELE_IMPORT_CHAUFFEURS.split("\n")[1],
      MODELE_IMPORT_CHAUFFEURS.split("\n")[2],
      "Karim;Idrissi;Chauffeur week-end;;Rabat;;non;Weekends;sam,dim;09:00;18:00;non;3;fr,ar;B;;oui;Dacia;Lodgy;2020;6;4;oui;;;;;MAD;8;;non;non;non;15;https://exemple.com/lodgy.jpg",
    ].join("\n"));
    expect(res.statusCode, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ lignes: 3, creees: 2, publiees: 2 });
    const [karim] = res.body.aCompleter;
    expect(karim).toMatchObject({ ligne: 4, titre: "Karim Idrissi" });
    expect(karim.manques).toEqual(["Indiquez au moins un tarif (heure, demi-journée, journée ou mois)"]);
    expect(karim.brouillon.driver).toMatchObject({ firstName: "Karim", lastName: "Idrissi", ville: "Rabat", vehiculePersonnel: true, disponibilite: "Weekends" });
    expect(karim.brouillon.driver.vehicule).toMatchObject({ marque: "Dacia", modele: "Lodgy", places: 6 });
    expect(JSON.stringify(karim.brouillon)).not.toMatch(/exemple\.com/);

    const fiches = await Driver.find({ owner: p._id }).sort({ firstName: 1 }).lean();
    expect(fiches.map((d) => d.firstName)).toEqual(["Hamid", "Youssef"]);
    const youssef = fiches[1];
    expect(youssef).toMatchObject({ status: "approved", tarif: 600, prixDevise: "MAD", ville: "Casablanca", heuresParJournee: 8, tarifHeureSup: 80, vehiculePersonnel: true });
    expect(youssef.zone).toBe("Casablanca, Rabat, Marrakech · longues distances");
    expect(youssef.images).toEqual(["https://exemple.com/corolla.jpg"]);
    expect(youssef.vehicule).toMatchObject({ marque: "Toyota", modele: "Corolla", places: 4 });
    expect(fiches[0]).toMatchObject({ tarifMois: 9000, permisCategorie: ["B", "D"], images: [] });
  }, 30000);

  it("contrôle sans enregistrement (dryRun) ; tarifs d'une autre devise retirés du brouillon", async () => {
    const p = await societe();
    const res = await importer(p, [ENTETE, "Ali;Tazi;;;Fès;;non;Temps plein;tous;;;non;5;fr;B;;non;;;;;;;400;;;;EUR;8;;oui;oui;oui;15;"].join("\n"), { dryRun: true });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ dryRun: true, lignes: 1, valides: 0 });
    const [ali] = res.body.aCompleter;
    expect(ali.manques[0]).toMatch(/Titre du service/);
    expect(ali.brouillon.driver.tarif).toBe("");
    expect(ali.brouillon.tarifEntry).toBe("");
    expect(await Driver.countDocuments({ owner: p._id })).toBe(0);
  });

  it("chauffeur indépendant : aucune fiche sans permis, chaque ligne revient à compléter", async () => {
    const p = await createUser({ role: "partenaire", entityType: "particulier", sellerType: "particulier", partnerActivity: "chauffeur", kycStatus: "VERIFIE", emailVerified: true, country: "MA" });
    const res = await importer(p, [ENTETE, MODELE_IMPORT_CHAUFFEURS.split("\n")[2]].join("\n"));
    expect(res.statusCode).toBe(201);
    expect(res.body).toMatchObject({ creees: 0, publiees: 0 });
    expect(res.body.aCompleter[0].manques).toEqual(["Permis de conduire à joindre dans le formulaire"]);
  });

  it("refus : client, métier non couvert ; quota appliqué au lot entier", async () => {
    const client = await createUser({ role: "client" });
    expect((await importer(client, MODELE_IMPORT_CHAUFFEURS)).statusCode).toBe(403);
    const loueur = await societe({ partnerActivity: "loueur" });
    expect((await importer(loueur, MODELE_IMPORT_CHAUFFEURS)).statusCode).toBe(403);

    const p = await societe(); // sans abonnement : Espace Gratuit et son quota
    const lignes = [ENTETE, ...Array.from({ length: 30 }, (_, i) => MODELE_IMPORT_CHAUFFEURS.split("\n")[2].replace("Hamid", `Hamid${i}`))];
    const res = await importer(p, lignes.join("\n"));
    expect(res.statusCode, JSON.stringify(res.body)).toBe(403);
    expect(res.body.code).toBe("QUOTA_ANNONCES");
    expect(await Driver.countDocuments({ owner: p._id })).toBe(0);
  }, 30000);
});
