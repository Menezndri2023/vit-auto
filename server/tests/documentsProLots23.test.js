import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { PDFDocument as PdfLib } from "pdf-lib";
import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import SparePart from "../models/SparePart.js";
import ExchangeRate from "../models/ExchangeRate.js";
import Notification from "../models/Notification.js";
import { createUser, createVehicleDoc, createDriverDoc, createActivityDoc, createIETransaction, donnerPalier } from "./helpers/fixtures.js";
import { emettre, documentsDeSource, lireAvecDroits, signer, annuler, majProfil, exportComptable } from "../services/documentsPro/documentsPro.js";
import { documentGeneriquePDF, facturePDF, contratLocationPDF, annexerModele, verifierModelePDF } from "../utils/pdfDocumentsPro.js";

// Documents pro, lots 2 et 3 (2026-11-30) : état des lieux, contrat
// téléversé, pièces (devis, bon de livraison, facture), ordre de mission,
// décharge, vente (bon de commande, reçu d'acompte, facture), import
// (proforma, mandat, colisage), avoirs et export comptable.
let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
beforeEach(async () => {
  await ExchangeRate.updateOne({ code: "MAD" }, { $set: { code: "MAD", rateFromUSD: 10, active: true } }, { upsert: true });
});

const J = 86400000;
const PROFIL_MA = { raisonSociale: "Atlas Auto SARL", adresse: "12 bd Zerktouni", ville: "Casablanca", ice: "001234567000089", identifiantFiscal: "12345678", rc: "456789" };
const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
const ref = () => `R-${Math.random().toString(36).slice(2, 8)}`;

async function partenaire(plan, profil = PROFIL_MA) {
  const p = await createUser({ role: "partenaire", country: "MA", ...(profil ? { documentsPro: profil } : {}) });
  if (plan) await donnerPalier(p, plan);
  return p;
}
const clientInfo = { firstName: "Yassine", lastName: "K", email: "y@vitauto-fixtures.fr", phone: "+212600000777", passportNumber: "P1112223" };

async function location(plan, extra = {}) {
  const p = await partenaire(plan);
  const client = await createUser({ role: "client", emailVerified: true });
  const v = await createVehicleDoc({ owner: p._id, pricePerDay: 30, priceEntryCurrency: "MAD", pricePerDayEntered: 300, marque: "Dacia", modele: "Logan", annee: 2023 });
  const b = await Booking.create({
    type: "location", vehicle: v._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" },
    clientInfo, montantBase: 90, montantTotal: 90, cautionAmount: 500, devise: "USD", reference: ref(),
    location: { startDate: new Date(Date.now() + J), endDate: new Date(Date.now() + 4 * J), days: 3 }, ...extra,
  });
  return { p, client, b };
}
const edl = (km, carburant) => ({ photos: [], kilometrage: km, carburant, notes: "Rayure pare-choc arrière", faitLe: new Date(), parQui: null });

describe("État des lieux relié au contrat", () => {
  it("exige le relevé de départ et l'Espace Pro ; reprend contrat, kilométrage, carburant ; le retour compare", async () => {
    const ess = await location(null, { etatDesLieux: { depart: edl(42000, 100) } });
    const refus = await emettre({ type: "etat_des_lieux", source: { kind: "booking", id: ess.b._id }, user: ess.p, corps: { phase: "depart" } });
    expect(refus.statut).toBe(403);
    expect(refus.feature).toBe("etatDesLieux");

    const sansReleve = await location("business");
    expect((await emettre({ type: "etat_des_lieux", source: { kind: "booking", id: sansReleve.b._id }, user: sansReleve.p, corps: { phase: "depart" } })).statut).toBe(409);

    const { p, client, b } = await location("business", { etatDesLieux: { depart: edl(42000, 100) } });
    // Le contrat reprend le relevé de départ quand le partenaire ne le ressaisit pas.
    const contrat = (await emettre({ type: "contrat_location", bookingId: b._id, user: p, corps: { immatriculation: "12345-A-6" } })).document;
    expect(contrat.objet.kilometrageDepart).toBe(42000);
    expect(contrat.objet.carburantDepart).toBe("100 %");

    const dep = await emettre({ type: "etat_des_lieux", source: { kind: "booking", id: b._id }, user: p, corps: { phase: "depart" } });
    expect(dep.statut).toBe(201);
    expect(dep.document.numero).toMatch(/^EL-\d{4}-0001$/);
    expect(dep.document.objet.details).toEqual(expect.arrayContaining([
      expect.objectContaining({ libelle: "Contrat de location", valeur: contrat.numero }),
      expect.objectContaining({ libelle: "Kilométrage", valeur: expect.stringMatching(/42.000 km/) }),
    ]));
    expect((await emettre({ type: "etat_des_lieux", source: { kind: "booking", id: b._id }, user: p, corps: { phase: "depart" } })).statut).toBe(409);
    expect((await emettre({ type: "etat_des_lieux", source: { kind: "booking", id: b._id }, user: p, corps: { phase: "retour" } })).statut).toBe(409);

    await Booking.updateOne({ _id: b._id }, { $set: { "etatDesLieux.retour": edl(42850, 75) } });
    const ret = await emettre({ type: "etat_des_lieux", source: { kind: "booking", id: b._id }, user: p, corps: { phase: "retour" } });
    expect(ret.statut).toBe(201);
    const distance = ret.document.objet.details.find((x) => x.libelle === "Distance parcourue");
    expect(distance.valeur).toMatch(/850 km/);
    expect(ret.document.objet.details.find((x) => x.libelle === "Écart de carburant").valeur).toBe("-25 points");

    // Le locataire signe l'état des lieux.
    expect((await signer({ documentId: ret.document._id, user: client, image: SIG })).statut).toBe(200);
    expect((await documentGeneriquePDF(ret.document)).subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("Contrat téléversé par le partenaire (Business)", () => {
  it("PDF vérifié ; Gratuit refusé ; en Pro, annexé derrière les conditions particulières", async () => {
    expect((await verifierModelePDF(Buffer.from("pas un pdf, juste du texte assez long pour passer la taille minimale ............................................................."))).ok).toBe(false);
    const modele = await PdfLib.create();
    modele.addPage(); modele.addPage();
    const modeleBuffer = Buffer.from(await modele.save());
    expect(await verifierModelePDF(modeleBuffer)).toEqual({ ok: true, pages: 2 });

    const televerserModele = async () => ({ url: "https://ik.imagekit.io/test/vit-auto/booking-docs/contrats/c.pdf", pages: 2 });
    const ess = await location(null);
    expect((await majProfil(ess.p, { contratModele: "data:application/pdf;base64,JVBERi0=" }, { televerserModele })).statut).toBe(403);

    const { p, b } = await location("business");
    const maj = await majProfil(p, { contratModele: "data:application/pdf;base64,JVBERi0=", contratModeleNom: "mes-conditions.pdf" }, { televerserModele });
    expect(maj.statut).toBe(200);
    expect(maj.profil.contratModele).toMatchObject({ nom: "mes-conditions.pdf", pages: 2 });
    const c = (await emettre({ type: "contrat_location", bookingId: b._id, user: p })).document;
    expect(c.modeleUrl).toMatch(/contrats\/c\.pdf$/);
    expect(c.clauses).toHaveLength(1);
    expect(c.clauses[0]).toMatch(/conditions générales du loueur, annexées/);

    const conditions = await contratLocationPDF(c);
    const fusion = await annexerModele(conditions, modeleBuffer);
    const pagesConditions = (await PdfLib.load(conditions)).getPageCount();
    expect((await PdfLib.load(fusion)).getPageCount()).toBe(pagesConditions + 2);
  });
});

describe("Pièces détachées : devis, bon de livraison, facture", () => {
  async function commandePiece(status) {
    const p = await partenaire("individuel_plus");
    const client = await createUser({ role: "client" });
    const part = await SparePart.create({ owner: p._id, category: "FREINAGE", title: "Plaquettes avant", brand: "Bosch", reference: "0986", price: 38, priceEntered: 380, priceEntryCurrency: "MAD" });
    const b = await Booking.create({
      type: "piece", part: part._id, client: client._id, status, adminValidation: { status: "approved" }, clientInfo,
      montantBase: 76, montantTotal: 81, devise: "USD", reference: ref(),
      piece: { quantity: 2, unitPrice: 38, unitPriceEntered: 380, currency: "MAD", delivery: { address: "5 rue Fès", ville: "Rabat", fee: 5, daysMin: 2, daysMax: 4 } },
    });
    return { p, client, b };
  }

  it("devis avant acceptation, coordonnées du client retenues ; bon de livraison seulement après", async () => {
    const { p, b } = await commandePiece("pending");
    const devis = await emettre({ type: "devis", source: { kind: "booking", id: b._id }, user: p, corps: {} });
    expect(devis.statut).toBe(201);
    expect(devis.document.destinataire.telephone).toBeNull();
    expect(devis.document.destinataire.email).toBeNull();
    expect(devis.document.destinataire.adresse).toBeNull();
    expect(devis.document.totalTTC).toBe(810);      // 2 × 380 DH + 50 DH de livraison
    expect((await emettre({ type: "bon_livraison", source: { kind: "booking", id: b._id }, user: p })).statut).toBe(409);
  });

  it("commande acceptée : facture au prix saisi, bon de livraison signé à la réception", async () => {
    const { p, client, b } = await commandePiece("in_progress");
    const f = await emettre({ type: "facture", bookingId: b._id, user: p });
    expect(f.statut).toBe(201);
    expect(f.document.lignes.map((l) => l.libelle)).toEqual(["Plaquettes avant — réf. 0986", "Livraison"]);
    expect(f.document.totalTTC).toBe(810);
    const bl = await emettre({ type: "bon_livraison", source: { kind: "booking", id: b._id }, user: p, corps: { transporteur: "Amana", colis: 1 } });
    expect(bl.statut).toBe(201);
    expect(bl.document.statut).toBe("envoye");
    expect(bl.document.destinataire.telephone).toBe(clientInfo.phone);
    expect((await signer({ documentId: bl.document._id, user: client, image: SIG })).statut).toBe(200);
    // Le devis ne se fait plus une fois la commande engagée.
    expect((await emettre({ type: "devis", source: { kind: "booking", id: b._id }, user: p })).statut).toBe(409);
  });
});

describe("Chauffeur et loisirs", () => {
  it("ordre de mission (non signable) et décharge de responsabilité (signée par le participant)", async () => {
    const p = await partenaire("individuel_plus");
    const client = await createUser({ role: "client" });
    const d = await createDriverDoc({ owner: p._id, priceEntryCurrency: "MAD" });
    const mission = await Booking.create({ type: "chauffeur", driver: d._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" }, clientInfo,
      montantBase: 50, montantTotal: 50, devise: "USD", reference: ref(),
      chauffeur: { date: new Date(Date.now() + J), dateFin: new Date(Date.now() + J + 8 * 3600000), heures: 8, lieuDepart: "Aéroport Mohammed V", destination: "Marrakech" } });
    const om = await emettre({ type: "ordre_mission", source: { kind: "booking", id: mission._id }, user: p, corps: { vehiculeMission: "Mercedes Classe E" } });
    expect(om.statut).toBe(201);
    expect(om.document.numero).toMatch(/^OM-/);
    expect(om.document.objet.details).toEqual(expect.arrayContaining([expect.objectContaining({ libelle: "Destination", valeur: "Marrakech" })]));
    expect((await signer({ documentId: om.document._id, user: client, image: SIG })).statut).toBe(409);
    expect((await emettre({ type: "decharge", source: { kind: "booking", id: mission._id }, user: p })).statut).toBe(409);

    const a = await createActivityDoc({ owner: p._id, priceEntryCurrency: "MAD" });
    const sortie = await Booking.create({ type: "activite", activity: a._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" }, clientInfo,
      montantBase: 40, montantTotal: 40, devise: "USD", reference: ref(), activite: { date: new Date(Date.now() + J), participants: 2 } });
    const dr = await emettre({ type: "decharge", source: { kind: "booking", id: sortie._id }, user: p, corps: { participantsNoms: "Yassine K\nSara B" } });
    expect(dr.statut).toBe(201);
    expect(dr.document.clauses.length).toBeGreaterThanOrEqual(4);
    expect(dr.document.objet.details.find((x) => x.libelle === "Noms des participants").valeur).toBe("Yassine K, Sara B");
    expect((await signer({ documentId: dr.document._id, user: client, image: SIG })).statut).toBe(200);
  });
});

describe("Vente : bon de commande, reçu d'acompte, facture de vente", () => {
  async function demande(status, { avecCompte = true, plan = "individuel_plus" } = {}) {
    const p = await partenaire(plan);
    const client = await createUser({ role: "client" });
    const v = await createVehicleDoc({ owner: p._id, priceForSale: 15000, priceForSaleEntered: 150000, priceEntryCurrency: "MAD", marque: "Peugeot", modele: "3008", annee: 2021 });
    const lead = await SalesLead.create({ reference: ref(), vehicle: v._id, partner: p._id, status,
      client: { userId: avecCompte ? client._id : null, firstName: "Omar", lastName: "T", phone: "+212611111111", email: "omar@vitauto-fixtures.fr" } });
    return { p, client, lead };
  }
  const src = (lead) => ({ kind: "lead", id: lead._id });

  it("rien avant l'essai ; bon de commande signé par l'acheteur ; reçu d'acompte relié ; facture une fois la vente déclarée", async () => {
    const tot = await demande("SENT_TO_PARTNER");
    expect((await emettre({ type: "bon_commande", source: src(tot.lead), user: tot.p, corps: { prix: 150000 } })).statut).toBe(409);

    const { p, client, lead } = await demande("CUSTOMER_INTERESTED");
    expect((await emettre({ type: "bon_commande", source: src(lead), user: p, corps: {} })).statut).toBe(400);
    const bc = await emettre({ type: "bon_commande", source: src(lead), user: p, corps: { prix: 150000, acompte: 20000, vin: "VF3MCYHZRMS000001", garantie: "3 mois moteur" } });
    expect(bc.statut).toBe(201);
    expect(bc.document.devise).toBe("MAD");
    expect(bc.document.statut).toBe("envoye");
    expect(bc.document.objet.details.find((x) => x.libelle === "Solde à la livraison").valeur).toMatch(/130.000 DH/);
    expect(await Notification.countDocuments({ user: client._id, type: "document_pro" })).toBe(1);
    expect((await signer({ documentId: bc.document._id, user: client, image: SIG })).statut).toBe(200);

    const ra = await emettre({ type: "recu_acompte", source: src(lead), user: p, corps: { montant: 20000, moyen: "Virement" } });
    expect(ra.statut).toBe(201);
    expect(ra.document.totalTTC).toBe(20000);
    expect(ra.document.tauxTva).toBe(0);
    expect(ra.document.objet.details.find((x) => x.libelle === "Bon de commande").valeur).toBe(bc.document.numero);
    // Plusieurs acomptes possibles.
    expect((await emettre({ type: "recu_acompte", source: src(lead), user: p, corps: { montant: 5000, moyen: "Espèces" } })).statut).toBe(201);

    expect((await emettre({ type: "facture", source: src(lead), user: p })).statut).toBe(409);
    await SalesLead.updateOne({ _id: lead._id }, { $set: { status: "SOLD", sale: { finalPrice: 148000, currency: "MAD" } } });
    const f = await emettre({ type: "facture", source: src(lead), user: p });
    expect(f.statut).toBe(201);
    expect(f.document.totalTTC).toBe(148000);
    expect(f.document.metier).toBe("vente");
  });

  it("acheteur sans compte : bon de commande gardé par le vendeur (à remettre), reçu financier émis ; le client ne lit que les siens", async () => {
    const { p, lead } = await demande("NEGOTIATION", { avecCompte: false });
    const bc = await emettre({ type: "bon_commande", source: src(lead), user: p, corps: { prix: 150000 } });
    expect(bc.document.statut).toBe("brouillon");
    expect(bc.document.client).toBeNull();
    const intrus = await createUser({ role: "client" });
    expect((await documentsDeSource("lead", lead._id, intrus)).statut).toBe(403);
    expect((await lireAvecDroits(bc.document._id, intrus)).statut).toBe(403);
  });
});

describe("Import : proforma, mandat d'importation, liste de colisage", () => {
  it("chaque document à son étape ; jamais la commission VIT AUTO", async () => {
    const p = await partenaire("individuel_plus");
    const tx = await createIETransaction({ partner: p._id, status: "reserved",
      costEstimate: { available: true, breakdown: { vehiclePrice: 25000, seaFreight: 1800, customs: 4000, commission: 750 }, grandTotal: 31550, currency: "EUR" } });
    const s = { kind: "ie", id: tx._id };
    expect((await emettre({ type: "proforma", source: s, user: p })).statut).toBe(409);
    await tx.constructor.updateOne({ _id: tx._id }, { $set: { status: "confirmed" } });
    const pf = await emettre({ type: "proforma", source: s, user: p });
    expect(pf.statut).toBe(201);
    expect(pf.document.devise).toBe("EUR");
    expect(pf.document.totalTTC).toBe(30800);
    expect(JSON.stringify(pf.document.lignes)).not.toMatch(/commission/i);
    expect((await emettre({ type: "mandat_import", source: s, user: p })).statut).toBe(409);

    await tx.constructor.updateOne({ _id: tx._id }, { $set: { status: "offer_accepted", finalOffer: { vehiclePrice: 24500, shippingCost: 1900, totalAmount: 26400, currency: "EUR", estimatedDelay: "45-60 jours" } } });
    const mi = await emettre({ type: "mandat_import", source: s, user: p });
    expect(mi.statut).toBe(201);
    expect(mi.document.objet.details.find((x) => x.libelle === "Montant de l'offre acceptée").valeur).toMatch(/26.400 EUR/);
    expect((await signer({ documentId: mi.document._id, user: { _id: tx.client }, image: SIG })).statut).toBe(200);
    expect((await emettre({ type: "liste_colisage", source: s, user: p })).statut).toBe(409);
    await tx.constructor.updateOne({ _id: tx._id }, { $set: { status: "preparing" } });
    const lc = await emettre({ type: "liste_colisage", source: s, user: p, corps: { poidsKg: 2100, contenu: "Véhicule, 2 clés" } });
    expect(lc.statut).toBe(201);
    for (const d of [pf.document, mi.document, lc.document]) expect((await documentGeneriquePDF(d)).subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("Avoirs et export comptable", () => {
  it("avoir plafonné au restant de la facture ; facture avec avoir non annulable ; export CSV en Business seulement", async () => {
    const { p, client, b } = await location("business");
    const f = (await emettre({ type: "facture", bookingId: b._id, user: p })).document;   // 900 DH
    const route = (corps) => request(app).post(`/api/documents-pro/${f._id}/avoir`).set("Authorization", `Bearer ${jeton(p)}`).send(corps);
    expect((await route({ montant: 1000, motif: "Geste commercial" })).status).toBe(409);
    expect((await route({ montant: 100 })).status).toBe(400);
    const a1 = await route({ montant: 300, motif: "Une journée non consommée" });
    expect(a1.status).toBe(201);
    expect(a1.body.document.numero).toMatch(/^AV-\d{4}-0001$/);
    expect(a1.body.document.client).toBe(String(client._id));
    expect((await route({ montant: 650, motif: "Trop" })).status).toBe(409);
    expect((await route({ montant: 600, motif: "Reste" })).status).toBe(201);
    expect((await annuler({ documentId: f._id, user: p, motif: "Erreur" })).statut).toBe(409);
    expect((await facturePDF(a1.body.document)).subarray(0, 4).toString()).toBe("%PDF");

    const csv = await request(app).get("/api/documents-pro/export-comptable").set("Authorization", `Bearer ${jeton(p)}`);
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.text).toMatch(new RegExp(`${f.numero};`));
    expect(csv.text).toMatch(/Avoir;AV-\d{4}-0001;.*;-300;/);

    const ess = await partenaire(null);
    expect((await exportComptable(ess)).statut).toBe(403);
  });
});

describe("Ce que l'écran reçoit", () => {
  it("partenaire : types possibles et leur raison ; client : documents seulement ; route générique d'émission", async () => {
    const { p, client, b } = await location("individuel_plus");
    const r = await documentsDeSource("booking", b._id, p);
    const types = r.possibles.map((x) => x.type);
    expect(types).toEqual(expect.arrayContaining(["contrat_location", "etat_des_lieux", "facture"]));
    expect(types).not.toContain("avoir");
    expect(types).not.toContain("devis");
    const edlPossible = r.possibles.find((x) => x.type === "etat_des_lieux");
    // Ancien Essentiel = Pro depuis le 2026-12-11 : l'outil est ouvert, c'est
    // le relevé de départ manquant qui empêche l'émission.
    expect(edlPossible.ouvert).toBe(true);
    expect(edlPossible.raison).toMatch(/état des lieux de départ/);
    expect((await documentsDeSource("booking", b._id, client)).possibles).toEqual([]);

    const res = await request(app).post("/api/documents-pro/emission").set("Authorization", `Bearer ${jeton(p)}`)
      .send({ type: "contrat_location", source: { kind: "booking", id: String(b._id) }, immatriculation: "1-A-1" });
    expect(res.status).toBe(201);
    const apres = await request(app).get(`/api/documents-pro/source/booking/${b._id}`).set("Authorization", `Bearer ${jeton(p)}`);
    expect(apres.status).toBe(200);
    expect(apres.body.possibles.map((x) => x.type)).not.toContain("contrat_location");
    expect((await request(app).get(`/api/documents-pro/source/autre/${b._id}`).set("Authorization", `Bearer ${jeton(p)}`)).status).toBe(400);
  });
});
