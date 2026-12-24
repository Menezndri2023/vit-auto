// Inscription partenaire en 3 étapes (exploitant, 23/12/2026) : Compte →
// Contact (code reçu par e-mail ou SMS) → Identité (pièce + selfie). Repère
// commun à l'inscription (Register) et à la vérification d'identité (KYC).
import { Check } from "lucide-react";
import { useI18n } from "../../context/I18nContext";
import styles from "./EtapesInscription.module.css";

const ETAPES = ["reg.etape1", "reg.etape2", "reg.etape3"];

export default function EtapesInscription({ etape }) {
  const { t } = useI18n();
  return (
    <nav className={styles.etapes} aria-label={t("reg.etapes")}>
      <p className={styles.compteur}>{t("reg.etapeSur", { n: etape })}</p>
      <ol className={styles.liste}>
        {ETAPES.map((cle, i) => {
          const n = i + 1;
          const etat = n < etape ? "fait" : n === etape ? "courant" : "avenir";
          return (
            <li key={cle} className={`${styles.item} ${styles[etat]}`} aria-current={etat === "courant" ? "step" : undefined}>
              <span className={styles.pastille} aria-hidden="true">{etat === "fait" ? <Check size={14} /> : n}</span>
              <span>{t(cle)}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
