import Ico from "../Icone/Ico";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import styles from "./LitigesConditions.module.css";
import { useI18n } from "../../context/I18nContext";
import { localeDe, libelleOu } from "../../utils/localeLangue";
import { texteEcheance } from "../../utils/echeanceLitige";

// ═══════════════════════════════════════════════════════════════════════════
// Réclamations (litiges) d'une transaction (2026-10-31, étendu le 2026-11-01)
// ═══════════════════════════════════════════════════════════════════════════
// `type` : "ie" (Import/Export, ouverture ici), "reservation" ou "logistique"
// (ouverture par l'écran existant : contestation, litige logistique).
// Une réclamation ne change ni le statut de la transaction, ni le règlement,
// ni la logistique, et ne bloque aucun fonds : l'écran ne le laisse jamais
// entendre. L'équipe VIT AUTO l'instruit ; l'issue est une décision écrite.

const MOTIFS = [
  ["non_recu", "Marchandise non reçue"], ["endommage", "Marchandise endommagée"], ["non_conforme", "Produit non conforme"],
  ["quantite_incorrecte", "Quantité incorrecte"], ["documents_manquants", "Documents manquants"], ["retard_important", "Retard important"],
  ["paiement_conteste", "Paiement contesté"], ["autre", "Autre motif"],
];
const LIBELLE_MOTIF = Object.fromEntries(MOTIFS);
const ETATS = {
  opened: "Ouverte", evidence_requested: "Pièces demandées", under_review: "En cours d'examen",
  resolved: "Décision rendue", rejected: "Rejetée", closed: "Close",
};
const SUIVANTS = {
  opened: ["evidence_requested", "under_review"], evidence_requested: ["under_review"],
  under_review: ["evidence_requested", "resolved", "rejected"], resolved: ["closed"], rejected: ["closed"], closed: [],
};
const LIBELLE_ACTION = { evidence_requested: "Demander des pièces", under_review: "Passer en examen", resolved: "Rendre une décision", rejected: "Rejeter", closed: "Clore" };
const PARTIE = { acheteur: "Acheteur", vendeur: "Vendeur", admin: "VIT AUTO" };
const fmtDate = (d, lang) => (d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "numeric", month: "short", year: "numeric" }) : "");
// Libellés dans la langue de l'interface (repli : les tables françaises).
const libelles = (t) => ({
  motif: (m) => (LIBELLE_MOTIF[m] ? libelleOu(t, `lit.l.motif.${m}`, LIBELLE_MOTIF[m]) : m),
  etat: (e) => (ETATS[e] ? libelleOu(t, `lit.l.etat.${e}`, ETATS[e]) : e),
  action: (a) => (LIBELLE_ACTION[a] ? libelleOu(t, `lit.l.action.${a}`, LIBELLE_ACTION[a]) : a),
  partie: (p) => (p === "admin" || !PARTIE[p] ? PARTIE[p] : libelleOu(t, `lit.l.partie.${p}`, PARTIE[p])),
});
const MAX_MO = 8;

const lireFichier = (fichier) => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => ko(new Error("Lecture du fichier impossible."));
  r.readAsDataURL(fichier);
});

function Litige({ litige, role, appeler }) {
  const { t, lang } = useI18n();
  const L = libelles(t);
  const [texte, setTexte] = useState("");
  const [decision, setDecision] = useState({ vers: null, decision: "", justification: "", note: "" });
  const ouvert = litige.etat !== "closed";

  const deposer = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!(f.type.startsWith("image/") || f.type === "application/pdf")) return appeler(null, null, t("lit.l.e.format"));
    if (f.size > MAX_MO * 1024 * 1024) return appeler(null, null, t("lit.l.e.lourd", { n: MAX_MO }));
    appeler(`/api/litiges/${litige._id}/pieces`, { nom: f.name, fichier: await lireFichier(f) });
  };
  const exigeDecision = decision.vers === "resolved" || decision.vers === "rejected";

  return (
    <article className={`${styles.litige} ${ouvert ? styles.litigeOuvert : ""}`}>
      <p>
        <strong>{litige.reference}</strong> — {L.motif(litige.motif)}{" "}
        <span className={`${styles.statut} ${litige.etat === "closed" ? styles.statutClos : ""}`}>{L.etat(litige.etat)}</span>
      </p>
      <p className={styles.muted}>{t("lit.l.ouverteLe", { date: fmtDate(litige.ouvertLe, lang), partie: L.partie(litige.partieOuvrante) ?? "" })} <span data-testid="echeance-litige">{texteEcheance(litige, new Date(), t, lang)}</span></p>
      <p>{litige.description}</p>
      {litige.contexte?.fondsLiberes && (
        <p className={styles.note}>{t("lit.l.fondsLiberes")}</p>
      )}
      {litige.issue?.decision && (
        <div className={styles.note}><strong>{t("lit.l.decisionDe")}</strong> {litige.issue.decision}<br /><strong>{t("lit.l.justificationDe")}</strong> {litige.issue.justification}</div>
      )}

      {litige.pieces?.length > 0 && (
        <>
          <h4 className={styles.sousTitre}>{t("lit.l.pieces")}</h4>
          <ul className={styles.liste}>
            {litige.pieces.map((p) => <li key={p._id}><a href={p.url} target="_blank" rel="noopener noreferrer">{p.nom}</a> — {L.partie(p.partie)}, {fmtDate(p.le, lang)}</li>)}
          </ul>
        </>
      )}
      {litige.messages?.length > 0 && (
        <>
          <h4 className={styles.sousTitre}>{t("lit.l.echanges")}</h4>
          <ul className={styles.liste}>
            {litige.messages.map((m) => <li key={m._id}><strong>{L.partie(m.partie)}</strong> ({fmtDate(m.le, lang)}) : {m.texte}</li>)}
          </ul>
        </>
      )}

      {ouvert && (
        <>
          <div className={styles.grille}>
            <div className={`${styles.champ} ${styles.pleine}`}>
              <label htmlFor={`msg-${litige._id}`}>{t("lit.l.votreMessage")}</label>
              <textarea id={`msg-${litige._id}`} rows={2} value={texte} onChange={(e) => setTexte(e.target.value)} />
            </div>
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.boutonSec} disabled={!texte.trim()}
              onClick={() => { appeler(`/api/litiges/${litige._id}/messages`, { texte }); setTexte(""); }}>{t("lit.l.envoyer")}</button>
            <label className={styles.boutonSec} style={{ position: "relative", overflow: "hidden" }}>
              {t("lit.l.joindre")}
              <input type="file" accept="image/*,application/pdf" onChange={deposer} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
            </label>
          </div>
        </>
      )}

      {role === "admin" && SUIVANTS[litige.etat]?.length > 0 && (
        <>
          <h4 className={styles.sousTitre}>{t("lit.l.instruction")}</h4>
          <div className={styles.actions}>
            {SUIVANTS[litige.etat].map((v) => (
              <button key={v} type="button" className={styles.boutonSec} onClick={() => setDecision((d) => ({ ...d, vers: v }))}>{L.action(v)}</button>
            ))}
          </div>
          {decision.vers && (
            <div className={styles.grille}>
              {exigeDecision && (
                <>
                  <div className={`${styles.champ} ${styles.pleine}`}>
                    <label htmlFor={`dec-${litige._id}`}>{t("lit.l.decision")}</label>
                    <textarea id={`dec-${litige._id}`} rows={2} value={decision.decision} onChange={(e) => setDecision((d) => ({ ...d, decision: e.target.value }))} />
                  </div>
                  <div className={`${styles.champ} ${styles.pleine}`}>
                    <label htmlFor={`jus-${litige._id}`}>{t("lit.l.justification")}</label>
                    <textarea id={`jus-${litige._id}`} rows={3} value={decision.justification} onChange={(e) => setDecision((d) => ({ ...d, justification: e.target.value }))} />
                  </div>
                </>
              )}
              <div className={`${styles.champ} ${styles.pleine}`}>
                <label htmlFor={`note-${litige._id}`}>{t("lit.l.noteInterne")}</label>
                <input id={`note-${litige._id}`} value={decision.note} onChange={(e) => setDecision((d) => ({ ...d, note: e.target.value }))} />
              </div>
              <div className={`${styles.actions} ${styles.pleine}`}>
                <button type="button" className={styles.bouton}
                  disabled={exigeDecision && (!decision.decision.trim() || !decision.justification.trim())}
                  onClick={() => { appeler(`/api/litiges/${litige._id}/etat`, decision, null, "PATCH"); setDecision({ vers: null, decision: "", justification: "", note: "" }); }}>
                  {t("lit.l.confirmer", { action: L.action(decision.vers) })}
                </button>
                <button type="button" className={styles.boutonSec} onClick={() => setDecision({ vers: null, decision: "", justification: "", note: "" })}>{t("lit.annuler")}</button>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}

export default function LitigesTransaction({ txId, role, ouvrable, type = "ie" }) {
  const { t } = useI18n();
  const L = libelles(t);
  const { token } = useAuth();
  const [litiges, setLitiges] = useState(null);
  const [form, setForm] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    const url = type === "ie" ? `/api/import-export/transactions/${txId}/litiges` : `/api/litiges/cible/${type}/${txId}`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) setLitiges((await r.json()).litiges || []);
  }, [txId, token, type]);
  useEffect(() => { charger(); }, [charger]);

  // url null + message : erreur locale (fichier refusé avant envoi).
  const appeler = async (url, corps, messageLocal = null, methode = "POST") => {
    if (!url) { setErreur(messageLocal); return; }
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(url, { method: methode, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(corps) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("lit.actionImpossible"));
      setForm(null);
      await charger();
    } catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  if (litiges === null) return null;
  const enCours = litiges.find((l) => l.etat !== "closed");
  if (!litiges.length && !(ouvrable && type === "ie")) return null;

  return (
    <section className={styles.bloc} aria-labelledby="titre-litiges" aria-busy={envoi}>
      <h3 id="titre-litiges" className={styles.titre}><Ico e="⚖️" /> {t("lit.l.titre")}</h3>
      <p className={styles.muted}>
        {t("lit.l.intro")}
      </p>
      {type === "reservation" && role === "admin" && (
        <p className={styles.note}>{t("lit.l.adminResa")}</p>
      )}
      {type === "logistique" && role === "admin" && (
        <p className={styles.note}>{t("lit.l.adminLog")}</p>
      )}
      {litiges.map((l) => <Litige key={l._id} litige={l} role={role} appeler={appeler} />)}

      {ouvrable && type === "ie" && !enCours && !form && (
        <div className={styles.actions}>
          <button type="button" className={styles.boutonSec} onClick={() => setForm({ motif: "non_conforme", description: "" })}>{t("lit.l.ouvrir")}</button>
        </div>
      )}
      {form && (
        <div className={styles.grille}>
          <div className={styles.champ}>
            <label htmlFor="lit-motif">{t("lit.l.motif")}</label>
            <select id="lit-motif" value={form.motif} onChange={(e) => setForm((f) => ({ ...f, motif: e.target.value }))}>
              {MOTIFS.map(([v]) => <option key={v} value={v}>{L.motif(v)}</option>)}
            </select>
          </div>
          <div className={`${styles.champ} ${styles.pleine}`}>
            <label htmlFor="lit-desc">{t("lit.l.decrivez")}</label>
            <textarea id="lit-desc" rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          </div>
          <div className={`${styles.actions} ${styles.pleine}`}>
            <button type="button" className={styles.bouton} disabled={envoi || form.description.trim().length < 10}
              onClick={() => appeler(`/api/import-export/transactions/${txId}/litiges`, form)}>{t("lit.l.ouvrirLa")}</button>
            <button type="button" className={styles.boutonSec} onClick={() => setForm(null)}>{t("lit.annuler")}</button>
          </div>
        </div>
      )}
      {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}
    </section>
  );
}
