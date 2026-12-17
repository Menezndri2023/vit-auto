// Pièces détachées (secteur « pièces », 2026-09-14) — modération et suivi des
// annonces, autonome : charge ses données et applique les décisions lui-même
// (même contrat que les autres sections, voir docs/pieces-detachees.md).
import { useCallback, useEffect, useState } from "react";
import styles from "../../AdminPanel.module.css";
import { Badge, StatCard, fmtDate, BoutonActualiser, Pastilles } from "../shared.jsx";
import { PART_CATEGORY_LABELS, PART_CONDITION_LABELS } from "../../../constants/spareParts";
import { useCurrency } from "../../../context/CurrencyContext";
import { AlertTriangle, CheckCircle2, Package, Wrench, Banknote, Hourglass } from "lucide-react";

const STATUS_CFG = {
  pending:  { label: "En attente", color: "#d97706", bg: "#fef3c7" },
  approved: { label: "Publiée",    color: "#10b981", bg: "#d1fae5" },
  rejected: { label: "Rejetée",    color: "#dc2626", bg: "#fee2e2" },
  archived: { label: "Archivée",   color: "#64748b", bg: "#f1f5f9" },
};

export function PartsSection({ headers, bookings = [], onToast }) {
  const { fmt, formatLiteral } = useCurrency();
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Publication directe (2026-12-16) : on ouvre sur les pièces publiées,
  // les nouvelles en tête — l'admin contrôle après coup.
  const [filter, setFilter] = useState("approved");
  const [busy, setBusy] = useState(null);
  const [rejectModal, setRejectModal] = useState(null); // { id, title }
  const [rejectReason, setRejectReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await fetch("/api/parts/pending?status=all", { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
      setParts(d.parts || []);
    } catch (e) {
      setError(e.message);
    } finally { setLoading(false); }
  }, [headers]);
  useEffect(() => { load(); }, [load]);

  const decide = async (id, status, rejectionReason) => {
    setBusy(id);
    try {
      const r = await fetch(`/api/parts/${id}/status`, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ status, rejectionReason }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Erreur serveur.");
      setParts((prev) => prev.map((p) => (p._id === id ? d.part : p)));
      onToast?.(status === "approved" ? "Pièce publiée." : status === "rejected" ? "Pièce rejetée." : "Statut mis à jour.");
    } catch (e) {
      onToast?.(e.message || "Impossible de mettre à jour.", "error");
    } finally { setBusy(null); }
  };

  const counts = Object.fromEntries(Object.keys(STATUS_CFG).map((k) => [k, parts.filter((p) => p.status === k).length]));
  const SEPT_JOURS = 7 * 86400000;
  const estNouvelle = (p) => !!p.publieAutoLe && Date.now() - new Date(p.publieAutoLe).getTime() < SEPT_JOURS;
  const nouvelles = parts.filter((p) => p.status === "approved" && estNouvelle(p)).length;
  const visible = parts.filter((p) => filter === "all" || p.status === filter)
    .sort((a, b) => Number(estNouvelle(b)) - Number(estNouvelle(a))
      || (estNouvelle(a) && estNouvelle(b) ? new Date(b.publieAutoLe) - new Date(a.publieAutoLe) : 0));
  const commandes = bookings.filter((b) => b.type === "piece");
  const ca = commandes.filter((b) => b.status === "completed").reduce((s, b) => s + (b.montantTotal || 0), 0);
  const commission = commandes.filter((b) => b.status === "completed").reduce((s, b) => s + (b.commissionAmount || 0), 0);

  return (
    <div>
      <div className={styles.sectionHeaderRow} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: "1rem" }}>
        <div>
          <h2 className={styles.uiTitreSection}><Wrench size={17} aria-hidden="true" /> Pièces détachées</h2>
          <p className={styles.uiSousTitre}>Une pièce d'un partenaire vérifié est publiée dès l'envoi (vente directe ou importation, toujours livrée) ; vous retirez après coup celles qui ne respectent pas les règles. Les commandes sont transmises directement au vendeur et suivies dans Réservations.</p>
        </div>
        <BoutonActualiser onClick={load} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px,1fr))", gap: 12, marginBottom: "1.5rem" }}>
        <StatCard icon={<CheckCircle2 size={20} aria-hidden="true" />} label="Nouvelles publications (7 j)" value={nouvelles} color="#ff4d2d" />
        <StatCard icon={<Hourglass size={20} aria-hidden="true" />} label="En attente"          value={counts.pending}  color="#f59e0b" />
        <StatCard icon={<CheckCircle2 size={20} aria-hidden="true" />} label="Publiées"            value={counts.approved} color="#10b981" />
        <StatCard icon={<Package size={20} aria-hidden="true" />} label="Commandes"           value={commandes.length} color="#3b82f6" />
        <StatCard icon={<Banknote size={20} aria-hidden="true" />} label="CA livré / commission" value={`${fmt(ca)} / ${fmt(commission)}`} color="#1e3a6e" />
      </div>

      <Pastilles valeur={filter} onChange={setFilter} label="Filtrer les pièces"
        options={[["pending", "En attente"], ["approved", "Publiées"], ["rejected", "Rejetées"], ["archived", "Archivées"], ["all", "Toutes"]]
          .map(([k, l]) => ({ valeur: k, libelle: l, nombre: k === "all" ? parts.length : counts[k] }))} />

      {loading ? (
        <div className={styles.uiVide}>Chargement…</div>
      ) : error ? (
        <div style={{ color: "#dc2626", padding: "1rem" }}><AlertTriangle size={16} aria-hidden="true" /> {error}</div>
      ) : visible.length === 0 ? (
        <div className={styles.uiVide}>
          <div className={styles.uiVideIcone}><Wrench size={16} aria-hidden="true" /></div>
          <p style={{ fontWeight: 600 }}>Aucune pièce dans cette liste.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Pièce</th><th>Catégorie</th><th>Mode</th><th>Prix</th><th>Stock</th><th>Ville</th><th>Statut</th><th>Soumise le</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {visible.map((p) => {
                const st = STATUS_CFG[p.status] || STATUS_CFG.pending;
                return (
                  <tr key={p._id} className={styles.tr}>
                    <td>
                      <div className={styles.vehicleCell}>
                        {p.thumbnail || p.images?.[0] ? <img src={p.thumbnail || p.images[0]} alt="" className={styles.vehThumb} loading="lazy" decoding="async" /> : <div className={styles.vehThumbPlaceholder}><Wrench size={16} aria-hidden="true" /></div>}
                        <div>
                          <strong>{p.title}</strong>{estNouvelle(p) && <> <Badge label="Nouveau" color="#c2410c" bg="#ffedd5" /></>}
                          <span className={styles.vehMeta}>{[p.brand, p.reference && `réf. ${p.reference}`, PART_CONDITION_LABELS[p.condition]].filter(Boolean).join(" · ")}</span>
                          <span className={styles.vehMeta}>{p.owner?.firstName || ""} {p.owner?.lastName || ""} {p.owner?.email ? `· ${p.owner.email}` : ""}</span>
                        </div>
                      </div>
                    </td>
                    <td><Badge label={PART_CATEGORY_LABELS[p.category] || p.category} color="#0f766e" bg="#ccfbf1" /></td>
                    <td style={{ fontSize: ".85rem" }}>{p.saleMode === "import" ? `Import (${p.importInfo?.originCountry || "?"}, ${p.importInfo?.leadTimeDays || "?"} j)` : "En stock"}</td>
                    <td className={styles.tdPrice}>{p.price ? (p.prixDevise ? formatLiteral(p.price, p.prixDevise) : fmt(p.price)) : "—"}</td>
                    <td style={{ fontSize: ".85rem", color: "#64748b" }}>{p.stock == null ? "sur cde" : p.stock}{p.ventes > 0 ? ` · ${p.ventes} vendue(s)` : ""}</td>
                    <td style={{ fontSize: ".85rem", color: "#64748b" }}>{p.ville || "—"}{p.country ? ` (${p.country})` : ""}</td>
                    <td><Badge label={st.label} color={st.color} bg={st.bg} /></td>
                    <td className={styles.tdDate}>{fmtDate(p.createdAt)}</td>
                    <td>
                      <div className={styles.actionBtns}>
                        {p.status !== "approved" && <button className={styles.btnApprove} disabled={busy === p._id} onClick={() => decide(p._id, "approved")}><CheckCircle2 size={16} aria-hidden="true" /> Publier</button>}
                        {p.status !== "rejected" && <button className={styles.btnReject} disabled={busy === p._id} onClick={() => { setRejectModal({ id: p._id, title: p.title }); setRejectReason(""); }}>✕ Rejeter</button>}
                        {p.status === "approved" && <button className={styles.btnGhost} disabled={busy === p._id} onClick={() => decide(p._id, "archived")}><Package size={16} aria-hidden="true" /> Archiver</button>}
                        {p.rejectionReason && <span style={{ fontSize: ".75rem", color: "#dc2626" }}>Motif : {p.rejectionReason}</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rejectModal && (
        <div className={styles.overlay} onClick={() => setRejectModal(null)}>
          <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <h3>Rejeter « {rejectModal.title} »</h3>
            <p style={{ fontSize: ".85rem", color: "#64748b" }}>Le motif est transmis au partenaire.</p>
            <textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Motif du rejet (photos, prix, référence…)"
              style={{ width: "100%", boxSizing: "border-box", padding: 10, borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".88rem" }} />
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 12 }}>
              <button className={styles.btnGhost} onClick={() => setRejectModal(null)}>Annuler</button>
              <button className={styles.btnReject} onClick={async () => { await decide(rejectModal.id, "rejected", rejectReason.trim() || undefined); setRejectModal(null); }}>Confirmer le rejet</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
