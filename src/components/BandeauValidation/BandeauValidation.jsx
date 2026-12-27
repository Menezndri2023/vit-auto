import { Link } from "react-router-dom";
import useValidationPartenaire from "../../hooks/useValidationPartenaire";
import { Ban, Check, Hourglass } from "lucide-react";

// Validation du partenaire (2026-10-09) : un seul bandeau, qui liste les
// pièces exigées pour SON métier et SON entité (permis et CV pour un
// chauffeur, pièce d'identité pour un particulier, registre de commerce pour
// une entreprise…) — calculées par le serveur (/api/users/me/validation).
// Remplace les bandeaux « KYC en attente » / « Certification requise », qui
// réclamaient à un chauffeur des documents qu'on ne lui demande pas.
// `carteDemarrageVisible` (26/12/2026) : sur le tableau de bord, la carte
// « Démarrer comme partenaire » liste déjà les mêmes pièces (même source
// serveur) — le bandeau y faisait doublon. Seule la suspension reste affichée.
export default function BandeauValidation({ token, styles, publicationOuverte, carteDemarrageVisible = false }) {
  const v = useValidationPartenaire(token);
  if (!v) return null;

  if (v.statut === "suspendu") {
    return (
      <div className={styles.freeBanner} style={{ borderColor: "#fca5a5" }}>
        <span className={styles.planBadge} style={{ background: "#fee2e2", color: "#dc2626" }}><Ban size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Dossier suspendu</span>
        <span>Votre dossier partenaire est suspendu. Contactez l'assistance VIT AUTO.</span>
        <Link to="/help" className={styles.upgradeLink}>Contacter l'assistance →</Link>
      </div>
    );
  }

  if (carteDemarrageVisible) return null;

  const manquants = Array.isArray(v.manquants)
    ? v.manquants.filter((m) => m && typeof m === "object")
    : [];

  if (!manquants.length) return null;

  const premier = manquants[0];
  // Partenaire déjà validé à qui une pièce est désormais demandée (identité
  // pour tous, 13/12/2026) : il reste actif — on le lui dit clairement.
  if (v.statut === "valide") {
    return (
      <div className={styles.freeBanner} style={{ borderColor: "#9fb0d4" }} data-testid="bandeau-piece-demandee">
        <span className={styles.planBadge} style={{ background: "#dfe5f2", color: "#0f1b3f" }}><Check size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Compte actif</span>
        <span>
          VIT AUTO demande désormais à tous ses partenaires : {manquants.map((m, i) => (
            <span key={m.code || `${m.libelle || "document"}-${i}`}>{i ? ", " : ""}<Link to={m.lien || "/vendor/dossier"}>{m.libelle}</Link></span>
          ))}. Vos offres restent en ligne.
        </span>
        <Link to="/vendor/dossier" className={styles.upgradeLink}>Compléter mon dossier →</Link>
      </div>
    );
  }
  return (
    <div className={styles.freeBanner} style={{ borderColor: publicationOuverte ? "#9fb0d4" : "#fde68a" }}>
      <span className={styles.planBadge} style={publicationOuverte ? { background: "#dfe5f2", color: "#0f1b3f" } : { background: "#fef3c7", color: "#d97706" }}>
        {publicationOuverte ? <><Check size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Publication ouverte</> : <><Hourglass size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Compte à valider</>}
      </span>
      <span>
        {publicationOuverte ? "Vos annonces sont en ligne. Pour finaliser votre compte, il reste : " : "Pour valider votre compte, il reste à fournir : "}
        {manquants.map((m, i) => (
          <span key={m.code || `${m.libelle || "document"}-${i}`}>{i ? ", " : ""}<Link to={m.lien || "/vendor/dashboard"}>{m.libelle}</Link></span>
        ))}.
      </span>
      {/* « Mon dossier » (2026-12-10) : la liste complète, au même endroit. */}
      {premier && <Link to="/vendor/dossier" className={styles.upgradeLink}>Compléter mon dossier →</Link>}
    </div>
  );
}
