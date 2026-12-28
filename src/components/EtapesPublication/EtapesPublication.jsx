// Parcours de publication en 4 étapes (exploitant, 22/12/2026) : même frise et
// même navigation pour les loisirs et les pièces que pour les véhicules
// (VendorSubmit), avec les classes de VendorSubmit.module.css.
import styles from "../../pages/VendorSubmit.module.css";
import { useI18n } from "../../context/I18nContext";

export function FriseEtapes({ etapes, etape }) {
  return (
    <div className={styles.stepper}>
      {etapes.map((s, i) => (
        <div key={s.id} className={styles.stepWrap}>
          <div className={styles.stepCol}>
            <div className={`${styles.stepDot} ${etape > s.id ? styles.done : etape === s.id ? styles.active : ""}`}>
              {etape > s.id ? "✓" : <s.Icone size={17} aria-hidden="true" />}
            </div>
            <span className={`${styles.stepLbl} ${etape === s.id ? styles.stepLblActive : ""}`}>{s.label}</span>
          </div>
          {i < etapes.length - 1 && <div className={`${styles.stepLine} ${etape > s.id ? styles.stepLineDone : ""}`} />}
        </div>
      ))}
    </div>
  );
}

export function NavEtapes({ etape, total, onPrecedent, onSuivant, onPublier, envoi, libellePublier, retour }) {
  const { t } = useI18n();
  return (
    <div className={styles.nav}>
      {etape > 1
        ? <button type="button" className={styles.prevBtn} onClick={onPrecedent}>{t("pub.precedent")}</button>
        : retour}
      <div style={{ flex: 1 }} />
      {etape < total
        ? <button type="button" className={styles.nextBtn} onClick={onSuivant}>{t("pub.suivant")}</button>
        : (
          <button type="button" className={styles.submitBtn} onClick={onPublier} disabled={envoi}>
            {envoi ? t("ppa.envoi") : libellePublier}
          </button>
        )}
    </div>
  );
}
