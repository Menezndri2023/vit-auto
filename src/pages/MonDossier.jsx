import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Ban, ArrowLeft } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import useValidationPartenaire from "../hooks/useValidationPartenaire";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { secteursDuPartenaire, SECTEUR_LABELS, ENTITY_TYPE_LABELS } from "../constants/partnerTaxonomy";
import styles from "./MonDossier.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// MON DOSSIER — les pièces du partenaire, en un seul endroit (lot D, 2026-12-10)
// ═══════════════════════════════════════════════════════════════════════════
// Le serveur exigeait déjà les bonnes pièces selon le métier et l'entité
// (services/validationPartenaire.js : permis + CV pour un chauffeur, pièce
// d'identité pour un particulier, registre de commerce pour une entreprise),
// mais le partenaire devait deviner où les déposer parmi quatre pages
// (/kyc, /partner-certification, formulaire chauffeur, programme fondateur).
// Cette page liste EXACTEMENT ce qui est demandé à SON compte, l'état de
// chaque pièce, et mène au bon formulaire pour chacune.
export default function MonDossier() {
  useDocumentMeta({ title: "Mon dossier partenaire", robots: "noindex, nofollow" });
  const { user, token } = useAuth();
  const v = useValidationPartenaire(token);

  const metiers = secteursDuPartenaire(user).map((m) => SECTEUR_LABELS[m] || m);
  const entite = ENTITY_TYPE_LABELS[user?.entityType || user?.sellerType] || null;
  const chauffeurSeul = secteursDuPartenaire(user).length > 0 && secteursDuPartenaire(user).every((m) => m === "chauffeur");
  const manquants = new Set((v?.manquants || []).map((m) => m.code));

  return (
    <main className={styles.page}>
      <Link to="/vendor/dashboard" className={styles.retour}><ArrowLeft size={16} aria-hidden="true" /> Tableau de bord</Link>
      <h1>Mon dossier</h1>
      <p className={styles.intro}>
        {metiers.length ? <>Activité : <strong>{metiers.join(", ")}</strong>{entite ? <> · {entite}</> : null}. </> : null}
        {chauffeurSeul
          ? "En tant que chauffeur, seuls votre permis de conduire et votre CV sont demandés."
          : "Voici exactement les pièces demandées pour votre activité. Rien d'autre n'est exigé."}
      </p>

      {!v && <p className={styles.chargement}>Chargement de votre dossier…</p>}

      {v?.statut === "suspendu" && (
        <p className={styles.alerte} role="alert"><Ban size={16} aria-hidden="true" /> Votre dossier est suspendu. <Link to="/help">Contactez l'assistance</Link>.</p>
      )}
      {v?.statut === "valide" && (
        <p className={styles.ok} role="status"><CheckCircle2 size={16} aria-hidden="true" /> Votre dossier est complet : votre compte partenaire est validé.</p>
      )}

      {v && (
        <ul className={styles.liste} aria-label="Pièces demandées">
          {(v.exiges || []).filter((d) => d && typeof d === "object").map((d) => {
            const aFournir = v.statut !== "valide" && manquants.has(d.code);
            return (
              <li key={d.code} className={aFournir ? styles.aFournir : styles.fournie}>
                {aFournir ? <Circle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
                <span className={styles.libelle}>{d.libelle}</span>
                <span className={styles.etat}>{aFournir ? "À fournir" : "Fournie"}</span>
                {aFournir && d.lien && <Link to={d.lien} className={styles.action}>Déposer →</Link>}
              </li>
            );
          })}
        </ul>
      )}

      {/* Programme fondateur : seulement pour qui y participe. */}
      {user?.isFounder && (
        <section className={styles.fondateur}>
          <h2>Programme partenaire fondateur</h2>
          <p>Votre lettre d'intention et votre accord de partenariat sont consultables dans vos outils Pro.</p>
          <Link to="/partner-pms?section=onboarding" className={styles.action}>Voir mon accord →</Link>
        </section>
      )}
    </main>
  );
}
