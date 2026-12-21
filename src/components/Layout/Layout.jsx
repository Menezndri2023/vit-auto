import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import Navbar from "../Navbar/Navbar";
import Footer from "../Footer/Footer";
import BackToTop from "./BackToTop";
import ScrollToTop from "./ScrollToTop";
import BottomNav from "../BottomNav/BottomNav";
import OfflineBanner from "../OfflineBanner/OfflineBanner";
import Celebration from "../Celebration/Celebration";
import WelcomeGuide from "../WelcomeGuide/WelcomeGuide";
import FenetreConsentement from "../Consentement/FenetreConsentement";
import ConfirmerContact from "../ConfirmerContact/ConfirmerContact";
import { useToast } from "../../context/ToastContext";
import { useNotifications } from "../../context/NotificationContext";
import useIsMobile from "../../hooks/useIsMobile";
import styles from "./Layout.module.css";

// Routes qui gèrent leur propre layout (pas de Navbar/Footer global)
const BARE_ROUTES = ["/admin", "/stats", "/contract/"];

const isBareRoute = (pathname) =>
  BARE_ROUTES.some((r) => pathname === r || pathname.startsWith(r));

// ── Layout principal ──────────────────────────────────────────────────────────
const Layout = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { info: toastInfo } = useToast();
  const { celebration, dismissCelebration } = useNotifications();
  const bare = isBareRoute(location.pathname);
  const isMobile = useIsMobile();
  const lastBackPress = useRef(0);

  // Bouton retour matériel Android : navigue dans l'historique React Router
  // tant qu'on n'est pas sur la page d'accueil, sinon "appuyer 2x pour quitter"
  // plutôt qu'une sortie brutale au premier appui.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener("backButton", () => {
      if (location.pathname !== "/") {
        navigate(-1);
        return;
      }
      const now = Date.now();
      if (now - lastBackPress.current < 2000) {
        CapacitorApp.exitApp();
      } else {
        lastBackPress.current = now;
        toastInfo("Appuyez de nouveau pour quitter");
      }
    });

    return () => { listenerPromise.then((l) => l.remove()); };
  }, [location.pathname, navigate, toastInfo]);

  // Pages ERP (admin, stats, contrat) : pas de Navbar ni Footer global
  if (bare) {
    return (
      <>
        <ScrollToTop />
        <OfflineBanner />
        {/* Bandeau + fenêtre de code aussi en admin (comptes non confirmés) */}
        <ConfirmerContact />
        <Celebration celebration={celebration} onDismiss={dismissCelebration} />
        <FenetreConsentement />
        {children}
      </>
    );
  }

  return (
    <div className={`${styles.page} ${isMobile ? styles.pageWithBottomNav : ""}`}>
      <ScrollToTop />
      <OfflineBanner />
      <Navbar />
      <ConfirmerContact />
      <Celebration celebration={celebration} onDismiss={dismissCelebration} />
      <FenetreConsentement />
      <WelcomeGuide />
      <main className={styles.main}>{children}</main>
      <Footer />
      <BackToTop />
      {isMobile && <BottomNav />}
    </div>
  );
};

export default Layout;
