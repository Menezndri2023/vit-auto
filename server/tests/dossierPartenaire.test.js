import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Invoice from "../models/Invoice.js";
import Litige from "../models/Litige.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PartnerVerification from "../models/PartnerVerification.js";
import { createUser, createDriverDoc, createVehicleDoc } from "./helpers/fixtures.js";
import { construireDossierPartenaire } from "../services/dossierPartenaire.js";

// Dossier partenaire unique (programme « système complet », 13/12/2026).
// Cas réel du 12/12 : un chauffeur particulier marocain avait déposé son
// passeport dans le dossier de l'Offre, son permis et son CV dans sa fiche
// chauffeur ; la fiche de l'Offre affichait « aucun document ».

let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
const get = (u, url) => request(app).get(url).set("Authorization", `Bearer ${jeton(u)}`);

async function chauffeurEparpille() {
  const p = await createUser({
    role: "partenaire", country: "MA", entityType: "particulier", partnerActivity: "chauffeur",
    emailVerified: true, kycStatus: "EN_ATTENTE",
  });
  await PartnerOnboarding.create({
    userId: p._id, status: "soumis", legalEntityType: "particulier", referenceNumber: "VA-FP-TEST-001",
    individualDoc: { type: "passeport", file: "https://cdn.example.test/passeport.jpg" },
  });
  const d = await createDriverDoc({
    owner: p._id, status: "pending", firstName: "Isaac", lastName: "Test",
    cv: "https://cdn.example.test/cv.pdf",
    licenseDocument: { frontImage: "https://cdn.example.test/permis-recto.jpg", backImage: "https://cdn.example.test/permis-verso.jpg" },
  });
  return { p, d };
}

describe("dossier partenaire unique", () => {
  it("rassemble les pièces éparpillées entre l'Offre et la fiche chauffeur, avec leur origine", async () => {
    const { p } = await chauffeurEparpille();
    const admin = await createUser({ role: "admin", adminScope: [] });
    const d = await construireDossierPartenaire(p._id, admin);

    const vues = d.pieces.map((x) => [x.source, x.libelle, x.visible, x.url]);
    expect(vues).toEqual(expect.arrayContaining([
      ["offre", "Pièce du particulier — passeport (VA-FP-TEST-001)", true, "https://cdn.example.test/passeport.jpg"],
      ["chauffeur", "Permis de conduire — recto — Isaac Test", true, "https://cdn.example.test/permis-recto.jpg"],
      ["chauffeur", "Permis de conduire — verso — Isaac Test", true, "https://cdn.example.test/permis-verso.jpg"],
      ["chauffeur", "CV — Isaac Test", true, "https://cdn.example.test/cv.pdf"],
    ]));
    expect(d.pieces.find((x) => x.libelle.startsWith("CV")).format).toBe("pdf");
    expect(d.pieces.find((x) => x.source === "offre")).toMatchObject({ sourceLibelle: "Dossier de l'Offre Partenaire Fondateur", onglet: "founding_partners" });

    // Règle de validation lue telle quelle : identité pour tous (13/12/2026),
    // + permis pour un chauffeur ; le CV n'est exigé que d'une fiche proposée au
    // mois ou à l'embauche (24/12/2026) — déposé ici, il reste visible ci-dessus.
    // Le passeport de l'Offre n'est pas une vérification d'identité.
    expect(d.validation.piecesExigees.map((x) => [x.code, x.fournie])).toEqual([["contact", true], ["identite", false], ["permis", true]]);
    expect(d.validation.manquantes.map((x) => x.code)).toEqual(["identite"]);
    expect(d.profil).toMatchObject({ entiteLibelle: "Particulier", metiers: [{ code: "chauffeur", libelle: "Chauffeur" }], formule: { libelle: "Gratuit" } });

    const etats = Object.fromEntries(d.etapes.map((e) => [e.libelle, [e.etat, e.onglet]]));
    expect(etats["Vérification d'identité"]).toEqual(["manquant", "kyc"]);
    expect(d.etapes.find((e) => e.code === "identite").detail).toBe("Aucune pièce déposée");
    expect(etats["Profil chauffeur — Isaac Test"]).toEqual(["a_traiter", "chauffeurs"]);
    // Adhésion en ligne (23/12/2026) : un dossier non signé n'attend rien de l'équipe.
    expect(etats["Offre Partenaire Fondateur (VA-FP-TEST-001)"]).toEqual(["en_cours", "founding_partners"]);
  });

  // 23/12/2026 : les pièces d'identité sont chiffrées en base ; le dossier les
  // renvoyait chiffrées et l'admin voyait des vignettes « ? ».
  it("pièces d'identité chiffrées : déchiffrées pour l'affichage, jamais la valeur chiffrée", async () => {
    const { encryptField } = await import("../utils/fieldEncryption.js");
    const p = await createUser({
      role: "partenaire", country: "MA", entityType: "particulier", partnerActivity: "loueur", emailVerified: true, kycStatus: "VERIFIE",
      identity: { type: "passport", status: "verified", frontImage: encryptField("https://cdn.example.test/passeport.jpg"), selfie: encryptField("https://cdn.example.test/selfie.jpg") },
    });
    const admin = await createUser({ role: "admin", adminScope: [] });
    const d = await construireDossierPartenaire(p._id, admin);
    const kyc = d.pieces.filter((x) => x.source === "kyc").map((x) => [x.libelle, x.url, x.format]);
    expect(kyc).toEqual([
      ["Pièce d'identité — recto (passeport)", "https://cdn.example.test/passeport.jpg", "image"],
      ["Selfie de vérification", "https://cdn.example.test/selfie.jpg", "image"],
    ]);
    expect(JSON.stringify(d.pieces)).not.toContain("enc:v1:");
  });

  it("partenaire déjà validé à qui l'identité manque : « Demandée », il reste validé", async () => {
    const { p } = await chauffeurEparpille();
    await User.updateOne({ _id: p._id }, { $set: { "validationPartenaire.statut": "valide" } });
    const d = await construireDossierPartenaire(p._id, await createUser({ role: "admin", adminScope: [] }));
    expect(d.validation.statutLibelle).toBe("Validé");
    expect(d.etapes.find((e) => e.code === "identite")).toMatchObject({ etat: "demande", detail: "Demandée au partenaire (compte validé, il reste actif)" });
  });

  it("lecture seule : rien n'est écrit sur le compte du partenaire", async () => {
    const { p } = await chauffeurEparpille();
    const avant = await User.findById(p._id).lean();
    await construireDossierPartenaire(p._id, await createUser({ role: "admin", adminScope: [] }));
    const apres = await User.findById(p._id).lean();
    expect(apres.validationPartenaire).toEqual(avant.validationPartenaire);
    expect(apres.updatedAt).toEqual(avant.updatedAt);
  });

  it("pièces filtrées selon le poste : le poste annonces voit la fiche chauffeur, pas le passeport de l'Offre", async () => {
    const { p } = await chauffeurEparpille();
    const res = await get(await createUser({ role: "admin", adminScope: ["catalogue"] }), `/api/users/${p._id}/dossier`);
    expect(res.status).toBe(200);
    const offre = res.body.dossier.pieces.find((x) => x.source === "offre");
    expect(offre.visible).toBe(false);
    expect(offre.url).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain("passeport.jpg");
    expect(res.body.dossier.pieces.find((x) => x.libelle.startsWith("CV")).visible).toBe(true);
  });

  it("poste Lecture seule : ouvre le dossier mais ne voit aucune pièce ; poste Support : refusé", async () => {
    const { p } = await chauffeurEparpille();
    const ls = await get(await createUser({ role: "admin", adminScope: ["lecture_seule"] }), `/api/users/${p._id}/dossier`);
    expect(ls.status).toBe(200);
    expect(ls.body.dossier.pieces.length).toBeGreaterThan(0);
    expect(ls.body.dossier.pieces.every((x) => x.visible === false && !x.url)).toBe(true);
    const sup = await get(await createUser({ role: "admin", adminScope: ["support"] }), `/api/users/${p._id}/dossier`);
    expect(sup.status).toBe(403);
    const partenaire = await get(p, `/api/users/${p._id}/dossier`);
    expect(partenaire.status).toBe(403);
  });

  it("entreprise : registre déposé sur place, réclamation ouverte, factures impayées par devise (jamais additionnées)", async () => {
    const p = await createUser({ role: "partenaire", country: "MA", entityType: "entreprise", partnerActivity: "loueur", phoneVerified: true });
    await PartnerVerification.create({ userId: p._id, companyName: "Location Test SARL", status: "en_attente", trustScore: 40, documents: { rccmDoc: "https://cdn.example.test/rccm.pdf" } });
    const v = await createVehicleDoc({ owner: p._id, status: "approved" });
    await createVehicleDoc({ owner: p._id, status: "pending" });
    const client = await createUser({ role: "client" });
    const b = await Booking.create({
      type: "location", status: "disputed", client: client._id, vehicle: v._id, devise: "MAD", montantTotal: 1000,
      clientInfo: { firstName: "A", lastName: "B", email: "a.b@vitauto-fixtures.fr", passportNumber: "P1234567" },
    });
    await Litige.create({ reference: "VA-LIT-2026-009991", transaction: { type: "reservation", id: b._id }, ouvertPar: client._id, partieOuvrante: "acheteur", motif: "autre", description: "Test", ouvertLe: new Date() });
    for (const [devise, totalCommission, montantRegle] of [["MAD", 300, 100], ["EUR", 20, 0]]) {
      await Invoice.create({ reference: `FACT-2026-99${devise === "MAD" ? "0001" : "0002"}`, partner: p._id, devise, totalCommission, montantRegle, lines: [], dueDate: new Date(), status: montantRegle ? "partially_paid" : "pending", month: 11, year: 2026 });
    }

    const d = await construireDossierPartenaire(p._id, await createUser({ role: "admin", adminScope: [] }));
    expect(d.pieces.map((x) => [x.source, x.libelle])).toEqual([["verification", "Registre de commerce"]]);
    expect(d.validation.piecesExigees.map((x) => [x.code, x.fournie])).toEqual([["contact", true], ["identite_representant", false]]);
    // Registre facultatif (21/12/2026) : reçu, pas encore contrôlé → pas de badge.
    expect(d.validation.piecesFacultatives.map((x) => [x.code, x.fournie])).toEqual([["registre", true]]);
    expect(d.validation.entrepriseVerifiee).toBe(false);
    expect(d.validation.manquantes.map((x) => x.code)).toEqual(["identite_representant"]);
    // Référentiel unique (23/12/2026) : plus de score de confiance affiché.
    expect(d.etapes.find((e) => e.code === "verification")).toMatchObject({ etat: "a_traiter", detail: "En attente d'examen" });
    expect(d.annonces).toEqual([expect.objectContaining({ type: "vehicules", total: 2, parStatut: { approved: 1, pending: 1 } })]);
    expect(d.activite).toMatchObject({ litigesOuverts: 1, reservations: { total: 1, contestees: 1 } });
    expect(d.activite.facturesImpayees.map((f) => [f.devise, f.nombre, f.reste]).sort()).toEqual([["EUR", 1, 20], ["MAD", 1, 200]]);
  });

  it("compte introuvable : 404", async () => {
    const res = await get(await createUser({ role: "admin", adminScope: [] }), "/api/users/64b000000000000000000000/dossier");
    expect(res.status).toBe(404);
  });
});
