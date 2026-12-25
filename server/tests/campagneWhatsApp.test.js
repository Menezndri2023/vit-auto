import { describe, it, expect, vi, beforeEach } from "vitest";

// Campagne WhatsApp de recrutement (20/12/2026) : envoi automatique depuis le
// numéro RÉSERVÉ à la prospection, prospects sans e-mail avec un mobile, un
// message chacun ; réponses vers le CRM, « STOP » désinscrit ; pauses de sécurité.
const envois = vi.hoisted(() => ({ appels: [], reponse: null }));
vi.mock("../services/communication/CommunicationService.js", () => ({
  sendViaWhatsApp: vi.fn(async (args) => {
    envois.appels.push(args);
    return envois.reponse ? envois.reponse(args) : { sent: true, provider: "whatsapp_api", messageId: `wamid.${envois.appels.length}` };
  }),
}));

const {
  etatWhatsApp, reglerWhatsApp, envoyerLotWhatsApp, envoiQuotidienWhatsApp, reponseProspect, majStatutsWhatsApp, estMobile, repondreWhatsApp, estRepondeurWhatsApp, cloreTachesRepondeurs, ACTION_ROBOT,
} = await import("../services/campagneWhatsApp.js");
const { receiveWebhook, adminReply } = await import("../controllers/whatsappController.js");
const { default: WhatsAppConversation } = await import("../models/WhatsAppConversation.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const MODELE = { nom: "vit_recrutement_partenaire", langue: "fr", texte: "Bonjour {{1}}, les clients de {{2}} cherchent des partenaires sur VIT AUTO. Répondez STOP pour ne plus recevoir de messages." };
const fiche = (n, extra = {}) => PartnerCrm.create({
  entreprise: `Agence ${n}`, ville: "Agadir", secteur: "Location de voitures", pays: "MA",
  contactTel: `06 12 34 56 ${String(n).padStart(2, "0")}`, contactEmail: null, statut: "LEAD", ...extra,
});

beforeEach(() => {
  envois.appels.length = 0;
  envois.reponse = null;
  process.env.WHATSAPP_TOKEN = "jeton-test";
  process.env.WHATSAPP_PROSPECTION_PHONE_ID = "PHONE_PROSPECTION";
  process.env.WHATSAPP_PHONE_ID = "PHONE_PRINCIPAL";
  delete process.env.WHATSAPP_APP_SECRET;
});

describe("Campagne WhatsApp — réglage", () => {
  it("désactivée par défaut ; activation refusée sans numéro dédié ou sans modèle", async () => {
    expect(await etatWhatsApp()).toMatchObject({ actif: false, configure: true, prets: 0 });
    await expect(reglerWhatsApp({ actif: true })).rejects.toMatchObject({ status: 409 }); // pas de modèle
    await expect(reglerWhatsApp({ modele: { ...MODELE, nom: "Nom Avec Espaces" } })).rejects.toThrow(/Nom du modèle/);
    await expect(reglerWhatsApp({ modele: { ...MODELE, texte: "Bonjour" } })).rejects.toThrow(/\{\{1\}\}/);
    await reglerWhatsApp({ modele: MODELE });
    delete process.env.WHATSAPP_PROSPECTION_PHONE_ID;
    await expect(reglerWhatsApp({ actif: true })).rejects.toThrow(/non configuré/);
    process.env.WHATSAPP_PROSPECTION_PHONE_ID = "PHONE_PROSPECTION";
    expect(await reglerWhatsApp({ actif: true, parJour: 10 })).toMatchObject({ actif: true, parJour: 10 });
  });

  it("mobile marocain seulement", () => {
    expect(estMobile("06 12 34 56 78")).toBe(true);
    expect(estMobile("+212 7 12 34 56 78")).toBe(true);
    expect(estMobile("05 28 12 34 56")).toBe(false); // fixe
    expect(estMobile("06 12 34 56 78", "FR")).toBe(false);
  });
});

describe("Campagne WhatsApp — envoi", () => {
  it("cible : sans e-mail, mobile, jamais contacté ; envoi par le numéro DÉDIÉ ; fiche passée « Contacté »", async () => {
    await fiche(1, { priority: "low" });
    await fiche(2, { priority: "high" });
    await fiche(3, { contactEmail: "agence3@exemple.ma" });       // reçoit l'e-mail
    await fiche(4, { contactTel: "05 28 00 00 04" });              // fixe
    await fiche(5, { "campagne.envoi1At": new Date() });           // déjà contacté par e-mail
    await fiche(6, { secteur: "Assurance" });                      // hors métiers
    await reglerWhatsApp({ modele: MODELE });
    expect((await etatWhatsApp()).prets).toBe(2);

    const r = await envoyerLotWhatsApp({ taille: 10, pauseMs: 0 });
    expect(r).toMatchObject({ envoyes: 2, echecs: [] });
    expect(envois.appels.map((a) => a.to)).toEqual(["06 12 34 56 02", "06 12 34 56 01"]);
    const a = envois.appels[0];
    expect(a.phoneId).toBe("PHONE_PROSPECTION"); // jamais le numéro principal
    expect(a).toMatchObject({ template: "vit_recrutement_partenaire", language: "fr", pays: "MA" });
    expect(a.components[0].parameters.map((p) => p.text)).toEqual(["Agence 2", "Agadir"]);

    const f2 = await PartnerCrm.findOne({ entreprise: "Agence 2" }).lean();
    expect(f2).toMatchObject({ statut: "CONTACTE", lastContactChannel: "whatsapp", prochaineAction: "Appeler (pas de réponse au WhatsApp)" });
    expect(f2.campagne.whatsappAt).toBeInstanceOf(Date);
    expect((await envoyerLotWhatsApp({ pauseMs: 0 })).envoyes).toBe(0); // jamais deux fois
  });

  it("numéro absent de WhatsApp : noté, plus retenté ; erreur de qualité Meta : arrêt et suspension", async () => {
    await fiche(1); await fiche(2); await fiche(3);
    await reglerWhatsApp({ modele: MODELE });
    await reglerWhatsApp({ actif: true });
    envois.reponse = (args) => (args.to.endsWith("01") ? { sent: false, error: "not on WhatsApp", code: 131026 }
      : { sent: false, error: "spam rate limit", code: 131048 });
    const r = await envoyerLotWhatsApp({ taille: 10, pauseMs: 0 });
    expect(r.suspendue).toBe(true);
    expect(envois.appels).toHaveLength(2); // arrêt dès l'erreur de qualité
    const f1 = await PartnerCrm.findOne({ entreprise: "Agence 1" }).lean();
    expect(f1.campagne.whatsappEchec).toBe("numéro absent de WhatsApp");
    expect(f1.canalConseille).toBe("phone");
    const etat = await etatWhatsApp();
    expect(etat.actif).toBe(false);
    expect(etat.motifPause).toMatch(/131048/);
    expect(etat.prets).toBe(2); // la fiche 2 est rendue, la fiche 1 écartée
  });

  it("envoi automatique : une fois par jour, pas le dimanche, entre 11 h et 18 h ; pause à 5 STOP en 7 jours", async () => {
    for (let i = 1; i <= 15; i += 1) await fiche(i);
    await reglerWhatsApp({ modele: MODELE });
    await reglerWhatsApp({ actif: true, parJour: 10 });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-20T12:00:00Z"), { pauseMs: 0 })).toMatchObject({ raison: "dimanche" });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T10:30:00Z"), { pauseMs: 0 })).toMatchObject({ raison: "trop tôt" });
    // Plage 11 h – 18 h (22/12/2026) : activée le soir, la campagne attend le lendemain.
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T18:05:00Z"), { pauseMs: 0 })).toMatchObject({ raison: "trop tard" });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T21:00:00Z"), { pauseMs: 0 })).toMatchObject({ raison: "trop tard" });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T11:05:00Z"), { pauseMs: 0 })).toMatchObject({ fait: true, envoyes: 10 });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T15:00:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false });

    await CommunicationLog.create(Array.from({ length: 5 }, (_, i) => ({ to: `2126000000${i}`, channel: "whatsapp", template: "crm_whatsapp_stop", status: "delivered", createdAt: new Date("2026-12-21T16:00:00Z") })));
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-22T11:05:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false, raison: "stops" });
    expect((await etatWhatsApp()).actif).toBe(false);
    expect(envois.appels).toHaveLength(10);
  });

  it("envoi automatique interrompu en plein lot : le passage suivant complète jusqu'au quota, sans doublon", async () => {
    for (let i = 1; i <= 15; i += 1) await fiche(i);
    await reglerWhatsApp({ modele: MODELE });
    await reglerWhatsApp({ actif: true, parJour: 10 });
    await envoyerLotWhatsApp({ taille: 4, pauseMs: 0 }); // 4 partis, puis redémarrage
    const { default: CampagneReglage } = await import("../models/CampagneReglage.js");
    await CampagneReglage.updateMany({ "dernierPassage.date": { $exists: true } }, { $set: { "dernierPassage.date": new Date("2026-12-21T11:05:00Z") } });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T11:35:00Z"), { pauseMs: 0 })).toMatchObject({ fait: true, envoyes: 6 });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T12:05:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false, raison: "déjà fait aujourd'hui" });
    expect(envois.appels).toHaveLength(10);
    expect(new Set(envois.appels.map((a) => JSON.stringify(a.to ?? a))).size).toBe(10);
  });
});

describe("Campagne WhatsApp — réponses et statuts", () => {
  it("réponse : échange + tâche du jour ; « intéressé » → Intéressé ; STOP → désinscrit et abandonné", async () => {
    await fiche(1); await fiche(2);
    await reglerWhatsApp({ modele: MODELE });
    await envoyerLotWhatsApp({ pauseMs: 0 });

    expect(await reponseProspect({ de: "212612345601", bouton: "Je suis intéressé" })).toMatchObject({ traite: true, interesse: true });
    const f1 = await PartnerCrm.findOne({ entreprise: "Agence 1" }).lean();
    expect(f1).toMatchObject({ statut: "INTERESSE", prochaineAction: "Répondre au message WhatsApp", priority: "high" });
    expect(f1.echanges.at(-1).resume).toBe("Réponse WhatsApp du prospect : « Je suis intéressé »");

    expect(await reponseProspect({ de: "212612345602", texte: "Stop" })).toMatchObject({ traite: true, stop: true });
    const f2 = await PartnerCrm.findOne({ entreprise: "Agence 2" }).lean();
    expect(f2.statut).toBe("ABANDONNE");
    expect(f2.campagne.desinscritAt).toBeInstanceOf(Date);
    expect(await reponseProspect({ de: "212699999999", texte: "Bonjour" })).toEqual({ traite: false }); // inconnu

    const etat = await etatWhatsApp();
    expect(etat.stats).toMatchObject({ envoyes: 2, reponses: 1, stops: 1 });
  });

  it("webhook : réponse sur le numéro dédié → CRM, sans robot ni réponse ; statuts remis / lu", async () => {
    await fiche(1);
    await reglerWhatsApp({ modele: MODELE });
    await envoyerLotWhatsApp({ pauseMs: 0 });
    await CommunicationLog.create({ to: "212612345601", channel: "whatsapp", template: "vit_recrutement_partenaire", status: "sent", messageId: "wamid.X", context: { campagne: "whatsapp", modele: "crm_whatsapp_1" } });

    const corps = (value) => Buffer.from(JSON.stringify({ entry: [{ changes: [{ value }] }] }));
    let { req, res } = mockReqRes({});
    req.body = corps({ metadata: { phone_number_id: "PHONE_PROSPECTION" }, messages: [{ from: "212612345601", type: "text", text: { body: "Oui, rappelez-moi" } }] });
    await receiveWebhook(req, res);
    await vi.waitFor(async () => expect((await PartnerCrm.findOne({}).lean()).prochaineAction).toBe("Répondre au message WhatsApp"));
    expect(envois.appels).toHaveLength(1); // aucune réponse automatique envoyée

    await majStatutsWhatsApp([{ id: "wamid.X", status: "delivered", timestamp: "1766314800" }, { id: "wamid.X", status: "read", timestamp: "1766315000" }]);
    const log = await CommunicationLog.findOne({ messageId: "wamid.X" }).lean();
    expect(log.status).toBe("delivered");
    expect(log.openedAt).toBeInstanceOf(Date);
  });

  it("message vocal : signalé sans texte, n'est pas pris pour un STOP", async () => {
    await fiche(1);
    await reglerWhatsApp({ modele: MODELE });
    await envoyerLotWhatsApp({ pauseMs: 0 });
    expect(await reponseProspect({ de: "212612345601", type: "audio" })).toMatchObject({ traite: true, stop: false });
    const f = await PartnerCrm.findOne({}).lean();
    expect(f.echanges.at(-1)).toMatchObject({ sens: "entrant", resume: expect.stringContaining("un message vocal") });
    expect(f.campagne.desinscritAt).toBeNull();
    expect(f.campagne.whatsappReponseAt).toBeInstanceOf(Date);
  });
});

describe("Campagne WhatsApp — répondeurs automatiques (25/12/2026)", () => {
  const ACCUEIL = "Bonjour et bienvenue chez Auto Exemple ! Merci de votre intérêt. Pouvez-vous nous envoyer votre nom et prénom ? Un conseiller vous contactera.";
  it("message d'accueil long reçu quelques secondes après notre envoi : noté, sans tâche ni changement de statut", async () => {
    await fiche(1);
    await reglerWhatsApp({ modele: MODELE });
    await envoyerLotWhatsApp({ pauseMs: 0 });
    expect(await reponseProspect({ de: "212612345601", texte: ACCUEIL })).toMatchObject({ traite: true, repondeur: true });
    const f = await PartnerCrm.findOne({}).lean();
    expect(f.prochaineAction).toBe("Appeler (pas de réponse au WhatsApp)");
    expect(f.statut).toBe("CONTACTE");
    expect(f.campagne.whatsappRepondeurAt).toBeInstanceOf(Date);
    expect(f.campagne.whatsappReponseAt).toBeNull();
    expect(f.echanges.at(-1).resume).toMatch(/^Répondeur automatique WhatsApp/);
  });

  it("formules d'absence reconnues même tard ; réponse courte et rapide = vraie réponse", () => {
    expect(estRepondeurWhatsApp("Merci pour votre message. Nous ne sommes pas disponibles pour l'instant, mais nous vous répondrons au plus vite.")).toBe(true);
    expect(estRepondeurWhatsApp("Thank you for contacting us, we will get back to you soon.")).toBe(true);
    const envoyeLe = new Date(Date.now() - 10000);
    expect(estRepondeurWhatsApp("Oui, rappelez-moi", { envoyeLe })).toBe(false);
    expect(estRepondeurWhatsApp("Bonjour, votre offre m'intéresse, quelle est la commission pour un loueur à Agadir ?", { envoyeLe: new Date(Date.now() - 3600000) })).toBe(false);
  });

  it("reprise : tâches « Répondre » ouvertes par un répondeur, closes ; les vraies réponses restent", async () => {
    await fiche(1); await fiche(2);
    await reglerWhatsApp({ modele: MODELE });
    await envoyerLotWhatsApp({ pauseMs: 0 });
    // Ancien comportement simulé : les deux messages ont ouvert une tâche.
    const avant = new Date(Date.now() - 86400000);
    for (const [i, texte] of [[1, ACCUEIL], [2, "Oui je suis intéressé, appelez-moi demain matin"]]) {
      await PartnerCrm.updateOne({ entreprise: `Agence ${i}` }, {
        $set: { prochaineAction: "Répondre au message WhatsApp", "campagne.whatsappAt": avant, "campagne.whatsappReponseAt": new Date(avant.getTime() + (i === 1 ? 15000 : 3600000)) },
        $push: { echanges: { date: new Date(), canal: "whatsapp", resume: `Réponse WhatsApp du prospect : « ${texte} »`, sens: "entrant" } },
      });
    }
    expect(await cloreTachesRepondeurs()).toBe(1);
    const f1 = await PartnerCrm.findOne({ entreprise: "Agence 1" }).lean();
    const f2 = await PartnerCrm.findOne({ entreprise: "Agence 2" }).lean();
    expect(f1.prochaineAction).toBe("Appeler (pas de réponse au WhatsApp)");
    expect(f1.campagne.whatsappRepondeurAt).toBeInstanceOf(Date);
    expect(f2.prochaineAction).toBe("Répondre au message WhatsApp");
    expect(await cloreTachesRepondeurs()).toBe(0);
  });
});

describe("Campagne WhatsApp — réponse de l'équipe depuis la fiche", () => {
  it("dans les 24 h : texte libre par le numéro DÉDIÉ, tracé dans la conversation, tâche « Répondre » faite", async () => {
    await fiche(1);
    await reglerWhatsApp({ modele: MODELE });
    await envoyerLotWhatsApp({ pauseMs: 0 });
    const f0 = await PartnerCrm.findOne({}).lean();
    await expect(repondreWhatsApp(f0._id, "Bonjour")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/pas encore écrit/) });

    await reponseProspect({ de: "212612345601", texte: "Comment ça marche ?" });
    envois.appels.length = 0;
    await expect(repondreWhatsApp(f0._id, "   ")).rejects.toMatchObject({ status: 400 });
    await expect(repondreWhatsApp(f0._id, "x".repeat(1001))).rejects.toMatchObject({ status: 400 });

    const r = await repondreWhatsApp(f0._id, "Inscrivez-vous sur vit-auto.com/partenaires, je vous accompagne.");
    expect(r.envoye).toBe(true);
    expect(envois.appels).toHaveLength(1);
    expect(envois.appels[0]).toMatchObject({ to: "06 12 34 56 01", phoneId: "PHONE_PROSPECTION", text: "Inscrivez-vous sur vit-auto.com/partenaires, je vous accompagne.", pays: "MA" });
    expect(envois.appels[0].template).toBeUndefined();

    const f = await PartnerCrm.findOne({}).lean();
    expect(f.echanges.map((e) => e.sens)).toEqual(["sortant", "entrant", "sortant"]);
    expect(f.echanges.at(-1).resume).toBe("Réponse envoyée sur WhatsApp : « Inscrivez-vous sur vit-auto.com/partenaires, je vous accompagne. »");
    expect(f.prochaineAction).toBe("Relancer si pas de réponse (appel)");
    // La réponse de l'équipe ne compte ni comme réponse du prospect ni comme présentation.
    expect((await etatWhatsApp()).stats).toMatchObject({ envoyes: 1, reponses: 1 });
  });

  it("refusée après 24 h, pour un désinscrit, sans numéro dédié ; refus de Meta remonté", async () => {
    await fiche(1); await fiche(2);
    await reglerWhatsApp({ modele: MODELE });
    await envoyerLotWhatsApp({ pauseMs: 0 });
    await reponseProspect({ de: "212612345601", texte: "Bonjour" });
    await reponseProspect({ de: "212612345602", texte: "STOP" });
    const f1 = await PartnerCrm.findOne({ entreprise: "Agence 1" }).lean();
    const f2 = await PartnerCrm.findOne({ entreprise: "Agence 2" }).lean();
    envois.appels.length = 0;

    const demain = new Date(Date.now() + 25 * 3600 * 1000);
    await expect(repondreWhatsApp(f1._id, "Bonjour", null, demain)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/24 h/) });
    await expect(repondreWhatsApp(f2._id, "Bonjour")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/ne plus être contacté/) });
    envois.reponse = () => ({ sent: false, error: "Re-engagement message", code: 131047 });
    await expect(repondreWhatsApp(f1._id, "Bonjour")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Appelez-le/) });
    envois.reponse = () => ({ sent: false, error: "Invalid parameter", code: 100 });
    await expect(repondreWhatsApp(f1._id, "Bonjour")).rejects.toMatchObject({ status: 502 });
    expect((await PartnerCrm.findById(f1._id).lean()).echanges.filter((e) => e.sens === "sortant")).toHaveLength(1); // rien tracé sur échec
    delete process.env.WHATSAPP_PROSPECTION_PHONE_ID;
    await expect(repondreWhatsApp(f1._id, "Bonjour")).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/non configuré/) });
    expect(envois.appels.every((a) => a.phoneId === "PHONE_PROSPECTION")).toBe(true);
  });
});

describe("Numéro principal — un prospect du CRM y écrit de lui-même (25/12/2026)", () => {
  const corps = (de, texte) => Buffer.from(JSON.stringify({ entry: [{ changes: [{ value: {
    metadata: { phone_number_id: "PHONE_PRINCIPAL" }, contacts: [{ profile: { name: "Prospect" } }],
    messages: [{ from: de, type: "text", text: { body: texte } }],
  } }] }] }));
  const ecrire = async (de, texte) => {
    const { req, res } = mockReqRes({});
    req.body = corps(de, texte);
    req.headers = {};
    await receiveWebhook(req, res);
  };
  beforeEach(() => { delete process.env.ANTHROPIC_API_KEY; });

  it("réponse du robot notée dans la fiche, sans tâche ; question pour l'équipe → tâche vers « Robot WhatsApp » ; réponse de l'équipe notée, tâche faite", async () => {
    await fiche(7, { statut: "CONTACTE" });
    await ecrire("212612345607", "Comment devenir partenaire ?");
    let f = await PartnerCrm.findOne({ entreprise: "Agence 7" }).lean();
    expect(f.echanges.at(-1)).toMatchObject({ canal: "whatsapp", sens: "entrant", resume: "Message WhatsApp au numéro principal : « Comment devenir partenaire ? » (le robot a répondu)." });
    expect(f.prochaineAction || "").toBe("");
    expect(envois.appels.at(-1).text).toContain("Créez un compte partenaire gratuit"); // réponse gratuite de la base

    await ecrire("212612345607", "Acceptez-vous les camping-cars sur la plateforme ?");
    f = await PartnerCrm.findOne({ entreprise: "Agence 7" }).lean();
    expect(f).toMatchObject({ prochaineAction: ACTION_ROBOT, priority: "high" });
    expect(f.echanges.at(-1).resume).toMatch(/remis à l'équipe dans « Robot WhatsApp »/);
    // Le numéro dédié à la prospection n'est jamais utilisé pour ces réponses.
    expect(envois.appels.every((a) => a.phoneId !== "PHONE_PROSPECTION")).toBe(true);

    const conv = await WhatsAppConversation.findOne({ phone: "212612345607" });
    const { req, res } = mockReqRes({ params: { id: String(conv._id) }, body: { message: "Oui, nous acceptons les camping-cars." } });
    await adminReply(req, res);
    expect(res.statusCode).toBe(200);
    f = await PartnerCrm.findOne({ entreprise: "Agence 7" }).lean();
    expect(f.prochaineAction).toBe("");
    expect(f.echanges.at(-1)).toMatchObject({ sens: "sortant", resume: "Réponse de l'équipe au numéro principal : « Oui, nous acceptons les camping-cars. »" });
  });

  it("STOP au numéro principal : désinscrit de la prospection ; numéro inconnu du CRM : aucune fiche touchée", async () => {
    await fiche(8);
    await ecrire("212612345608", "Stop");
    const f = await PartnerCrm.findOne({ entreprise: "Agence 8" }).lean();
    expect(f.campagne.desinscritAt).toBeInstanceOf(Date);
    expect(f.echanges.at(-1).resume).toMatch(/STOP au numéro principal/);

    const avant = await PartnerCrm.countDocuments({ "echanges.0": { $exists: true } });
    await ecrire("212699999988", "Comment devenir partenaire ?");
    expect(await PartnerCrm.countDocuments({ "echanges.0": { $exists: true } })).toBe(avant);
  });
});

