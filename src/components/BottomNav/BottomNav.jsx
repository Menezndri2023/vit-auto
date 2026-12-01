import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { Car, House, LogIn, MessageCircle, Sailboat, UserRound } from "lucide-react";
import styles from "./BottomNav.module.css";
import { useI18n } from "../../context/I18nContext";

// Barre d'onglets mobile — remplace le menu hamburger sur petit écran.
// Navbar reste montée en parallèle (logo, notifications, langue) : voir Layout.jsx.
export default function BottomNav() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { setOpen: setChatOpen, unreadTotal } = useChat();

  const isPartner = user?.role === "partenaire" || user?.role === "admin";
  const isAdmin   = user?.role === "admin";

  const espaceCompte = !isAuthenticated ? "/login" : isAdmin ? "/admin" : isPartner ? "/vendor/dashboard" : user?.role === "prestataire" ? "/transit" : "/dashboard";

  const navClass = ({ isActive }) => `${styles.item} ${isActive ? styles.active : ""}`;

  return (
    <>
      <nav className={styles.bar} aria-label={t("nav.mainNav")}>
        <NavLink to="/" end className={navClass}>
          <span className={styles.icon}><House size={18} aria-hidden="true" /></span>
          <span className={styles.label}>{t("nav.home")}</span>
        </NavLink>

        <NavLink to="/catalogue" className={navClass}>
          <span className={styles.icon}><Car size={18} aria-hidden="true" /></span>
          <span className={styles.label}>{t("nav.catalogue")}</span>
        </NavLink>

        {/* Section OTHERS (activités : Quad, Surf, Montgolfière, Jetski, Jet
            privé, Bateau...) — remplace l'ancien onglet "❤️ Favoris" (déplacé
            dans le tableau de bord client, voir Dashboard.jsx). Ouvert à
            tous, parcourir le catalogue ne nécessite jamais de compte. */}
        <button className={styles.item} onClick={() => navigate("/catalogue?mode=Autres")}>
          <span className={styles.icon}><Sailboat size={18} aria-hidden="true" /></span>
          {/* Libellé abrégé : les 5 onglets se partagent la largeur à égalité
              (voir .item flex:1) — "Activités et Loisirs" en entier y
              passait sur 2 lignes, seul onglet plus haut que les autres. */}
          <span className={styles.label}>{t("nav.leisure")}</span>
        </button>

        <button
          className={styles.item}
          onClick={() => (isAuthenticated ? setChatOpen(true) : navigate("/login"))}
        >
          <span className={styles.icon}>
            <MessageCircle size={18} aria-hidden="true" />
            {unreadTotal > 0 && <span className={styles.badge}>{unreadTotal > 9 ? "9+" : unreadTotal}</span>}
          </span>
          <span className={styles.label}>{t("nav.chat")}</span>
        </button>

        {/* « Compte » (2026-12-01) : remplace les onglets Profil et Plus, qui
            doublaient le menu du compte de la barre du haut. Mène à l'espace
            propre au profil — tableau de bord client, espace partenaire,
            administration — ou à la connexion pour un visiteur. */}
        <NavLink to={espaceCompte} className={navClass}>
          <span className={styles.icon}>{isAuthenticated ? <UserRound size={18} aria-hidden="true" /> : <LogIn size={18} aria-hidden="true" />}</span>
          <span className={styles.label}>{isAuthenticated ? t("nav.account") : t("nav.login")}</span>
        </NavLink>
      </nav>
    </>
  );
}
