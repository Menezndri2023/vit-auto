import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import styles from "./MesAlertes.module.css";

// Lien « Ne plus recevoir cette alerte » des e-mails : un clic suffit, sans
// connexion. L'appel est un POST (un simple GET serait déclenché par les
// robots qui prévisualisent les liens des messageries).
export default function DesabonnementAlerte() {
  const { jeton } = useParams();
  const [etat, setEtat] = useState({ statut: "charge", message: "" });

  useEffect(() => {
    let annule = false;
    fetch(`/api/alertes/desabonner/${encodeURIComponent(jeton || "")}`, { method: "POST" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => { if (!annule) setEtat({ statut: ok ? "ok" : "erreur", message: d.message || "" }); })
      .catch(() => { if (!annule) setEtat({ statut: "erreur", message: "Service indisponible, réessayez plus tard." }); });
    return () => { annule = true; };
  }, [jeton]);

  return (
    <div className={styles.page}>
      <h1 className={styles.titre}>Alerte de recherche</h1>
      <div className={styles.vide} role="status">
        <p>{etat.statut === "charge" ? "Désabonnement en cours…" : etat.message || (etat.statut === "ok" ? "C'est fait." : "Lien invalide.")}</p>
        <Link to="/alertes" className={styles.cta}>Gérer mes alertes</Link>
      </div>
    </div>
  );
}
