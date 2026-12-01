// Rôles & Permissions — organisé par POSTES (gouvernance 2026-11-30).
// Un poste = un ensemble de domaines nommé comme un métier (server/constants/
// adminScopes.js ADMIN_POSTES, renvoyé par GET /api/users/admin/accounts).
// Les domaines un par un restent accessibles en « Réglage avancé ».
import { useState } from "react";
import { ADMIN_SCOPE_CFG } from "../shared.jsx";

const ORDRE_POSTES = ["direction", "operations_conformite", "support", "finance", "import_export", "lecture_seule"];
const COULEURS = {
  direction: ["#fef3c7", "#b45309"],
  operations_conformite: ["#e0f2fe", "#0369a1"],
  support: ["#ede9fe", "#6d28d9"],
  finance: ["#dcfce7", "#15803d"],
  import_export: ["#ffedd5", "#c2410c"],
  lecture_seule: ["#f1f5f9", "#475569"],
  personnalise: ["#fef2f2", "#b91c1c"],
};

const depuis = (d) => {
  if (!d) return "jamais";
  const j = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return j <= 0 ? "aujourd'hui" : j === 1 ? "hier" : `il y a ${j} jours`;
};

export function RolesSection({ admins, postes, obligation2FA, loading, savingId, onPoste, onToggle, currentUserId }) {
  const [avance, setAvance] = useState(null);
  if (loading) return <div style={{ textAlign: "center", padding: "3rem", color: "#94a3b8" }}>Chargement…</div>;
  if (!admins.length) return <div style={{ textAlign: "center", padding: "3rem", color: "#94a3b8" }}>Aucun compte admin.</div>;

  const libelle = (cle) => (cle === "personnalise" ? "Personnalisé" : postes?.[cle]?.label || cle);
  const directionActifs = admins.filter((a) => a.poste === "direction" && a.isActive !== false).length;
  const des = obligation2FA?.des ? new Date(obligation2FA.des).toLocaleDateString("fr-FR") : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Règles de délégation, rappelées là où on délègue. */}
      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 16px", fontSize: ".8rem", color: "#334155", lineHeight: 1.6 }}>
        <strong>Règles</strong> — seule la Direction nomme, change ou retire un administrateur ·
        {" "}toujours 2 comptes Direction (le second sert de secours), jamais plus de 3 ·
        {" "}un compte par personne, jamais partagé ·
        {" "}double authentification {des ? `obligatoire à partir du ${des}` : "recommandée"} ·
        {" "}un accès délégué inutilisé 90 jours est suspendu (jamais supprimé) ·
        {" "}4 actions demandent l'accord d'un second Direction (onglet Validations).
        {directionActifs < 2 && (
          <div style={{ marginTop: 8, color: "#b45309", fontWeight: 700 }}>
            Un seul compte Direction actif : nommez un second compte de secours. Sans lui, les actions sensibles s'exécutent sans second regard.
          </div>
        )}
        {directionActifs > 3 && (
          <div style={{ marginTop: 8, color: "#b91c1c", fontWeight: 700 }}>
            {directionActifs} comptes Direction : c'est plus que les 3 recommandés. Donnez aux autres un poste délégué.
          </div>
        )}
      </div>

      {admins.map((a) => {
        const scope = a.adminScope || [];
        const [bg, fg] = COULEURS[a.poste] || COULEURS.personnalise;
        const saving = savingId === a._id;
        return (
          <div key={a._id} style={{ background: "#fff", border: "1.5px solid", borderColor: a.poste === "direction" ? "#fbbf24" : "#e2e8f0", borderRadius: 12, padding: "14px 18px", opacity: a.isActive === false ? 0.6 : 1 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: ".9rem", color: "#0f1b3f" }}>{a.firstName} {a.lastName}</strong>
                {a._id === currentUserId && <span style={{ marginLeft: 8, fontSize: ".72rem", color: "#6366f1", fontWeight: 700 }}>(vous)</span>}
                <div style={{ fontSize: ".78rem", color: "#94a3b8", overflowWrap: "anywhere" }}>{a.email}</div>
                <div style={{ fontSize: ".74rem", color: "#64748b", marginTop: 4, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <span>Dernière activité : {depuis(a.adminDerniereActivite || a.lastLogin)}</span>
                  <span style={{ color: a.deuxFacteurs ? "#15803d" : "#b91c1c", fontWeight: 700 }}>
                    {a.deuxFacteurs ? "Double authentification active" : "Double authentification NON activée"}
                  </span>
                  {a.isActive === false && <span style={{ color: "#b91c1c", fontWeight: 700 }}>Suspendu</span>}
                </div>
              </div>
              <span style={{ fontSize: ".76rem", fontWeight: 800, padding: "4px 12px", borderRadius: 20, background: bg, color: fg }}>
                {libelle(a.poste)}
              </span>
            </div>

            <label style={{ display: "block", fontSize: ".76rem", color: "#64748b", fontWeight: 700, marginBottom: 6 }}>
              Poste
              <select
                value={a.poste}
                disabled={saving}
                onChange={(e) => onPoste(a, e.target.value)}
                style={{ display: "block", width: "100%", marginTop: 4, minHeight: 44, padding: "8px 10px", borderRadius: 10, border: "1.5px solid #e2e8f0", fontSize: ".86rem", fontFamily: "inherit", background: "#fff" }}
              >
                {a.poste === "personnalise" && <option value="personnalise">Personnalisé (réglage avancé)</option>}
                {ORDRE_POSTES.filter((k) => postes?.[k]).map((k) => (
                  <option key={k} value={k}>{postes[k].label}</option>
                ))}
              </select>
            </label>
            {postes?.[a.poste]?.desc && (
              <div style={{ fontSize: ".78rem", color: "#475569", margin: "4px 0 8px" }}>{postes[a.poste].desc}</div>
            )}

            <button type="button" onClick={() => setAvance(avance === a._id ? null : a._id)}
              style={{ background: "none", border: "none", padding: "6px 0", color: "#6366f1", fontWeight: 700, fontSize: ".78rem", cursor: "pointer", minHeight: 32 }}>
              {avance === a._id ? "Masquer le réglage avancé" : "Réglage avancé (domaines un par un)"}
            </button>
            {avance === a._id && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                {ADMIN_SCOPE_CFG.map((s) => {
                  const active = scope.includes(s.key);
                  return (
                    <button key={s.key} title={s.desc} disabled={saving}
                      onClick={() => onToggle(a._id, scope, s.key)}
                      style={{
                        padding: "6px 12px", borderRadius: 20, border: "1.5px solid", minHeight: 36,
                        borderColor: active ? "#6366f1" : "#e2e8f0",
                        background: active ? "#6366f1" : "#f8fafc",
                        color: active ? "#fff" : "#64748b",
                        fontWeight: 700, fontSize: ".78rem", cursor: saving ? "wait" : "pointer",
                        opacity: saving ? 0.6 : 1,
                      }}>
                      {s.icon} {s.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
