import { useCallback, useEffect, useState } from "react";
import { useCurrency } from "../../../context/CurrencyContext";
import { ShieldAlert } from "lucide-react";

// Contrôle VIT AUTO (2026-11-29) — santé commerciale des partenaires.
//   GET  /api/controle/sante
//   POST /api/controle/partenaires/:id/suspension { active, motif }
// Classement par risque : réservations non clôturées, clôtures par défaut,
// annulations après échange, coordonnées masquées, factures en retard.
// La suspension des nouvelles réservations est TOUJOURS une décision de
// l'administration (jamais automatique) ; les annonces restent visibles.
const cellule = { padding: "8px 10px", borderBottom: "1px solid #eef2f7", fontSize: ".82rem", textAlign: "center" };

export default function SanteCommercialeSection({ headers: entetes = {} }) {
  const { fmt } = useCurrency();
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [motifs, setMotifs] = useState({});
  const [retour, setRetour] = useState(null);
  const headers = { ...entetes, "Content-Type": "application/json" };

  const charger = useCallback(async () => {
    try {
      const r = await fetch("/api/controle/sante", { headers: entetes });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `HTTP ${r.status}`);
      setLignes(d.partenaires || []);
    } catch (e) { setErreur(e.message); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entetes.Authorization]);
  useEffect(() => { charger(); }, [charger]);

  const basculer = async (l, active) => {
    const r = await fetch(`/api/controle/partenaires/${l.partenaire}/suspension`, { method: "POST", headers, body: JSON.stringify({ active, motif: motifs[l.partenaire] || "" }) });
    const d = await r.json().catch(() => ({}));
    setRetour({ ok: r.ok, texte: d.message || (r.ok ? "Enregistré." : "Refusé.") });
    if (r.ok) charger();
  };

  return (
    <section style={{ marginTop: 28 }}>
      <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><ShieldAlert size={18} aria-hidden="true" /> Santé commerciale des partenaires</h3>
      <p style={{ color: "#64748b", fontSize: ".85rem", margin: "4px 0 12px" }}>
        Contrôle VIT AUTO : services non clôturés, clôtures par défaut (client « oui », partenaire muet), validations automatiques, annulations après échange (signal de contournement), coordonnées masquées dans la messagerie, factures en retard, preuves de remise. Classé par risque.
      </p>
      {erreur && <p style={{ color: "#b91c1c" }}>Tableau indisponible : {erreur}</p>}
      {retour && <p role="status" style={{ color: retour.ok ? "#047857" : "#b91c1c" }}>{retour.texte}</p>}
      {!lignes ? <p style={{ color: "#64748b" }}>Chargement…</p> : lignes.length === 0 ? <p style={{ color: "#64748b" }}>Aucun signal pour l'instant.</p> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
            <thead>
              <tr style={{ background: "#f8fafc" }}>
                {["Partenaire", "Non clôturés", "En validation", "Clôtures par défaut", "Validations auto.", "Annulations après échange", "Coordonnées masquées", "Clients attribués", "Factures en retard", "Remises prouvées", "Action"].map((h) => <th key={h} style={{ ...cellule, fontWeight: 700, color: "#334155" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.partenaire} style={{ background: l.suspendu ? "#fef2f2" : undefined }}>
                  <td style={{ ...cellule, textAlign: "left", fontWeight: 700 }}>{l.nom}{l.suspendu && <div style={{ fontWeight: 500, color: "#b91c1c" }}>Suspendu : {l.motifSuspension}</div>}</td>
                  <td style={cellule}>{l.nonCloturees}</td>
                  <td style={cellule}>{l.enValidation}</td>
                  <td style={cellule}>{l.cloturesDefaut}</td>
                  <td style={cellule}>{l.validationsAuto}</td>
                  <td style={cellule}>{l.annulationsApresEchange}</td>
                  <td style={cellule}>{l.coordonneesMasquees}</td>
                  <td style={cellule}>{l.clientsAttribues}</td>
                  <td style={cellule}>{l.facturesEnRetard ? `${l.facturesEnRetard} (${fmt(l.montantEnRetard)})` : 0}</td>
                  <td style={cellule}>{l.servicesTermines ? `${l.servicesProuves}/${l.servicesTermines}` : "—"}</td>
                  <td style={{ ...cellule, minWidth: 220 }}>
                    {l.suspendu ? (
                      <button type="button" onClick={() => basculer(l, false)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", background: "#fff", cursor: "pointer", fontWeight: 600 }}>Rétablir les réservations</button>
                    ) : (
                      <div style={{ display: "grid", gap: 4 }}>
                        <input aria-label={`Motif de suspension pour ${l.nom}`} placeholder="Motif (ex. facture impayée)" value={motifs[l.partenaire] || ""} onChange={(e) => setMotifs((m) => ({ ...m, [l.partenaire]: e.target.value }))}
                          style={{ height: 36, borderRadius: 8, border: "1.5px solid #e2e8f0", padding: "0 8px", fontSize: ".8rem" }} />
                        <button type="button" onClick={() => basculer(l, true)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 8, border: "none", background: "#b91c1c", color: "#fff", cursor: "pointer", fontWeight: 600 }}>Suspendre les nouvelles réservations</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
