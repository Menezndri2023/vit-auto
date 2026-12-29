import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { useI18n } from "../context/I18nContext";
import styles from "./AvisInvitation.module.css";

// Page ouverte par un client depuis le lien que son loueur lui a envoyé
// (exploitant, 2026-12-06) : il note le loueur qui l'a servi hors du site.
// L'avis sera affiché avec la mention « Client du loueur, location hors
// VIT AUTO ». Connexion obligatoire (un avis = un compte, une fois par loueur).
export default function AvisInvitation() {
  const { jeton } = useParams();
  const { user, token } = useAuth();
  const { t } = useI18n();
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
        if (!ok) setEtat({ chargement: false, erreur: d.message || t("avi.inexistant"), loueur: null, statut: null });
        else setEtat({ chargement: false, erreur: null, loueur: d.loueur, statut: d.statut });
      })
      .catch(() => { if (!annule) setEtat({ chargement: false, erreur: t("rrp.connexionReessayez"), loueur: null, statut: null }); });
    return () => { annule = true; };
  }, [jeton, t]);

  const envoyer = async (e) => {
    e.preventDefault();
    if (!note) { setEnvoi({ enCours: false, erreur: t("avi.choisirNote"), fait: false }); return; }
    setEnvoi({ enCours: true, erreur: null, fait: false });
    try {
      const r = await fetch(`/api/reviews/invitations/${encodeURIComponent(jeton)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note, commentaire }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setEnvoi({ enCours: false, erreur: null, fait: true });
      else setEnvoi({ enCours: false, erreur: d.message || t("avi.impossible"), fait: false });
    } catch {
      setEnvoi({ enCours: false, erreur: t("rrp.connexionReessayez"), fait: false });
    }
  };

  const retour = encodeURIComponent(`/avis/${jeton}`);

  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        {etat.chargement ? (
          <p className={styles.texte}>{t("svr.p.chargement")}</p>
        ) : etat.erreur ? (
          <>
            <h1 className={styles.titre}>{t("avi.indisponible")}</h1>
            <p className={styles.texte}>{etat.erreur}</p>
            <Link className={styles.lien} to="/">{t("avi.accueil")}</Link>
          </>
        ) : envoi.fait ? (
          <>
            <h1 className={styles.titre}>{t("avi.merci")}</h1>
            <p className={styles.texte}>{t("avi.publie", { nom: etat.loueur.nom })}</p>
            <Link className={styles.bouton} to={`/partner/${etat.loueur._id}`}>{t("avi.voirLoueur")}</Link>
          </>
        ) : etat.statut !== "en_attente" ? (
          <>
            <h1 className={styles.titre}>{etat.statut === "utilisee" ? t("avi.deja") : t("avi.expire")}</h1>
            <p className={styles.texte}>
              {etat.statut === "utilisee"
                ? t("avi.dejaServi")
                : t("avi.expireAide", { nom: etat.loueur.nom })}
            </p>
            <Link className={styles.lien} to={`/partner/${etat.loueur._id}`}>{t("avi.voirLoueur")}</Link>
          </>
        ) : (
          <>
            {etat.loueur.logo && <img className={styles.logo} src={etat.loueur.logo} alt="" />}
            <h1 className={styles.titre}>{t("avi.titre", { nom: etat.loueur.nom })}</h1>
            <p className={styles.texte}>
              {t("avi.invite", { nom: `${etat.loueur.nom}${etat.loueur.ville ? ` (${etat.loueur.ville})` : ""}` })}
              {" "}{t("avi.mention")}
            </p>
            {!user ? (
              <div className={styles.actions}>
                <Link className={styles.bouton} to={`/login?redirect=${retour}`}>{t("avi.seConnecter")}</Link>
                <Link className={styles.lien} to={`/register?redirect=${retour}`}>{t("avi.creerCompte")}</Link>
              </div>
            ) : (
              <form onSubmit={envoyer} className={styles.formulaire}>
                <fieldset className={styles.etoiles}>
                  <legend className={styles.legende}>{t("avi.note")}</legend>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n} type="button"
                      className={n <= note ? styles.etoileActive : styles.etoile}
                      aria-label={t(n > 1 ? "avi.etoilesN" : "avi.etoile1", { n })}
                      aria-pressed={n === note}
                      onClick={() => setNote(n)}
                    >★</button>
                  ))}
                </fieldset>
                <label className={styles.legende} htmlFor="avis-commentaire">{t("avi.commentaire")}</label>
                <textarea
                  id="avis-commentaire" className={styles.zone} rows={4} maxLength={1000}
                  value={commentaire} onChange={(e) => setCommentaire(e.target.value)}
                  placeholder={t("avi.placeholder")}
                />
                {envoi.erreur && <p className={styles.erreur} role="alert">{envoi.erreur}</p>}
                <button className={styles.bouton} type="submit" disabled={envoi.enCours}>
                  {envoi.enCours ? t("rrp.envoi") : t("avi.publier")}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
