import crypto from "crypto";
import logger from "../utils/logger.js";
import { captureException } from "../config/sentry.js";
import WhatsAppConversation from "../models/WhatsAppConversation.js";
import { generateBotReply } from "../services/whatsappBotService.js";
import { reponseDeBase } from "../services/robotBase.js";
import { sendViaWhatsApp } from "../services/communication/CommunicationService.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { majStatutsWhatsApp, reponseProspect, noterMessageNumeroPrincipal, noterReponseEquipeNumeroPrincipal, numeroDedie } from "../services/campagneWhatsApp.js";
import { categoriserConversations, compterCategories, CATEGORIES_CONVERSATION } from "../services/categorieConversations.js";

// ── GET /api/whatsapp/webhook — challenge de vérification Meta ───────────────
// Meta appelle cet endpoint une seule fois, à la configuration du webhook
// dans le dashboard développeur, pour confirmer qu'on en est bien propriétaire.
export const verifyWebhook = (req, res) => {
  const mode      = req.query["hub.mode"];
  const token     = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
};

// Vérifie que le corps brut a bien été signé par Meta avec WHATSAPP_APP_SECRET
// — sans ça, n'importe qui connaissant l'URL du webhook pourrait injecter de
// faux messages entrants (déclenchant des appels Claude facturés + de fausses
// escalades admin).
export function isValidSignature(rawBody, signatureHeader) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) {
    // Faille CRITIQUE corrigée (audit sécurité 2026-09) : ce cas renvoyait
    // `true` — la vérification de signature s'auto-désactivait donc en
    // PRODUCTION dès que la variable manquait (elle n'était même pas déclarée
    // dans render.yaml). N'importe qui connaissant l'URL du webhook pouvait
    // alors forger un message : le seul contrôle d'autorisation en aval est le
    // numéro de l'expéditeur (`message.from`), lui-même fourni dans le corps de
    // la requête. Avec le numéro d'un partenaire — affiché publiquement sur sa
    // fiche — un attaquant acceptait, refusait ou marquait « livrée » n'importe
    // quelle réservation, sans le moindre identifiant.
    // Échec FERMÉ, comme les webhooks Stripe, Wave et Resend. La tolérance
    // reste possible hors production uniquement, pour le développement local.
    if (process.env.NODE_ENV === "production") {
      logger.error("[WhatsApp] WHATSAPP_APP_SECRET absent en production — webhook refusé (échec fermé).");
      return false;
    }
    logger.warn("[WhatsApp] WHATSAPP_APP_SECRET absent — signature non vérifiée (hors production uniquement).");
    return true;
  }
  if (!signatureHeader) return false;

  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── Boutons de réponse (ACCEPTER/REFUSER/ALTERNATIVE) — Booking Engine, 2026-09 ──
// Chemin entièrement séparé du bot IA prospect ci-dessus : jamais de logique
// de statut dupliquée ici, cette fonction ne fait qu'appeler
// bookingActionService.js — exactement le même code que le dashboard.
//
// Deux formes de clic (lot D1, 22/12/2026) : les boutons des MODÈLES Meta
// (new_booking_partner, delivery_reminder_partner — le cas réel, hors de la
// fenêtre de 24 h) arrivent en `type: "button"` avec `button.payload` ; seuls
// les messages interactifs de session arrivent en `interactive.button_reply`.
// Seule la seconde forme était lue : un partenaire qui appuyait sur
// « Accepter » dans le message de nouvelle réservation n'obtenait rien.
export const idBouton = (message) => message?.button?.payload || message?.interactive?.button_reply?.id || null;

// Même numéro, quelle que soit l'écriture : « +212 6 12-34-56-78 »,
// « 0612345678 » (sans indicatif) et « 212612345678 » (forme de Meta) — on
// compare les 9 derniers chiffres. Sûr ici : le numéro n'est comparé qu'à
// celui du propriétaire de LA réservation visée, jamais cherché dans la base.
export const memeNumero = (a, b) => {
  const fin = (v) => String(v || "").replace(/\D/g, "").slice(-9);
  return fin(a).length === 9 && fin(a) === fin(b);
};

async function handleInteractiveButton(message, phone) {
  const buttonId = idBouton(message);
  if (!buttonId) return;
  // ON_THE_WAY/DELIVERED — Booking Engine, livraison (2026-09), voir
  // server/utils/bookingReminders.js pour l'envoi de ces boutons.
  const match = /^(ACCEPT|REJECT|ALT|ON_THE_WAY|DELIVERED)_([0-9a-fA-F]{24})$/.exec(buttonId);
  if (!match) return;
  const [, action, bookingId] = match;

  const [{ default: User }, { default: Booking }] = await Promise.all([
    import("../models/User.js"), import("../models/Booking.js"),
  ]);
  const booking = await Booking.findById(bookingId)
    .populate("vehicle", "owner").populate("driver", "owner").populate("activity", "owner").populate("part", "owner").lean();
  if (!booking) return;
  // Jamais confiance dans l'ID de réservation seul — le numéro expéditeur doit
  // être celui du propriétaire réel du véhicule/chauffeur/activité/pièce.
  const ownerId = booking.vehicle?.owner?.toString() || booking.driver?.owner?.toString() || booking.activity?.owner?.toString() || booking.part?.owner?.toString();
  const owner = ownerId ? await User.findById(ownerId).select("_id phone").lean() : null;
  if (!owner || !memeNumero(owner.phone, phone)) {
    logger.warn("[WhatsApp] Bouton reçu d'un numéro non associé à cette réservation", { bookingId });
    await sendViaWhatsApp({
      to: phone,
      text: "Nous n'avons pas pu associer ce numéro à la réservation. Répondez depuis votre espace partenaire sur vit-auto.com (Tableau de bord, Commandes).",
    }).catch(() => {});
    return;
  }

  if (action === "ALT") {
    await sendViaWhatsApp({
      to: phone,
      text: "Pour proposer une alternative (autre véhicule, horaire ou tarif), rendez-vous sur votre tableau de bord VIT AUTO, section Commandes.",
    });
    return;
  }

  const service = await import("../services/bookingActionService.js");
  // Refus depuis WhatsApp : pas de formulaire de motif — « véhicule
  // indisponible » pour un véhicule, « autre raison » pour le reste.
  const motifRefus = booking.vehicle ? "vehicule_indisponible" : "autre";
  const ACTIONS = {
    ACCEPT:      () => service.acceptBooking({ bookingId, actorId: owner._id, source: "WHATSAPP" }),
    REJECT:      () => service.rejectBooking({ bookingId, actorId: owner._id, reasonCode: motifRefus, source: "WHATSAPP" }),
    ON_THE_WAY:  () => service.markVehicleOnTheWay({ bookingId, actorId: owner._id, source: "WHATSAPP" }),
    DELIVERED:   () => service.markVehicleDelivered({ bookingId, actorId: owner._id, source: "WHATSAPP" }),
  };
  const result = await ACTIONS[action]();

  const ref = booking.reference ? ` ${booking.reference}` : "";
  const SUCCESS_TEXT = {
    ACCEPT:     `✅ Réservation${ref} confirmée. Le client a été notifié.`,
    REJECT:     `❌ Réservation${ref} refusée. Le client a été notifié.`,
    ON_THE_WAY: "🚗 Client informé que le véhicule est en route.",
    DELIVERED:  "📦 Client informé de la livraison.",
  };
  const replyText = result.statusCode < 400 ? SUCCESS_TEXT[action] : `⚠️ ${result.body?.message || "Action impossible."}`;
  await sendViaWhatsApp({ to: phone, text: replyText });
}

async function notifyAdminsEscalation(conversation, reason) {
  try {
    // Bug réel corrigé (audit) : Notification.insertMany ne pousse jamais
    // l'événement socket temps réel — un client WhatsApp attendant un
    // conseiller ne devrait pas dépendre d'un polling jusqu'à 20s pour que
    // l'admin le voie (même trou déjà comblé pour vehicle/driver/KYC/
    // showroom/Import-Export/signalements).
    // Type propre (2026-12-10) : visible dans l'admin, sans e-mail — l'exploitant
    // ne veut plus d'e-mail pour ces reprises (doublons). Était « system ».
    await notifyAdmins(
      "whatsapp_reprise",
      "🚩 Conversation WhatsApp à reprendre",
      `${conversation.contactName || conversation.phone} (${conversation.phone}) — ${reason || "besoin d'un conseiller"}.`,
      "/admin?tab=whatsapp",
    );
  } catch (err) {
    logger.error("[WhatsApp] notifyAdminsEscalation:", err.message);
  }
}

export const FENETRE_REPONSE_MS = 24 * 3600 * 1000;

// Raisons d'escalade purement techniques : le robot peut reprendre la main,
// avec Claude si la clé est là, sinon seulement si la base de l'assistant
// répond au nouveau message (pas de second « un conseiller va répondre »).
export const ESCALADES_TECHNIQUES = ["bot_non_configure", "erreur_technique", "plafond_quotidien"];
export function repriseParRobot(conversation, texte = "") {
  if (!ESCALADES_TECHNIQUES.includes(conversation.escalationReason)) return false;
  if (!process.env.ANTHROPIC_API_KEY) {
    const base = reponseDeBase(texte);
    if (base?.type !== "reponse" || base.escalate) return false;
  }
  const depuis = conversation.escalatedAt ? new Date(conversation.escalatedAt).getTime() : 0;
  return !(conversation.messages || []).some((m) => m.role === "admin" && new Date(m.timestamp || 0).getTime() >= depuis);
}

// ── POST /api/whatsapp/webhook — message entrant ──────────────────────────────
// Monté AVANT express.json() (voir server.js) : req.body est ici un Buffer brut
// (express.raw), nécessaire pour vérifier la signature avant tout parsing JSON.
export const receiveWebhook = async (req, res) => {
  // Toujours répondre 200 vite — Meta réessaie (et finit par désactiver le
  // webhook) si on met plus de quelques secondes ou qu'on renvoie une erreur.
  res.sendStatus(200);

  try {
    const signature = req.headers["x-hub-signature-256"];
    if (!isValidSignature(req.body, signature)) {
      logger.warn("[WhatsApp] Signature webhook invalide — message ignoré");
      return;
    }

    const payload = JSON.parse(req.body.toString("utf-8"));
    const value = payload?.entry?.[0]?.changes?.[0]?.value;
    // Statuts de livraison (remis, lu, échec) : journal d'envoi à jour (20/12/2026).
    if (value?.statuses?.length) await majStatutsWhatsApp(value.statuses);
    const message = value?.messages?.[0];
    if (!message) return;

    // Numéro réservé à la prospection (20/12/2026) : jamais de réponse du
    // robot ni du numéro principal ; la réponse va au CRM (ou désinscrit sur « STOP »).
    if (numeroDedie() && value?.metadata?.phone_number_id === numeroDedie()) {
      await reponseProspect({
        de: message.from,
        texte: message.text?.body,
        bouton: message.button?.text || message.interactive?.button_reply?.title,
        type: message.type,
      });
      return;
    }

    // Clic sur un bouton : message de session (« interactive ») OU bouton
    // d'un modèle Meta (« button ») — lot D1, 22/12/2026.
    if (message.type === "interactive" || message.type === "button") {
      await handleInteractiveButton(message, message.from);
      return;
    }
    if (message.type !== "text") return; // médias non gérés

    const phone = message.from;
    const text = message.text?.body?.trim();
    if (!phone || !text) return;
    const contactName = value?.contacts?.[0]?.profile?.name || null;

    let conversation = await WhatsAppConversation.findOne({ phone });
    if (!conversation) {
      conversation = await WhatsAppConversation.create({ phone, contactName });
    } else if (contactName && !conversation.contactName) {
      conversation.contactName = contactName;
    }

    conversation.messages.push({ role: "user", content: text });
    conversation.lastMessageAt = new Date();

    // 29/12/2026 (décision de l'exploitant) : numéro sans rapport avec VIT
    // AUTO (ni prospect du CRM, ni compte) — le robot ne répond pas et
    // n'alerte personne ; le message est gardé (onglet « Autres numéros »),
    // l'exploitant y répond lui-même.
    const [{ categorie }] = await categoriserConversations([{ phone }]);
    if (categorie === "autre") {
      await conversation.save();
      return;
    }

    // Une conversation déjà escaladée reste entre les mains d'un admin — le
    // bot ne reprend pas la main tout seul, même sur un nouveau message.
    // Exception (25/12/2026) : escaladée pour une raison TECHNIQUE (robot pas
    // encore configuré, erreur, plafond) et sans réponse d'un conseiller
    // depuis : le robot, désormais disponible, reprend la conversation.
    // Prospect du CRM qui écrit au numéro principal : sa fiche le montre aussi.
    const noterCrm = (issue) => noterMessageNumeroPrincipal({ de: phone, texte: text, issue })
      .catch((e) => logger.warn("[WhatsApp] note CRM du numéro principal impossible :", e.message));

    if (conversation.status === "escalated") {
      if (!repriseParRobot(conversation, text)) {
        await conversation.save();
        await noterCrm("attente");
        return;
      }
      conversation.status = "bot";
      conversation.escalatedAt = null;
      conversation.escalationReason = null;
    }

    const { reply, escalate, escalationReason } = await generateBotReply(conversation.messages);

    // « ok », « merci », émoji : aucune réponse à envoyer.
    if (!reply) {
      await conversation.save();
      await noterCrm("silence");
      return;
    }
    conversation.messages.push({ role: "assistant", content: reply });
    if (escalate) {
      conversation.status = "escalated";
      conversation.escalatedAt = new Date();
      conversation.escalationReason = escalationReason;
    }
    await conversation.save();

    await sendViaWhatsApp({ to: phone, text: reply, context: { source: "whatsapp_bot" } });
    await noterCrm(escalate ? "escalade" : "repondu");

    if (escalate) await notifyAdminsEscalation(conversation, escalationReason);
  } catch (err) {
    logger.error("[WhatsApp] receiveWebhook:", err.message);
    captureException(err, { context: "whatsappController.receiveWebhook" });
  }
};

// ── GET /api/whatsapp/admin/conversations (admin) ─────────────────────────────
export const adminListConversations = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const brutes = await WhatsAppConversation.find(filter)
      .select("-messages")
      .sort({ lastMessageAt: -1 })
      .limit(200)
      .lean();

    // 29/12/2026 : chaque conversation porte sa catégorie (prospect de la
    // campagne, compte VIT AUTO, autre) ; ?categorie= filtre, les compteurs
    // portent toujours sur les trois.
    const toutes = await categoriserConversations(brutes);
    const categorie = CATEGORIES_CONVERSATION.includes(req.query.categorie) ? req.query.categorie : null;
    const conversations = categorie ? toutes.filter((c) => c.categorie === categorie) : toutes;
    res.json({ conversations, compteurs: compterCategories(toutes) });
  } catch (err) {
    logger.error("[WhatsApp] adminListConversations:", err.message);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/whatsapp/admin/conversations/:id (admin) ─────────────────────────
export const adminGetConversation = async (req, res) => {
  try {
    const conversation = await WhatsAppConversation.findById(req.params.id).lean();
    if (!conversation) return res.status(404).json({ message: "Conversation introuvable." });
    res.json({ conversation });
  } catch (err) {
    logger.error("[WhatsApp] adminGetConversation:", err.message);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/whatsapp/admin/conversations/:id/reply (admin) ─────────────────
// Réponse manuelle d'un admin — n'est jamais générée par le bot.
export const adminReply = async (req, res) => {
  try {
    const { message } = req.body;
    if (!message?.trim()) return res.status(400).json({ message: "Message requis." });

    const conversation = await WhatsAppConversation.findById(req.params.id);
    if (!conversation) return res.status(404).json({ message: "Conversation introuvable." });

    // Règle de Meta : un message libre n'est permis que dans les 24 h qui
    // suivent le dernier message de la personne (25/12/2026 : message clair
    // au lieu d'un « échec d'envoi » obscur).
    const dernier = [...conversation.messages].reverse().find((m) => m.role === "user");
    if (!dernier || Date.now() - new Date(dernier.timestamp).getTime() > FENETRE_REPONSE_MS) {
      return res.status(409).json({ code: "FENETRE_24H", message: "Plus de 24 h depuis le dernier message de cette personne : WhatsApp n'autorise plus de message libre. Appelez-la, ou écrivez-lui par e-mail." });
    }

    const result = await sendViaWhatsApp({ to: conversation.phone, text: message, context: { source: "admin_reply" } });
    if (!result.sent) {
      if (Number(result.code) === 131047) return res.status(409).json({ code: "FENETRE_24H", message: "WhatsApp refuse : plus de 24 h depuis le dernier message de cette personne. Appelez-la, ou écrivez-lui par e-mail." });
      return res.status(502).json({ message: "Échec d'envoi WhatsApp.", error: result.error });
    }

    conversation.messages.push({ role: "admin", content: message });
    conversation.lastMessageAt = new Date();
    await conversation.save();
    await noterReponseEquipeNumeroPrincipal({ a: conversation.phone, texte: message, adminId: req.user?._id || null })
      .catch((e) => logger.warn("[WhatsApp] note CRM de la réponse impossible :", e.message));

    res.json({ conversation });
  } catch (err) {
    logger.error("[WhatsApp] adminReply:", err.message);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/whatsapp/admin/conversations/:id/status (admin) ───────────────
// Reprendre la main (bot) ou clore la conversation.
export const adminUpdateStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!["bot", "escalated", "closed"].includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }
    const conversation = await WhatsAppConversation.findByIdAndUpdate(
      req.params.id,
      { status, ...(status !== "escalated" ? { escalatedAt: null, escalationReason: null } : {}) },
      { returnDocument: "after" }
    );
    if (!conversation) return res.status(404).json({ message: "Conversation introuvable." });
    res.json({ conversation });
  } catch (err) {
    logger.error("[WhatsApp] adminUpdateStatus:", err.message);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
