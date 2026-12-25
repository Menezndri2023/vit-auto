// Parcours de publication en 4 étapes (exploitant, 22/12/2026) : même frise et
// même navigation pour les loisirs et les pièces que pour les véhicules
// (VendorSubmit), avec les classes de VendorSubmit.module.css.
import styles from "../../pages/VendorSubmit.module.css";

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
  return (
    <div className={styles.nav}>
      {etape > 1
        ? <button type="button" className={styles.prevBtn} onClick={onPrecedent}>← Précédent</button>
        : retour}
      <div style={{ flex: 1 }} />
      {etape < total
        ? <button type="button" className={styles.nextBtn} onClick={onSuivant}>Suivant →</button>
        : (
          <button type="button" className={styles.submitBtn} onClick={onPublier} disabled={envoi}>
            {envoi ? "Envoi…" : libellePublier}
          </button>
        )}
    </div>
  );
}
