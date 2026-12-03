import { useState, useRef } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import NotificationBell from "../NotificationBell/NotificationBell";
import LanguageSelector from "../LanguageSelector/LanguageSelector";
import CurrencySelector from "../CurrencySelector/CurrencySelector";
import VitAutoLogo from "../Logo/VitAutoLogo";
import useIsMobile from "../../hooks/useIsMobile";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS } from "../../constants/activityTypes";
import {
  Car, ChevronDown, Cog, Handshake, HelpCircle, LayoutDashboard, LogIn, LogOut, Package, Plus,
  Settings, Ship, ShoppingCart, UserPlus, UserRound,
} from "lucide-react";
import styles from "./Navbar.module.css";
import { useFermetureExterieure } from "../../hooks/useFermetureExterieure";
import { useI18n } from "../../context/I18nContext";

// ═══════════════════════════════════════════════════════════════════════════
// Barre de navigation — refonte du 2026-12-01
// ═══════════════════════════════════════════════════════════════════════════
// Constat de l'exploitant : « la navbar de l'interface client est très
// médiocre ». Un client connecté y voyait 8 liens de même poids (Accueil,
// Catalogue, Services, Tableau de bord, Loisirs, Panier, Mes achats, Mes
// importations) puis langue, cloche, prénom et Déconnexion — 1 454 px de large,
// rustines CSS pour masquer les libellés entre 901 et 1 599 px.
//
// Nouvelle règle, la même pour tous les profils :
//   - au centre, ce que l'on vient FAIRE (navigation par intention) : Louer,
//     Acheter, Loisirs, Pièces, Services ;
//   - à droite, ce qui concerne MON COMPTE, regroupé dans un seul menu
//     (tableau de bord, achats, importations, profil, aide, déconnexion),
//     plus les deux raccourcis utiles en permanence : panier et notifications ;
//   - une seule action mise en avant par profil : « Publier une annonce »
//     (visiteur, partenaire) — jamais deux boutons orange côte à côte.
// Sur mobile, la barre du bas (BottomNav) porte la navigation ; la barre du
// haut ne garde que logo, langue, cloche et le menu du compte.

const Navbar = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const { user, isAuthenticated, logout } = useAuth();
  const { count: cartCount } = useCart();

  const [compteOuvert, setCompteOuvert] = useState(false);
  const [loisirsOuvert, setLoisirsOuvert] = useState(false);
  const [achatOuvert, setAchatOuvert] = useState(false);
  const compteRef = useRef(null);
  const loisirsRef = useRef(null);
  const achatRef = useRef(null);
  useFermetureExterieure(compteRef, compteOuvert, () => setCompteOuvert(false));
  useFermetureExterieure(loisirsRef, loisirsOuvert, () => setLoisirsOuvert(false));
  useFermetureExterieure(achatRef, achatOuvert, () => setAchatOuvert(false));

  const isAdmin = user?.role === "admin";
  const isPartner = user?.role === "partenaire" || isAdmin;
  const isPrestataire = user?.role === "prestataire";
  const isClient = isAuthenticated && !isPartner && !isPrestataire;

  // Lien d'intention actif : même page ET même mode de catalogue.
  const mode = new URLSearchParams(location.search).get("mode");
  const actif = (cheminVise, modeVise) =>
    location.pathname === cheminVise && (modeVise === undefined || mode === modeVise);

  const goToActivity = (activityType) => {
    setLoisirsOuvert(false);
    const params = new URLSearchParams({ mode: "Autres" });
    if (activityType) params.set("activityType", activityType);
    navigate(`/catalogue?${params.toString()}`);
  };

  const aller = (chemin) => { setCompteOuvert(false); navigate(chemin); };
  const allerAchat = (chemin) => { setAchatOuvert(false); navigate(chemin); };
  // Achat (règle de l'exploitant, 2026-12-03) : véhicules à vendre (vente
  // nationale, sur demande d'essai), pièces détachées et importation.
  const entreesAchat = [
    { chemin: "/catalogue?mode=Acheter", icone: <Car size={24} aria-hidden="true" className={styles.achatIcone} />, label: t("nav.buyVehicles"), aide: t("nav.buyVehiclesHint") },
    { chemin: "/catalogue?mode=Pieces", icone: <Cog size={24} aria-hidden="true" className={styles.achatIcone} />, label: t("nav.buyParts"), aide: t("nav.buyPartsHint") },
    { chemin: "/import-export", icone: <Ship size={24} aria-hidden="true" className={styles.achatIcone} />, label: t("nav.buyImport"), aide: t("nav.buyImportHint") },
  ];
  const achatActif = actif("/catalogue", "Acheter") || actif("/catalogue", "Pieces") || location.pathname === "/import-export";
  const initiale = (user?.firstName || user?.email || "?").trim().charAt(0).toUpperCase();

  // Entrées du menu « Mon compte », selon le profil.
  const entreesCompte = [];
  if (isAdmin) entreesCompte.push({ chemin: "/admin", Icone: Settings, label: t("nav.adminPanel"), fort: true });
  if (isPartner) {
    entreesCompte.push({ chemin: "/vendor/dashboard", Icone: LayoutDashboard, label: t("nav.mySpace") });
    entreesCompte.push({ chemin: "/vendor", Icone: Plus, label: t("nav.publishListing") });
  }
  if (isPrestataire) entreesCompte.push({ chemin: "/transit", Icone: Ship, label: t("nav.transit") });
  if (isClient) {
    entreesCompte.push({ chemin: "/dashboard", Icone: LayoutDashboard, label: t("nav.dashboard") });
    entreesCompte.push({ chemin: "/import-export/dashboard", Icone: Package, label: t("nav.myPurchases") });
    entreesCompte.push({ chemin: "/mes-importations", Icone: Ship, label: t("nav.myImports") });
  }
  entreesCompte.push({ chemin: "/profile", Icone: isPartner ? Handshake : UserRound, label: t("nav.myProfile") });
  entreesCompte.push({ chemin: "/help", Icone: HelpCircle, label: t("nav.help") });

  return (
    <nav className={styles.navbar} aria-label={t("nav.mainNav")}>
      <Link to="/" className={styles.logo} aria-label="VIT AUTO — accueil">
        <VitAutoLogo iconSize={isMobile ? 36 : 46} variant="white" showText tagline={false} />
      </Link>

      {/* ── Navigation par intention (ordinateur) ── */}
      <ul className={styles.navLinks}>
        <li><Link to="/catalogue?mode=Louer" className={actif("/catalogue", "Louer") ? styles.active : undefined}>{t("nav.rent")}</Link></li>
        <li className={styles.loisirs} ref={achatRef}>
          <button
            type="button"
            className={`${styles.lienBouton} ${achatOuvert || achatActif ? styles.active : ""}`}
            onClick={() => setAchatOuvert((o) => !o)}
            aria-expanded={achatOuvert}
            aria-haspopup="true"
          >
            {t("nav.buy")} <ChevronDown size={15} aria-hidden="true" className={achatOuvert ? styles.chevronOuvert : undefined} />
          </button>
          {achatOuvert && (
            <div className={`${styles.megaMenu} ${styles.menuAchat}`}>
              <div className={styles.megaEntete}>
                <span className={styles.megaTitre}>{t("nav.buyMenu")}</span>
              </div>
              <div className={styles.megaGrille}>
                {entreesAchat.map(({ chemin, icone, label, aide }) => (
                  <button type="button" key={chemin} className={styles.megaItem} onClick={() => allerAchat(chemin)}>
                    {icone}
                    <span>{label}</span>
                    <span className={styles.megaAide}>{aide}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </li>
        <li className={styles.loisirs} ref={loisirsRef}>
          <button
            type="button"
            className={`${styles.lienBouton} ${loisirsOuvert || actif("/catalogue", "Autres") ? styles.active : ""}`}
            onClick={() => setLoisirsOuvert((o) => !o)}
            aria-expanded={loisirsOuvert}
            aria-haspopup="true"
          >
            {t("nav.leisure")} <ChevronDown size={15} aria-hidden="true" className={loisirsOuvert ? styles.chevronOuvert : undefined} />
          </button>
          {loisirsOuvert && (
            <div className={styles.megaMenu}>
              <div className={styles.megaEntete}>
                <span className={styles.megaTitre}>{t("nav.leisureMenu")}</span>
                <button type="button" className={styles.megaTout} onClick={() => goToActivity(null)}>{t("nav.allActivities")}</button>
              </div>
              <div className={styles.megaGrille}>
                {ACTIVITY_TYPES.filter((a) => a !== "AUTRE").map((a) => (
                  <button type="button" key={a} className={styles.megaItem} onClick={() => goToActivity(a)}>
                    <span className={styles.megaIcone} aria-hidden="true">{ACTIVITY_TYPE_ICONS[a] || "🎟️"}</span>
                    <span>{ACTIVITY_TYPE_LABELS[a] || a}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </li>
        <li><NavLink to="/services" className={({ isActive }) => (isActive ? styles.active : undefined)}>{t("nav.services")}</NavLink></li>
      </ul>

      {/* ── Côté droit ── */}
      <div className={styles.navRight}>
        <LanguageSelector />
        <CurrencySelector />

        {isAuthenticated && isClient && (
          <Link to="/cart" className={styles.iconeBouton} aria-label={`${t("nav.cart")}${cartCount ? ` (${cartCount})` : ""}`} title={t("nav.cart")}>
            <ShoppingCart size={20} aria-hidden="true" />
            {cartCount > 0 && <span className={styles.pastille}>{cartCount > 9 ? "9+" : cartCount}</span>}
          </Link>
        )}
        {isAuthenticated && <NotificationBell />}

        {/* Action principale : publier (visiteur et partenaire), sur ordinateur. */}
        {!isAuthenticated && (
          <>
            <Link to="/login" className={`${styles.boutonDiscret} ${styles.desktopOnly}`}>{t("nav.login")}</Link>
            <Link to="/partenaires" className={`${styles.boutonPrincipal} ${styles.desktopOnly}`}>{t("nav.publishListing")}</Link>
          </>
        )}
        {isPartner && !isAdmin && (
          <Link to="/vendor" className={`${styles.boutonPrincipal} ${styles.desktopOnly}`}><Plus size={16} aria-hidden="true" /> {t("nav.publish")}</Link>
        )}

        {/* Menu du compte (ou, déconnecté, menu d'accès) */}
        <div className={styles.compte} ref={compteRef}>
          <button
            type="button"
            className={`${styles.compteDeclencheur} ${compteOuvert ? styles.compteOuvert : ""}`}
            onClick={() => setCompteOuvert((o) => !o)}
            aria-expanded={compteOuvert}
            aria-haspopup="menu"
            aria-label={isAuthenticated ? t("nav.account") : t("nav.menu")}
          >
            {isAuthenticated ? (
              <>
                <span className={`${styles.avatar} ${isAdmin ? styles.avatarAdmin : isPartner ? styles.avatarPartenaire : ""}`} aria-hidden="true">{initiale}</span>
                <span className={styles.comptePrenom}>{user?.firstName || t("nav.account")}</span>
              </>
            ) : (
              <>
                <UserRound size={18} aria-hidden="true" />
                <span className={styles.comptePrenom}>{t("nav.menu")}</span>
              </>
            )}
            <ChevronDown size={15} aria-hidden="true" className={`${styles.compteChevron} ${compteOuvert ? styles.chevronOuvert : ""}`} />
          </button>

          {compteOuvert && (
            <div className={styles.compteMenu} role="menu">
              {isAuthenticated ? (
                <>
                  <div className={styles.compteEntete}>
                    <span className={styles.compteEnteteLabel}>{t("nav.signedInAs")}</span>
                    <span className={styles.compteEnteteNom}>{[user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.email}</span>
                    {user?.email && <span className={styles.compteEnteteMail}>{user.email}</span>}
                  </div>
                  {entreesCompte.map((e) => {
                    const { chemin, Icone, label, fort } = e;
                    return (
                      <button key={chemin} type="button" role="menuitem" className={fort ? styles.entreeForte : undefined} onClick={() => aller(chemin)}>
                        <Icone size={17} aria-hidden="true" /> {label}
                      </button>
                    );
                  })}
                  {isClient && (
                    <button type="button" role="menuitem" onClick={() => aller("/cart")}>
                      <ShoppingCart size={17} aria-hidden="true" /> {t("nav.cart")}{cartCount > 0 ? ` (${cartCount})` : ""}
                    </button>
                  )}
                  <div className={styles.separateur} />
                  <button type="button" role="menuitem" className={styles.entreeSortie} onClick={() => { setCompteOuvert(false); logout(); }}>
                    <LogOut size={17} aria-hidden="true" /> {t("nav.logout")}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" role="menuitem" onClick={() => aller("/login")}><LogIn size={17} aria-hidden="true" /> {t("nav.login")}</button>
                  <button type="button" role="menuitem" onClick={() => aller("/register")}><UserPlus size={17} aria-hidden="true" /> {t("nav.register")}</button>
                  <div className={styles.separateur} />
                  <button type="button" role="menuitem" onClick={() => aller("/help")}><HelpCircle size={17} aria-hidden="true" /> {t("nav.help")}</button>
                  <button type="button" role="menuitem" className={styles.entreeForte} onClick={() => aller("/partenaires")}>
                    <Handshake size={17} aria-hidden="true" /> {t("nav.becomePartner")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
