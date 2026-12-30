import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useI18n } from "../context/I18nContext";
import styles from "./MesAlertes.module.css";

// Lien « Ne plus recevoir cette alerte » des e-mails : un clic suffit, sans
// connexion. L'appel est un POST (un simple GET serait déclenché par les
// robots qui prévisualisent les liens des messageries).
export default function DesabonnementAlerte() {
  const { t } = useI18n();
  const { jeton } = useParams();
  const [etat, setEtat] = useState({ statut: "charge", message: "" });

  useEffect(() => {
    let annule = false;
    fetch(`/api/alertes/desabonner/${encodeURIComponent(jeton || "")}`, { method: "POST" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => { if (!annule) setEtat({ statut: ok ? "ok" : "erreur", message: d.message || "" }); })
      .catch(() => { if (!annule) setEtat({ statut: "erreur", message: t("cpt.alerteIndispo") }); });
    return () => { annule = true; };
    // `t` lu au moment de l'erreur : le désabonnement ne part qu'une fois par jeton.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jeton]);

  return (
    <div className={styles.page}>
      <h1 className={styles.titre}>{t("cpt.alerteTitre")}</h1>
      <div className={styles.vide} role="status">
        <p>{etat.statut === "charge" ? t("cpt.alerteEnCours") : etat.message || (etat.statut === "ok" ? t("cpt.alerteFait") : t("cpt.alerteInvalide"))}</p>
        <Link to="/alertes" className={styles.cta}>{t("cpt.gererAlertes")}</Link>
      </div>
    </div>
  );
}
