import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, FileSignature, Download, Send, Lock, PenLine } from "lucide-react";
import { downloadAuthFile } from "../../utils/downloadAuthFile";

// Documents pro (2026-11-30) — sur une réservation :
//   partenaire : générer le contrat de location, émettre la facture, envoyer,
//                télécharger, annuler ;
//   client     : consulter, signer le contrat, télécharger.
// Les documents sont émis AU NOM du partenaire ; VIT AUTO fournit l'outil.
const boite = { background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", marginTop: 10, display: "grid", gap: 10, fontSize: ".88rem", color: "#0f1b3f" };
const bouton = (plein = true) => ({ minHeight: 44, padding: "0 14px", borderRadius: 10, border: plein ? "none" : "1.5px solid #cbd5e1", background: plein ? "#0f1b3f" : "#fff", color: plein ? "#fff" : "#0f1b3f", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 });
const champ = { minHeight: 40, padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: ".86rem", width: "100%", boxSizing: "border-box" };
const STATUTS = { brouillon: "Brouillon (non envoyé)", envoye: "Envoyé au client", consulte: "Consulté par le client", signe: "Signé par le client", annule: "Annulé" };
const NOMS = { contrat_location: "Contrat de location", facture: "Facture" };

async function appel(url, token, options = {}) {
  const r = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, statut: r.status, d };
}

function telecharger(doc, token) {
  return downloadAuthFile(`/api/documents-pro/${doc._id}/pdf`, `${doc.type === "facture" ? "facture" : "contrat"}-${doc.numero}.pdf`, token);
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
        <button type="button" style={bouton()} disabled={vide || envoi} onClick={() => onSigne(toile.current.toDataURL("image/png"))}><PenLine size={16} aria-hidden="true" /> Signer le contrat</button>
        <button type="button" style={bouton(false)} onClick={effacer}>Effacer</button>
      </div>
    </div>
  );
}

export default function DocumentsReservation({ bookingId, token, role, typeReservation, statutReservation }) {
  const [etat, setEtat] = useState({ chargement: true, documents: [], droits: null });
  const [message, setMessage] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [form, setForm] = useState({ immatriculation: "", kilometrageDepart: "", carburantDepart: "Plein" });
  const [signerId, setSignerId] = useState(null);

  const charger = useCallback(async () => {
    const { ok, d } = await appel(`/api/documents-pro/reservation/${bookingId}`, token);
    setEtat({ chargement: false, documents: ok ? d.documents || [] : [], droits: d.droits || null });
  }, [bookingId, token]);
  useEffect(() => { if (bookingId && token) charger(); }, [bookingId, token, charger]);

  const partenaire = role === "partenaire";
  const enAttente = ["pending", "cancelled"].includes(statutReservation);
  const contratPossible = typeReservation === "location";
  const facturePossible = ["location", "chauffeur", "activite"].includes(typeReservation);
  if (!contratPossible && !facturePossible) return null;
  if (etat.chargement) return null;
  const actifs = etat.documents.filter((x) => x.statut !== "annule");
  const contrat = actifs.find((x) => x.type === "contrat_location");
  const facture = actifs.find((x) => x.type === "facture");
  if (!partenaire && !actifs.length) return null;

  const agir = async (url, corps, succes) => {
    setEnvoi(true); setMessage(null);
    const { ok, d } = await appel(url, token, { method: "POST", body: JSON.stringify(corps || {}) });
    setEnvoi(false);
    setMessage({ ok, texte: ok ? succes : (d.message || "Action impossible.") , manque: d.manque });
    if (ok) await charger();
    return ok;
  };

  const ligneDocument = (doc) => (
    <div key={doc._id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 10px" }}>
      <span style={{ display: "grid" }}>
        <strong>{NOMS[doc.type]} {doc.numero}</strong>
        <span style={{ color: doc.statut === "signe" ? "#047857" : "#475569", fontSize: ".8rem" }}>{STATUTS[doc.statut]}</span>
      </span>
      <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={bouton(false)} onClick={() => telecharger(doc, token)}><Download size={16} aria-hidden="true" /> PDF</button>
        {partenaire && doc.statut === "brouillon" && (
          <button type="button" style={bouton()} disabled={envoi || !etat.droits?.documentsClient}
            title={etat.droits?.documentsClient ? "" : "Inclus à partir du palier Essentiel"}
            onClick={() => agir(`/api/documents-pro/${doc._id}/envoi`, {}, "Envoyé dans l'espace du client.")}><Send size={16} aria-hidden="true" /> Envoyer au client</button>
        )}
        {partenaire && doc.statut !== "signe" && (
          <button type="button" style={bouton(false)} disabled={envoi} onClick={() => {
            const motif = window.prompt("Motif de l'annulation (le numéro ne sera pas réutilisé) :");
            if (motif) agir(`/api/documents-pro/${doc._id}/annulation`, { motif }, "Document annulé. Vous pouvez en émettre un nouveau.");
          }}>Annuler</button>
        )}
        {!partenaire && doc.type === "contrat_location" && ["envoye", "consulte"].includes(doc.statut) && (
          <button type="button" style={bouton()} onClick={() => setSignerId(signerId === doc._id ? null : doc._id)}><FileSignature size={16} aria-hidden="true" /> Lire et signer</button>
        )}
      </span>
      {!partenaire && signerId === doc._id && (
        <div style={{ width: "100%", display: "grid", gap: 8 }}>
          <span style={{ color: "#475569" }}>Téléchargez et lisez le contrat, puis signez ci-dessous. Votre signature, la date et l'heure sont enregistrées.</span>
          <PaveSignature envoi={envoi} onSigne={async (image) => {
            if (await agir(`/api/documents-pro/${doc._id}/signature`, { signature: image }, "Contrat signé. Le partenaire est prévenu.")) setSignerId(null);
          }} />
        </div>
      )}
    </div>
  );

  return (
    <section style={boite} aria-label="Documents de la réservation">
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><FileText size={16} aria-hidden="true" /> {partenaire ? "Documents pour le client" : "Vos documents"}</strong>
      {actifs.map(ligneDocument)}

      {partenaire && enAttente && <span style={{ color: "#475569" }}>Contrat et facture s'émettent une fois la demande acceptée.</span>}

      {partenaire && !enAttente && contratPossible && !contrat && (
        <div style={{ display: "grid", gap: 8 }}>
          <span style={{ fontWeight: 700 }}>Contrat de location</span>
          <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
            <label style={{ display: "grid", gap: 4 }}>Immatriculation<input style={champ} value={form.immatriculation} onChange={(e) => setForm({ ...form, immatriculation: e.target.value })} placeholder="12345-A-6" /></label>
            <label style={{ display: "grid", gap: 4 }}>Kilométrage au départ<input style={champ} inputMode="numeric" value={form.kilometrageDepart} onChange={(e) => setForm({ ...form, kilometrageDepart: e.target.value.replace(/\D/g, "") })} /></label>
            <label style={{ display: "grid", gap: 4 }}>Carburant au départ
              <select style={champ} value={form.carburantDepart} onChange={(e) => setForm({ ...form, carburantDepart: e.target.value })}>
                {["Plein", "3/4", "1/2", "1/4", "Réserve"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={bouton()} disabled={envoi}
              onClick={() => agir("/api/documents-pro/contrats", { bookingId, ...form, envoyer: !!etat.droits?.documentsClient },
                etat.droits?.documentsClient ? "Contrat envoyé au client pour signature." : "Contrat généré : téléchargez-le pour le faire signer sur place.")}>
              <FileSignature size={16} aria-hidden="true" /> {etat.droits?.documentsClient ? "Générer et envoyer au client" : "Générer le contrat"}
            </button>
          </div>
          {!etat.droits?.documentsClient && <span style={{ color: "#64748b", fontSize: ".8rem", display: "flex", gap: 6, alignItems: "center" }}><Lock size={14} aria-hidden="true" /> Envoi au client, signature en ligne et votre logo : inclus à partir du palier Essentiel.</span>}
        </div>
      )}

      {partenaire && !enAttente && facturePossible && !facture && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" style={bouton(!!etat.droits?.factureClient)} disabled={envoi || !etat.droits?.factureClient}
            onClick={() => agir("/api/documents-pro/factures", { bookingId }, "Facture émise et envoyée dans l'espace du client.")}>
            <FileText size={16} aria-hidden="true" /> Émettre la facture
          </button>
          {!etat.droits?.factureClient && <span style={{ color: "#64748b", fontSize: ".8rem", display: "flex", gap: 6, alignItems: "center" }}><Lock size={14} aria-hidden="true" /> Facture client : incluse à partir du palier Essentiel.</span>}
        </div>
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
