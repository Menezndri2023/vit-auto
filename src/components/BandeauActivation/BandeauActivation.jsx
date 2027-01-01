import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Rocket } from "lucide-react";
import { useI18n } from "../../context/I18nContext";
import { libelleCritere } from "../../utils/libellesPartenaire";
import { pluriel } from "../../utils/localeLangue";

// Activation du partenaire (prompt maître §6, 2026-10-28) — distincte de la
// validation des documents (BandeauValidation) : un compte vérifié n'est
// « activé » que s'il peut réellement servir un client (profil complet, offre
// exploitable, contact vérifié). Calculé par le serveur (/api/users/me/activation).
// Le critère « documents vérifiés » est laissé au bandeau de validation, pour
// ne jamais afficher deux fois la même demande.
const LIENS = { profilComplet: "/profile", offresExploitables: "/vendor/publish", joignable: "/profile" };

// `partenaire` faux (admin ou membre d'équipe sur le tableau de bord) : aucun
// appel — le serveur réserve cet état au partenaire et répondrait 403.
export default function BandeauActivation({ token, styles, partenaire = true }) {
  const { t } = useI18n();
  const [a, setA] = useState(null);
  useEffect(() => {
    if (!token || !partenaire) return undefined;
    const ctrl = new AbortController();
    fetch("/api/users/me/activation", { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setA(d?.activation || null))
      .catch(() => {});
    return () => ctrl.abort();
  }, [token, partenaire]);

  if (!a || a.statut === "suspendu" || a.statut === "inscrit") return null;   // inscrit : le bandeau de validation s'en charge

  const offres = a.offres || {};
  const premieresDemandes = a.premieresDemandes || {};
  const manquants = Array.isArray(a.manquants) ? a.manquants.filter((m) => m && m.code !== "verifie") : [];

  if (a.statut === "active") {
    const totalOffres = Number(offres.total ?? 0);
    const demandesRecues = Number(premieresDemandes.recues ?? 0);
    const demandesTraitees = Number(premieresDemandes.repondues ?? 0);
    const delaiMoyen = premieresDemandes.delaiMoyenReponseMin;
    return (
      <div className={styles.freeBanner} style={{ borderColor: "#86efac" }}>
        <span className={styles.planBadge} style={{ background: "#dcfce7", color: "#15803d" }}><CheckCircle2 size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {t("ba.active")}</span>
        <span>
          {pluriel(t, "ba.offres", totalOffres)} · {pluriel(t, "ba.recues", demandesRecues)}, {pluriel(t, "ba.traitees", demandesTraitees)}
          {delaiMoyen != null ? t("ba.delai", { m: Math.round(delaiMoyen) }) : ""}.
        </span>
      </div>
    );
  }

  if (!manquants.length) return null;
  return (
    <div className={styles.freeBanner} style={{ borderColor: "#9fb0d4" }}>
      <span className={styles.planBadge} style={{ background: "#dfe5f2", color: "#0f1b3f" }}><Rocket size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {t("ba.presque")}</span>
      <span>
        {/* Pas de « vos documents sont en règle » : une pièce peut encore être
            demandée (identité exigée de tous, 13/12) par le bandeau voisin. */}
        {t("ba.reste")}{" "}
        {manquants.map((m, i) => <span key={m.code}>{i ? ", " : ""}<Link to={LIENS[m.code] || "/vendor/dashboard"}>{libelleCritere(t, m)}</Link></span>)}.
      </span>
      <Link to={LIENS[manquants[0].code] || "/vendor/dashboard"} className={styles.upgradeLink}>{t("ba.completer")}</Link>
    </div>
  );
}
