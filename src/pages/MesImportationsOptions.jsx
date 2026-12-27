import Ico from "../components/Icone/Ico";
import { useEffect, useState } from "react";
import {
  FORMULES_INSPECTION, inspectionIncluse, RUBRIQUES_INSPECTION, ETATS_RUBRIQUE, VERDICTS, STATUTS_INSPECTION,
  GARANTIES_ASSURANCE, primeIndicative, STATUTS_ASSURANCE, DUREES_FINANCEMENT, SITUATIONS_PRO, STATUTS_FINANCEMENT,
} from "../constants/dossierImport";
import styles from "./MesImportations.module.css";
import { useI18n } from "../context/I18nContext";
import { localeDe, libelleOu as lib } from "../utils/localeLangue";

// Étape 3 de l'Import/Export (2026-10-09) : depuis son dossier, le client
// demande l'inspection indépendante, l'assurance du transport et un
// financement ; VIT AUTO instruit et répond dans le même dossier.

const SYMBOLES = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€" };
const fmtL = (n, devise, lang) => (n == null ? "—" : `${Number(n).toLocaleString(localeDe(lang))} ${SYMBOLES[devise || "USD"] || devise}`);
const fmtDateL = (d, lang) => (d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "numeric", month: "short", year: "numeric" }) : "");
const champ = { display: "block", width: "100%", minHeight: 44, borderRadius: 10, border: "1px solid #cbd5e1", padding: "0 10px", fontSize: 16, boxSizing: "border-box" };

export default function OptionsDossierClient({ dossier, api, onDossier }) {
  const { t, lang } = useI18n();
  const fmt = (n, dv) => fmtL(n, dv, lang);
  const fmtDate = (d) => fmtDateL(d, lang);
  const nomFormule = (k) => lib(t, `imp.o.formule.${k}`, FORMULES_INSPECTION[k]?.libelle || k);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const [formule, setFormule] = useState("premium");
  const [assurance, setAssurance] = useState({ garantie: "tous_risques", valeur: dossier.budget?.montant || "" });
  const [fin, setFin] = useState({ montantDemande: "", apport: "", dureeMois: 36, situationPro: "salarie", revenusMensuels: "" });
  const ouvert = dossier.statut === "en_cours";
  const insp = dossier.inspection || {};
  const ass = dossier.assurance || {};
  const f = dossier.financement || {};
  const devise = dossier.devis?.devise || "USD";
  // Prix des inspections du pays de destination, dans sa devise (lot 4c-2).
  const [tarifs, setTarifs] = useState(null);
  const paysDossier = dossier.destination?.pays || "";
  useEffect(() => {
    let actif = true;
    api(`/api/dossiers-import/referentiel?pays=${encodeURIComponent(paysDossier)}`).then((r) => { if (actif) setTarifs(r); }).catch(() => {});
    return () => { actif = false; };
  }, [api, paysDossier]);
  const prixFormule = (k) => {
    const tf = tarifs?.formulesInspection?.[k];
    return tf?.prix != null && tf.devise === devise ? fmt(tf.prix, tf.devise) : t("imp.o.priceAdvisor");
  };

  const envoyer = async (chemin, corps) => {
    setOccupe(true); setErreur("");
    try { const c = await api(`/api/dossiers-import/${dossier._id}/${chemin}`, { method: "POST", body: JSON.stringify(corps || {}) }); onDossier(c.dossier); }
    catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  };

  return (
    <>
      {erreur && <p className={styles.erreur}>{erreur}</p>}

      <section className={styles.bloc}>
        <h2><Ico e="🛠️" /> {t("imp.o.insp")}</h2>
        <p className={styles.aide}>{t("imp.o.inspHelp")}</p>
        <p><strong>{lib(t, `imp.o.inspSt.${insp.statut || "non_demandee"}`, STATUTS_INSPECTION[insp.statut] || "Non demandée")}</strong>{insp.formule ? ` — ${nomFormule(insp.formule)}${insp.prix === 0 ? t("imp.o.inclPack") : insp.prix ? ` (${fmt(insp.prix, devise)})` : ""}` : ""}</p>
        {insp.statut === "realisee" && (
          <div className={styles.encart}>
            <p><strong style={{ color: VERDICTS[insp.verdict]?.couleur }}>{lib(t, `imp.o.verdict.${insp.verdict}`, VERDICTS[insp.verdict]?.libelle || "")}</strong> — {t("imp.o.inspected", { date: fmtDate(insp.realiseeLe) })}{insp.lieu ? t("imp.o.at", { lieu: insp.lieu }) : ""}{insp.kilometrage != null ? `, ${insp.kilometrage.toLocaleString(localeDe(lang))} km` : ""}</p>
            <p>{insp.synthese}</p>
            <ul className={styles.notes}>
              {(insp.points || []).map((p) => <li key={p.rubrique}>{lib(t, `imp.o.rub.${p.rubrique}`, RUBRIQUES_INSPECTION.find((r) => r.code === p.rubrique)?.libelle || p.rubrique)} : <strong>{lib(t, `imp.o.etat.${p.etat}`, ETATS_RUBRIQUE[p.etat] || "")}</strong>{p.note ? ` — ${p.note}` : ""}</li>)}
            </ul>
          </div>
        )}
        {ouvert && insp.statut === "non_demandee" && (
          <form className={styles.formulaire} onSubmit={(e) => { e.preventDefault(); envoyer("inspection/demander", { formule }); }}>
            <select value={formule} onChange={(e) => setFormule(e.target.value)} aria-label={t("imp.o.formAria")} style={champ}>
              {Object.keys(FORMULES_INSPECTION).map((k) => (
                <option key={k} value={k}>{nomFormule(k)} — {inspectionIncluse(k, dossier.pack?.code) ? t("imp.o.inclPackOpt") : prixFormule(k)}</option>
              ))}
            </select>
            <button type="submit" className={styles.bouton} disabled={occupe}>{t("imp.o.askInsp")}</button>
          </form>
        )}
      </section>

      <section className={styles.bloc}>
        <h2><Ico e="🛡" /> {t("imp.o.ins")}</h2>
        <p className={styles.aide}>{t("imp.o.insHelp")}</p>
        <p><strong>{lib(t, `imp.o.assSt.${ass.statut || "non_demandee"}`, STATUTS_ASSURANCE[ass.statut] || "Non demandée")}</strong>{ass.garantie ? ` — ${lib(t, `imp.o.gar.${ass.garantie}`, GARANTIES_ASSURANCE[ass.garantie]?.libelle || "")}` : ""}</p>
        {ass.prime != null && <p>{t("imp.o.premium")} <strong>{fmt(ass.prime, ass.devise)}</strong>{ass.assureur ? ` — ${ass.assureur}` : ""}</p>}
        {ass.numeroPolice && <p>{t("imp.o.policy")} <strong>{ass.numeroPolice}</strong></p>}
        {ass.note && ass.statut === "refusee" && <p className={styles.aide}>{ass.note}</p>}
        {ouvert && ["non_demandee", "refusee"].includes(ass.statut || "non_demandee") && (
          <form className={styles.formulaire} onSubmit={(e) => { e.preventDefault(); envoyer("assurance/demander", assurance); }}>
            <select value={assurance.garantie} onChange={(e) => setAssurance({ ...assurance, garantie: e.target.value })} aria-label={t("imp.o.guarantee")} style={champ}>
              {Object.entries(GARANTIES_ASSURANCE).map(([k, v]) => <option key={k} value={k}>{lib(t, `imp.o.gar.${k}`, v.libelle)}</option>)}
            </select>
            <input type="number" inputMode="decimal" min="1" value={assurance.valeur} onChange={(e) => setAssurance({ ...assurance, valeur: e.target.value })} placeholder={t("imp.o.value", { devise })} aria-label={t("imp.o.valueAria")} required />
            {primeIndicative(assurance.valeur, assurance.garantie) && <p className={styles.aide}>{t("imp.o.indicative", { montant: fmt(primeIndicative(assurance.valeur, assurance.garantie), devise) })}</p>}
            <button type="submit" className={styles.bouton} disabled={occupe}>{t("imp.o.askIns")}</button>
          </form>
        )}
        {ouvert && ass.statut === "proposee" && (
          <button type="button" className={styles.bouton} disabled={occupe} onClick={() => envoyer("assurance/accepter")}>{t("imp.o.acceptIns", { montant: fmt(ass.prime, ass.devise) })}</button>
        )}
      </section>

      <section className={styles.bloc}>
        <h2><Ico e="🏦" /> {t("imp.o.fin")}</h2>
        <p className={styles.aide}>{t("imp.o.finHelp", { frais: tarifs?.fraisDossierCredit?.min != null && tarifs?.fraisDossierCredit?.max != null
          ? t("imp.o.feesRange", { min: fmt(tarifs.fraisDossierCredit.min, tarifs.fraisDossierCredit.devise), max: fmt(tarifs.fraisDossierCredit.max, tarifs.fraisDossierCredit.devise) })
          : t("imp.o.feesAdvisor") })}</p>
        <p><strong>{lib(t, `imp.o.finSt.${f.statut || "non_demande"}`, STATUTS_FINANCEMENT[f.statut] || "Non demandé")}</strong></p>
        {f.statut === "accorde" && (
          <div className={styles.encart}>
            {t("imp.o.granted", { montant: fmt(f.montantAccorde, f.devise), taux: f.tauxAnnuel, n: f.dureeMois })} <strong>{t("imp.o.perMonth", { montant: fmt(f.mensualite, f.devise) })}</strong>
            {f.organisme ? ` — ${f.organisme}` : ""}{f.fraisDossier ? t("imp.o.fileFees", { montant: fmt(f.fraisDossier, f.devise) }) : ""}
          </div>
        )}
        {f.note && <p className={styles.aide}>{f.note}</p>}
        {ouvert && ["non_demande", "refuse", "annule"].includes(f.statut || "non_demande") && (
          <form className={styles.formulaire} onSubmit={(e) => { e.preventDefault(); envoyer("financement/demander", { ...fin, dureeMois: Number(fin.dureeMois) }); }}>
            <input type="number" inputMode="decimal" min="1" value={fin.montantDemande} onChange={(e) => setFin({ ...fin, montantDemande: e.target.value })} placeholder={t("imp.o.amountPh", { devise })} aria-label={t("imp.o.amountAria")} required />
            <input type="number" inputMode="decimal" min="0" value={fin.apport} onChange={(e) => setFin({ ...fin, apport: e.target.value })} placeholder={t("imp.o.depositPh", { devise })} aria-label={t("imp.o.depositAria")} />
            <select value={fin.dureeMois} onChange={(e) => setFin({ ...fin, dureeMois: e.target.value })} aria-label={t("imp.o.duration")} style={champ}>
              {DUREES_FINANCEMENT.map((n) => <option key={n} value={n}>{t("imp.o.months", { n })}</option>)}
            </select>
            <select value={fin.situationPro} onChange={(e) => setFin({ ...fin, situationPro: e.target.value })} aria-label={t("imp.o.situation")} style={champ}>
              {Object.entries(SITUATIONS_PRO).map(([k, v]) => <option key={k} value={k}>{lib(t, `imp.o.situ.${k}`, v)}</option>)}
            </select>
            <input type="number" inputMode="decimal" min="1" value={fin.revenusMensuels} onChange={(e) => setFin({ ...fin, revenusMensuels: e.target.value })} placeholder={t("imp.o.incomePh", { devise })} aria-label={t("imp.o.incomeAria")} required />
            <button type="submit" className={styles.bouton} disabled={occupe}>{t("imp.o.askFin")}</button>
          </form>
        )}
        {ouvert && ["demande", "en_etude", "accorde"].includes(f.statut) && (
          <button type="button" className={styles.lienBouton} disabled={occupe} onClick={() => { if (window.confirm(t("imp.o.withdrawQ"))) envoyer("financement/annuler"); }}>{t("imp.o.withdraw")}</button>
        )}
      </section>
    </>
  );
}
