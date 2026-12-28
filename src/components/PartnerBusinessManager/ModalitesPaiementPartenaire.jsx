// Modalités de paiement choisies par le partenaire, par service (paiement,
// lot 7 — 2026-11-28 ; décision Q2 de l'exploitant). Le partenaire choisit
// paiement intégral ou acompte, le moment du solde, ses conditions
// particulières et une politique d'annulation. VIT AUTO ne fixe aucune limite
// d'acompte (exploitant, 2026-12-05) : seul l'interrupteur général compte
// (GET /api/partner/businesses/modalites-paiement/bornes). Le serveur revalide tout (PATCH /:id/modalites-paiement). Le choix s'applique
// aux réservations FUTURES ; chaque réservation garde ce que son client a
// accepté.
import { useEffect, useState } from "react";
import { api } from "../../utils/apiClient";
import { useToast } from "../../context/ToastContext";
import { useI18n } from "../../context/I18nContext";
import { libelleOu } from "../../utils/localeLangue";
import styles from "./PartnerBusinessManager.module.css";

const SERVICES = { location: "Location", chauffeur: "Chauffeur", activite: "Activités", piece: "Pièces détachées" };
const ECHEANCES = { avant_debut: "Avant le début", au_debut: "Au début de la prestation", a_la_fin: "À la fin de la prestation" };

const depuis = (m) => ({
  mode: m?.mode === "acompte" ? "acompte" : "integral",
  acomptePct: m?.acomptePct ?? "",
  echeanceSolde: m?.echeanceSolde || "",
  joursAvantDebut: m?.joursAvantDebut ?? "",
  conditionsParticulieres: m?.conditionsParticulieres || "",
  politiqueAnnulation: m?.politiqueAnnulation || "",
});

// Résumé lisible d'un modèle de politique (28/12/2026 : dans la langue de
// l'interface ; la description vient du serveur, inchangée).
function resumePolitique(p, t) {
  if (!p) return null;
  const paliers = (p.client || []).map((c) => t("ent.mp.palier", { pct: c.remboursementPct, h: c.heuresAvantDebutMin })).join(" ; ");
  const autres = ["partenaire", "indisponibilite", "prestationCommencee"]
    .filter((k) => p[k] != null).map((k) => t(`ent.mp.autre.${k}`, { pct: p[k] })).join(" ; ");
  return [p.description, paliers && t("ent.mp.clientPaliers", { paliers }), autres && `${autres}.`].filter(Boolean).join(" ");
}

export default function ModalitesPaiementPartenaire({ business, onEnregistre }) {
  const { t } = useI18n();
  const nomService = (s) => libelleOu(t, `ent.mp.svc.${s}`, SERVICES[s] || s);
  const { success, error } = useToast();
  const [bornes, setBornes] = useState(null);
  const [erreurChargement, setErreurChargement] = useState(null);
  const [service, setService] = useState("location");
  const [form, setForm] = useState(() => depuis(business.modalitesPaiement?.location));
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    api.get("/api/partner/businesses/modalites-paiement/bornes")
      .then(setBornes)
      .catch((e) => setErreurChargement(e.message || t("ent.mp.bornesIndispo")));
  }, [t]);
  useEffect(() => { setForm(depuis(business.modalitesPaiement?.[service])); }, [service, business]);

  if (erreurChargement) return <p className={styles.hint}>{t("ent.mp.indispo", { e: erreurChargement })}</p>;
  if (!bornes) return <p className={styles.hint}>{t("ent.mp.chargement")}</p>;

  const acompteOuvert = bornes.acomptesAutorises === true;
  const echeances = bornes.echeancesSolde || Object.keys(ECHEANCES);
  const politiques = bornes.politiquesAnnulation || [];
  const politique = politiques.find((p) => p.code === form.politiqueAnnulation) || null;
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const enregistrer = async () => {
    setEnvoi(true);
    try {
      const choix = {
        mode: form.mode,
        conditionsParticulieres: form.conditionsParticulieres.trim() || null,
        politiqueAnnulation: form.politiqueAnnulation || null,
        ...(form.mode === "acompte" ? {
          acomptePct: Number(form.acomptePct),
          echeanceSolde: form.echeanceSolde,
          ...(form.echeanceSolde === "avant_debut" ? { joursAvantDebut: Number(form.joursAvantDebut) } : {}),
        } : {}),
      };
      await api.patch(`/api/partner/businesses/${business._id}/modalites-paiement`, { service, choix });
      success(t("ent.mp.ok", { s: nomService(service) }));
      onEnregistre?.();
    } catch (e) {
      error(e.message || t("ent.mp.refusees"));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className={styles.formCard} style={{ marginTop: 12 }}>
      <h3 className={styles.cardTitle}>{t("ent.mp.titre", { nom: business.companyName })}</h3>
      <p className={styles.hint}>
        {t("ent.mp.intro")}
      </p>
      <div className={styles.formGrid}>
        <div className={styles.field}>
          <label htmlFor={`mp-service-${business._id}`}>{t("ent.mp.service")}</label>
          <select id={`mp-service-${business._id}`} value={service} onChange={(e) => setService(e.target.value)}>
            {(bornes.services || Object.keys(SERVICES)).map((s) => <option key={s} value={s}>{nomService(s)}</option>)}
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor={`mp-mode-${business._id}`}>{t("ent.mp.reglement")}</label>
          <select id={`mp-mode-${business._id}`} value={form.mode} onChange={(e) => set("mode", e.target.value)}>
            <option value="integral">{t("ent.mp.integral")}</option>
            {acompteOuvert && <option value="acompte">{t("ent.mp.acompte")}</option>}
          </select>
          {!acompteOuvert && (
            <span className={styles.hint} style={{ margin: "4px 0 0" }}>
              {t("ent.mp.fermes")}
            </span>
          )}
        </div>

        {form.mode === "acompte" && acompteOuvert && (
          <>
            <div className={styles.field}>
              <label htmlFor={`mp-pct-${business._id}`}>{t("ent.mp.pct")}</label>
              <input id={`mp-pct-${business._id}`} type="number" min="1" max="99" value={form.acomptePct} onChange={(e) => set("acomptePct", e.target.value)} />
            </div>
            <div className={styles.field}>
              <label htmlFor={`mp-ech-${business._id}`}>{t("ent.mp.momentSolde")}</label>
              <select id={`mp-ech-${business._id}`} value={form.echeanceSolde} onChange={(e) => set("echeanceSolde", e.target.value)}>
                <option value="">{t("ent.mp.choisir")}</option>
                {echeances.map((e) => <option key={e} value={e}>{libelleOu(t, `ent.mp.ech.${e}`, ECHEANCES[e] || e)}</option>)}
              </select>
            </div>
            {form.echeanceSolde === "avant_debut" && (
              <div className={styles.field}>
                <label htmlFor={`mp-jours-${business._id}`}>{t("ent.mp.jours")}</label>
                <input id={`mp-jours-${business._id}`} type="number" min="0" step="1" value={form.joursAvantDebut} onChange={(e) => set("joursAvantDebut", e.target.value)} />
              </div>
            )}
          </>
        )}

        <div className={`${styles.field} ${styles.colSpan2}`}>
          <label htmlFor={`mp-pol-${business._id}`}>{t("ent.mp.politique")}</label>
          <select id={`mp-pol-${business._id}`} value={form.politiqueAnnulation} onChange={(e) => set("politiqueAnnulation", e.target.value)}>
            <option value="">{t("ent.mp.aucune")}</option>
            {politiques.map((p) => <option key={p.code} value={p.code}>{p.libelle}</option>)}
          </select>
          {politiques.length === 0 && <span className={styles.hint} style={{ margin: "4px 0 0" }}>{t("ent.mp.aucunModele")}</span>}
          {politique && <span className={styles.hint} style={{ margin: "4px 0 0" }}>{resumePolitique(politique, t)}</span>}
        </div>
        <div className={`${styles.field} ${styles.colSpan2}`}>
          <label htmlFor={`mp-cond-${business._id}`}>{t("ent.mp.conditions")}</label>
          <input id={`mp-cond-${business._id}`} maxLength={500} value={form.conditionsParticulieres} onChange={(e) => set("conditionsParticulieres", e.target.value)} placeholder={t("ent.mp.conditionsEx")} />
        </div>
      </div>
      <div className={styles.formActions}>
        <button className={styles.saveBtn} onClick={enregistrer} disabled={envoi}>{envoi ? t("ent.enregistrement") : t("ent.mp.enregistrerPour", { s: nomService(service) })}</button>
      </div>
    </div>
  );
}
