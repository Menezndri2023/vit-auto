import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Rocket } from "lucide-react";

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
        <span className={styles.planBadge} style={{ background: "#dcfce7", color: "#15803d" }}><CheckCircle2 size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Compte activé</span>
        <span>
          {totalOffres} offre(s) en ligne · {demandesRecues} demande(s) reçue(s), {demandesTraitees} traitée(s)
          {delaiMoyen != null ? ` · délai moyen de réponse : ${Math.round(delaiMoyen)} min` : ""}.
        </span>
      </div>
    );
  }

  if (!manquants.length) return null;
  return (
    <div className={styles.freeBanner} style={{ borderColor: "#9fb0d4" }}>
      <span className={styles.planBadge} style={{ background: "#dfe5f2", color: "#0f1b3f" }}><Rocket size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> Presque activé</span>
      <span>
        {/* Pas de « vos documents sont en règle » : une pièce peut encore être
            demandée (identité exigée de tous, 13/12) par le bandeau voisin. */}
        Pour recevoir vos premières demandes, il reste :{" "}
        {manquants.map((m, i) => <span key={m.code}>{i ? ", " : ""}<Link to={LIENS[m.code] || "/vendor/dashboard"}>{m.libelle.toLowerCase()}</Link></span>)}.
      </span>
      <Link to={LIENS[manquants[0].code] || "/vendor/dashboard"} className={styles.upgradeLink}>Compléter →</Link>
    </div>
  );
}
