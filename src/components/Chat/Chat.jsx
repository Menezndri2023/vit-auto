import Ico from "../Icone/Ico";
import { useState, useRef, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useToast } from "../../context/ToastContext";
import { useI18n } from "../../context/I18nContext";
import { localeDe } from "../../utils/localeLangue";
import { repondre, repondreIntention, accueil } from "./assistant/assistant";
import { LIBELLES, suggestionsPour } from "./assistant/connaissances";
import { texte } from "./assistant/moteur";
import useContexteAssistant from "./assistant/useContexteAssistant";
import ReportButton from "../ReportButton/ReportButton";
import { Ban, Bot, Handshake, Headphones, MessageCircle, SendHorizontal, X } from "lucide-react";
import styles from "./Chat.module.css";

// Routes sans chat FAB (admin ERP gère son propre support)
const HIDE_CHAT_ROUTES = ["/admin", "/stats", "/contract/"];

const timeAgo = (dateStr, t, lang) => {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(diff / 3600000);
  if (m < 1)  return t("fin.nb.instant");
  if (m < 60) return `${m}min`;
  if (h < 24) return `${h}h`;
  return new Date(dateStr).toLocaleDateString(localeDe(lang), { day: "2-digit", month: "short" });
};

const CHANNELS = [
  { id: "assistant", icon: <Bot size={16} aria-hidden="true" />, name: "fen.chat.assistant", desc: "fen.chat.assistantDesc", color: "#ecfdf5", bot: true },
  { id: "support",   icon: <Headphones size={16} aria-hidden="true" />, name: "fen.chat.service",   desc: "fen.chat.serviceDesc",   color: "#f0f6ff", type: "client_support" },
];

// Libellé et icône selon le type de conversation
const CHAT_META = {
  client_partner:  { icon: <Handshake size={16} aria-hidden="true" />, label: "fen.chat.partenaire", color: "#f4f6fb" },
  client_support:  { icon: <Headphones size={16} aria-hidden="true" />, label: "fen.chat.serviceVit", color: "#f0f6ff" },
  partner_support: { icon: <Headphones size={16} aria-hidden="true" />, label: "fen.chat.supportPart", color: "#fff7ed" },
};

// « **gras** » des réponses de l'assistant : affiché en gras, plus avec les
// astérisques (2026-12-15). Aucun HTML n'est interprété.
function avecGras(contenu) {
  return String(contenu || "").split(/(\*\*[^*]+\*\*)/g).map((m, i) =>
    m.startsWith("**") && m.endsWith("**") ? <strong key={i}>{m.slice(2, -2)}</strong> : m);
}

// ── Composant message individuel ──────────────────────────────────────────
function Bubble({ msg, isMe, isBot, lang, onLien, onHumain }) {
  const { t } = useI18n();
  const cls = isMe ? styles.bubbleMine : isBot ? styles.bubbleBot : styles.bubbleOther;
  return (
    <div className={`${styles.bubble} ${cls}`}>
      {!isMe && !isBot && msg.sender && (
        <div className={styles.bubbleSender}>
          {msg.sender.role === "admin"
            ? <><Headphones size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {t("fen.chat.serviceVit")}</>
            : `${msg.sender.firstName} ${msg.sender.lastName}`}
        </div>
      )}
      {isBot && <div className={styles.bubbleSender}><Bot size={16} aria-hidden="true" /> {texte(LIBELLES.titre, lang)}</div>}
      <span style={{ whiteSpace: "pre-wrap" }}>{isBot ? avecGras(msg.content) : msg.content}</span>
      {isBot && (msg.liens?.length > 0 || msg.proposerHumain) && (
        <div className={styles.botLiens}>
          {(msg.liens || []).map((l) => (
            <Link key={l.to} to={l.to} className={styles.botLien} onClick={onLien}>{texte(l.libelle, lang)}</Link>
          ))}
          {msg.proposerHumain && (
            <button type="button" className={styles.botHumain} onClick={() => onHumain?.(msg.question)}>
              <Headphones size={14} aria-hidden="true" /> {texte(LIBELLES.humain, lang)}
            </button>
          )}
        </div>
      )}
      {isMe
        ? <div className={styles.bubbleTime}>{timeAgo(msg.createdAt, t, lang)}</div>
        : <div className={styles.bubbleTimeOther}>{timeAgo(msg.createdAt, t, lang)}</div>
      }
    </div>
  );
}

// ── Vue : liste des canaux / conversations ────────────────────────────────
function ChannelList({ onSelect, onOpenChannel, user }) {
  const { t } = useI18n();
  const { chats } = useChat();

  // Toutes les conversations réelles déjà ouvertes (tous types)
  const existingChats = chats.filter((c) =>
    c.type === "client_partner" ||
    c.type === "client_support"  ||
    c.type === "partner_support"
  );

  // Canaux "Assistance" à afficher selon le rôle — un visiteur n'a que
  // l'assistant (2026-12-15) : écrire à l'équipe demande un compte.
  const visibleChannels = !user
    ? [CHANNELS[0]]
    : user?.role === "partenaire"
    ? [
        CHANNELS[0], // assistant
        { id: "partner_support", icon: <Headphones size={16} aria-hidden="true" />, name: "fen.chat.supportPart", desc: "fen.chat.supportPartDesc", color: "#fff7ed", type: "partner_support" },
      ]
    : CHANNELS; // assistant + service client pour clients
  // Noms et descriptions sont des clés : traduits ici, une fois pour toute la suite.
  const canauxTraduits = visibleChannels.map((ch) => ({ ...ch, name: t(ch.name), desc: t(ch.desc) }));

  return (
    <div className={styles.channelList}>
      <div className={styles.divider}>{t("fen.chat.assistance")}</div>
      {canauxTraduits.map((ch) => (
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
          <div className={styles.divider}>{t("fen.chat.actives")}</div>
          {existingChats.map((c) => {
            const meta     = CHAT_META[c.type] || CHAT_META.client_partner;
            const other    = c.other;
            // Pour les conversations support, afficher "Service Client VIT AUTO"
            const isSupport = c.type === "client_support" || c.type === "partner_support";
            const name     = isSupport
              ? t(meta.label)
              : other ? `${other.firstName} ${other.lastName}` : t("fen.chat.partenaire");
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
function ConversationView({ channel, onHumain, onLien }) {
  const { t } = useI18n();
  const { user }   = useAuth();
  const { messages, sendMessage, activeChat, setBlocked } = useChat();
  const { error }  = useToast();
  // Vers un humain : la question posée à l'assistant est déjà recopiée.
  const [text, setText]  = useState(channel?.prefill || "");
  // Le canal peut recevoir la question APRÈS le montage (ouverture du support
  // par openOrCreateChat, puis recopie) : on la place alors dans la saisie.
  useEffect(() => { if (channel?.prefill) setText(channel.prefill); }, [channel?.prefill]);
  const [sending, setSending] = useState(false);
  const isBot     = channel?.bot;
  // Assistant contextuel (2026-12-15) : rôle, page, langue et état réel du
  // compte (identité, dossier, demandes, réservations) — voir assistant/.
  const ctx = useContexteAssistant(!!isBot);
  const lang = ctx.lang;
  const [botMsgs, setBotMsgs] = useState([]);
  const bottomRef = useRef(null);

  // Message d'ouverture recalculé quand le contexte arrive (réservations,
  // demandes, dossier), tant que la conversation n'a pas commencé.
  const ouverture = accueil(ctx);
  const cleOuverture = `${ouverture.texte}|${ouverture.liens.map((l) => l.to).join(",")}`;
  useEffect(() => {
    if (!isBot) return;
    setBotMsgs((prev) => (prev.length > 1 ? prev : [{ _id: "bot-0", content: ouverture.texte, liens: ouverture.liens, isBot: true, createdAt: new Date().toISOString() }]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBot, cleOuverture]);

  const displayedMsgs = isBot ? botMsgs : messages;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayedMsgs]);

  const ajouterReponse = (question, r) => {
    if (r.action === "humain") {
      const ok = onHumain?.(question);
      if (ok === false) {
        setBotMsgs((prev) => [...prev, { _id: `b-${Date.now()}`, content: texte(LIBELLES.connexionHumain, lang), isBot: true, createdAt: new Date().toISOString(),
          liens: [{ libelle: LIBELLES.seConnecter, to: "/login" }, { libelle: LIBELLES.creerCompte, to: "/register" }, { libelle: LIBELLES.centreAide, to: "/help" }] }]);
      }
      return;
    }
    setBotMsgs((prev) => [...prev, { _id: `b-${Date.now()}`, content: r.texte, liens: r.liens, proposerHumain: r.proposerHumain, question, isBot: true, createdAt: new Date().toISOString() }]);
  };

  const demander = (question, intentionId) => {
    const userBubble = { _id: `u-${Date.now()}`, content: question, isMe: true, createdAt: new Date().toISOString() };
    setBotMsgs((prev) => [...prev, userBubble]);
    const r = intentionId ? repondreIntention(intentionId, ctx) : repondre(question, ctx);
    setTimeout(() => ajouterReponse(question, r), 350);
  };

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    const userMsg = text.trim();

    if (isBot) {
      setText("");
      demander(userMsg);
      return;
    }

    // Le texte n'est effacé qu'après confirmation d'envoi — sinon un échec
    // (rate limit, session expirée, conversation supprimée) faisait disparaître
    // le message tapé sans aucune trace ni possibilité de réessayer.
    setSending(true);
    const result = await sendMessage(userMsg);
    setSending(false);
    if (result.ok) setText("");
    else error(result.message || t("fen.chat.nonEnvoye"));
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const suggestions = isBot ? suggestionsPour(ctx) : [];

  return (
    <>
      <div className={styles.messages}>
        {displayedMsgs.map((msg) => {
          const isMe  = msg.isMe || (msg.sender && (msg.sender._id === user?._id || msg.sender === user?._id));
          const bot   = msg.isBot;
          return <Bubble key={msg._id || msg.createdAt} msg={msg} isMe={isMe} isBot={bot} lang={lang} onLien={onLien} onHumain={(q) => ajouterReponse(q, { action: "humain" })} />;
        })}
        {!isBot && displayedMsgs.length === 0 && (
          <div className={styles.emptyMsg}>
            <span><MessageCircle size={16} aria-hidden="true" /></span>
            <p>{t("fen.chat.demarrer")}</p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
      {isBot && suggestions.length > 0 && (
        <div className={styles.suggestions} aria-label={texte(LIBELLES.suggestions, lang)}>
          {suggestions.map((it) => (
            <button key={it.id} type="button" className={styles.suggestion} onClick={() => demander(texte(it.question, lang), it.id)}>
              {texte(it.question, lang)}
            </button>
          ))}
        </div>
      )}
      {activeChat?.blockedByMe && !isBot ? (
        <div className={styles.blockedRow}>
          <span><Ban size={16} aria-hidden="true" /> {t("fen.chat.bloque")}</span>
          <button
            type="button"
            className={styles.unblockBtn}
            onClick={async () => { const r = await setBlocked(activeChat.other?._id, false); if (!r.ok) error(r.message); }}
          >
            {t("fen.chat.debloquer")}
          </button>
        </div>
      ) : (
      <div className={styles.inputRow}>
        <textarea
          className={styles.input}
          placeholder={isBot ? texte(LIBELLES.placeholder, lang) : t("fen.chat.votreMessage")}
          aria-label={isBot ? texte(LIBELLES.placeholder, lang) : t("fen.chat.votreMessageAria")}
          value={text}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKey}
        />
        <button className={styles.sendBtn} onClick={handleSend} disabled={!text.trim() || sending} aria-label={t("chat.send")}>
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
  const { t } = useI18n();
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
      ? t(meta.label)
      : chat.other ? `${chat.other.firstName} ${chat.other.lastName}` : t("fen.chat.conversation");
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

  // Visiteur (2026-12-15) : ouverture depuis la barre du bas → directement
  // l'assistant, seul canal disponible sans compte.
  useEffect(() => {
    if (open && !isAuthenticated && view === "list") { setActiveChannel(CHANNELS[0]); setView("convo"); }
  }, [open, isAuthenticated, view]);

  // Masquer le chat sur les pages ERP / admin
  const isHidden = HIDE_CHAT_ROUTES.some(
    (r) => location.pathname === r || location.pathname.startsWith(r)
  );
  if (isHidden) return null;

  const handleFab = () => {
    if (open) { closeChat(); setView("list"); }
    else {
      // Visiteur : seul l'assistant existe, on l'ouvre directement.
      if (!isAuthenticated) { setActiveChannel(CHANNELS[0]); setView("convo"); }
      setOpen(true);
    }
  };

  // « Parler à un humain » depuis l'assistant : ouvre le canal du rôle
  // (Service Client ou Support Partenaires) avec la question recopiée.
  // Renvoie false pour un visiteur, qui reçoit alors les liens de connexion.
  const versHumain = (question) => {
    if (!isAuthenticated) return false;
    const canal = user?.role === "partenaire"
      ? { id: "partner_support", icon: <Headphones size={16} aria-hidden="true" />, name: t("fen.chat.supportPart"), color: "#fff7ed", type: "partner_support" }
      : { ...CHANNELS[1], name: t(CHANNELS[1].name), desc: t(CHANNELS[1].desc) };
    openOrCreateChat(canal.type).then((r) => {
      if (r.ok) { setActiveChannel({ ...canal, prefill: question || "", _chatId: r.chat?._id }); setView("convo"); }
      else error(r.message || t("fen.chat.ouvrirKo"));
    });
    return true;
  };

  // Un lien suivi depuis l'assistant ferme la fenêtre sur mobile, où elle
  // couvre toute la page ; sur ordinateur elle reste ouverte à côté.
  const surLien = () => { if (window.matchMedia?.("(max-width: 900px)").matches) { closeChat(); setView("list"); } };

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
        error(result.message || t("fen.chat.ouvrirKo"));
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

  // Nom de canal : clé (canal prédéfini) ou nom de personne, que t() renvoie tel quel.
  const channelName = activeChannel?.name ? t(activeChannel.name) : "Chat";
  const channelSub  = activeChannel?.bot ? t("fen.chat.virtuel") : t("fen.chat.conversation");

  return (
    <>
      {/* ── Bouton flottant ── */}
      <div className={styles.fab}>
        <button className={styles.fabBtn} onClick={handleFab} aria-label={t("chat.open")}>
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
              <button className={styles.headerBack} onClick={handleBack} aria-label={t("chat.backToList")}>←</button>
            )}
            <div className={styles.headerAvatar}>
              {view === "convo"
                ? (activeChannel?.icon || <MessageCircle size={16} aria-hidden="true" />)
                : <MessageCircle size={16} aria-hidden="true" />}
            </div>
            <div className={styles.headerInfo}>
              <div className={styles.headerName}>{view === "list" ? "VIT AUTO Chat" : channelName}</div>
              <div className={styles.headerSub}>{view === "list" ? t("fen.chat.bonjour", { name: user?.firstName || "" }) : channelSub}</div>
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
                  aria-label={t("chat.options")}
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
                        if (bloquer && !window.confirm(t("fen.chat.confirmBloquer", { name: channelName }))) return;
                        const r = await setBlocked(activeChat.other._id, bloquer);
                        if (!r.ok) error(r.message);
                      }}
                    >
                      {activeChat.blockedByMe ? t("fen.chat.debloquerUser") : t("fen.chat.bloquerUser")}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button className={styles.headerClose} onClick={handleFab} aria-label={t("chat.close")}>✕</button>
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
            <ConversationView key={activeChannel?._chatId || activeChannel?.id || "convo"} channel={activeChannel} onHumain={versHumain} onLien={surLien} />
          )}
        </div>
      )}
    </>
  );
}
