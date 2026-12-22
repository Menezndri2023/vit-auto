import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { tempsRestant } from "../utils/tempsRestant";
import styles from "./AvisInvitation.module.css";
import local from "./ReponseReservation.module.css";

// Réponse du partenaire depuis l'e-mail « Nouvelle commande transmise » (lot D3,
// 22/12/2026). Le lien porte un jeton signé (server/services/reponseParEmail.js).
// RIEN ne se passe à l'ouverture — les antivirus de messagerie ouvrent les liens
// d'eux-mêmes : le partenaire confirme sur cette page, motif obligatoire pour
// un refus. Pas de connexion demandée : le jeton ne vaut que pour CETTE demande.
const TEXTE_TRAITEE = { confirmed: "Elle a été acceptée.", cancelled: "Elle a été refusée ou annulée.", expired: "Le délai de réponse est passé." };

export default function ReponseReservation() {
  const [params] = useSearchParams();
  const j = params.get("j") || "";
  const [choix, setChoix] = useState(params.get("choix") === "refuser" ? "refuser" : "accepter");
  const [demande, setDemande] = useState(null);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState({ enCours: false, fait: null, erreur: null });

  useDocumentMeta({ title: "Répondre à une réservation — VIT AUTO", robots: "noindex, nofollow" });

  useEffect(() => {
    if (!j) { setDemande({ etat: "invalide" }); return; }
    fetch(`/api/bookings/reponse-email?j=${encodeURIComponent(j)}`)
      .then((r) => r.json().catch(() => ({ etat: "invalide" })))
      .then((d) => setDemande(d?.etat ? d : { etat: "invalide" }))
      .catch(() => setDemande({ etat: "reseau" }));
  }, [j]);

  const confirmer = async () => {
    setEnvoi({ enCours: true, fait: null, erreur: null });
    try {
      const r = await fetch("/api/bookings/reponse-email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ j, choix, motif: choix === "refuser" ? motif : undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setEnvoi({ enCours: false, fait: choix, erreur: null });
      else {
        if (d.etat) setDemande(d.etat);
        setEnvoi({ enCours: false, fait: null, erreur: d.message || "Action impossible." });
      }
    } catch {
      setEnvoi({ enCours: false, fait: null, erreur: "Connexion impossible. Réessayez." });
    }
  };

  const espace = <Link className={styles.lien} to="/vendor/dashboard">Ouvrir mon espace partenaire</Link>;
  let contenu;
  if (!demande) contenu = <p className={styles.texte}>Chargement…</p>;
  else if (demande.etat === "invalide" || demande.etat === "reseau") {
    contenu = (<>
      <h1 className={styles.titre}>{demande.etat === "reseau" ? "Connexion impossible" : "Lien invalide"}</h1>
      <p className={styles.texte}>{demande.etat === "reseau" ? "Vérifiez votre connexion puis rouvrez le lien." : "Ce lien n'est pas reconnu. Répondez à la demande depuis votre espace partenaire."}</p>
      {espace}
    </>);
  } else if (envoi.fait) {
    contenu = (<>
      <h1 className={styles.titre}>{envoi.fait === "accepter" ? "Réservation acceptée" : "Réservation refusée"}</h1>
      <p className={styles.texte}>{envoi.fait === "accepter"
        ? `Le client est prévenu. Retrouvez la réservation ${demande.reference} et ses prochaines étapes dans votre espace.`
        : `Le client est prévenu du refus de la réservation ${demande.reference}.`}</p>
      {espace}
    </>);
  } else {
    const resume = (
      <div className={local.resume} data-testid="resume-demande">
        <span className={local.reference}>{demande.reference}</span>
        <strong>{demande.titre}</strong>
        <small>{[demande.client, demande.detail].filter(Boolean).join(" · ")}</small>
      </div>
    );
    if (demande.etat === "deja_traitee" || demande.etat === "expire") {
      contenu = (<>
        <h1 className={styles.titre}>{demande.etat === "expire" ? "Délai de réponse dépassé" : "Demande déjà traitée"}</h1>
        {resume}
        <p className={styles.texte}>{demande.etat === "expire" ? "Le délai pour répondre à cette demande est passé." : TEXTE_TRAITEE[demande.statut] || "Cette demande n'attend plus de réponse."}</p>
        {espace}
      </>);
    } else {
      const reste = tempsRestant(demande.expireLe);
      contenu = (<>
        <h1 className={styles.titre}>Répondre à la réservation</h1>
        {resume}
        {reste && <p className={reste.urgent ? local.urgent : local.delai}>{reste.texte}</p>}
        <div className={local.choix} role="radiogroup" aria-label="Votre réponse">
          {[["accepter", "Accepter"], ["refuser", "Refuser"]].map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={choix === v}
              className={choix === v ? local.choixActif : local.choixBouton} onClick={() => setChoix(v)}>{l}</button>
          ))}
        </div>
        {choix === "refuser" && (
          <label className={local.champ}>Motif du refus (le client est prévenu)
            <select className={local.select} value={motif} onChange={(e) => setMotif(e.target.value)}>
              <option value="">— Choisissez un motif —</option>
              {(demande.motifs || []).map((m) => <option key={m.code} value={m.code}>{m.libelle}</option>)}
            </select>
          </label>
        )}
        {envoi.erreur && <p className={styles.erreur} role="alert">{envoi.erreur}</p>}
        <div className={styles.actions}>
          <button type="button" className={choix === "refuser" ? local.refuser : styles.bouton}
            onClick={confirmer} disabled={envoi.enCours || (choix === "refuser" && !motif)}>
            {envoi.enCours ? "Envoi…" : choix === "accepter" ? "Confirmer l'acceptation" : "Confirmer le refus"}
          </button>
          {espace}
        </div>
      </>);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.carte}>{contenu}</div>
    </main>
  );
}
