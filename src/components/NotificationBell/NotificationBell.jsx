import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../../context/NotificationContext";
import { useAuth } from "../../context/AuthContext";
import { BadgeCheck, Ban, Banknote, Bell, BellOff, BellRing, Car, CheckCircle2, Flag, IdCard, MessageCircle, Package, Star, Volume2, XCircle } from "lucide-react";
import styles from "./NotificationBell.module.css";
import { useFermetureExterieure } from "../../hooks/useFermetureExterieure";

// Les titres enregistrés commencent souvent par un émoji (repris des e-mails et
// des notifications push) : dans la cloche, l'icône du type le remplace déjà.
// Affichage seulement, la donnée n'est pas modifiée.
const sansEmojiDeTete = (t) => String(t || "").replace(/^(\p{Extended_Pictographic}|\u200d|\ufe0f)+\s*/u, "");

const TYPE_ICONS = {
  booking_confirmed: <CheckCircle2 size={18} aria-hidden="true" />,
  booking_cancelled: <XCircle size={18} aria-hidden="true" />,
  booking_completed: <Flag size={18} aria-hidden="true" />,
  new_booking: <Package size={18} aria-hidden="true" />,
  new_review: <Star size={18} aria-hidden="true" />,
  payment_received: <Banknote size={18} aria-hidden="true" />,
  listing_approved: <BadgeCheck size={18} aria-hidden="true" />,
  listing_rejected: <Ban size={18} aria-hidden="true" />,
  new_vehicle: <Car size={18} aria-hidden="true" />,
  new_driver: <IdCard size={18} aria-hidden="true" />,
  new_message: <MessageCircle size={18} aria-hidden="true" />,
  system:            "ℹ️",
};

const timeAgo = (dateStr) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(diff / 3600000);
  const d = Math.floor(diff / 86400000);
  if (m < 1)  return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (h < 24) return `il y a ${h}h`;
  return `il y a ${d}j`;
};

export default function NotificationBell() {
  const {
    notifications, unreadCount,
    soundEnabled, toggleSound, previewSound, previewAlerte,
    markAsRead, markAllAsRead, deleteNotification,
  } = useNotifications();
  const { user } = useAuth();
  const estAdmin = user?.role === "admin";

  const [open,     setOpen]     = useState(false);
  const [ringing,  setRinging]  = useState(false);
  const panelRef   = useRef(null);
  const prevCount  = useRef(unreadCount);
  const navigate   = useNavigate();

  // Animation cloche quand nouvelles notifications
  useEffect(() => {
    if (unreadCount > prevCount.current) {
      setRinging(true);
      const t = setTimeout(() => setRinging(false), 700);
      prevCount.current = unreadCount;
      return () => clearTimeout(t);
    }
    prevCount.current = unreadCount;
  }, [unreadCount]);

  // Fermeture au clic extérieur — voir hooks/useFermetureExterieure : sur
  // `click` et non `mousedown`, sinon le premier appui d'un téléphone ne sert
  // qu'à fermer. `panelRef` enveloppe le bouton de la cloche, donc l'ouvrir ne
  // déclenche pas la fermeture.
  useFermetureExterieure(panelRef, open, () => setOpen(false));

  const handleClick = async (notif) => {
    if (!notif.lu) await markAsRead(notif._id);
    setOpen(false);
    if (notif.lien) navigate(notif.lien);
  };

  const recent = notifications.slice(0, 15);

  return (
    <div className={styles.wrapper} ref={panelRef}>
      <button
        className={`${styles.bell} ${ringing ? styles.bellRinging : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} non lues)` : ""}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" width="22" height="22">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className={styles.badge}>{unreadCount > 9 ? "9+" : unreadCount}</span>
        )}
      </button>

      {open && (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelHeaderLeft}>
              <span className={styles.panelTitle}>Notifications</span>
              {unreadCount > 0 && (
                <span style={{ background: "#eff6ff", color: "#2563eb", fontSize: "0.72rem",
                  fontWeight: 700, borderRadius: "10px", padding: "1px 7px" }}>
                  {unreadCount}
                </span>
              )}
            </div>
            <div className={styles.panelHeaderRight}>
              <button
                className={styles.soundBtn}
                onClick={(e) => { e.stopPropagation(); previewSound(); }}
                title="Écouter la sonorité de notification VIT AUTO"
                aria-label="Écouter la sonorité de notification"
              >
                <Volume2 size={16} aria-hidden="true" />
              </button>
              {estAdmin && previewAlerte && (
                <button
                  className={styles.soundBtn}
                  onClick={(e) => { e.stopPropagation(); previewAlerte(); }}
                  title="Écouter l'alerte admin (litige, paiement à vérifier, signalement, panne)"
                  aria-label="Écouter l'alerte admin"
                >
                  <BellRing size={16} aria-hidden="true" />
                </button>
              )}
              <button
                className={`${styles.soundBtn} ${soundEnabled ? styles.soundBtnOn : styles.soundBtnOff}`}
                onClick={(e) => { e.stopPropagation(); toggleSound(); }}
                title={soundEnabled ? "Son activé — cliquer pour désactiver" : "Son désactivé — cliquer pour activer"}
              >
                {soundEnabled ? <Bell size={16} aria-hidden="true" /> : <BellOff size={16} aria-hidden="true" />}
              </button>
              {unreadCount > 0 && (
                <button className={styles.markAllBtn} onClick={markAllAsRead}>
                  Tout lu
                </button>
              )}
            </div>
          </div>

          {recent.length === 0 ? (
            <div className={styles.empty}>
              <span><Bell size={16} aria-hidden="true" /></span>
              <p>Aucune notification</p>
            </div>
          ) : (
            <ul className={styles.list}>
              {recent.map((n) => (
                <li
                  key={n._id}
                  className={`${styles.item} ${!n.lu ? styles.itemUnread : ""}`}
                  onClick={() => handleClick(n)}
                >
                  <span className={styles.itemIcon}>{TYPE_ICONS[n.type] || <Bell size={16} aria-hidden="true" />}</span>
                  <div className={styles.itemContent}>
                    <p className={styles.itemTitle}>{sansEmojiDeTete(n.titre)}</p>
                    <p className={styles.itemMsg}>{n.message}</p>
                    <span className={styles.itemTime}>{timeAgo(n.createdAt)}</span>
                  </div>
                  <button
                    className={styles.delBtn}
                    onClick={(e) => { e.stopPropagation(); deleteNotification(n._id); }}
                    aria-label="Supprimer"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
