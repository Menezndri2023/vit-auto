import { describe, it, expect, vi, beforeEach } from "vitest";

// Campagnes e-mail créées dans l'admin (CRM lot 4, 20/12/2026) : cible et
// textes propres, brouillon avant activation, une fiche = une campagne,
// relance par la seule campagne qui a écrit, plafond quotidien commun.
const envois = vi.hoisted(() => ({ appels: [] }));
vi.mock("../services/communication/CommunicationService.js", () => ({
  sendViaEmail: vi.fn(async (args) => { envois.appels.push(args); return { sent: true, messageId: "m" }; }),
}));

const {
  creerCampagne, modifierCampagne, changerStatut, envoyerLotCampagne, listerCampagnes, apercuBrouillon,
  envoyerTest, passageQuotidien, optionsCible, modele, validerCampagne,
} = await import("../services/campagnesProspection.js");
const { composerPersonnalise, envoyerLot, etatCampagne, changerEnvoiAuto, composerMessage, modeleTextes } = await import("../services/campagneRecrutement.js");
const { adminCampagnesCreer, adminCampagnesEnvoyer } = await import("../controllers/partnerCrmController.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { createUser } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const GARAGE = "Garage";
const fiche = (n, extra = {}) => PartnerCrm.create({
  entreprise: `Garage ${n}`, ville: "Tanger", secteur: GARAGE, pays: "MA",
  contactEmail: `garage${n}@exemple.ma`, statut: "LEAD", ...extra,
});
const TEXTES = {
  sujet1: "{entreprise} sur VIT AUTO à {ville}",
  corps1: "Bonjour,\n\n**{entreprise}**, nous lançons VIT AUTO à {ville}.\n\nVos avantages :\n- Une vitrine\n- Des demandes directes\n\nInscription : {lien}\n\nL'équipe VIT AUTO",
  sujet2: "Re : {entreprise}",
  corps2: "Bonjour,\n\nJe me permets de revenir vers vous : {lien}",
};
const nouvelle = (extra = {}) => creerCampagne({ nom: "Garages de Tanger", cible: { secteurs: [GARAGE], villes: ["tanger"] }, textes: TEXTES, parJour: 20, ...extra });

beforeEach(async () => {
  envois.appels.length = 0;
  await changerEnvoiAuto({ actif: true, parJour: 40 });
});

describe("Textes modifiables", () => {
  it("variables, gras, liste, échappement HTML ; pied de désinscription toujours présent", () => {
    const f = { _id: "a".repeat(24), entreprise: "Atlas <Auto>", ville: "Tanger" };
    const { sujet, html, texte } = composerPersonnalise(TEXTES, f, 1);
    expect(sujet).toBe("Atlas <Auto> sur VIT AUTO à Tanger");
    expect(html).toContain("<strong>Atlas &lt;Auto&gt;</strong>, nous lançons VIT AUTO à Tanger.");
    expect(html).toContain("<p style=\"margin:0 0 14px;line-height:1.55\">Vos avantages :</p><ul style=\"margin:0 0 14px;padding-left:20px;line-height:1.55\">\n<li>Une vitrine</li>\n<li>Des demandes directes</li>\n</ul>");
    expect(html).toMatch(/Inscription : <a href="https:\/\/[^"]+\/partenaires"/);
    expect(html).toMatch(/\/desinscription\?id=a{24}&t=[a-f0-9]{32}/);
    expect(html).not.toContain("<Auto>");
    expect(texte).toContain("Atlas <Auto>, nous lançons"); // texte brut : ni ** ni échappement
    expect(texte).toMatch(/Pour ne plus recevoir nos messages, répondez « STOP » ou rendez-vous sur : .+\/desinscription\?id=a{24}/);
  });

  it("modèle repris d'un métier validé : mêmes phrases que l'e-mail réel", () => {
    const m = modeleTextes("Location de voitures");
    const f = { _id: "b".repeat(24), entreprise: "Atlas", ville: "Agadir", secteur: "Location de voitures" };
    const perso = composerPersonnalise(m, f, 1);
    const reel = composerMessage(f, 1);
    expect(perso.sujet).toBe(reel.sujet);
    expect(perso.texte).toBe(reel.texte);
    expect(composerPersonnalise(m, f, 2).texte).toBe(composerMessage(f, 2).texte);
    expect(() => modele("Assurance")).toThrow(/Aucun texte validé/);
  });

  it("validation : cible obligatoire, variable inconnue, relance à moitié remplie", () => {
    expect(() => validerCampagne({ nom: "X1", cible: {}, textes: TEXTES })).toThrow(/au moins un métier/);
    expect(() => validerCampagne({ nom: "X1", cible: { pays: ["ma"] }, textes: { ...TEXTES, corps1: "Bonjour {nom}" } })).toThrow(/Variable inconnue : \{nom\}/);
    expect(() => validerCampagne({ nom: "X1", cible: { pays: ["ma"] }, textes: { ...TEXTES, corps2: "" } })).toThrow(/Relance/);
    expect(validerCampagne({ nom: "X1", cible: { pays: ["ma"] }, textes: TEXTES }).cible.pays).toEqual(["MA"]);
  });
});

describe("Cycle d'une campagne", () => {
  it("brouillon : aucun envoi ; activée : cible respectée, fiche marquée, suivi par campagne", async () => {
    const admin = await createUser({ role: "admin" });
    await fiche(1);
    await fiche(2, { ville: "TANGER" });                       // ville sans tenir compte de la casse
    await fiche(3, { ville: "Rabat" });                        // hors cible
    await fiche(4, { secteur: "Location de voitures" });       // métier hors cible
    const c = await nouvelle();
    expect(c.statut).toBe("brouillon");
    await expect(envoyerLotCampagne(c._id, { etape: 1, pauseMs: 0 })).rejects.toMatchObject({ status: 409 });

    const a = await apercuBrouillon({ cible: c.cible, textes: c.textes });
    expect(a).toMatchObject({ disponibles: 2 });
    expect(a.sujet).toMatch(/^Garage [12] sur VIT AUTO à Tanger$/i);
    expect(envois.appels).toHaveLength(0);

    await changerStatut(c._id, "active", admin._id);
    const r = await envoyerLotCampagne(c._id, { etape: 1, taille: 10, adminId: admin._id, pauseMs: 0 });
    expect(r).toMatchObject({ envoyes: 2, echecs: [] });
    expect(envois.appels.map((x) => x.template)).toEqual(["crm_prospection_1", "crm_prospection_1"]);
    expect(envois.appels[0].context).toMatchObject({ campagne: String(c._id), metier: GARAGE, etape: 1 });
    expect(envois.appels[0].headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

    const f1 = await PartnerCrm.findOne({ entreprise: "Garage 1" }).lean();
    expect(f1.campagne.code).toBe(String(c._id));
    expect(f1.statut).toBe("CONTACTE");
    expect(f1.prochaineAction).toBe("Relance e-mail si pas de réponse");
    expect(f1.echanges.at(-1).resume).toBe("E-mail de présentation envoyé (campagne « Garages de Tanger »).");

    // Le recrutement ne compte pas ces fiches comme les siennes.
    expect((await etatCampagne()).envoyes1).toBe(0);

    await CommunicationLog.create({ to: "garage1@exemple.ma", channel: "email", template: "crm_prospection_1", status: "delivered", openedAt: new Date(), context: { campagne: String(c._id) } });
    await PartnerCrm.updateOne({ _id: f1._id }, { statut: "INTERESSE" });
    const liste = await listerCampagnes();
    const suivi = liste.campagnes.find((x) => x._id === String(c._id));
    expect(suivi.stats).toMatchObject({ envoyes1: 2, envoyes2: 0, reponses: 1, remis: 1, ouverts: 1 });
    expect(suivi.pretsEnvoi1).toBe(0);
    expect(liste.recrutement.stats.envoyes1).toBe(0);
  });

  it("relance : seulement par la campagne qui a écrit, après son délai ; jamais par le recrutement", async () => {
    await fiche(1, { secteur: "Location de voitures", ville: "Tanger" });
    const c = await nouvelle({ cible: { secteurs: ["Location de voitures"] }, delaiRelanceJours: 3 });
    await changerStatut(c._id, "active");
    const lundi = new Date("2026-12-21T10:00:00Z");
    await envoyerLotCampagne(c._id, { etape: 1, pauseMs: 0 });
    await PartnerCrm.updateMany({}, { "campagne.envoi1At": lundi });

    const jeudi = new Date("2026-12-24T11:00:00Z");
    // Le recrutement (même métier) ne relance pas une fiche d'une autre campagne.
    expect((await envoyerLot({ etape: 2, pauseMs: 0, maintenant: jeudi })).envoyes).toBe(0);
    expect((await envoyerLot({ etape: 1, pauseMs: 0, maintenant: jeudi })).envoyes).toBe(0);
    // Délai de la campagne (3 jours) : rien le mercredi, la relance le jeudi.
    const { descripteur } = await import("../services/campagnesProspection.js");
    expect((await envoyerLot({ etape: 2, pauseMs: 0, campagne: descripteur(c), maintenant: new Date("2026-12-23T11:00:00Z") })).envoyes).toBe(0);
    expect((await envoyerLot({ etape: 2, pauseMs: 0, campagne: descripteur(c), maintenant: jeudi })).envoyes).toBe(1);
    expect(envois.appels.at(-1)).toMatchObject({ template: "crm_prospection_2", subject: "Re : Garage 1" });
  });

  it("sans relance : la suite revient à l'équipe (appel), et l'étape 2 est refusée", async () => {
    await fiche(1);
    const c = await nouvelle({ textes: { ...TEXTES, sujet2: "", corps2: "" } });
    await changerStatut(c._id, "active");
    await envoyerLotCampagne(c._id, { etape: 1, pauseMs: 0 });
    expect((await PartnerCrm.findOne({}).lean()).prochaineAction).toBe("Appeler (pas de réponse à l'e-mail)");
    await expect(envoyerLotCampagne(c._id, { etape: 2, pauseMs: 0 })).rejects.toMatchObject({ status: 400 });
  });

  it("plafond commun de 100 e-mails par jour, recrutement compris ; terminée = définitif", async () => {
    const a = await nouvelle({ parJour: 50 });
    const b = await nouvelle({ nom: "Autre", parJour: 20 });
    await changerStatut(a._id, "active");                                           // 40 + 50
    await expect(changerStatut(b._id, "active")).rejects.toMatchObject({ status: 409 }); // 40 + 50 + 20
    await changerEnvoiAuto({ actif: false });
    await changerStatut(b._id, "active");                                           // 50 + 20
    await expect(modifierCampagne(b._id, { parJour: 50 })).resolves.toMatchObject({ parJour: 50 });
    await changerStatut(a._id, "terminee");
    await expect(changerStatut(a._id, "active")).rejects.toMatchObject({ status: 409 });
    await expect(modifierCampagne(a._id, { nom: "Nouveau nom" })).rejects.toMatchObject({ status: 409 });
  });

  it("envoi automatique : une fois par jour et par campagne, pas le dimanche, pause générale sur plaintes", async () => {
    for (let i = 1; i <= 25; i += 1) await fiche(i);
    const c = await nouvelle({ parJour: 20 });
    await changerStatut(c._id, "active");
    expect(await passageQuotidien(new Date("2026-12-20T11:00:00Z"), { pauseMs: 0 })).toEqual([]); // dimanche
    expect(await passageQuotidien(new Date("2026-12-21T09:00:00Z"), { pauseMs: 0 })).toEqual([]); // avant 10 h
    const [b] = await passageQuotidien(new Date("2026-12-21T10:05:00Z"), { pauseMs: 0 });
    expect(b).toMatchObject({ fait: true, presentations: 20, relances: 0 });
    const [encore] = await passageQuotidien(new Date("2026-12-21T16:00:00Z"), { pauseMs: 0 });
    expect(encore).toMatchObject({ fait: false });
    expect(envois.appels).toHaveLength(20);

    await CommunicationLog.create([
      { to: "a@x.ma", channel: "email", template: "crm_prospection_1", status: "complained", createdAt: new Date("2026-12-21T12:00:00Z") },
      { to: "b@x.ma", channel: "email", template: "crm_recrutement_1", status: "complained", createdAt: new Date("2026-12-21T13:00:00Z") },
    ]);
    const [p] = await passageQuotidien(new Date("2026-12-22T10:05:00Z"), { pauseMs: 0 });
    expect(p).toMatchObject({ fait: false, raison: "plaintes" });
    const [apres] = (await listerCampagnes()).campagnes;
    expect(apres.statut).toBe("pause");
    expect(apres.motifPause).toMatch(/indésirables/);
    expect(envois.appels).toHaveLength(20);
  });

  it("passage interrompu en plein lot (redémarrage) : le suivant complète jusqu'au quota, sans doublon", async () => {
    for (let i = 1; i <= 25; i += 1) await fiche(i);
    const c = await nouvelle({ parJour: 20 });
    await changerStatut(c._id, "active");
    await envoyerLotCampagne(c._id, { etape: 1, taille: 7, pauseMs: 0 }); // 7 partis, puis arrêt
    envois.appels.length = 0;
    const [b] = await passageQuotidien(new Date("2026-12-21T10:35:00Z"), { pauseMs: 0 });
    expect(b).toMatchObject({ fait: true, presentations: 13 });
    const [encore] = await passageQuotidien(new Date("2026-12-21T11:05:00Z"), { pauseMs: 0 });
    expect(encore).toMatchObject({ fait: false, raison: "déjà fait aujourd'hui" });
    expect(envois.appels).toHaveLength(13);
    expect(await PartnerCrm.countDocuments({ "campagne.code": String(c._id), "campagne.envoi1At": { $ne: null } })).toBe(20);
  });

  it("e-mail de test : à l'administrateur seul, sans toucher aux fiches ; options de cible", async () => {
    const admin = await createUser({ role: "admin", email: "admin-test@vit-auto.com" });
    await fiche(1);
    const r = await envoyerTest({ cible: { secteurs: [GARAGE] }, textes: TEXTES }, admin._id);
    expect(r.envoyeA).toBe("admin-test@vit-auto.com");
    expect(envois.appels[0]).toMatchObject({ to: "admin-test@vit-auto.com", subject: "[TEST] Garage 1 sur VIT AUTO à Tanger", template: "crm_prospection_test" });
    expect(envois.appels[0].html).toContain("id=000000000000000000000000"); // lien de désinscription neutre
    expect((await PartnerCrm.findOne({}).lean()).statut).toBe("LEAD");

    const o = await optionsCible();
    expect(o.secteurs).toEqual([{ valeur: GARAGE, n: 1 }]);
    expect(o.villes).toEqual([{ valeur: "Tanger", n: 1 }]);
    expect(o.modeles).toContain("Location de voitures");
  });

  it("routes : erreurs métier renvoyées avec leur code", async () => {
    const admin = await createUser({ role: "admin" });
    let { req, res } = mockReqRes({ user: admin, body: { nom: "Sans cible", cible: {}, textes: TEXTES } });
    await adminCampagnesCreer(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/au moins un métier/);

    const c = await nouvelle();
    ({ req, res } = mockReqRes({ user: admin, params: { id: String(c._id) }, body: { etape: 1, taille: 5 } }));
    await adminCampagnesEnvoyer(req, res);
    expect(res.statusCode).toBe(409); // brouillon
  });
});
