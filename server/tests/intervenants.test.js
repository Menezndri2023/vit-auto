import { describe, it, expect } from "vitest";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";
import {
  listerIntervenants, remplacerIntervenant, emettreLienMission,
  lireMissionParLien, avancerMissionParLien, positionMissionParLien, cancelBookingByClient,
} from "../controllers/bookingController.js";
import { casAnnulation } from "../services/payment/annulation.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// ── Intervenants d'une société (lot « Intervenants », 24/12/2026) ───────────
// Le gérant confie la mission à un autre de ses chauffeurs avant le départ
// (client prévenu, annulation sans frais) ; le chauffeur salarié, sans compte,
// suit la mission par un lien.
const H = 3600 * 1000;
const clientInfo = { firstName: "Salma", lastName: "Idrissi", email: "salma.client@example.test", phone: "+212600000001" };
const permis = { frontImage: "https://cdn.example.test/permis.jpg", backImage: "https://cdn.example.test/permis-verso.jpg" };

async function societe({ status = "confirmed", dans = 2 * H } = {}) {
  const gerant = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "chauffeur" });
  const client = await createUser({ role: "client", emailVerified: true });
  const reserve = await createDriverDoc({ owner: gerant._id, firstName: "Youssef", lastName: "Amrani", licenseDocument: permis });
  const autre = await createDriverDoc({ owner: gerant._id, firstName: "Karim", lastName: "Benali", phone: "+212611111111", licenseDocument: permis, vehicule: { marque: "Dacia", modele: "Lodgy" } });
  const sansPermis = await createDriverDoc({ owner: gerant._id, firstName: "Omar", lastName: "Sans" });
  const debut = new Date(Date.now() + dans);
  const b = await Booking.create({
    type: "chauffeur", driver: reserve._id, client: client._id, status, adminValidation: { status: "approved" },
    clientInfo, montantTotal: 800, devise: "MAD", reference: `C-${Math.random().toString(36).slice(2, 8)}`,
    chauffeur: { date: debut, dateFin: new Date(debut.getTime() + 4 * H), heures: 4, unite: "heure", lieuDepart: "Gare Rabat-Agdal", destination: "Aéroport Rabat-Salé" },
  });
  return { gerant, client, reserve, autre, sansPermis, b };
}

const appel = async (handler, { user = null, params = {}, body = {} } = {}) => {
  const { req, res } = mockReqRes({ user, params, body });
  await handler(req, res);
  return res;
};

describe("Intervenants — le gérant confie la mission à un autre chauffeur", () => {
  it("liste ses chauffeurs avec la raison de ceux qui ne peuvent pas la prendre", async () => {
    const { gerant, autre, sansPermis, b } = await societe();
    const r = await appel(listerIntervenants, { user: gerant, params: { id: String(b._id) } });
    expect(r.statusCode).toBe(200);
    expect(r.body.actuel.nom).toBe("Youssef Amrani");
    expect(r.body.remplacable).toBe(true);
    const parId = Object.fromEntries(r.body.intervenants.map((i) => [i.id, i]));
    expect(parId[String(autre._id)]).toMatchObject({ disponible: true, vehicule: "Dacia Lodgy" });
    expect(parId[String(sansPermis._id)]).toMatchObject({ disponible: false, raison: "Permis non déposé" });
  });

  it("remplace, garde le chauffeur choisi par le client, prévient le client et révoque l'ancien lien", async () => {
    const { gerant, client, reserve, autre, b } = await societe();
    const lien = await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } });
    const ancienJeton = lien.body.lien.split("/mission/")[1];

    const r = await appel(remplacerIntervenant, { user: gerant, params: { id: String(b._id) }, body: { driverId: String(autre._id) } });
    expect(r.statusCode).toBe(200);
    const apres = await Booking.findById(b._id).lean();
    expect(String(apres.driver)).toBe(String(autre._id));
    expect(String(apres.chauffeur.intervenant.initial)).toBe(String(reserve._id));
    expect(apres.chauffeur.intervenant.annulationGratuite).toBe(true);

    const n = await Notification.findOne({ user: client._id, titre: "🔄 Changement de chauffeur" }).lean();
    expect(n.message).toContain("Karim Benali");
    expect(n.message).toContain("Dacia Lodgy");
    expect(n.message).toContain("annuler sans frais");

    expect((await appel(lireMissionParLien, { params: { jeton: ancienJeton } })).statusCode).toBe(404);
  });

  it("refuse un chauffeur sans permis, d'une autre société, déjà parti, ou un autre partenaire", async () => {
    const { gerant, sansPermis, autre, b } = await societe();
    const etranger = await createDriverDoc({ licenseDocument: permis });
    const intrus = await createUser({ role: "partenaire" });
    const remplacer = (user, driverId) => appel(remplacerIntervenant, { user, params: { id: String(b._id) }, body: { driverId: String(driverId) } });
    expect((await remplacer(gerant, sansPermis._id)).body.code).toBe("PERMIS_MANQUANT");
    expect((await remplacer(gerant, etranger._id)).statusCode).toBe(403);
    expect((await remplacer(intrus, autre._id)).statusCode).toBe(403);
    await Booking.updateOne({ _id: b._id }, { $set: { status: "preparing" } });
    expect((await remplacer(gerant, autre._id)).body.code).toBe("DEJA_PARTI");
  });

  it("refuse un chauffeur déjà en mission sur le même créneau", async () => {
    const { gerant, client, autre, b } = await societe();
    await Booking.create({
      type: "chauffeur", driver: autre._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" },
      clientInfo, montantTotal: 500, devise: "MAD", reference: "C-OCCUPE",
      chauffeur: { date: b.chauffeur.date, dateFin: b.chauffeur.dateFin, heures: 4, unite: "heure" },
    });
    const r = await appel(remplacerIntervenant, { user: gerant, params: { id: String(b._id) }, body: { driverId: String(autre._id) } });
    expect(r.body.code).toBe("INDISPONIBLE");
  });

  it("après un changement, le client annule sans frais, même chauffeur en route", async () => {
    const { gerant, client, autre, b } = await societe();
    await appel(remplacerIntervenant, { user: gerant, params: { id: String(b._id) }, body: { driverId: String(autre._id) } });
    const remplace = await Booking.findById(b._id).lean();
    expect(casAnnulation({ booking: remplace, par: "client", statutAvant: "confirmed" })).toBe("partenaire");
    expect(casAnnulation({ booking: { ...remplace, chauffeur: { ...remplace.chauffeur, intervenant: {} } }, par: "client", statutAvant: "confirmed" })).toBe("client");
    await Booking.updateOne({ _id: b._id }, { $set: { status: "preparing" } });
    const r = await appel(cancelBookingByClient, { user: client, params: { id: String(b._id) }, body: { reasonCode: "chauffeur_remplace" } });
    expect(r.statusCode).toBe(200);
    expect((await Booking.findById(b._id).lean()).status).toBe("cancelled");
  });
});

describe("Intervenants — lien de mission sans compte", () => {
  it("n'est émis qu'une fois la mission acceptée, et seulement par le gérant", async () => {
    const { gerant, b } = await societe({ status: "pending" });
    expect((await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } })).body.code).toBe("STATUT_LIEN");
    await Booking.updateOne({ _id: b._id }, { $set: { status: "confirmed" } });
    const intrus = await createUser({ role: "partenaire" });
    expect((await appel(emettreLienMission, { user: intrus, params: { id: String(b._id) } })).statusCode).toBe(403);
    const r = await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } });
    expect(r.statusCode).toBe(200);
    expect(r.body.lien).toMatch(/\/mission\/[A-Za-z0-9_-]{43}$/);
    expect(r.body.message).toContain(r.body.lien);
  });

  it("montre la course sans téléphone ni montant du client, puis suit les étapes avec les mêmes gardes", async () => {
    const { gerant, client, b } = await societe({ dans: 30 * 60 * 1000 });
    const { body: { lien } } = await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } });
    const jeton = lien.split("/mission/")[1];

    const vue = (await appel(lireMissionParLien, { params: { jeton } })).body;
    expect(vue).toMatchObject({ statut: "confirmed", client: "Salma I.", lieuDepart: "Gare Rabat-Agdal", chauffeur: "Youssef Amrani", action: { statut: "preparing" } });
    const brut = JSON.stringify(vue);
    expect(brut).not.toContain("+212600000001");
    expect(brut).not.toContain("salma.client@example.test");
    expect(brut).not.toContain("800");

    // Étape hors séquence : refusée.
    expect((await appel(avancerMissionParLien, { params: { jeton }, body: { statut: "in_progress" } })).body.code).toBe("ETAPE_INVALIDE");
    // En route : la position se partage, le client est prévenu comme depuis le tableau de bord.
    expect((await appel(avancerMissionParLien, { params: { jeton }, body: { statut: "preparing" } })).statusCode).toBe(200);
    expect(await Notification.exists({ user: client._id, titre: "🚗 Votre chauffeur est en route" })).not.toBeNull();
    const pos = await appel(positionMissionParLien, { params: { jeton }, body: { lat: 34.0, lng: -6.83, precision: 12 } });
    expect(pos.statusCode).toBe(200);
    expect((await Booking.findById(b._id).lean()).suiviLivraison.partageActif).toBe(true);
    const audit = (await Booking.findById(b._id).lean()).auditTrail.find((a) => a.action === "status_preparing");
    expect(audit.source).toBe("MISSION");
  });

  it("garde horaire : trop tôt pour partir 3 h avant, comme depuis le tableau de bord", async () => {
    const { gerant, b } = await societe({ dans: 6 * H });
    const { body: { lien } } = await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } });
    const jeton = lien.split("/mission/")[1];
    expect((await appel(lireMissionParLien, { params: { jeton } })).body.action.disponibleA).toBeTruthy();
    expect((await appel(avancerMissionParLien, { params: { jeton }, body: { statut: "preparing" } })).body.code).toBe("TROP_TOT");
  });

  it("un jeton inventé ou mal formé n'ouvre rien", async () => {
    expect((await appel(lireMissionParLien, { params: { jeton: "abc" } })).statusCode).toBe(404);
    expect((await appel(lireMissionParLien, { params: { jeton: "A".repeat(43) } })).statusCode).toBe(404);
  });

  it("le jeton n'apparaît jamais dans la réservation lue normalement", async () => {
    const { gerant, b } = await societe();
    await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } });
    const lu = await Booking.findById(b._id).lean();
    expect(lu.chauffeur.mission?.jeton).toBeUndefined();
    expect(lu.chauffeur.mission.emisLe).toBeInstanceOf(Date);
  });
});
