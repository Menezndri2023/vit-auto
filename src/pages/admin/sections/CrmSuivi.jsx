import { useState } from "react";
import { AlertTriangle, AlarmClock } from "lucide-react";

// ═══════════════════════════════════════════════════════════════════════════
// CRM partenaires — blocs de suivi commercial (2026-10-28)
// ═══════════════════════════════════════════════════════════════════════════
// Branchés dans l'onglet « CRM Partenaires » d'AdminPanel, sur les routes
// existantes /api/partner-crm/admin/* : journal des échanges, prochaine action,
// abandon motivé, doublons possibles, activation réelle du compte lié.
// Rien n'est inventé : un bloc sans donnée le dit.

const CANAUX = { whatsapp: "WhatsApp", wechat: "WeChat", email: "E-mail", phone: "Téléphone", meeting: "Rendez-vous", other: "Autre" };
const ACTIVATION = {
  inscrit:  { l: "Inscrit",  c: "#64748b", bg: "#f1f5f9" },
  verifie:  { l: "Vérifié",  c: "#0284c7", bg: "#e0f2fe" },
  active:   { l: "Activé",   c: "#15803d", bg: "#dcfce7" },
  suspendu: { l: "Suspendu", c: "#b91c1c", bg: "#fee2e2" },
};
const MANQUE = { profilComplet: "profil", verifie: "documents", offresExploitables: "offre", joignable: "contact" };
const champ = { width: "100%", padding: "6px 8px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".8rem", boxSizing: "border-box", fontFamily: "inherit" };
const titre = { fontSize: ".78rem", fontWeight: 800, color: "#0f1b3f", margin: "0 0 6px" };
const boite = { border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, marginBottom: 12 };
const fmtJour = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "—");

// Échéance dépassée ou du jour : à traiter.
const enRetard = (d) => {
  if (!d) return false;
  const fin = new Date(); fin.setHours(23, 59, 59, 999);
  return new Date(d) <= fin;
};

export function BadgeActivation({ activation }) {
  if (!activation) return <span style={{ color: "#94a3b8" }}>—</span>;
  const a = ACTIVATION[activation.statut] || ACTIVATION.inscrit;
  const manque = (activation.manquants || []).map((m) => MANQUE[m.code || m] || m).join(", ");
  return (
    <span title={manque ? `Manque : ${manque}` : "Tous les critères sont remplis"}
      style={{ display: "inline-block", fontSize: ".72rem", fontWeight: 700, padding: "3px 9px", borderRadius: 20, background: a.bg, color: a.c }}>
      {a.l}
    </span>
  );
}

export function ProchaineAction({ libelle, echeance }) {
  if (!libelle && !echeance) return <span style={{ color: "#94a3b8" }}>—</span>;
  const retard = enRetard(echeance);
  return (
    <span style={{ color: retard ? "#b91c1c" : "#334155", fontWeight: retard ? 700 : 400 }}>
      {libelle || "Suivi"}{echeance ? ` · ${fmtJour(echeance)}` : ""}{retard && <> <AlarmClock size={14} role="img" aria-label="en retard" style={{ verticalAlign: "-2px", color: "#dc2626" }} /></>}
    </span>
  );
}

export function BlocActivation({ activation }) {
  if (!activation) return null;
  const d = activation.premieresDemandes || {};
  return (
    <div style={boite}>
      <p style={titre}>Activation réelle du compte <BadgeActivation activation={activation} /></p>
      <p style={{ margin: 0, fontSize: ".76rem", color: "#475569" }}>
        {activation.manquants?.length ? `Manque : ${activation.manquants.map((m) => m.libelle).join(" · ")}` : "Profil complet, documents vérifiés, offre exploitable, contact vérifié."}
        <br />{activation.offres?.total ?? 0} offre(s) exploitable(s) · {d.recues ?? 0} demande(s) reçue(s), {d.repondues ?? 0} traitée(s)
      </p>
    </div>
  );
}

export function BlocDoublons({ doublons, titre: t = "Correspondances possibles" }) {
  if (!doublons?.length) return null;
  const MOTIF = { contactEmail: "même e-mail", email: "même e-mail", contactTel: "même téléphone", phone: "même téléphone", entreprise: "même nom" };
  return (
    <div style={{ ...boite, background: "#fffbeb", borderColor: "#fde68a" }}>
      <p style={titre}><AlertTriangle size={16} aria-hidden="true" /> {t}</p>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: ".76rem", color: "#78350f" }}>
        {doublons.map((x) => (
          <li key={`${x.type}-${x._id}`}>
            {x.type === "compte" ? "Compte partenaire" : "Fiche CRM"} : <strong>{x.libelle}</strong> — {x.motifs.map((m) => MOTIF[m] || m).join(", ")}
          </li>
        ))}
      </ul>
    </div>
  );
}

async function envoyer(url, headers, method, body) {
  const r = await fetch(url, { method, headers, body: JSON.stringify(body) });
  const c = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(c.message || "Erreur.");
  return c;
}

export function JournalEchanges({ crm, headers, onEnregistre, notifier }) {
  const [f, setF] = useState({ canal: "phone", resume: "", date: "", prochaineAction: crm.prochaineAction || "", nextFollowUpDate: "" });
  const [envoi, setEnvoi] = useState(false);
  const echanges = [...(crm.echanges || [])].sort((a, b) => new Date(b.date) - new Date(a.date));
  const ajouter = async () => {
    if (!f.resume.trim()) { notifier("Résumez l'échange.", "error"); return; }
    setEnvoi(true);
    try {
      const corps = { canal: f.canal, resume: f.resume, prochaineAction: f.prochaineAction };
      if (f.date) corps.date = f.date;
      if (f.nextFollowUpDate) corps.nextFollowUpDate = f.nextFollowUpDate;
      await envoyer(`/api/partner-crm/admin/${crm._id}/echanges`, headers, "POST", corps);
      notifier("Échange enregistré", "success");
      setF((x) => ({ ...x, resume: "", date: "", nextFollowUpDate: "" }));
      onEnregistre();
    } catch (e) { notifier(e.message, "error"); }
    setEnvoi(false);
  };
  return (
    <div style={boite}>
      <p style={titre}>Journal des échanges</p>
      {echanges.length === 0 ? <p style={{ margin: "0 0 8px", fontSize: ".76rem", color: "#94a3b8" }}>Aucun échange enregistré.</p> : (
        <ul style={{ listStyle: "none", margin: "0 0 10px", padding: 0, maxHeight: 180, overflowY: "auto" }}>
          {echanges.map((e, i) => (
            <li key={e._id || i} style={{ fontSize: ".76rem", padding: "5px 0", borderBottom: "1px solid #f1f5f9" }}>
              <strong>{fmtJour(e.date)}</strong> · {CANAUX[e.canal] || e.canal}{e.par ? ` · ${e.par.firstName || ""} ${e.par.lastName || ""}` : ""}
              <div style={{ color: "#334155", whiteSpace: "pre-wrap" }}>{e.resume}</div>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 8 }}>
        <label style={{ fontSize: ".72rem", color: "#64748b" }}>Canal
          <select aria-label="Canal de l'échange" value={f.canal} onChange={(e) => setF((x) => ({ ...x, canal: e.target.value }))} style={champ}>
            {Object.entries(CANAUX).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label style={{ fontSize: ".72rem", color: "#64748b" }}>Date (aujourd'hui par défaut)
          <input type="date" value={f.date} onChange={(e) => setF((x) => ({ ...x, date: e.target.value }))} style={champ} />
        </label>
        <label style={{ fontSize: ".72rem", color: "#64748b" }}>Prochaine action
          <input value={f.prochaineAction} onChange={(e) => setF((x) => ({ ...x, prochaineAction: e.target.value }))} placeholder="Envoyer la grille…" style={champ} />
        </label>
        <label style={{ fontSize: ".72rem", color: "#64748b" }}>Échéance
          <input type="date" value={f.nextFollowUpDate} onChange={(e) => setF((x) => ({ ...x, nextFollowUpDate: e.target.value }))} style={champ} />
        </label>
      </div>
      <textarea aria-label="Résumé de l'échange" rows={2} value={f.resume} onChange={(e) => setF((x) => ({ ...x, resume: e.target.value }))}
        placeholder="Ce qui a été dit, décidé ou promis" style={{ ...champ, marginTop: 8, resize: "vertical" }} />
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
        <button disabled={envoi} onClick={ajouter} style={{ padding: "6px 14px", border: "none", borderRadius: 8, background: "#0f1b3f", color: "#fff", fontWeight: 700, fontSize: ".76rem", cursor: envoi ? "not-allowed" : "pointer" }}>
          + Enregistrer l'échange
        </button>
      </div>
    </div>
  );
}

// Conversation WhatsApp du numéro de prospection (21/12/2026). Meta n'autorise
// un message libre que dans les 24 h qui suivent le dernier message du
// prospect : hors de cette fenêtre, le champ laisse place à l'appel.
const FENETRE_MS = 24 * 3600 * 1000;
const LONGUEUR_REPONSE = 1000;
const fmtHeure = (d) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const estEntrant = (e) => e.sens ? e.sens === "entrant" : /^(Réponse WhatsApp du prospect|Le prospect a répondu STOP)/.test(e.resume || "");
const texteBulle = (e) => {
  const cite = /« ([\s\S]*) »$/.exec(e.resume || "");
  return cite && /^(Réponse WhatsApp du prospect|Réponse envoyée sur WhatsApp)/.test(e.resume) ? cite[1] : e.resume;
};

export function ConversationWhatsApp({ crm, headers, onEnvoye, notifier, maintenant = Date.now() }) {
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  if (!crm?.campagne?.whatsappAt) return null;
  const messages = (crm.echanges || []).filter((e) => e.canal === "whatsapp").sort((a, b) => new Date(a.date) - new Date(b.date));
  const recu = crm.campagne.whatsappReponseAt;
  const finFenetre = recu ? new Date(recu).getTime() + FENETRE_MS : 0;
  const ouverte = finFenetre > maintenant;
  const desinscrit = Boolean(crm.campagne.desinscritAt);
  const envoyerReponse = async () => {
    if (!texte.trim()) { notifier("Écrivez votre réponse.", "error"); return; }
    setEnvoi(true);
    try {
      await envoyer(`/api/partner-crm/admin/${crm._id}/whatsapp/repondre`, headers, "POST", { texte });
      notifier("Réponse envoyée sur WhatsApp", "success");
      setTexte("");
      onEnvoye();
    } catch (e) { notifier(e.message, "error"); }
    setEnvoi(false);
  };
  return (
    <div style={boite} aria-label="Conversation WhatsApp">
      <p style={titre}>Conversation WhatsApp (numéro de prospection)</p>
      <ul style={{ listStyle: "none", margin: "0 0 10px", padding: 0, maxHeight: 260, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
        {messages.map((e, i) => {
          const entrant = estEntrant(e);
          return (
            <li key={e._id || i} style={{ alignSelf: entrant ? "flex-start" : "flex-end", maxWidth: "85%", background: entrant ? "#f1f5f9" : "#dcfce7", borderRadius: 10, padding: "6px 10px", fontSize: ".78rem", color: "#0f1b3f" }}>
              <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{texteBulle(e)}</div>
              <div style={{ fontSize: ".66rem", color: "#64748b", marginTop: 2, textAlign: entrant ? "left" : "right" }}>
                {entrant ? "Prospect" : (e.par ? `${e.par.firstName || ""} ${e.par.lastName || ""}`.trim() || "VIT AUTO" : "VIT AUTO")} · {fmtHeure(e.date)}
              </div>
            </li>
          );
        })}
      </ul>
      {desinscrit ? (
        <p style={{ margin: 0, fontSize: ".76rem", color: "#991b1b" }}>Le prospect a demandé l'arrêt des messages : aucune réponse possible.</p>
      ) : ouverte ? (
        <>
          <textarea aria-label="Réponse WhatsApp" rows={3} maxLength={LONGUEUR_REPONSE} value={texte} onChange={(e) => setTexte(e.target.value)}
            placeholder="Votre réponse au prospect" style={{ ...champ, resize: "vertical" }} />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: ".7rem", color: "#64748b" }}>Réponse possible jusqu'au {fmtHeure(finFenetre)} · {texte.length}/{LONGUEUR_REPONSE}</span>
            <button disabled={envoi || !texte.trim()} onClick={envoyerReponse} style={{ minHeight: 44, padding: "0 16px", border: "none", borderRadius: 8, background: "#15803d", color: "#fff", fontWeight: 700, fontSize: ".78rem", cursor: envoi || !texte.trim() ? "not-allowed" : "pointer", opacity: envoi || !texte.trim() ? 0.6 : 1 }}>
              {envoi ? "Envoi…" : "Envoyer sur WhatsApp"}
            </button>
          </div>
        </>
      ) : (
        <p style={{ margin: 0, fontSize: ".76rem", color: "#475569" }}>
          {recu ? "Plus de 24 h depuis le dernier message du prospect : WhatsApp n'autorise plus de message libre. Appelez-le."
            : "Le prospect n'a pas encore répondu. Dès qu'il écrit, vous pourrez lui répondre ici pendant 24 h."}
        </p>
      )}
    </div>
  );
}

export function Abandon({ crm, headers, onFait, notifier }) {
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState("");
  if (crm.statut === "ABANDONNE") {
    return <p style={{ fontSize: ".76rem", color: "#b91c1c", margin: "0 0 12px" }}>Abandonné — motif : {crm.motifAbandon || "non précisé"}</p>;
  }
  const valider = async () => {
    try {
      await envoyer(`/api/partner-crm/admin/${crm._id}/statut`, headers, "PATCH", { statut: "ABANDONNE", motif });
      notifier("Prospect marqué abandonné", "success");
      setOuvert(false); setMotif("");
      onFait();
    } catch (e) { notifier(e.message, "error"); }
  };
  return ouvert ? (
    <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
      <input aria-label="Motif de l'abandon" value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Motif (obligatoire)" style={{ ...champ, flex: 1 }} />
      <button onClick={valider} disabled={!motif.trim()} style={{ padding: "6px 12px", border: "none", borderRadius: 8, background: "#b91c1c", color: "#fff", fontWeight: 700, fontSize: ".76rem" }}>Confirmer</button>
      <button onClick={() => setOuvert(false)} style={{ padding: "6px 12px", border: "1px solid #e2e8f0", borderRadius: 8, background: "#fff", fontSize: ".76rem" }}>Annuler</button>
    </div>
  ) : (
    <button onClick={() => setOuvert(true)} style={{ marginBottom: 12, padding: "5px 12px", border: "1px solid #fecaca", borderRadius: 8, background: "#fff", color: "#b91c1c", fontWeight: 700, fontSize: ".74rem", cursor: "pointer" }}>
      Marquer abandonné…
    </button>
  );
}

// Prospect importé (campagne de recrutement, 19/12/2026) : canal conseillé et
// liens directs pour le premier contact. Le contact lui-même se trace ensuite
// dans le journal des échanges.
const CANAL_CONSEILLE = { email: "E-mail", whatsapp: "WhatsApp", phone: "Téléphone" };
const lien = { display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 12px", borderRadius: 8, background: "#f1f5f9", color: "#0f1b3f", fontWeight: 700, fontSize: ".78rem", textDecoration: "none" };
// `sansRaccourcis` : la fiche 360° affiche déjà Appeler / WhatsApp / E-mail dans son bandeau.
export function ContactsProspect({ crm, sansRaccourcis = false }) {
  const tel = String(crm?.contactTel || "").replace(/[^\d+]/g, "");
  // Désinscrit (campagne e-mail) : opposition à la prospection — on retire les
  // raccourcis de contact pour ne pas le relancer par un autre canal.
  const desinscrit = crm?.campagne?.desinscritAt;
  if (desinscrit) {
    return (
      <div role="note" style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 10, marginBottom: 12, fontSize: ".8rem", color: "#991b1b" }}>
        A demandé à ne plus être contacté (désinscription le {new Date(desinscrit).toLocaleDateString("fr-FR")}). Ne pas relancer.
      </div>
    );
  }
  const liens = [
    !sansRaccourcis && crm?.contactEmail && ["E-mail", `mailto:${crm.contactEmail}`],
    !sansRaccourcis && tel && /^\+212[67]/.test(tel) && ["WhatsApp", `https://wa.me/${tel.replace("+", "")}`],
    !sansRaccourcis && tel && ["Appeler", `tel:${tel}`],
    crm?.liens?.ficheGoogle && ["Fiche Google", crm.liens.ficheGoogle],
    crm?.liens?.facebook && ["Facebook", crm.liens.facebook],
    crm?.liens?.instagram && ["Instagram", crm.liens.instagram],
  ].filter(Boolean);
  if (!crm?.canalConseille && !liens.length && !crm?.adresse) return null;
  return (
    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, marginBottom: 12, fontSize: ".8rem", color: "#0f1b3f" }}>
      {crm.canalConseille && <div style={{ marginBottom: 6 }}>Premier contact conseillé : <strong>{CANAL_CONSEILLE[crm.canalConseille]}</strong>
        {crm.noteGoogle != null && <span style={{ color: "#64748b" }}> · note Google {String(crm.noteGoogle).replace(".", ",")} ({crm.avisGoogle || 0} avis)</span>}</div>}
      {crm.adresse && <div style={{ marginBottom: 6, color: "#475569" }}>{crm.adresse}</div>}
      {liens.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {liens.map(([l, href]) => (
            <a key={l} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" style={lien}>{l}</a>
          ))}
        </div>
      )}
    </div>
  );
}
