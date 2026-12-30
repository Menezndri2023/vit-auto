import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { LAMBDA, LAMBDA_VIEWBOX, ORANGE, VA_A_BANDE, VA_A_JAMBE, VA_AXE_ROUTE, VA_V, VA_VIEWBOX } from "../Logo/vaGeometrie";
import styles from "./SplashScreen.module.css";
import { deviseMarque } from "../../constants/deviseMarque";

// ═══════════════════════════════════════════════════════════════════════════
// Écran de démarrage — version 2 (2026-12-02)
// ═══════════════════════════════════════════════════════════════════════════
// Il SUCCÈDE à l'écran de chargement immédiat écrit en HTML dans index.html
// (affiché dès les premiers octets, avant le code) : même fond, même symbole,
// même composition. L'animation d'entrée vit dans la version HTML ; ici,
// seules tournent les boucles (pointillés de la route qui défilent, barre),
// pour que le passage de l'un à l'autre ne se voie pas.
const MIN_MS = 900;
const MAX_MS = 4000;
const SORTIE_MS = 450;

function SymboleAnime({ largeur }) {
  return (
    <svg className={styles.symbole} width={largeur} height={Math.round(largeur / 2.36)} viewBox={VA_VIEWBOX} aria-hidden="true">
      <g strokeLinejoin="round" strokeWidth="2.6">
        <path fill={ORANGE} stroke={ORANGE} d={VA_V} />
        <path fill="#fff" stroke="#fff" d={VA_A_BANDE} />
        <path fill="#fff" stroke="#fff" d={VA_A_JAMBE} />
      </g>
      {/* Pointillés qui défilent sur l'axe de la route, vers le spectateur. */}
      <path className={styles.route} d={VA_AXE_ROUTE} fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

// `plein` (2026-12-06) : écran d'attente du DÉMARRAGE (rechargement, page
// pas encore téléchargée) — composition complète, identique à l'écran HTML
// d'index.html, rendu hors de la mise en page (portail). Avant, la variante
// compacte s'affichait coincée entre la barre de navigation et le pied de page
// (la zone principale porte une animation à transform, qui enferme un
// élément « fixed ») : trois écrans différents en une demi-seconde.
const SplashScreen = ({ onDone, persistent = false, ready = true, plein = false }) => {
  const [phase, setPhase] = useState("visible");

  useEffect(() => {
    if (persistent) return undefined;
    const debut = Date.now();
    let exitTimer, doneTimer;
    const sortir = () => {
      if (exitTimer) return;
      setPhase("exit");
      exitTimer = setTimeout(() => { setPhase("done"); onDone?.(); }, SORTIE_MS);
    };
    if (ready) {
      const reste = Math.max(0, MIN_MS - (Date.now() - debut));
      doneTimer = setTimeout(sortir, reste);
    } else {
      doneTimer = setTimeout(sortir, MAX_MS);
    }
    return () => { clearTimeout(exitTimer); clearTimeout(doneTimer); };
  }, [onDone, persistent, ready]);

  if (phase === "done") return null;

  const compact = persistent && !plein;
  const ecran = (
    <div className={`${styles.splash} ${phase === "exit" ? styles.exit : ""} ${compact ? styles.compact : ""}`} aria-hidden="true">
      <div className={styles.halo} />
      <div className={styles.contenu}>
        <SymboleAnime largeur={compact ? 132 : 220} />
        {!compact && (
          <>
            <div className={styles.nom}>
              <span className={styles.vit}>VIT</span>{" "}
              <span className={styles.auto}>
                <svg viewBox={LAMBDA_VIEWBOX} className={styles.lambda}><path fill={ORANGE} d={LAMBDA} /></svg>UTO
              </span>
            </div>
            <div className={styles.devise}>{deviseMarque()}</div>
            <svg className={styles.arc} viewBox="0 0 260 14" preserveAspectRatio="none">
              <path d="M4 12 Q130 -6 256 12 Q130 2 4 12 Z" fill={ORANGE} />
            </svg>
          </>
        )}
        <div className={styles.barre}><span /></div>
      </div>
    </div>
  );
  return plein && typeof document !== "undefined" ? createPortal(ecran, document.body) : ecran;
};

export default SplashScreen;
