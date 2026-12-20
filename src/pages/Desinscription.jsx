import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import styles from "./AvisInvitation.module.css";

// Désinscription des e-mails de prospection (19/12/2026, loi 09-08 : droit
// d'opposition). Ouverte depuis le lien en bas de chaque e-mail de la campagne
// de recrutement. Un bouton à confirmer, plutôt qu'une désinscription à
// l'ouverture : les antivirus de messagerie ouvrent les liens d'eux-mêmes et
// désinscriraient des agences qui n'ont rien demandé.
export default function Desinscription() {
  const [params] = useSearchParams();
  const id = params.get("id") || "";
  const t = params.get("t") || "";
  // Client inscrit (CRM lot 5) : e-mails commerciaux de VIT AUTO, pas la prospection.
  const client = params.get("type") === "client";
  const [etat, setEtat] = useState({ enCours: false, fait: false, erreur: null });

  useDocumentMeta({ title: "Désinscription — VIT AUTO", robots: "noindex, nofollow" });

  const confirmer = async () => {
    setEtat({ enCours: true, fait: false, erreur: null });
    try {
      const r = await fetch(client ? "/api/contacts-clients/desinscription" : "/api/partner-crm/desinscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, t }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setEtat({ enCours: false, fait: true, erreur: null });
      else setEtat({ enCours: false, fait: false, erreur: d.message || "Lien de désinscription invalide." });
    } catch {
      setEtat({ enCours: false, fait: false, erreur: "Connexion impossible. Réessayez." });
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        {!id || !t ? (
          <>
            <h1 className={styles.titre}>Lien incomplet</h1>
            <p className={styles.texte}>Ouvrez le lien de désinscription tel qu'il figure dans notre e-mail, ou répondez simplement « STOP » à ce message.</p>
            <Link className={styles.lien} to="/">Aller à l'accueil</Link>
          </>
        ) : etat.fait ? (
          <>
            <h1 className={styles.titre}>Vous êtes désinscrit</h1>
            {client ? (
              <>
                <p className={styles.texte}>Vous ne recevrez plus nos offres par e-mail. Les e-mails liés à vos réservations (confirmation, suivi) continuent d'arriver. Vous pouvez réactiver les offres dans votre profil.</p>
                <Link className={styles.lien} to="/">Aller à l'accueil</Link>
              </>
            ) : (
              <>
                <p className={styles.texte}>Vous ne recevrez plus nos messages de prospection. Si vous changez d'avis, la page partenaires reste ouverte à tout moment.</p>
                <Link className={styles.lien} to="/partenaires">Découvrir l'offre partenaires</Link>
              </>
            )}
          </>
        ) : (
          <>
            <h1 className={styles.titre}>Ne plus recevoir nos e-mails</h1>
            <p className={styles.texte}>{client
              ? "Confirmez pour ne plus recevoir les offres de VIT AUTO par e-mail."
              : "Confirmez pour ne plus recevoir les messages de prospection de VIT AUTO à cette adresse."}</p>
            {etat.erreur && <p className={styles.erreur} role="alert">{etat.erreur}</p>}
            <div className={styles.actions}>
              <button type="button" className={styles.bouton} onClick={confirmer} disabled={etat.enCours}>
                {etat.enCours ? "Désinscription…" : "Confirmer ma désinscription"}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
