import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { fmtDate } from "../shared.jsx";
import { telechargerCsv, versCsv } from "../../../utils/csv";
import css from "./DossiersImportSection.module.css";

// Statistiques avancées de la Direction (lot 4, 2026-12-10) — calculées par
// server/services/statsAvancees.js sur la même période que le tableau de
// Direction. Chaque tableau s'exporte en CSV (Excel). Une mesure absente
// s'affiche « indisponible », jamais 0.

const SECTEURS = { location: "Location", essai: "Essai (vente)", chauffeur: "Chauffeur", leasing: "Leasing", activite: "Loisirs", piece: "Pièces", import_export: "Import-export" };
const indispo = (v, suffixe = "") => (v == null ? "indisponible" : `${String(v).replace(".", ",")}${suffixe}`);

function BoutonCsv({ nom, lignes, colonnes }) {
  return (
    <button type="button" className={css.btnSec} disabled={!lignes?.length}
      onClick={() => telechargerCsv(nom, versCsv(lignes, colonnes))}>
      <Download size={14} aria-hidden="true" style={{ marginRight: 6 }} /> CSV
    </button>
  );
}

const COL_CONVERSION = [["pays", "Pays"], [(l) => SECTEURS[l.secteur] || l.secteur, "Secteur"], ["demandes", "Demandes"], ["acceptees", "Acceptées"],
  ["finalisees", "Finalisées"], ["annulees", "Annulées"], ["tauxAcceptation", "Taux d'acceptation (%)"], ["tauxFinalisation", "Taux de finalisation (%)"],
  ["delaiReponseMedianMin", "Délai médian de réponse (min)"]];
const COL_DELAIS = [["libelle", "Dossier"], ["n", "Décisions"], ["medianeH", "Délai médian (h)"], ["maxH", "Délai maximal (h)"]];
const COL_ADMINS = [["admin", "Administrateur"], ["actions", "Actions"], [(a) => a.dernier, "Dernière action"],
  [(a) => (a.principales || []).map((p) => `${p.action} (${p.n})`).join(", "), "Principales actions"]];

export default function StatsAvancees({ headers, qs }) {
  const [s, setS] = useState(null);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    let actif = true;
    setErreur("");
    fetch(`/api/analytics/direction/avance${qs ? `?${qs}` : ""}`, { headers })
      .then(async (r) => { const c = await r.json().catch(() => ({})); if (!r.ok) throw new Error(c.message || "Erreur."); return c; })
      .then((c) => { if (actif) setS(c); })
      .catch((e) => { if (actif) setErreur(e.message); });
    return () => { actif = false; };
  }, [headers, qs]);

  if (erreur) return <p className={css.erreur}>Statistiques avancées : {erreur}</p>;
  if (!s) return <p className={css.muted}>Chargement des statistiques avancées…</p>;
  // Réponse incomplète (ancienne API, erreur partielle) : tableaux vides, jamais de plantage.
  const conversion = Array.isArray(s.conversion) ? s.conversion : [];
  const delaisAdmin = Array.isArray(s.delaisAdmin) ? s.delaisAdmin : [];
  const admins = Array.isArray(s.admins) ? s.admins : [];
  const suffixe = (qs || "12-mois").replace(/[^\w-]+/g, "_");

  return (
    <>
      <div className={css.panneau} data-stats="conversion">
        <div className={css.panneauEntete}>
          <h3>Conversion par pays et par secteur</h3>
          <BoutonCsv nom={`vit-auto-conversion-${suffixe}.csv`} lignes={conversion} colonnes={COL_CONVERSION} />
        </div>
        <p className={css.muted}>Acceptée = le partenaire a donné suite (ni en attente, ni annulée). Pays = pays de l'offre réservée.</p>
        {conversion.length === 0 ? <p className={css.muted}>Aucune demande sur la période.</p> : (
          <div className={css.tableWrap}>
            <table className={css.table}>
              <thead><tr><th>Pays</th><th>Secteur</th><th>Demandes</th><th>Acceptées</th><th>Finalisées</th><th>Annulées</th><th>Acceptation</th><th>Finalisation</th><th>Réponse (médiane)</th></tr></thead>
              <tbody>
                {conversion.map((l) => (
                  <tr key={`${l.pays}-${l.secteur}`}>
                    <td>{l.pays}</td><td>{SECTEURS[l.secteur] || l.secteur}</td><td>{l.demandes}</td><td>{l.acceptees}</td><td>{l.finalisees}</td><td>{l.annulees}</td>
                    <td>{indispo(l.tauxAcceptation, " %")}</td><td>{indispo(l.tauxFinalisation, " %")}</td><td>{indispo(l.delaiReponseMedianMin, " min")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className={css.panneau} data-stats="delais-admin">
        <div className={css.panneauEntete}>
          <h3>Délais de traitement de l'administration</h3>
          <BoutonCsv nom={`vit-auto-delais-admin-${suffixe}.csv`} lignes={delaisAdmin} colonnes={COL_DELAIS} />
        </div>
        <p className={css.muted}>Du dépôt du dossier à la décision. Chauffeurs, annonces, activités et pièces : mesurés depuis le 10/12/2026 (date de décision enregistrée depuis).</p>
        <div className={css.tableWrap}>
          <table className={css.table}>
            <thead><tr><th>Dossier</th><th>Décisions</th><th>Délai médian</th><th>Délai maximal</th></tr></thead>
            <tbody>
              {delaisAdmin.map((d) => (
                <tr key={d.cle}><td>{d.libelle}</td><td>{d.n}</td><td>{indispo(d.medianeH, " h")}</td><td>{indispo(d.maxH, " h")}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={css.panneau} data-stats="admins">
        <div className={css.panneauEntete}>
          <h3>Activité des administrateurs</h3>
          <BoutonCsv nom={`vit-auto-activite-admins-${suffixe}.csv`} lignes={admins} colonnes={COL_ADMINS} />
        </div>
        {admins.length === 0 ? <p className={css.muted}>Aucune action journalisée sur la période.</p> : (
          <div className={css.tableWrap}>
            <table className={css.table}>
              <thead><tr><th>Administrateur</th><th>Actions</th><th>Dernière action</th><th>Principales actions</th></tr></thead>
              <tbody>
                {admins.map((a) => (
                  <tr key={a.admin}><td>{a.admin}</td><td>{a.actions}</td><td>{fmtDate(a.dernier)}</td><td>{(a.principales || []).map((p) => `${p.action} (${p.n})`).join(", ")}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
