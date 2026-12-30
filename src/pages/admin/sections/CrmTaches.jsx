import { useCallback, useEffect, useState } from "react";
import { Phone, MessageCircle, Mail, AlarmClock, PhoneMissed, Search, FileText, Copy } from "lucide-react";

// ═══════════════════════════════════════════════════════════════════════════
// CRM — Tâches et relances (lot 2, 20/12/2026)
// ═══════════════════════════════════════════════════════════════════════════
// « Ma journée » : prochaines actions en retard, du jour et des 7 jours à venir
// (une par fiche — prochaineAction + échéance). « À contacter » : prospects sans
// e-mail, jamais contactés, à joindre par téléphone ou WhatsApp.
// Chaque tâche se clôt en une fois (échange noté, statut, prochaine action) ou
// se reporte. Routes : /api/partner-crm/admin/taches, /a-contacter, /:id/suivi.
//
// 29/12/2026 (exploitant : « je retrouve les tâches mais je n'arrive pas à les
// gérer ; WhatsApp ouvre une conversation vide ») : le bouton WhatsApp ouvre la
// conversation du prospect DANS la tâche (message de présentation, réponses,
// robot du numéro principal) avec la réponse quand Meta la permet ; « Pas de
// réponse » note l'appel manqué et reporte la tâche en un clic ; chaque tâche
// montre le dernier échange ; recherche et filtre par métier.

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

// Numéro international (2126…) : « 06 12 34 56 78 » saisi à la marocaine en devient un.
const international = (t) => { const c = chiffres(t); return /^0[5-7]\d{8}$/.test(c) ? `212${c.slice(1)}` : c.replace(/^00/, ""); };
const estMobile = (t) => /^212[67]\d{8}$/.test(international(t));

export function Contacts({ f, onWhatsApp, whatsappOuvert = false }) {
  // Désinscrit : opposition à la prospection, aucun raccourci pour le relancer.
  if (f.campagne?.desinscritAt) return null;
  const tel = international(f.contactTel);
  const wa = tel && (f.canalConseille === "whatsapp" || estMobile(f.contactTel));
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 6 }}>
      {tel && <a href={`tel:+${tel}`} style={petitBouton("#fff", "#0f1b3f", "#cbd5e1")} aria-label={`Appeler ${f.entreprise}`}><Phone size={14} aria-hidden="true" /> Appeler</a>}
      {wa && onWhatsApp && (
        <button type="button" onClick={onWhatsApp} aria-expanded={whatsappOuvert} style={petitBouton(whatsappOuvert ? "#15803d" : "#fff", whatsappOuvert ? "#fff" : "#15803d", "#86efac")} aria-label={`Conversation WhatsApp — ${f.entreprise}`}><MessageCircle size={14} aria-hidden="true" /> WhatsApp</button>
      )}
      {wa && !onWhatsApp && (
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

const fmtHeure = (d) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const AUTEUR = { prospect: "Prospect", equipe: "VIT AUTO", robot: "Robot", note: "Note" };
const NUMERO = { prospection: "numéro de prospection", principal: "numéro principal" };

// Tout ce qui s'est dit sur WhatsApp avec ce prospect, quel que soit le numéro.
export function ConversationWhatsApp({ f, headers, onEnvoye }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const charger = useCallback(async () => {
    setErreur("");
    try {
      const r = await fetch(`/api/partner-crm/admin/${f._id}/whatsapp`, { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || `Conversation indisponible (${r.status}).`);
      setDonnees(d);
    } catch (e) { setErreur(e.message); }
  }, [f._id, headers]);
  useEffect(() => { charger(); }, [charger]);

  // Réponse libre : sur le numéro où le prospect a écrit dans les 24 h.
  const canal = donnees?.prospection?.ouverte ? "prospection" : donnees?.principal?.ouverte ? "principal" : null;
  const jusqua = canal === "prospection" ? donnees.prospection.jusqua : canal === "principal" ? donnees.principal.jusqua : null;
  const envoyer = async (e) => {
    e.preventDefault();
    if (!texte.trim() || !canal) return;
    setEnvoi(true); setErreur("");
    try {
      const [url, corps] = canal === "prospection"
        ? [`/api/partner-crm/admin/${f._id}/whatsapp/repondre`, { texte: texte.trim() }]
        : [`/api/whatsapp/admin/conversations/${donnees.principal.conversationId}/reply`, { message: texte.trim() }];
      const r = await fetch(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(corps) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Envoi impossible.");
      setTexte("");
      await charger();
      onEnvoye?.();
    } catch (err) { setErreur(err.message); }
    finally { setEnvoi(false); }
  };

  const tel = international(f.contactTel);
  return (
    <section aria-label={`Conversation WhatsApp — ${f.entreprise}`} style={{ marginTop: 10, padding: 12, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10 }}>
      {erreur && <p role="alert" style={{ margin: "0 0 8px", color: "#b91c1c", fontSize: ".8rem" }}>{erreur}</p>}
      {!donnees && !erreur && <p aria-busy="true" style={{ margin: 0, fontSize: ".8rem", color: "#475569" }}>Chargement de la conversation…</p>}
      {donnees && (
        <>
          {donnees.messages.length === 0 ? (
            <p style={{ margin: "0 0 8px", fontSize: ".82rem", color: "#475569" }}>Aucun message WhatsApp avec ce prospect pour l'instant.</p>
          ) : (
            <ol style={{ listStyle: "none", margin: "0 0 8px", padding: 0, display: "flex", flexDirection: "column", gap: 6, maxHeight: 360, overflowY: "auto" }}>
              {donnees.messages.map((m, i) => {
                const nous = m.de === "equipe" || m.de === "robot";
                if (m.de === "note") return <li key={i} style={{ alignSelf: "center", fontSize: ".74rem", color: "#64748b", textAlign: "center" }}>{fmtHeure(m.date)} · {m.texte}</li>;
                return (
                  <li key={i} style={{ alignSelf: nous ? "flex-end" : "flex-start", maxWidth: "85%", padding: "7px 10px", borderRadius: 10, fontSize: ".84rem", whiteSpace: "pre-wrap", overflowWrap: "anywhere",
                    background: m.de === "equipe" ? "#0f1b3f" : m.de === "robot" ? "#eff6ff" : "#fff", color: m.de === "equipe" ? "#fff" : "#0f172a", border: m.de === "prospect" ? "1px solid #e2e8f0" : "none" }}>
                    <div style={{ fontSize: ".68rem", fontWeight: 700, opacity: 0.75, marginBottom: 2 }}>
                      {AUTEUR[m.de]}{m.auto ? " (envoi automatique)" : ""}{m.repondeur ? " — répondeur automatique" : ""} · {fmtHeure(m.date)}{m.numero ? ` · ${NUMERO[m.numero]}` : ""}{m.etat ? ` · ${m.etat}` : ""}
                    </div>
                    {m.texte}
                  </li>
                );
              })}
            </ol>
          )}
          {donnees.desinscrit ? (
            <p role="note" style={{ margin: 0, fontSize: ".8rem", color: "#991b1b" }}>Ce prospect a demandé à ne plus être contacté : aucun message.</p>
          ) : canal ? (
            <form onSubmit={envoyer} style={{ display: "grid", gap: 6 }}>
              <p role="note" style={{ margin: 0, fontSize: ".76rem", color: "#475569" }}>
                Réponse depuis le {NUMERO[canal]}, possible jusqu'au {fmtHeure(jusqua)} (règle de WhatsApp : 24 h après le dernier message du prospect).
              </p>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <textarea aria-label="Votre réponse WhatsApp" value={texte} onChange={(e) => setTexte(e.target.value)} rows={2} maxLength={1000}
                  placeholder="Votre réponse…" style={{ ...champ, flex: "1 1 240px", minHeight: 44 }} />
                <button type="submit" disabled={envoi || !texte.trim()} style={petitBouton("#15803d", "#fff")}>{envoi ? "Envoi…" : "Envoyer"}</button>
              </div>
            </form>
          ) : (
            <p role="note" style={{ margin: 0, fontSize: ".8rem", color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 10px" }}>
              {donnees.messages.some((m) => m.de === "prospect")
                ? "Plus de 24 h depuis le dernier message du prospect : WhatsApp n'autorise plus de message libre. Appelez-le."
                : "Le prospect n'a pas encore écrit sur WhatsApp : WhatsApp n'autorise pas de message libre. Appelez-le."}
              {tel && <> Vous pouvez aussi lui écrire depuis votre propre WhatsApp (<a href={`https://wa.me/${tel}`} target="_blank" rel="noopener noreferrer">ouvrir</a>) : ce sera une nouvelle conversation, sans l'historique ci-dessus.</>}
            </p>
          )}
        </>
      )}
    </section>
  );
}

// Script d'appel (30/12/2026, exploitant : « des scripts et speech complets
// pour premiers contacts, À contacter et relances ») : composé par le serveur
// pour la fiche (textes validés du métier, chiffres officiels du moment) ; le
// script conseillé est ouvert d'abord, les deux autres restent à un clic.
export function ScriptAppel({ f, headers }) {
  const [type, setType] = useState("");
  const [s, setS] = useState(null);
  const [erreur, setErreur] = useState("");
  const [copie, setCopie] = useState("");
  useEffect(() => {
    let actif = true;
    setErreur("");
    fetch(`/api/partner-crm/admin/${f._id}/script${type ? `?type=${type}` : ""}`, { headers })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message || `Script indisponible (${r.status}).`);
        if (actif) setS(d);
      })
      .catch((e) => actif && setErreur(e.message));
    return () => { actif = false; };
  }, [f._id, headers, type]);
  const copier = async (cle, texte) => {
    try { await navigator.clipboard.writeText(texte); setCopie(cle); } catch { setCopie(""); }
  };
  const bloc = { margin: "10px 0 0", padding: 10, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8 };
  const sousTitre = { margin: "0 0 6px", fontSize: ".84rem", fontWeight: 800, color: "#0f1b3f" };
  const replique = { margin: "0 0 6px", padding: "6px 10px", borderLeft: "3px solid #f97316", background: "#fff7ed", fontSize: ".86rem", color: "#0f172a", borderRadius: 4 };
  const conseil = { margin: "4px 0 0", fontSize: ".76rem", color: "#475569", fontStyle: "italic" };
  return (
    <section aria-label={`Script d'appel — ${f.entreprise}`} style={{ marginTop: 10, padding: 12, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10 }}>
      {erreur && <p role="alert" style={{ margin: 0, color: "#b91c1c", fontSize: ".8rem" }}>{erreur}</p>}
      {!s && !erreur && <p aria-busy="true" style={{ margin: 0, fontSize: ".8rem", color: "#475569" }}>Préparation du script…</p>}
      {s && (
        <>
          <div role="group" aria-label="Choix du script" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {s.types.map((t) => (
              <button key={t.type} type="button" aria-pressed={s.type === t.type} onClick={() => setType(t.type)}
                style={petitBouton(s.type === t.type ? "#0f1b3f" : "#fff", s.type === t.type ? "#fff" : "#0f1b3f", "#0f1b3f")}>
                {t.libelle}{t.type === s.typeConseille ? " (conseillé)" : ""}
              </button>
            ))}
          </div>
          <div style={bloc}>
            <h4 style={sousTitre}>Avant d'appeler</h4>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: ".8rem", color: "#334155" }}>{s.contexte.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </div>
          {s.etapes.map((e) => (
            <div key={e.titre} style={bloc}>
              <h4 style={sousTitre}>{e.titre}</h4>
              {e.repliques.map((r, i) => <p key={i} style={replique}>{r}</p>)}
              {e.conseil && <p style={conseil}>{e.conseil}</p>}
            </div>
          ))}
          <details style={bloc}>
            <summary style={{ ...sousTitre, cursor: "pointer", margin: 0 }}>Objections fréquentes et réponses ({s.objections.length})</summary>
            <dl style={{ margin: "8px 0 0" }}>
              {s.objections.map((o) => (
                <div key={o.question} style={{ marginBottom: 8 }}>
                  <dt style={{ fontWeight: 700, fontSize: ".82rem", color: "#0f1b3f" }}>{o.question}</dt>
                  <dd style={{ ...replique, marginLeft: 0, marginTop: 4 }}>{o.reponse}</dd>
                </div>
              ))}
            </dl>
          </details>
          <div style={bloc}>
            <h4 style={sousTitre}>Pas de réponse : message vocal</h4>
            <p style={replique}>{s.repondeur}</p>
          </div>
          <div style={bloc}>
            <h4 style={sousTitre}>Message WhatsApp à envoyer après l'appel</h4>
            <p style={{ ...replique, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{s.whatsapp}</p>
            <button type="button" onClick={() => copier("whatsapp", s.whatsapp)} style={petitBouton("#fff", "#15803d", "#86efac")}>
              <Copy size={14} aria-hidden="true" /> {copie === "whatsapp" ? "Copié" : "Copier le message"}
            </button>
          </div>
          <div style={bloc}>
            <h4 style={sousTitre}>Compte rendu selon l'issue</h4>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: ".8rem", color: "#334155" }}>{s.compteRendu.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </div>
        </>
      )}
    </section>
  );
}

function LigneTache({ f, headers, onChange, retard }) {
  const [ouvert, setOuvert] = useState(false);
  const [whatsapp, setWhatsapp] = useState(false);
  const [script, setScript] = useState(false);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  // Appel manqué : noté, tâche reportée de 2 jours, sans passer la fiche à « Contacté ».
  const sansReponse = async () => {
    setErreur(""); setEnvoi(true);
    try {
      const r = await fetch(`/api/partner-crm/admin/${f._id}/suivi`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ canal: "phone", resume: "Appel sans réponse.", tentative: true, prochaineAction: f.prochaineAction || "Rappeler", nextFollowUpDate: isoDans(2) }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "Enregistrement impossible.");
      onChange(`Appel sans réponse noté, à rappeler le ${fmtJour(isoDans(2))}.`);
    } catch (e) { setErreur(e.message); }
    finally { setEnvoi(false); }
  };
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
          {f.echanges?.[0]?.resume && (
            <div style={{ fontSize: ".76rem", color: "#64748b", marginTop: 2, overflowWrap: "anywhere" }}>
              Dernier échange ({fmtJour(f.echanges[0].date)}) : {String(f.echanges[0].resume).slice(0, 160)}{String(f.echanges[0].resume).length > 160 ? "…" : ""}
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <Contacts f={f} onWhatsApp={() => setWhatsapp((v) => !v)} whatsappOuvert={whatsapp} />
          <button type="button" onClick={() => setScript((v) => !v)} aria-expanded={script} style={petitBouton(script ? "#f97316" : "#fff", script ? "#fff" : "#c2410c", "#fdba74")} aria-label={`Script d'appel — ${f.entreprise}`}><FileText size={14} aria-hidden="true" /> Script</button>
          <button type="button" onClick={sansReponse} disabled={envoi} style={petitBouton("#fff", "#b45309", "#fcd34d")} aria-label={`Pas de réponse — ${f.entreprise}`}><PhoneMissed size={14} aria-hidden="true" /> Pas de réponse</button>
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
      {script && <ScriptAppel f={f} headers={headers} />}
      {whatsapp && <ConversationWhatsApp f={f} headers={headers} onEnvoye={() => onChange("Réponse WhatsApp envoyée.", { silencieux: true })} />}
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
  const [recherche, setRecherche] = useState("");
  const [metier, setMetier] = useState("");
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
  // Après une réponse WhatsApp, la liste ne se recharge pas : la conversation reste ouverte.
  const apres = (msg, { silencieux = false } = {}) => { showToast?.(msg); if (!silencieux) charger(); };
  const garde = (f) => (!metier || f.secteur === metier)
    && (!recherche.trim() || `${f.entreprise} ${f.ville} ${f.contactTel} ${f.contactNom || ""}`.toLowerCase().includes(recherche.trim().toLowerCase()));

  if (erreur) return <div role="alert" style={{ ...carte, borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b", fontSize: ".85rem" }}>{erreur} <button type="button" onClick={charger} style={{ ...petitBouton("#fff", "#991b1b", "#fecaca"), marginLeft: 8 }}>Réessayer</button></div>;
  if (!donnees) return <div style={carte} aria-busy="true">Chargement des tâches…</div>;
  return (
    <>
      <div style={{ marginBottom: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select aria-label="Responsable" value={responsable} onChange={(e) => setResponsable(e.target.value)} style={champ}>
          <option value="tous">Toutes les tâches</option>
          <option value="moi">Mes tâches</option>
        </select>
        <select aria-label="Métier" value={metier} onChange={(e) => setMetier(e.target.value)} style={champ}>
          <option value="">Tous les métiers</option>
          {[...new Set([...donnees.enRetard, ...donnees.aujourdhui, ...donnees.aVenir].map((f) => f.secteur).filter(Boolean))].sort().map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, flex: "1 1 220px" }}>
          <Search size={14} aria-hidden="true" />
          <input type="search" aria-label="Chercher un prospect" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Entreprise, ville, téléphone…" style={{ ...champ, flex: 1 }} />
        </label>
      </div>
      <Groupe libelle="En retard" fiches={donnees.enRetard.filter(garde)} vide="Aucun retard." headers={headers} onChange={apres} retard />
      <Groupe libelle="Aujourd'hui" fiches={donnees.aujourdhui.filter(garde)} vide="Rien de prévu aujourd'hui." headers={headers} onChange={apres} />
      <Groupe libelle="7 prochains jours" fiches={donnees.aVenir.filter(garde)} vide="Rien de prévu cette semaine." headers={headers} onChange={apres} />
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
  const [whatsapp, setWhatsapp] = useState(null);
  const [script, setScript] = useState(null);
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
                  <Contacts f={f} onWhatsApp={() => setWhatsapp(whatsapp === f._id ? null : f._id)} whatsappOuvert={whatsapp === f._id} />
                  <button type="button" onClick={() => setScript(script === f._id ? null : f._id)} aria-expanded={script === f._id} style={petitBouton(script === f._id ? "#f97316" : "#fff", script === f._id ? "#fff" : "#c2410c", "#fdba74")} aria-label={`Script d'appel — ${f.entreprise}`}><FileText size={14} aria-hidden="true" /> Script</button>
                  <button type="button" onClick={() => setOuvert(ouvert === f._id ? null : f._id)} style={petitBouton("#16a34a", "#fff")}>Contacté</button>
                </div>
              </div>
              {script === f._id && <ScriptAppel f={f} headers={headers} />}
              {whatsapp === f._id && <ConversationWhatsApp f={f} headers={headers} />}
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
