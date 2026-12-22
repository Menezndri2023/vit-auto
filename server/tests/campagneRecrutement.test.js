import { describe, it, expect, vi, beforeEach } from "vitest";

// Campagne e-mail de recrutement (19/12/2026) : présentation, relance unique à
// J+5, jamais deux fois à la même agence, désinscription définitive.
const envois = vi.hoisted(() => ({ appels: [], echecPour: new Set() }));
vi.mock("../services/communication/CommunicationService.js", () => ({
  sendViaEmail: vi.fn(async (args) => {
    envois.appels.push(args);
    return envois.echecPour.has(args.to) ? { sent: false, error: "refusé" } : { sent: true, messageId: "m" };
  }),
}));

const { envoyerLot, etatCampagne, desinscrire, jetonDesinscription, composerMessage, apercu, envoiQuotidien, changerEnvoiAuto, lireReglage } = await import("../services/campagneRecrutement.js");
const { adminCampagneEnvoyer, adminCampagneAuto, desinscriptionPublique } = await import("../controllers/partnerCrmController.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { default: EmailOptOut } = await import("../models/EmailOptOut.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { createUser } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const LOUEUR = "Location de voitures";
const fiche = (n, extra = {}) => PartnerCrm.create({
  entreprise: `Agence ${n}`, ville: "Marrakech", secteur: LOUEUR, pays: "MA",
  contactEmail: `agence${n}@exemple.ma`, statut: "LEAD", ...extra,
});

beforeEach(() => { envois.appels.length = 0; envois.echecPour.clear(); });

describe("Campagne e-mail de recrutement", () => {
  it("e-mail 1 : seuls les loueurs au statut Lead avec e-mail, priorité haute d'abord ; fiche passée « Contacté »", async () => {
    const admin = await createUser({ role: "admin" });
    await fiche(1, { priority: "low" });
    await fiche(2, { priority: "high" });
    await fiche(3, { contactEmail: null });                       // pas d'e-mail
    await fiche(4, { secteur: "Assurance" });                      // métier hors campagne
    await fiche(5, { statut: "INTERESSE" });                      // déjà en discussion

    expect((await etatCampagne()).pretsEnvoi1).toBe(2);
    const r = await envoyerLot({ etape: 1, taille: 10, adminId: admin._id, pauseMs: 0 });
    expect(r).toMatchObject({ envoyes: 2, echecs: [] });
    expect(envois.appels.map((a) => a.to)).toEqual(["agence2@exemple.ma", "agence1@exemple.ma"]);

    const a = envois.appels[0];
    expect(a.subject).toBe("Agence 2 : vos voitures visibles par les clients de Marrakech sur VIT AUTO");
    expect(a.replyTo).toBe("VIT AUTO <contact@vit-auto.com>");
    expect(a.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(a.headers["List-Unsubscribe"]).toMatch(/\/api\/partner-crm\/desinscription\?id=[a-f0-9]{24}&t=[a-f0-9]{32}>/);
    expect(a.html).toMatch(/\/desinscription\?id=/);
    expect(a.text).toMatch(/30 juin 2027/);

    const f2 = await PartnerCrm.findOne({ entreprise: "Agence 2" }).lean();
    expect(f2.statut).toBe("CONTACTE");
    expect(f2.campagne.envoi1At).toBeInstanceOf(Date);
    expect(f2.lastContactChannel).toBe("email");
    expect(f2.echanges.at(-1).resume).toMatch(/présentation/);
    expect(f2.statusHistory.at(-1)).toMatchObject({ statut: "CONTACTE" });

    // Un second lot ne réécrit à personne.
    const encore = await envoyerLot({ etape: 1, taille: 10, pauseMs: 0 });
    expect(encore.envoyes).toBe(0);
    expect(envois.appels).toHaveLength(2);
  });

  it("autres métiers : texte propre à chaque métier, métier tracé dans le journal d'envoi", async () => {
    await fiche(1, { secteur: "Pièces détachées", ville: "Casablanca" });
    await fiche(2, { secteur: "Chauffeur privé", ville: "Rabat" });
    await fiche(3, { secteur: "Loisirs", ville: "Agadir" });
    await fiche(4, { secteur: "Vente de véhicules", ville: "Tanger" });
    const etat = await etatCampagne();
    expect(etat.pretsEnvoi1).toBe(4);
    expect(etat.pretsParMetier).toMatchObject({ "Pièces détachées": 1, "Chauffeur privé": 1, Loisirs: 1, "Vente de véhicules": 1, "Location de voitures": 0 });

    await envoyerLot({ etape: 1, taille: 10, pauseMs: 0 });
    const parA = Object.fromEntries(envois.appels.map((a) => [a.to, a]));
    expect(parA["agence1@exemple.ma"].subject).toBe("Agence 1 : vendez vos pièces aux automobilistes de Casablanca sur VIT AUTO");
    expect(parA["agence2@exemple.ma"].subject).toBe("Agence 2 : recevez des réservations de chauffeur à Rabat avec VIT AUTO");
    expect(parA["agence3@exemple.ma"].subject).toBe("Agence 3 : faites réserver vos activités à Agadir sur VIT AUTO");
    expect(parA["agence4@exemple.ma"].subject).toBe("Agence 4 : des acheteurs qualifiés pour vos véhicules à Tanger");
    // Aucun texte de loueur ne fuit dans un autre métier.
    for (const a of envois.appels) expect(a.text).not.toMatch(/agences de location les mieux notées/);
    expect(parA["agence2@exemple.ma"].context).toMatchObject({ campagne: "recrutement", metier: "Chauffeur privé", etape: 1 });
  });

  it("taille du lot bornée à 50, et un envoi refusé rend la fiche à l'étape précédente", async () => {
    await fiche(1);
    await fiche(2);
    envois.echecPour.add("agence1@exemple.ma");
    const r = await envoyerLot({ etape: 1, taille: 500, pauseMs: 0 });
    expect(r.demandes).toBe(50);
    expect(r.envoyes).toBe(1);
    expect(r.echecs).toEqual([{ entreprise: "Agence 1", raison: "refusé" }]);
    const f1 = await PartnerCrm.findOne({ entreprise: "Agence 1" }).lean();
    expect(f1).toMatchObject({ statut: "LEAD", campagne: { envoi1At: null } });
  });

  it("relance : seulement après 5 jours, si la fiche est restée « Contacté », une seule fois", async () => {
    await fiche(1);
    await fiche(2);
    await envoyerLot({ etape: 1, taille: 10, pauseMs: 0 });
    await PartnerCrm.updateOne({ entreprise: "Agence 2" }, { statut: "INTERESSE" }); // a répondu

    expect((await envoyerLot({ etape: 2, pauseMs: 0 })).envoyes).toBe(0); // trop tôt
    const dans6j = new Date(Date.now() + 6 * 86400000);
    const etat = await etatCampagne({ maintenant: dans6j });
    expect(etat.relancesDues).toBe(1);

    envois.appels.length = 0;
    const r = await envoyerLot({ etape: 2, pauseMs: 0, maintenant: dans6j });
    expect(r.envoyes).toBe(1);
    expect(envois.appels[0]).toMatchObject({ to: "agence1@exemple.ma", subject: "Re : Agence 1 sur VIT AUTO" });
    expect((await envoyerLot({ etape: 2, pauseMs: 0, maintenant: dans6j })).envoyes).toBe(0);
    const f1 = await PartnerCrm.findOne({ entreprise: "Agence 1" }).lean();
    expect(f1.prochaineAction).toMatch(/Appeler/);
  });

  it("relance : une adresse refusée une seule fois par la campagne n'est pas relancée", async () => {
    await fiche(1);
    await fiche(2);
    await envoyerLot({ etape: 1, taille: 10, pauseMs: 0 });
    await CommunicationLog.create({ to: "agence2@exemple.ma", channel: "email", template: "crm_recrutement_1", status: "bounced" });
    const dans6j = new Date(Date.now() + 6 * 86400000);
    envois.appels.length = 0;
    expect((await envoyerLot({ etape: 2, pauseMs: 0, maintenant: dans6j })).envoyes).toBe(1);
    expect(envois.appels.map((a) => a.to)).toEqual(["agence1@exemple.ma"]);
  });

  it("désinscription : jeton exigé, fiche abandonnée avec motif, adresse exclue même après réimport", async () => {
    const f = await fiche(1);
    const id = String(f._id);

    const faux = mockReqRes({ query: { id, t: "0".repeat(32) } });
    await desinscriptionPublique(faux.req, faux.res);
    expect(faux.res.statusCode).toBe(400);

    const bon = mockReqRes({ query: { id, t: jetonDesinscription(id) } });
    await desinscriptionPublique(bon.req, bon.res);
    expect(bon.res.body).toEqual({ ok: true, deja: false });
    expect(await desinscrire(id, jetonDesinscription(id))).toEqual({ deja: true });

    const apres = await PartnerCrm.findById(id).lean();
    expect(apres.statut).toBe("ABANDONNE");
    expect(apres.motifAbandon).toMatch(/ne plus être contacté/);
    expect(await EmailOptOut.countDocuments({ email: "agence1@exemple.ma" })).toBe(1);

    // Fiche supprimée puis réimportée : l'adresse reste exclue.
    await PartnerCrm.deleteMany({});
    await fiche(1);
    expect((await envoyerLot({ etape: 1, pauseMs: 0 })).envoyes).toBe(0);
    expect(await apercu(1)).toBeNull();
  });

  it("noms échappés dans le HTML, contrôleur : étape inconnue ramenée à 1", async () => {
    const m = composerMessage({ _id: "a".repeat(24), entreprise: "<b>Pirate</b>", ville: null }, 1);
    expect(m.html).not.toMatch(/<b>Pirate<\/b>/);
    expect(m.html).toMatch(/&lt;b&gt;Pirate/);
    expect(m.sujet).toMatch(/votre ville/);

    const admin = await createUser({ role: "admin" });
    await fiche(1);
    const { req, res } = mockReqRes({ user: admin, body: { etape: 7, taille: 1 } });
    await adminCampagneEnvoyer(req, res);
    expect(res.body).toMatchObject({ etape: 1, envoyes: 1 });
  });

  it("mesure des clics : lien UTM par métier et étape, redirigé par le suivi avec l'identifiant du journal", async () => {
    await fiche(1, { secteur: "Pièces détachées" });
    expect((await envoyerLot({ etape: 1, pauseMs: 0 })).envoyes).toBe(1);
    const [envoi] = envois.appels;
    expect(envoi.trackingId).toMatch(/^[0-9a-f-]{36}$/);
    const utm = "utm_source=email&utm_medium=prospection&utm_campaign=recrutement-pieces-detachees&utm_content=etape1";
    // HTML : le lien passe par la redirection de suivi, avec la bonne cible.
    const href = envoi.html.match(/href="([^"]*track\/click[^"]*)"/)?.[1]?.replace(/&amp;/g, "&");
    expect(href).toContain(`/api/comm/track/click/${envoi.trackingId}?url=`);
    expect(decodeURIComponent(href.split("?url=")[1])).toBe(`https://vit-auto.com/partenaires?${utm}`);
    // Texte affiché et version texte inchangés (lien simple, sans suivi).
    expect(envoi.html).toMatch(/>vit-auto\.com\/partenaires<\/a>/);
    expect(envoi.text).toContain("https://vit-auto.com/partenaires\n");
    expect(envoi.text).not.toMatch(/track\/click|utm_/);

    // Sans identifiant (aperçu, admin) : lien UTM direct, jamais de redirection.
    const m = composerMessage({ _id: "a".repeat(24), entreprise: "X", secteur: "Location de voitures" }, 2);
    expect(m.html).not.toContain("track/click");
    expect(m.html.replace(/&amp;/g, "&")).toContain("utm_campaign=recrutement-location-de-voitures&utm_content=etape2");
  });

  it("envoi automatique : 40 par jour max, une seule fois, jamais le dimanche ni avant 10 h", async () => {
    for (let i = 1; i <= 45; i += 1) await fiche(i);
    const lundi9h = new Date("2026-12-21T09:00:00Z");
    const lundi10h = new Date("2026-12-21T10:05:00Z");
    const dimanche = new Date("2026-12-20T11:00:00Z");
    expect(await envoiQuotidien(dimanche, { pauseMs: 0 })).toMatchObject({ fait: false, raison: "dimanche" });
    expect(await envoiQuotidien(lundi9h, { pauseMs: 0 })).toMatchObject({ fait: false, raison: "trop tôt" });
    expect(await envoiQuotidien(lundi10h, { pauseMs: 0 })).toMatchObject({ fait: true, presentations: 40, relances: 0 });
    expect(envois.appels).toHaveLength(40);
    expect(await envoiQuotidien(new Date("2026-12-21T15:00:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false });
    expect(envois.appels).toHaveLength(40);
    expect((await lireReglage()).dernierPassage).toMatchObject({ presentations: 40 });
  });

  it("envoi automatique interrompu (redémarrage du serveur en plein lot) : le passage suivant complète jusqu'au quota", async () => {
    for (let i = 1; i <= 50; i += 1) await fiche(i);
    // Le 22/12 : 14 e-mails partis, puis le serveur s'arrête — passage marqué, bilan jamais écrit.
    await envoyerLot({ etape: 1, taille: 14, pauseMs: 0 });
    const { default: CampagneReglage } = await import("../models/CampagneReglage.js");
    await CampagneReglage.updateOne({ _id: "recrutement" }, { $set: { "dernierPassage.date": new Date("2026-12-21T10:13:00Z"), "dernierPassage.presentations": 0 } }, { upsert: true });
    envois.appels.length = 0;

    expect(await envoiQuotidien(new Date("2026-12-21T10:43:00Z"), { pauseMs: 0 })).toMatchObject({ fait: true, presentations: 26 });
    expect(envois.appels).toHaveLength(26);
    expect(new Set(envois.appels.map((a) => a.to)).size).toBe(26);
    expect((await lireReglage()).dernierPassage).toMatchObject({ presentations: 40 });
    // Quota atteint : plus rien jusqu'au lendemain.
    expect(await envoiQuotidien(new Date("2026-12-21T11:13:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false, raison: "déjà fait aujourd'hui" });
    expect(envois.appels).toHaveLength(26);
  });

  it("envoi automatique : un envoi refusé par le fournisseur est retenté au passage suivant", async () => {
    for (let i = 1; i <= 3; i += 1) await fiche(i);
    await changerEnvoiAuto({ parJour: 10 });
    envois.echecPour.add("agence2@exemple.ma");
    expect(await envoiQuotidien(new Date("2026-12-21T10:30:00Z"), { pauseMs: 0 })).toMatchObject({ fait: true, presentations: 2, echecs: 1 });
    envois.echecPour.clear();
    expect(await envoiQuotidien(new Date("2026-12-21T11:00:00Z"), { pauseMs: 0 })).toMatchObject({ fait: true, presentations: 1 });
    expect(envois.appels.filter((a) => a.to === "agence2@exemple.ma")).toHaveLength(2);
  });

  it("envoi automatique : relances dues d'abord, puis présentations jusqu'au quota", async () => {
    for (let i = 1; i <= 3; i += 1) await fiche(i);
    await envoyerLot({ etape: 1, taille: 3, pauseMs: 0, maintenant: new Date("2026-12-14T10:00:00Z") });
    await PartnerCrm.updateMany({}, { "campagne.envoi1At": new Date("2026-12-14T10:00:00Z") });
    for (let i = 4; i <= 50; i += 1) await fiche(i);
    envois.appels.length = 0;
    const r = await envoiQuotidien(new Date("2026-12-21T10:30:00Z"), { pauseMs: 0 });
    expect(r).toMatchObject({ fait: true, relances: 3, presentations: 37 });
    expect(envois.appels.slice(0, 3).every((a) => a.subject.startsWith("Re :"))).toBe(true);
  });

  it("envoi automatique : en pause rien ne part ; 2 plaintes « indésirable » en 7 jours le suspendent", async () => {
    await fiche(1);
    await changerEnvoiAuto({ actif: false });
    expect(await envoiQuotidien(new Date("2026-12-21T10:30:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false, raison: "en pause" });
    await changerEnvoiAuto({ actif: true });
    await CommunicationLog.create([
      { to: "a@x.ma", channel: "email", template: "crm_recrutement_1", status: "complained", createdAt: new Date("2026-12-19T10:00:00Z") },
      { to: "b@x.ma", channel: "email", template: "crm_recrutement_1", status: "complained", createdAt: new Date("2026-12-20T10:00:00Z") },
    ]);
    expect(await envoiQuotidien(new Date("2026-12-21T10:30:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false, raison: "plaintes" });
    const reglage = await lireReglage();
    expect(reglage.actif).toBe(false);
    expect(reglage.motifPause).toMatch(/indésirables/);
    expect(envois.appels).toHaveLength(0);
  });

  it("volume par jour réglable depuis l'admin (10 à 50), valeur hors liste refusée", async () => {
    const admin = await createUser({ role: "admin" });
    expect((await lireReglage()).parJour).toBe(40);
    let { req, res } = mockReqRes({ user: admin, body: { parJour: 20 } });
    await adminCampagneAuto(req, res);
    expect(res.body).toMatchObject({ parJour: 20, actif: true });
    ({ req, res } = mockReqRes({ user: admin, body: { parJour: 500 } }));
    await adminCampagneAuto(req, res);
    expect(res.statusCode).toBe(400);
    ({ req, res } = mockReqRes({ user: admin, body: {} }));
    await adminCampagneAuto(req, res);
    expect(res.statusCode).toBe(400);
    // Pause seule : le volume choisi est conservé.
    ({ req, res } = mockReqRes({ user: admin, body: { actif: false } }));
    await adminCampagneAuto(req, res);
    expect(res.body).toMatchObject({ parJour: 20, actif: false });

    for (let i = 1; i <= 25; i += 1) await fiche(i);
    await changerEnvoiAuto({ actif: true });
    expect(await envoiQuotidien(new Date("2026-12-21T10:30:00Z"), { pauseMs: 0 })).toMatchObject({ fait: true, presentations: 20 });
  });
});
