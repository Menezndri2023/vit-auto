import { Badge, BoutonActualiser } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { Globe, Pencil, Ship, Trash2, Calculator } from "lucide-react";
import { useCurrency } from "../../../context/CurrencyContext";
import { arrondiConverti } from "../../../utils/arrondiConverti";

// Onglet « Coûts Import » — extrait d'AdminPanel.jsx le 2026-11-02, à l'identique :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function CoutsImportSection({
  costConfigs, deleteCostConfig, deleteLaneRate, importCostLoading, laneRates, loadImportCostData,
  setCostConfigForm, setLaneForm,
}) {
  // Montants dans la devise du barème (lot 4c, « zéro conversion ») : celle du
  // pays de destination. Un barème encore sans devise (ancien format, USD)
  // est affiché, et ouvert en édition, converti dans la devise du pays.
  const { COUNTRIES_CONFIG, rateFromUSD, formatLiteral } = useCurrency();
  const deviseDe = (pays) => {
    const p = String(pays || "").trim().toLowerCase();
    return COUNTRIES_CONFIG.find((c) => c.code?.toLowerCase() === p || c.name?.toLowerCase() === p)?.currency || "MAD";
  };
  const enDevise = (v, doc, pays) => {
    if (v == null || v === "" || isNaN(v)) return null;
    if (doc?.devise) return { n: Number(v), devise: doc.devise };
    const devise = deviseDe(pays);
    return { n: arrondiConverti(Number(v) * rateFromUSD(devise), devise), devise };
  };
  const montant = (v, doc, pays) => {
    const m = enDevise(v, doc, pays);
    return m ? formatLiteral(m.n, m.devise) : "—";
  };
  // Formulaire d'édition toujours dans la devise du barème.
  const pourEdition = (doc, champs, pays) => {
    if (doc.devise) return doc;
    const copie = { ...doc, devise: deviseDe(pays) };
    for (const c of champs) { const m = enDevise(doc[c], doc, pays); copie[c] = m ? m.n : ""; }
    return copie;
  };
  const CHAMPS_BAREME = ["transitFixedFeeUSD", "redevancesFixedFeeUSD", "portFeesFixedUSD", "deliveryFixedFeeUSD", "defaultSeaFreightUSD", "defaultInlandTransportUSD"];
  const CHAMPS_LIAISON = ["seaFreightUSD", "inlandTransportUSD"];
  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <div>
          <h2 className={styles.uiTitreSection}><Calculator size={16} aria-hidden="true" /> Coûts Import — Barèmes</h2>
          <p className={styles.uiSousTitre}>Configure le moteur de calcul du coût total d'importation (devis instantané côté acheteur). Montants saisis et affichés dans la devise du pays de destination.</p>
        </div>
        <BoutonActualiser onClick={loadImportCostData} />
      </div>

      {/* ── Barèmes pays de destination ── */}
      <div className={styles.chartCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h3 className={styles.chartTitle} style={{ margin: 0 }}><Globe size={16} aria-hidden="true" /> Barèmes par pays de destination</h3>
          <button className={styles.btnApprove} style={{ fontSize: ".8rem" }}
            onClick={() => setCostConfigForm({
              // Montants laissés vides : saisis dans la devise du pays ; ceux
              // qui restent vides prennent les valeurs génériques du serveur,
              // converties dans cette devise.
              country: "", customsDutyPercent: 20, vatPercent: 18, transitFixedFeeUSD: "",
              redevancesFixedFeeUSD: "", portFeesFixedUSD: "", deliveryFixedFeeUSD: "",
              insurancePercent: 1, defaultSeaFreightUSD: "", defaultInlandTransportUSD: "",
              ageSurchargeThresholdYears: 8, ageSurchargePercent: 0, active: true,
            })}>+ Nouveau barème</button>
        </div>
        {importCostLoading ? (
          <div className={styles.loadingBox} style={{ minHeight: 80 }}><div className={styles.spinner} /></div>
        ) : costConfigs.length === 0 ? (
          <p style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0" }}>Aucun barème configuré — le calculateur acheteur reste indisponible tant qu'aucun pays n'est configuré.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Pays</th><th>Douane</th><th>TVA</th><th>Transit</th><th>Redevances</th><th>Port</th><th>Livraison</th><th>Assurance</th><th>Fret défaut</th><th>Statut</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {costConfigs.map((c) => (
                  <tr key={c._id} className={styles.tr}>
                    <td style={{ fontWeight: 700 }}>{c.country}</td>
                    <td>{c.customsDutyPercent}%</td>
                    <td>{c.vatPercent}%</td>
                    <td>{montant(c.transitFixedFeeUSD, c, c.country)}</td>
                    <td>{montant(c.redevancesFixedFeeUSD, c, c.country)}</td>
                    <td>{montant(c.portFeesFixedUSD, c, c.country)}</td>
                    <td>{montant(c.deliveryFixedFeeUSD, c, c.country)}</td>
                    <td>{c.insurancePercent}%</td>
                    <td>{montant(c.defaultSeaFreightUSD, c, c.country)}</td>
                    <td><Badge label={c.active ? "Actif" : "Inactif"} color={c.active ? "#10b981" : "#94a3b8"} bg={c.active ? "#ecfdf5" : "#f1f5f9"} /></td>
                    <td>
                      <div className={styles.actionBtns}>
                        <button className={styles.btnGhost} style={{ fontSize: ".75rem" }} onClick={() => setCostConfigForm(pourEdition(c, CHAMPS_BAREME, c.country))} aria-label="Modifier"><Pencil size={16} aria-hidden="true" /></button>
                        <button className={styles.btnDeleteSm} style={{ fontSize: ".75rem" }} onClick={() => deleteCostConfig(c._id)} aria-label="Supprimer"><Trash2 size={16} aria-hidden="true" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Liaisons de fret ── */}
      <div className={styles.chartCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h3 className={styles.chartTitle} style={{ margin: 0 }}><Ship size={16} aria-hidden="true" /> Liaisons de fret (origine → destination)</h3>
          <button className={styles.btnApprove} style={{ fontSize: ".8rem" }}
            onClick={() => setLaneForm({ sourceCountry: "", destCountry: "", seaFreightUSD: "", inlandTransportUSD: "", carrier: "", estimatedDelayDays: "" })}>
            + Nouvelle liaison</button>
        </div>
        {laneRates.length === 0 ? (
          <p style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0" }}>Aucune liaison configurée — le fret retombe sur l'estimation générique du pays de destination.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Origine</th><th>Destination</th><th>Fret maritime</th><th>Transport intérieur</th><th>Compagnie</th><th>Délai</th><th>Statut</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {laneRates.map((l) => (
                  <tr key={l._id} className={styles.tr}>
                    <td>{l.sourceCountry}</td>
                    <td>{l.destCountry}</td>
                    <td>{montant(l.seaFreightUSD, l, l.destCountry)}</td>
                    <td>{montant(l.inlandTransportUSD, l, l.destCountry)}</td>
                    <td>{l.carrier || "—"}</td>
                    <td>{l.estimatedDelayDays ? `${l.estimatedDelayDays} j` : "—"}</td>
                    <td><Badge label={l.active ? "Actif" : "Inactif"} color={l.active ? "#10b981" : "#94a3b8"} bg={l.active ? "#ecfdf5" : "#f1f5f9"} /></td>
                    <td>
                      <div className={styles.actionBtns}>
                        <button className={styles.btnGhost} style={{ fontSize: ".75rem" }} onClick={() => setLaneForm(pourEdition(l, CHAMPS_LIAISON, l.destCountry))} aria-label="Modifier"><Pencil size={16} aria-hidden="true" /></button>
                        <button className={styles.btnDeleteSm} style={{ fontSize: ".75rem" }} onClick={() => deleteLaneRate(l._id)} aria-label="Supprimer"><Trash2 size={16} aria-hidden="true" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
