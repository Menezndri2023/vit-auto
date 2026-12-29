import { Badge, fmtDate, BoutonActualiser } from "../shared.jsx";
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import styles from "../../AdminPanel.module.css";

// Onglet « Robot WhatsApp » — extrait d'AdminPanel.jsx le 2026-11-02 :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
// 25/12/2026 : motifs lisibles, fenêtre de 24 h de Meta affichée (au-delà,
// plus de message libre : appeler la personne).
const MOTIFS = {
  bot_non_configure: "Question hors des réponses gratuites, et clé Claude absente",
  demande_conseiller: "Demande à parler à un conseiller",
  probleme_signale: "Problème signalé (réponse envoyée, à suivre)",
  erreur_technique: "Erreur technique du robot",
  plafond_quotidien: "Plafond quotidien du robot atteint",
  plafond_par_numero: "Trop de messages de ce numéro en 24 h",
  refus_securite: "Message refusé par les filtres de sécurité",
};
const FENETRE_MS = 24 * 3600 * 1000;
// 29/12/2026 (exploitant) : l'écran montre les prospects de la campagne en
// cours, pas tous les contacts qui écrivent au numéro principal. Catégorie
// calculée par le serveur (fiche du CRM, compte VIT AUTO, autre).
const CATEGORIES = [
  ["prospect", "Prospects de la campagne"],
  ["utilisateur", "Clients et partenaires"],
  ["autre", "Autres numéros"],
];
const finFenetre = (conv) => {
  const dernier = [...(conv?.messages || [])].reverse().find((m) => m.role === "user");
  return dernier?.timestamp ? new Date(new Date(dernier.timestamp).getTime() + FENETRE_MS) : null;
};
export default function WhatsappSection({
  loadWaConversations, openWaConversation, sendWaReply, setWaFilter, setWaReply, waActive,
  waConversations, waFilter, waLoading, waReply, waSetStatus,
}) {
  const [categorie, setCategorie] = useState("prospect");
  const compte = (c) => waConversations.filter((x) => (x.categorie || "autre") === c).length;
  const visibles = waConversations.filter((x) => (x.categorie || "autre") === categorie);
  const active = waActive && visibles.some((x) => x._id === waActive._id) ? waActive : null;
  const infos = (id) => waConversations.find((x) => x._id === id);
  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <div>
          <h2 className={styles.uiTitreSection}><MessageCircle size={16} aria-hidden="true" /> Robot WhatsApp</h2>
          <p className={styles.uiSousTitre}>Prospects de la campagne qui ont écrit au numéro WhatsApp principal. Claude répond aux questions courantes ; les conversations qui demandent un conseiller arrivent ici. Ce numéro passe par Meta : on n'y répond que depuis cet écran. Les réponses au message de prospection (numéro dédié) sont dans la tâche du prospect, bouton « WhatsApp ».</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <select value={waFilter} onChange={(e) => setWaFilter(e.target.value)}
            style={{ padding: "6px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".82rem" }}>
            <option value="escalated">À reprendre</option>
            <option value="bot">Gérées par le bot</option>
            <option value="closed">Clôturées</option>
            <option value="">Toutes</option>
          </select>
          <BoutonActualiser onClick={loadWaConversations} />
        </div>
      </div>

      <div role="group" aria-label="Catégorie de contacts" style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "0 0 12px" }}>
        {CATEGORIES.map(([c, l]) => (
          <button key={c} type="button" aria-pressed={categorie === c} onClick={() => setCategorie(c)}
            style={{ padding: "6px 12px", minHeight: 44, borderRadius: 8, fontSize: ".8rem", fontWeight: 700, cursor: "pointer",
              border: "1.5px solid #0f1b3f", background: categorie === c ? "#0f1b3f" : "#fff", color: categorie === c ? "#fff" : "#0f1b3f" }}>
            {l} ({compte(c)})
          </button>
        ))}
      </div>
      {categorie === "autre" && (
        <p role="note" style={{ margin: "0 0 12px", fontSize: ".78rem", color: "#64748b" }}>Numéros sans rapport avec VIT AUTO (ni prospect du CRM, ni compte) : le robot ne leur répond pas et n'envoie aucune alerte. Répondez-leur vous-même si besoin.</p>
      )}

      {waLoading ? (
        <div className={styles.loadingBox}><div className={styles.spinner} /></div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: active ? "320px 1fr" : "1fr", gap: 20, alignItems: "start" }}>
          {/* Liste des conversations */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {visibles.length === 0 ? (
              <div className={styles.uiVide}>
                <div className={styles.uiVideIcone}><MessageCircle size={16} aria-hidden="true" /></div>
                <p style={{ fontWeight: 600 }}>Aucune conversation pour ce filtre.</p>
              </div>
            ) : visibles.map((c) => (
              <div key={c._id} onClick={() => openWaConversation(c)}
                style={{
                  cursor: "pointer", padding: "12px 14px", borderRadius: 10,
                  border: `1.5px solid ${waActive?._id === c._id ? "#0f1b3f" : "#e2e8f0"}`,
                  background: waActive?._id === c._id ? "#f8fafc" : "#fff",
                }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: ".88rem", color: "#0f1b3f" }}>{c.contactName || c.phone}</strong>
                  <Badge
                    label={{ bot: "Bot", escalated: "À reprendre", closed: "Clôturée" }[c.status]}
                    color={c.status === "escalated" ? "#dc2626" : c.status === "bot" ? "#059669" : "#94a3b8"}
                    bg={c.status === "escalated" ? "#fee2e2" : c.status === "bot" ? "#ecfdf5" : "#f1f5f9"}
                  />
                </div>
                {c.prospect && <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#0f1b3f", fontWeight: 600 }}>{c.prospect.entreprise} <span style={{ fontWeight: 400, color: "#64748b" }}>· {[c.prospect.secteur, c.prospect.ville].filter(Boolean).join(" · ")}</span></p>}
                <p style={{ margin: "4px 0 0", fontSize: ".78rem", color: "#64748b" }}>{c.phone}</p>
                {c.escalationReason && <p style={{ margin: "2px 0 0", fontSize: ".75rem", color: "#dc2626" }}>{MOTIFS[c.escalationReason] || c.escalationReason}</p>}
                <p style={{ margin: "4px 0 0", fontSize: ".72rem", color: "#94a3b8" }}>{fmtDate(c.lastMessageAt)}</p>
              </div>
            ))}
          </div>

          {/* Thread + réponse */}
          {active && (
            <div style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 14, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong style={{ color: "#0f1b3f" }}>{infos(active._id)?.prospect?.entreprise || active.contactName || active.phone}</strong>
                  <span style={{ marginLeft: 8, fontSize: ".78rem", color: "#64748b" }}>{active.phone}</span>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {active.status !== "bot" && (
                    <button className={styles.btnGhost} style={{ fontSize: ".76rem" }} onClick={() => waSetStatus(active._id, "bot")}>Rendre au bot</button>
                  )}
                  {active.status !== "closed" && (
                    <button className={styles.btnGhost} style={{ fontSize: ".76rem" }} onClick={() => waSetStatus(active._id, "closed")}>Clôturer</button>
                  )}
                </div>
              </div>

              <div style={{ maxHeight: 420, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, padding: "8px 0" }}>
                {active.messages.map((m, i) => (
                  <div key={i} style={{
                    alignSelf: m.role === "user" ? "flex-start" : "flex-end",
                    maxWidth: "75%", padding: "8px 12px", borderRadius: 10, fontSize: ".85rem",
                    background: m.role === "user" ? "#f1f5f9" : m.role === "admin" ? "#0f1b3f" : "#eff6ff",
                    color: m.role === "admin" ? "#fff" : "#0f172a",
                  }}>
                    {m.role !== "user" && (
                      <div style={{ fontSize: ".68rem", fontWeight: 700, opacity: 0.7, marginBottom: 2 }}>
                        {m.role === "admin" ? "Vous (admin)" : "Bot"}
                      </div>
                    )}
                    {m.content}
                  </div>
                ))}
              </div>

              {active.status !== "closed" && (() => {
                const fin = finFenetre(active);
                const ouverte = fin && fin.getTime() > Date.now();
                return ouverte ? (
                <>
                <p role="note" style={{ margin: 0, fontSize: ".78rem", color: "#475569" }}>Réponse libre possible jusqu'au {fmtDate(fin)} {fin.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} (règle de WhatsApp : 24 h après le dernier message de la personne).</p>
                <div style={{ display: "flex", gap: 8 }}>
                  <input value={waReply} onChange={(e) => setWaReply(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && sendWaReply()}
                    placeholder="Votre réponse…"
                    style={{ flex: 1, padding: "9px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
                  <button className={styles.btnApprove} onClick={sendWaReply} disabled={!waReply.trim()}>Envoyer</button>
                </div>
                </>
                ) : (
                  <p role="note" style={{ margin: 0, fontSize: ".82rem", color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 10px" }}>
                    Plus de 24 h depuis le dernier message de cette personne : WhatsApp n'autorise plus de message libre. Appelez-la au {active.phone}, ou clôturez la conversation.
                  </p>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
