import { Badge, MOIS, StatCard, BoutonActualiser } from "../shared.jsx";
import { downloadAuthFile } from "../../../utils/downloadAuthFile";
import styles from "../../AdminPanel.module.css";
import { useState } from "react";
import { Building2, CheckCircle2, FileText, Receipt, Wrench, Download, Banknote, Clock, Hourglass } from "lucide-react";
import { FormulaireRapprochement } from "./RapprochementSection.jsx";
import { useCurrency } from "../../../context/CurrencyContext";

const STATUTS = {
  pending: { l: "À payer", c: "#d97706", bg: "#fef3c7" },
  partially_paid: { l: "Partiellement réglée", c: "#d97706", bg: "#fef3c7" },
  overdue: { l: "En retard", c: "#dc2626", bg: "#fef2f2" },
  paid: { l: "Payée", c: "#10b981", bg: "#dcfce7" },
  disputed: { l: "Contestée", c: "#1e3a6e", bg: "#eef1f8" },
  cancelled: { l: "Annulée", c: "#64748b", bg: "#f1f5f9" },
};

// Actions sur une facture non soldée (référentiel financier v1.0) : enregistrer
// un règlement constaté sur le relevé (référence ou preuve, source), contester,
// rouvrir, annuler — motif obligatoire pour ces trois derniers.
function ActionsFacture({ inv, headers, showToast, onFait }) {
  // Facture dans la devise des réservations du partenaire (lot 3, 2026-12-03).
  const { fmtResa } = useCurrency();
  const [ouvert, setOuvert] = useState(null);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const reste = Math.max(Math.round(((inv.totalCommission || 0) - (inv.montantRegle || 0)) * 100) / 100, 0);
  const appeler = async (url, method, body) => {
    setEnvoi(true);
    try {
      const r = await fetch(url, { method, headers, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { showToast(d.message || "Enregistré."); setOuvert(null); setMotif(""); onFait(); }
      else showToast(d.message || "Refusé.", "error");
    } catch { showToast("Erreur réseau", "error"); }
    finally { setEnvoi(false); }
  };
  const statut = (s) => (motif.trim().length < 5 ? showToast("Motif obligatoire (5 caractères au moins).", "error") : appeler(`/api/invoices/${inv._id}/statut`, "PATCH", { statut: s, motif: motif.trim() }));
  return (
    <div style={{ display: "grid", gap: 6, minWidth: 200 }}>
      {inv.montantRegle > 0 && <span style={{ fontSize: ".75rem", color: "#64748b" }}>Réglé : {fmtResa(inv, inv.montantRegle)} · reste {fmtResa(inv, reste)}</span>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {inv.status !== "disputed" && (
          <button className={styles.btnApprove} style={{ fontSize: ".78rem", padding: "5px 12px", minHeight: 36 }} onClick={() => setOuvert(ouvert === "reglement" ? null : "reglement")}>
            <CheckCircle2 size={16} aria-hidden="true" /> Enregistrer un règlement
          </button>
        )}
        <button className={styles.btnGhost} style={{ fontSize: ".78rem", padding: "5px 12px", minHeight: 36 }} onClick={() => setOuvert(ouvert === "statut" ? null : "statut")}>
          {inv.status === "disputed" ? "Rouvrir / annuler" : "Contester / annuler"}
        </button>
      </div>
      {ouvert === "reglement" && (
        <FormulaireRapprochement montantInitial={reste} deviseInitiale={inv.devise || "USD"} deviseDue={inv.devise || "USD"} envoi={envoi} libelleBouton="Enregistrer le règlement reçu"
          onValider={(saisie) => appeler("/api/reglements/admin/saisir", "POST", { cible: { type: "facture_commission", id: inv._id }, ...saisie })} />
      )}
      {ouvert === "statut" && (
        <div style={{ display: "grid", gap: 6 }}>
          <input type="text" maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Motif (obligatoire, lu par le partenaire)" style={{ border: "1.5px solid #e2e8f0", borderRadius: 7, padding: "8px 10px", fontSize: ".82rem", minHeight: 40 }} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {inv.status === "disputed"
              ? <button className={styles.btnGhost} disabled={envoi} onClick={() => statut("reouverte")} style={{ minHeight: 36 }}>Rouvrir</button>
              : <button className={styles.btnGhost} disabled={envoi} onClick={() => statut("disputed")} style={{ minHeight: 36 }}>Contester</button>}
            {!(inv.montantRegle > 0) && <button className={styles.btnReject} disabled={envoi} onClick={() => statut("cancelled")} style={{ minHeight: 36 }}>Annuler la facture</button>}
          </div>
        </div>
      )}
    </div>
  );
}

// Onglet « Factures » — extrait d'AdminPanel.jsx le 2026-11-02, à l'identique :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function FacturesSection({
  generateForm, generating, headers, invoiceLoading, invoices,
  invoicesStats, loadInvoices, loadServiceInvoicesAdmin, serviceInvoicesAdmin, serviceInvoicesAdminLoading, setGenerateForm,
  setGenerating, showToast, token,
}) {
  const { fmtResa, fmtParDevise } = useCurrency();
  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <h2 className={styles.uiTitre}>
          <FileText size={16} aria-hidden="true" /> Gestion des factures partenaires
        </h2>
        <BoutonActualiser onClick={loadInvoices} />
      </div>

      {/* Génération facture */}
      <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
        <h3 className={styles.chartTitle}><Wrench size={16} aria-hidden="true" /> Générer les factures du mois</h3>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#64748b", marginBottom: 4 }}>Mois</label>
            <select
              value={generateForm.month}
              onChange={(e) => setGenerateForm((p) => ({ ...p, month: Number(e.target.value) }))}
              style={{ border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "7px 12px", fontSize: "0.85rem" }}
            >
              {MOIS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#64748b", marginBottom: 4 }}>Année</label>
            <input
              type="number"
              value={generateForm.year}
              onChange={(e) => setGenerateForm((p) => ({ ...p, year: Number(e.target.value) }))}
              style={{ border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "7px 12px", width: 100, fontSize: "0.85rem" }}
            />
          </div>
          <button
            className={styles.btnPrimary}
            disabled={generating}
            onClick={async () => {
              setGenerating(true);
              try {
                const r = await fetch("/api/invoices/generate-all", {
                  method: "POST", headers,
                  body: JSON.stringify(generateForm),
                });
                const d = await r.json();
                if (r.ok) {
                  showToast(`${d.generated} facture(s) générée(s)`);
                  loadInvoices();
                } else {
                  showToast(d.message || "Erreur", "error");
                }
              } catch { showToast("Erreur réseau", "error"); }
              setGenerating(false);
            }}
          >
            {generating ? "Génération…" : "Générer toutes les factures"}
          </button>
        </div>
      </div>

      {/* KPIs factures */}
      {invoicesStats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px,1fr))", gap: 14, marginBottom: "1.5rem" }}>
          <StatCard icon={<FileText size={20} aria-hidden="true" />} label="Total factures" value={invoices.length} color="#1e3a6e" />
          <StatCard icon={<Clock size={20} aria-hidden="true" />} label="Non soldées" value={invoices.filter(i => ["pending", "partially_paid", "overdue"].includes(i.status)).length} color="#f59e0b" />
          <StatCard icon={<CheckCircle2 size={20} aria-hidden="true" />} label="Payées" value={invoices.filter(i => i.status === "paid").length} color="#10b981" />
          <StatCard icon={<Banknote size={20} aria-hidden="true" />} label="Encaissé (confirmé)" value={fmtParDevise(invoicesStats.parDevise, (e) => e.paye)} color="#10b981" />
          <StatCard icon={<Hourglass size={20} aria-hidden="true" />} label="Reste à encaisser" value={fmtParDevise(invoicesStats.parDevise, (e) => e.reste)} color="#f59e0b" />
        </div>
      )}

      {invoiceLoading ? (
        <div className={styles.loadingBox}><div className={styles.spinner} /><p>Chargement…</p></div>
      ) : invoices.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2rem", color: "#94a3b8" }}>
          <div className={styles.uiVideIcone}><FileText size={16} aria-hidden="true" /></div>
          <p>Aucune facture générée pour le moment.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Référence</th>
                <th>Partenaire</th>
                <th>Période</th>
                <th>Transactions</th>
                <th>Total commission</th>
                <th>Statut</th>
                <th>Échéance</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const st = STATUTS[inv.status] || STATUTS.pending;
                const isOverdue = inv.status === "overdue";
                return (
                  <tr key={inv._id}>
                    <td style={{ fontWeight: 800, fontFamily: "monospace", fontSize: "0.83rem" }}>{inv.reference}</td>
                    <td style={{ fontSize: "0.85rem" }}>
                      <div style={{ fontWeight: 700 }}>{inv.partner?.firstName} {inv.partner?.lastName}</div>
                      <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{inv.partner?.email}</div>
                      {/* Un partenaire multi-entités reçoit une facture par entité (voir
                          Invoice.businessId) — sans ce libellé, deux factures du même mois
                          pour le même partenaire seraient indiscernables dans ce tableau. */}
                      {inv.businessId?.companyName && (
                        <div style={{ fontSize: "0.72rem", color: "#33508f", fontWeight: 600 }}><Building2 size={16} aria-hidden="true" /> {inv.businessId.companyName}</div>
                      )}
                    </td>
                    <td style={{ fontSize: "0.85rem" }}>
                      {MOIS[(inv.month || 1) - 1]} {inv.year}
                    </td>
                    <td style={{ textAlign: "center" }}>{(inv.lines || []).length}</td>
                    <td style={{ fontWeight: 800, color: "#0f1b3f" }}>
                      {fmtResa(inv, inv.totalCommission || 0)}
                    </td>
                    <td>
                      <Badge label={st.l} color={st.c} bg={st.bg} />
                    </td>
                    <td style={{ fontSize: "0.83rem", color: isOverdue ? "#dc2626" : "#64748b" }}>
                      {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString("fr-FR") : "—"}
                    </td>
                    <td>
                      {!["paid", "cancelled"].includes(inv.status) && (
                        <ActionsFacture inv={inv} headers={headers} showToast={showToast} onFait={loadInvoices} />
                      )}
                      {inv.status === "paid" && <span style={{ color: "#10b981", fontSize: "0.82rem", fontWeight: 600 }}>
                        Payée le {inv.paidAt ? new Date(inv.paidAt).toLocaleDateString("fr-FR") : "—"}
                      </span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Factures de PRESTATION — une par commande terminée, envoyée au
          partenaire (voir issueServiceInvoice, distinct des factures de
          commission ci-dessus) */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "2rem 0 1rem", flexWrap: "wrap", gap: 12 }}>
        <h2 className={styles.uiTitre}>
          <Receipt size={16} aria-hidden="true" /> Récapitulatifs de prestation ({serviceInvoicesAdmin.length})
        </h2>
        <BoutonActualiser onClick={loadServiceInvoicesAdmin} />
      </div>
      {serviceInvoicesAdminLoading ? <p style={{ color: "#94a3b8" }}>Chargement…</p> : serviceInvoicesAdmin.length === 0 ? (
        <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucun récapitulatif de prestation émis.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Référence</th><th>Partenaire</th><th>Commande</th><th>Paiement</th><th>Commission due</th><th>Émis le</th><th>PDF</th></tr>
            </thead>
            <tbody>
              {serviceInvoicesAdmin.map((inv) => (
                <tr key={inv._id}>
                  <td style={{ fontWeight: 800, fontFamily: "monospace", fontSize: "0.8rem" }}>{inv.reference}</td>
                  <td style={{ fontSize: "0.85rem" }}>
                    <div style={{ fontWeight: 700 }}>{inv.partner?.firstName} {inv.partner?.lastName}</div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{inv.partner?.email}</div>
                  </td>
                  <td style={{ fontSize: "0.83rem" }}>{inv.bookingReference}</td>
                  <td style={{ fontSize: "0.83rem" }}>{inv.paymentMethod || "—"}</td>
                  <td style={{ fontWeight: 800, color: "#0f1b3f" }}>{fmtResa({ devise: inv.currency }, inv.commissionAmount || 0)}</td>
                  <td style={{ fontSize: "0.8rem", color: "#64748b" }}>{inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("fr-FR") : "—"}</td>
                  <td>
                    <button type="button" onClick={async () => {
                        const r = await downloadAuthFile(`/api/service-invoices/${inv._id}/pdf`, `recapitulatif-${inv.reference || inv._id}.pdf`, token);
                        if (!r.ok) showToast(r.message, "error");
                      }} style={{ color: "#2563eb", fontSize: "0.82rem", background: "none", border: "none", cursor: "pointer", padding: 0 }}><Download size={16} aria-hidden="true" /> Voir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
