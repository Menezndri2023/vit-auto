import { useState, useRef } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import NotificationBell from "../NotificationBell/NotificationBell";
import LanguageSelector from "../LanguageSelector/LanguageSelector";
import VitAutoLogo from "../Logo/VitAutoLogo";
import useIsMobile from "../../hooks/useIsMobile";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS } from "../../constants/activityTypes";
import { Handshake, LogIn, MessageCircle, Package, Sailboat, Settings, Ship, ShoppingCart, UserPlus, UserRound, LayoutDashboard, LogOut } from "lucide-react";
import styles from "./Navbar.module.css";
import { useFermetureExterieure } from "../../hooks/useFermetureExterieure";
import { useI18n } from "../../context/I18nContext";

const Navbar = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { user, isAuthenticated, logout } = useAuth();
  const { count: cartCount } = useCart();
  const [menuOpen, setMenuOpen]       = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  const menuRef = useRef(null);
  // Section OTHERS (activités culturelles/loisir — Quad, Surf, Montgolfière,
  // Jetski, Jet privé, Bateau...) — remplace l'ancien lien navbar "❤️
  // Favoris" (déplacé dans le tableau de bord client, voir Dashboard.jsx).
  const [activitiesOpen, setActivitiesOpen] = useState(false);
  const activitiesRef = useRef(null);
  const isPartner = user?.role === "partenaire" || user?.role === "admin";
  const isAdmin   = user?.role === "admin";
  const isPrestataire = user?.role === "prestataire";

  const navLink = ({ isActive }) => isActive ? styles.active : undefined;

  // Menu mobile (burger) : se ferme à Échap ou au toucher hors du menu — il
  // restait ouvert tant qu'on ne cliquait pas un lien ou la croix.
  // `touchstart` fermait le menu AVANT que le doigt ne se lève : le clic visé
  // n'atteignait plus rien et il fallait appuyer deux fois. Voir
  // hooks/useFermetureExterieure.
  useFermetureExterieure(menuRef, menuOpen, () => setMenuOpen(false));

  // Fermer le dropdown si clic en dehors
  useFermetureExterieure(dropdownRef, dropdownOpen, () => setDropdownOpen(false));

  useFermetureExterieure(activitiesRef, activitiesOpen, () => setActivitiesOpen(false));

  const goToActivity = (activityType) => {
    setActivitiesOpen(false);
    setMenuOpen(false);
    const params = new URLSearchParams({ mode: "Autres" });
    if (activityType) params.set("activityType", activityType);
    navigate(`/catalogue?${params.toString()}`);
  };

  return (
    <nav className={styles.navbar} ref={menuRef}>
      {/* Logo */}
      <div className={styles.logo} onClick={() => navigate("/")} style={{ cursor: "pointer" }}>
        {/* Le logo dimensionne son texte d'après l'icône (styles en ligne) :
            on le réduit par la prop plutôt que par un !important en CSS. */}
        <VitAutoLogo iconSize={isMobile ? 32 : 40} variant="white" showText tagline={false} />
      </div>

      {/* Liens principaux — sur mobile, c'est le menu ouvert par le burger */}
      <ul id="navigation-principale" className={`${styles.navLinks} ${menuOpen ? styles.navOpen : ""}`}>
        <li><NavLink to="/" end className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.home")}</NavLink></li>
        <li><NavLink to="/catalogue" className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.catalogue")}</NavLink></li>

        {/* Import/Export N'EST PAS ici, volontairement. Elle y a figuré
            brièvement — au motif qu'elle n'était accessible que par le pied de
            page — puis a été retirée : le catalogue porte déjà un mode
            Import/Export, et un second point d'entrée dans la barre principale
            encombrait la navigation sans rien ouvrir de neuf. L'accès reste
            assuré par le catalogue et par le pied de page, mieux structuré.
            Une barre de navigation se juge à ce qu'on en retire. */}

        {/* Services (assurance, financement, transport…) : réservé jusqu'ici
            aux visiteurs NON connectés, ce qui revenait à le retirer du menu
            au moment précis où le client devient susceptible d'y souscrire. */}
        <li><NavLink to="/services" className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.services")}</NavLink></li>

        {/* Liens visibles uniquement par les partenaires */}
        {isPartner && (
          <>
            {/* end = exact match /vendor seulement, pas /vendor/dashboard */}
            <li><NavLink to="/vendor" end className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.publish")}</NavLink></li>
            <li><NavLink to="/vendor/dashboard" className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.mySpace")}</NavLink></li>
          </>
        )}

        {isAdmin && (
          <li>
            <NavLink to="/admin" onClick={() => setMenuOpen(false)}
              style={({ isActive }) => ({
                background: isActive ? "#0f1b3f" : "linear-gradient(135deg,#0f1b3f,#1e40af)",
                color: "#fff",
                border: "none",
                borderRadius: "0.5rem",
                padding: "0.35rem 1rem",
                fontWeight: 800,
                fontSize: "0.82rem",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                boxShadow: "0 2px 8px rgba(15,27,63,0.25)",
                letterSpacing: "0.02em",
              })}>
              <Settings size={16} aria-hidden="true" /> Panel Admin
            </NavLink>
          </li>
        )}

        {/* Tableau de bord : clients uniquement */}
        {isAuthenticated && !isPartner && (
          <li><NavLink to="/dashboard" className={navLink} title={t("nav.dashboard")} onClick={() => setMenuOpen(false)}><LayoutDashboard size={16} aria-hidden="true" /> <span className={styles.lienTexte}>{t("nav.dashboard")}</span></NavLink></li>
        )}

        {/* Section Activités et Loisirs — ouverte à tous (pas de garde
            isAuthenticated : parcourir le catalogue ne nécessite jamais de
            compte, voir Catalogue.jsx). Grande barre (bureau) uniquement :
            retirée du menu burger mobile, où l'onglet Loisirs de la barre du
            bas la remplace (décision de l'exploitant, 2026-09-12). */}
        <li className={`${styles.activitiesDropdownWrapper} ${styles.desktopOnly}`} ref={activitiesRef}>
          <button
            type="button"
            className={`${styles.activitiesTrigger} ${activitiesOpen ? styles.activitiesTriggerOpen : ""}`}
            onClick={() => setActivitiesOpen((o) => !o)}
            title={t("nav.leisure")}
          >
            <Sailboat size={16} aria-hidden="true" /> <span className={styles.lienTextePrincipal}>{t("nav.leisure")}</span>
          </button>
          {activitiesOpen && (
            <>
              {/* Toile de fond : commence sous la navbar (jamais par-dessus),
                  qui reste donc pleinement visible et utilisable — rend
                  explicite que c'est un état d'overlay volontaire plutôt
                  qu'un panneau qui cache le reste du site sans raison. */}
              <div className={styles.activitiesBackdrop} onClick={() => setActivitiesOpen(false)} />
              <div className={styles.activitiesMenu}>
                <div className={styles.activitiesMenuHeader}>
                  <span className={styles.activitiesMenuTitle}>{t("nav.leisureMenu")}</span>
                  <button className={styles.activitiesMenuAll} onClick={() => goToActivity(null)}>
                    {t("nav.allActivities")}
                  </button>
                </div>
                <div className={styles.activitiesGrid}>
                  {ACTIVITY_TYPES.filter((t) => t !== "AUTRE").map((t) => (
                    <button key={t} className={styles.activitiesGridItem} onClick={() => goToActivity(t)}>
                      <span className={styles.activitiesGridIcon}>{ACTIVITY_TYPE_ICONS[t] || "🎟️"}</span>
                      <span>{ACTIVITY_TYPE_LABELS[t] || t}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </li>

        {isAuthenticated && !isPartner && (
          <li>
            <NavLink to="/cart" className={navLink} title={t("nav.cart")} onClick={() => setMenuOpen(false)}>
              <ShoppingCart size={16} aria-hidden="true" /> <span className={styles.lienTexte}>{t("nav.cart")}</span>{cartCount > 0 ? ` (${cartCount})` : ""}
            </NavLink>
          </li>
        )}

        {/* Suivi des achats Import/Export (escrow, inspection, livraison) — jusqu'ici
            accessible uniquement en tapant l'URL ou depuis une transaction déjà
            ouverte, aucun lien de menu n'y menait. */}
        {isPrestataire && (
          <li><NavLink to="/transit" className={navLink} title={t("nav.transit")} onClick={() => setMenuOpen(false)}><Ship size={16} aria-hidden="true" /> <span className={styles.lienTexte}>{t("nav.transit")}</span></NavLink></li>
        )}
        {isAuthenticated && !isPartner && !isPrestataire && (
          <li><NavLink to="/import-export/dashboard" className={navLink} title={t("nav.myPurchases")} onClick={() => setMenuOpen(false)}><Package size={16} aria-hidden="true" /> <span className={styles.lienTexte}>{t("nav.myPurchases")}</span></NavLink></li>
        )}
        {/* Suivi des dossiers d'import (accompagnement VIT AUTO), 2026-10-07. */}
        {isAuthenticated && !isPartner && !isPrestataire && (
          <li><NavLink to="/mes-importations" className={navLink} title={t("nav.myImports")} onClick={() => setMenuOpen(false)}><Ship size={16} aria-hidden="true" /> <span className={styles.lienTexte}>{t("nav.myImports")}</span></NavLink></li>
        )}

        {/* ── Menu mobile, connecté : profil, aide, déconnexion — le badge
            profil et « Déconnexion » de la barre sont masqués sous 900 px,
            le menu burger doit donc les porter lui-même (cohérence avec le
            menu non connecté ci-dessous). ── */}
        {isAuthenticated && (
          <>
            <li className={styles.mobileDivider} />
            <li className={styles.mobileOnly}>
              <NavLink to="/profile" className={navLink} onClick={() => setMenuOpen(false)}>
                {isPartner ? <Handshake size={16} aria-hidden="true" /> : <UserRound size={16} aria-hidden="true" />} {t("nav.myProfile")}{user?.firstName ? ` · ${user.firstName}` : ""}
              </NavLink>
            </li>
            <li className={styles.mobileOnly}>
              <NavLink to="/help" className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.help")}</NavLink>
            </li>
            <li className={styles.mobileOnly}>
              <a href="/" className={styles.mobileLogout} onClick={(e) => { e.preventDefault(); setMenuOpen(false); logout(); }}>{t("nav.logout")}</a>
            </li>
          </>
        )}

        {/* ── Éléments additionnels dans le menu mobile (non connectés) ── */}
        {!isAuthenticated && (
          <>
            <li className={styles.mobileDivider} />
            <li className={styles.mobileOnly}>
              <NavLink to="/login"    className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.login")}</NavLink>
            </li>
            <li className={styles.mobileOnly}>
              <NavLink to="/register" className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.register")}</NavLink>
            </li>
            <li className={styles.mobileOnly}>
              <NavLink to="/help"     className={navLink} onClick={() => setMenuOpen(false)}>{t("nav.help")}</NavLink>
            </li>
            <li className={`${styles.mobileOnly} ${styles.mobilePartner}`}>
              <NavLink to="/register?role=partenaire" className={navLink} onClick={() => setMenuOpen(false)}>Devenez partenaire</NavLink>
            </li>
          </>
        )}
      </ul>

      {/* Partie droite */}
      <div className={styles.navRight}>
        {/* Sélecteur de langue — toujours visible */}
        <LanguageSelector />

        {isAuthenticated ? (
          <>
            <NotificationBell />
            {/* PAS de bouton d'aide ici. Il y a figuré brièvement — au motif
                qu'un client connecté n'avait plus d'accès au support depuis le
                menu — puis a été retiré : la barre de navigation n'est pas un
                fourre-tout, et le support reste joignable par le pied de page,
                la page Aide et le chat. Une barre se juge à ce qu'on en
                retire. */}
            <button
              className={isPartner ? styles.badgePartner : styles.userBadge}
              onClick={() => navigate("/profile")}
              title={t("nav.seeProfile")}
              style={{ cursor: "pointer", fontFamily: "inherit" }}
            >
              {isPartner ? <Handshake size={16} aria-hidden="true" /> : <UserRound size={16} aria-hidden="true" />}{" "}
              <span className={styles.nomCompact}>{user?.firstName || user?.email}</span>
            </button>
            <button className={`${styles.linkBtn} ${styles.lienAvecIcone}`} onClick={logout} title={t("nav.logout")}><LogOut size={16} aria-hidden="true" /> <span className={styles.lienTexte}>{t("nav.logout")}</span></button>
          </>
        ) : (
          <>
          {/* Les deux actions d'une place de marché, visibles sans ouvrir le
              menu (2026-11-02) : elles n'étaient accessibles que derrière
              « Menu » sur ordinateur. Sur mobile, le menu et la barre du bas
              les portent déjà. */}
          <NavLink to="/login" className={`${styles.linkBtn} ${styles.desktopOnly}`}>{t("nav.login")}</NavLink>
          <NavLink to="/partenaires" className={`${styles.publishBtn} ${styles.desktopOnly}`}>{t("nav.publishListing")}</NavLink>
          {/* Dropdown burger (desktop uniquement) */}
          <div className={styles.burgerDropdownWrapper} ref={dropdownRef}>
            <button
              className={`${styles.dropdownTrigger} ${dropdownOpen ? styles.dropdownTriggerOpen : ""}`}
              onClick={() => setDropdownOpen((o) => !o)}
              aria-label="Menu utilisateur"
            >
              <span className={styles.dropdownLines}>
                <span /><span /><span />
              </span>
              <span className={styles.dropdownLabel}>{t("nav.menu")}</span>
            </button>

            {dropdownOpen && (
              <div className={styles.dropdownMenu}>
                <button onClick={() => { navigate("/login");    setDropdownOpen(false); }}>
                  <span className={styles.diIcon}><LogIn size={16} aria-hidden="true" /></span> {t("nav.login")}
                </button>
                <button onClick={() => { navigate("/register"); setDropdownOpen(false); }}>
                  <span className={styles.diIcon}><UserPlus size={16} aria-hidden="true" /></span> {t("nav.register")}
                </button>

                <div className={styles.dropdownDivider} />

                <button onClick={() => { navigate("/help");     setDropdownOpen(false); }}>
                  <span className={styles.diIcon}><MessageCircle size={16} aria-hidden="true" /></span> {t("nav.help")}
                </button>
                <button
                  className={styles.partnerItem}
                  onClick={() => { navigate("/register?role=partenaire"); setDropdownOpen(false); }}
                >
                  <span className={styles.diIcon}><Handshake size={16} aria-hidden="true" /></span> Devenez partenaire
                </button>
              </div>
            )}
          </div>
          </>
        )}

        {/* Burger mobile (toggle des navLinks) */}
        <button
          className={`${styles.burger} ${menuOpen ? styles.burgerOpen : ""}`}
          onClick={() => setMenuOpen((o) => !o)}
          aria-label={menuOpen ? t("nav.closeMenu") : t("nav.openMenu")}
          aria-expanded={menuOpen}
          aria-controls="navigation-principale"
        >
          <span /><span /><span />
        </button>
      </div>
    </nav>
  );
};

export default Navbar;
