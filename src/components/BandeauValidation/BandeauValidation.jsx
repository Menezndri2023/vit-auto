import { Link } from "react-router-dom";
import { useI18n } from "../../context/I18nContext";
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
  const { t } = useI18n();
  const v = useValidationPartenaire(token);
  if (!v) return null;

  if (v.statut === "suspendu") {
    return (
      <div className={styles.freeBanner} style={{ borderColor: "#fca5a5" }}>
        <span className={styles.planBadge} style={{ background: "#fee2e2", color: "#dc2626" }}><Ban size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {t("fen.bv.suspenduBadge")}</span>
        <span>{t("fen.bv.suspendu")}</span>
        <Link to="/help" className={styles.upgradeLink}>{t("fen.bv.contacter")}</Link>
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
        <span className={styles.planBadge} style={{ background: "#dfe5f2", color: "#0f1b3f" }}><Check size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {t("fen.bv.actif")}</span>
        <span>
          {t("fen.bv.demande")} {manquants.map((m, i) => (
            <span key={m.code || `${m.libelle || "document"}-${i}`}>{i ? ", " : ""}<Link to={m.lien || "/vendor/dossier"}>{m.libelle}</Link></span>
          ))}. {t("fen.bv.restent")}
        </span>
        <Link to="/vendor/dossier" className={styles.upgradeLink}>{t("fen.bv.completer")}</Link>
      </div>
    );
  }
  return (
    <div className={styles.freeBanner} style={{ borderColor: publicationOuverte ? "#9fb0d4" : "#fde68a" }}>
      <span className={styles.planBadge} style={publicationOuverte ? { background: "#dfe5f2", color: "#0f1b3f" } : { background: "#fef3c7", color: "#d97706" }}>
        {publicationOuverte ? <><Check size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {t("fen.bv.ouverte")}</> : <><Hourglass size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {t("fen.bv.aValider")}</>}
      </span>
      <span>
        {publicationOuverte ? t("fen.bv.resteOuverte") : t("fen.bv.resteValider")}
        {manquants.map((m, i) => (
          <span key={m.code || `${m.libelle || "document"}-${i}`}>{i ? ", " : ""}<Link to={m.lien || "/vendor/dashboard"}>{m.libelle}</Link></span>
        ))}.
      </span>
      {/* « Mon dossier » (2026-12-10) : la liste complète, au même endroit. */}
      {premier && <Link to="/vendor/dossier" className={styles.upgradeLink}>{t("fen.bv.completer")}</Link>}
    </div>
  );
}
