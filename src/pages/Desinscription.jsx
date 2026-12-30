import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { useI18n } from "../context/I18nContext";
import styles from "./AvisInvitation.module.css";

// Désinscription des e-mails de prospection (19/12/2026, loi 09-08 : droit
// d'opposition). Ouverte depuis le lien en bas de chaque e-mail de la campagne
// de recrutement. Un bouton à confirmer, plutôt qu'une désinscription à
// l'ouverture : les antivirus de messagerie ouvrent les liens d'eux-mêmes et
// désinscriraient des agences qui n'ont rien demandé.
export default function Desinscription() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const id = params.get("id") || "";
  const jeton = params.get("t") || "";
  // Client inscrit (CRM lot 5) : e-mails commerciaux de VIT AUTO, pas la prospection.
  const client = params.get("type") === "client";
  const [etat, setEtat] = useState({ enCours: false, fait: false, erreur: null });

  useDocumentMeta({ title: t("cpt.desinsMeta"), robots: "noindex, nofollow" });

  const confirmer = async () => {
    setEtat({ enCours: true, fait: false, erreur: null });
    try {
      const r = await fetch(client ? "/api/contacts-clients/desinscription" : "/api/partner-crm/desinscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, t: jeton }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setEtat({ enCours: false, fait: true, erreur: null });
      else setEtat({ enCours: false, fait: false, erreur: d.message || t("cpt.desinsInvalide") });
    } catch {
      setEtat({ enCours: false, fait: false, erreur: t("cpt.connexionImpossible") });
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        {!id || !jeton ? (
          <>
            <h1 className={styles.titre}>{t("cpt.lienIncompletTitre")}</h1>
            <p className={styles.texte}>{t("cpt.desinsIncomplet")}</p>
            <Link className={styles.lien} to="/">{t("cpt.accueil")}</Link>
          </>
        ) : etat.fait ? (
          <>
            <h1 className={styles.titre}>{t("cpt.desinscrit")}</h1>
            {client ? (
              <>
                <p className={styles.texte}>{t("cpt.desinsClientFait")}</p>
                <Link className={styles.lien} to="/">{t("cpt.accueil")}</Link>
              </>
            ) : (
              <>
                <p className={styles.texte}>{t("cpt.desinsProspectFait")}</p>
                <Link className={styles.lien} to="/partenaires">{t("cpt.decouvrirPartenaires")}</Link>
              </>
            )}
          </>
        ) : (
          <>
            <h1 className={styles.titre}>{t("cpt.desinsTitre")}</h1>
            <p className={styles.texte}>{client
              ? t("cpt.desinsClient")
              : t("cpt.desinsProspect")}</p>
            {etat.erreur && <p className={styles.erreur} role="alert">{etat.erreur}</p>}
            <div className={styles.actions}>
              <button type="button" className={styles.bouton} onClick={confirmer} disabled={etat.enCours}>
                {etat.enCours ? t("cpt.desinsEnCours") : t("cpt.desinsConfirmer")}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
