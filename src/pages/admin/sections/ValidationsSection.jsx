import { useCallback, useEffect, useState } from "react";
import styles from "../../AdminPanel.module.css";
import { CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import { BoutonActualiser } from "../shared.jsx";

// Double validation des actions sensibles (gouvernance 2026-11-30) — voir
// server/services/doubleValidation.js. Depuis le 2026-12-10 : l'admin général
// agit directement ; un admin DÉLÉGUÉ propose, un admin général valide. Un
// admin délégué ne voit que ses demandes.

const STATUTS = {
  en_attente: { label: "En attente", bg: "#fef3c7", fg: "#92400e" },
  approuvee:  { label: "Validée et exécutée", bg: "#dcfce7", fg: "#166534" },
  refusee:    { label: "Refusée", bg: "#fee2e2", fg: "#991b1b" },
  annulee:    { label: "Retirée", bg: "#f1f5f9", fg: "#475569" },
  expiree:    { label: "Expirée (72 h)", bg: "#f1f5f9", fg: "#475569" },
  echec:      { label: "Validée, exécution refusée", bg: "#fee2e2", fg: "#991b1b" },
};

const nom = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email : "—");
const quand = (d) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");

export default function ValidationsSection({ headers, showToast, isGeneralAdmin, onCount }) {
  const [data, setData] = useState({ demandes: [], enAttente: 0, moi: null });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/admin/validations", { headers });
      if (r.ok) {
        const d = await r.json();
        setData(d);
        onCount?.(d.enAttente || 0);
      }
    } catch { /* l'état vide s'affiche */ }
    setLoading(false);
  }, [headers, onCount]);

  useEffect(() => { charger(); }, [charger]);

  const agir = async (id, action) => {
    let body = {};
    if (action === "refuser") {
      const motif = window.prompt("Motif du refus (transmis au demandeur dans le journal) :", "");
      if (motif === null) return;
      body = { motif };
    }
    setBusy(id);
    try {
      const r = await fetch(`/api/admin/validations/${id}/${action}`, { method: "POST", headers, body: JSON.stringify(body) });
      const d = await r.json().catch(() => null);
      showToast(d?.message || (r.ok ? "Fait." : "Erreur"), r.ok ? "success" : "error");
      charger();
    } catch { showToast("Erreur réseau", "error"); }
    setBusy(null);
  };

  const enAttente = data.demandes.filter((d) => d.statut === "en_attente");
  const historique = data.demandes.filter((d) => d.statut !== "en_attente");

  const carte = (d) => {
    const st = STATUTS[d.statut] || STATUTS.en_attente;
    const mienne = String(d.demandeur?._id) === String(data.moi);
    return (
      <div key={d._id} style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: "12px 16px", display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        <div style={{ flex: "1 1 280px", minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: ".88rem", color: "#0f1b3f" }}>{d.resume}</div>
          <div style={{ fontSize: ".76rem", color: "#64748b", marginTop: 3 }}>
            Demandé par {nom(d.demandeur)}{mienne ? " (vous)" : ""} · {quand(d.createdAt)}
            {d.statut === "en_attente" && <> · expire le {quand(d.expireLe)}</>}
            {d.valideur && <> · décidé par {nom(d.valideur)} le {quand(d.decideLe)}</>}
            {d.motif && <> · motif : {d.motif}</>}
            {d.statut === "echec" && d.resultat?.message && <> · {d.resultat.message}</>}
          </div>
        </div>
        <span style={{ fontSize: ".74rem", fontWeight: 700, padding: "3px 10px", borderRadius: 20, background: st.bg, color: st.fg }}>{st.label}</span>
        {d.statut === "en_attente" && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {isGeneralAdmin && !mienne && (
              <>
                <button type="button" className={styles.btnPrimary} disabled={busy === d._id} onClick={() => agir(d._id, "approuver")}>
                  <CheckCircle2 size={14} aria-hidden="true" /> Valider et exécuter
                </button>
                <button type="button" className={styles.btnRefresh} disabled={busy === d._id} onClick={() => agir(d._id, "refuser")}>
                  <XCircle size={14} aria-hidden="true" /> Refuser
                </button>
              </>
            )}
            {mienne && (
              <button type="button" className={styles.btnRefresh} disabled={busy === d._id} onClick={() => agir(d._id, "annuler")}>Retirer ma demande</button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <div>
          <h2 className={styles.uiTitreSection}><ShieldCheck size={16} aria-hidden="true" /> Validations</h2>
          <p className={styles.uiSousTitre}>
            L'administrateur général agit directement. Quand un administrateur délégué fait l'une de ces quatre actions
            sensibles — modifier la grille de commissions, marquer payé un reversement de plus de 10 000 MAD, supprimer
            un compte, nommer un administrateur —, un administrateur général doit l'approuver ici. Une demande expire après 72 h.
          </p>
        </div>
        <BoutonActualiser onClick={charger} />
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "2rem", color: "#94a3b8" }}>Chargement…</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "4px 0" }}>À décider ({enAttente.length})</h3>
          {enAttente.length ? enAttente.map(carte) : (
            <div style={{ color: "#64748b", fontSize: ".84rem", padding: "10px 0" }}>Aucune demande en attente.</div>
          )}
          {historique.length > 0 && (
            <>
              <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "14px 0 4px" }}>Historique</h3>
              {historique.map(carte)}
            </>
          )}
        </div>
      )}
    </div>
  );
}
