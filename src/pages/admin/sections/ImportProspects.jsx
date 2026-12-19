import { useState } from "react";
import { lireCsv } from "../../../utils/csv";

// Import d'un fichier de prospects dans le CRM partenaires (19/12/2026,
// campagne de recrutement). Deux temps : « Vérifier » (simulation côté
// serveur, rien n'est écrit) puis « Importer » ; doublons et partenaires déjà
// inscrits sont écartés et listés, jamais fusionnés.

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const sourceParDefaut = () => { const d = new Date(); return `Google Maps — ${MOIS[d.getMonth()]} ${d.getFullYear()}`; };
const CANAUX = { email: "e-mail", whatsapp: "WhatsApp (mobile)", phone: "téléphone seul", aucun: "aucun contact" };
const champ = { padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44, boxSizing: "border-box" };

export default function ImportProspects({ headers, showToast, onImporte, onFermer, pays = [] }) {
  const [lignes, setLignes] = useState(null);
  const [nomFichier, setNomFichier] = useState("");
  const [source, setSource] = useState(sourceParDefaut);
  const [codePays, setCodePays] = useState("MA");
  const [rapport, setRapport] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  const choisir = (fichier) => {
    setRapport(null); setErreur(""); setLignes(null); setNomFichier(fichier?.name || "");
    if (!fichier) return;
    if (fichier.size > 5 * 1024 * 1024) { setErreur("Fichier trop lourd (5 Mo au plus)."); return; }
    const lecteur = new FileReader();
    lecteur.onload = () => {
      const l = lireCsv(lecteur.result);
      if (!l.length) setErreur("Aucune ligne lue : le fichier doit être un CSV avec une ligne d'en-tête.");
      else if (!("entreprise" in l[0])) setErreur("Colonne « entreprise » introuvable dans l'en-tête.");
      else setLignes(l);
    };
    lecteur.readAsText(fichier, "utf-8");
  };

  const envoyer = async (simulation) => {
    setEnvoi(true); setErreur("");
    try {
      const r = await fetch("/api/partner-crm/admin/import", {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ lignes, source, pays: codePays, simulation }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Import impossible.");
      setRapport(d);
      if (!simulation) {
        showToast?.(`${d.crees} prospect(s) importé(s).`, "success");
        onImporte?.();
      }
    } catch (e) { setErreur(e.message); }
    finally { setEnvoi(false); }
  };

  const ecartees = rapport ? [
    ...rapport.doublons.map((d) => `Ligne ${d.ligne} — ${d.entreprise} : ${d.raison}`),
    ...rapport.dejaPartenaires.map((d) => `Ligne ${d.ligne} — ${d.entreprise} : déjà partenaire`),
    ...rapport.invalides.map((d) => `Ligne ${d.ligne} : ${d.raison}`),
  ] : [];

  return (
    <div style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 4px", fontSize: ".95rem", fontWeight: 800, color: "#0f1b3f" }}>Importer un fichier de prospects</h3>
      <p style={{ margin: "0 0 12px", fontSize: ".8rem", color: "#64748b" }}>
        CSV avec une colonne « entreprise » (et, si possible : ville, metier, telephone, email, site, facebook, instagram, note, avis, place_id).
        La vérification ne crée rien ; les doublons et les partenaires déjà inscrits sont écartés.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 10, marginBottom: 12 }}>
        <label style={{ fontSize: ".78rem", color: "#334155" }}>Fichier
          <input type="file" accept=".csv,text/csv" aria-label="Fichier de prospects" onChange={(e) => choisir(e.target.files?.[0])} style={{ ...champ, width: "100%" }} />
        </label>
        <label style={{ fontSize: ".78rem", color: "#334155" }}>Origine
          <input value={source} onChange={(e) => setSource(e.target.value)} aria-label="Origine des prospects" style={{ ...champ, width: "100%" }} />
        </label>
        <label style={{ fontSize: ".78rem", color: "#334155" }}>Pays par défaut
          <select value={codePays} onChange={(e) => setCodePays(e.target.value)} aria-label="Pays par défaut" style={{ ...champ, width: "100%" }}>
            {(pays.length ? pays : [{ code: "MA", name: "Maroc" }]).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
        </label>
      </div>
      {lignes && <p style={{ fontSize: ".82rem", color: "#0f1b3f", margin: "0 0 10px" }}>{nomFichier} : {lignes.length} ligne(s) lue(s).</p>}
      {erreur && <p role="alert" style={{ color: "#b91c1c", fontSize: ".82rem", margin: "0 0 10px" }}>{erreur}</p>}

      {rapport && (
        <div role="status" style={{ background: rapport.simulation ? "#f8fafc" : "#ecfdf5", borderRadius: 10, padding: 12, marginBottom: 12, fontSize: ".82rem", color: "#0f1b3f" }}>
          <strong>{rapport.simulation ? `${rapport.aCreer} prospect(s) à créer` : `${rapport.crees} prospect(s) créé(s)`}</strong> sur {rapport.total} ligne(s)
          {" · "}{rapport.doublons.length} doublon(s) · {rapport.dejaPartenaires.length} déjà partenaire(s) · {rapport.invalides.length} ligne(s) invalide(s)
          <div style={{ marginTop: 6, color: "#475569" }}>
            Premier contact conseillé : {Object.entries(rapport.parCanal).filter(([, n]) => n > 0).map(([c, n]) => `${n} par ${CANAUX[c]}`).join(", ") || "—"}
          </div>
          {ecartees.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary style={{ cursor: "pointer" }}>Lignes écartées</summary>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {ecartees
                  .map((t) => <li key={t}>{t}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" disabled={!lignes || envoi} onClick={() => envoyer(true)}
          style={{ ...champ, background: "#f1f5f9", fontWeight: 700, cursor: lignes ? "pointer" : "not-allowed" }}>
          Vérifier le fichier
        </button>
        <button type="button" disabled={!rapport?.simulation || !rapport.aCreer || envoi} onClick={() => envoyer(false)}
          style={{ ...champ, background: "#0f1b3f", color: "#fff", border: "none", fontWeight: 700, cursor: rapport?.simulation && rapport.aCreer ? "pointer" : "not-allowed" }}>
          {rapport?.simulation && rapport.aCreer ? `Importer ${rapport.aCreer} prospect(s)` : "Importer"}
        </button>
        <button type="button" onClick={onFermer} style={{ ...champ, background: "none", border: "none", color: "#64748b", cursor: "pointer" }}>Fermer</button>
      </div>
    </div>
  );
}
