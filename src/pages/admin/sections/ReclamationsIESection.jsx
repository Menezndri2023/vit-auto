import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "../shared.jsx";
import LitigesTransaction from "../../../components/LitigesConditions/LitigesTransaction";
import { texteEcheance } from "../../../utils/echeanceLitige";

// ═══════════════════════════════════════════════════════════════════════════
// Liste unique des litiges (2026-10-31 ; réservations et logistique le
// 2026-11-01 ; liste unique le 2026-12-19)
// ═══════════════════════════════════════════════════════════════════════════
// Une réclamation ne modifie pas le statut de la transaction. Import/Export :
// on l'instruit depuis la page de la transaction. Réservation et logistique :
// le dossier (pièces, échanges, transitions) s'ouvre ici même ; une
// réservation se tranche avec « Trancher » (fenêtre de décision du panneau).
// Avant le 19/12, l'ancien tableau des réservations « disputed » montrait le
// même litige une seconde fois, et ses compteurs ignoraient l'import-export.

const MOTIFS_LITIGE = {
  non_recu: "Non reçue", endommage: "Endommagée", non_conforme: "Non conforme", quantite_incorrecte: "Quantité incorrecte",
  documents_manquants: "Documents manquants", retard_important: "Retard important", paiement_conteste: "Paiement contesté", autre: "Autre",
};
const ETATS_LITIGE = { opened: "Ouverte", evidence_requested: "Pièces demandées", under_review: "En examen", resolved: "Décision rendue", rejected: "Rejetée", closed: "Close" };
const ETATS_OUVERTS = ["opened", "evidence_requested", "under_review"];

const bouton = { minHeight: 44, background: "none", border: "none", color: "#2563eb", cursor: "pointer", fontWeight: 600 };

export function ReclamationsIESection({ litiges, erreur, bookingsParId = new Map(), onTrancher }) {
  const [ouvert, setOuvert] = useState(null);
  return (
    <div style={{ marginBottom: "1.5rem" }}>
      {erreur && <p style={{ color: "#b91c1c", fontSize: ".85rem" }}>{erreur}</p>}
      {litiges && !litiges.length && <p style={{ fontSize: ".85rem", color: "#64748b" }}>Aucun litige pour ce filtre.</p>}
      {litiges?.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".85rem" }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#64748b" }}>
                <th style={{ padding: "6px 8px" }}>Référence</th><th style={{ padding: "6px 8px" }}>Transaction</th><th style={{ padding: "6px 8px" }}>Motif</th>
                <th style={{ padding: "6px 8px" }}>État</th><th style={{ padding: "6px 8px" }}>Ouverte le</th>
                <th style={{ padding: "6px 8px" }}>Échéance</th><th style={{ padding: "6px 8px" }} />
              </tr>
            </thead>
            <tbody>
              {litiges.map((l) => {
                const ie = l.transaction?.type === "ie";
                const deplie = ouvert === l._id;
                const reservation = l.transaction?.type === "reservation" ? bookingsParId.get(String(l.transaction.id)) : null;
                const aTrancher = reservation && onTrancher && ETATS_OUVERTS.includes(l.etat);
                return [
                  <tr key={l._id} style={{ borderTop: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "8px" }}>{l.reference}</td>
                    <td style={{ padding: "8px" }}>{l.cible?.libelle || l.transaction?.type}{l.cible?.reference ? ` · ${l.cible.reference}` : ""}</td>
                    <td style={{ padding: "8px" }}>{MOTIFS_LITIGE[l.motif] || l.motif}</td>
                    <td style={{ padding: "8px" }}>{ETATS_LITIGE[l.etat] || l.etat}</td>
                    <td style={{ padding: "8px" }}>{fmtDate(l.ouvertLe)}</td>
                    <td style={{ padding: "8px", color: l.etat !== "closed" && l.echeanceReponse && new Date(l.echeanceReponse) <= new Date() ? "#b91c1c" : undefined }}>{texteEcheance(l).replace(/^avant le /, "")}</td>
                    <td style={{ padding: "8px", whiteSpace: "nowrap" }}>
                      {ie
                        ? <Link to={`/import-export/transaction/${l.transaction?.id}`}>Instruire →</Link>
                        : <button type="button" onClick={() => setOuvert(deplie ? null : l._id)} style={bouton}>{deplie ? "Fermer" : "Instruire"}</button>}
                      {aTrancher && (
                        <button type="button" onClick={() => onTrancher(reservation)} style={{ ...bouton, color: "#dc2626", marginLeft: 8 }}>Trancher</button>
                      )}
                    </td>
                  </tr>,
                  deplie && (
                    <tr key={`${l._id}-dossier`}>
                      <td colSpan={7} style={{ padding: "0 8px 12px" }}>
                        <LitigesTransaction txId={l.transaction.id} type={l.transaction.type} role="admin" ouvrable={false} />
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
