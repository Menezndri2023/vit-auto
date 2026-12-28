import Ico from "../Icone/Ico";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { INCOTERMS, INCOTERM_STAGES, getIncoterm } from "../../constants/incoterms";
import { useI18n } from "../../context/I18nContext";
import { libelleOu, localeDe } from "../../utils/localeLangue";
import { libelleIncoterm, resumeIncoterm, etapeIncoterm, partieIncoterm } from "../../utils/incotermLangue";
import styles from "./ConditionsIncoterm.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// Conditions Incoterms® 2020 d'une commande Trade ou Parts (2026-10-28)
// ═══════════════════════════════════════════════════════════════════════════
// Le serveur fait foi (routes /api/incoterms) : rôles, lieu nommé
// obligatoire, accord des deux parties, motif exigé après accord. L'assistant
// propose des règles, il ne choisit jamais à la place des parties.

const MODES = [["maritime", "Maritime"], ["routier", "Routier"], ["aerien", "Aérien"], ["ferroviaire", "Ferroviaire"], ["multimodal", "Multimodal"]];
const LIBELLES_STATUT_PROPOSITION = { recommande: "Recommandé", alternative: "Alternative", a_examiner: "À examiner" };
const fmtDate = (d, loc = "fr-FR") => (d ? new Date(d).toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" }) : "");

function Assistant({ onChoisir }) {
  const { token } = useAuth();
  const { t } = useI18n();
  const [s, setS] = useState({ modeTransport: "maritime", conteneurise: false, organisateurTransport: "acheteur", formalitesExport: "vendeur", formalitesImport: "acheteur", assuranceParVendeur: false, vendeurLivreADestination: false, vendeurDecharge: false });
  const [r, setR] = useState(null);
  const maj = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const lancer = async () => {
    const rep = await fetch("/api/incoterms/recommandation", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(s) });
    setR(await rep.json().catch(() => null));
  };
  const choix = (k, label, options) => (
    <div className={styles.champ}>
      <label htmlFor={`ia-${k}`}>{label}</label>
      <select id={`ia-${k}`} value={String(s[k])} onChange={(e) => maj(k, e.target.value === "true" ? true : e.target.value === "false" ? false : e.target.value)}>
        {options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
      </select>
    </div>
  );
  return (
    <div className={styles.bloc} style={{ background: "#f8fafc" }}>
      <h4 className={styles.titre}><Ico e="🧭" /> {t("ci.a.titre")}</h4>
      <div className={styles.grille}>
        {choix("modeTransport", t("ci.modeTransport"), MODES.map(([v, l]) => [v, libelleOu(t, `ci.mode.${v}`, l)]))}
        {s.modeTransport === "maritime" && choix("conteneurise", t("ci.a.conteneur"), [[false, t("ci.a.nonBord")], [true, t("ci.a.ouiConteneur")]])}
        {choix("organisateurTransport", t("ci.a.organisateur"), [["acheteur", t("ci.lAcheteur")], ["vendeur", t("ci.leVendeur")]])}
        {choix("formalitesExport", t("ci.a.export"), [["vendeur", t("ci.leVendeur")], ["acheteur", t("ci.lAcheteur")]])}
        {s.organisateurTransport === "vendeur" && choix("vendeurLivreADestination", t("ci.a.risque"), [[false, t("ci.a.nonDepart")], [true, t("ci.a.ouiDestination")]])}
        {s.organisateurTransport === "vendeur" && !s.vendeurLivreADestination && choix("assuranceParVendeur", t("ci.a.assurance"), [[false, t("ci.non")], [true, t("ci.oui")]])}
        {s.organisateurTransport === "vendeur" && s.vendeurLivreADestination && choix("formalitesImport", t("ci.a.import"), [["acheteur", t("ci.lAcheteur")], ["vendeur", t("ci.leVendeur")]])}
        {s.organisateurTransport === "vendeur" && s.vendeurLivreADestination && s.formalitesImport !== "vendeur" && choix("vendeurDecharge", t("ci.a.decharge"), [[false, t("ci.non")], [true, t("ci.oui")]])}
      </div>
      <div className={styles.actions}><button type="button" className={styles.boutonSec} onClick={lancer}>{t("ci.a.voir")}</button></div>
      {r && (
        <>
          {r.propositions?.map((p) => (
            <div key={p.code} className={`${styles.proposition} ${p.statut === "recommande" ? styles.recommande : ""}`}>
              <strong>{p.libelle}</strong> — <span className={styles.muted}>{libelleOu(t, `ci.statut.${p.statut}`, LIBELLES_STATUT_PROPOSITION[p.statut])}</span>
              <p className={styles.muted}>{p.raison}</p>
              <button type="button" className={styles.boutonSec} onClick={() => onChoisir(p.code, s.modeTransport)}>{t("ci.a.utiliser", { code: p.code })}</button>
            </div>
          ))}
          {r.avertissements?.map((a) => <p key={a} className={styles.alerte}><Ico e="⚠" /> {a}</p>)}
          <p className={styles.muted}>{r.avertissementAide}</p>
        </>
      )}
    </div>
  );
}

export default function ConditionsIncoterm({ type, id }) {
  const { token } = useAuth();
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const [etat, setEtat] = useState(null);
  const [erreur, setErreur] = useState("");
  const [edition, setEdition] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [form, setForm] = useState({ regle: "", lieuNomme: "", pays: "", modeTransport: "", notes: "", referenceDevis: "", motif: "" });
  const [occupe, setOccupe] = useState(false);
  const base = `/api/incoterms/commandes/${type}/${id}`;

  const api = useCallback(async (url, options = {}) => {
    const r = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
    const c = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(c.message || t("ci.erreur"));
    return c;
  }, [token, t]);

  const charger = useCallback(() => { api(base).then(setEtat).catch((e) => setErreur(e.message)); }, [api, base]);
  useEffect(() => { if (id) charger(); }, [charger, id]);

  if (erreur && !etat) return null;   // commande inaccessible : rien à montrer
  if (!etat) return null;
  const c = etat.conditions;
  const ouvrirEdition = () => {
    setForm({ regle: c?.regle || etat.suggestion?.regle || "", lieuNomme: c?.lieuNomme || "", pays: c?.pays || "", modeTransport: c?.modeTransport || "", notes: c?.notes || "", referenceDevis: c?.referenceDevis || "", motif: "" });
    setEdition(true);
  };
  const envoyer = async (e) => {
    e.preventDefault();
    setOccupe(true); setErreur("");
    try { setEtat(await api(base, { method: "PUT", body: JSON.stringify(form) })); setEdition(false); setAssistant(false); }
    catch (err) { setErreur(err.message); } finally { setOccupe(false); }
  };
  const valider = async () => {
    setOccupe(true); setErreur("");
    try { setEtat(await api(`${base}/valider`, { method: "POST" })); } catch (err) { setErreur(err.message); } finally { setOccupe(false); }
  };
  const regleInfo = getIncoterm(c?.regle);
  const autre = etat.role === "acheteur" ? "vendeur" : "acheteur";

  return (
    <section className={styles.bloc} aria-labelledby={`incoterm-${id}`}>
      <h3 id={`incoterm-${id}`} className={styles.titre}><Ico e="📦" /> Conditions Incoterms® 2020</h3>
      {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}
      {c?.regle ? (
        <>
          <p className={styles.libelle}>{c.libelle}</p>
          <span className={`${styles.statut} ${c.statut === "accepte" ? styles.statutOk : ""}`}>
            {c.statut === "accepte" ? t("ci.p.accepte", { date: fmtDate(c.valideLe, loc) }) : t("ci.p.propose")}
          </span>
          <p className={styles.muted}>{partieIncoterm(t, "acheteur")} : {c.valideAcheteur?.le ? t("ci.p.validele", { date: fmtDate(c.valideAcheteur.le, loc) }) : t("ci.p.aValider")} · {partieIncoterm(t, "vendeur")} : {c.valideVendeur?.le ? t("ci.p.validele", { date: fmtDate(c.valideVendeur.le, loc) }) : t("ci.p.aValider")}</p>
          {regleInfo && (
            <>
              <p className={styles.muted}>{resumeIncoterm(t, regleInfo)}</p>
              <div className={styles.etapes}>
                {INCOTERM_STAGES.map(([k, l]) => <div key={k} className={styles.etape}>{etapeIncoterm(t, k, l)} : <strong>{partieIncoterm(t, regleInfo.responsibilities[k])}</strong></div>)}
              </div>
            </>
          )}
          {c.avertissements?.map((a) => <p key={a} className={styles.alerte}><Ico e="⚠" /> {a}</p>)}
          {c.notes && <p className={styles.muted}>{t("ci.p.notes")} {c.notes}</p>}
          <p className={styles.muted}>{t("ci.p.avertissement")}</p>
        </>
      ) : (
        <p className={styles.muted}>
          {t("ci.p.aucune")}{etat.suggestion?.regle ? ` ${autre === "vendeur" ? t("ci.p.suggestionVendeur", { regle: etat.suggestion.regle }) : t("ci.p.suggestionAcheteur", { regle: etat.suggestion.regle })}` : ""}
        </p>
      )}

      {(etat.peutModifier || etat.peutValider) && !edition && (
        <div className={styles.actions}>
          {etat.peutValider && <button type="button" className={styles.bouton} disabled={occupe} onClick={valider}>{t("ci.p.valider")}</button>}
          {etat.peutModifier && <button type="button" className={styles.boutonSec} disabled={occupe} onClick={ouvrirEdition}>{c?.regle ? t("ci.p.modifier") : t("ci.p.proposer")}</button>}
        </div>
      )}

      {edition && (
        <form onSubmit={envoyer}>
          <div className={styles.grille}>
            <div className={styles.champ}>
              <label htmlFor={`inc-regle-${id}`}>{t("ci.f.regle")}</label>
              <select id={`inc-regle-${id}`} required value={form.regle} onChange={(e) => setForm((f) => ({ ...f, regle: e.target.value }))}>
                <option value="">{t("ci.f.choisir")}</option>
                {INCOTERMS.map((i) => <option key={i.code} value={i.code}>{libelleIncoterm(t, i)}</option>)}
              </select>
            </div>
            <div className={styles.champ}>
              <label htmlFor={`inc-lieu-${id}`}>{t("ci.f.lieu")}</label>
              <input id={`inc-lieu-${id}`} required minLength={2} placeholder={t("ci.f.lieuEx")} value={form.lieuNomme} onChange={(e) => setForm((f) => ({ ...f, lieuNomme: e.target.value }))} />
            </div>
            <div className={styles.champ}>
              <label htmlFor={`inc-pays-${id}`}>{t("ci.f.pays")}</label>
              <input id={`inc-pays-${id}`} maxLength={2} placeholder="MA" value={form.pays} onChange={(e) => setForm((f) => ({ ...f, pays: e.target.value.toUpperCase() }))} />
            </div>
            <div className={styles.champ}>
              <label htmlFor={`inc-mode-${id}`}>{t("ci.modeTransport")}</label>
              <select id={`inc-mode-${id}`} value={form.modeTransport} onChange={(e) => setForm((f) => ({ ...f, modeTransport: e.target.value }))}>
                <option value="">{t("ci.f.nonPrecise")}</option>
                {MODES.map(([v, l]) => <option key={v} value={v}>{libelleOu(t, `ci.mode.${v}`, l)}</option>)}
              </select>
            </div>
            <div className={`${styles.champ} ${styles.pleine}`}>
              <label htmlFor={`inc-notes-${id}`}>{t("ci.f.notes")}</label>
              <textarea id={`inc-notes-${id}`} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
            {c?.statut === "accepte" && (
              <div className={`${styles.champ} ${styles.pleine}`}>
                <label htmlFor={`inc-motif-${id}`}>{t("ci.f.motif")}</label>
                <input id={`inc-motif-${id}`} required value={form.motif} onChange={(e) => setForm((f) => ({ ...f, motif: e.target.value }))} />
              </div>
            )}
          </div>
          <p className={styles.muted}>{autre === "vendeur" ? t("ci.f.noteVendeur") : t("ci.f.noteAcheteur")}</p>
          <div className={styles.actions}>
            <button type="submit" className={styles.bouton} disabled={occupe}>{t("ci.f.enregistrer")}</button>
            <button type="button" className={styles.boutonSec} onClick={() => setAssistant((a) => !a)}>{assistant ? t("ci.f.masquerAide") : t("ci.f.aide")}</button>
            <button type="button" className={styles.boutonSec} onClick={() => { setEdition(false); setAssistant(false); }}>{t("ci.annuler")}</button>
          </div>
          {assistant && <Assistant onChoisir={(code, mode) => setForm((f) => ({ ...f, regle: code, modeTransport: mode }))} />}
        </form>
      )}

      {c?.historique?.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary className={styles.muted} style={{ cursor: "pointer", minHeight: 32 }}>{t("ci.h.titre", { n: c.historique.length })}</summary>
          <ul className={styles.historique}>
            {[...c.historique].reverse().map((h, i) => (
              <li key={i}>{fmtDate(h.le, loc)} — {partieIncoterm(t, h.role)} — {libelleOu(t, `ci.action.${h.action}`, h.action)} : {h.regle} {h.lieuNomme}{h.motif ? ` (${t("ci.h.motif", { motif: h.motif })})` : ""}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
