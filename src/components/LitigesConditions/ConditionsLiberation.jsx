import Ico from "../Icone/Ico";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import styles from "./LitigesConditions.module.css";
import { useI18n } from "../../context/I18nContext";
import { localeDe } from "../../utils/localeLangue";

// ═══════════════════════════════════════════════════════════════════════════
// Conditions de libération versionnées d'une transaction Import/Export (2026-10-31)
// ═══════════════════════════════════════════════════════════════════════════
// Le serveur fait foi : montant, devise, parties et Incoterm viennent de la
// transaction ; une version est figée, toute modification crée la suivante,
// à réaccepter par l'acheteur ET le vendeur. En règlement direct, ces
// conditions encadrent livraison, conformité et réclamation — pas des fonds.

const fmtDate = (d, lang) => (d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "numeric", month: "short", year: "numeric" }) : "");
const fmtMontant = (n, devise, lang) => (n == null ? "—" : `${Number(n).toLocaleString(localeDe(lang))} ${devise || ""}`.trim());
const jours = (n, t) => (n == null ? t("lit.c.nonDefini") : t(n > 1 ? "lit.c.jours" : "lit.c.jour", { n }));

const CHAMPS_VIDES = { lieuNomme: "", modalites: "", conformite: "", documentsRequis: "", delaiValidationJours: "", delaiReclamationJours: "", delaiReponseLitigeJours: "", remboursement: "", liberationPartielle: "" };

export default function ConditionsLiberation({ txId, role, onChange }) {
  const { t, lang } = useI18n();
  const { token } = useAuth();
  const [etat, setEtat] = useState(null);
  const [form, setForm] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const base = `/api/import-export/transactions/${txId}/conditions`;
  const maPartie = role === "client" ? "acheteur" : role === "partner" ? "vendeur" : null;

  const charger = useCallback(async () => {
    const r = await fetch(base, { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) setEtat(await r.json());
  }, [base, token]);
  useEffect(() => { charger(); }, [charger]);

  const envoyer = async (url, corps) => {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(corps) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("lit.actionImpossible"));
      setForm(null);
      await charger();
      // L'état du règlement direct dépend des acceptations : la page se recharge.
      onChange?.();
    } catch (e) { setErreur(e.message); } finally { setEnvoi(false); }
  };

  const ouvrirFormulaire = () => {
    const c = etat?.courante?.contenu;
    setForm(c ? {
      lieuNomme: c.livraison?.lieuNomme || "", modalites: c.livraison?.modalites || "", conformite: c.conformite || "",
      documentsRequis: (c.documentsRequis || []).join("\n"), delaiValidationJours: c.delaiValidationJours ?? "",
      delaiReclamationJours: c.delaiReclamationJours ?? "", delaiReponseLitigeJours: c.delaiReponseLitigeJours ?? "",
      remboursement: c.remboursement || "", liberationPartielle: c.liberationPartielle || "",
    } : { ...CHAMPS_VIDES });
  };
  const proposer = () => envoyer(base, {
    livraison: { lieuNomme: form.lieuNomme, modalites: form.modalites },
    conformite: form.conformite,
    documentsRequis: form.documentsRequis.split("\n").map((s) => s.trim()).filter(Boolean),
    delaiValidationJours: form.delaiValidationJours, delaiReclamationJours: form.delaiReclamationJours,
    delaiReponseLitigeJours: form.delaiReponseLitigeJours, remboursement: form.remboursement, liberationPartielle: form.liberationPartielle,
  });

  if (!etat) return null;
  const c = etat.courante;
  const dejaAccepte = maPartie && etat.acceptations?.[maPartie];
  const champ = (k, label, props = {}) => (
    <div className={`${styles.champ} ${props.pleine ? styles.pleine : ""}`}>
      <label htmlFor={`cl-${k}`}>{label}</label>
      {props.zone
        ? <textarea id={`cl-${k}`} rows={3} value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} />
        : <input id={`cl-${k}`} type={props.nombre ? "number" : "text"} min={props.nombre ? 0 : undefined} max={props.nombre ? 365 : undefined}
            inputMode={props.nombre ? "numeric" : undefined} value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} />}
    </div>
  );

  return (
    <section className={styles.bloc} aria-labelledby="titre-conditions">
      <h3 id="titre-conditions" className={styles.titre}><Ico e="📜" /> {t("lit.c.titre")}</h3>
      <p className={styles.note}>
        {t("lit.c.note")}
      </p>
      {lang && lang !== "fr" && <p className={styles.muted}>{t("lit.c.versionFr")}</p>}

      {!c ? (
        <p className={styles.muted}>{t("lit.c.aucune")}</p>
      ) : (
        <>
          <p>
            <strong>{t("lit.c.version", { n: c.version })}</strong>{" "}
            <span className={`${styles.statut} ${etat.accepteeParLesDeux ? styles.statutOk : ""}`}>
              {etat.accepteeParLesDeux ? t("lit.c.acceptee") : t("lit.c.attente")}
            </span>
          </p>
          <p className={styles.muted}>
            {t("lit.c.acheteur", { etat: etat.acceptations?.acheteur ? t("lit.c.accepteLe", { date: fmtDate(etat.acceptations.acheteur.le, lang) }) : t("lit.c.pasAccepte") })} ·{" "}
            {t("lit.c.vendeur", { etat: etat.acceptations?.vendeur ? t("lit.c.accepteLe", { date: fmtDate(etat.acceptations.vendeur.le, lang) }) : t("lit.c.pasAccepte") })}
          </p>
          <dl className={styles.clauses}>
            <dt>{t("lit.c.dt.montant")}</dt><dd>{fmtMontant(c.contenu.montant, c.contenu.devise, lang)}</dd>
            <dt>{t("lit.c.dt.livraison")}</dt><dd>{[c.contenu.livraison?.incoterm && `${c.contenu.livraison.incoterm} (Incoterms® 2020)`, c.contenu.livraison?.lieuNomme, c.contenu.livraison?.modalites].filter(Boolean).join(" — ") || "—"}</dd>
            <dt>{t("lit.c.dt.conformite")}</dt><dd>{c.contenu.conformite || "—"}</dd>
            <dt>{t("lit.c.dt.documents")}</dt><dd>{c.contenu.documentsRequis?.length ? c.contenu.documentsRequis.join(", ") : "—"}</dd>
            <dt>{t("lit.c.dt.dValidation")}</dt><dd>{jours(c.contenu.delaiValidationJours, t)}</dd>
            <dt>{t("lit.c.dt.dReclamation")}</dt><dd>{jours(c.contenu.delaiReclamationJours, t)}</dd>
            <dt>{t("lit.c.dt.reponse")}</dt><dd>{jours(c.contenu.delaiReponseLitigeJours, t)}</dd>
            <dt>{t("lit.c.dt.remboursement")}</dt><dd>{c.contenu.remboursement || "—"}</dd>
            <dt>{t("lit.c.dt.role")}</dt><dd>{c.contenu.roleVitAuto}</dd>
          </dl>
          <p className={styles.code}>{t("lit.c.empreinte", { h: c.hash })}</p>
          {maPartie && !dejaAccepte && (
            <div className={styles.actions}>
              <button type="button" className={styles.bouton} disabled={envoi}
                onClick={() => envoyer(`${base}/accepter`, { version: c.version, hash: c.hash })}>
                {t("lit.c.accepter", { n: c.version })}
              </button>
            </div>
          )}
          {etat.versions?.length > 1 && (
            <>
              <h4 className={styles.sousTitre}>{t("lit.c.precedentes")}</h4>
              <ul className={styles.liste}>
                {etat.versions.slice(1).map((v) => (
                  <li key={v.version}>{t("lit.c.versionDu", { n: v.version, date: fmtDate(v.creeLe, lang), a: v.acceptations.length })}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {(maPartie || role === "admin") && !form && (
        <div className={styles.actions}>
          <button type="button" className={styles.boutonSec} onClick={ouvrirFormulaire}>
            {c ? t("lit.c.proposerV", { n: c.version + 1 }) : t("lit.c.proposer")}
          </button>
        </div>
      )}
      {form && (
        <div>
          <p className={styles.muted}>{t("lit.c.repris")}</p>
          <div className={styles.grille}>
            {champ("lieuNomme", t("lit.c.f.lieuNomme"))}
            {champ("modalites", t("lit.c.f.modalites"))}
            {champ("conformite", t("lit.c.f.conformite"), { zone: true, pleine: true })}
            {champ("documentsRequis", t("lit.c.f.documentsRequis"), { zone: true, pleine: true })}
            {champ("delaiValidationJours", t("lit.c.f.delaiValidationJours"), { nombre: true })}
            {champ("delaiReclamationJours", t("lit.c.f.delaiReclamationJours"), { nombre: true })}
            {champ("delaiReponseLitigeJours", t("lit.c.f.delaiReponseLitigeJours"), { nombre: true })}
            {champ("remboursement", t("lit.c.f.remboursement"), { zone: true, pleine: true })}
            {champ("liberationPartielle", t("lit.c.f.liberationPartielle"), { zone: true, pleine: true })}
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.bouton} disabled={envoi} onClick={proposer}>{t("lit.c.proposerCette")}</button>
            <button type="button" className={styles.boutonSec} onClick={() => setForm(null)}>{t("lit.annuler")}</button>
          </div>
        </div>
      )}
      {erreur && <p className={styles.erreur} role="alert">{erreur}</p>}
    </section>
  );
}
