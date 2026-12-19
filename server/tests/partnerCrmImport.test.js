import { describe, it, expect } from "vitest";
import { adminImport } from "../controllers/partnerCrmController.js";
import PartnerCrm, { dernierNumeroCrm } from "../models/PartnerCrm.js";
import { ligneVersFiche, telephoneInternational } from "../services/importProspectsCrm.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Import de prospects (campagne de recrutement, 19/12/2026) : simulation sans
// écriture, doublons et partenaires existants écartés, jamais d'écrasement.

const LIGNES = [
  { entreprise: "Atlas Cars", metier: "loueur", ville: "Marrakech", telephone: "+212690000001", email: "contact@atlas.test", avis: "132", note: "4.8", place_id: "ChIJa1", fiche_google: "https://maps.google.com/?cid=1", reseau_international: "non" },
  { entreprise: "Tanger Rent", metier: "loueur", ville: "Tanger", telephone: "0661000002", avis: "4", place_id: "ChIJa2" },
  { entreprise: "Rabat Fixe", metier: "loueur", ville: "Rabat", telephone: "0537000003", place_id: "ChIJa3" },
  { entreprise: "Hertz Casablanca", metier: "loueur", ville: "Casablanca", telephone: "+212522000004", reseau_international: "oui", place_id: "ChIJa4" },
  { entreprise: "", telephone: "0600000000" },                                   // invalide
  { entreprise: "Atlas Cars bis", telephone: "06 90 00 00 01", place_id: "ChIJa5" }, // même téléphone que la 1re
];

const importer = async (admin, corps) => {
  const { req, res } = mockReqRes({ user: admin, body: corps });
  await adminImport(req, res);
  return res;
};

describe("CRM partenaires — import de prospects", () => {
  it("ligneVersFiche : téléphone international, canal conseillé, priorité, secteur lisible", () => {
    expect(telephoneInternational("0661000002")).toBe("+212661000002");
    expect(telephoneInternational("+33 6 12 34 56 78")).toBe("+33612345678");
    const { fiche } = ligneVersFiche(LIGNES[0]);
    expect(fiche).toMatchObject({ entreprise: "Atlas Cars", secteur: "Location de voitures", pays: "MA", canalConseille: "email", priority: "high", refExterne: "google:ChIJa1", noteGoogle: 4.8, avisGoogle: 132 });
    expect(ligneVersFiche(LIGNES[1]).fiche).toMatchObject({ canalConseille: "whatsapp", priority: "medium" });
    expect(ligneVersFiche(LIGNES[2]).fiche.canalConseille).toBe("phone");
    expect(ligneVersFiche(LIGNES[3]).fiche.priority).toBe("low");
  });

  it("simulation : rapport complet, rien n'est écrit", async () => {
    const admin = await createUser({ role: "admin" });
    const res = await importer(admin, { lignes: LIGNES, source: "Google Maps — test" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ simulation: true, total: 6, aCreer: 4, crees: 0 });
    expect(res.body.invalides).toEqual([{ ligne: 6, raison: "Nom de l'entreprise manquant." }]);
    expect(res.body.doublons).toEqual([{ ligne: 7, entreprise: "Atlas Cars bis", raison: "même téléphone" }]);
    expect(res.body.parCanal).toEqual({ email: 1, whatsapp: 1, phone: 2, aucun: 0 });
    expect(await PartnerCrm.countDocuments()).toBe(0);
  });

  it("import réel : fiches créées au statut LEAD, références suivies ; un second import ne recrée rien", async () => {
    const admin = await createUser({ role: "admin" });
    await createUser({ role: "partenaire", phone: "+212537000003" }); // « Rabat Fixe » est déjà partenaire
    const res = await importer(admin, { lignes: LIGNES, simulation: false, source: "Google Maps — test" });
    expect(res.statusCode).toBe(201);
    expect(res.body.crees).toBe(3);
    expect(res.body.dejaPartenaires).toEqual([{ ligne: 4, entreprise: "Rabat Fixe" }]);
    const fiches = await PartnerCrm.find().sort({ referenceNumber: 1 }).lean();
    expect(fiches.map((f) => f.statut)).toEqual(["LEAD", "LEAD", "LEAD"]);
    expect(fiches[0]).toMatchObject({ source: "Google Maps — test", statusHistory: [expect.objectContaining({ statut: "LEAD" })] });
    expect(new Set(fiches.map((f) => f.referenceNumber)).size).toBe(3);

    const encore = await importer(admin, { lignes: LIGNES, simulation: false });
    expect(encore.body.crees).toBe(0);
    expect(encore.body.doublons.length).toBe(4);
    expect(await PartnerCrm.countDocuments()).toBe(3);
  });

  it("numérotation lue numériquement : après …-999 vient …-1000 (le tri texte redonnait 999)", async () => {
    const annee = new Date().getFullYear();
    await PartnerCrm.collection.insertMany([
      { entreprise: "A", referenceNumber: `VA-CRM-${annee}-999` },
      { entreprise: "B", referenceNumber: `VA-CRM-${annee}-1000` },
    ]);
    expect(await dernierNumeroCrm(`VA-CRM-${annee}-`)).toBe(1000);
    const doc = await PartnerCrm.create({ entreprise: "C" });
    expect(doc.referenceNumber).toBe(`VA-CRM-${annee}-1001`);
  });

  it("refuse un fichier vide ou trop long", async () => {
    const admin = await createUser({ role: "admin" });
    expect((await importer(admin, { lignes: [] })).statusCode).toBe(400);
    expect((await importer(admin, { lignes: Array.from({ length: 2001 }, (_, i) => ({ entreprise: `E${i}` })) })).statusCode).toBe(400);
  });
});
