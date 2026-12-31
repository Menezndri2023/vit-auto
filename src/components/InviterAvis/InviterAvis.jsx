import { useCallback, useEffect, useState } from "react";
import styles from "./InviterAvis.module.css";
import { useI18n } from "../../context/I18nContext";
import { localeDe, pluriel } from "../../utils/localeLangue";

// Onglet Clients du loueur (exploitant, 2026-12-06) : faire noter les clients
// servis hors du site. Un lien personnel à usage unique par client, envoyé
// par WhatsApp ou copié. L'avis est publié avec la mention « Client du
// loueur, location hors VIT AUTO » ; le loueur ne peut ni le modifier ni le
// masquer.
const STATUTS = {
  en_attente: { libelle: "iav.st.en_attente", classe: "attente" },
  utilisee:   { libelle: "iav.st.utilisee",   classe: "recu" },
  expiree:    { libelle: "iav.st.expiree",    classe: "expire" },
};

// Message rédigé dans la langue de la page du loueur.
const messageWhatsApp = (t, loueur, lien) => t("iav.whatsapp", { loueur, lien });

export default function InviterAvis({ token }) {
  const { t, lang } = useI18n();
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
      else setErreur(d.message || t("iav.erreurCreation"));
    } catch { setErreur(t("iav.connexion")); }
    setEnCours(false);
  };

  const copier = async () => {
    try { await navigator.clipboard.writeText(cree.lien); setCopie(true); } catch { setCopie(false); }
  };

  const recus = liste.filter((i) => i.statut === "utilisee").length;

  return (
    <section className={styles.bloc} aria-labelledby="inviter-avis-titre">
      <h3 id="inviter-avis-titre" className={styles.titre}>{t("iav.titre")}</h3>
      <p className={styles.texte}>
        {t("iav.texte")}
      </p>

      <form className={styles.ligne} onSubmit={creer}>
        <label className={styles.cache} htmlFor="inviter-avis-repere">{t("iav.repere")}</label>
        <input
          id="inviter-avis-repere" className={styles.champ} maxLength={80}
          value={repere} onChange={(e) => setRepere(e.target.value)}
          placeholder={t("iav.repereEx")}
        />
        <button className={styles.bouton} type="submit" disabled={enCours}>{enCours ? t("iav.creation") : t("iav.creer")}</button>
      </form>
      {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}

      {cree && (
        <div className={styles.cree}>
          <code className={styles.lien}>{cree.lien}</code>
          <div className={styles.ligne}>
            <a
              className={styles.bouton}
              href={`https://wa.me/?text=${encodeURIComponent(messageWhatsApp(t, cree.loueur, cree.lien))}`}
              target="_blank" rel="noopener noreferrer"
            >{t("iav.envoyerWa")}</a>
            <button className={styles.secondaire} type="button" onClick={copier}>{copie ? t("iav.copie") : t("iav.copier")}</button>
          </div>
        </div>
      )}

      {liste.length > 0 && (
        <>
          <p className={styles.resume}>{t("iav.resume", { liens: pluriel(t, "iav.nLiens", liste.length), recus: pluriel(t, "iav.nRecus", recus) })}</p>
          <ul className={styles.liste}>
            {liste.map((i) => {
              const s = STATUTS[i.statut] || STATUTS.en_attente;
              return (
                <li key={i._id} className={styles.item}>
                  <span className={styles.repere}>{i.repere || t("iav.sansRepere")}</span>
                  <span className={styles[s.classe]}>{t(s.libelle)}{i.avis ? ` · ${"★".repeat(i.avis.note)}` : ""}</span>
                  <span className={styles.date}>{new Date(i.createdAt).toLocaleDateString(localeDe(lang))}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
