import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import styles from "./AvisInvitation.module.css";

// Page ouverte par un client depuis le lien que son loueur lui a envoyé
// (exploitant, 2026-12-06) : il note le loueur qui l'a servi hors du site.
// L'avis sera affiché avec la mention « Client du loueur, location hors
// VIT AUTO ». Connexion obligatoire (un avis = un compte, une fois par loueur).
export default function AvisInvitation() {
  const { jeton } = useParams();
  const { user, token } = useAuth();
  const [etat, setEtat] = useState({ chargement: true, erreur: null, loueur: null, statut: null });
  const [note, setNote] = useState(0);
  const [commentaire, setCommentaire] = useState("");
  const [envoi, setEnvoi] = useState({ enCours: false, erreur: null, fait: false });

  useDocumentMeta({ title: "Donner votre avis — VIT AUTO", robots: "noindex, nofollow" });

  useEffect(() => {
    let annule = false;
    fetch(`/api/reviews/invitations/${encodeURIComponent(jeton)}`)
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => {
        if (annule) return;
        if (!ok) setEtat({ chargement: false, erreur: d.message || "Ce lien d'avis n'existe pas.", loueur: null, statut: null });
        else setEtat({ chargement: false, erreur: null, loueur: d.loueur, statut: d.statut });
      })
      .catch(() => { if (!annule) setEtat({ chargement: false, erreur: "Connexion impossible. Réessayez.", loueur: null, statut: null }); });
    return () => { annule = true; };
  }, [jeton]);

  const envoyer = async (e) => {
    e.preventDefault();
    if (!note) { setEnvoi({ enCours: false, erreur: "Choisissez une note de 1 à 5 étoiles.", fait: false }); return; }
    setEnvoi({ enCours: true, erreur: null, fait: false });
    try {
      const r = await fetch(`/api/reviews/invitations/${encodeURIComponent(jeton)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note, commentaire }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setEnvoi({ enCours: false, erreur: null, fait: true });
      else setEnvoi({ enCours: false, erreur: d.message || "Impossible d'enregistrer votre avis.", fait: false });
    } catch {
      setEnvoi({ enCours: false, erreur: "Connexion impossible. Réessayez.", fait: false });
    }
  };

  const retour = encodeURIComponent(`/avis/${jeton}`);

  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        {etat.chargement ? (
          <p className={styles.texte}>Chargement…</p>
        ) : etat.erreur ? (
          <>
            <h1 className={styles.titre}>Lien indisponible</h1>
            <p className={styles.texte}>{etat.erreur}</p>
            <Link className={styles.lien} to="/">Aller à l'accueil</Link>
          </>
        ) : envoi.fait ? (
          <>
            <h1 className={styles.titre}>Merci pour votre avis</h1>
            <p className={styles.texte}>Il est publié sur la page de {etat.loueur.nom} et aide d'autres clients à choisir en confiance.</p>
            <Link className={styles.bouton} to={`/partner/${etat.loueur._id}`}>Voir la page du loueur</Link>
          </>
        ) : etat.statut !== "en_attente" ? (
          <>
            <h1 className={styles.titre}>{etat.statut === "utilisee" ? "Avis déjà déposé" : "Lien expiré"}</h1>
            <p className={styles.texte}>
              {etat.statut === "utilisee"
                ? "Ce lien a déjà servi. Merci !"
                : `Ce lien a expiré. Demandez-en un nouveau à ${etat.loueur.nom}.`}
            </p>
            <Link className={styles.lien} to={`/partner/${etat.loueur._id}`}>Voir la page du loueur</Link>
          </>
        ) : (
          <>
            {etat.loueur.logo && <img className={styles.logo} src={etat.loueur.logo} alt="" />}
            <h1 className={styles.titre}>Votre avis sur {etat.loueur.nom}</h1>
            <p className={styles.texte}>
              {etat.loueur.nom}{etat.loueur.ville ? ` (${etat.loueur.ville})` : ""} vous invite à partager votre expérience de location.
              Votre avis sera publié avec la mention « Client du loueur, location hors VIT AUTO ».
            </p>
            {!user ? (
              <div className={styles.actions}>
                <Link className={styles.bouton} to={`/login?redirect=${retour}`}>Se connecter pour noter</Link>
                <Link className={styles.lien} to={`/register?redirect=${retour}`}>Créer un compte gratuit</Link>
              </div>
            ) : (
              <form onSubmit={envoyer} className={styles.formulaire}>
                <fieldset className={styles.etoiles}>
                  <legend className={styles.legende}>Votre note</legend>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n} type="button"
                      className={n <= note ? styles.etoileActive : styles.etoile}
                      aria-label={`${n} étoile${n > 1 ? "s" : ""} sur 5`}
                      aria-pressed={n === note}
                      onClick={() => setNote(n)}
                    >★</button>
                  ))}
                </fieldset>
                <label className={styles.legende} htmlFor="avis-commentaire">Votre commentaire (facultatif)</label>
                <textarea
                  id="avis-commentaire" className={styles.zone} rows={4} maxLength={1000}
                  value={commentaire} onChange={(e) => setCommentaire(e.target.value)}
                  placeholder="Véhicule, accueil, ponctualité, prix…"
                />
                {envoi.erreur && <p className={styles.erreur} role="alert">{envoi.erreur}</p>}
                <button className={styles.bouton} type="submit" disabled={envoi.enCours}>
                  {envoi.enCours ? "Envoi…" : "Publier mon avis"}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
