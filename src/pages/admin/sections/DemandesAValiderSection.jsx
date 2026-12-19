import { CheckCircle2, ClipboardList, Clock, FileText, Globe, XCircle, Zap } from "lucide-react";
import styles from "../../AdminPanel.module.css";
import { timeAgo, BoutonActualiser } from "../shared.jsx";
import { useCurrency } from "../../../context/CurrencyContext";

// Onglet « Demandes à valider » — extrait d'AdminPanel.jsx le 2026-11-02, à l'identique :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function DemandesAValiderSection({
  adminValidateBookingReq, adminValidateDirectReq, loadPendingValidation, pendingValidationBookings, pendingValidationDirect, pendingValidationLoading,
  setDocsModal, setValidationRejectModal, setValidationRejectReason,
}) {
  // Montants de réservation dans leur devise (lot 3, 2026-12-03).
  const { fmtResa } = useCurrency();
  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <div>
          <h2 className={styles.uiTitreSection}><Clock size={16} aria-hidden="true" /> Demandes à valider</h2>
          <p className={styles.uiSousTitre}>
            Les demandes partent directement au partenaire. Cette file ne recueille que les cas que le serveur n'a pas pu transmettre seul : elle est normalement vide.
          </p>
        </div>
        <BoutonActualiser onClick={loadPendingValidation} />
      </div>

      <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "0 0 10px" }}><ClipboardList size={16} aria-hidden="true" /> Réservations / essais ({pendingValidationBookings.length})</h3>
      {pendingValidationLoading && pendingValidationBookings.length === 0 ? (
        <p style={{ color: "#94a3b8", fontSize: ".85rem" }}>Chargement…</p>
      ) : pendingValidationBookings.length === 0 ? (
        <p style={{ color: "#94a3b8", fontSize: ".85rem", marginBottom: 24 }}>Aucune demande en attente.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 28 }}>
          {pendingValidationBookings.map((b) => {
            const itemLabel = b.vehicle?.title || (b.driver ? `${b.driver.firstName} ${b.driver.lastName}` : b.activity?.title) || "—";
            return (
              <div key={b._id} style={{ border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 14, background: b.adminValidation?.fastTrack ? "#fff7ed" : "#fff", display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: ".88rem", color: "#0f1b3f" }}>
                    {b.adminValidation?.fastTrack && <span style={{ color: "#d97706" }}><Zap size={16} aria-hidden="true" /> Instantanée — </span>}
                    {b.reference} · {b.type}
                  </div>
                  <div style={{ fontSize: ".78rem", color: "#64748b", marginTop: 2 }}>
                    {b.clientInfo?.firstName} {b.clientInfo?.lastName} → {itemLabel}
                  </div>
                  <div style={{ fontSize: ".76rem", color: "#94a3b8", marginTop: 2 }}>
                    {fmtResa(b, b.montantTotal || 0)} · {timeAgo(b.createdAt)}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {/* Les documents client (pièce d'identité, permis) sont
                      joints à la réservation : c'est ICI, au moment de la
                      décision d'approbation, que l'admin en a le plus
                      besoin — ils n'étaient consultables que depuis
                      l'onglet Réservations, une fois la décision prise. */}
                  <button onClick={() => setDocsModal({ booking: b })} title="Documents client joints à la réservation"
                    style={{ background: "#eff6ff", color: "#1d4ed8", border: "1.5px solid #bfdbfe", borderRadius: 8, padding: "8px 12px", fontWeight: 700, fontSize: ".8rem", cursor: "pointer" }}>
                    <FileText size={16} aria-hidden="true" /> Documents
                  </button>
                  <button onClick={() => adminValidateBookingReq(b._id, "approved")}
                    style={{ background: "#16a34a", color: "#fff", border: "none", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: ".8rem", cursor: "pointer" }}>
                    <CheckCircle2 size={16} aria-hidden="true" /> Approuver
                  </button>
                  <button onClick={() => { setValidationRejectModal({ kind: "booking", item: b }); setValidationRejectReason(""); }}
                    style={{ background: "#fef2f2", color: "#dc2626", border: "1.5px solid #fecaca", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: ".8rem", cursor: "pointer" }}>
                    <XCircle size={16} aria-hidden="true" /> Refuser
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "0 0 10px" }}><Globe size={16} aria-hidden="true" /> Achats directs Import/Export ({pendingValidationDirect.length})</h3>
      {pendingValidationDirect.length === 0 ? (
        <p style={{ color: "#94a3b8", fontSize: ".85rem" }}>Aucun achat direct en attente.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {pendingValidationDirect.map((tx) => (
            <div key={tx._id} style={{ border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 14, background: "#fff", display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: ".88rem", color: "#0f1b3f" }}>{tx.listing?.title || "Annonce"}</div>
                <div style={{ fontSize: ".78rem", color: "#64748b", marginTop: 2 }}>
                  {tx.client?.firstName} {tx.client?.lastName} → {tx.partner?.firstName} {tx.partner?.lastName}
                </div>
                <div style={{ fontSize: ".76rem", color: "#94a3b8", marginTop: 2 }}>
                  {(tx.finalOffer?.totalAmount || 0).toLocaleString("fr-FR")} {tx.finalOffer?.currency || ""} · {timeAgo(tx.createdAt)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => adminValidateDirectReq(tx._id, "approved")}
                  style={{ background: "#16a34a", color: "#fff", border: "none", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: ".8rem", cursor: "pointer" }}>
                  <CheckCircle2 size={16} aria-hidden="true" /> Approuver
                </button>
                <button onClick={() => { setValidationRejectModal({ kind: "direct", item: tx }); setValidationRejectReason(""); }}
                  style={{ background: "#fef2f2", color: "#dc2626", border: "1.5px solid #fecaca", borderRadius: 8, padding: "8px 14px", fontWeight: 700, fontSize: ".8rem", cursor: "pointer" }}>
                  <XCircle size={16} aria-hidden="true" /> Refuser
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
