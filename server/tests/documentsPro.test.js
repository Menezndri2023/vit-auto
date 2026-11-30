import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import Booking from "../models/Booking.js";
import ExchangeRate from "../models/ExchangeRate.js";
import Notification from "../models/Notification.js";
import DocumentPartenaire from "../models/DocumentPartenaire.js";
import { createUser, createVehicleDoc, createDriverDoc, donnerPalier } from "./helpers/fixtures.js";
import { emettre, documentsDeReservation, lireAvecDroits, signer, annuler, majProfil, envoyerBrouillon } from "../services/documentsPro/documentsPro.js";
import { contratLocationPDF, facturePDF } from "../utils/pdfDocumentsPro.js";

// Documents pro (2026-11-30) : le partenaire émet SON contrat de location et
// SA facture, le client les consulte, signe et télécharge.
let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
beforeEach(async () => {
  await ExchangeRate.updateOne({ code: "MAD" }, { $set: { code: "MAD", rateFromUSD: 10, active: true } }, { upsert: true });
});

const J = 86400000;
const PROFIL_MA = { raisonSociale: "Atlas Location SARL", adresse: "12 bd Zerktouni", ville: "Casablanca", ice: "001234567000089", identifiantFiscal: "12345678", rc: "456789" };
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });

async function location({ plan = null, status = "confirmed", profil = null } = {}) {
  const partenaire = await createUser({ role: "partenaire", country: "MA", ...(profil ? { documentsPro: profil } : {}) });
  if (plan) await donnerPalier(partenaire, plan);
  const client = await createUser({ role: "client", emailVerified: true });
  const v = await createVehicleDoc({ owner: partenaire._id, pricePerDay: 30, priceEntryCurrency: "MAD", pricePerDayEntered: 300, marque: "Dacia", modele: "Logan", annee: 2023 });
  const b = await Booking.create({
    type: "location", vehicle: v._id, client: client._id, status, adminValidation: { status: "approved" },
    clientInfo: { firstName: "Yassine", lastName: "K", email: "y@vitauto-fixtures.fr", phone: "+212600000777", passportNumber: "P1112223" },
    montantBase: 90, montantTotal: 90, cautionAmount: 500, devise: "USD", reference: `R-${Math.random().toString(36).slice(2, 8)}`,
    commissionAmount: 9, commissionRate: 0.1,
    location: { startDate: new Date(Date.now() + J), endDate: new Date(Date.now() + 4 * J), days: 3, pickupLocation: "Agence Maârif" },
  });
  return { partenaire, client, v, b };
}

describe("Contrat de location du partenaire", () => {
  it("palier gratuit : contrat standard en brouillon (téléchargeable par le partenaire, invisible du client) ; envoi refusé", async () => {
    const { partenaire, client, b } = await location();
    const r = await emettre({ type: "contrat_location", bookingId: b._id, user: partenaire, corps: { immatriculation: "12345-A-6", kilometrageDepart: 42000 } });
    expect(r.statut).toBe(201);
    expect(r.document.statut).toBe("brouillon");
    expect(r.document.numero).toMatch(/^CL-\d{4}-0001$/);
    expect(r.document.devise).toBe("MAD");
    expect(r.document.totalTTC).toBe(900);       // 90 $ × 10 → 900 DH, sans centimes parasites
    expect(r.document.caution).toBe(5000);
    expect((await documentsDeReservation(b._id, client)).documents).toHaveLength(0);
    expect((await lireAvecDroits(r.document._id, client)).statut).toBe(403);
    expect((await envoyerBrouillon(r.document._id, partenaire)).statut).toBe(403);
    expect(await Notification.countDocuments({ user: client._id, type: "document_pro" })).toBe(0);
  });

  it("Essentiel : envoyé au client, consulté, signé ; le partenaire est prévenu ; un tiers n'y accède pas", async () => {
    const { partenaire, client, b } = await location({ plan: "individuel_plus" });
    const r = await emettre({ type: "contrat_location", bookingId: b._id, user: partenaire, corps: { immatriculation: "12345-A-6" } });
    expect(r.document.statut).toBe("envoye");
    expect(await Notification.countDocuments({ user: client._id, type: "document_pro" })).toBe(1);
    const intrus = await createUser({ role: "client" });
    expect((await lireAvecDroits(r.document._id, intrus)).statut).toBe(403);
    expect((await lireAvecDroits(r.document._id, client)).document.statut).toBe("consulte");
    const sig = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    expect((await signer({ documentId: r.document._id, user: partenaire, image: sig })).statut).toBe(403);
    const s = await signer({ documentId: r.document._id, user: client, image: sig, ip: "1.2.3.4" });
    expect(s.statut).toBe(200);
    expect(s.document.statut).toBe("signe");
    expect((await signer({ documentId: r.document._id, user: client, image: sig })).statut).toBe(409);
    expect(await Notification.countDocuments({ user: partenaire._id, type: "document_pro" })).toBe(1);
    // Un contrat signé ne s'annule pas côté partenaire.
    expect((await annuler({ documentId: r.document._id, user: partenaire, motif: "erreur" })).statut).toBe(409);
  });

  it("demande en attente : aucun document ; un seul contrat actif par réservation", async () => {
    const enAttente = await location({ status: "pending" });
    expect((await emettre({ type: "contrat_location", bookingId: enAttente.b._id, user: enAttente.partenaire })).statut).toBe(409);
    const { partenaire, b } = await location();
    expect((await emettre({ type: "contrat_location", bookingId: b._id, user: partenaire })).statut).toBe(201);
    expect((await emettre({ type: "contrat_location", bookingId: b._id, user: partenaire })).statut).toBe(409);
    const autre = await createUser({ role: "partenaire" });
    expect((await emettre({ type: "contrat_location", bookingId: b._id, user: autre })).statut).toBe(403);
  });

  it("clauses personnalisées : refusées en Essentiel, ajoutées au contrat en Business", async () => {
    const ess = await location({ plan: "individuel_plus" });
    expect((await majProfil(ess.partenaire, { clausesContrat: "Pas d'animaux à bord." })).statut).toBe(403);
    const biz = await location({ plan: "business" });
    expect((await majProfil(biz.partenaire, { clausesContrat: "Pas d'animaux à bord.\nLavage offert." })).statut).toBe(200);
    const r = await emettre({ type: "contrat_location", bookingId: biz.b._id, user: biz.partenaire });
    expect(r.document.clauses).toEqual(expect.arrayContaining(["Pas d'animaux à bord.", "Lavage offert."]));
  });
});

describe("Facture du partenaire à son client", () => {
  it("refusée au palier gratuit, puis tant qu'il manque ICE, IF ou RC ; numérotation continue", async () => {
    const libre = await location();
    const refus = await emettre({ type: "facture", bookingId: libre.b._id, user: libre.partenaire });
    expect(refus.statut).toBe(403);
    expect(refus.code).toBe("PLAN_REQUIS");

    const { partenaire, client, b } = await location({ plan: "individuel_plus" });
    const manque = await emettre({ type: "facture", bookingId: b._id, user: partenaire });
    expect(manque.statut).toBe(422);
    expect(manque.manque).toEqual(expect.arrayContaining(["ICE", "identifiant fiscal (IF)", "registre du commerce (RC)"]));

    expect((await majProfil(partenaire, { ...PROFIL_MA, tvaAssujetti: true, tauxTva: 20 })).statut).toBe(200);
    const f = await emettre({ type: "facture", bookingId: b._id, user: partenaire });
    expect(f.statut).toBe(201);
    expect(f.document.numero).toMatch(/^FA-\d{4}-0001$/);
    expect(f.document.totalTTC).toBe(900);
    expect(f.document.totalHT).toBe(750);
    expect(f.document.montantTva).toBe(150);
    expect(f.document.emetteur.ice).toBe(PROFIL_MA.ice);
    expect(await Notification.countDocuments({ user: client._id, type: "document_pro" })).toBe(1);

    // Deuxième réservation du même partenaire → numéro suivant.
    const { _id, createdAt, updatedAt, __v, ...copie } = b.toObject(); // eslint-disable-line no-unused-vars
    const b2 = await Booking.create({ ...copie, reference: "R-SUITE" });
    expect((await emettre({ type: "facture", bookingId: b2._id, user: partenaire })).document.numero).toMatch(/-0002$/);
    // Annulée puis réémise : nouveau numéro, jamais réutilisé.
    expect((await annuler({ documentId: f.document._id, user: partenaire, motif: "Erreur de date" })).statut).toBe(200);
    expect((await emettre({ type: "facture", bookingId: b._id, user: partenaire })).document.numero).toMatch(/-0003$/);
  });

  it("lignes saisies par le partenaire : prises telles quelles ; lignes invalides refusées", async () => {
    const { partenaire, b } = await location({ plan: "individuel_plus", profil: PROFIL_MA });
    expect((await emettre({ type: "facture", bookingId: b._id, user: partenaire, corps: { lignes: [{ libelle: "", quantite: 1, prixUnitaire: 10 }] } })).statut).toBe(400);
    const r = await emettre({ type: "facture", bookingId: b._id, user: partenaire, corps: { lignes: [{ libelle: "Location 3 jours", quantite: 3, prixUnitaire: 300 }, { libelle: "Siège bébé", quantite: 1, prixUnitaire: 50 }] } });
    expect(r.statut).toBe(201);
    expect(r.document.totalTTC).toBe(950);
    expect(r.document.tauxTva).toBe(0);
  });

  it("chauffeur : facture possible, contrat de location non", async () => {
    const partenaire = await createUser({ role: "partenaire", country: "MA", documentsPro: PROFIL_MA });
    await donnerPalier(partenaire, "individuel_plus");
    const d = await createDriverDoc({ owner: partenaire._id, priceEntryCurrency: "MAD" });
    const client = await createUser({ role: "client" });
    const b = await Booking.create({ type: "chauffeur", driver: d._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" },
      clientInfo: { firstName: "A", lastName: "B", email: "a@vitauto-fixtures.fr", passportNumber: "P1" }, montantBase: 50, montantTotal: 50, devise: "USD",
      chauffeur: { date: new Date(), dateFin: new Date(Date.now() + 8 * 3600000), heures: 8 } });
    expect((await emettre({ type: "contrat_location", bookingId: b._id, user: partenaire })).statut).toBe(409);
    const f = await emettre({ type: "facture", bookingId: b._id, user: partenaire });
    expect(f.statut).toBe(201);
    expect(f.document.totalTTC).toBe(500);
  });
});

describe("PDF et routes", () => {
  it("PDF au nom du partenaire, jamais la commission VIT AUTO ; téléchargement par le client via l'API", async () => {
    const { partenaire, client, b } = await location({ plan: "individuel_plus", profil: PROFIL_MA });
    const f = (await emettre({ type: "facture", bookingId: b._id, user: partenaire })).document;
    const c = (await emettre({ type: "contrat_location", bookingId: b._id, user: partenaire, corps: { immatriculation: "1-A-1" } })).document;
    for (const pdf of [await facturePDF(f), await contratLocationPDF(c)]) {
      expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
      expect(pdf.length).toBeGreaterThan(1500);
    }
    expect(JSON.stringify(c)).not.toMatch(/commission/i);

    const res = await request(app).get(`/api/documents-pro/${f._id}/pdf`).set("Authorization", `Bearer ${jeton(client)}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/pdf/);
    expect((await DocumentPartenaire.findById(f._id).lean()).statut).toBe("consulte");
    const liste = await request(app).get(`/api/documents-pro/reservation/${b._id}`).set("Authorization", `Bearer ${jeton(client)}`);
    expect(liste.status).toBe(200);
    expect(liste.body.documents).toHaveLength(2);
    expect(liste.body.droits).toBeNull();
    const intrus = await createUser({ role: "client" });
    expect((await request(app).get(`/api/documents-pro/${f._id}/pdf`).set("Authorization", `Bearer ${jeton(intrus)}`)).status).toBe(403);
  });
});
