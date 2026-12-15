import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { Car, ClipboardList, House, LayoutDashboard, LogIn, MessageCircle, PlusCircle, Sailboat, UserRound } from "lucide-react";
import { lienPublication } from "../../constants/espacePartenaire";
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

  const { pathname, search } = useLocation();
  const espaceCompte = !isAuthenticated ? "/login" : isAdmin ? "/admin" : isPartner ? "/vendor/dashboard" : user?.role === "prestataire" ? "/transit" : "/dashboard";

  const navClass = ({ isActive }) => `${styles.item} ${isActive ? styles.active : ""}`;
  const classe = (actif) => `${styles.item} ${actif ? styles.active : ""}`;

  // Partenaire (2026-12-10) : barre d'OUTIL MÉTIER — son espace, ses commandes,
  // publier, discuter, son compte. « Mon compte » mène au profil et aux
  // réglages, plus au même endroit que « Mon espace » (remarque de l'exploitant).
  if (isAuthenticated && user?.role === "partenaire") {
    const surEspace = pathname === "/vendor/dashboard";
    const surCommandes = surEspace && new URLSearchParams(search).get("tab") === "commandes";
    return (
      <nav className={styles.bar} aria-label={t("nav.mainNav")}>
        <NavLink to="/vendor/dashboard" end className={() => classe(surEspace && !surCommandes)}>
          <span className={styles.icon}><LayoutDashboard size={18} aria-hidden="true" /></span>
          <span className={styles.label}>{t("nav.mySpace")}</span>
        </NavLink>
        <NavLink to="/vendor/dashboard?tab=commandes" className={() => classe(surCommandes)}>
          <span className={styles.icon}><ClipboardList size={18} aria-hidden="true" /></span>
          <span className={styles.label}>{t("nav.orders")}</span>
        </NavLink>
        <NavLink to={lienPublication(user)} className={() => classe(pathname.startsWith("/vendor") && pathname !== "/vendor/dashboard" && !pathname.startsWith("/vendor/pro") && !pathname.startsWith("/vendor/dossier"))}>
          <span className={styles.icon}><PlusCircle size={18} aria-hidden="true" /></span>
          <span className={styles.label}>{t("nav.publish")}</span>
        </NavLink>
        <button className={styles.item} onClick={() => setChatOpen(true)}>
          <span className={styles.icon}>
            <MessageCircle size={18} aria-hidden="true" />
            {unreadTotal > 0 && <span className={styles.badge}>{unreadTotal > 9 ? "9+" : unreadTotal}</span>}
          </span>
          <span className={styles.label}>{t("nav.chat")}</span>
        </button>
        <NavLink to="/profile" className={navClass}>
          <span className={styles.icon}><UserRound size={18} aria-hidden="true" /></span>
          <span className={styles.label}>{t("nav.account")}</span>
        </NavLink>
      </nav>
    );
  }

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
          // Visiteur (2026-12-15) : l'assistant lui répond sans compte ; écrire
          // à l'équipe, lui, demande toujours de se connecter.
          onClick={() => setChatOpen(true)}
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
