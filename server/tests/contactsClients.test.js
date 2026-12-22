import { describe, it, expect, vi, beforeEach } from "vitest";

// Contacts clients (CRM lot 5, 20/12/2026) : tous les clients inscrits sauf
// e-mails promotionnels décochés / désinscrits ; messages automatiques et
// campagnes ; un e-mail par client et par message, une semaine entre deux.
const envois = vi.hoisted(() => ({ appels: [] }));
vi.mock("../services/communication/CommunicationService.js", () => ({
  sendViaEmail: vi.fn(async (args) => { envois.appels.push(args); return { sent: true, messageId: "m" }; }),
}));

const {
  vueClients, creerCampagneClient, statutCampagneClient, envoyerLotClient, apercuClient, testClient,
  reglerAutomatisation, passageClients, activationInitiale, desinscrireClient, jetonClient, composerClient, segmentsClients,
} = await import("../services/contactsClients.js");
const { default: User } = await import("../models/User.js");
const { default: Booking } = await import("../models/Booking.js");
const { default: EmailOptOut } = await import("../models/EmailOptOut.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { ContactClientEnvoi, CampagneClient } = await import("../models/ContactClient.js");
const { createUser } = await import("./helpers/fixtures.js");

const JOUR = 86400000;
const client = (prenom, extra = {}) => createUser({ firstName: prenom, email: `${prenom.toLowerCase()}@clients-vit.ma`, country: "MA", ...extra });
const reserver = (user, type = "location") => Booking.collection.insertOne({ type, status: "completed", client: user._id, createdAt: new Date() });
const TEXTES = { sujet: "{prenom}, l'été arrive", corps: "Bonjour {prenom},\n\n- **Location** à prix doux\n\nC'est ici : {lien}" };

beforeEach(() => { envois.appels.length = 0; });

describe("Contacts clients — destinataires", () => {
  it("joignables : clients seulement, hors décochés, désinscrits, comptes de test et supprimés", async () => {
    await client("Amina");
    await client("Youssef", { notif_promotionalEmails: false });
    await client("Sara", { isTestAccount: true });
    await client("Omar", { deletedAt: new Date() });
    await client("Nadia");
    await EmailOptOut.create({ email: "nadia@clients-vit.ma", source: "clients" });
    await createUser({ role: "partenaire", firstName: "Partenaire", email: "pro@clients-vit.ma" });

    const s = await segmentsClients();
    expect(s.joignables).toBe(1);
    expect(s.desinscrits).toBe(1);
    expect(s.pays).toEqual([{ valeur: "MA", n: 2 }]); // Amina et Nadia (l'opposition par adresse s'applique à l'envoi)
  });

  it("segments : ayant réservé (par service), sans réservation, inactifs", async () => {
    const a = await client("Amina", { lastLogin: new Date() });
    const b = await client("Bilal", { lastLogin: new Date(Date.now() - 90 * JOUR) });
    await client("Chama", { lastLogin: new Date() });
    await reserver(a, "location");
    await reserver(b, "chauffeur");
    const noms = async (cible) => (await apercuClient({ cible, textes: TEXTES })).disponibles;
    expect(await noms({ segment: "avec_reservation" })).toBe(2);
    expect(await noms({ segment: "avec_reservation", services: ["chauffeur"] })).toBe(1);
    expect(await noms({ segment: "sans_reservation" })).toBe(1);
    expect(await noms({ segment: "inactifs", inactifJours: 60 })).toBe(1);
    await expect(apercuClient({ cible: { segment: "tous" }, textes: { ...TEXTES, corps: "{nom}" } })).rejects.toThrow(/Variable inconnue : \{nom\}/);
  });
});

describe("Contacts clients — campagnes", () => {
  it("brouillon refusé ; lot : un e-mail par client, lien de désinscription, une semaine entre deux e-mails", async () => {
    const admin = await createUser({ role: "admin" });
    await client("Amina");
    await client("Bilal");
    const c = await creerCampagneClient({ nom: "Été", cible: { segment: "tous", pays: ["ma"] }, textes: TEXTES, parJour: 50 }, admin._id);
    expect(c.cible.pays).toEqual(["MA"]);
    await expect(envoyerLotClient(c._id, { pauseMs: 0 })).rejects.toMatchObject({ status: 409 });
    await statutCampagneClient(c._id, "active", admin._id);

    const r = await envoyerLotClient(c._id, { taille: 10, pauseMs: 0 });
    expect(r).toMatchObject({ envoyes: 2, echecs: [] });
    const e = envois.appels.find((x) => x.to === "amina@clients-vit.ma");
    expect(e).toMatchObject({ subject: "Amina, l'été arrive", template: "client_campagne", context: { campagne: String(c._id) } });
    expect(e.html).toContain("<li><strong>Location</strong> à prix doux</li>");
    expect(e.html).toContain("parce que vous avez un compte VIT AUTO");
    expect(e.html).toMatch(/\/desinscription\?type=client&amp;id=|\/desinscription\?type=client&id=/);
    expect(e.headers["List-Unsubscribe"]).toMatch(/\/api\/contacts-clients\/desinscription\?type=client&id=[a-f0-9]{24}&t=[a-f0-9]{32}>/);

    // Même campagne : personne deux fois. Autre campagne : pas avant 7 jours.
    expect((await envoyerLotClient(c._id, { pauseMs: 0 })).envoyes).toBe(0);
    const c2 = await creerCampagneClient({ nom: "Hiver", cible: { segment: "tous" }, textes: TEXTES });
    await statutCampagneClient(c2._id, "active");
    expect((await envoyerLotClient(c2._id, { pauseMs: 0 })).envoyes).toBe(0);
    expect((await envoyerLotClient(c2._id, { pauseMs: 0, maintenant: new Date(Date.now() + 8 * JOUR) })).envoyes).toBe(2);

    await CommunicationLog.create({ to: "amina@clients-vit.ma", channel: "email", template: "client_campagne", status: "delivered", openedAt: new Date(), clickedAt: new Date(), context: { campagne: String(c._id) } });
    const vue = await vueClients();
    expect(vue.campagnes.find((x) => x._id === String(c._id)).stats).toMatchObject({ envoyes: 2, remis: 1, ouverts: 1, clics: 1 });
  });

  it("désinscription par le lien : profil mis à jour, liste d'opposition, plus aucun envoi", async () => {
    const amina = await client("Amina");
    await expect(desinscrireClient(String(amina._id), "0".repeat(32))).rejects.toMatchObject({ status: 400 });
    expect(await desinscrireClient(String(amina._id), jetonClient(String(amina._id)))).toEqual({ deja: false });
    expect((await User.findById(amina._id).lean()).notif_promotionalEmails).toBe(false);
    expect(await EmailOptOut.countDocuments({ email: "amina@clients-vit.ma" })).toBe(1);
    expect((await segmentsClients()).joignables).toBe(0);
  });

  it("e-mail de test à l'administrateur, lien neutre ; prénom absent remplacé", async () => {
    const admin = await createUser({ role: "admin", firstName: "Admin", email: "admin-clients@vit-auto.com" });
    expect((await testClient({ textes: TEXTES }, admin._id)).envoyeA).toBe("admin-clients@vit-auto.com");
    expect(envois.appels[0]).toMatchObject({ subject: "[TEST] Admin, l'été arrive", template: "client_test" });
    expect(envois.appels[0].html).toContain("id=000000000000000000000000");
    expect(composerClient(TEXTES, { _id: "a".repeat(24), firstName: "" }).sujet).toBe("cher client, l'été arrive");
  });
});

describe("Contacts clients — messages automatiques", () => {
  it("désactivés par défaut ; bienvenue : comptes créés après l'activation, une seule fois", async () => {
    const lundi10h = new Date("2026-12-21T10:30:00Z");
    await client("Ancien", { createdAt: new Date("2026-11-01T10:00:00Z") });
    await client("Nouveau", { createdAt: new Date("2026-12-20T09:00:00Z") });
    expect((await passageClients(lundi10h, { pauseMs: 0 })).automatiques).toEqual({});

    await reglerAutomatisation("bienvenue", { actif: true });
    await reglerAutomatisation("bienvenue", { actif: true }); // ne repousse pas la date d'activation
    // Activation antidatée au 19/12 : seul le compte du 20/12 est visé, pas celui de novembre.
    const { AutomatisationClient } = await import("../models/ContactClient.js");
    await AutomatisationClient.updateOne({ _id: "bienvenue" }, { activeDepuis: new Date("2026-12-19T10:00:00Z") });
    expect(await passageClients(new Date("2026-12-20T11:00:00Z"), { pauseMs: 0 })).toEqual({ fait: false }); // dimanche
    const r = await passageClients(lundi10h, { pauseMs: 0 });
    expect(r.automatiques).toEqual({ bienvenue: 1 });
    expect(envois.appels[0]).toMatchObject({ to: "nouveau@clients-vit.ma", subject: "Bienvenue sur VIT AUTO, Nouveau", template: "client_auto_bienvenue" });
    expect((await passageClients(new Date("2026-12-29T10:30:00Z"), { pauseMs: 0 })).automatiques).toEqual({ bienvenue: 0 });
  });

  it("texte modifié validé ; inactif : une seule fois ; plaintes : tout se met en pause", async () => {
    await client("Bilal", { lastLogin: new Date("2026-09-01T10:00:00Z") });
    await expect(reglerAutomatisation("inactif", { textes: { sujet: "", corps: "x" } })).rejects.toMatchObject({ status: 400 });
    const a = await reglerAutomatisation("inactif", { textes: { sujet: "{prenom}, on vous attend", corps: "Bonjour {prenom}, {lien}" }, actif: true });
    expect(a).toMatchObject({ actif: true, textesModifies: true });
    const lundi = new Date("2026-12-21T10:30:00Z");
    expect((await passageClients(lundi, { pauseMs: 0 })).automatiques).toEqual({ inactif: 1 });
    expect(envois.appels[0].subject).toBe("Bilal, on vous attend");
    expect((await passageClients(new Date("2027-01-04T10:30:00Z"), { pauseMs: 0 })).automatiques).toEqual({ inactif: 0 });

    const c = await creerCampagneClient({ nom: "Été", cible: { segment: "tous" }, textes: TEXTES });
    await statutCampagneClient(c._id, "active");
    await CommunicationLog.create([
      { to: "a@x.ma", channel: "email", template: "client_campagne", status: "complained", createdAt: new Date("2027-01-04T11:00:00Z") },
      { to: "b@x.ma", channel: "email", template: "client_auto_inactif", status: "complained", createdAt: new Date("2027-01-04T12:00:00Z") },
    ]);
    expect(await passageClients(new Date("2027-01-05T10:30:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false, raison: "plaintes" });
    expect((await CampagneClient.findById(c._id).lean()).statut).toBe("pause");
    expect((await vueClients()).automatiques.find((x) => x.cle === "inactif").actif).toBe(false);
    expect(await ContactClientEnvoi.countDocuments({})).toBe(1);
  });

  it("campagne : passage interrompu en plein lot, le suivant complète jusqu'au quota sans doublon", async () => {
    for (let i = 1; i <= 25; i += 1) await client(`Client${i}`);
    const c = await creerCampagneClient({ nom: "Hiver", cible: { segment: "tous" }, textes: TEXTES });
    await CampagneClient.updateOne({ _id: c._id }, { parJour: 20 });
    await statutCampagneClient(c._id, "active");
    await envoyerLotClient(c._id, { taille: 7, pauseMs: 0 }); // 7 partis, puis arrêt
    envois.appels.length = 0;
    const lundi = new Date("2026-12-21T10:30:00Z");
    expect((await passageClients(lundi, { pauseMs: 0 })).campagnes).toEqual({ [String(c._id)]: 13 });
    expect((await passageClients(new Date("2026-12-21T11:00:00Z"), { pauseMs: 0 })).campagnes).toEqual({});
    expect(envois.appels).toHaveLength(13);
    expect(await ContactClientEnvoi.countDocuments({ cle: String(c._id) })).toBe(20);
    expect((await CampagneClient.findById(c._id).lean()).dernierPassage).toMatchObject({ envoyes: 20 });
  });

  it("activation initiale (20/12) : les trois messages actifs, date posée ; un message déjà actif garde sa date", async () => {
    const avant = new Date("2026-12-18T10:00:00Z");
    await reglerAutomatisation("inactif", { actif: true });
    const { AutomatisationClient } = await import("../models/ContactClient.js");
    await AutomatisationClient.updateOne({ _id: "inactif" }, { activeDepuis: avant });
    const maintenant = new Date("2026-12-20T20:00:00Z");
    await activationInitiale(maintenant);
    const autos = (await vueClients()).automatiques;
    expect(autos.map((a) => [a.cle, a.actif])).toEqual([["bienvenue", true], ["sans_reservation", true], ["inactif", true]]);
    expect(autos.find((a) => a.cle === "bienvenue").activeDepuis).toEqual(maintenant);
    expect(autos.find((a) => a.cle === "inactif").activeDepuis).toEqual(avant);
    expect(autos.every((a) => !a.textesModifies)).toBe(true); // textes proposés, validés par l'exploitant
  });
});
