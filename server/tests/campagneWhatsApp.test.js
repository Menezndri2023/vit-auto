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
  etatWhatsApp, reglerWhatsApp, envoyerLotWhatsApp, envoiQuotidienWhatsApp, reponseProspect, majStatutsWhatsApp, estMobile,
} = await import("../services/campagneWhatsApp.js");
const { receiveWebhook } = await import("../controllers/whatsappController.js");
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

  it("envoi automatique : une fois par jour, pas le dimanche, pas avant 11 h ; pause à 5 STOP en 7 jours", async () => {
    for (let i = 1; i <= 15; i += 1) await fiche(i);
    await reglerWhatsApp({ modele: MODELE });
    await reglerWhatsApp({ actif: true, parJour: 10 });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-20T12:00:00Z"), { pauseMs: 0 })).toMatchObject({ raison: "dimanche" });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T10:30:00Z"), { pauseMs: 0 })).toMatchObject({ raison: "trop tôt" });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T11:05:00Z"), { pauseMs: 0 })).toMatchObject({ fait: true, envoyes: 10 });
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-21T15:00:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false });

    await CommunicationLog.create(Array.from({ length: 5 }, (_, i) => ({ to: `2126000000${i}`, channel: "whatsapp", template: "crm_whatsapp_stop", status: "delivered", createdAt: new Date("2026-12-21T16:00:00Z") })));
    expect(await envoiQuotidienWhatsApp(new Date("2026-12-22T11:05:00Z"), { pauseMs: 0 })).toMatchObject({ fait: false, raison: "stops" });
    expect((await etatWhatsApp()).actif).toBe(false);
    expect(envois.appels).toHaveLength(10);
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
});
