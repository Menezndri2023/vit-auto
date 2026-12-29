import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Mail, Flag, UserCheck, StickyNote, Sparkles, Ban, Link2 } from "lucide-react";
import { Contacts, FormulaireSuivi, ConversationWhatsApp } from "./CrmTaches.jsx";

// ═══════════════════════════════════════════════════════════════════════════
// CRM — Fiche contact à 360° (lot 3, 20/12/2026)
// ═══════════════════════════════════════════════════════════════════════════
// En tête de la fiche : contacter en un clic, prochaine action, compte rendu.
// Historique complet : échanges, e-mails (remis, ouverts, rejetés), WhatsApp,
// statuts, désinscription, étapes réelles du compte partenaire.
// Liaison du compte : recherche par nom, e-mail ou téléphone.

const boite = { border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 12 };
const titre = { fontSize: ".82rem", fontWeight: 800, color: "#0f1b3f", margin: "0 0 8px" };
const champ = { padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44, boxSizing: "border-box", fontFamily: "inherit" };
const bouton = (fond, texte, bord = fond) => ({ padding: "6px 12px", minHeight: 44, border: `1.5px solid ${bord}`, borderRadius: 8, background: fond, color: texte, fontWeight: 700, fontSize: ".78rem", cursor: "pointer" });
const CANAL = { phone: "Téléphone", whatsapp: "WhatsApp", email: "E-mail", meeting: "Rendez-vous", wechat: "WeChat", other: "Autre" };
const TYPES = [
  ["", "Tout"], ["echange", "Échanges"], ["email", "E-mails"], ["whatsapp", "WhatsApp"], ["statut", "Statuts"], ["compte", "Compte partenaire"],
];
const ICONE = {
  echange: StickyNote, email: Mail, whatsapp: MessageCircle, statut: Flag, compte: UserCheck, creation: Sparkles, desinscription: Ban,
};
const COULEUR = { echange: "#0f1b3f", email: "#1e40af", whatsapp: "#15803d", statut: "#b45309", compte: "#0284c7", creation: "#64748b", desinscription: "#b91c1c" };
const fmt = (d) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Bandeau d'action : joindre le prospect et clore la tâche sans quitter la fiche.
export function BandeauAction({ crm, headers, onFait }) {
  const [ouvert, setOuvert] = useState(false);
  const [whatsapp, setWhatsapp] = useState(false);
  const retard = crm.nextFollowUpDate && new Date(crm.nextFollowUpDate) <= new Date(new Date().setHours(23, 59, 59, 999));
  return (
    <div style={{ ...boite, background: "#f8fafc" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: ".8rem", color: retard ? "#b91c1c" : "#334155", fontWeight: retard ? 700 : 400, minWidth: 0 }}>
          {crm.prochaineAction || crm.nextFollowUpDate
            ? <>Prochaine action : <strong>{crm.prochaineAction || "Suivi"}</strong>{crm.nextFollowUpDate && ` · ${new Date(crm.nextFollowUpDate).toLocaleDateString("fr-FR", { timeZone: "UTC" })}`}</>
            : "Aucune prochaine action prévue."}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <Contacts f={crm} onWhatsApp={() => setWhatsapp((v) => !v)} whatsappOuvert={whatsapp} />
          {crm.statut !== "ABANDONNE" && !crm.campagne?.desinscritAt && <button type="button" onClick={() => setOuvert((v) => !v)} style={bouton("#16a34a", "#fff")}>Compte rendu</button>}
        </div>
      </div>
      {whatsapp && <ConversationWhatsApp f={crm} headers={headers} />}
      {ouvert && <FormulaireSuivi f={crm} headers={headers} onAnnuler={() => setOuvert(false)} onFait={() => { setOuvert(false); onFait?.(); }} />}
    </div>
  );
}

export function HistoriqueFiche({ crmId, headers, version }) {
  const [donnees, setDonnees] = useState(null);
  const [type, setType] = useState("");
  const [erreur, setErreur] = useState("");
  const charger = useCallback(async () => {
    setErreur("");
    try {
      const r = await fetch(`/api/partner-crm/admin/${crmId}/historique`, { headers });
      if (!r.ok) throw new Error(`Historique indisponible (${r.status}).`);
      setDonnees(await r.json());
    } catch (e) { setErreur(e.message); }
  }, [crmId, headers]);
  useEffect(() => { charger(); }, [charger, version]);

  if (erreur) return <div role="alert" style={{ ...boite, color: "#991b1b", background: "#fef2f2", borderColor: "#fecaca", fontSize: ".8rem" }}>{erreur} <button type="button" onClick={charger} style={{ ...bouton("#fff", "#991b1b", "#fecaca"), marginLeft: 6 }}>Réessayer</button></div>;
  if (!donnees) return <div style={boite} aria-busy="true">Chargement de l'historique…</div>;
  const liste = donnees.evenements.filter((e) => !type || e.type === type);
  return (
    <section aria-label="Historique complet" style={boite}>
      <h4 style={titre}>Historique complet</h4>
      <div role="group" aria-label="Filtrer l'historique" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {TYPES.filter(([v]) => !v || donnees.compteurs[v]).map(([v, l]) => (
          <button key={v || "tout"} type="button" aria-pressed={type === v} onClick={() => setType(v)}
            style={{ ...bouton(type === v ? "#0f1b3f" : "#fff", type === v ? "#fff" : "#0f1b3f", "#cbd5e1"), minHeight: 36, padding: "4px 10px" }}>
            {l}{v ? ` (${donnees.compteurs[v]})` : ""}
          </button>
        ))}
      </div>
      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {liste.map((e, i) => {
          const Icone = ICONE[e.type] || StickyNote;
          return (
            <li key={`${e.type}-${e.date}-${i}`} style={{ display: "grid", gridTemplateColumns: "22px 1fr", gap: 8, padding: "8px 0", borderTop: i ? "1px solid #f1f5f9" : "none" }}>
              <Icone size={16} aria-hidden="true" style={{ color: COULEUR[e.type] || "#64748b", marginTop: 2 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: ".8rem", color: "#0f1b3f", fontWeight: 600, overflowWrap: "anywhere" }}>
                  {e.type === "echange" && e.canal && <span style={{ color: "#64748b", fontWeight: 400 }}>{CANAL[e.canal] || e.canal} — </span>}
                  {e.titre}
                  {e.etat && <span style={{ marginLeft: 6, fontSize: ".72rem", fontWeight: 700, color: e.echec ? "#b91c1c" : e.etat === "ouvert" ? "#15803d" : "#64748b" }}>({e.etat})</span>}
                </div>
                {(e.detail || e.suivi || e.echec) && (
                  <div style={{ fontSize: ".74rem", color: e.echec ? "#b91c1c" : "#64748b", overflowWrap: "anywhere" }}>
                    {[e.detail, e.suivi, e.echec].filter(Boolean).join(" · ")}
                  </div>
                )}
                <div style={{ fontSize: ".7rem", color: "#94a3b8" }}>{fmt(e.date)}{e.par ? ` · ${e.par}` : ""}</div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Liaison au compte partenaire : on cherche, on choisit — plus d'identifiant à coller.
export function LierCompte({ headers, suggestions = [], onLier, enCours }) {
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState(null);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    if (q.trim().length < 2) { setResultats(null); return undefined; }
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/partner-crm/admin/comptes?q=${encodeURIComponent(q.trim())}`, { headers });
        if (!r.ok) throw new Error(`Recherche indisponible (${r.status}).`);
        setResultats((await r.json()).comptes || []); setErreur("");
      } catch (e) { setErreur(e.message); }
    }, 300);
    return () => clearTimeout(t);
  }, [q, headers]);
  const comptes = resultats ?? suggestions;
  return (
    <div style={{ ...boite, background: "#fffbeb", borderColor: "#fde68a" }}>
      <h4 style={titre}><Link2 size={14} aria-hidden="true" /> Lier au compte partenaire</h4>
      <input type="search" aria-label="Chercher un compte partenaire" value={q} onChange={(e) => setQ(e.target.value)}
        placeholder="Nom, e-mail ou téléphone" style={{ ...champ, width: "100%", marginBottom: 8 }} />
      {erreur && <p role="alert" style={{ margin: "0 0 6px", color: "#b91c1c", fontSize: ".78rem" }}>{erreur}</p>}
      {!resultats && suggestions.length > 0 && <p style={{ margin: "0 0 6px", fontSize: ".74rem", color: "#92400e" }}>Comptes qui correspondent à cette fiche :</p>}
      {comptes.length ? (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {comptes.map((c) => (
            <li key={c._id} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid #fde68a", flexWrap: "wrap" }}>
              <span style={{ fontSize: ".8rem", overflowWrap: "anywhere", minWidth: 0 }}>
                <strong>{c.libelle || `${c.firstName || ""} ${c.lastName || ""}`.trim() || "—"}</strong>
                {c.email && !c.libelle && <span style={{ color: "#64748b" }}> · {c.email}</span>}
                {c.phone && <span style={{ color: "#64748b" }}> · {c.phone}</span>}
              </span>
              <button type="button" disabled={enCours} onClick={() => onLier(c._id)} style={bouton("#0f1b3f", "#fff")}>Lier</button>
            </li>
          ))}
        </ul>
      ) : resultats ? <p style={{ margin: 0, fontSize: ".78rem", color: "#92400e" }}>Aucun compte partenaire trouvé.</p> : null}
    </div>
  );
}

