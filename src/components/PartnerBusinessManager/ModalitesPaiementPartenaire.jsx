// Modalités de paiement choisies par le partenaire, par service (paiement,
// lot 7 — 2026-11-28 ; décision Q2 de l'exploitant). Le partenaire choisit
// paiement intégral ou acompte, le moment du solde, ses conditions
// particulières et une politique d'annulation, À L'INTÉRIEUR des bornes fixées
// par VIT AUTO (GET /api/partner/businesses/modalites-paiement/bornes). Le
// serveur revalide tout (PATCH /:id/modalites-paiement). Le choix s'applique
// aux réservations FUTURES ; chaque réservation garde ce que son client a
// accepté.
import { useCurrency } from "../../context/CurrencyContext";
import { useEffect, useState } from "react";
import { api } from "../../utils/apiClient";
import { useToast } from "../../context/ToastContext";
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

function resumePolitique(p) {
  if (!p) return null;
  const paliers = (p.client || []).map((c) => `${c.remboursementPct} % si annulé au moins ${c.heuresAvantDebutMin} h avant`).join(" ; ");
  const autres = [["partenaire", "si vous annulez"], ["indisponibilite", "si le service devient indisponible"], ["prestationCommencee", "prestation commencée"]]
    .filter(([k]) => p[k] != null).map(([k, l]) => `${p[k]} % ${l}`).join(" ; ");
  return [p.description, paliers && `Client : ${paliers}.`, autres && `${autres}.`].filter(Boolean).join(" ");
}

export default function ModalitesPaiementPartenaire({ business, onEnregistre }) {
  const { fmt } = useCurrency();
  const { success, error } = useToast();
  const [bornes, setBornes] = useState(null);
  const [erreurChargement, setErreurChargement] = useState(null);
  const [service, setService] = useState("location");
  const [form, setForm] = useState(() => depuis(business.modalitesPaiement?.location));
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    api.get("/api/partner/businesses/modalites-paiement/bornes")
      .then(setBornes)
      .catch((e) => setErreurChargement(e.message || "Bornes indisponibles."));
  }, []);
  useEffect(() => { setForm(depuis(business.modalitesPaiement?.[service])); }, [service, business]);

  if (erreurChargement) return <p className={styles.hint}>Modalités de paiement indisponibles : {erreurChargement}</p>;
  if (!bornes) return <p className={styles.hint}>Chargement des modalités…</p>;

  const b = bornes.bornes?.[service] || {};
  const acompteOuvert = bornes.acomptesAutorises && b.acompteMinPct != null && b.acompteMaxPct != null && (b.echeancesSolde || []).length > 0;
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
      success(`Modalités « ${SERVICES[service]} » enregistrées : elles s'appliquent aux prochaines réservations.`);
      onEnregistre?.();
    } catch (e) {
      error(e.message || "Modalités refusées.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className={styles.formCard} style={{ marginTop: 12 }}>
      <h3 className={styles.cardTitle}>Modalités de paiement — {business.companyName}</h3>
      <p className={styles.hint}>
        Ce que vous choisissez ici est montré au client avant qu'il confirme, puis figé sur sa réservation.
        Les limites sont fixées par VIT AUTO.
      </p>
      <div className={styles.formGrid}>
        <div className={styles.field}>
          <label htmlFor={`mp-service-${business._id}`}>Service</label>
          <select id={`mp-service-${business._id}`} value={service} onChange={(e) => setService(e.target.value)}>
            {(bornes.services || Object.keys(SERVICES)).map((s) => <option key={s} value={s}>{SERVICES[s] || s}</option>)}
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor={`mp-mode-${business._id}`}>Règlement</label>
          <select id={`mp-mode-${business._id}`} value={form.mode} onChange={(e) => set("mode", e.target.value)}>
            <option value="integral">Paiement intégral à la réservation</option>
            {acompteOuvert && <option value="acompte">Acompte puis solde</option>}
          </select>
          {!acompteOuvert && (
            <span className={styles.hint} style={{ margin: "4px 0 0" }}>
              {bornes.acomptesAutorises ? "VIT AUTO n'a pas encore fixé les limites d'acompte pour ce service." : "Les acomptes ne sont pas encore ouverts par VIT AUTO."}
            </span>
          )}
        </div>

        {form.mode === "acompte" && acompteOuvert && (
          <>
            <div className={styles.field}>
              <label htmlFor={`mp-pct-${business._id}`}>Acompte (%) — entre {b.acompteMinPct} et {b.acompteMaxPct}</label>
              <input id={`mp-pct-${business._id}`} type="number" min={b.acompteMinPct} max={b.acompteMaxPct} value={form.acomptePct} onChange={(e) => set("acomptePct", e.target.value)} />
              {b.acompteMinUSD != null && <span className={styles.hint} style={{ margin: "4px 0 0" }}>Montant minimal exigé : {fmt(b.acompteMinUSD)}.</span>}
            </div>
            <div className={styles.field}>
              <label htmlFor={`mp-ech-${business._id}`}>Moment du solde</label>
              <select id={`mp-ech-${business._id}`} value={form.echeanceSolde} onChange={(e) => set("echeanceSolde", e.target.value)}>
                <option value="">Choisir</option>
                {(b.echeancesSolde || []).map((e) => <option key={e} value={e}>{ECHEANCES[e] || e}</option>)}
              </select>
            </div>
            {form.echeanceSolde === "avant_debut" && (
              <div className={styles.field}>
                <label htmlFor={`mp-jours-${business._id}`}>Nombre de jours avant le début{b.joursAvantDebutMax != null ? ` (au plus ${b.joursAvantDebutMax})` : ""}</label>
                <input id={`mp-jours-${business._id}`} type="number" min="0" max={b.joursAvantDebutMax ?? undefined} step="1" value={form.joursAvantDebut} onChange={(e) => set("joursAvantDebut", e.target.value)} />
              </div>
            )}
          </>
        )}

        <div className={`${styles.field} ${styles.colSpan2}`}>
          <label htmlFor={`mp-pol-${business._id}`}>Politique d'annulation</label>
          <select id={`mp-pol-${business._id}`} value={form.politiqueAnnulation} onChange={(e) => set("politiqueAnnulation", e.target.value)}>
            <option value="">Aucune (chaque annulation est examinée par l'équipe VIT AUTO)</option>
            {politiques.map((p) => <option key={p.code} value={p.code}>{p.libelle}</option>)}
          </select>
          {politiques.length === 0 && <span className={styles.hint} style={{ margin: "4px 0 0" }}>VIT AUTO n'a pas encore publié de modèles de politique d'annulation.</span>}
          {politique && <span className={styles.hint} style={{ margin: "4px 0 0" }}>{resumePolitique(politique)}</span>}
        </div>
        <div className={`${styles.field} ${styles.colSpan2}`}>
          <label htmlFor={`mp-cond-${business._id}`}>Conditions particulières (montrées au client)</label>
          <input id={`mp-cond-${business._id}`} maxLength={500} value={form.conditionsParticulieres} onChange={(e) => set("conditionsParticulieres", e.target.value)} placeholder="Ex : solde payable en espèces à la remise du véhicule" />
        </div>
      </div>
      <div className={styles.formActions}>
        <button className={styles.saveBtn} onClick={enregistrer} disabled={envoi}>{envoi ? "Enregistrement..." : `Enregistrer pour « ${SERVICES[service]} »`}</button>
      </div>
    </div>
  );
}
