import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, FileSignature, Download, Send, Lock, PenLine, Undo2 } from "lucide-react";
import { downloadAuthFile } from "../../utils/downloadAuthFile";

// Documents pro (lots 1 à 3, 2026-11-30) — sur un dossier :
//   partenaire : émettre les documents que le serveur déclare possibles
//                (`possibles`), envoyer, télécharger, annuler, émettre un avoir ;
//   client     : consulter, signer ceux qui se signent, télécharger.
// Source : réservation (location, chauffeur, loisirs, pièce), demande d'achat
// (`lead`) ou dossier d'import (`ie`). Aucune règle métier ici : le serveur dit
// ce qui est possible, à quel palier, et pourquoi pas encore.
const boite = { background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", marginTop: 10, display: "grid", gap: 10, fontSize: ".88rem", color: "#0f1b3f" };
const bouton = (plein = true) => ({ minHeight: 44, padding: "0 14px", borderRadius: 10, border: plein ? "none" : "1.5px solid #cbd5e1", background: plein ? "#0f1b3f" : "#fff", color: plein ? "#fff" : "#0f1b3f", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 });
const champStyle = { minHeight: 40, padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: ".86rem", width: "100%", boxSizing: "border-box", fontFamily: "inherit" };
const note = { color: "#64748b", fontSize: ".8rem", display: "flex", gap: 6, alignItems: "center" };
const STATUTS = { brouillon: "Brouillon (non envoyé)", envoye: "Envoyé au client", consulte: "Consulté par le client", signe: "Signé par le client", annule: "Annulé" };

async function appel(url, token, options = {}) {
  const r = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, statut: r.status, d };
}

function telecharger(doc, token) {
  return downloadAuthFile(`/api/documents-pro/${doc._id}/pdf`, `${doc.numero}.pdf`, token);
}

/** Pavé de signature au doigt ou à la souris. */
function PaveSignature({ onSigne, envoi }) {
  const toile = useRef(null);
  const trace = useRef(false);
  const [vide, setVide] = useState(true);
  const position = (e) => {
    const r = toile.current.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    return { x: (p.clientX - r.left) * (toile.current.width / r.width), y: (p.clientY - r.top) * (toile.current.height / r.height) };
  };
  const debut = (e) => { trace.current = true; const ctx = toile.current.getContext("2d"); const { x, y } = position(e); ctx.beginPath(); ctx.moveTo(x, y); };
  const suite = (e) => {
    if (!trace.current) return;
    e.preventDefault();
    const ctx = toile.current.getContext("2d");
    ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.strokeStyle = "#0f1b3f";
    const { x, y } = position(e); ctx.lineTo(x, y); ctx.stroke(); setVide(false);
  };
  const fin = () => { trace.current = false; };
  const effacer = () => { toile.current.getContext("2d").clearRect(0, 0, toile.current.width, toile.current.height); setVide(true); };
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <canvas ref={toile} width={600} height={180} aria-label="Zone de signature"
        style={{ width: "100%", maxWidth: 420, height: 126, background: "#fff", border: "1.5px dashed #94a3b8", borderRadius: 10, touchAction: "none" }}
        onMouseDown={debut} onMouseMove={suite} onMouseUp={fin} onMouseLeave={fin}
        onTouchStart={debut} onTouchMove={suite} onTouchEnd={fin} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" style={bouton()} disabled={vide || envoi} onClick={() => onSigne(toile.current.toDataURL("image/png"))}><PenLine size={16} aria-hidden="true" /> Signer</button>
        <button type="button" style={bouton(false)} onClick={effacer}>Effacer</button>
      </div>
    </div>
  );
}

/** Champ d'un type, décrit par le serveur. */
function Champ({ c, valeur, onChange, options }) {
  const opts = options || c.options || [];
  return (
    <label style={{ display: "grid", gap: 4, gridColumn: c.type === "textarea" ? "1 / -1" : undefined }}>
      {c.libelle}{c.requis ? " *" : ""}
      {c.type === "select" ? (
        <select style={champStyle} value={valeur ?? ""} onChange={(e) => onChange(e.target.value)}>
          {!c.requis && <option value="">—</option>}
          {opts.map((o) => <option key={o} value={o}>{c.libelles?.[o] || o}</option>)}
        </select>
      ) : c.type === "textarea" ? (
        <textarea style={{ ...champStyle, minHeight: 64 }} maxLength={c.max || 1000} placeholder={c.placeholder || ""} value={valeur ?? ""} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input style={champStyle} type={c.type === "date" ? "date" : "text"} inputMode={c.type === "number" ? "decimal" : undefined}
          maxLength={c.max || 120} placeholder={c.placeholder || ""} value={valeur ?? ""}
          onChange={(e) => onChange(c.type === "number" ? e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") : e.target.value)} />
      )}
    </label>
  );
}

/** Émission d'un type possible : bouton, et formulaire s'il a des champs. */
function Emission({ p, envoiOuvert, envoi, onEmettre }) {
  const optionsPhase = p.type === "etat_des_lieux" ? ["depart", "retour"].filter((x) => !(p.phasesFaites || []).includes(x)) : null;
  const champs = p.champs || [];
  const [valeurs, setValeurs] = useState(() => Object.fromEntries(champs.map((c) => [c.nom,
    c.nom === "phase" ? optionsPhase?.[0] : c.defaut ?? (c.type === "select" && c.requis ? c.options?.[0] : "")])));
  const contrat = p.type === "contrat_location";
  const [ouvert, setOuvert] = useState(contrat);
  const libelleBouton = contrat
    ? (envoiOuvert ? "Générer et envoyer au client" : "Générer le contrat")
    : p.financier ? `Émettre : ${p.libelle.toLowerCase()}` : `${envoiOuvert ? "Émettre et envoyer" : "Générer"} : ${p.libelle.toLowerCase()}`;
  const emettre = () => onEmettre(p, Object.fromEntries(Object.entries(valeurs).filter(([, v]) => v !== "" && v != null)));

  if (!p.ouvert) {
    return <span style={note}><Lock size={14} aria-hidden="true" /> {p.libelle} : {p.type === "facture" ? "incluse" : "inclus"} dans {p.palier === "Premium" ? "la formule Premium" : "l'Espace Pro"}.</span>;
  }
  if (champs.length && ouvert) {
    return (
      <div style={{ display: "grid", gap: 8 }}>
        <span style={{ fontWeight: 700 }}>{p.libelle}</span>
        <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          {champs.map((c) => (
            <Champ key={c.nom} c={c} valeur={valeurs[c.nom]} options={c.nom === "phase" ? optionsPhase : null}
              onChange={(v) => setValeurs((x) => ({ ...x, [c.nom]: v }))} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={bouton()} disabled={envoi} onClick={emettre}><FileSignature size={16} aria-hidden="true" /> {libelleBouton}</button>
          {!contrat && <button type="button" style={bouton(false)} onClick={() => setOuvert(false)}>Fermer</button>}
        </div>
        {contrat && !envoiOuvert && <span style={note}><Lock size={14} aria-hidden="true" /> Envoi au client, signature en ligne et votre logo : inclus dans l'Espace Pro.</span>}
      </div>
    );
  }
  return (
    <div>
      <button type="button" style={bouton(p.financier)} disabled={envoi} onClick={() => (champs.length ? setOuvert(true) : emettre())}>
        <FileText size={16} aria-hidden="true" /> {champs.length ? p.libelle : libelleBouton}
      </button>
    </div>
  );
}

export default function DocumentsReservation({ source = "booking", sourceId, bookingId, token, role, typeReservation }) {
  const id = sourceId || bookingId;
  const [etat, setEtat] = useState({ chargement: true, documents: [], droits: null, possibles: [] });
  const [message, setMessage] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [signerId, setSignerId] = useState(null);
  const [avoir, setAvoir] = useState(null);   // { factureId, montant, motif }

  const url = source === "booking" ? `/api/documents-pro/reservation/${id}` : `/api/documents-pro/source/${source}/${id}`;
  const charger = useCallback(async () => {
    const { ok, d } = await appel(url, token);
    setEtat({ chargement: false, documents: ok ? d.documents || [] : [], droits: d.droits || null, possibles: ok ? d.possibles || [] : [] });
  }, [url, token]);
  useEffect(() => { if (id && token) charger(); }, [id, token, charger]);

  const partenaire = role === "partenaire";
  if (source === "booking" && typeReservation && !["location", "chauffeur", "activite", "piece"].includes(typeReservation)) return null;
  if (etat.chargement) return null;
  const visibles = etat.documents.filter((x) => x.statut !== "annule" || partenaire);
  if (!partenaire && !visibles.length) return null;
  if (partenaire && !visibles.length && !etat.possibles.length) return null;
  const envoiOuvert = !!etat.droits?.documentsClient;

  const agir = async (chemin, corps, succes) => {
    setEnvoi(true); setMessage(null);
    const { ok, d } = await appel(chemin, token, { method: "POST", body: JSON.stringify(corps || {}) });
    setEnvoi(false);
    setMessage({ ok, texte: ok ? succes : (d.message || "Action impossible."), manque: d.manque });
    if (ok) await charger();
    return ok;
  };
  const emettre = (p, valeurs) => {
    const corps = { type: p.type, source: { kind: source, id }, ...valeurs, ...(p.financier ? {} : { envoyer: envoiOuvert }) };
    const succes = p.financier || envoiOuvert ? `${p.libelle} : émis et envoyé dans l'espace du client.` : `${p.libelle} : généré. Téléchargez-le pour le remettre au client.`;
    return agir("/api/documents-pro/emission", corps, succes);
  };

  const ligneDocument = (doc) => (
    <div key={doc._id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 10px", opacity: doc.statut === "annule" ? 0.6 : 1 }}>
      <span style={{ display: "grid" }}>
        <strong>{doc.libelle || "Document"} {doc.numero}</strong>
        <span style={{ color: doc.statut === "signe" ? "#047857" : "#475569", fontSize: ".8rem" }}>
          {partenaire && !doc.client && doc.statut !== "annule" ? "À remettre au client (il n'a pas de compte VIT AUTO)" : STATUTS[doc.statut]}
        </span>
      </span>
      <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={bouton(false)} onClick={() => telecharger(doc, token)}><Download size={16} aria-hidden="true" /> PDF</button>
        {partenaire && doc.statut === "brouillon" && doc.client && (
          <button type="button" style={bouton()} disabled={envoi || !envoiOuvert}
            title={envoiOuvert ? "" : "Inclus dans l'Espace Pro"}
            onClick={() => agir(`/api/documents-pro/${doc._id}/envoi`, {}, "Envoyé dans l'espace du client.")}><Send size={16} aria-hidden="true" /> Envoyer au client</button>
        )}
        {partenaire && doc.type === "facture" && doc.statut !== "annule" && (
          <button type="button" style={bouton(false)} disabled={envoi} onClick={() => setAvoir(avoir?.factureId === doc._id ? null : { factureId: doc._id, montant: "", motif: "" })}><Undo2 size={16} aria-hidden="true" /> Avoir</button>
        )}
        {partenaire && doc.statut !== "signe" && doc.statut !== "annule" && (
          <button type="button" style={bouton(false)} disabled={envoi} onClick={() => {
            const motif = window.prompt("Motif de l'annulation (le numéro ne sera pas réutilisé) :");
            if (motif) agir(`/api/documents-pro/${doc._id}/annulation`, { motif }, "Document annulé. Vous pouvez en émettre un nouveau.");
          }}>Annuler</button>
        )}
        {!partenaire && doc.signable && ["envoye", "consulte"].includes(doc.statut) && (
          <button type="button" style={bouton()} onClick={() => setSignerId(signerId === doc._id ? null : doc._id)}><FileSignature size={16} aria-hidden="true" /> Lire et signer</button>
        )}
      </span>
      {partenaire && avoir?.factureId === doc._id && (
        <div style={{ width: "100%", display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <label style={{ display: "grid", gap: 4 }}>Montant de l'avoir ({doc.devise})
            <input style={champStyle} inputMode="decimal" value={avoir.montant} onChange={(e) => setAvoir({ ...avoir, montant: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") })} />
          </label>
          <label style={{ display: "grid", gap: 4 }}>Motif
            <input style={champStyle} maxLength={200} value={avoir.motif} onChange={(e) => setAvoir({ ...avoir, motif: e.target.value })} placeholder="Journée non consommée" />
          </label>
          <div style={{ display: "flex", alignItems: "end" }}>
            <button type="button" style={bouton()} disabled={envoi || !(Number(avoir.montant) > 0) || avoir.motif.trim().length < 3}
              onClick={async () => { if (await agir(`/api/documents-pro/${doc._id}/avoir`, { montant: Number(avoir.montant), motif: avoir.motif }, "Avoir émis et envoyé au client.")) setAvoir(null); }}>
              Émettre l'avoir
            </button>
          </div>
        </div>
      )}
      {!partenaire && signerId === doc._id && (
        <div style={{ width: "100%", display: "grid", gap: 8 }}>
          <span style={{ color: "#475569" }}>Téléchargez et lisez le document, puis signez ci-dessous. Votre signature, la date et l'heure sont enregistrées.</span>
          <PaveSignature envoi={envoi} onSigne={async (image) => {
            if (await agir(`/api/documents-pro/${doc._id}/signature`, { signature: image }, "Document signé. Le partenaire est prévenu.")) setSignerId(null);
          }} />
        </div>
      )}
    </div>
  );

  // Un outil fermé s'annonce comme tel, même s'il ne serait pas encore
  // possible : inutile d'expliquer une étape que le palier ne permet pas.
  const possibles = etat.possibles.filter((p) => !p.raison || !p.ouvert);
  const plusTard = etat.possibles.filter((p) => p.raison && p.ouvert && p.raison !== "non applicable");

  return (
    <section style={boite} aria-label="Documents du dossier">
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><FileText size={16} aria-hidden="true" /> {partenaire ? "Documents pour le client" : "Vos documents"}</strong>
      {visibles.map(ligneDocument)}

      {partenaire && possibles.map((p) => <Emission key={p.type} p={p} envoiOuvert={envoiOuvert} envoi={envoi} onEmettre={emettre} />)}
      {partenaire && plusTard.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18, color: "#475569", fontSize: ".82rem" }}>
          {plusTard.map((p) => <li key={p.type}>{p.raison}</li>)}
        </ul>
      )}

      {message && (
        <span role="status" style={{ color: message.ok ? "#047857" : "#b91c1c" }}>
          {message.texte}
          {message.manque?.length > 0 && <> Complétez-les dans l'onglet <strong>Documents</strong> de votre espace.</>}
        </span>
      )}
    </section>
  );
}
