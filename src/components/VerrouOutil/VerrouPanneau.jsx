import { Link } from "react-router-dom";
import { Lock, Check } from "lucide-react";
import { useI18n } from "../../context/I18nContext";
import styles from "./VerrouPanneau.module.css";

// Panneau d'une section entière réservée à une formule (découpage des
// formules, exploitant 31/12/2026). Le cadenas en ligne (VerrouOutil) sert à
// un bouton ou un champ ; ici, toute la section est fermée : on dit ce
// qu'elle contient et ce qui l'ouvre, au lieu d'un écran vide ou d'un refus.
// Les données déjà créées par le partenaire ne sont jamais supprimées.
//
// `contenu` : liste de libellés déjà traduits.
export default function VerrouPanneau({ planRequis = "business", titre, texte, contenu = [] }) {
  const { t } = useI18n();
  const premium = planRequis === "exportateur";
  return (
    <section className={styles.panneau} role="region" aria-label={titre} data-verrou-panneau={planRequis}>
      <span className={styles.pastille}><Lock size={14} aria-hidden="true" /> {t(premium ? "vrp.premium" : "vrp.pro")}</span>
      <h3 className={styles.titre}>{titre}</h3>
      {texte && <p className={styles.texte}>{texte}</p>}
      {contenu.length > 0 && (
        <ul className={styles.liste}>
          {contenu.map((c) => <li key={c}><Check size={15} aria-hidden="true" /> {c}</li>)}
        </ul>
      )}
      <div className={styles.actions}>
        <Link to="/plans" className={styles.bouton}>{t(premium ? "vrp.voirPremium" : "vrp.voirPro")}</Link>
        <span className={styles.note}>{t("vrp.donnees")}</span>
      </div>
    </section>
  );
}
