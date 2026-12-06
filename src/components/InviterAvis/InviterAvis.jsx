import { useCallback, useEffect, useState } from "react";
import styles from "./InviterAvis.module.css";

// Onglet Clients du loueur (exploitant, 2026-12-06) : faire noter les clients
// servis hors du site. Un lien personnel à usage unique par client, envoyé
// par WhatsApp ou copié. L'avis est publié avec la mention « Client du
// loueur, location hors VIT AUTO » ; le loueur ne peut ni le modifier ni le
// masquer.
const STATUTS = {
  en_attente: { libelle: "En attente", classe: "attente" },
  utilisee:   { libelle: "Avis reçu",  classe: "recu" },
  expiree:    { libelle: "Expiré",     classe: "expire" },
};

const messageWhatsApp = (loueur, lien) =>
  `Bonjour, merci d'avoir loué chez ${loueur}. Pourriez-vous donner votre avis en une minute ? ${lien}`;

export default function InviterAvis({ token }) {
  const [repere, setRepere] = useState("");
  const [cree, setCree] = useState(null);       // { lien, loueur }
  const [liste, setListe] = useState([]);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [copie, setCopie] = useState(false);

  const charger = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetch("/api/reviews/invitations/mine", { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setListe((await r.json()).invitations || []);
    } catch { /* liste facultative */ }
  }, [token]);

  useEffect(() => { charger(); }, [charger]);

  const creer = async (e) => {
    e.preventDefault();
    setEnCours(true); setErreur(null); setCopie(false);
    try {
      const r = await fetch("/api/reviews/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ repere }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setCree({ lien: d.lien, loueur: d.loueur }); setRepere(""); charger(); }
      else setErreur(d.message || "Impossible de créer le lien.");
    } catch { setErreur("Connexion impossible. Réessayez."); }
    setEnCours(false);
  };

  const copier = async () => {
    try { await navigator.clipboard.writeText(cree.lien); setCopie(true); } catch { setCopie(false); }
  };

  const recus = liste.filter((i) => i.statut === "utilisee").length;

  return (
    <section className={styles.bloc} aria-labelledby="inviter-avis-titre">
      <h3 id="inviter-avis-titre" className={styles.titre}>Faire noter mes clients</h3>
      <p className={styles.texte}>
        Vos clients servis hors de VIT AUTO peuvent vous noter. Créez un lien personnel pour chacun et envoyez-le-lui :
        l'avis apparaîtra sur votre page avec la mention « Client du loueur, location hors VIT AUTO ».
        Chaque lien ne sert qu'une fois et reste valable 60 jours.
      </p>

      <form className={styles.ligne} onSubmit={creer}>
        <label className={styles.cache} htmlFor="inviter-avis-repere">Repère (facultatif)</label>
        <input
          id="inviter-avis-repere" className={styles.champ} maxLength={80}
          value={repere} onChange={(e) => setRepere(e.target.value)}
          placeholder="Repère pour vous, ex. Karim, Clio du 12/11"
        />
        <button className={styles.bouton} type="submit" disabled={enCours}>{enCours ? "Création…" : "Créer un lien"}</button>
      </form>
      {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}

      {cree && (
        <div className={styles.cree}>
          <code className={styles.lien}>{cree.lien}</code>
          <div className={styles.ligne}>
            <a
              className={styles.bouton}
              href={`https://wa.me/?text=${encodeURIComponent(messageWhatsApp(cree.loueur, cree.lien))}`}
              target="_blank" rel="noopener noreferrer"
            >Envoyer par WhatsApp</a>
            <button className={styles.secondaire} type="button" onClick={copier}>{copie ? "Lien copié" : "Copier le lien"}</button>
          </div>
        </div>
      )}

      {liste.length > 0 && (
        <>
          <p className={styles.resume}>{liste.length} lien{liste.length > 1 ? "s" : ""} créé{liste.length > 1 ? "s" : ""}, {recus} avis reçu{recus > 1 ? "s" : ""}.</p>
          <ul className={styles.liste}>
            {liste.map((i) => {
              const s = STATUTS[i.statut] || STATUTS.en_attente;
              return (
                <li key={i._id} className={styles.item}>
                  <span className={styles.repere}>{i.repere || "Sans repère"}</span>
                  <span className={styles[s.classe]}>{s.libelle}{i.avis ? ` · ${"★".repeat(i.avis.note)}` : ""}</span>
                  <span className={styles.date}>{new Date(i.createdAt).toLocaleDateString("fr-FR")}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
