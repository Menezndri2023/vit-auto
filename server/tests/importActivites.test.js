import { describe, it, expect } from "vitest";
import Activity from "../models/Activity.js";
import { importActivities } from "../controllers/activityController.js";
import { lireLigneActivite, manquesActivite, resoudreTypeActivite, MODELE_IMPORT_ACTIVITES } from "../services/importActivites.js";
import { parseUploadedFile } from "../services/vehicleImportService.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Import d'activités de loisirs par fichier (lot I2, 31/12/2026) : une ligne
// complète est publiée directement ; une ligne incomplète revient avec son
// brouillon pour ouvrir le formulaire pré-rempli.

const ENTETE = "type;titre;prix;devise;unite;duree;capacite;ville;rendez_vous;age_min;debutants;equipement;encadrement;assurance;transport;jours;debut;fin;langues;photos";
const COMPLETE = "Quad;Balade en quad 2 h;450;MAD;par personne;120;8;Tanger;Parking du centre Achakar;16;oui;oui;oui;oui;non;lun,mar,mer,jeu,ven,sam;09:00;18:00;fr,en;https://cdn.example.test/quad.jpg";
const SANS_FICHE = "Jet ski;Jet ski 30 min;600;;par séance;30;2;Tanger;;;;;;;;;;;;https://cdn.example.test/jet.jpg";
const csv = (...lignes) => Buffer.from([ENTETE, ...lignes].join("\n"), "utf-8").toString("base64");
const partenaireLoisirs = (extra = {}) => createUser({ role: "partenaire", isFounder: true, validationPartenaire: { statut: "valide" }, partnerActivity: "loisirs", country: "MA", ...extra });

describe("lecture d'une ligne d'activité", () => {
  it("types par libellé ou code, oui/non, horaires, langues, photos par lien", async () => {
    expect(resoudreTypeActivite("Jet ski")).toBe("JETSKI");
    expect(resoudreTypeActivite("Croisière / Yacht")).toBe("CROISIERE");
    expect(resoudreTypeActivite("quad")).toBe("QUAD");
    expect(resoudreTypeActivite("Bowling")).toBeNull();
    const [row] = await parseUploadedFile(Buffer.from([ENTETE, COMPLETE].join("\n")), "a.csv");
    const lue = lireLigneActivite(row);
    expect(lue.corps).toMatchObject({
      activityType: "QUAD", price: 450, priceUnit: "per_person", durationMinutes: 120, capacity: 8, ageMin: 16, debutantAccepte: true,
      inclus: { equipement: true, encadrement: true, assurance: true, transport: false },
      horaires: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "09:00", fin: "18:00" }, langues: ["fr", "en"],
    });
    expect(lue.photos).toEqual(["https://cdn.example.test/quad.jpg"]);
    expect(manquesActivite(lue).manques).toEqual([]);
    expect(JSON.stringify(lue.brouillon)).not.toMatch(/cdn\.example/); // jamais de photo dans le brouillon
  });

  it("le modèle téléchargeable est lu sans rien à compléter (hors photo d'exemple)", async () => {
    const [row] = await parseUploadedFile(Buffer.from(MODELE_IMPORT_ACTIVITES), "modele.csv");
    expect(manquesActivite(lireLigneActivite(row)).manques).toEqual([]);
  });
});

describe("POST /api/activities/import", () => {
  it("publie la ligne complète, renvoie l'incomplète avec ce qui manque et son brouillon", async () => {
    const p = await partenaireLoisirs();
    const { req, res } = mockReqRes({ user: p, body: { fileBase64: csv(COMPLETE, SANS_FICHE), fileName: "a.csv" } });
    await importActivities(req, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ lignes: 2, creees: 1 });
    const [a] = await Activity.find({ owner: p._id }).lean();
    expect(a).toMatchObject({ activityType: "QUAD", status: "approved", price: 450, prixDevise: "MAD", ageMin: 16, pointRendezVous: "Parking du centre Achakar" });
    expect(a.images).toEqual(["https://cdn.example.test/quad.jpg"]);
    expect(a.location?.coordinates).toBeUndefined();

    const [inc] = res.body.aCompleter;
    expect(inc.ligne).toBe(3);
    expect(inc.manques.join(" ")).toMatch(/âge minimum/);
    expect(inc.manques.join(" ")).toMatch(/rendez-vous/);
    expect(inc.brouillon).toMatchObject({ activityType: "JETSKI", title: "Jet ski 30 min", price: 600, priceUnit: "per_session", ville: "Tanger" });
  }, 20000);

  it("dryRun : contrôle sans rien créer", async () => {
    const p = await partenaireLoisirs();
    const { req, res } = mockReqRes({ user: p, body: { fileBase64: csv(COMPLETE), fileName: "a.csv", dryRun: true } });
    await importActivities(req, res);
    expect(res.body).toMatchObject({ dryRun: true, valides: 1 });
    expect(await Activity.countDocuments({ owner: p._id })).toBe(0);
  });

  it("refus : client, partenaire hors loisirs, fichier absent", async () => {
    const client = await createUser({ role: "client" });
    let m = mockReqRes({ user: client, body: { fileBase64: csv(COMPLETE) } });
    await importActivities(m.req, m.res);
    expect(m.res.statusCode).toBe(403);

    const loueur = await partenaireLoisirs({ partnerActivity: "loueur" });
    m = mockReqRes({ user: loueur, body: { fileBase64: csv(COMPLETE) } });
    await importActivities(m.req, m.res);
    expect(m.res.statusCode).toBe(403);
    expect(await Activity.countDocuments({ owner: loueur._id })).toBe(0);

    m = mockReqRes({ user: await partenaireLoisirs(), body: {} });
    await importActivities(m.req, m.res);
    expect(m.res.statusCode).toBe(400);
  });

  it("quota de l'Espace Gratuit : le lot entier doit tenir (5 annonces actives)", async () => {
    const p = await partenaireLoisirs({ isFounder: false });
    const lignes = Array.from({ length: 6 }, (_, i) => COMPLETE.replace("Balade en quad 2 h", `Balade ${i}`));
    const { req, res } = mockReqRes({ user: p, body: { fileBase64: csv(...lignes), fileName: "a.csv" } });
    await importActivities(req, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBe(403);
    expect(res.body.code).toBe("QUOTA_ANNONCES");
    expect(await Activity.countDocuments({ owner: p._id })).toBe(0);
  }, 20000);
});
