import Ico from "../Icone/Ico";
import { useState, useRef, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useToast } from "../../context/ToastContext";
import { getAssistantResponse } from "./VirtualAssistant";
import ReportButton from "../ReportButton/ReportButton";
import { Ban, Bot, Handshake, Headphones, MessageCircle, SendHorizontal, X } from "lucide-react";
import styles from "./Chat.module.css";

// Routes sans chat FAB (admin ERP gère son propre support)
const HIDE_CHAT_ROUTES = ["/admin", "/stats", "/contract/"];

const timeAgo = (dateStr) => {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(diff / 3600000);
  if (m < 1)  return "à l'instant";
  if (m < 60) return `${m}min`;
  if (h < 24) return `${h}h`;
  return new Date(dateStr).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
};

const CHANNELS = [
  { id: "assistant", icon: <Bot size={16} aria-hidden="true" />, name: "Assistant VIT AUTO", desc: "Réponses instantanées 24h/24", color: "#ecfdf5", bot: true },
  { id: "support",   icon: <Headphones size={16} aria-hidden="true" />, name: "Service Client",     desc: "Notre équipe vous répond",   color: "#f0f6ff", type: "client_support" },
];

// Libellé et icône selon le type de conversation
const CHAT_META = {
  client_partner:  { icon: <Handshake size={16} aria-hidden="true" />, label: "Partenaire",           color: "#f4f6fb" },
  client_support:  { icon: <Headphones size={16} aria-hidden="true" />, label: "Service Client VIT AUTO", color: "#f0f6ff" },
  partner_support: { icon: <Headphones size={16} aria-hidden="true" />, label: "Support Partenaires",  color: "#fff7ed" },
};

// ── Composant message individuel ──────────────────────────────────────────
function Bubble({ msg, isMe, isBot }) {
  const cls = isMe ? styles.bubbleMine : isBot ? styles.bubbleBot : styles.bubbleOther;
  return (
    <div className={`${styles.bubble} ${cls}`}>
      {!isMe && !isBot && msg.sender && (
        <div className={styles.bubbleSender}>
          {msg.sender.role === "admin"
            ? <><Headphones size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Service Client VIT AUTO</>
            : `${msg.sender.firstName} ${msg.sender.lastName}`}
        </div>
      )}
      {isBot && <div className={styles.bubbleSender}><Bot size={16} aria-hidden="true" /> Assistant VIT AUTO</div>}
      <span style={{ whiteSpace: "pre-wrap" }}>{msg.content}</span>
      {isMe
        ? <div className={styles.bubbleTime}>{timeAgo(msg.createdAt)}</div>
        : <div className={styles.bubbleTimeOther}>{timeAgo(msg.createdAt)}</div>
      }
    </div>
  );
}

// ── Vue : liste des canaux / conversations ────────────────────────────────
function ChannelList({ onSelect, onOpenChannel, user }) {
  const { chats } = useChat();

  // Toutes les conversations réelles déjà ouvertes (tous types)
  const existingChats = chats.filter((c) =>
    c.type === "client_partner" ||
    c.type === "client_support"  ||
    c.type === "partner_support"
  );

  // Canaux "Assistance" à afficher selon le rôle
  const visibleChannels = user?.role === "partenaire"
    ? [
        CHANNELS[0], // assistant
        { id: "partner_support", icon: <Headphones size={16} aria-hidden="true" />, name: "Support Partenaires", desc: "Aide pour votre espace partenaire", color: "#fff7ed", type: "partner_support" },
      ]
    : CHANNELS; // assistant + service client pour clients

  return (
    <div className={styles.channelList}>
      <div className={styles.divider}>Assistance</div>
      {visibleChannels.map((ch) => (
        <div key={ch.id} className={styles.channelCard} onClick={() => onOpenChannel(ch)}>
          <div className={styles.channelIcon} style={{ background: ch.color }}><Ico e={ch.icon} /></div>
          <div className={styles.channelInfo}>
            <div className={styles.channelName}>{ch.name}</div>
            <div className={styles.channelDesc}>{ch.desc}</div>
          </div>
        </div>
      ))}

      {existingChats.length > 0 && (
        <>
          <div className={styles.divider}>Conversations actives</div>
          {existingChats.map((c) => {
            const meta     = CHAT_META[c.type] || CHAT_META.client_partner;
            const other    = c.other;
            // Pour les conversations support, afficher "Service Client VIT AUTO"
            const isSupport = c.type === "client_support" || c.type === "partner_support";
            const name     = isSupport
              ? meta.label
              : other ? `${other.firstName} ${other.lastName}` : "Partenaire";
            const initials = isSupport
              ? meta.icon
              : other ? (other.firstName?.[0] || "?").toUpperCase() : "?";

            return (
              <div key={c._id} className={styles.channelCard} onClick={() => onSelect(c)}>
                <div className={styles.channelIcon} style={{ background: meta.color, fontSize: isSupport ? "1.2rem" : "1rem", fontWeight: 700 }}>
                  {isSupport
                    ? <Ico e={meta.icon} />
                    : other?.profilePhoto
                      ? <img src={other.profilePhoto} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8 }} />
                      : initials}
                </div>
                <div className={styles.channelInfo}>
                  <div className={styles.channelName}>{name}</div>
                  <div className={styles.channelLast}>{c.lastMessage || "Conversation ouverte"}</div>
                </div>
                {c.unread > 0 && <span className={styles.channelBadge}>{c.unread}</span>}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

// ── Vue : conversation ────────────────────────────────────────────────────
function ConversationView({ channel }) {
  const { user }   = useAuth();
  const { messages, sendMessage, activeChat, setBlocked } = useChat();
  const { error }  = useToast();
  const [text, setText]  = useState("");
  const [sending, setSending] = useState(false);
  const [botMsgs, setBotMsgs] = useState([
    { _id: "bot-0", content: "Bonjour ! 👋 Je suis l'assistant virtuel VIT AUTO. Comment puis-je vous aider aujourd'hui ?", isBot: true, createdAt: new Date().toISOString() },
  ]);
  const bottomRef = useRef(null);
  const isBot     = channel?.bot;

  const displayedMsgs = isBot ? botMsgs : messages;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayedMsgs]);

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    const userMsg = text.trim();

    if (isBot) {
      setText("");
      const userBubble = { _id: `u-${Date.now()}`, content: userMsg, isMe: true, createdAt: new Date().toISOString() };
      setBotMsgs((prev) => [...prev, userBubble]);
      setTimeout(() => {
        const reply = getAssistantResponse(userMsg);
        setBotMsgs((prev) => [...prev, { _id: `b-${Date.now()}`, content: reply, isBot: true, createdAt: new Date().toISOString() }]);
      }, 600);
      return;
    }

    // Le texte n'est effacé qu'après confirmation d'envoi — sinon un échec
    // (rate limit, session expirée, conversation supprimée) faisait disparaître
    // le message tapé sans aucune trace ni possibilité de réessayer.
    setSending(true);
    const result = await sendMessage(userMsg);
    setSending(false);
    if (result.ok) setText("");
    else error(result.message || "Message non envoyé. Réessayez.");
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };


  return (
    <>
      <div className={styles.messages}>
        {displayedMsgs.map((msg) => {
          const isMe  = msg.isMe || (msg.sender && (msg.sender._id === user?._id || msg.sender === user?._id));
          const bot   = msg.isBot;
          return <Bubble key={msg._id || msg.createdAt} msg={msg} isMe={isMe} isBot={bot} />;
        })}
        {!isBot && displayedMsgs.length === 0 && (
          <div className={styles.emptyMsg}>
            <span><MessageCircle size={16} aria-hidden="true" /></span>
            <p>Démarrez la conversation</p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
      {activeChat?.blockedByMe ? (
        <div className={styles.blockedRow}>
          <span><Ban size={16} aria-hidden="true" /> Vous avez bloqué cet utilisateur : plus aucun message n'est échangé.</span>
          <button
            type="button"
            className={styles.unblockBtn}
            onClick={async () => { const r = await setBlocked(activeChat.other?._id, false); if (!r.ok) error(r.message); }}
          >
            Débloquer
          </button>
        </div>
      ) : (
      <div className={styles.inputRow}>
        <textarea
          className={styles.input}
          placeholder="Votre message..."
          value={text}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKey}
        />
        <button className={styles.sendBtn} onClick={handleSend} disabled={!text.trim() || sending} aria-label="Envoyer">
          <SendHorizontal size={16} aria-hidden="true" />
        </button>
      </div>
      )}
    </>
  );
}

// ══════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ══════════════════════════════════════════════════════════════════════════
export default function Chat() {
  const { user, isAuthenticated } = useAuth();
  const { open, setOpen, closeChat, openOrCreateChat, selectChat, activeChat, unreadTotal, loading, setBlocked } = useChat();
  const { error } = useToast();
  const location = useLocation();

  const [view, setView]             = useState("list"); // "list" | "convo"
  const [menuActionsOpen, setMenuActionsOpen] = useState(false);
  const menuActionsRef = useRef(null);
  useEffect(() => {
    if (!menuActionsOpen) return;
    const fermer = (e) => { if (menuActionsRef.current && !menuActionsRef.current.contains(e.target)) setMenuActionsOpen(false); };
    document.addEventListener("pointerdown", fermer);
    return () => document.removeEventListener("pointerdown", fermer);
  }, [menuActionsOpen]);
  const [activeChannel, setActiveChannel] = useState(null);

  // Dérive le libellé/icône d'un canal à partir d'une conversation — factorisé
  // pour être partagé entre handleSelectChat (clic dans le widget) et l'effet
  // ci-dessous (ouverture externe, ex: "Contacter le partenaire" depuis une
  // réservation).
  const deriveChannel = (chat) => {
    const meta = CHAT_META[chat.type] || CHAT_META.client_partner;
    const isSupport = chat.type === "client_support" || chat.type === "partner_support";
    const name = isSupport
      ? meta.label
      : chat.other ? `${chat.other.firstName} ${chat.other.lastName}` : "Conversation";
    return { name, icon: meta.icon, color: meta.color };
  };

  // openOrCreateChat peut être appelé depuis en dehors de ce composant (ex:
  // Dashboard.jsx/VendorDashboard.jsx "Contacter le partenaire") — sans cet
  // effet, activeChat changeait bien côté contexte mais la vue locale restait
  // bloquée sur la liste des canaux (bug réel trouvé en audit).
  useEffect(() => {
    if (open && activeChat && activeChat._id !== activeChannel?._chatId) {
      setActiveChannel({ ...deriveChannel(activeChat), _chatId: activeChat._id });
      setView("convo");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeChat]);

  if (!isAuthenticated) return null;

  // Masquer le chat sur les pages ERP / admin
  const isHidden = HIDE_CHAT_ROUTES.some(
    (r) => location.pathname === r || location.pathname.startsWith(r)
  );
  if (isHidden) return null;

  const handleFab = () => {
    if (open) { closeChat(); setView("list"); }
    else setOpen(true);
  };

  const handleOpenChannel = async (ch) => {
    if (ch.bot) {
      setActiveChannel(ch);
      setView("convo");
    } else {
      const type = ch.type || "client_support";
      const result = await openOrCreateChat(type);
      if (result.ok) {
        setActiveChannel(ch);
        setView("convo");
      } else {
        error(result.message || "Impossible d'ouvrir cette conversation. Réessayez.");
      }
    }
  };

  const handleSelectChat = async (chat) => {
    await selectChat(chat);
    setActiveChannel({ ...deriveChannel(chat), _chatId: chat._id });
    setView("convo");
  };

  const handleBack = () => {
    setView("list");
    setActiveChannel(null);
  };

  const channelName = activeChannel?.name || "Chat";
  const channelSub  = activeChannel?.bot ? "Assistant virtuel · 24h/24" : "Conversation";

  return (
    <>
      {/* ── Bouton flottant ── */}
      <div className={styles.fab}>
        <button className={styles.fabBtn} onClick={handleFab} aria-label="Ouvrir le chat">
          {open ? <X size={24} aria-hidden="true" /> : <MessageCircle size={24} aria-hidden="true" />}
          {!open && unreadTotal > 0 && (
            <span className={styles.fabBadge}>{unreadTotal > 9 ? "9+" : unreadTotal}</span>
          )}
        </button>
      </div>

      {/* ── Fenêtre ── */}
      {open && (
        <div className={styles.window}>
          {/* Header */}
          <div className={styles.header}>
            {view === "convo" && (
              <button className={styles.headerBack} onClick={handleBack} aria-label="Retour à la liste">←</button>
            )}
            <div className={styles.headerAvatar}>
              {view === "convo"
                ? (activeChannel?.icon || <MessageCircle size={16} aria-hidden="true" />)
                : <MessageCircle size={16} aria-hidden="true" />}
            </div>
            <div className={styles.headerInfo}>
              <div className={styles.headerName}>{view === "list" ? "VIT AUTO Chat" : channelName}</div>
              <div className={styles.headerSub}>{view === "list" ? `Bonjour ${user?.firstName || ""}` : channelSub}</div>
            </div>
            {/* Signaler + bloquer l'interlocuteur : contenu généré par les
                utilisateurs (App Store 1.2). Jamais sur le support ni sur
                l'assistant, qui ne sont pas des utilisateurs. Dans un menu
                « ⋯ » : deux boutons en ligne débordaient l'en-tête sur un
                téléphone (audit 2026-09-18) et poussaient ← et ✕ hors de
                portée. */}
            {view === "convo" && activeChat?.type === "client_partner" && activeChat?.other?._id && !activeChannel?.bot && (
              <div className={styles.headerActions} ref={menuActionsRef}>
                <button
                  type="button"
                  className={styles.headerMenuBtn}
                  aria-label="Options de la conversation"
                  aria-expanded={menuActionsOpen}
                  onClick={() => setMenuActionsOpen((o) => !o)}
                >⋯</button>
                {menuActionsOpen && (
                  <div className={styles.headerMenu} role="menu">
                    {/* Le menu reste ouvert : la fenêtre de signalement vit
                        DANS ce bouton, la fermer le démonterait. */}
                    <div className={styles.headerMenuItem}>
                      <ReportButton targetType="user" targetId={activeChat.other._id} compact />
                    </div>
                    <button
                      type="button"
                      className={styles.headerMenuItem}
                      onClick={async () => {
                        setMenuActionsOpen(false);
                        const bloquer = !activeChat.blockedByMe;
                        if (bloquer && !window.confirm(`Bloquer ${channelName} ? Vous ne recevrez plus ses messages et il ne recevra plus les vôtres.`)) return;
                        const r = await setBlocked(activeChat.other._id, bloquer);
                        if (!r.ok) error(r.message);
                      }}
                    >
                      {activeChat.blockedByMe ? "Débloquer cet utilisateur" : "Bloquer cet utilisateur"}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button className={styles.headerClose} onClick={handleFab} aria-label="Fermer la messagerie">✕</button>
          </div>

          {/* Corps */}
          {loading ? (
            <div className={styles.loadingMsg}>Chargement...</div>
          ) : view === "list" ? (
            <ChannelList
              onSelect={handleSelectChat}
              onOpenChannel={handleOpenChannel}
              user={user}
            />
          ) : (
            <ConversationView channel={activeChannel} />
          )}
        </div>
      )}
    </>
  );
}
