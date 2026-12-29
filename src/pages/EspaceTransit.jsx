import Ico from "../components/Icone/Ico";
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useParams, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { localeDe, nomPaysLangue, libelleOu as lib } from "../utils/localeLangue";
import { ETAPES, rangEtape, libelleEtape, nomPays, STATUTS_DOCUMENT, FORMULES_INSPECTION, RUBRIQUES_INSPECTION, ETATS_RUBRIQUE, VERDICTS } from "../constants/dossierImport";
import styles from "./MesImportations.module.css";

// Espace des prestataires de la zone Transit (2026-10-07) : les dossiers
// d'import affectés par VIT AUTO, les étapes logistiques à faire avancer, les
// documents à déposer (VIT AUTO les valide), les informations d'expédition.

const fmtDate = (d, lang) => (d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "numeric", month: "short", year: "numeric" }) : "—");
const lireFichier = (f, message) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(new Error(message)); r.readAsDataURL(f); });
const pays = (code, lang) => nomPaysLangue(code, lang, nomPays(code));
const etapeLangue = (t, code) => lib(t, `imp.etape.${code}`, libelleEtape(code));

function useApi() {
  const { token } = useAuth();
  const { t } = useI18n();
  return useCallback(async (url, options = {}) => {
    const r = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
    const c = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(c.message || t("tra.erreurReseau"));
    return c;
  }, [token, t]);
}

function Liste() {
  const api = useApi();
  const { t, lang } = useI18n();
  const [etat, setEtat] = useState({ chargement: true, dossiers: [], erreur: "" });
  useEffect(() => {
    api("/api/transit/dossiers").then((c) => setEtat({ chargement: false, dossiers: c.dossiers || [], erreur: "" }))
      .catch((e) => setEtat({ chargement: false, dossiers: [], erreur: e.message }));
  }, [api]);
  return (
    <div className={styles.page}>
      <h1 className={styles.titre}><Ico e="🚢" /> {t("tra.titre")}</h1>
      <p className={styles.intro}>{t("tra.intro")}</p>
      <p className={styles.intro}><Link to="/transit/logistique" className={styles.bouton}><Ico e="📦" /> {t("tra.logistique")}</Link></p>
      {etat.chargement && <p className={styles.attente}>{t("tra.chargement")}</p>}
      {etat.erreur && <p className={styles.erreur}>{etat.erreur}</p>}
      {!etat.chargement && !etat.erreur && etat.dossiers.length === 0 && <div className={styles.vide}><p>{t("tra.aucun")}</p></div>}
      <div className={styles.grille}>
        {etat.dossiers.map((d) => (
          <Link key={d._id} to={`/transit/${d._id}`} className={styles.carte}>
            <div className={styles.carteEntete}><strong>{d.vehicule?.titre || t("tra.vehicule")}</strong><span className={styles.reference}>{d.reference}</span></div>
            <p className={styles.trajet}>{pays(d.origine?.pays, lang)} → {pays(d.destination?.pays, lang)}{d.destination?.port ? ` (${d.destination.port})` : ""}</p>
            <p className={styles.progressionTexte}>{d.statut === "annule" ? t("tra.annule") : etapeLangue(t, d.etape)}</p>
            <p className={styles.maj}>{t("imp.updated", { date: fmtDate(d.updatedAt, lang) })}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

// Rapport de l'inspecteur affecté (étape 3, 2026-10-09) : une fois rendu, il
// n'est plus modifiable ; un verdict « non conforme » bloque le dossier.
function RapportInspection({ id, dossier, api, onDossier }) {
  const { t, lang } = useI18n();
  const insp = dossier.inspection || {};
  const rubrique = (x) => lib(t, `imp.o.rub.${x.code}`, x.libelle);
  const verdict = (v) => lib(t, `imp.o.verdict.${v}`, VERDICTS[v]?.libelle);
  const [r, setR] = useState({ lieu: "", kilometrage: "", vinConforme: "oui", synthese: "", verdict: "" });
  const [points, setPoints] = useState(() => Object.fromEntries(RUBRIQUES_INSPECTION.map((x) => [x.code, { etat: "non_verifie", note: "" }])));
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const champ = { display: "block", width: "100%", minHeight: 44, borderRadius: 10, border: "1px solid #cbd5e1", padding: "0 10px", fontSize: 16, boxSizing: "border-box" };

  if (insp.statut === "realisee") {
    return (
      <section className={styles.bloc}>
        <h2>{t("tra.i.votreRapport")}</h2>
        <p><strong style={{ color: VERDICTS[insp.verdict]?.couleur }}>{verdict(insp.verdict)}</strong> {t("tra.i.le", { date: fmtDate(insp.realiseeLe, lang) })}</p>
        <p>{insp.synthese}</p>
      </section>
    );
  }
  const envoyer = async (e) => {
    e.preventDefault();
    if (r.verdict === "non_conforme" && !window.confirm(t("tra.i.confirmerNonConforme"))) return;
    setOccupe(true); setErreur("");
    try {
      const corps = {
        ...r, kilometrage: r.kilometrage === "" ? null : Number(r.kilometrage), vinConforme: r.vinConforme === "oui",
        points: Object.entries(points).map(([rubrique, v]) => ({ rubrique, ...v })),
      };
      const c = await api(`/api/transit/dossiers/${id}/inspection`, { method: "POST", body: JSON.stringify(corps) });
      onDossier(c.dossier);
    } catch (err) { setErreur(err.message); } finally { setOccupe(false); }
  };
  return (
    <section className={styles.bloc}>
      <h2><Ico e="🛠️" /> {t("tra.i.titre", { formule: FORMULES_INSPECTION[insp.formule] ? lib(t, `imp.o.formule.${insp.formule}`, FORMULES_INSPECTION[insp.formule].libelle) : t("tra.i.inspection") })}</h2>
      <p className={styles.aide}>{t("tra.i.aide")}</p>
      {erreur && <p className={styles.erreur}>{erreur}</p>}
      <form onSubmit={envoyer} style={{ display: "grid", gap: 12 }}>
        <label className={styles.aide}>{t("tra.i.lieu")}<input value={r.lieu} onChange={(e) => setR({ ...r, lieu: e.target.value })} style={champ} /></label>
        <label className={styles.aide}>{t("tra.i.km")}<input type="number" inputMode="numeric" min="0" value={r.kilometrage} onChange={(e) => setR({ ...r, kilometrage: e.target.value })} style={champ} /></label>
        <label className={styles.aide}>{t("tra.i.vin")}
          <select value={r.vinConforme} onChange={(e) => setR({ ...r, vinConforme: e.target.value })} style={champ}><option value="oui">{t("tra.oui")}</option><option value="non">{t("tra.non")}</option></select>
        </label>
        {RUBRIQUES_INSPECTION.map((x) => (
          <div key={x.code} style={{ display: "grid", gap: 6, gridTemplateColumns: "minmax(0,1fr)" }}>
            <span className={styles.aide}><strong>{rubrique(x)}</strong></span>
            <select value={points[x.code].etat} aria-label={rubrique(x)} onChange={(e) => setPoints({ ...points, [x.code]: { ...points[x.code], etat: e.target.value } })} style={champ}>
              {Object.entries(ETATS_RUBRIQUE).map(([k, v]) => <option key={k} value={k}>{lib(t, `imp.o.etat.${k}`, v)}</option>)}
            </select>
            <input value={points[x.code].note} aria-label={t("tra.i.remarqueAria", { rubrique: rubrique(x) })} placeholder={t("tra.i.remarque")} onChange={(e) => setPoints({ ...points, [x.code]: { ...points[x.code], note: e.target.value } })} style={champ} />
          </div>
        ))}
        <label className={styles.aide}>{t("tra.i.synthese")}
          <textarea value={r.synthese} onChange={(e) => setR({ ...r, synthese: e.target.value })} rows={5} required minLength={20} style={{ ...champ, minHeight: 120, padding: 10 }} />
        </label>
        <label className={styles.aide}>{t("tra.i.verdict")}
          <select value={r.verdict} onChange={(e) => setR({ ...r, verdict: e.target.value })} required style={champ}>
            <option value="">{t("tra.i.choisir")}</option>
            {Object.entries(VERDICTS).map(([k]) => <option key={k} value={k}>{verdict(k)}</option>)}
          </select>
        </label>
        <button type="submit" className={styles.bouton} disabled={occupe}>{occupe ? t("tra.i.envoi") : t("tra.i.rendre")}</button>
      </form>
    </section>
  );
}

function Detail({ id }) {
  const api = useApi();
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const [d, setD] = useState(null);
  const [etapesPermises, setEtapesPermises] = useState([]);
  const [docsPermis, setDocsPermis] = useState([]);
  const [erreur, setErreur] = useState("");
  const [etape, setEtape] = useState({ code: "", note: "" });
  const [occupe, setOccupe] = useState(false);

  const recevoir = (c) => { if (c.dossier) setD(c.dossier); if (c.etapes) setEtapesPermises(c.etapes); if (c.documents) setDocsPermis(c.documents); };
  useEffect(() => { api(`/api/transit/dossiers/${id}`).then(recevoir).catch((e) => setErreur(e.message)); }, [api, id]);

  const action = async (url, options) => {
    setOccupe(true); setErreur("");
    try { recevoir(await api(url, options)); return true; } catch (e) { setErreur(e.message); return false; } finally { setOccupe(false); }
  };

  if (!d) return <div className={styles.page}><p className={erreur ? styles.erreur : styles.attente}>{erreur || t("tra.chargement")}</p></div>;
  const rang = rangEtape(d.etape);
  const suivantes = ETAPES.filter((e) => etapesPermises.includes(e.code) && rangEtape(e.code) > rang);
  const exp = d.expedition || {};
  const majExp = (champ, valeur) => action(`/api/transit/dossiers/${id}/expedition`, { method: "PATCH", body: JSON.stringify({ [champ]: valeur }) });

  return (
    <div className={styles.page}>
      <Link to="/transit" className={styles.retour}>← {t("tra.titre")}</Link>
      <div className={styles.entete}>
        <div>
          <h1 className={styles.titre}>{d.vehicule?.titre || t("tra.vehicule")}</h1>
          <p className={styles.trajet}>{pays(d.origine?.pays, lang)}{d.origine?.port ? ` (${d.origine.port})` : ""} → {pays(d.destination?.pays, lang)}{d.destination?.port ? ` (${d.destination.port})` : ""}</p>
          {d.vehicule?.vin && <p className={styles.aide}>{t("tra.vin", { vin: d.vehicule.vin })}</p>}
        </div>
        <span className={styles.reference}>{d.reference}</span>
      </div>
      <div className={styles.encart}><Ico e="👤" /> {t("tra.client")} <strong>{d.client?.firstName} {d.client?.lastName}</strong>{d.client?.phone ? ` — ${d.client.phone}` : ""}</div>
      {erreur && <p className={styles.erreur}>{erreur}</p>}

      {d.inspection?.inspecteur && String(d.inspection.inspecteur) === String(user?.id || user?._id) && d.inspection.statut !== "non_demandee" && (
        <RapportInspection id={id} dossier={d} api={api} onDossier={setD} />
      )}

      <section className={styles.bloc}>
        <h2>{t("tra.etapeActuelle", { etape: etapeLangue(t, d.etape) })}</h2>
        {d.statut === "en_cours" && suivantes.length > 0 && (
          <form className={styles.formulaire} onSubmit={async (e) => { e.preventDefault(); if (await action(`/api/transit/dossiers/${id}/etape`, { method: "POST", body: JSON.stringify({ etape: etape.code, note: etape.note }) })) setEtape({ code: "", note: "" }); }}>
            <select value={etape.code} onChange={(e) => setEtape({ ...etape, code: e.target.value })} required aria-label={t("tra.etapeSuivante")} style={{ minHeight: 44, borderRadius: 10, border: "1px solid #cbd5e1", padding: "0 10px" }}>
              <option value="">{t("tra.avancerA")}</option>
              {suivantes.map((e) => <option key={e.code} value={e.code}>{lib(t, `imp.etape.${e.code}`, e.libelle)}</option>)}
            </select>
            <input value={etape.note} onChange={(e) => setEtape({ ...etape, note: e.target.value })} placeholder={t("tra.precision")} aria-label={t("tra.precisionAria")} />
            <button type="submit" className={styles.bouton} disabled={occupe || !etape.code}>{t("tra.enregistrer")}</button>
          </form>
        )}
        <p className={styles.aide}>{t("tra.clientPrevenu")}</p>
      </section>

      <section className={styles.bloc}>
        <h2>{t("tra.expedition")}</h2>
        <div className={styles.grille}>
          {[["compagnie", t("tra.e.compagnie")], ["navire", t("tra.e.navire")], ["numeroBL", t("tra.e.bl")], ["numeroConteneur", t("tra.e.conteneur")]].map(([k, l]) => (
            <label key={k} className={styles.aide}>{l}
              <input defaultValue={exp[k] || ""} onBlur={(e) => e.target.value !== (exp[k] || "") && majExp(k, e.target.value)} style={{ display: "block", width: "100%", minHeight: 44, borderRadius: 10, border: "1px solid #cbd5e1", padding: "0 10px", fontSize: 16, boxSizing: "border-box" }} />
            </label>
          ))}
          <label className={styles.aide}>{t("tra.e.arrivee")}
            <input type="date" defaultValue={exp.arriveePrevueLe?.slice(0, 10) || ""} onBlur={(e) => majExp("arriveePrevueLe", e.target.value || null)} style={{ display: "block", width: "100%", minHeight: 44, borderRadius: 10, border: "1px solid #cbd5e1", padding: "0 10px", fontSize: 16, boxSizing: "border-box" }} />
          </label>
        </div>
      </section>

      <section className={styles.bloc}>
        <h2>{t("imp.docs")}</h2>
        <ul className={styles.documents}>
          {(d.documents || []).filter((doc) => docsPermis.includes(doc.code)).map((doc) => (
            <li key={doc.code}>
              <span>{doc.libelle}</span>
              <span className={styles.statutDoc} style={{ color: STATUTS_DOCUMENT[doc.statut]?.couleur }}>{lib(t, `imp.docSt.${doc.statut}`, STATUTS_DOCUMENT[doc.statut]?.libelle || "")}</span>
              {doc.url && <a href={doc.url} target="_blank" rel="noreferrer">{t("tra.ouvrir")}</a>}
              {doc.statut !== "valide" && (
                <label className={styles.bouton} style={{ minHeight: 36 }}>{t("tra.deposer")}
                  <input type="file" accept="application/pdf,image/*" hidden onChange={async (e) => {
                    const f = e.target.files?.[0]; if (!f) return;
                    try { await action(`/api/transit/dossiers/${id}/documents/${doc.code}`, { method: "POST", body: JSON.stringify({ fichier: await lireFichier(f, t("tra.lectureImpossible")) }) }); }
                    catch (err) { setErreur(err.message); }
                    e.target.value = "";
                  }} />
                </label>
              )}
            </li>
          ))}
        </ul>
        <p className={styles.aide}>{t("tra.vitAutoValide")}</p>
      </section>
    </div>
  );
}

export default function EspaceTransit() {
  const { id } = useParams();
  const { user, isAuthenticated } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />;
  if (user?.role !== "prestataire") {
    return <div className={styles.page}><p className={styles.erreur}>{t("tra.reserve")}</p></div>;
  }
  return id ? <Detail id={id} /> : <Liste />;
}
