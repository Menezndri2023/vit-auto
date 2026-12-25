import { describe, it, expect } from "vitest";
import SalesLead from "../models/SalesLead.js";
import Notification from "../models/Notification.js";
import * as svc from "../services/salesLeadService.js";
import { partnerLienMission } from "../controllers/salesLeadController.js";
import { lireMissionParLien, rapportEssaiParLien } from "../controllers/bookingController.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// ── Lien de mission du commercial (lot Vendeur, 24/12/2026) ─────────────────
// Le commercial salarié, sans compte, voit le rendez-vous d'essai sans les
// coordonnées du client et envoie son compte rendu après l'essai.
const J = 86400000;
const appel = async (handler, { user = null, params = {}, body = {} } = {}) => {
  const { req, res } = mockReqRes({ user, params, body });
  await handler(req, res);
  return res;
};
const jetonDe = (lien) => lien.split("/mission/")[1];

async function essai({ dansJours = 3, accepter = true } = {}) {
  await createUser({ role: "admin", adminScopes: ["super_admin"] });
  const gerant = await createUser({ role: "partenaire", entityType: "entreprise", phone: "+212600000401", country: "MA" });
  const vehicle = await createVehicleDoc({ owner: gerant._id, type: "vente", priceForSale: 180000, pricePerDay: undefined, country: "MA", title: "Peugeot 3008 GT" });
  const date = new Date(Date.now() + dansJours * J).toISOString().slice(0, 10);
  const { lead } = await svc.createLead({ vehicleId: vehicle._id.toString(), body: {
    firstName: "Salma", lastName: "Idrissi", phone: "+212600000501", email: "salma.client@example.test", city: "Rabat", date, slot: "morning", consent: true, financing: true,
  } });
  if (accepter) await svc.partnerAccept(lead, { actorId: gerant._id, time: "10:00", address: "Showroom Agdal, 12 av. de France", instructions: "Apporter le permis" });
  return { gerant, lead: await SalesLead.findById(lead._id) };
}

describe("Lien du commercial — émission par le gérant", () => {
  it("exige un essai accepté et le vendeur du dossier", async () => {
    const { gerant, lead } = await essai({ accepter: false });
    const avant = await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) } });
    expect(avant.statusCode).toBe(409);
    expect(avant.body.code).toBe("STATUT_LIEN");
    await svc.partnerAccept(lead, { actorId: gerant._id, time: "10:00", address: "Showroom" });
    const intrus = await createUser({ role: "partenaire" });
    expect((await appel(partnerLienMission, { user: intrus, params: { id: String(lead._id) } })).statusCode).toBe(403);
    const r = await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) }, body: { intervenant: "Yassine" } });
    expect(r.statusCode).toBe(200);
    expect(r.body.lien).toMatch(/\/mission\/[A-Za-z0-9_-]{43}$/);
    expect(r.body.message).toContain("Bonjour Yassine");
    expect(r.body.message).toContain("Peugeot 3008 GT");
    expect(r.body.telephone).toBeNull();
    expect((await SalesLead.findById(lead._id)).history.map((h) => h.action)).toContain("lien_commercial_emis");
  });

  it("recréer le lien désactive le précédent", async () => {
    const { gerant, lead } = await essai();
    const premier = jetonDe((await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) } })).body.lien);
    const second = jetonDe((await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) } })).body.lien);
    expect((await appel(lireMissionParLien, { params: { jeton: premier } })).statusCode).toBe(404);
    expect((await appel(lireMissionParLien, { params: { jeton: second } })).statusCode).toBe(200);
  });
});

describe("Lien du commercial — vue et compte rendu", () => {
  it("montre le rendez-vous sans téléphone, e-mail ni prix", async () => {
    const { gerant, lead } = await essai();
    const jeton = jetonDe((await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) }, body: { intervenant: "Yassine" } })).body.lien);
    const r = await appel(lireMissionParLien, { params: { jeton } });
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({ type: "essai", intervenant: "Yassine", vehicule: "Peugeot 3008 GT", client: "Salma I.", financement: true });
    expect(r.body.rendezVous).toMatchObject({ heure: "10:00", lieu: "Showroom Agdal, 12 av. de France", instructions: "Apporter le permis", confirme: true });
    expect(r.body.rapport.possible).toBe(true);
    expect(r.body.rapport.disponibleA).toBeTruthy(); // essai dans 3 jours : trop tôt
    const brut = JSON.stringify(r.body);
    for (const interdit of ["+2126", "@example.test", "Idrissi", "180000", "180 000"]) expect(brut).not.toContain(interdit);
  });

  it("refuse le compte rendu avant l'essai, sauf un report", async () => {
    const { gerant, lead } = await essai();
    const jeton = jetonDe((await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) } })).body.lien);
    const tot = await appel(rapportEssaiParLien, { params: { jeton }, body: { resultat: "interesse" } });
    expect(tot.statusCode).toBe(409);
    expect(tot.body.code).toBe("TROP_TOT");
    expect((await appel(rapportEssaiParLien, { params: { jeton }, body: { resultat: "inconnu" } })).statusCode).toBe(400);
    const sansDate = await appel(rapportEssaiParLien, { params: { jeton }, body: { resultat: "reporte" } });
    expect(sansDate.statusCode).toBe(400);
    const nouvelleDate = new Date(Date.now() + 5 * J).toISOString().slice(0, 10);
    const rep = await appel(rapportEssaiParLien, { params: { jeton }, body: { resultat: "reporte", nouvelleDate, nouvelleHeure: "15:00" } });
    expect(rep.statusCode).toBe(200);
    const apres = await SalesLead.findById(lead._id);
    expect(apres.appointment.time).toBe("15:00");
    expect(apres.history.at(-1).source).toBe("MISSION");
  });

  it("le jour de l'essai : compte rendu enregistré comme au tableau de bord, gérant prévenu, lien clos si le client renonce", async () => {
    const { gerant, lead } = await essai();
    // Le rendez-vous est ramené à maintenant (essai en cours).
    await SalesLead.updateOne({ _id: lead._id }, { $set: { "appointment.date": new Date(Date.now() - 10 * 60000), "appointment.endAt": new Date(Date.now() + 50 * 60000) } });
    const jeton = jetonDe((await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) }, body: { intervenant: "Yassine" } })).body.lien);
    const r = await appel(rapportEssaiParLien, { params: { jeton }, body: { resultat: "negociation", note: "Demande une reprise de sa Clio." } });
    expect(r.statusCode).toBe(200);
    const apres = await SalesLead.findById(lead._id);
    expect(apres.status).toBe("NEGOTIATION");
    expect(apres.outcome.testDrive).toBe("completed");
    expect(apres.outcome.note).toBe("Compte rendu de Yassine : Demande une reprise de sa Clio.");
    expect(apres.history.filter((h) => h.source === "MISSION").map((h) => h.to)).toEqual(["TEST_DRIVE_COMPLETED", "NEGOTIATION"]);
    const notif = await Notification.findOne({ user: gerant._id, titre: /Compte rendu d'essai/ });
    expect(notif.message).toContain("négociation en cours");
    expect(notif.message).toContain("Yassine");

    // Deuxième envoi : déjà enregistré.
    const encore = await appel(rapportEssaiParLien, { params: { jeton }, body: { resultat: "interesse" } });
    expect(encore.statusCode).toBe(409);
    // La vue reste lisible (dernier compte rendu), puis le lien se ferme au dossier perdu.
    expect((await appel(lireMissionParLien, { params: { jeton } })).body.dernierRapport.avis).toBe("negotiation");
    await SalesLead.updateOne({ _id: lead._id }, { $set: { status: "LOST" } });
    expect((await appel(lireMissionParLien, { params: { jeton } })).statusCode).toBe(404);
  });

  it("client absent : le dossier passe en « client absent », comme au tableau de bord", async () => {
    const { gerant, lead } = await essai();
    await SalesLead.updateOne({ _id: lead._id }, { $set: { "appointment.date": new Date(Date.now() - 60 * 60000) } });
    const jeton = jetonDe((await appel(partnerLienMission, { user: gerant, params: { id: String(lead._id) } })).body.lien);
    expect((await appel(rapportEssaiParLien, { params: { jeton }, body: { resultat: "absent" } })).statusCode).toBe(200);
    expect((await SalesLead.findById(lead._id)).status).toBe("CUSTOMER_NO_SHOW");
  });
});
