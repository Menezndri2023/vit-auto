import { useState } from "react";
import { CheckCircle2, XCircle, HelpCircle, FileText, RefreshCw } from "lucide-react";
import styles from "../../AdminPanel.module.css";
import { safeHref } from "../shared.jsx";
import { LIBELLE_STATUT_REGISTRE } from "../../../constants/registre";

// Registre de commerce — vérification automatique (lot C2, 22/12/2026).
// L'admin voit ce que la machine a contrôlé (vert / rouge / à regarder), ce
// que dit le registre officiel, et décide : valider, refuser (motif envoyé au
// partenaire), demander un nouveau document, ou relancer la vérification.
// Retirer un badge automatique (ou refuser) est définitif pour l'automate.


const Pastille = ({ ok }) => ok === true
  ? <CheckCircle2 size={16} color="#16a34a" aria-label="Conforme" />
  : ok === false ? <XCircle size={16} color="#dc2626" aria-label="Non conforme" />
    : <HelpCircle size={16} color="#d97706" aria-label="À regarder" />;

export default function RegistreVerification({ pvDetail, headers, onMaj, showToast }) {
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(null);
  const reg = pvDetail?.registre || {};
  const v = reg.verification || {};
  const aDesNumeros = !!(reg.siren || reg.rc || reg.ice);
  const userId = pvDetail?.userId?._id || pvDetail?.userId;

  const decider = async (decision) => {
    if (["refuser", "nouveau_document"].includes(decision) && !motif.trim()) {
      showToast("Indiquez le motif : il est envoyé au partenaire.", "error");
      return;
    }
    setEnCours(decision);
    try {
      const res = await fetch(`/api/partner-verif/admin/${userId}/registre`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ decision, motif: motif.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || `Erreur ${res.status}`);
      onMaj(d.verification);
      setMotif("");
      showToast({ valider: "Registre validé : badge affiché.", refuser: "Registre refusé, partenaire prévenu.", nouveau_document: "Nouveau document demandé au partenaire.", relancer: "Vérification automatique relancée." }[decision]);
    } catch (err) {
      showToast(err.message || "Action impossible.", "error");
    } finally { setEnCours(null); }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} data-testid="registre-verification">
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <strong style={{ color: "#0f1b3f" }}>Registre de commerce</strong>
        <span className={styles.badge} style={{ color: "#0f1b3f", background: v.statut === "auto_valide" || v.statut === "valide_admin" ? "#dcfce7" : v.statut === "a_controler" ? "#fef3c7" : "#eef1f8" }}>
          {LIBELLE_STATUT_REGISTRE[v.statut] || (pvDetail?.documents?.rccmDoc ? "Déposé avant la vérification automatique" : "Non déposé")}
        </span>
        {v.le && <span style={{ fontSize: "0.75rem", color: "#64748b" }}>le {new Date(v.le).toLocaleString("fr-FR")}</span>}
      </div>

      {!aDesNumeros && (
        <p style={{ fontSize: "0.84rem", color: "#475569", margin: 0 }}>
          Aucun numéro saisi par le partenaire (dépôt antérieur au 22/12/2026 ou par un autre canal) : contrôle manuel du document ci-dessous.
        </p>
      )}

      {aDesNumeros && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 18px", fontSize: "0.85rem" }}>
          <div><div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700 }}>DÉNOMINATION DÉCLARÉE</div>{reg.denomination || "—"}</div>
          {reg.siren && <div><div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700 }}>SIREN</div>{reg.siren}</div>}
          {reg.rc && <div><div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700 }}>RC</div>{reg.rc}{reg.tribunal ? ` — ${reg.tribunal}` : ""}</div>}
          {reg.ice && <div><div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700 }}>ICE</div>{reg.ice}</div>}
        </div>
      )}

      {pvDetail?.documents?.rccmDoc && (
        <a href={safeHref(pvDetail.documents.rccmDoc)} target="_blank" rel="noopener noreferrer" className={styles.btnSmall} style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <FileText size={15} aria-hidden="true" /> Ouvrir le document déposé
        </a>
      )}

      {(v.controles || []).length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }} aria-label="Contrôles automatiques">
          {v.controles.map((c) => (
            <li key={c.code} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: "0.84rem" }} data-testid={`controle-${c.code}`}>
              <Pastille ok={c.ok} />
              <span><strong style={{ color: "#0f1b3f" }}>{c.libelle}</strong>{c.detail ? <span style={{ color: "#475569" }}> — {c.detail}</span> : null}</span>
            </li>
          ))}
        </ul>
      )}

      {v.officiel && (
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 14px", fontSize: "0.83rem", color: "#334155" }}>
          <strong>Registre officiel (INSEE / RNE)</strong> : {v.officiel.denomination}{v.officiel.commune ? ` — ${v.officiel.commune}` : ""}
          {v.officiel.dateCreation ? ` · créée le ${v.officiel.dateCreation}` : ""} · {v.officiel.actif ? "active" : "fermée"}
          {(v.officiel.dirigeants || []).length > 0 && (
            <div style={{ marginTop: 4 }}>Dirigeants : {v.officiel.dirigeants.map((d) => `${d.prenoms} ${d.nom}${d.qualite ? ` (${d.qualite})` : ""}`).join(" ; ")}</div>
          )}
        </div>
      )}

      {reg.pdf && (
        <p style={{ fontSize: "0.78rem", color: "#64748b", margin: 0 }}>
          PDF : {[reg.pdf.producteur, reg.pdf.createur].filter(Boolean).join(" / ") || "logiciel inconnu"}
          {reg.pdf.creeLe ? ` · créé le ${new Date(reg.pdf.creeLe).toLocaleString("fr-FR")}` : ""}
          {reg.pdf.modifieLe ? ` · modifié le ${new Date(reg.pdf.modifieLe).toLocaleString("fr-FR")}` : ""}
        </p>
      )}
      {reg.texteLu && (
        <details style={{ fontSize: "0.78rem", color: "#475569" }}>
          <summary style={{ cursor: "pointer" }}>Texte lu sur le document (lecture automatique, indicative)</summary>
          <pre style={{ whiteSpace: "pre-wrap", maxHeight: 200, overflowY: "auto", background: "#f8fafc", padding: 8, borderRadius: 8 }}>{reg.texteLu}</pre>
        </details>
      )}

      {(aDesNumeros || pvDetail?.documents?.rccmDoc) && (
        <div style={{ display: "grid", gap: 8, borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
          <input className={styles.pvInput} placeholder="Motif (obligatoire pour refuser ou demander un nouveau document) — envoyé au partenaire"
            value={motif} onChange={(e) => setMotif(e.target.value)} aria-label="Motif de la décision" maxLength={500} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className={styles.btnPrimary} disabled={!!enCours} onClick={() => decider("valider")}>{enCours === "valider" ? "…" : "Valider le registre"}</button>
            <button type="button" className={styles.btnDanger} disabled={!!enCours} onClick={() => decider("refuser")}>{enCours === "refuser" ? "…" : "Refuser"}</button>
            <button type="button" className={styles.btnSmall} disabled={!!enCours} onClick={() => decider("nouveau_document")}>{enCours === "nouveau_document" ? "…" : "Demander un nouveau document"}</button>
            {aDesNumeros && (
              <button type="button" className={styles.btnGhost} disabled={!!enCours} onClick={() => decider("relancer")} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <RefreshCw size={14} aria-hidden="true" /> {enCours === "relancer" ? "…" : "Relancer la vérification automatique"}
              </button>
            )}
          </div>
          {v.revoqueParAdmin && <small style={{ color: "#92400e" }}>Décision de l'équipe déjà prise sur ce compte : la machine n'attribuera plus le badge automatiquement.</small>}
        </div>
      )}
    </div>
  );
}
