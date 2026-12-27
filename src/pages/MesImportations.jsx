import Ico from "../components/Icone/Ico";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { localeDe, nomPaysLangue, libelleOu as lib } from "../utils/localeLangue";
import { downloadAuthFile } from "../utils/downloadAuthFile";
import { ETAPES, rangEtape, libelleEtape, nomPays, STATUTS_DOCUMENT, STATUTS_PACK } from "../constants/dossierImport";
import styles from "./MesImportations.module.css";
import OptionsDossierClient from "./MesImportationsOptions";

// Suivi des importations (2026-10-07) : chaque demande d'accompagnement ou
// achat d'une annonce export devient un dossier suivi par un conseiller VIT
// AUTO. Le client voit ici où en est son véhicule, étape par étape.

// Langue du visiteur pour les dates et montants (2026-12-27) ; libellés
// traduits par leur code, texte français en repli.
const fmtDateL = (d, lang) => (d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "numeric", month: "short", year: "numeric" }) : "—");
const SYMBOLES = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€" };
const fmtMontantL = (n, devise, lang) => (n == null ? "—" : `${Number(n).toLocaleString(localeDe(lang))} ${SYMBOLES[devise || "USD"] || devise}`);

function useApi() {
  const { token } = useAuth();
  const { t } = useI18n();
  return useCallback(async (url, options = {}) => {
    const r = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
    const corps = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(corps.message || t("esp.netError"));
    return corps;
  }, [token, t]);
}

// Les 17 étapes du dossier regroupées en 5 phases lisibles (2026-11-29).
const PHASES_IMPORT = [
  { cle: "preparation", libelle: "Préparation", etapes: ["demande_recue", "devis_envoye", "pack_regle"] },
  { cle: "achat", libelle: "Achat", etapes: ["recherche_vehicule", "vehicule_reserve", "inspection", "paiement_sequestre"] },
  { cle: "transport", libelle: "Transport", etapes: ["preparation_export", "embarque", "en_mer"] },
  { cle: "douane", libelle: "Arrivée et douane", etapes: ["arrive_port", "en_douane", "mainlevee", "sorti_port"] },
  { cle: "livraison", libelle: "Livraison", etapes: ["livre", "immatricule", "cloture"] },
];

function Progression({ etape }) {
  const { t } = useI18n();
  const nom = lib(t, `imp.etape.${etape}`, libelleEtape(etape));
  const rang = rangEtape(etape);
  const pct = Math.round(((rang + 1) / ETAPES.length) * 100);
  return (
    <div className={styles.progression} aria-label={t("imp.progress", { etape: nom })}>
      <div className={styles.barre}><span style={{ width: `${pct}%` }} /></div>
      <span className={styles.progressionTexte}>{nom}</span>
    </div>
  );
}

function Liste() {
  const api = useApi();
  const { t, lang } = useI18n();
  const fmtDate = (d) => fmtDateL(d, lang);
  const [etat, setEtat] = useState({ chargement: true, dossiers: [], erreur: "" });

  useEffect(() => {
    api("/api/dossiers-import/mes")
      .then((d) => setEtat({ chargement: false, dossiers: d.dossiers || [], erreur: "" }))
      .catch((e) => setEtat({ chargement: false, dossiers: [], erreur: e.message }));
  }, [api]);

  return (
    <div className={styles.page}>
      <h1 className={styles.titre}><Ico e="📦" /> {t("imp.title")}</h1>
      <p className={styles.intro}>{t("imp.intro")}</p>
      {etat.chargement && <p className={styles.attente}>{t("common.loading")}</p>}
      {etat.erreur && <p className={styles.erreur}>{etat.erreur}</p>}
      {!etat.chargement && !etat.erreur && etat.dossiers.length === 0 && (
        <div className={styles.vide}>
          <p>{t("imp.empty")}</p>
          <Link to="/import-export" className={styles.bouton}>{t("imp.cta")}</Link>
        </div>
      )}
      <div className={styles.grille}>
        {etat.dossiers.map((d) => (
          <Link key={d._id} to={`/mes-importations/${d._id}`} className={styles.carte}>
            <div className={styles.carteEntete}>
              <strong>{d.vehicule?.titre || t("imp.toDefine")}</strong>
              <span className={styles.reference}>{d.reference}</span>
            </div>
            <p className={styles.trajet}>{nomPaysLangue(d.origine?.pays, lang, nomPays(d.origine?.pays))} → {nomPaysLangue(d.destination?.pays, lang, nomPays(d.destination?.pays))}</p>
            {d.statut === "annule"
              ? <p className={styles.annule}>{t("imp.cancelled")}</p>
              : <Progression etape={d.etape} />}
            <p className={styles.maj}>{t("imp.updated", { date: fmtDate(d.updatedAt) })}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Detail({ id }) {
  const api = useApi();
  const [dossier, setDossier] = useState(null);
  const [erreur, setErreur] = useState("");
  const [reference, setReference] = useState("");
  const [montant, setMontant] = useState("");
  const [devise, setDevise] = useState("");
  const [envoi, setEnvoi] = useState(false);
  // Frais d'accompagnement = revenu propre de VIT GLOBAL, réglé par virement
  // et rapproché par la finance (circuit unique des sommes dues, 2026-11-29) :
  // coordonnées publiées, reste dû et règlements de CE dossier.
  const [reglement, setReglement] = useState({ coords: null, due: null, lignes: [] });
  const { token } = useAuth();
  const { t, lang } = useI18n();
  const fmtDate = (d) => fmtDateL(d, lang);
  const fmtMontant = (n, dv) => fmtMontantL(n, dv, lang);

  const charger = useCallback(() => {
    api(`/api/dossiers-import/${id}`).then((d) => setDossier(d.dossier)).catch((e) => setErreur(e.message));
  }, [api, id]);
  useEffect(() => { charger(); }, [charger]);
  const packPayant = dossier?.pack?.prix > 0 && dossier?.pack?.statut !== "offert";
  const chargerReglements = useCallback(() => {
    api("/api/reglements/mine").then((d) => {
      const due = (d.dues || []).find((x) => x.type === "frais_import" && x.id === id) || null;
      setReglement({ coords: d.coordonnees || null, due, lignes: (d.reglements || []).filter((r) => r.cible?.type === "frais_import" && String(r.cible?.dossier) === id) });
      if (due) { setMontant(String(due.reste)); setDevise((x) => x || (d.coordonnees?.devises?.includes(due.devise) ? due.devise : d.coordonnees?.devises?.[0] || due.devise)); }
    }).catch(() => {});
  }, [api, id]);
  useEffect(() => { if (packPayant) chargerReglements(); }, [packPayant, chargerReglements, dossier?.pack?.statut]);
  const coords = reglement.coords;

  const declarer = async (e) => {
    e.preventDefault();
    setEnvoi(true);
    try {
      const d = await api(`/api/dossiers-import/${id}/pack/declarer`, { method: "POST", body: JSON.stringify({ reference, montant: Number(montant), devise }) });
      setDossier(d.dossier);
      setReference("");
      setErreur("");
    } catch (err) { setErreur(err.message); } finally { setEnvoi(false); }
  };

  if (erreur && !dossier) return <div className={styles.page}><p className={styles.erreur}>{erreur}</p></div>;
  if (!dossier) return <div className={styles.page}><p className={styles.attente}>{t("common.loading")}</p></div>;

  const rang = rangEtape(dossier.etape);
  const datesParEtape = Object.fromEntries((dossier.historique || []).map((h) => [h.etape, h.date]));
  const dernieresNotes = [...(dossier.historique || [])].reverse().filter((h) => h.note).slice(0, 5);
  const exp = dossier.expedition || {};

  return (
    <div className={styles.page}>
      <Link to="/mes-importations" className={styles.retour}>{t("imp.back")}</Link>
      <div className={styles.entete}>
        <div>
          <h1 className={styles.titre}>{dossier.vehicule?.titre || t("imp.toDefine")}</h1>
          <p className={styles.trajet}>{nomPaysLangue(dossier.origine?.pays, lang, nomPays(dossier.origine?.pays))} → {nomPaysLangue(dossier.destination?.pays, lang, nomPays(dossier.destination?.pays))}{dossier.destination?.ville ? ` (${dossier.destination.ville})` : ""}</p>
        </div>
        <span className={styles.reference}>{dossier.reference}</span>
      </div>
      {erreur && <p className={styles.erreur}>{erreur}</p>}
      {dossier.statut === "annule" && <p className={styles.annule}>{dossier.motifAnnulation ? t("imp.cancelledWhy", { motif: dossier.motifAnnulation }) : `${t("imp.cancelled")}.`}</p>}

      {dossier.conseiller && (
        <div className={styles.encart}>
          <Ico e="👤" /> {t("imp.advisor")} <strong>{dossier.conseiller.firstName} {dossier.conseiller.lastName}</strong>
          {dossier.conseiller.email && <> — <a href={`mailto:${dossier.conseiller.email}`}>{dossier.conseiller.email}</a></>}
        </div>
      )}

      <section className={styles.bloc}>
        <h2>{t("imp.follow")}</h2>
        {/* Résumé en 5 phases (2026-11-29) : les 17 étapes restent détaillées
            dessous ; le client voit d'abord où il en est, en une ligne. */}
        {dossier.statut !== "annule" && (() => {
          const phaseCourante = PHASES_IMPORT.findIndex((ph) => ph.etapes.includes(dossier.etape));
          return (
            <ol aria-label={t("imp.phasesAria")} style={{ listStyle: "none", padding: 0, margin: "0 0 14px", display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 6 }}>
              {PHASES_IMPORT.map((ph, i) => (
                <li key={ph.cle} style={{ textAlign: "center", fontSize: ".72rem", fontWeight: i === phaseCourante ? 700 : 500, color: i <= phaseCourante ? "#0f1b3f" : "#94a3b8" }}>
                  <div style={{ height: 6, borderRadius: 3, marginBottom: 6, background: i < phaseCourante ? "#16a34a" : i === phaseCourante ? "#ff4d2d" : "#e2e8f0" }} />
                  {lib(t, `imp.phase.${ph.cle}`, ph.libelle)}
                </li>
              ))}
            </ol>
          );
        })()}
        <ol className={styles.frise}>
          {ETAPES.map((e, i) => (
            <li key={e.code} className={i < rang ? styles.fait : i === rang ? styles.encours : styles.avenir}>
              <span className={styles.pastille}>{i <= rang ? <Ico e={e.icone} /> : ""}</span>
              <span className={styles.libelle}>{lib(t, `imp.etape.${e.code}`, e.libelle)}</span>
              {datesParEtape[e.code] && <span className={styles.date}>{fmtDate(datesParEtape[e.code])}</span>}
            </li>
          ))}
        </ol>
        {dernieresNotes.length > 0 && (
          <ul className={styles.notes}>
            {dernieresNotes.map((h) => <li key={h._id}><strong>{fmtDate(h.date)}</strong> — {h.note}</li>)}
          </ul>
        )}
      </section>

      {(exp.compagnie || exp.numeroBL || exp.arriveePrevueLe) && (
        <section className={styles.bloc}>
          <h2>{t("imp.shipping")}</h2>
          {/* Traversée : avancement estimé d'après les dates saisies par le transitaire. */}
          {exp.departLe && exp.arriveePrevueLe && ["embarque", "en_mer"].includes(dossier.etape) && (() => {
            const debut = new Date(exp.departLe).getTime(); const fin = new Date(exp.arriveePrevueLe).getTime();
            const pct = fin > debut ? Math.min(100, Math.max(0, Math.round(((Date.now() - debut) / (fin - debut)) * 100))) : 0;
            const jours = Math.max(0, Math.ceil((fin - Date.now()) / 86400000));
            return (
              <div style={{ margin: "0 0 12px" }}>
                <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("imp.crossingAria")} style={{ height: 8, borderRadius: 4, background: "#e2e8f0", overflow: "hidden" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: "#0ea5e9" }} />
                </div>
                <p style={{ margin: "6px 0 0", fontSize: ".85rem", color: "#334155" }}>{t(jours > 1 ? "imp.crossingN" : "imp.crossing1", { pct, n: jours })}</p>
              </div>
            );
          })()}
          <dl className={styles.infos}>
            {exp.compagnie && <><dt>{t("imp.company")}</dt><dd>{exp.compagnie}{exp.navire ? ` — ${exp.navire}` : ""}</dd></>}
            {exp.mode && <><dt>{t("imp.mode")}</dt><dd>{exp.mode === "roro" ? t("imp.roro") : t("imp.container")}</dd></>}
            {exp.numeroBL && <><dt>{t("imp.bl")}</dt><dd>{exp.numeroBL}</dd></>}
            {exp.numeroConteneur && <><dt>{t("imp.container")}</dt><dd>{exp.numeroConteneur}</dd></>}
            {exp.departLe && <><dt>{t("imp.departure")}</dt><dd>{fmtDate(exp.departLe)}</dd></>}
            {exp.arriveePrevueLe && <><dt>{t("imp.arrival")}</dt><dd>{fmtDate(exp.arriveePrevueLe)}</dd></>}
          </dl>
          {(exp.navire || exp.numeroConteneur) && (
            <p style={{ margin: "8px 0 0", fontSize: ".85rem", display: "flex", gap: 12, flexWrap: "wrap" }}>
              {exp.navire && <a href={`https://www.marinetraffic.com/fr/ais/index/search/all/keyword:${encodeURIComponent(exp.navire)}`} target="_blank" rel="noopener noreferrer">{t("imp.trackShip")}</a>}
              {exp.numeroConteneur && <a href={`https://www.track-trace.com/container?number=${encodeURIComponent(exp.numeroConteneur)}`} target="_blank" rel="noopener noreferrer">{t("imp.trackContainer")}</a>}
            </p>
          )}
        </section>
      )}

      {dossier.pack?.code && (
        <section className={styles.bloc}>
          <h2>{t("imp.pack", { code: dossier.pack.code })}</h2>
          {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}
          <p>{fmtMontant(dossier.pack.prix, dossier.pack.devise)} — <strong>{lib(t, `imp.packSt.${dossier.pack.statut}`, STATUTS_PACK[dossier.pack.statut])}</strong></p>
          {reglement.lignes.length > 0 && (
            <ul className={styles.aide} style={{ listStyle: "none", padding: 0 }}>
              {reglement.lignes.map((r) => (
                <li key={r._id} style={{ marginBottom: 4 }}>
                  {r.statut === "confirme" ? t("imp.received", { montant: fmtMontant(r.montantConfirme, r.deviseConfirmee), date: fmtDate(r.verifieLe) })
                    : r.statut === "rejete" ? t("imp.notFound", { motif: r.motifRejet })
                      : t("imp.declared", { montant: fmtMontant(r.montantDeclare, r.deviseDeclaree) })}
                  {r.statut === "confirme" && (
                    <button type="button" className={styles.bouton} style={{ marginLeft: 8 }}
                      onClick={async () => { const x = await downloadAuthFile(`/api/reglements/${r._id}/recu`, `recu-${r.reference}.pdf`, token); if (!x.ok) setErreur(x.message); }}>
                      {t("imp.receipt")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {["a_regler", "declare"].includes(dossier.pack.statut) && dossier.pack.prix > 0 && (reglement.due ? reglement.due.reste > 0 && reglement.due.enVerification.length === 0 : dossier.pack.statut === "a_regler") && (
            <form onSubmit={declarer} className={styles.formulaire}>
              {coords?.renseignees ? (
                <div className={styles.aide}>
                  <p style={{ margin: "0 0 6px" }}>{t("imp.payBy", { ref: dossier.reference })}</p>
                  <dl className={styles.infos}>
                    <dt>{t("imp.beneficiary")}</dt><dd>{coords.beneficiaire}</dd>
                    {coords.banque && <><dt>{t("imp.bank")}</dt><dd>{coords.banque}</dd></>}
                    {coords.rib && <><dt>RIB</dt><dd>{coords.rib}</dd></>}
                    {coords.iban && <><dt>IBAN</dt><dd>{coords.iban}</dd></>}
                    {coords.bic && <><dt>BIC</dt><dd>{coords.bic}</dd></>}
                    {coords.devises?.length > 0 && <><dt>{t("imp.currencies")}</dt><dd>{coords.devises.join(", ")}</dd></>}
                  </dl>
                  <p style={{ margin: "6px 0 0" }}>{t("imp.declareThen")}</p>
                </div>
              ) : (
                <p className={styles.aide}>{t("imp.noCoords")}</p>
              )}
              {coords?.renseignees && (
                <>
                  <label className={styles.aide}>{t("imp.amount")}
                    <input type="number" min="0" step="0.01" value={montant} onChange={(e) => setMontant(e.target.value)} aria-label={t("imp.amount")} required />
                  </label>
                  <label className={styles.aide}>{t("imp.currency")}
                    <select value={devise} onChange={(e) => setDevise(e.target.value)} aria-label={t("imp.currencyAria")}>
                      {(coords.devises || []).map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </label>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("imp.refPh")} aria-label={t("imp.refAria")} required />
                  <button type="submit" className={styles.bouton} disabled={envoi || !reference.trim() || !(Number(montant) > 0)}>{envoi ? t("imp.sending") : t("imp.didTransfer")}</button>
                </>
              )}
            </form>
          )}
        </section>
      )}

      {dossier.devis?.lignes?.length > 0 && dossier.devis.envoyeLe && (
        <section className={styles.bloc}>
          <h2>{t("imp.quote")}</h2>
          <table className={styles.tableau}>
            <tbody>
              {dossier.devis.lignes.map((l, i) => <tr key={i}><td>{l.libelle}</td><td>{fmtMontant(l.montant, dossier.devis.devise)}</td></tr>)}
              <tr className={styles.total}><td>{t("imp.totalEst")}</td><td>{fmtMontant(dossier.devis.total, dossier.devis.devise)}</td></tr>
            </tbody>
          </table>
        </section>
      )}

      <OptionsDossierClient dossier={dossier} api={api} onDossier={setDossier} />

      <section className={styles.bloc}>
        <h2>{t("imp.docs")}</h2>
        <ul className={styles.documents}>
          {(dossier.documents || []).filter((d) => d.statut !== "non_requis").map((d) => (
            <li key={d.code}>
              <span>{d.libelle}</span>
              <span className={styles.statutDoc} style={{ color: STATUTS_DOCUMENT[d.statut]?.couleur }}>
                {lib(t, `imp.docSt.${d.statut}`, STATUTS_DOCUMENT[d.statut]?.libelle || "")}
              </span>
              {d.url && <a href={d.url} target="_blank" rel="noreferrer">{t("imp.open")}</a>}
            </li>
          ))}
        </ul>
      </section>

      {dossier.source?.transaction && (
        <p className={styles.aide}>
          {t("imp.txText")} <Link to={`/import-export/transaction/${dossier.source.transaction}`}>{t("imp.txLink")}</Link>.
        </p>
      )}
    </div>
  );
}

export default function MesImportations() {
  const { id } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!token) navigate("/login", { state: { from: { pathname: id ? `/mes-importations/${id}` : "/mes-importations" } } });
  }, [token, navigate, id]);
  if (!token) return null;
  return id ? <Detail id={id} /> : <Liste />;
}
