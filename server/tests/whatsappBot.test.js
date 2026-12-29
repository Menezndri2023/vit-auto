import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

// Le bot appelle l'API Claude réelle (@anthropic-ai/sdk) et l'envoi WhatsApp
// réel (Meta Cloud API, via CommunicationService) — les deux sont mockés pour
// ne jamais faire de vrai appel réseau/facturé en test.
const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  // Doit être une "function" (pas une flèche) : le service instancie avec `new`.
  default: vi.fn().mockImplementation(function AnthropicMock() {
    return { messages: { create: mockCreate }, beta: { messages: { create: mockCreate } } };
  }),
}));

const mockSendViaWhatsApp = vi.fn();
vi.mock("../services/communication/CommunicationService.js", () => ({
  sendViaWhatsApp: mockSendViaWhatsApp,
}));

const { generateBotReply, _reinitialiserCompteurBot, _reinitialiserFaitsBot } = await import("../services/whatsappBotService.js");
// Question hors de la base gratuite de l'assistant : seule Claude y répond.
const HORS_BASE = "Acceptez-vous les camping-cars sur la plateforme ?";
const {
  verifyWebhook, receiveWebhook,
  adminListConversations, adminGetConversation, adminReply, adminUpdateStatus,
} = await import("../controllers/whatsappController.js");
const { default: WhatsAppConversation } = await import("../models/WhatsAppConversation.js");
const { default: Notification } = await import("../models/Notification.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { createUser } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const claudeJsonResponse = (reply, escalate = false, escalationReason = null, stop_reason = "end_turn") => ({
  stop_reason,
  content: [{ type: "text", text: JSON.stringify({ reply, escalate, escalationReason }) }],
});

const wompiPayload = (from, text, name = "Jean Prospect") => Buffer.from(JSON.stringify({
  object: "whatsapp_business_account",
  entry: [{
    id: "waba_1",
    changes: [{
      field: "messages",
      value: {
        messaging_product: "whatsapp",
        contacts: [{ profile: { name } }],
        messages: [{ from, type: "text", text: { body: text } }],
      },
    }],
  }],
}));

beforeEach(async () => {
  // 29/12/2026 : le robot ne répond qu'aux numéros liés à VIT AUTO — les
  // numéros de ces tests (2250700000NN) sont ceux de prospects du CRM.
  await PartnerCrm.insertMany(Array.from({ length: 60 }, (_, i) => ({
    entreprise: `Prospect ${i}`, pays: "CI", ville: "Abidjan", secteur: "Location de voitures", contactTel: `2250700000${String(i).padStart(2, "0")}`,
  })));
  mockCreate.mockReset();
  mockSendViaWhatsApp.mockReset();
  mockSendViaWhatsApp.mockResolvedValue({ sent: true, provider: "whatsapp_api", messageId: "wamid.test" });
  delete process.env.WHATSAPP_APP_SECRET;
  process.env.ANTHROPIC_API_KEY = "test-key";
  delete process.env.WHATSAPP_BOT_MODEL;
  delete process.env.WHATSAPP_BOT_MAX_PAR_NUMERO_24H;
  delete process.env.WHATSAPP_BOT_MAX_PAR_JOUR;
  _reinitialiserCompteurBot();
  _reinitialiserFaitsBot();
});

describe("generateBotReply", () => {
  it("sans ANTHROPIC_API_KEY configurée, répond un repli sûr et escalade", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const result = await generateBotReply([{ role: "user", content: HORS_BASE }]);
    expect(result.escalate).toBe(true);
    expect(result.escalationReason).toBe("bot_non_configure");
  });

  it("parse la réponse JSON structurée de Claude", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour ! Le programme Founding Partner...", false, null));
    const result = await generateBotReply([{ role: "user", content: "C'est quoi le programme partenaire ?" }]);
    expect(result.reply).toMatch(/Founding Partner/);
    expect(result.escalate).toBe(false);
  });

  it("interroge un modèle courant avec un budget qui laisse place à la réflexion", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour", false, null));
    await generateBotReply([{ role: "user", content: HORS_BASE }]);
    const params = mockCreate.mock.calls[0][0];
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.max_tokens).toBeGreaterThanOrEqual(4096);
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.betas).toContain("server-side-fallback-2026-07-01");
    expect(params.fallbacks).toBe("default");
  });

  it("avec WHATSAPP_BOT_MODEL=claude-haiku-4-5, n'envoie ni effort ni repli (refusés par ce modèle)", async () => {
    process.env.WHATSAPP_BOT_MODEL = "claude-haiku-4-5";
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour", false, null));
    await generateBotReply([{ role: "user", content: HORS_BASE }]);
    const params = mockCreate.mock.calls[0][0];
    expect(params.model).toBe("claude-haiku-4-5");
    expect(params.output_config.effort).toBeUndefined();
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.fallbacks).toBeUndefined();
    expect(params.betas).toBeUndefined();
  });

  it("avec WHATSAPP_BOT_MODEL=claude-haiku-5-5 : effort envoyé, pas de repli serveur", async () => {
    process.env.WHATSAPP_BOT_MODEL = "claude-haiku-5-5";
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour", false, null));
    await generateBotReply([{ role: "user", content: HORS_BASE }]);
    const params = mockCreate.mock.calls[0][0];
    expect(params.output_config.effort).toBe("low");
    expect(params.fallbacks).toBeUndefined();
  });

  it("les consignes reprennent les informations officielles (grille des commissions) et couvrent les clients", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour", false, null));
    await generateBotReply([{ role: "user", content: HORS_BASE }]);
    const { system } = mockCreate.mock.calls[0][0];
    expect(system).toMatch(/Commissions \(Partenaires Fondateurs et abonnés de l'Espace Pro\) : location de voitures \d/);
    expect(system).toContain("Société avec plusieurs chauffeurs");
    expect(system).toContain("contact@vit-auto.com");
    expect(system).toMatch(/clients/);
    expect(system).not.toContain("{{FAITS}}");
  });

  it("réponse vide (« ok », « merci ») : renvoyée vide, sans escalade", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("  ", false, null));
    const r = await generateBotReply([{ role: "user", content: "ok" }]);
    expect(r).toMatchObject({ reply: "", escalate: false });
  });

  it("n'envoie que les 10 derniers messages, tronqués, en commençant par le prospect", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("ok", false, null));
    const histo = Array.from({ length: 13 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "x".repeat(5000) }));
    await generateBotReply(histo);
    const { messages } = mockCreate.mock.calls[0][0];
    expect(messages.length).toBeLessThanOrEqual(10);
    expect(messages[0].role).toBe("user");
    expect(messages.every((m) => m.content.length <= 1500)).toBe(true);
  });

  it("au-delà du plafond par numéro sur 24 h, n'appelle plus Claude et remet à un conseiller", async () => {
    process.env.WHATSAPP_BOT_MAX_PAR_NUMERO_24H = "2";
    const maintenant = new Date();
    const histo = [
      { role: "user", content: "a", timestamp: maintenant }, { role: "assistant", content: "b", timestamp: maintenant },
      { role: "user", content: "c", timestamp: maintenant }, { role: "assistant", content: "d", timestamp: maintenant },
      { role: "user", content: "e", timestamp: maintenant },
    ];
    const r = await generateBotReply(histo);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(r).toMatchObject({ escalate: true, escalationReason: "plafond_par_numero" });
  });

  it("au-delà du plafond quotidien global, n'appelle plus Claude", async () => {
    process.env.WHATSAPP_BOT_MAX_PAR_JOUR = "1";
    mockCreate.mockResolvedValue(claudeJsonResponse("ok", false, null));
    await generateBotReply([{ role: "user", content: "1" }]);
    const r = await generateBotReply([{ role: "user", content: "2" }]);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(r.escalationReason).toBe("plafond_quotidien");
  });

  it("bascule en repli sûr si stop_reason=refusal", async () => {
    mockCreate.mockResolvedValueOnce({ stop_reason: "refusal", content: [] });
    const result = await generateBotReply([{ role: "user", content: "..." }]);
    expect(result.escalate).toBe(true);
    expect(result.escalationReason).toBe("refus_securite");
  });

  it("bascule en repli sûr si l'appel API échoue", async () => {
    mockCreate.mockRejectedValueOnce(new Error("network down"));
    const result = await generateBotReply([{ role: "user", content: "..." }]);
    expect(result.escalate).toBe(true);
    expect(result.escalationReason).toBe("erreur_technique");
  });
});

describe("verifyWebhook", () => {
  it("renvoie le challenge si le token correspond", () => {
    process.env.WHATSAPP_VERIFY_TOKEN = "secret-verify";
    const { req, res } = mockReqRes({ query: { "hub.mode": "subscribe", "hub.verify_token": "secret-verify", "hub.challenge": "12345" } });
    verifyWebhook(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.send).toHaveBeenCalledWith("12345");
  });

  it("403 si le token ne correspond pas", () => {
    process.env.WHATSAPP_VERIFY_TOKEN = "secret-verify";
    const { req, res } = mockReqRes({ query: { "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "12345" } });
    verifyWebhook(req, res);
    expect(res.sendStatus).toHaveBeenCalledWith(403);
  });
});

describe("receiveWebhook", () => {
  it("ignore un message dont la signature ne correspond pas à WHATSAPP_APP_SECRET", async () => {
    process.env.WHATSAPP_APP_SECRET = "app-secret";
    const body = wompiPayload("225070000001", HORS_BASE);
    const { req, res } = mockReqRes({});
    req.body = body;
    req.headers = { "x-hub-signature-256": "sha256=invalide" };
    await receiveWebhook(req, res);
    expect(res.sendStatus).toHaveBeenCalledWith(200);
    expect(await WhatsAppConversation.findOne({ phone: "225070000001" })).toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("accepte un message avec une signature valide", async () => {
    process.env.WHATSAPP_APP_SECRET = "app-secret";
    const body = wompiPayload("225070000002", HORS_BASE);
    const signature = "sha256=" + crypto.createHmac("sha256", "app-secret").update(body).digest("hex");
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour, comment puis-je vous aider ?", false, null));

    const { req, res } = mockReqRes({});
    req.body = body;
    req.headers = { "x-hub-signature-256": signature };
    await receiveWebhook(req, res);

    const conversation = await WhatsAppConversation.findOne({ phone: "225070000002" });
    expect(conversation.messages).toHaveLength(2);
    expect(conversation.status).toBe("bot");
  });

  it("29/12/2026 : numéro sans rapport avec VIT AUTO — message gardé, aucune réponse du robot, aucune alerte", async () => {
    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({});
    req.body = wompiPayload("33611223344", "Salut, on se voit ce soir ?");
    req.headers = {};
    await receiveWebhook(req, res);
    const conversation = await WhatsAppConversation.findOne({ phone: "33611223344" });
    expect(conversation.messages.map((m) => [m.role, m.content])).toEqual([["user", "Salut, on se voit ce soir ?"]]);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSendViaWhatsApp).not.toHaveBeenCalled();
    expect(await Notification.findOne({ user: admin._id })).toBeNull();

    // Un compte VIT AUTO (client) garde la réponse du robot.
    await createUser({ role: "client", phone: "+33 6 99 88 77 66" });
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour, comment puis-je vous aider ?", false, null));
    const client = mockReqRes({});
    client.req.body = wompiPayload("33699887766", HORS_BASE);
    client.req.headers = {};
    await receiveWebhook(client.req, client.res);
    expect(mockSendViaWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ to: "33699887766" }));
  });

  it("crée une conversation, répond via le bot et envoie la réponse par WhatsApp", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Le programme Founding Partner est réservé à 20 partenaires par pays.", false, null));
    const body = wompiPayload("225070000003", "Parlez-moi du programme Founding Partner");
    const { req, res } = mockReqRes({});
    req.body = body;
    req.headers = {};
    await receiveWebhook(req, res);

    const conversation = await WhatsAppConversation.findOne({ phone: "225070000003" });
    expect(conversation.contactName).toBe("Jean Prospect");
    expect(conversation.messages[0]).toMatchObject({ role: "user", content: "Parlez-moi du programme Founding Partner" });
    expect(conversation.messages[1]).toMatchObject({ role: "assistant" });
    expect(conversation.status).toBe("bot");
    expect(mockSendViaWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ to: "225070000003" }));
  });

  it("escalade et notifie les admins quand le bot juge la demande hors périmètre", async () => {
    const admin = await createUser({ role: "admin" });
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Je transmets votre demande à un conseiller.", true, "negociation_commerciale"));

    const body = wompiPayload("225070000004", "Je veux négocier un tarif spécial pour une flotte de 40 véhicules");
    const { req, res } = mockReqRes({});
    req.body = body;
    req.headers = {};
    await receiveWebhook(req, res);

    const conversation = await WhatsAppConversation.findOne({ phone: "225070000004" });
    expect(conversation.status).toBe("escalated");
    expect(conversation.escalationReason).toBe("negociation_commerciale");

    const notif = await Notification.findOne({ user: admin._id });
    expect(notif).not.toBeNull();
    expect(notif.titre).toMatch(/WhatsApp/);
  });

  it("« ok » après une notification : rien n'est envoyé, le message est gardé", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("", false, null));
    const { req, res } = mockReqRes({});
    req.body = wompiPayload("225070000006", "Ok");
    req.headers = {};
    await receiveWebhook(req, res);
    expect(mockSendViaWhatsApp).not.toHaveBeenCalled();
    const conversation = await WhatsAppConversation.findOne({ phone: "225070000006" });
    expect(conversation.messages.map((m) => m.role)).toEqual(["user"]);
    expect(conversation.status).toBe("bot");
  });

  it("escaladée faute de clé Claude, sans réponse d'un conseiller : le robot reprend la main", async () => {
    await WhatsAppConversation.create({
      phone: "225070000007", status: "escalated", escalatedAt: new Date(Date.now() - 3600000), escalationReason: "bot_non_configure",
      messages: [{ role: "user", content: "Bonjour" }, { role: "assistant", content: "Un conseiller va vous répondre." }],
    });
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Bonjour ! Comment puis-je vous aider ?", false, null));
    const { req, res } = mockReqRes({});
    req.body = wompiPayload("225070000007", "Combien coûte l'inscription ?");
    req.headers = {};
    await receiveWebhook(req, res);
    expect(mockSendViaWhatsApp).toHaveBeenCalledTimes(1);
    const conversation = await WhatsAppConversation.findOne({ phone: "225070000007" });
    expect(conversation.status).toBe("bot");
    expect(conversation.escalationReason).toBeNull();
  });

  it("escaladée faute de clé mais déjà reprise par un conseiller : le robot n'intervient pas", async () => {
    const avant = new Date(Date.now() - 3600000);
    await WhatsAppConversation.create({
      phone: "225070000008", status: "escalated", escalatedAt: avant, escalationReason: "bot_non_configure",
      messages: [{ role: "user", content: "Bonjour", timestamp: avant }, { role: "admin", content: "Je m'en occupe.", timestamp: new Date() }],
    });
    const { req, res } = mockReqRes({});
    req.body = wompiPayload("225070000008", "Merci");
    req.headers = {};
    await receiveWebhook(req, res);
    expect(mockCreate).not.toHaveBeenCalled();
    expect((await WhatsAppConversation.findOne({ phone: "225070000008" })).status).toBe("escalated");
  });

  it("une conversation déjà escaladée n'est plus traitée par le bot", async () => {
    await WhatsAppConversation.create({
      phone: "225070000005", status: "escalated",
      messages: [{ role: "user", content: "précédent" }],
    });

    const body = wompiPayload("225070000005", "Nouveau message");
    const { req, res } = mockReqRes({});
    req.body = body;
    req.headers = {};
    await receiveWebhook(req, res);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSendViaWhatsApp).not.toHaveBeenCalled();
    const conversation = await WhatsAppConversation.findOne({ phone: "225070000005" });
    expect(conversation.messages).toHaveLength(2);
    expect(conversation.status).toBe("escalated");
  });
});

describe("adminListConversations / adminGetConversation", () => {
  it("filtre par statut", async () => {
    await WhatsAppConversation.create({ phone: "225070000010", status: "bot" });
    await WhatsAppConversation.create({ phone: "225070000011", status: "escalated" });

    const { req, res } = mockReqRes({ query: { status: "escalated" } });
    await adminListConversations(req, res);
    expect(res.body.conversations).toHaveLength(1);
    expect(res.body.conversations[0].phone).toBe("225070000011");
  });

  it("404 pour une conversation inexistante", async () => {
    const { req, res } = mockReqRes({ params: { id: "000000000000000000000000" } });
    await adminGetConversation(req, res);
    expect(res.statusCode).toBe(404);
  });
});

describe("adminReply", () => {
  it("400 si le message est vide", async () => {
    const conversation = await WhatsAppConversation.create({ phone: "225070000020" });
    const { req, res } = mockReqRes({ params: { id: conversation._id.toString() }, body: { message: "  " } });
    await adminReply(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("plus de 24 h après le dernier message de la personne : refus clair (règle de Meta), rien n'est envoyé", async () => {
    const conversation = await WhatsAppConversation.create({ phone: "225070000023", messages: [{ role: "user", content: "Bonjour", timestamp: new Date(Date.now() - 25 * 3600000) }] });
    const { req, res } = mockReqRes({ params: { id: conversation._id.toString() }, body: { message: "Bonjour" } });
    await adminReply(req, res);
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe("FENETRE_24H");
    expect(mockSendViaWhatsApp).not.toHaveBeenCalled();
  });

  it("envoie la réponse et l'ajoute à l'historique avec le rôle admin", async () => {
    const conversation = await WhatsAppConversation.create({ phone: "225070000021", messages: [{ role: "user", content: "Bonjour" }] });
    const { req, res } = mockReqRes({ params: { id: conversation._id.toString() }, body: { message: "Un conseiller va vous appeler." } });
    await adminReply(req, res);
    expect(res.statusCode).toBe(200);
    expect(mockSendViaWhatsApp).toHaveBeenCalledWith(expect.objectContaining({ to: "225070000021", text: "Un conseiller va vous appeler." }));

    const reloaded = await WhatsAppConversation.findById(conversation._id);
    expect(reloaded.messages[1]).toMatchObject({ role: "admin", content: "Un conseiller va vous appeler." });
  });

  it("502 si l'envoi WhatsApp échoue", async () => {
    mockSendViaWhatsApp.mockResolvedValueOnce({ sent: false, error: "not_configured" });
    const conversation = await WhatsAppConversation.create({ phone: "225070000022", messages: [{ role: "user", content: "Bonjour" }] });
    const { req, res } = mockReqRes({ params: { id: conversation._id.toString() }, body: { message: "Test" } });
    await adminReply(req, res);
    expect(res.statusCode).toBe(502);
  });
});

describe("adminUpdateStatus", () => {
  it("rejette un statut invalide", async () => {
    const conversation = await WhatsAppConversation.create({ phone: "225070000030" });
    const { req, res } = mockReqRes({ params: { id: conversation._id.toString() }, body: { status: "en_pause" } });
    await adminUpdateStatus(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("repasse en 'bot' et efface le motif d'escalade", async () => {
    const conversation = await WhatsAppConversation.create({
      phone: "225070000031", status: "escalated", escalatedAt: new Date(), escalationReason: "test",
    });
    const { req, res } = mockReqRes({ params: { id: conversation._id.toString() }, body: { status: "bot" } });
    await adminUpdateStatus(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.conversation.status).toBe("bot");
    expect(res.body.conversation.escalationReason).toBeNull();
  });
});

describe("Robot — base gratuite avant Claude (25/12/2026)", () => {
  it("question simple couverte par la base : réponse sans appel à Claude, même avec la clé", async () => {
    const r = await generateBotReply([{ role: "user", content: "Comment devenir partenaire ?" }]);
    expect(r).toMatchObject({ source: "base", escalate: false });
    expect(r.reply).toContain("Créez un compte partenaire gratuit");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("plusieurs sujets : Claude répond à l'ensemble", async () => {
    mockCreate.mockResolvedValueOnce(claudeJsonResponse("Réponse complète", false, null));
    const r = await generateBotReply([{ role: "user", content: "Bonjour, comment réserver une voiture avec chauffeur et quelle caution ?" }]);
    expect(r).toMatchObject({ source: "claude", reply: "Réponse complète" });
  });

  it("sans clé : la base répond à ce qu'elle couvre ; le reste va à un conseiller", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect(await generateBotReply([{ role: "user", content: "Comment payer ?" }])).toMatchObject({ source: "base", escalate: false });
    expect(await generateBotReply([{ role: "user", content: HORS_BASE }])).toMatchObject({ source: "attente", escalate: true, escalationReason: "bot_non_configure" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("« parler à un conseiller » : escalade immédiate, sans Claude, dans la langue du message", async () => {
    const r = await generateBotReply([{ role: "user", content: "I want to talk to a human please" }]);
    expect(r).toMatchObject({ escalate: true, escalationReason: "demande_conseiller" });
    expect(r.reply).toMatch(/^Thank you for your message/);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("sans clé, conversation bloquée : reprise seulement si la base répond, sinon rien n'est renvoyé", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const bloquee = (phone) => WhatsAppConversation.create({
      phone, status: "escalated", escalatedAt: new Date(Date.now() - 3600000), escalationReason: "bot_non_configure",
      messages: [{ role: "user", content: "Bonjour" }, { role: "assistant", content: "Un conseiller va vous répondre." }],
    });
    await bloquee("225070000031");
    let { req, res } = mockReqRes({});
    req.body = wompiPayload("225070000031", "Comment devenir partenaire ?");
    req.headers = {};
    await receiveWebhook(req, res);
    expect(mockSendViaWhatsApp).toHaveBeenCalledTimes(1);
    expect((await WhatsAppConversation.findOne({ phone: "225070000031" })).status).toBe("bot");

    await bloquee("225070000032");
    ({ req, res } = mockReqRes({}));
    req.body = wompiPayload("225070000032", HORS_BASE);
    req.headers = {};
    await receiveWebhook(req, res);
    expect(mockSendViaWhatsApp).toHaveBeenCalledTimes(1); // pas de second « un conseiller va répondre »
    const c = await WhatsAppConversation.findOne({ phone: "225070000032" });
    expect(c.status).toBe("escalated");
    expect(c.messages.at(-1)).toMatchObject({ role: "user", content: HORS_BASE });
  });
});
