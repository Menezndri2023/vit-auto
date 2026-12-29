import { useCallback, useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import styles from "../../AdminPanel.module.css";

// Journal de sécurité (2026-12-29) — tentatives d'intrusion des 7 derniers
// jours : force brute, codes 2FA faux, jetons volés réutilisés, injections
// bloquées, notifications de paiement suspectes, connexions administrateur
// depuis une nouvelle adresse. Lecture seule (GET /api/admin/maintenance/securite).
const quand = (d) => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export function JournalSecurite({ headers }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");

  const charger = useCallback(async () => {
    setErreur("");
    try {
      const r = await fetch("/api/admin/maintenance/securite", { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `Erreur ${r.status}`);
      setDonnees(d);
    } catch (e) {
      setErreur(e.message || "Journal de sécurité indisponible.");
    }
  }, [headers]);

  useEffect(() => { charger(); }, [charger]);

  return (
    <div className={styles.chartCard} style={{ marginTop: 20 }} data-testid="journal-securite">
      <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#0f1b3f", margin: "0 0 4px" }}><ShieldAlert size={16} aria-hidden="true" /> Sécurité — 7 derniers jours</h3>
      {erreur && <p style={{ color: "#b91c1c", fontSize: ".82rem", margin: 0 }}>Journal de sécurité indisponible : {erreur}</p>}
      {!erreur && !donnees && <p style={{ color: "#64748b", fontSize: ".82rem", margin: 0 }}>Chargement…</p>}
      {donnees && (
        <>
          <p style={{ fontSize: ".8rem", color: donnees.total ? "#b45309" : "#64748b", margin: "0 0 12px", fontWeight: donnees.total ? 700 : 400 }}>
            {donnees.total
              ? `${donnees.total} évènement${donnees.total > 1 ? "s" : ""} de sécurité. Les attaques visant un compte administrateur vous sont signalées immédiatement (application et e-mail).`
              : "Aucune tentative d'intrusion détectée."}
          </p>
          {donnees.parType.length > 0 && (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Évènement</th><th>Nombre</th><th>Dernier</th></tr></thead>
                <tbody>
                  {donnees.parType.map((t) => (
                    <tr key={t.type} className={styles.tr}>
                      <td style={{ fontSize: ".84rem", fontWeight: 600 }}>{t.libelle}</td>
                      <td style={{ fontWeight: 700 }}>{t.nombre}</td>
                      <td style={{ fontSize: ".8rem", color: "#475569" }}>{quand(t.dernier)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {donnees.derniers.length > 0 && (
            <details style={{ marginTop: 12 }}>
              <summary style={{ cursor: "pointer", fontSize: ".82rem", fontWeight: 600 }}>Détail des {donnees.derniers.length} derniers évènements</summary>
              <div className={styles.tableWrap} style={{ marginTop: 8 }}>
                <table className={styles.table}>
                  <thead><tr><th>Quand</th><th>Évènement</th><th>Compte visé</th><th>Adresse</th></tr></thead>
                  <tbody>
                    {donnees.derniers.map((e, i) => (
                      <tr key={i} className={styles.tr}>
                        <td style={{ fontSize: ".78rem", whiteSpace: "nowrap" }}>{quand(e.le)}</td>
                        <td style={{ fontSize: ".8rem" }}>{e.libelle}</td>
                        <td style={{ fontSize: ".78rem", overflowWrap: "anywhere" }}>{e.compte ? `${e.compte}${e.role === "admin" ? " (administrateur)" : ""}` : "—"}</td>
                        <td style={{ fontSize: ".78rem", fontFamily: "monospace" }}>{e.ip || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
