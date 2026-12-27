import React, { memo } from "react";
import { CarFront, BadgeDollarSign, UserRound, Ship, Sailboat } from "lucide-react";
import { useNavigate } from "react-router-dom";
import styles from "../SearchBar/SearchBar.module.css";
import { useI18n } from "../../context/I18nContext";

const ModeToggle = memo(({ mode, setMode, goToCatalogue }) => {
  const navigate = useNavigate();
  const { t } = useI18n();

  return (
    <div className={styles.field}>
      <label>{t("search.mode")}</label>
      <div className={styles.modeToggle}>
        <button
          className={`${styles.toggleBtn} ${mode === "Louer" ? styles.active : ""}`}
          onClick={() => { setMode("Louer"); goToCatalogue("Louer"); }}
          type="button" title={t("search.modeRent")}
          data-label="Louer"
        >
          <span className={styles.icon}><CarFront size={17} aria-hidden="true" /></span>
          <span>{t("search.modeRent")}</span>
        </button>

        <button
          className={`${styles.toggleBtn} ${mode === "Acheter" ? styles.active : ""}`}
          onClick={() => { setMode("Acheter"); goToCatalogue("Acheter"); }}
          type="button" title={t("search.modeBuy")}
          data-label="Acheter"
        >
          <span className={styles.icon}><BadgeDollarSign size={17} aria-hidden="true" /></span>
          <span>{t("search.modeBuy")}</span>
        </button>

        <button
          className={`${styles.toggleBtn} ${mode === "Chauffeur" ? styles.active : ""}`}
          onClick={() => { setMode("Chauffeur"); goToCatalogue("Chauffeur"); }}
          type="button" title={t("catalogue.modeDriver")}
          data-label="Chauffeur"
        >
          <span className={styles.icon}><UserRound size={17} aria-hidden="true" /></span>
          <span>{t("catalogue.modeDriver")}</span>
        </button>

        <button
          className={`${styles.toggleBtn} ${mode === "Import" ? styles.active : ""}`}
          onClick={() => { setMode("Import"); navigate("/catalogue?mode=Import"); }}
          type="button" title={t("catalogue.modeImportExport")}
          data-label="Import"
        >
          <span className={styles.icon}><Ship size={17} aria-hidden="true" /></span>
          <span>{t("catalogue.modeImportExport")}</span>
        </button>

        {/* Section OTHERS — activités culturelles/loisir (Quad, Surf,
            Montgolfière, Jetski, Jet privé, Bateau...) — voir
            Catalogue.jsx MODES / src/constants/activityTypes.js. */}
        <button
          className={`${styles.toggleBtn} ${mode === "Autres" ? styles.active : ""}`}
          onClick={() => { setMode("Autres"); navigate("/catalogue?mode=Autres"); }}
          type="button" title={t("catalogue.modeActivities")}
          data-label="Autres"
        >
          <span className={styles.icon}><Sailboat size={17} aria-hidden="true" /></span>
          {/* Libellé abrégé : la rangée de 5 boutons est en grille à colonnes
              égales sur mobile (voir SearchBar.module.css) — "Activités et
              Loisirs" en entier y débordait/se coupait, contrairement au nom
              complet utilisé partout ailleurs (navbar, catalogue, titres). */}
          <span>{t("nav.leisure")}</span>
        </button>
      </div>
    </div>
  );
});

export default ModeToggle;