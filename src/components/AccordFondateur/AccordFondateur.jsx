import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Crown } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/I18nContext";
import { localeDe } from "../../utils/localeLangue";
import styles from "../../pages/PartnerPMSDashboard.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// ACCORD PARTENAIRE FONDATEUR — dans Mon compte › Ma formule (01/01/2027)
// ═══════════════════════════════════════════════════════════════════════════
// Ancienne rubrique « Partenaire Fondateur » de la page « Ma flotte »
// (/partner-pms?section=onboarding, qui redirige ici). Un seul espace
// partenaire : l'accord se lit à côté de la formule. Adhésion en ligne
// (23/12/2026) : trois cas — fondateur en cours, offre retirée, pas adhéré.
export default function AccordFondateur() {
  const { token } = useAuth();
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  // Adhésion en ligne (23/12/2026) : plus de candidature ni de LOI à suivre ici.
  // Trois cas : fondateur en cours, offre retirée, ou pas encore adhéré.
  const [etat, setEtat] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setError(false);
    fetch("/api/partner-onboarding/adhesion", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("adhesion"))))
      .then(setEtat)
      .catch(() => setError(true));
  }, [token]);

  if (error) return <div className={styles.emptyHint}>{t("pms.o.erreur")}</div>;
  if (!etat) return <div className={styles.loader}>{t("pms.chargement")}</div>;

  const titre = (
    <h2 style={{ fontSize:"1.3rem", fontWeight:700, margin:"0 0 .5rem", color:"#1e293b" }}>
      <Crown size={18} aria-hidden="true" /> {t("pms.o.titre")}
    </h2>
  );

  if (etat.fondateur) {
    return (
      <div className={styles.section}>
        {titre}
        <p style={{ color:"#475569", margin:"0 0 1rem", lineHeight:1.6 }}>
          {etat.finOffre
            ? t("pms.o.activeJusqu", { date: new Date(etat.finOffre).toLocaleDateString(loc, { day:"numeric", month:"long", year:"numeric" }) })
            : t("pms.o.active")}
        </p>
        <Link to="/partner-onboarding" className={styles.btnPrimary}>{t("pms.o.voir")}</Link>
      </div>
    );
  }
  if (etat.retire) {
    return (
      <div className={styles.section}>
        {titre}
        <p style={{ color:"#475569", margin:0, lineHeight:1.6 }}>
          {etat.dossier?.motifRetrait
            ? t("pms.o.retireMotif", { motif: etat.dossier.motifRetrait })
            : t("pms.o.retire")}
        </p>
      </div>
    );
  }
  // Pas encore adhéré : « Ma formule », juste au-dessus, propose déjà de
  // rejoindre l'offre tant qu'elle est ouverte — pas de second encart.
  return null;
}
