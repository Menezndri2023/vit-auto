// Extrait d'AdminPanel.jsx (découpe par onglet, 2026-09-12) — logique inchangée.
import styles from "../../AdminPanel.module.css";
import { useCurrency } from "../../../context/CurrencyContext";
import { Badge, StatCard } from "../shared.jsx";
import { CheckCircle2, XCircle, Wrench, ClipboardList, Search } from "lucide-react";

// ── Demandes de services génériques (transport/transit/douanes/immatriculation/
// garantie/financement/change de devises) — décision manuelle admin, commission
// calculée à l'approbation depuis PricingConfig.services.<catégorie>.
const SVC_REQ_CATEGORY_LABELS = {
  transport: "Transport", transit: "Transit", douanes: "Douanes",
  immatriculation: "Immatriculation", garantie: "Garantie",
  financement: "Financement", change_devises: "Change de devises",
};

const SVC_REQ_STATUS_CFG = {
  pending:  { label: "En attente", color: "#d97706", bg: "#fef3c7" },
  approved: { label: "Approuvée",  color: "#10b981", bg: "#d1fae5" },
  rejected: { label: "Refusée",    color: "#dc2626", bg: "#fee2e2" },
};

export function ServiceRequestsSection({ requests, loading, category, onCategoryChange, onDecide }) {
  // Montants des demandes (clés en …USD) affichés dans la devise du site (DH par défaut).
  const { fmt, formatLiteral } = useCurrency();
  const counts = {
    pending:  requests.filter((r) => r.status === "pending").length,
    approved: requests.filter((r) => r.status === "approved").length,
    rejected: requests.filter((r) => r.status === "rejected").length,
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <select value={category} onChange={(e) => onCategoryChange(e.target.value)}
          style={{ padding: "8px 12px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".85rem" }}>
          <option value="">Toutes les catégories</option>
          {Object.entries(SVC_REQ_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px,1fr))", gap: 14, marginBottom: "1.5rem" }}>
        <StatCard icon={<ClipboardList size={20} aria-hidden="true" />} label="Total demandes" value={requests.length}  color="#1e3a6e" />
        <StatCard icon={<Search size={20} aria-hidden="true" />} label="En attente"      value={counts.pending}  color="#d97706" />
        <StatCard icon={<CheckCircle2 size={20} aria-hidden="true" />} label="Approuvées"      value={counts.approved} color="#10b981" />
        <StatCard icon={<XCircle size={20} aria-hidden="true" />} label="Refusées"        value={counts.rejected} color="#dc2626" />
      </div>

      {loading ? (
        <div className={styles.uiVide}>Chargement…</div>
      ) : requests.length === 0 ? (
        <div className={styles.uiVide}>
          <div className={styles.uiVideIcone}><Wrench size={16} aria-hidden="true" /></div>
          <p style={{ fontWeight: 600 }}>Aucune demande pour le moment.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Client</th><th>Catégorie</th><th>Véhicule</th><th>Détails</th><th>Notes</th><th>Statut</th><th>Devis / Commission</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {requests.map((r) => {
                const st = SVC_REQ_STATUS_CFG[r.status];
                const detailsStr = Object.entries(r.details || {}).filter(([, v]) => v !== "" && v != null).map(([k, v]) => (k === "devise" ? null
                  : k.endsWith("USD") && Number.isFinite(Number(v)) ? `${k.slice(0, -3)}: ${fmt(Number(v))}`
                  : ["amount", "vehicleValue"].includes(k) && r.details?.devise && Number.isFinite(Number(v)) ? `${k}: ${formatLiteral(Number(v), r.details.devise)}`
                  : `${k}: ${v}`)).filter(Boolean).join(" · ");
                return (
                  <tr key={r._id} className={styles.tr}>
                    <td><strong style={{ fontSize: ".85rem" }}>{r.client?.firstName} {r.client?.lastName}</strong><div style={{ fontSize: ".74rem", color: "#94a3b8" }}>{r.client?.email}</div></td>
                    <td style={{ fontSize: ".82rem" }}>{SVC_REQ_CATEGORY_LABELS[r.category] || r.category}</td>
                    <td style={{ fontSize: ".82rem" }}>{r.vehicle?.title || r.vehicleInfo || "—"}</td>
                    <td style={{ fontSize: ".76rem", color: "#64748b", maxWidth: 200 }}>{detailsStr || "—"}</td>
                    <td style={{ fontSize: ".78rem", color: "#64748b", maxWidth: 160 }}>{r.notes || "—"}</td>
                    <td><Badge label={st.label} color={st.color} bg={st.bg} /></td>
                    <td style={{ fontSize: ".78rem" }}>
                      {r.quotedAmount != null ? formatLiteral(r.quotedAmount, r.quotedCurrency) : r.quotedAmountUSD != null ? `$${r.quotedAmountUSD}` : "—"}
                      {r.commission?.amount != null && <div style={{ color: "#10b981" }}>Comm. {r.commission.devise ? formatLiteral(r.commission.amount, r.commission.devise) : `$${r.commission.amount}`}</div>}
                    </td>
                    <td>
                      {r.status === "pending" && (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className={styles.btnRefresh} style={{ background: "#10b981", color: "#fff", border: "none" }}
                            onClick={() => onDecide({ id: r._id, status: "approved", devise: r.deviseClient })}><CheckCircle2 size={16} aria-hidden="true" /></button>
                          <button className={styles.btnRefresh} style={{ background: "#dc2626", color: "#fff", border: "none" }}
                            onClick={() => onDecide({ id: r._id, status: "rejected", devise: r.deviseClient })}><XCircle size={16} aria-hidden="true" /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
