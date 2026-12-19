// Propositions d'embauche CDD/CDI des chauffeurs — supervision admin.
//
// Toute demande passe d'abord par une validation admin : le partenaire ne la
// voit jamais avant (driverEmploymentController.adminReviewEmploymentRequest).
// Une fois transmise, la décision accepter/refuser reste au partenaire
// propriétaire du chauffeur (respondToEmploymentRequest), puis l'admin
// « traite » une demande acceptée : clauses du contrat personnalisables, PDF
// généré et transmis au partenaire.
//
// Sorti de CatalogueSection.jsx (sous-rubrique « Chauffeurs » de Véhicules) le
// 19/12/2026 : l'écran Chauffeurs est désormais le seul écran des chauffeurs.
import { useCallback, useEffect, useState } from "react";
import { Briefcase, FileText } from "lucide-react";
import { downloadAuthFile } from "../../../utils/downloadAuthFile";
import styles from "../../AdminPanel.module.css";

const STATUT = {
  pending:   { l: "En attente", c: "#d97706", bg: "#fef3c7" },
  accepted:  { l: "Acceptée",   c: "#059669", bg: "#d1fae5" },
  declined:  { l: "Refusée",    c: "#dc2626", bg: "#fee2e2" },
  cancelled: { l: "Annulée",    c: "#64748b", bg: "#f1f5f9" },
};
const REVUE = {
  pending:   { l: "À valider",       c: "#d97706", bg: "#fef3c7" },
  forwarded: { l: "Transmise",       c: "#059669", bg: "#d1fae5" },
  rejected:  { l: "Rejetée (admin)", c: "#dc2626", bg: "#fee2e2" },
};
const zoneTexte = { width: "100%", borderRadius: 8, border: "1px solid #e2e8f0", padding: ".6rem", fontSize: ".9rem", marginBottom: ".75rem", resize: "vertical", fontFamily: "inherit", boxSizing: "border-box" };
const nomChauffeur = (r) => `${r.driver?.firstName || ""} ${r.driver?.lastName || ""}`.trim();

export default function PropositionsEmbauche({ headers, token, showToast }) {
  const [liste, setListe] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [enCours, setEnCours] = useState(null);           // id en cours de décision
  const [refus, setRefus] = useState(null);               // { id, driverName }
  const [motif, setMotif] = useState("");
  const [traitement, setTraitement] = useState(null);     // { id, driverName }
  const [clauses, setClauses] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(() => {
    if (!token) return;
    setChargement(true);
    fetch("/api/driver-employment/admin/list?limit=50", { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setListe(d.requests || []); })
      .catch(() => {})
      .finally(() => setChargement(false));
  }, [token, headers]);
  useEffect(() => { charger(); }, [charger]);

  const revue = async (id, corps, succes) => {
    setEnCours(id);
    try {
      const r = await fetch(`/api/driver-employment/${id}/admin-review`, { method: "PATCH", headers, body: JSON.stringify(corps) });
      const d = await r.json().catch(() => null);
      if (r.ok) { showToast(succes); setRefus(null); setMotif(""); charger(); }
      else showToast(d?.message || "Décision refusée par le serveur.", "error");
    } catch { showToast("Erreur réseau.", "error"); }
    setEnCours(null);
  };

  const traiter = async () => {
    setEnvoi(true);
    try {
      const r = await fetch(`/api/driver-employment/${traitement.id}/process`, { method: "PATCH", headers, body: JSON.stringify({ contractConditions: clauses }) });
      const d = await r.json().catch(() => null);
      if (r.ok) { showToast("Contrat généré et envoyé au partenaire."); setTraitement(null); charger(); }
      else showToast(d?.message || "Erreur lors du traitement.", "error");
    } catch { showToast("Erreur réseau.", "error"); }
    setEnvoi(false);
  };

  const aValider = liste.filter((r) => (r.adminReview?.status || "pending") === "pending").length;

  return (
    <div className={styles.chartCard} style={{ marginTop: "1.5rem" }}>
      <h3 className={styles.chartTitle}>
        <Briefcase size={16} aria-hidden="true" /> Propositions d'embauche CDD/CDI ({liste.length})
        {aValider > 0 && <span style={{ marginLeft: 8, fontSize: ".75rem", fontWeight: 700, color: "#d97706", background: "#fef3c7", padding: "2px 8px", borderRadius: 999 }}>{aValider} à valider</span>}
      </h3>
      {chargement ? <p style={{ color: "#94a3b8" }}>Chargement…</p> : liste.length === 0 ? (
        <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Aucune proposition d'embauche.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Chauffeur</th><th>Employeur</th><th>Contrat</th><th>Salaire</th><th>Validation admin</th><th>Statut</th><th>Soumise le</th><th>Traitement</th></tr>
            </thead>
            <tbody>
              {liste.map((r) => {
                const sc = STATUT[r.status] || STATUT.pending;
                const rv = REVUE[r.adminReview?.status || "pending"];
                return (
                  <tr key={r._id} className={styles.tr}>
                    <td style={{ fontSize: ".82rem" }}>{nomChauffeur(r) || "—"}</td>
                    <td style={{ fontSize: ".82rem" }}>{r.employer?.firstName} {r.employer?.lastName}<div style={{ fontSize: ".73rem", color: "#94a3b8" }}>{r.employer?.email}</div></td>
                    <td><span className={styles.badge} style={{ color: "#64748b", background: "#f1f5f9" }}>{r.contractType?.toUpperCase()}</span></td>
                    <td style={{ fontSize: ".85rem", fontWeight: 700 }}>{Number(r.proposedSalary).toLocaleString("fr-FR")} {r.currency}</td>
                    <td>
                      <span className={styles.badge} style={{ color: rv.c, background: rv.bg }}>{rv.l}</span>
                      {(r.adminReview?.status || "pending") === "pending" && (
                        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                          <button className={styles.btnApprove} style={{ fontSize: ".72rem", padding: "3px 8px" }} disabled={enCours === r._id}
                            onClick={() => revue(r._id, { action: "forward" }, "Demande transmise au partenaire.")}>
                            {enCours === r._id ? "…" : "Transmettre"}
                          </button>
                          <button className={styles.btnDanger} style={{ fontSize: ".72rem", padding: "3px 8px" }} disabled={enCours === r._id}
                            onClick={() => { setRefus({ id: r._id, driverName: nomChauffeur(r) }); setMotif(""); }}>
                            ✕ Rejeter
                          </button>
                        </div>
                      )}
                    </td>
                    <td><span className={styles.badge} style={{ color: sc.c, background: sc.bg }}>{sc.l}</span></td>
                    <td style={{ fontSize: ".78rem", color: "#94a3b8" }}>{r.createdAt ? new Date(r.createdAt).toLocaleDateString("fr-FR") : "—"}</td>
                    <td>
                      {r.status === "accepted" && !r.contractSentAt && (
                        <button className={styles.btnApprove} style={{ fontSize: ".75rem", padding: "4px 10px" }}
                          onClick={() => { setTraitement({ id: r._id, driverName: nomChauffeur(r) }); setClauses(r.contractConditions || ""); }}>
                          <FileText size={16} aria-hidden="true" /> Traiter
                        </button>
                      )}
                      {r.contractSentAt && (
                        <button type="button" onClick={async () => {
                          const res = await downloadAuthFile(`/api/driver-employment/${r._id}/contract-pdf`, `contrat-emploi-${r._id}.pdf`, token);
                          if (!res.ok) showToast(res.message, "error");
                        }} style={{ color: "#2563eb", fontSize: ".78rem", background: "none", border: "none", cursor: "pointer", padding: 0 }}>✓ Envoyé — voir PDF</button>
                      )}
                      {r.status !== "accepted" && !r.contractSentAt && <span style={{ color: "#94a3b8", fontSize: ".78rem" }}>—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {refus && (
        <div className={styles.overlay} onClick={() => setRefus(null)}>
          <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()}>
            <p className={styles.confirmMsg}>Motif du rejet — proposition pour « {refus.driverName} »</p>
            <textarea style={zoneTexte} rows={3} placeholder="Ex : salaire proposé trop bas, conditions non conformes…" value={motif} onChange={(e) => setMotif(e.target.value)} />
            <div className={styles.confirmActions}>
              <button className={styles.btnDanger} disabled={enCours === refus.id} onClick={() => revue(refus.id, { action: "reject", reason: motif }, "Demande rejetée.")}>
                {enCours === refus.id ? "…" : "Rejeter"}
              </button>
              <button className={styles.btnGhost} onClick={() => setRefus(null)}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {traitement && (
        <div className={styles.overlay} onClick={() => setTraitement(null)}>
          <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()} style={{ width: "min(560px, 92vw)" }}>
            <p className={styles.confirmMsg}><FileText size={16} aria-hidden="true" /> Traiter le contrat de {traitement.driverName}</p>
            <p style={{ fontSize: ".82rem", color: "#64748b", marginBottom: 10 }}>
              Personnalisez les clauses du contrat si besoin — le texte par défaut s'applique si laissé vide. Le PDF sera
              généré et le partenaire propriétaire du chauffeur sera notifié automatiquement.
            </p>
            <textarea style={{ ...zoneTexte, minHeight: 180, fontSize: ".85rem" }} placeholder="Laisser vide pour utiliser les clauses standard…" value={clauses} onChange={(e) => setClauses(e.target.value)} />
            <div className={styles.confirmActions}>
              <button className={styles.btnPrimary} onClick={traiter} disabled={envoi}>{envoi ? "…" : "Générer et envoyer"}</button>
              <button className={styles.btnGhost} onClick={() => setTraitement(null)}>Annuler</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
