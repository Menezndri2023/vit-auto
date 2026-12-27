import Ico from "../Icone/Ico";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/I18nContext";
import { CalendarDays, Car, FilePen, Hand, LayoutDashboard, Receipt, Search } from "lucide-react";
import styles from "./WelcomeGuide.module.css";

const SEEN_KEY_PREFIX = "vit-welcome-guide-seen-";

// 3 conseils courts, adaptés au rôle — jamais un "tour" à étapes multiples
// (délibérément : "pas encombrant"), juste une carte discrète en coin d'écran,
// visible une seule fois par compte (localStorage), qui se ferme seule.
const GUIDES = {
  partenaire: {
    emoji: <Hand size={17} aria-hidden="true" />,
    title: "wg.p.title",
    tips: [
      { icon: <FilePen size={17} aria-hidden="true" />, text: "wg.p.t1" },
      { icon: <Car size={17} aria-hidden="true" />, text: "wg.p.t2" },
      { icon: <LayoutDashboard size={17} aria-hidden="true" />, text: "wg.p.t3" },
    ],
    cta: { label: "esp.myDashboard", to: "/vendor/dashboard" },
  },
  client: {
    emoji: <Hand size={17} aria-hidden="true" />,
    title: "wg.c.title",
    tips: [
      { icon: <Search size={17} aria-hidden="true" />, text: "wg.c.t1" },
      { icon: <CalendarDays size={17} aria-hidden="true" />, text: "wg.c.t2" },
      { icon: <Receipt size={17} aria-hidden="true" />, text: "wg.c.t3" },
    ],
    cta: { label: "wg.c.cta", to: "/catalogue" },
  },
};

// Pages où le guide peut apparaître (2026-12-01) : il s'affichait aussi au
// milieu des formulaires — vérification d'identité, portail d'intégration,
// publication d'annonce — et masquait des champs à remplir.
const PAGES_ACCUEIL = ["/", "/dashboard", "/vendor/dashboard", "/catalogue"];
// Espace partenaire : la liste « Démarrer comme partenaire » y donne déjà les
// mêmes conseils, dans l'ordre — la carte les répétait et renvoyait vers la
// page affichée (revue du parcours partenaire, 2026-12-02).
const SANS_GUIDE = { partenaire: ["/vendor/dashboard"] };

const AUTO_DISMISS_MS = 25_000;
const APPEAR_DELAY_MS = 900; // laisse la page respirer avant d'afficher quoi que ce soit

export default function WelcomeGuide() {
  const { user, isAuthenticated } = useAuth();
  const { t } = useI18n();
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(false);
  const surAccueil = PAGES_ACCUEIL.includes(pathname) && !(SANS_GUIDE[user?.role] || []).includes(pathname);

  useEffect(() => {
    // Un admin n'a pas besoin d'un guide "explorez le catalogue" — ce compte
    // n'a jamais de parcours client/partenaire "première connexion" à guider.
    if (!isAuthenticated || !user?.id || user.role === "admin") return undefined;
    const key = `${SEEN_KEY_PREFIX}${user.id}`;
    let seen;
    try { seen = localStorage.getItem(key); } catch { seen = "1"; } // pas de localStorage → ne jamais gêner
    if (seen) return undefined;

    const appearTimer = setTimeout(() => setVisible(true), APPEAR_DELAY_MS);
    return () => clearTimeout(appearTimer);
  }, [isAuthenticated, user?.id, user?.role]);

  const dismiss = () => {
    setVisible(false);
    try {
      if (user?.id) localStorage.setItem(`${SEEN_KEY_PREFIX}${user.id}`, "1");
    } catch { /* ignore */ }
  };

  // Le compte à rebours ne court que pendant que le guide est réellement à
  // l'écran : masqué sur un formulaire, il ne doit pas s'épuiser sans être lu.
  useEffect(() => {
    if (!visible || !surAccueil) return undefined;
    const t = setTimeout(dismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, surAccueil]);

  if (!visible || !user || !surAccueil) return null;
  const guide = GUIDES[user.role] || GUIDES.client;

  return (
    <div className={styles.card} role="dialog" aria-label={t("wg.aria")}>
      <button className={styles.close} onClick={dismiss} aria-label={t("wg.close")}>×</button>
      <div className={styles.header}>
        <span className={styles.emoji}><Ico e={guide.emoji} /></span>
        <h4 className={styles.title}>{t(guide.title)}</h4>
      </div>
      <ul className={styles.tips}>
        {guide.tips.map((tip, i) => (
          <li key={i} className={styles.tip}>
            <span className={styles.tipIcon}><Ico e={tip.icon} /></span>
            <span>{t(tip.text)}</span>
          </li>
        ))}
      </ul>
      <Link to={guide.cta.to} className={styles.cta} onClick={dismiss}>{t(guide.cta.label)} →</Link>
    </div>
  );
}
