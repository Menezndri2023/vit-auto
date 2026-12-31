import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, FileSignature, Download, Send, Lock, PenLine, Undo2, Receipt, IdCard } from "lucide-react";
import { downloadAuthFile } from "../../utils/downloadAuthFile";
import { useI18n } from "../../context/I18nContext";

// Documents pro (lots 1 à 3, 2026-11-30) — sur un dossier :
//   partenaire : émettre les documents que le serveur déclare possibles
//                (`possibles`), envoyer, télécharger, annuler, émettre un avoir ;
//   client     : consulter, signer ceux qui se signent, télécharger.
// Source : réservation (location, chauffeur, loisirs, pièce), demande d'achat
// (`lead`) ou dossier d'import (`ie`). Aucune règle métier ici : le serveur dit
// ce qui est possible, à quel palier, et pourquoi pas encore.
//
// Réorganisé le 31/12/2026 (exploitant) : sur une réservation, trois choses
// distinctes et nommées — le reçu de réservation remis par VIT AUTO (prop
// `recu`), le contrat et les documents du PARTENAIRE (générés ou importés),
// et, côté partenaire, les pièces du client relevées à la réservation (prop
// `pieces`). VIT AUTO n'est pas partie au contrat : le reçu ne le remplace pas.
// Textes traduits (src/i18n/documentsReservation.js) ; les libellés venus du
// serveur (type de document, raison d'attente, message) restent les siens.
const boite = { background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", marginTop: 10, display: "grid", gap: 10, fontSize: ".88rem", color: "#0f1b3f" };
const bouton = (plein = true) => ({ minHeight: 44, padding: "0 14px", borderRadius: 10, border: plein ? "none" : "1.5px solid #cbd5e1", background: plein ? "#0f1b3f" : "#fff", color: plein ? "#fff" : "#0f1b3f", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 });
const champStyle = { minHeight: 40, padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: ".86rem", width: "100%", boxSizing: "border-box", fontFamily: "inherit" };
const note = { color: "#64748b", fontSize: ".8rem", display: "flex", gap: 6, alignItems: "center" };
const STATUTS = ["brouillon", "envoye", "consulte", "signe", "annule"];
const sousTitre = { fontWeight: 700, display: "flex", alignItems: "center", gap: 6, fontSize: ".84rem", color: "#334155" };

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
  const { t } = useI18n();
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
      <canvas ref={toile} width={600} height={180} aria-label={t("dres.zoneSignature")}
        style={{ width: "100%", maxWidth: 420, height: 126, background: "#fff", border: "1.5px dashed #94a3b8", borderRadius: 10, touchAction: "none" }}
        onMouseDown={debut} onMouseMove={suite} onMouseUp={fin} onMouseLeave={fin}
        onTouchStart={debut} onTouchMove={suite} onTouchEnd={fin} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" style={bouton()} disabled={vide || envoi} onClick={() => onSigne(toile.current.toDataURL("image/png"))}><PenLine size={16} aria-hidden="true" /> {t("dres.signer")}</button>
        <button type="button" style={bouton(false)} onClick={effacer}>{t("dres.effacer")}</button>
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
  const { t } = useI18n();
  const optionsPhase = p.type === "etat_des_lieux" ? ["depart", "retour"].filter((x) => !(p.phasesFaites || []).includes(x)) : null;
  const champs = p.champs || [];
  const [valeurs, setValeurs] = useState(() => Object.fromEntries(champs.map((c) => [c.nom,
    c.nom === "phase" ? optionsPhase?.[0] : c.defaut ?? (c.type === "select" && c.requis ? c.options?.[0] : "")])));
  const contrat = p.type === "contrat_location";
  const [ouvert, setOuvert] = useState(contrat);
  const doc = p.libelle.toLowerCase();
  const libelleBouton = contrat
    ? t(envoiOuvert ? "dres.genererEnvoyer" : "dres.genererContrat")
    : t(p.financier ? "dres.emettreX" : envoiOuvert ? "dres.emettreEnvoyerX" : "dres.genererX", { doc });
  const emettre = () => onEmettre(p, Object.fromEntries(Object.entries(valeurs).filter(([, v]) => v !== "" && v != null)));

  if (!p.ouvert) {
    return <span style={note}><Lock size={14} aria-hidden="true" /> {t(p.type === "facture" ? "dres.verrouF" : "dres.verrouM", { doc: p.libelle, formule: t(p.palier === "Premium" ? "fen.verrou.premium" : "fen.verrou.pro") })}</span>;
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
          {!contrat && <button type="button" style={bouton(false)} onClick={() => setOuvert(false)}>{t("dres.fermer")}</button>}
        </div>
        {contrat && !envoiOuvert && <span style={note}><Lock size={14} aria-hidden="true" /> {t("dres.verrouEnvoi")}</span>}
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

export default function DocumentsReservation({ source = "booking", sourceId, bookingId, token, role, typeReservation, recu = false, pieces = null }) {
  const { t } = useI18n();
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
  // Sur une réservation, le reçu VIT AUTO suffit à afficher le bloc : le
  // client doit savoir ce qu'il a déjà, et ce qui viendra du partenaire.
  const reservation = source === "booking";
  const avecRecu = reservation && recu;
  const avecPieces = reservation && partenaire && pieces;
  if (!partenaire && !visibles.length && !avecRecu) return null;
  if (partenaire && !visibles.length && !etat.possibles.length && !avecRecu && !avecPieces) return null;
  const envoiOuvert = !!etat.droits?.documentsClient;

  const agir = async (chemin, corps, succes) => {
    setEnvoi(true); setMessage(null);
    const { ok, d } = await appel(chemin, token, { method: "POST", body: JSON.stringify(corps || {}) });
    setEnvoi(false);
    setMessage({ ok, texte: ok ? succes : (d.message || t("dres.impossible")), manque: d.manque });
    if (ok) await charger();
    return ok;
  };
  const emettre = (p, valeurs) => {
    const corps = { type: p.type, source: { kind: source, id }, ...valeurs, ...(p.financier ? {} : { envoyer: envoiOuvert }) };
    const succes = t(p.financier || envoiOuvert ? "dres.okEmisEnvoye" : "dres.okGenere", { doc: p.libelle });
    return agir("/api/documents-pro/emission", corps, succes);
  };

  const ligneDocument = (doc) => (
    <div key={doc._id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 10px", opacity: doc.statut === "annule" ? 0.6 : 1 }}>
      <span style={{ display: "grid" }}>
        <strong>{doc.libelle || t("dres.document")} {doc.numero}</strong>
        <span style={{ color: doc.statut === "signe" ? "#047857" : "#475569", fontSize: ".8rem" }}>
          {partenaire && !doc.client && doc.statut !== "annule" ? t("dres.aRemettre") : STATUTS.includes(doc.statut) ? t(`dres.statut.${doc.statut}`) : null}
        </span>
      </span>
      <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={bouton(false)} onClick={() => telecharger(doc, token)}><Download size={16} aria-hidden="true" /> PDF</button>
        {partenaire && doc.statut === "brouillon" && doc.client && (
          <button type="button" style={bouton()} disabled={envoi || !envoiOuvert}
            title={envoiOuvert ? "" : t("dres.inclusPro")}
            onClick={() => agir(`/api/documents-pro/${doc._id}/envoi`, {}, t("dres.okEnvoye"))}><Send size={16} aria-hidden="true" /> {t("dres.envoyer")}</button>
        )}
        {partenaire && doc.type === "facture" && doc.statut !== "annule" && (
          <button type="button" style={bouton(false)} disabled={envoi} onClick={() => setAvoir(avoir?.factureId === doc._id ? null : { factureId: doc._id, montant: "", motif: "" })}><Undo2 size={16} aria-hidden="true" /> {t("dres.avoir")}</button>
        )}
        {partenaire && doc.statut !== "signe" && doc.statut !== "annule" && (
          <button type="button" style={bouton(false)} disabled={envoi} onClick={() => {
            const motif = window.prompt(t("dres.motifAnnulation"));
            if (motif) agir(`/api/documents-pro/${doc._id}/annulation`, { motif }, t("dres.okAnnule"));
          }}>{t("dres.annuler")}</button>
        )}
        {!partenaire && doc.signable && ["envoye", "consulte"].includes(doc.statut) && (
          <button type="button" style={bouton()} onClick={() => setSignerId(signerId === doc._id ? null : doc._id)}><FileSignature size={16} aria-hidden="true" /> {t("dres.lireSigner")}</button>
        )}
      </span>
      {partenaire && avoir?.factureId === doc._id && (
        <div style={{ width: "100%", display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <label style={{ display: "grid", gap: 4 }}>{t("dres.montantAvoir", { devise: doc.devise })}
            <input style={champStyle} inputMode="decimal" value={avoir.montant} onChange={(e) => setAvoir({ ...avoir, montant: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") })} />
          </label>
          <label style={{ display: "grid", gap: 4 }}>{t("dres.motif")}
            <input style={champStyle} maxLength={200} value={avoir.motif} onChange={(e) => setAvoir({ ...avoir, motif: e.target.value })} placeholder={t("dres.motifExemple")} />
          </label>
          <div style={{ display: "flex", alignItems: "end" }}>
            <button type="button" style={bouton()} disabled={envoi || !(Number(avoir.montant) > 0) || avoir.motif.trim().length < 3}
              onClick={async () => { if (await agir(`/api/documents-pro/${doc._id}/avoir`, { montant: Number(avoir.montant), motif: avoir.motif }, t("dres.okAvoir"))) setAvoir(null); }}>
              {t("dres.emettreAvoir")}
            </button>
          </div>
        </div>
      )}
      {!partenaire && signerId === doc._id && (
        <div style={{ width: "100%", display: "grid", gap: 8 }}>
          <span style={{ color: "#475569" }}>{t("dres.signerAide")}</span>
          <PaveSignature envoi={envoi} onSigne={async (image) => {
            if (await agir(`/api/documents-pro/${doc._id}/signature`, { signature: image }, t("dres.okSigne"))) setSignerId(null);
          }} />
        </div>
      )}
    </div>
  );

  // Un outil fermé s'annonce comme tel, même s'il ne serait pas encore
  // possible : inutile d'expliquer une étape que le palier ne permet pas.
  const possibles = etat.possibles.filter((p) => !p.raison || !p.ouvert);
  const plusTard = etat.possibles.filter((p) => p.raison && p.ouvert && p.raison !== "non applicable");

  const libellePiece = (type) => (["cni", "passport", "permis"].includes(String(type || "").toLowerCase()) ? t(`dres.pieces.${String(type).toLowerCase()}`) : String(type || "").toUpperCase());
  const lignesPieces = avecPieces ? [
    pieces.idNumber && `${libellePiece(pieces.idType)} ${t("dres.pieces.numero", { n: pieces.idNumber })}`,
    pieces.passportNumber && String(pieces.idType || "").toLowerCase() !== "passport" && `${t("dres.pieces.passport")} ${t("dres.pieces.numero", { n: pieces.passportNumber })}`,
    pieces.licenseNumber && `${t("dres.pieces.permis")} ${t("dres.pieces.numero", { n: pieces.licenseNumber })}`,
  ].filter(Boolean) : [];
  const titre = reservation ? t("dres.titre") : t(partenaire ? "dres.titreDossier" : "dres.titreDossierClient");

  return (
    <section style={boite} aria-label={titre}>
      <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><FileText size={16} aria-hidden="true" /> {titre}</strong>

      {avecRecu && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 10px" }}>
          <span style={{ display: "grid" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6 }}><Receipt size={16} aria-hidden="true" /> {t("dres.recu.titre")}</strong>
            <span style={{ color: "#475569", fontSize: ".8rem" }}>{t(partenaire ? "dres.recu.notePart" : "dres.recu.noteClient")}</span>
          </span>
          <Link to={`/contract/${id}`} target="_blank" rel="noopener noreferrer" style={{ ...bouton(false), textDecoration: "none" }}>{t("dres.recu.voir")}</Link>
        </div>
      )}

      {reservation && (avecRecu || avecPieces) && (visibles.length > 0 || partenaire) && (
        <span style={sousTitre}><FileSignature size={15} aria-hidden="true" /> {t(partenaire ? "dres.part.titre" : "dres.part.titreClient")}</span>
      )}
      {visibles.map(ligneDocument)}
      {reservation && !partenaire && avecRecu && !visibles.length && <span style={note}>{t("dres.part.aucunClient")}</span>}

      {partenaire && possibles.map((p) => <Emission key={p.type} p={p} envoiOuvert={envoiOuvert} envoi={envoi} onEmettre={emettre} />)}
      {partenaire && plusTard.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18, color: "#475569", fontSize: ".82rem" }}>
          {plusTard.map((p) => <li key={p.type}>{p.raison}</li>)}
        </ul>
      )}
      {partenaire && reservation && etat.droits?.contratTeleverse && etat.possibles.some((p) => p.type === "contrat_location") && (
        <span style={note}>{t("dres.part.importer")}</span>
      )}

      {avecPieces && (
        <div style={{ display: "grid", gap: 4, borderTop: "1px solid #e2e8f0", paddingTop: 8 }}>
          <span style={sousTitre}><IdCard size={15} aria-hidden="true" /> {t("dres.pieces.titre")}</span>
          {lignesPieces.length ? lignesPieces.map((l) => <span key={l}>{l}</span>) : <span style={note}>{t("dres.pieces.aucune")}</span>}
          {lignesPieces.length > 0 && <span style={note}>{t("dres.pieces.note")}</span>}
        </div>
      )}

      {message && (
        <span role="status" style={{ color: message.ok ? "#047857" : "#b91c1c" }}>
          {message.texte}
          {message.manque?.length > 0 && <> {t("dres.completez")}</>}
        </span>
      )}
    </section>
  );
}
