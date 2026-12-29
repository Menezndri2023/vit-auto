import { describe, it, expect } from "vitest";

// 29/12/2026 (exploitant) : le Robot WhatsApp ne montre que les prospects de la
// campagne ; depuis une tâche, la conversation WhatsApp du prospect s'affiche
// (elle était vide : le lien ouvrait le WhatsApp personnel) ; appel manqué en
// un clic ; dernier échange visible dans la tâche.
const { categoriserConversations } = await import("../services/categorieConversations.js");
const { conversationProspect } = await import("../services/conversationProspect.js");
const { reglerWhatsApp } = await import("../services/campagneWhatsApp.js");
const { journee } = await import("../services/crmTaches.js");
const { adminListConversations } = await import("../controllers/whatsappController.js");
const { adminSuivi, adminWhatsAppConversation } = await import("../controllers/partnerCrmController.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { default: WhatsAppConversation } = await import("../models/WhatsAppConversation.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { createUser } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const H = (h) => new Date(Date.now() - h * 3600000);

describe("Robot WhatsApp — catégories", () => {
  it("prospect de la campagne, compte VIT AUTO, autre ; formats de numéro différents rapprochés ; filtre et compteurs", async () => {
    await PartnerCrm.create({ entreprise: "Atlas Cars", pays: "MA", ville: "Agadir", secteur: "Location de voitures", contactTel: "06 61 23 45 67" });
    // Fiche hors campagne (métier non ciblé, jamais contactée) : pas un prospect de la campagne.
    await PartnerCrm.create({ entreprise: "Garage Hors Cible", pays: "MA", ville: "Rabat", secteur: "Autre", contactTel: "0662000000" });
    await createUser({ role: "client", phone: "+212 663 00 00 00" });
    await WhatsAppConversation.create({ phone: "212661234567", status: "escalated", lastMessageAt: H(1) });
    await WhatsAppConversation.create({ phone: "212662000000", status: "escalated", lastMessageAt: H(2) });
    await WhatsAppConversation.create({ phone: "212663000000", status: "bot", lastMessageAt: H(3) });
    await WhatsAppConversation.create({ phone: "33612345678", status: "escalated", lastMessageAt: H(4) });

    const toutes = await categoriserConversations(await WhatsAppConversation.find().sort({ lastMessageAt: -1 }).lean());
    expect(toutes.map((c) => c.categorie)).toEqual(["prospect", "autre", "utilisateur", "autre"]);
    expect(toutes[0].prospect).toMatchObject({ entreprise: "Atlas Cars", secteur: "Location de voitures", ville: "Agadir" });

    const { req, res } = mockReqRes({ query: { categorie: "prospect" } });
    await adminListConversations(req, res);
    expect(res.body.conversations.map((c) => c.phone)).toEqual(["212661234567"]);
    expect(res.body.compteurs).toEqual({ prospect: 1, utilisateur: 1, autre: 2 });

    const sans = mockReqRes({ query: {} });
    await adminListConversations(sans.req, sans.res);
    expect(sans.res.body.conversations).toHaveLength(4);
  });
});

describe("Tâche — conversation WhatsApp du prospect", () => {
  it("présentation (texte du modèle, état lu), réponse du prospect, conversation du robot sans doublon ; fenêtre de 24 h", async () => {
    await reglerWhatsApp({ modele: { nom: "vit_presentation", langue: "fr", texte: "Bonjour {{1}}, VIT AUTO aide les agences de {{2}}." } });
    const f = await PartnerCrm.create({
      entreprise: "Atlas Cars", pays: "MA", ville: "Agadir", secteur: "Location de voitures", contactTel: "0661234567", statut: "CONTACTE",
      campagne: { whatsappAt: H(30), whatsappReponseAt: H(2) },
      echanges: [
        { date: H(30), canal: "whatsapp", resume: "Message WhatsApp de présentation envoyé (campagne de recrutement).", sens: "sortant" },
        { date: H(2), canal: "whatsapp", resume: "Réponse WhatsApp du prospect : « Oui, rappelez-moi demain »", sens: "entrant" },
        { date: H(1.5), canal: "whatsapp", resume: "Message WhatsApp au numéro principal : « Vous êtes où ? » (le robot a répondu).", sens: "entrant" },
        { date: H(1), canal: "phone", resume: "Appel : pas joint." },
      ],
    });
    await CommunicationLog.create({ to: "212661234567", channel: "whatsapp", template: "vit_presentation", status: "delivered", openedAt: H(29), context: { crmId: String(f._id), modele: "crm_whatsapp_1" } });
    await WhatsAppConversation.create({ phone: "212661234567", lastMessageAt: H(1.4), messages: [
      { role: "user", content: "Vous êtes où ?", timestamp: H(1.5) },
      { role: "assistant", content: "VIT AUTO est en ligne : vit-auto.com", timestamp: H(1.4) },
    ] });

    const c = await conversationProspect(f._id);
    expect(c.messages.map((m) => [m.de, m.numero, m.texte])).toEqual([
      ["equipe", "prospection", "Bonjour Atlas Cars, VIT AUTO aide les agences de Agadir."],
      ["prospect", "prospection", "Oui, rappelez-moi demain"],
      ["prospect", "principal", "Vous êtes où ?"],
      ["robot", "principal", "VIT AUTO est en ligne : vit-auto.com"],
    ]);
    expect(c.messages[0]).toMatchObject({ auto: true, etat: "lu" });
    expect(c.prospection.ouverte).toBe(true);
    expect(c.principal).toMatchObject({ ouverte: true });

    // Au-delà de 24 h : plus de réponse libre, sur aucun numéro.
    const plusTard = await conversationProspect(f._id, new Date(Date.now() + 25 * 3600000));
    expect(plusTard.prospection.ouverte).toBe(false);
    expect(plusTard.principal.ouverte).toBe(false);

    const { req, res } = mockReqRes({ params: { id: String(f._id) } });
    await adminWhatsAppConversation(req, res);
    expect(res.body.fiche.entreprise).toBe("Atlas Cars");
    const absent = mockReqRes({ params: { id: "64b000000000000000000000" } });
    await adminWhatsAppConversation(absent.req, absent.res);
    expect(absent.res.statusCode).toBe(404);
  });

  it("prospect désinscrit : aucune réponse possible, même dans les 24 h", async () => {
    const f = await PartnerCrm.create({ entreprise: "Stop Cars", pays: "MA", secteur: "Location de voitures", contactTel: "0664000000", campagne: { whatsappReponseAt: H(1), desinscritAt: H(1) } });
    const c = await conversationProspect(f._id);
    expect(c.desinscrit).toBe(true);
    expect(c.prospection.ouverte).toBe(false);
  });
});

describe("Tâche — appel sans réponse et dernier échange", () => {
  it("« Pas de réponse » : noté, tâche reportée, la fiche reste « Lead » sans date de contact", async () => {
    const admin = await createUser({ role: "admin" });
    const f = await PartnerCrm.create({ entreprise: "Silence Auto", pays: "MA", secteur: "Vente de véhicules", contactTel: "0665000000", prochaineAction: "Appeler", nextFollowUpDate: H(24) });
    const echeance = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const { req, res } = mockReqRes({ params: { id: String(f._id) }, user: admin, body: { canal: "phone", resume: "Appel sans réponse.", tentative: true, prochaineAction: "Appeler", nextFollowUpDate: echeance } });
    await adminSuivi(req, res);
    expect(res.statusCode).toBe(200);
    const apres = await PartnerCrm.findById(f._id).lean();
    expect(apres.statut).toBe("LEAD");
    expect(apres.lastContactDate).toBeNull();
    expect(apres.nextFollowUpDate.toISOString().slice(0, 10)).toBe(echeance);
    expect(apres.echanges.at(-1)).toMatchObject({ canal: "phone", resume: "Appel sans réponse." });

    // Sans « tentative » : un échange réel fait toujours passer à « Contacté ».
    const vrai = mockReqRes({ params: { id: String(f._id) }, user: admin, body: { canal: "phone", resume: "Joint le gérant." } });
    await adminSuivi(vrai.req, vrai.res);
    expect((await PartnerCrm.findById(f._id).lean()).statut).toBe("CONTACTE");
  });

  it("la journée porte le dernier échange de chaque tâche", async () => {
    await PartnerCrm.create({ entreprise: "Contexte Auto", pays: "MA", secteur: "Loisirs", prochaineAction: "Rappeler", nextFollowUpDate: new Date(),
      echanges: [{ date: H(48), canal: "email", resume: "Ancien" }, { date: H(3), canal: "phone", resume: "Veut la démo jeudi" }] });
    const j = await journee();
    const t = [...j.enRetard, ...j.aujourdhui].find((x) => x.entreprise === "Contexte Auto");
    expect(t.echanges).toHaveLength(1);
    expect(t.echanges[0].resume).toBe("Veut la démo jeudi");
  });
});
