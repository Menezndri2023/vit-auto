import { useCallback, useEffect, useState } from "react";
import { Phone, MessageCircle, Mail, AlarmClock } from "lucide-react";

// ═══════════════════════════════════════════════════════════════════════════
// CRM — Tâches et relances (lot 2, 20/12/2026)
// ═══════════════════════════════════════════════════════════════════════════
// « Ma journée » : prochaines actions en retard, du jour et des 7 jours à venir
// (une par fiche — prochaineAction + échéance). « À contacter » : prospects sans
// e-mail, jamais contactés, à joindre par téléphone ou WhatsApp.
// Chaque tâche se clôt en une fois (échange noté, statut, prochaine action) ou
// se reporte. Routes : /api/partner-crm/admin/taches, /a-contacter, /:id/suivi.

const carte = { background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 14, marginBottom: 14 };
const titre = { fontSize: ".92rem", fontWeight: 800, color: "#0f1b3f", margin: "0 0 10px" };
const champ = { padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44, boxSizing: "border-box", fontFamily: "inherit" };
const petitBouton = (fond, texte, bord = fond) => ({ padding: "6px 12px", minHeight: 44, border: `1.5px solid ${bord}`, borderRadius: 8, background: fond, color: texte, fontWeight: 700, fontSize: ".78rem", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" });
const CANAUX = [["phone", "Téléphone"], ["whatsapp", "WhatsApp"], ["email", "E-mail"], ["meeting", "Rendez-vous"], ["other", "Autre"]];
const STATUTS = [["", "Inchangé"], ["CONTACTE", "Contacté"], ["INTERESSE", "Intéressé"], ["QUALIFIE", "Qualifié"], ["NEGOCIATION", "Négociation"], ["INSCRIT", "Inscrit"], ["ABANDONNE", "Abandonné"]];
// Échéances = jours calendaires (enregistrés à minuit UTC, classés en UTC côté serveur).
const fmtJour = (d) => new Date(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const isoDans = (jours) => { const d = new Date(); d.setDate(d.getDate() + jours); return d.toISOString().slice(0, 10); };
const chiffres = (t) => String(t || "").replace(/\D/g, "");

export function Contacts({ f }) {
  // Désinscrit : opposition à la prospection, aucun raccourci pour le relancer.
  if (f.campagne?.desinscritAt) return null;
  const tel = chiffres(f.contactTel);
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 6 }}>
      {tel && <a href={`tel:+${tel}`} style={petitBouton("#fff", "#0f1b3f", "#cbd5e1")} aria-label={`Appeler ${f.entreprise}`}><Phone size={14} aria-hidden="true" /> Appeler</a>}
      {tel && (f.canalConseille === "whatsapp" || /^212[67]/.test(tel)) && (
        <a href={`https://wa.me/${tel}`} target="_blank" rel="noopener noreferrer" style={petitBouton("#fff", "#15803d", "#86efac")} aria-label={`WhatsApp ${f.entreprise}`}><MessageCircle size={14} aria-hidden="true" /> WhatsApp</a>
      )}
      {f.contactEmail && <a href={`mailto:${f.contactEmail}`} style={petitBouton("#fff", "#1e40af", "#bfdbfe")} aria-label={`E-mail à ${f.entreprise}`}><Mail size={14} aria-hidden="true" /> E-mail</a>}
    </span>
  );
}

// Clôture d'une tâche : ce qui s'est passé, nouveau statut, et la suite.
export function FormulaireSuivi({ f, headers, onFait, onAnnuler }) {
  const [canal, setCanal] = useState(f.canalConseille === "whatsapp" ? "whatsapp" : "phone");
  const [resume, setResume] = useState("");
  const [statut, setStatut] = useState("");
  const [motif, setMotif] = useState("");
  const [suite, setSuite] = useState("");
  const [echeance, setEcheance] = useState(isoDans(3));
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  const valider = async (e) => {
    e.preventDefault();
    setEnvoi(true); setErreur("");
    try {
      const corps = { canal, resume, ...(statut && { statut }), ...(statut === "ABANDONNE" && { motif }), ...(suite.trim() && { prochaineAction: suite.trim(), nextFollowUpDate: echeance }) };
      const r = await fetch(`/api/partner-crm/admin/${f._id}/suivi`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(corps) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Enregistrement impossible.");
      onFait(d);
    } catch (err) { setErreur(err.message); }
    finally { setEnvoi(false); }
  };

  return (
    <form onSubmit={valider} aria-label={`Compte rendu — ${f.entreprise}`} style={{ marginTop: 10, padding: 12, background: "#f8fafc", borderRadius: 10, display: "grid", gap: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 8 }}>
        <label style={{ fontSize: ".76rem", color: "#475569" }}>Canal
          <select value={canal} onChange={(e) => setCanal(e.target.value)} style={{ ...champ, width: "100%" }}>
            {CANAUX.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label style={{ fontSize: ".76rem", color: "#475569" }}>Nouveau statut
          <select value={statut} onChange={(e) => setStatut(e.target.value)} style={{ ...champ, width: "100%" }}>
            {STATUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label style={{ fontSize: ".76rem", color: "#475569" }}>Ce qui s'est passé *
        <textarea required value={resume} onChange={(e) => setResume(e.target.value)} rows={2} maxLength={2000}
          placeholder="Ex. : joint le gérant, intéressé, veut voir la démo" style={{ ...champ, width: "100%", minHeight: 60 }} />
      </label>
      {statut === "ABANDONNE" ? (
        <label style={{ fontSize: ".76rem", color: "#475569" }}>Motif de l'abandon *
          <input required value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={500} style={{ ...champ, width: "100%" }} />
        </label>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(140px, 1fr)", gap: 8 }}>
          <label style={{ fontSize: ".76rem", color: "#475569" }}>Prochaine action (vide = plus rien à faire)
            <input value={suite} onChange={(e) => setSuite(e.target.value)} maxLength={300} placeholder="Ex. : Rappeler pour la démo" style={{ ...champ, width: "100%" }} />
          </label>
          <label style={{ fontSize: ".76rem", color: "#475569" }}>Échéance
            <input type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} disabled={!suite.trim()} style={{ ...champ, width: "100%" }} />
          </label>
        </div>
      )}
      {erreur && <p role="alert" style={{ margin: 0, color: "#b91c1c", fontSize: ".8rem" }}>{erreur}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={onAnnuler} style={petitBouton("#fff", "#475569", "#cbd5e1")}>Fermer</button>
        <button type="submit" disabled={envoi} style={petitBouton("#0f1b3f", "#fff")}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
    </form>
  );
}

function LigneTache({ f, headers, onChange, retard }) {
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState("");
  const reporter = async (jours) => {
    setErreur("");
    try {
      const r = await fetch(`/api/partner-crm/admin/${f._id}`, { method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ nextFollowUpDate: isoDans(jours) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "Report impossible.");
      onChange(`Reporté au ${fmtJour(isoDans(jours))}.`);
    } catch (e) { setErreur(e.message); }
  };
  return (
    <li style={{ borderTop: "1px solid #f1f5f9", padding: "10px 0" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ minWidth: 0, flex: "1 1 260px" }}>
          <div style={{ fontWeight: 700, color: "#0f1b3f", overflowWrap: "anywhere" }}>
            {f.entreprise} <span style={{ fontWeight: 400, color: "#64748b", fontSize: ".78rem" }}>· {[f.secteur, f.ville].filter(Boolean).join(" · ")}</span>
          </div>
          <div style={{ fontSize: ".8rem", color: retard ? "#b91c1c" : "#334155", fontWeight: retard ? 700 : 400 }}>
            {retard && <AlarmClock size={14} aria-hidden="true" style={{ verticalAlign: "-2px" }} />} {f.prochaineAction || "Suivi"} · {fmtJour(f.nextFollowUpDate)}
            {f.assignedTo?.firstName && <span style={{ color: "#64748b", fontWeight: 400 }}> · {f.assignedTo.firstName} {f.assignedTo.lastName || ""}</span>}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <Contacts f={f} />
          <button type="button" onClick={() => setOuvert((v) => !v)} style={petitBouton("#16a34a", "#fff")}>Fait</button>
          <select aria-label={`Reporter — ${f.entreprise}`} value="" onChange={(e) => e.target.value && reporter(Number(e.target.value))} style={{ ...champ, minHeight: 44 }}>
            <option value="">Reporter…</option>
            <option value="1">à demain</option>
            <option value="3">dans 3 jours</option>
            <option value="7">dans 1 semaine</option>
          </select>
        </div>
      </div>
      {erreur && <p role="alert" style={{ margin: "6px 0 0", color: "#b91c1c", fontSize: ".8rem" }}>{erreur}</p>}
      {ouvert && <FormulaireSuivi f={f} headers={headers} onAnnuler={() => setOuvert(false)} onFait={() => { setOuvert(false); onChange("Compte rendu enregistré."); }} />}
    </li>
  );
}

function Groupe({ libelle, fiches, vide, ...props }) {
  return (
    <section style={carte} aria-label={libelle}>
      <h3 style={titre}>{libelle} <span style={{ color: "#64748b", fontWeight: 600 }}>({fiches.length})</span></h3>
      {fiches.length ? (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{fiches.map((f) => <LigneTache key={f._id} f={f} {...props} />)}</ul>
      ) : <p style={{ margin: 0, fontSize: ".82rem", color: "#94a3b8" }}>{vide}</p>}
    </section>
  );
}

function MaJournee({ headers, showToast, onCompteur }) {
  const [responsable, setResponsable] = useState("tous");
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const charger = useCallback(async () => {
    setErreur("");
    try {
      const r = await fetch(`/api/partner-crm/admin/taches?responsable=${responsable}`, { headers });
      if (!r.ok) throw new Error(`Tâches indisponibles (${r.status}).`);
      const d = await r.json();
      setDonnees(d);
      if (responsable === "tous") onCompteur?.(d.compteurs.enRetard + d.compteurs.aujourdhui);
    } catch (e) { setErreur(e.message); }
  }, [headers, responsable, onCompteur]);
  useEffect(() => { charger(); }, [charger]);
  const apres = (msg) => { showToast?.(msg); charger(); };

  if (erreur) return <div role="alert" style={{ ...carte, borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b", fontSize: ".85rem" }}>{erreur} <button type="button" onClick={charger} style={{ ...petitBouton("#fff", "#991b1b", "#fecaca"), marginLeft: 8 }}>Réessayer</button></div>;
  if (!donnees) return <div style={carte} aria-busy="true">Chargement des tâches…</div>;
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <select aria-label="Responsable" value={responsable} onChange={(e) => setResponsable(e.target.value)} style={champ}>
          <option value="tous">Toutes les tâches</option>
          <option value="moi">Mes tâches</option>
        </select>
      </div>
      <Groupe libelle="En retard" fiches={donnees.enRetard} vide="Aucun retard." headers={headers} onChange={apres} retard />
      <Groupe libelle="Aujourd'hui" fiches={donnees.aujourdhui} vide="Rien de prévu aujourd'hui." headers={headers} onChange={apres} />
      <Groupe libelle="7 prochains jours" fiches={donnees.aVenir} vide="Rien de prévu cette semaine." headers={headers} onChange={apres} />
      <p style={{ margin: 0, fontSize: ".74rem", color: "#94a3b8" }}>
        La relance e-mail automatique de la campagne n'apparaît pas ici : elle part seule. L'appel prévu 3 jours après la relance, lui, est une tâche.
      </p>
    </>
  );
}

function AContacter({ headers, showToast }) {
  const [metier, setMetier] = useState("");
  const [page, setPage] = useState(1);
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ouvert, setOuvert] = useState(null);
  const charger = useCallback(async () => {
    setErreur("");
    const q = new URLSearchParams({ page: String(page) });
    if (metier) q.set("metier", metier);
    try {
      const r = await fetch(`/api/partner-crm/admin/a-contacter?${q}`, { headers });
      if (!r.ok) throw new Error(`Liste indisponible (${r.status}).`);
      setDonnees(await r.json());
    } catch (e) { setErreur(e.message); }
  }, [headers, metier, page]);
  useEffect(() => { charger(); }, [charger]);

  if (erreur) return <div role="alert" style={{ ...carte, borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b", fontSize: ".85rem" }}>{erreur} <button type="button" onClick={charger} style={{ ...petitBouton("#fff", "#991b1b", "#fecaca"), marginLeft: 8 }}>Réessayer</button></div>;
  if (!donnees) return <div style={carte} aria-busy="true">Chargement…</div>;
  return (
    <section style={carte} aria-label="Prospects à contacter">
      <h3 style={titre}>À joindre par téléphone ou WhatsApp <span style={{ color: "#64748b", fontWeight: 600 }}>({donnees.total})</span></h3>
      <p style={{ margin: "0 0 10px", fontSize: ".78rem", color: "#64748b" }}>
        Prospects sans adresse e-mail (la campagne ne peut pas les joindre), jamais contactés. Les mobiles, probablement sur WhatsApp, passent en premier.
      </p>
      <select aria-label="Métier" value={metier} onChange={(e) => { setMetier(e.target.value); setPage(1); }} style={{ ...champ, marginBottom: 8 }}>
        <option value="">Tous les métiers</option>
        {donnees.parMetier.map((m) => <option key={m.metier} value={m.metier}>{m.metier} ({m.n})</option>)}
      </select>
      {donnees.fiches.length ? (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {donnees.fiches.map((f) => (
            <li key={f._id} style={{ borderTop: "1px solid #f1f5f9", padding: "10px 0" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ minWidth: 0, flex: "1 1 260px" }}>
                  <div style={{ fontWeight: 700, color: "#0f1b3f", overflowWrap: "anywhere" }}>{f.entreprise}</div>
                  <div style={{ fontSize: ".78rem", color: "#64748b" }}>
                    {[f.secteur, f.ville, f.avisGoogle ? `${f.avisGoogle} avis Google` : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <Contacts f={f} />
                  <button type="button" onClick={() => setOuvert(ouvert === f._id ? null : f._id)} style={petitBouton("#16a34a", "#fff")}>Contacté</button>
                </div>
              </div>
              {ouvert === f._id && (
                <FormulaireSuivi f={f} headers={headers} onAnnuler={() => setOuvert(null)}
                  onFait={() => { setOuvert(null); showToast?.("Contact enregistré."); charger(); }} />
              )}
            </li>
          ))}
        </ul>
      ) : <p style={{ margin: 0, fontSize: ".82rem", color: "#94a3b8" }}>Personne à contacter pour ce filtre.</p>}
      {donnees.pages > 1 && (
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 10, alignItems: "center" }}>
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} style={petitBouton("#fff", "#0f1b3f", "#cbd5e1")}>← Précédente</button>
          <span style={{ fontSize: ".8rem", color: "#64748b" }}>Page {donnees.page} / {donnees.pages}</span>
          <button type="button" disabled={page >= donnees.pages} onClick={() => setPage((p) => p + 1)} style={petitBouton("#fff", "#0f1b3f", "#cbd5e1")}>Suivante →</button>
        </div>
      )}
    </section>
  );
}

export default function CrmTaches({ headers, showToast, onCompteur }) {
  const [vue, setVue] = useState("journee");
  return (
    <div>
      <div role="group" aria-label="Vue des tâches" style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
        {[["journee", "Ma journée"], ["contacter", "À contacter"]].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={vue === v} onClick={() => setVue(v)}
            style={petitBouton(vue === v ? "#0f1b3f" : "#fff", vue === v ? "#fff" : "#0f1b3f", "#0f1b3f")}>{l}</button>
        ))}
      </div>
      {vue === "journee" ? <MaJournee headers={headers} showToast={showToast} onCompteur={onCompteur} /> : <AContacter headers={headers} showToast={showToast} />}
    </div>
  );
}
