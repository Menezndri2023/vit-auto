import { describe, it, expect } from "vitest";

// CRM lot 3 (20/12/2026) : historique unifié d'une fiche et recherche du compte à lier.
const { historiqueFiche, chercherComptes } = await import("../services/crmHistorique.js");
const { adminHistorique, adminChercherComptes } = await import("../controllers/partnerCrmController.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { default: User } = await import("../models/User.js");
const { default: Booking } = await import("../models/Booking.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const D = (j, h = 10) => new Date(Date.UTC(2026, 11, j, h));

describe("CRM — fiche contact à 360°", () => {
  it("rassemble création, statuts, échanges, e-mails, WhatsApp, désinscription et étapes du compte, du plus récent au plus ancien", async () => {
    const admin = await createUser({ role: "admin", firstName: "Sara", lastName: "B." });
    const partenaire = await createUser({ role: "partenaire", email: "gerant@atlas.ma" });
    await User.updateOne({ _id: partenaire._id }, { createdAt: D(15), "identity.verifiedAt": D(16) });
    const vehicule = await createVehicleDoc({ owner: partenaire._id, marque: "Dacia", modele: "Logan" });
    await (await import("../models/Vehicle.js")).default.updateOne({ _id: vehicule._id }, { createdAt: D(17) });
    await Booking.collection.insertOne({ vehicle: vehicule._id, createdAt: D(18), status: "pending" });

    const f = await PartnerCrm.create({
      entreprise: "Atlas", pays: "MA", refExterne: "google:abc", contactEmail: "Contact@Atlas.ma", contactTel: "+212 661-000000",
      createdAt: D(10), linkedUserId: partenaire._id, motifAbandon: null,
      statusHistory: [{ statut: "CONTACTE", changedAt: D(11), changedBy: admin._id }, { statut: "INSCRIT", changedAt: D(15) }],
      echanges: [{ date: D(13), canal: "phone", resume: "Gérant intéressé", par: admin._id }],
      campagne: { envoi1At: D(11), desinscritAt: D(19) },
    });
    await CommunicationLog.create([
      { to: "contact@atlas.ma", channel: "email", template: "crm_recrutement_1", subject: "Atlas : vos voitures…", status: "delivered", openedAt: D(12), createdAt: D(11), context: { crmId: String(f._id) } },
      { to: "contact@atlas.ma", channel: "email", template: "crm_recrutement_2", status: "bounced", errorMessage: "boîte pleine", createdAt: D(16) },
      { to: "212661000000", channel: "whatsapp", template: "bienvenue", status: "sent", createdAt: D(15, 12) },
      { to: "autre@x.ma", channel: "email", template: "invoice", status: "sent", createdAt: D(14) },          // pas la sienne
    ]);

    const h = await historiqueFiche(String(f._id));
    const lignes = h.evenements.map((e) => `${e.type}|${e.titre}`);
    expect(lignes).toEqual([
      "desinscription|A demandé à ne plus recevoir nos messages",
      "compte|Première demande de réservation reçue",
      "compte|Première annonce publiée",
      "email|E-mail : Campagne — relance",
      "compte|Identité vérifiée",
      "whatsapp|WhatsApp : bienvenue",
      "statut|Statut : Inscrit",
      "compte|Compte partenaire créé",
      "echange|Gérant intéressé",
      "statut|Statut : Contacté",
      "email|E-mail : Campagne — présentation",
      "creation|Fiche importée (Google Maps)",
    ]);
    const presentation = h.evenements.find((e) => e.titre === "E-mail : Campagne — présentation");
    expect(presentation).toMatchObject({ etat: "ouvert", detail: "Atlas : vos voitures…", suivi: "ouvert le 12/12/2026" });
    expect(h.evenements.find((e) => e.titre === "E-mail : Campagne — relance")).toMatchObject({ etat: "rejeté", echec: "boîte pleine" });
    expect(h.evenements.find((e) => e.type === "echange")).toMatchObject({ canal: "phone", par: "Sara B." });
    expect(h.evenements.find((e) => e.titre === "Première annonce publiée").detail).toBe("Dacia Logan");
    expect(h.compte).toMatchObject({ email: "gerant@atlas.ma", annonces: 1 });
    // À heure égale, la création reste le tout premier événement.
    await PartnerCrm.updateOne({ _id: f._id }, { $push: { statusHistory: { statut: "LEAD", changedAt: D(10) } } });
    const h2 = await historiqueFiche(String(f._id));
    expect(h2.evenements.slice(-2).map((e) => e.type)).toEqual(["statut", "creation"]);
    expect(h.compteurs).toMatchObject({ email: 2, whatsapp: 1, compte: 4, statut: 2, echange: 1 });
  });

  it("contrôleur : 404 pour une fiche inconnue ; recherche de comptes partenaires par nom, e-mail, téléphone", async () => {
    let { req, res } = mockReqRes({ params: { id: "64b000000000000000000000" } });
    await adminHistorique(req, res);
    expect(res.statusCode).toBe(404);

    await createUser({ role: "partenaire", firstName: "Youssef", email: "y@rif.ma", phone: "+212 662 11 22 33" });
    await createUser({ role: "client", firstName: "Youssef", email: "client@x.ma" });
    expect((await chercherComptes("yous")).map((u) => u.email)).toEqual(["y@rif.ma"]);   // les clients ne sont pas proposés
    expect((await chercherComptes("0662112233")).map((u) => u.email)).toEqual(["y@rif.ma"]);
    expect(await chercherComptes("y")).toEqual([]);                                     // 2 caractères minimum
    ({ req, res } = mockReqRes({ query: { q: "rif.ma" } }));
    await adminChercherComptes(req, res);
    expect(res.body.comptes).toHaveLength(1);
  });
});
