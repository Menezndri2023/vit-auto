// Remboursements proposés à l'annulation (paiement, lot 7 — 2026-11-28).
// L'annulation ne rembourse jamais d'elle-même : elle CALCULE une proposition
// d'après la politique acceptée par le client (Booking.remboursementPropose).
// Ici, l'équipe finance décide : exécuter (montant proposé ou corrigé), ou
// classer sans remboursement avec un motif. Sources :
//   GET  /api/payments/admin/remboursements-proposes?etat=a_decider|decides
//   POST /api/payments/booking/:id/refund          { montant, reason, preuve }
//   POST /api/payments/booking/:id/refund/classer  { motif }
import { useCallback, useEffect, useState } from "react";
import { Undo2 } from "lucide-react";
import styles from "../../AdminPanel.module.css";
import { fmtDate } from "../shared.jsx";

const CAS_LIBELLES = {
  client: "Annulé par le client",
  partenaire: "Annulé par le partenaire",
  vitauto: "Annulé par VIT AUTO",
  indisponibilite: "Service devenu indisponible",
  prestation_commencee: "Prestation commencée",
  solde_impaye: "Solde non réglé",
};
const usd = (n) => `${Number(n || 0).toLocaleString("fr-FR")} USD`;
const champ = { border: "1.5px solid #e2e8f0", borderRadius: 7, padding: "8px 10px", fontSize: ".85rem", minHeight: 40, boxSizing: "border-box" };

function Decision({ b, headers, onFait }) {
  const p = b.remboursementPropose || {};
  const dejaFait = Number(p.montantExecute || 0);
  const restant = Math.max(Math.round((Number(p.regle || 0) - dejaFait) * 100) / 100, 0);
  const [montant, setMontant] = useState(p.montant != null ? String(Math.max(Math.min(p.montant - dejaFait, restant), 0)) : "");
  const [motif, setMotif] = useState("");
  const [reference, setReference] = useState("");
  const [preuveRequise, setPreuveRequise] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);

  const appeler = async (url, body) => {
    setEnvoi(true); setRetour(null);
    try {
      const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (d.code === "PREUVE_REQUISE") setPreuveRequise(true);
        setRetour({ erreur: true, texte: d.message || `Refusé (HTTP ${r.status}).` });
        return;
      }
      setRetour({ texte: d.message || "Décision enregistrée." });
      onFait();
    } catch { setRetour({ erreur: true, texte: "Erreur réseau : rien n'a été enregistré." }); }
    finally { setEnvoi(false); }
  };

  const rembourser = () => {
    const m = Number(montant);
    if (!(m > 0)) { setRetour({ erreur: true, texte: "Indiquez un montant supérieur à zéro, ou classez sans remboursement." }); return; }
    if (m > restant) { setRetour({ erreur: true, texte: `Au plus ${usd(restant)} restent remboursables.` }); return; }
    appeler(`/api/payments/booking/${b._id}/refund`, {
      montant: m, reason: motif.trim() || undefined,
      ...(reference.trim() ? { preuve: { reference: reference.trim() } } : {}),
    });
  };
  const classer = () => {
    if (motif.trim().length < 5) { setRetour({ erreur: true, texte: "Le motif est obligatoire pour classer sans remboursement." }); return; }
    appeler(`/api/payments/booking/${b._id}/refund/classer`, { motif: motif.trim() });
  };

  return (
    <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ fontSize: ".78rem", color: "#475569" }}>
          Montant à rembourser (USD)
          <input type="number" min="0" step="0.01" max={restant} value={montant} onChange={(e) => setMontant(e.target.value)} style={{ ...champ, display: "block", width: 140 }} />
        </label>
        <label style={{ fontSize: ".78rem", color: "#475569", flex: "1 1 220px" }}>
          Motif de la décision
          <input type="text" maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Obligatoire pour classer sans remboursement" style={{ ...champ, display: "block", width: "100%" }} />
        </label>
        {preuveRequise && (
          <label style={{ fontSize: ".78rem", color: "#475569", flex: "1 1 200px" }}>
            Référence du remboursement effectué
            <input type="text" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Virement, reçu mobile money…" style={{ ...champ, display: "block", width: "100%" }} />
          </label>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className={styles.btnApprove} disabled={envoi} onClick={rembourser} style={{ minHeight: 44 }}>{envoi ? "…" : "Rembourser"}</button>
        <button className={styles.btnGhost} disabled={envoi} onClick={classer} style={{ minHeight: 44 }}>Classer sans remboursement</button>
      </div>
      {retour && <p role="status" style={{ margin: 0, fontSize: ".8rem", color: retour.erreur ? "#dc2626" : "#059669" }}>{retour.texte}</p>}
    </div>
  );
}

export function RemboursementsSection({ headers }) {
  const [etat, setEtat] = useState("a_decider");
  const [liste, setListe] = useState([]);
  const [erreur, setErreur] = useState(null);
  const [chargement, setChargement] = useState(true);

  const charger = useCallback(async () => {
    setChargement(true); setErreur(null);
    try {
      const r = await fetch(`/api/payments/admin/remboursements-proposes?etat=${etat}`, { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
      setListe(d.remboursements || []);
    } catch (e) { setErreur(e.message); } finally { setChargement(false); }
  }, [headers, etat]);
  useEffect(() => { charger(); }, [charger]);

  return (
    <div style={{ marginBottom: "2.5rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 className={styles.uiTitre}><Undo2 size={16} aria-hidden="true" /> Remboursements après annulation{etat === "a_decider" && !chargement ? ` (${liste.length} à décider)` : ""}</h2>
          <p style={{ margin: 0, fontSize: ".82rem", color: "#64748b" }}>
            Rien n'est remboursé automatiquement : la proposition suit la politique d'annulation acceptée par le client. Montants en USD (unité interne), convertis au taux de l'encaissement lors du remboursement.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <select value={etat} onChange={(e) => setEtat(e.target.value)} aria-label="État des remboursements" style={{ ...champ, minHeight: 36 }}>
            <option value="a_decider">À décider</option>
            <option value="decides">Décidés</option>
          </select>
          <button className={styles.btnRefresh} onClick={charger}>↻ Actualiser</button>
        </div>
      </div>

      {erreur && <p style={{ color: "#dc2626" }}>Liste indisponible : {erreur}</p>}
      {chargement ? <p style={{ color: "#64748b" }}>Chargement…</p> : liste.length === 0 ? (
        <p style={{ color: "#64748b", fontSize: ".88rem" }}>{etat === "a_decider" ? "Aucun remboursement en attente de décision." : "Aucune décision enregistrée."}</p>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {liste.map((b) => {
            const p = b.remboursementPropose || {};
            const client = b.client ? `${b.client.firstName || ""} ${b.client.lastName || ""}`.trim() : "—";
            return (
              <div key={b._id} className={styles.chartCard} style={{ margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ fontWeight: 800, color: "#0f172a" }}>{b.reference || b._id} · {b.type} · {client}</div>
                  <div style={{ fontSize: ".78rem", color: "#64748b" }}>Annulée le {fmtDate(b.cancelledAt)} — {CAS_LIBELLES[p.cas] || p.cas || "—"}</div>
                </div>
                <div style={{ fontSize: ".84rem", color: "#334155", marginTop: 6, display: "grid", gap: 2 }}>
                  <div>Réglé en ligne : <strong>{usd(p.regle)}</strong>{Number(p.montantExecute) > 0 && !p.decision ? ` — déjà remboursé : ${usd(p.montantExecute)} (exécution interrompue)` : ""}</div>
                  <div>
                    Proposition : {p.aDecider || p.montant == null
                      ? <strong style={{ color: "#b45309" }}>à décider par l'équipe</strong>
                      : <strong>{usd(p.montant)}{p.pct != null ? ` (${p.pct} %)` : ""}</strong>}
                  </div>
                  {p.explication && <div style={{ color: "#64748b", fontSize: ".8rem" }}>{p.explication}</div>}
                  {b.cancelReason && <div style={{ color: "#64748b", fontSize: ".8rem" }}>Motif d'annulation : {b.cancelReason}</div>}
                </div>
                {etat === "a_decider"
                  ? <Decision b={b} headers={headers} onFait={charger} />
                  : (
                    <div style={{ fontSize: ".82rem", marginTop: 8, color: p.decision === "aucun" ? "#64748b" : "#059669", fontWeight: 700 }}>
                      {p.decision === "aucun" ? "Classé sans remboursement" : `Remboursé : ${usd(p.montantExecute)}`} le {fmtDate(p.executeLe)}
                      {p.decidePar ? ` par ${`${p.decidePar.firstName || ""} ${p.decidePar.lastName || ""}`.trim()}` : ""}
                      {p.motifDecision && <span style={{ fontWeight: 500, color: "#64748b" }}> — {p.motifDecision}</span>}
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
