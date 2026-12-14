import mongoose from "mongoose";
import logger from "../utils/logger.js";
import Chat from "../models/Chat.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";
import { masquerCoordonnees, STATUTS_MASQUES } from "../services/controle/filtreCoordonnees.js";

const SUPPORT_TYPES = ["client_support", "partner_support"];

// Blocage (User.blockedUsers) : un message ne passe dans AUCUN des deux sens
// dès que l'un des deux a bloqué l'autre. Le support (admin) n'est jamais
// concerné : c'est la voie de recours.
async function blocageEntre(aId, bId) {
  const [a, b] = await Promise.all([
    User.findById(aId).select("blockedUsers").lean(),
    User.findById(bId).select("blockedUsers").lean(),
  ]);
  const aBloqueB = (a?.blockedUsers || []).some((id) => id.toString() === bId.toString());
  const bBloqueA = (b?.blockedUsers || []).some((id) => id.toString() === aId.toString());
  return { aBloqueB, bBloqueA, bloque: aBloqueB || bBloqueA };
}
const REFUS_BLOCAGE = (jai) => ({
  code: "BLOCKED",
  message: jai
    ? "Vous avez bloqué cet utilisateur. Débloquez-le pour reprendre la conversation."
    : "Cet utilisateur n'accepte plus vos messages. Le service client VIT AUTO reste joignable.",
});

// Un admin doit pouvoir répondre à N'IMPORTE QUELLE conversation de support, pas
// seulement celle où il figure déjà comme participant (le premier admin trouvé au
// moment de la création — voir getOrCreateChat) : sinon les autres admins restent
// bloqués (404) si ce premier admin est indisponible ou désactivé. Il est ajouté
// aux participants dès sa première interaction (lecture ou réponse).
async function findAccessibleChat(id, user) {
  // Un id de conversation invalide doit se comporter comme un id inconnu
  // (404 par l'appelant) et non lever un CastError remonté en 500.
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const myId = user._id.toString();
  let chat = await Chat.findOne({ _id: id, participants: myId });
  if (chat) return chat;

  if (user.role === "admin") {
    // Bug de sécurité réel corrigé (audit) : seule la route de LISTING
    // (GET /api/chats/support) était protégée par requireAdminScope("support")
    // — cette fonction, elle, ajoutait N'IMPORTE QUEL admin (quel que soit son
    // adminScope) comme participant dès qu'il connaissait l'ID d'une
    // conversation support, contournant entièrement la restriction de scope
    // (un admin "kyc" pouvait lire/répondre à une conversation support s'il
    // en obtenait l'ID par un autre biais). Même contrôle que
    // requireAdminScope("support") : administrateur général (adminScope vide —
    // être admin suffit — ou "super_admin") ou scope "support" explicite.
    // Voir constants/adminScopes.js.
    const scopes = user.adminScope || [];
    const hasSupportScope = scopes.length === 0 || scopes.includes("super_admin") || scopes.includes("support");
    if (!hasSupportScope) return null;

    // $addToSet est atomique côté MongoDB — contrairement à un push() en mémoire
    // suivi d'un save(), deux admins qui ouvrent la même conversation au même
    // instant ne peuvent pas s'écraser mutuellement (avec l'ancienne approche
    // read-then-write, le second save() pouvait silencieusement perdre l'ajout
    // du premier admin aux participants).
    chat = await Chat.findOneAndUpdate(
      { _id: id, type: { $in: SUPPORT_TYPES } },
      { $addToSet: { participants: user._id } },
      { returnDocument: "after" }
    );
  }
  return chat;
}

// ── Lister mes conversations ───────────────────────────────────────────────
export const getMyChats = async (req, res) => {
  try {
    const chats = await Chat.find({ participants: req.user._id })
      .sort({ lastMessageAt: -1 })
      .populate("participants", "firstName lastName role profilePhoto")
      .populate("booking", "type status");
    const moi = await User.findById(req.user._id).select("blockedUsers").lean();
    const bloques = new Set((moi?.blockedUsers || []).map((id) => id.toString()));

    const result = chats.map((c) => {
      const unread = c.unreadCount?.get?.(req.user._id.toString()) || 0;
      const other  = c.participants.find((p) => p._id.toString() !== req.user._id.toString());
      return {
        _id:          c._id,
        type:         c.type,
        booking:      c.booking,
        other,
        // Le front affiche « Débloquer » et neutralise la saisie.
        blockedByMe:  !!(other && bloques.has(other._id.toString())),
        lastMessage:  c.lastMessage,
        lastMessageAt: c.lastMessageAt,
        unread,
        participants: c.participants,
      };
    });

    res.json({ chats: result });
  } catch (err) {
    logger.error("getMyChats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Obtenir ou créer une conversation ─────────────────────────────────────
export const getOrCreateChat = async (req, res) => {
  try {
    const { type, bookingId } = req.body;
    const myId = req.user._id.toString();

    if (!SUPPORT_TYPES.includes(type) && type !== "client_partner") {
      return res.status(400).json({ message: "Type de chat invalide." });
    }

    let targetId;

    if (SUPPORT_TYPES.includes(type)) {
      // Support : toujours dirigé vers un admin (peu importe lequel — voir
      // findAccessibleChat, tout admin actif peut ensuite reprendre la conversation).
      const admin = await User.findOne({ role: "admin", isActive: true }).select("_id");
      if (!admin) return res.status(404).json({ message: "Aucun agent disponible pour le moment." });
      targetId = admin._id.toString();
    } else {
      // client_partner : le destinataire n'est JAMAIS pris depuis le body (sinon
      // n'importe quel utilisateur authentifié pourrait ouvrir une conversation avec
      // n'importe quel autre compte du système). Il est dérivé côté serveur à partir
      // d'une réservation réelle impliquant l'appelant.
      if (!bookingId) return res.status(400).json({ message: "Réservation requise pour contacter un partenaire." });

      // Réponse générique identique que la réservation n'existe pas OU qu'elle
      // existe mais n'implique pas l'appelant — sinon la différence 404/403
      // permet de sonder l'existence d'un bookingId arbitraire par force brute.
      const notPartyErr = () => res.status(404).json({ message: "Réservation introuvable." });

      // Un id non-ObjectId (ex. commande locale optimiste côté front, id
      // numérique Date.now()) faisait lever un CastError à findById, remonté
      // en 500 "Erreur serveur." — le partenaire voyait une erreur serveur en
      // cliquant sur "Message au client". Même 404 générique qu'un id inconnu.
      if (!mongoose.Types.ObjectId.isValid(bookingId)) return notPartyErr();

      const booking = await Booking.findById(bookingId)
        .populate("vehicle", "owner")
        .populate("driver", "owner")
        // `activity.owner` manquait : le bouton « Message au partenaire » est
        // pourtant affiché pour une réservation d'activité (jet-ski, excursion…),
        // et renvoyait « Réservation introuvable » puisque aucun propriétaire
        // n'était résolu.
        .populate("activity", "owner").populate("part", "owner");

      if (!booking) return notPartyErr();

      const clientId = booking.client?.toString();
      const ownerId  = (booking.vehicle?.owner || booking.driver?.owner || booking.activity?.owner || booking.part?.owner)?.toString();
      if (!ownerId) return notPartyErr();

      if (myId === clientId)      targetId = ownerId;
      else if (myId === ownerId)  targetId = clientId;
      else return notPartyErr();

      // Réservation sans compte client rattaché (import historique / commande
      // invité) : le partenaire n'a personne à qui écrire — message explicite
      // plutôt qu'une conversation à participant `undefined`.
      if (!targetId) {
        return res.status(409).json({ message: "Cette réservation n'est rattachée à aucun compte client — contactez le service client VIT AUTO." });
      }

      // Gate admin obligatoire (audit 2026-08) — le partenaire ne doit rien
      // savoir d'une réservation tant qu'un admin ne l'a pas validée. Le
      // bouton "Message au partenaire" est déjà masqué côté client dans ce
      // cas, mais rien ne l'empêchait côté serveur : un appel direct créait
      // la conversation ET notifiait le partenaire ("Nouveau message de X"),
      // lui révélant une demande encore en attente de validation.
      if (booking.adminValidation?.status !== "approved") {
        return res.status(409).json({
          message: "Cette réservation est encore en cours de validation par VIT AUTO. La messagerie s'ouvrira dès qu'elle sera confirmée.",
          code: "BOOKING_NOT_APPROVED",
        });
      }
      if (booking.status === "cancelled") {
        return res.status(409).json({ message: "Cette réservation est annulée — contactez le service client VIT AUTO." });
      }
    }

    if (targetId === myId) return res.status(400).json({ message: "Impossible de vous écrire à vous-même." });

    if (type === "client_partner") {
      const b = await blocageEntre(myId, targetId);
      if (b.bloque) return res.status(403).json(REFUS_BLOCAGE(b.aBloqueB));
    }

    // Chercher conversation existante. Pour le support, un seul chat par
    // (client, type) doit exister quel que soit l'admin nominal — sinon, comme
    // aucun ordre n'est garanti sur `User.findOne({role:"admin"})` quand
    // plusieurs admins existent, un second appel peut désigner un admin
    // différent et faire échouer le `$all:[myId,targetId]`, créant une
    // conversation en double (historique éclaté en plusieurs fils).
    const filter = SUPPORT_TYPES.includes(type)
      ? { type, participants: myId }
      : { type, participants: { $all: [myId, targetId] }, booking: bookingId };

    let chat = await Chat.findOne(filter)
      .populate("participants", "firstName lastName role profilePhoto");

    if (!chat) {
      chat = await Chat.create({
        type,
        participants: [myId, targetId],
        booking: type === "client_partner" ? bookingId : null,
      });
      chat = await chat.populate("participants", "firstName lastName role profilePhoto");
    }

    // Même forme que GET /api/chats (`other`, `blockedByMe`) : la conversation
    // ouverte depuis « Message au partenaire » doit offrir signaler/bloquer
    // exactement comme celle choisie dans la liste — sans ces champs, l'en-tête
    // n'affichait pas les actions (constaté à l'enregistrement de la vidéo
    // de review, 2026-09-17).
    const objet = chat.toObject();
    objet.other = objet.participants.find((p) => p._id.toString() !== myId) || null;
    if (type === "client_partner" && objet.other) {
      const moi = await User.findById(myId).select("blockedUsers").lean();
      objet.blockedByMe = (moi?.blockedUsers || []).some((id) => id.toString() === objet.other._id.toString());
    } else {
      objet.blockedByMe = false;
    }

    res.json({ chat: objet });
  } catch (err) {
    logger.error("getOrCreateChat:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Récupérer les messages d'une conversation ─────────────────────────────
export const getMessages = async (req, res) => {
  try {
    const { id } = req.params;
    const myId   = req.user._id.toString();

    let chat = await findAccessibleChat(id, req.user);
    if (!chat) return res.status(404).json({ message: "Conversation introuvable." });

    chat = await chat.populate("messages.sender", "firstName lastName role profilePhoto");

    // Marquer les messages comme lus
    chat.unreadCount.set(myId, 0);
    await chat.save();

    res.json({ messages: chat.messages });
  } catch (err) {
    logger.error("getMessages:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Envoyer un message ────────────────────────────────────────────────────
export const sendMessage = async (req, res) => {
  try {
    const { id }     = req.params;
    const { content } = req.body;
    const myId       = req.user._id.toString();

    if (!content?.trim()) return res.status(400).json({ message: "Message vide." });
    if (content.length > 2000) return res.status(400).json({ message: "Message trop long (max 2000 caractères)." });

    const chat = await findAccessibleChat(id, req.user);
    if (!chat) return res.status(404).json({ message: "Conversation introuvable." });

    if (chat.type === "client_partner") {
      const autre = chat.participants.find((p) => p.toString() !== myId);
      if (autre) {
        const b = await blocageEntre(myId, autre);
        if (b.bloque) return res.status(403).json(REFUS_BLOCAGE(b.aBloqueB));
      }
    }

    // Contrôle VIT AUTO : coordonnées masquées tant que la réservation n'est
    // pas confirmée (anti-contournement), avec un compteur par réservation.
    let contenu = content.trim();
    if (chat.type === "client_partner" && chat.booking) {
      const resa = await Booking.findById(chat.booking).select("status").lean();
      if (!resa || STATUTS_MASQUES.includes(resa.status)) {
        const { texte, masques } = masquerCoordonnees(contenu);
        if (masques) {
          contenu = `${texte}\n\n(Les coordonnées s'échangent une fois la réservation confirmée.)`;
          await Booking.updateOne({ _id: chat.booking }, { $inc: { "controle.coordonneesMasquees": masques } });
        }
      }
    }

    const msg = {
      sender:     req.user._id,
      senderRole: req.user.role,
      content:    contenu,
    };

    chat.messages.push(msg);
    chat.lastMessage           = contenu.substring(0, 100);
    chat.lastMessageAt         = new Date();
    chat.lastMessageSenderRole = req.user.role;

    // Incrémenter le compteur non-lu pour les autres participants
    for (const pid of chat.participants) {
      if (pid.toString() !== myId) {
        const prev = chat.unreadCount.get(pid.toString()) || 0;
        chat.unreadCount.set(pid.toString(), prev + 1);
      }
    }

    await chat.save();

    const savedMsg = chat.messages[chat.messages.length - 1];

    // Notification pour les autres participants
    const others = chat.participants.filter((p) => p.toString() !== myId);
    const senderName = `${req.user.firstName} ${req.user.lastName}`;
    // Le lien était "/dashboard" en dur pour TOUS les destinataires : un
    // partenaire qui clique la notification atterrissait sur le tableau de bord
    // CLIENT, qui lui affiche seulement une carte « Espace Partenaire » — donc
    // une impasse, sans la conversation. Le sens client→partenaire de la
    // messagerie était cassé dès le premier clic.
    const recipients = await User.find({ _id: { $in: others } }).select("role").lean();
    const roleById = new Map(recipients.map((u) => [u._id.toString(), u.role]));
    const linkForRole = (role) =>
      role === "partenaire" ? "/vendor/dashboard" : role === "admin" ? "/admin" : "/dashboard";

    for (const otherId of others) {
      try {
        const msgNotif = {
          type:    "new_message",
          titre:   `Nouveau message de ${senderName}`,
          message: content.trim().substring(0, 80),
          lien:    linkForRole(roleById.get(otherId.toString())),
        };
        const msgNotifDoc = await Notification.create({ user: otherId, ...msgNotif });
        // Bug réel corrigé (audit) : "chat:message" (ci-dessous) met à jour la
        // conversation ouverte, mais si le destinataire est sur une autre page,
        // sa cloche de notification ne se mettait à jour qu'au prochain polling.
        if (global._io) {
          global._io.to(`user_${otherId}`).emit("notification_new", {
            _id: msgNotifDoc._id, ...msgNotif, lu: false, createdAt: msgNotifDoc.createdAt,
          });
        }
      } catch { /* non bloquant */ }
    }

    // Temps réel : sans ça, chaque participant ne voit un nouveau message
    // qu'au prochain cycle de polling (jusqu'à 5s pour la conversation ouverte,
    // 20s pour la liste) — inacceptable pour un vrai support client en direct.
    // Tous les utilisateurs authentifiés (client, partenaire, admin) rejoignent
    // `user_${id}` à la connexion (voir server.js), donc un seul canal suffit
    // quel que soit le rôle du destinataire.
    const io = global._io;
    if (io) {
      const payload = { chatId: chat._id.toString(), message: savedMsg, type: chat.type };
      for (const otherId of others) io.to(`user_${otherId}`).emit("chat:message", payload);
      // Pour les conversations de support, tout admin doit voir apparaître la
      // demande en direct dans sa file partagée même s'il n'est pas encore
      // participant (voir findAccessibleChat) — sans ceci, seul l'admin déjà
      // ajouté aux participants recevrait l'événement ci-dessus.
      // Supervision admin (audit 2026-08) : un chat client_partner n'a jamais
      // d'admin parmi ses participants (voir getOrCreateChat) — sans cette
      // ligne, aucun admin ne verrait jamais ces messages en temps réel, et la
      // seule fenêtre de visibilité serait un rechargement manuel de l'onglet
      // "Chats Client↔Partenaire" (getClientPartnerChats). L'admin reste
      // volontairement en lecture seule ici (jamais ajouté aux participants,
      // jamais de relais obligatoire de chaque message).
      if (SUPPORT_TYPES.includes(chat.type) || chat.type === "client_partner") {
        io.to("admins").emit("chat:message", payload);
      }
    }

    res.json({ message: savedMsg });
  } catch (err) {
    logger.error("sendMessage:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Nombre total de messages non lus ─────────────────────────────────────
export const getUnreadCount = async (req, res) => {
  try {
    const myId  = req.user._id.toString();
    const chats = await Chat.find({ participants: myId });
    const total = chats.reduce((sum, c) => sum + (c.unreadCount?.get?.(myId) || 0), 0);
    res.json({ unread: total });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Inbox support (admin uniquement) ──────────────────────────────────────
// Liste TOUTES les conversations client_support/partner_support, quel que soit
// l'admin nominalement participant — une file partagée, pas une boîte privée par
// admin (voir findAccessibleChat). "-messages" : on ne charge jamais le contenu
// complet des conversations pour une simple liste, uniquement les métadonnées déjà
// dénormalisées sur le document (lastMessage, lastMessageSenderRole...).
export const getSupportChats = async (req, res) => {
  try {
    const myId = req.user._id.toString();
    const chats = await Chat.find({ type: { $in: SUPPORT_TYPES } })
      .select("-messages")
      .sort({ lastMessageAt: -1 })
      .populate("participants", "firstName lastName role profilePhoto");

    const result = chats.map((c) => {
      const requester = c.participants.find((p) => p.role !== "admin");
      return {
        _id:           c._id,
        type:          c.type,
        requester,
        lastMessage:   c.lastMessage,
        lastMessageAt: c.lastMessageAt,
        unread:        c.unreadCount?.get?.(myId) || 0,
        // Aucun admin n'a encore répondu au dernier message → nécessite une action.
        needsReply:    c.lastMessageSenderRole != null && c.lastMessageSenderRole !== "admin",
      };
    });

    res.json({ chats: result });
  } catch (err) {
    logger.error("getSupportChats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Supervision admin des chats client↔partenaire (audit 2026-08) ─────────
// Contrairement à findAccessibleChat (support), l'admin n'est JAMAIS ajouté
// aux `participants` ici — lecture directe par requête Mongo, en pure
// supervision passive (voir sendMessage : l'admin reçoit déjà chaque message
// en temps réel via la room "admins", ceci ne fait qu'exposer l'historique et
// la liste). Aucune réponse admin dans ce canal : la décision produit est de
// superviser sans jamais devenir un relais obligatoire de chaque message.
export const getClientPartnerChats = async (req, res) => {
  try {
    const chats = await Chat.find({ type: "client_partner" })
      .select("-messages")
      .sort({ lastMessageAt: -1 })
      .populate("participants", "firstName lastName role profilePhoto")
      .populate("booking", "type status reference");

    const result = chats.map((c) => {
      const client  = c.participants.find((p) => p.role === "client");
      const partner = c.participants.find((p) => p.role !== "client");
      return {
        _id:           c._id,
        booking:       c.booking,
        client,
        partner,
        lastMessage:   c.lastMessage,
        lastMessageAt: c.lastMessageAt,
      };
    });

    res.json({ chats: result });
  } catch (err) {
    logger.error("getClientPartnerChats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Détail (messages) d'un chat client↔partenaire — admin, lecture seule ──
export const getClientPartnerChatMessages = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Conversation introuvable." });
    }
    const chat = await Chat.findOne({ _id: id, type: "client_partner" })
      .populate("participants", "firstName lastName role profilePhoto")
      .populate("messages.sender", "firstName lastName role profilePhoto");
    if (!chat) return res.status(404).json({ message: "Conversation introuvable." });

    res.json({ participants: chat.participants, messages: chat.messages });
  } catch (err) {
    logger.error("getClientPartnerChatMessages:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
