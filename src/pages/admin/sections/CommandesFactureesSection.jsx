import { useCallback, useEffect, useState } from "react";
import { FileText, XCircle } from "lucide-react";
import { BoutonActualiser } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { useCurrency } from "../../../context/CurrencyContext";

// Formules et mises en avant commandées (01/01/2027) : actives dès la commande,
// reprises sur la facture mensuelle du partenaire. Tant qu'elles ne sont pas
// facturées, l'administration peut les annuler (motif obligatoire) ; après,
// elles se traitent sur la facture (Finance › Factures).
export function CommandesFactureesSection({ headers }) {
  const { formatLiteral } = useCurrency();
  const [commandes, setCommandes] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [motifs, setMotifs] = useState({});
  const [retour, setRetour] = useState(null);
  const [encours, setEncours] = useState(null);

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      const r = await fetch("/api/subscriptions/admin/facturees", { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
      setCommandes(d.commandes || []);
    } catch (e) { setErreur(e.message); }
  }, [headers]);
  useEffect(() => { charger(); }, [charger]);

  const annuler = async (c) => {
    setEncours(c.id);
    setRetour(null);
    try {
      const r = await fetch(`/api/subscriptions/admin/commandes/${c.id}/annuler`, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ motif: motifs[c.id] || "" }),
      });
      const d = await r.json().catch(() => ({}));
      setRetour({ ok: r.ok, message: d.message || (r.ok ? "Commande annulée." : `Erreur ${r.status}`) });
      if (r.ok) charger();
    } finally { setEncours(null); }
  };

  return (
    <div className={styles.chartCard} style={{ marginBottom: 20 }} data-commandes-facturees>
      <div className={styles.uiEnteteSection}>
        <h3 className={styles.chartTitle}><FileText size={16} aria-hidden="true" /> Commandes du mois, à facturer</h3>
        <BoutonActualiser onClick={charger} />
      </div>
      <p style={{ margin: "0 0 12px", fontSize: ".83rem", color: "#64748b" }}>
        Formules et mises en avant déjà actives : leur montant sera repris sur la facture mensuelle du partenaire. Annulez ici une commande passée par erreur, tant qu'elle n'est pas facturée.
      </p>
      {erreur && <p style={{ color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
      {retour && <p role="status" style={{ fontSize: ".85rem", color: retour.ok ? "#16a34a" : "#dc2626" }}>{retour.message}</p>}
      {commandes === null ? <p style={{ color: "#64748b" }}>Chargement…</p>
        : commandes.length === 0 ? <p style={{ color: "#64748b" }}>Aucune commande à facturer.</p>
        : commandes.map((c) => (
          <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 0", borderTop: "1px solid #f1f5f9", flexWrap: "wrap" }}>
            <div style={{ fontSize: ".88rem" }}>
              <strong>{c.libelle}</strong> — {formatLiteral(c.montant || 0, c.devise || "MAD")}
              <div style={{ fontSize: ".78rem", color: "#64748b" }}>
                {[c.partenaire?.firstName, c.partenaire?.lastName].filter(Boolean).join(" ") || "Partenaire"} · {c.partenaire?.email || "—"} · {c.reference} · le {new Date(c.le).toLocaleDateString("fr-FR")}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input aria-label={`Motif d'annulation de ${c.reference}`} placeholder="Motif (obligatoire)" value={motifs[c.id] || ""}
                onChange={(e) => setMotifs((m) => ({ ...m, [c.id]: e.target.value }))}
                style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: ".85rem", minHeight: 40 }} />
              <button className={styles.btnDanger} disabled={encours === c.id || (motifs[c.id] || "").trim().length < 5} onClick={() => annuler(c)}>
                <XCircle size={16} aria-hidden="true" /> Annuler la commande
              </button>
            </div>
          </div>
        ))}
    </div>
  );
}
