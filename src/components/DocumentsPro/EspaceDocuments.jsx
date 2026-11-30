import { useEffect, useState } from "react";
import { FileText, Building2, Lock, Download, CheckCircle2, AlertTriangle, FileUp, Sheet } from "lucide-react";
import { downloadAuthFile } from "../../utils/downloadAuthFile";

// Onglet « Documents » de l'espace partenaire (2026-11-30) : identité légale
// imprimée sur ses contrats et factures, logo, TVA, clauses personnalisées,
// registre des documents émis ; lots 2-3 : contrat téléversé et export
// comptable (Business).
const carte = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 16, display: "grid", gap: 12 };
const champ = { minHeight: 42, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: ".9rem", width: "100%", boxSizing: "border-box", fontFamily: "inherit" };
const bouton = { minHeight: 44, padding: "0 16px", borderRadius: 10, border: "none", background: "#0f1b3f", color: "#fff", fontWeight: 700, cursor: "pointer" };
const STATUTS = { brouillon: "Brouillon", envoye: "Envoyé", consulte: "Consulté", signe: "Signé", annule: "Annulé" };
const NOMS = {
  contrat_location: "Contrat de location", etat_des_lieux: "État des lieux", facture: "Facture", avoir: "Avoir",
  devis: "Devis", bon_livraison: "Bon de livraison", ordre_mission: "Ordre de mission", decharge: "Décharge",
  bon_commande: "Bon de commande", recu_acompte: "Reçu d'acompte", proforma: "Proforma",
  mandat_import: "Mandat d'importation", liste_colisage: "Liste de colisage",
};
const verrou = (texte) => <span style={{ color: "#64748b", fontSize: ".82rem", display: "flex", gap: 6, alignItems: "center" }}><Lock size={14} aria-hidden="true" /> {texte}</span>;
const CHAMPS = [
  ["raisonSociale", "Raison sociale ou nom commercial *"], ["formeJuridique", "Forme juridique (SARL, auto-entrepreneur…)"],
  ["adresse", "Adresse *"], ["ville", "Ville"], ["telephone", "Téléphone imprimé"], ["email", "E-mail imprimé"],
  ["ice", "ICE *"], ["identifiantFiscal", "Identifiant fiscal (IF) *"], ["rc", "Registre du commerce (RC) *"], ["patente", "Taxe professionnelle (patente)"],
];

async function appel(url, token, options = {}) {
  const r = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } });
  return { ok: r.ok, d: await r.json().catch(() => ({})) };
}

export default function EspaceDocuments({ token }) {
  const [profil, setProfil] = useState(null);
  const [meta, setMeta] = useState({ manque: [], droits: {}, pays: "MA", clausesStandard: [] });
  const [documents, setDocuments] = useState([]);
  const [message, setMessage] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const annee = new Date().getFullYear();
  const [periode, setPeriode] = useState({ du: `${annee}-01-01`, au: new Date().toISOString().slice(0, 10) });

  useEffect(() => {
    if (!token) return;
    (async () => {
      const [p, l] = await Promise.all([appel("/api/documents-pro/profil", token), appel("/api/documents-pro/mes-documents", token)]);
      if (p.ok) { setProfil(p.d.profil || {}); setMeta({ manque: p.d.manque || [], droits: p.d.droits || {}, pays: p.d.pays, clausesStandard: p.d.clausesStandard || [] }); }
      if (l.ok) setDocuments(l.d.documents || []);
    })();
  }, [token]);

  if (!profil) return <p style={{ padding: 16 }}>Chargement…</p>;
  const maj = (k, v) => setProfil((p) => ({ ...p, [k]: v }));

  const enregistrer = async (extra = {}) => {
    setEnvoi(true); setMessage(null);
    const corps = { ...Object.fromEntries(CHAMPS.map(([k]) => [k, profil[k] ?? ""])), tvaAssujetti: !!profil.tvaAssujetti, tauxTva: Number(profil.tauxTva ?? 20), mentionsFacture: profil.mentionsFacture ?? "", ...extra };
    if (meta.droits.clausesContrat) corps.clausesContrat = profil.clausesContrat ?? "";
    const { ok, d } = await appel("/api/documents-pro/profil", token, { method: "PUT", body: JSON.stringify(corps) });
    setEnvoi(false);
    if (ok) { setProfil(d.profil || {}); setMeta((m) => ({ ...m, manque: d.manque || [] })); }
    setMessage({ ok, texte: ok ? "Enregistré. Vos prochains documents porteront ces informations." : d.message || "Enregistrement impossible." });
  };

  const choisirModele = (fichier) => {
    if (!fichier) return;
    if (fichier.type !== "application/pdf") { setMessage({ ok: false, texte: "Choisissez un fichier PDF." }); return; }
    if (fichier.size > 3_000_000) { setMessage({ ok: false, texte: "Contrat trop lourd : 3 Mo au plus." }); return; }
    const lecteur = new FileReader();
    lecteur.onload = () => enregistrer({ contratModele: lecteur.result, contratModeleNom: fichier.name });
    lecteur.readAsDataURL(fichier);
  };

  const choisirLogo = (fichier) => {
    if (!fichier) return;
    if (fichier.size > 1_000_000) { setMessage({ ok: false, texte: "Logo trop lourd : 1 Mo au plus." }); return; }
    const lecteur = new FileReader();
    lecteur.onload = () => enregistrer({ logo: lecteur.result });
    lecteur.readAsDataURL(fichier);
  };

  return (
    <div style={{ display: "grid", gap: 16, padding: "16px 0" }}>
      <section style={carte} aria-labelledby="docs-identite">
        <h2 id="docs-identite" style={{ margin: 0, fontSize: "1.05rem", display: "flex", gap: 8, alignItems: "center" }}><Building2 size={18} aria-hidden="true" /> Votre identité sur vos documents</h2>
        <p style={{ margin: 0, color: "#475569", fontSize: ".88rem" }}>
          Ces documents sont émis <strong>à votre nom</strong> : VIT AUTO fournit l'outil et n'est pas partie au contrat. Le règlement se fait directement entre vous et votre client.
        </p>
        {meta.manque.length > 0
          ? <p role="note" style={{ margin: 0, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "8px 10px", display: "flex", gap: 8 }}><AlertTriangle size={16} aria-hidden="true" /> Pour émettre une facture, il manque : {meta.manque.join(", ")}.</p>
          : <p style={{ margin: 0, color: "#047857", display: "flex", gap: 6, alignItems: "center" }}><CheckCircle2 size={16} aria-hidden="true" /> Mentions obligatoires complètes.</p>}
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          {CHAMPS.map(([k, libelle]) => (
            <label key={k} style={{ display: "grid", gap: 4, fontSize: ".85rem" }}>{libelle}
              <input style={champ} value={profil[k] || ""} onChange={(e) => maj(k, e.target.value)} />
            </label>
          ))}
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: ".9rem" }}>
          <input type="checkbox" checked={!!profil.tvaAssujetti} onChange={(e) => maj("tvaAssujetti", e.target.checked)} style={{ width: 20, height: 20 }} />
          Je suis assujetti à la TVA
          {profil.tvaAssujetti && <> — taux <input style={{ ...champ, width: 80 }} inputMode="decimal" value={profil.tauxTva ?? 20} onChange={(e) => maj("tauxTva", e.target.value)} /> %</>}
        </label>
        <label style={{ display: "grid", gap: 4, fontSize: ".85rem" }}>Mentions en bas de facture (conditions de règlement, pénalités…)
          <textarea style={{ ...champ, minHeight: 64 }} maxLength={600} value={profil.mentionsFacture || ""} onChange={(e) => maj("mentionsFacture", e.target.value)} />
        </label>

        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: ".85rem", fontWeight: 700 }}>Logo</span>
          {profil.logo && <img src={profil.logo} alt="Votre logo" style={{ maxHeight: 60, maxWidth: 180, objectFit: "contain" }} />}
          {meta.droits.documentsClient
            ? <input type="file" accept="image/png,image/jpeg" aria-label="Choisir un logo" onChange={(e) => choisirLogo(e.target.files?.[0])} />
            : <span style={{ color: "#64748b", fontSize: ".82rem", display: "flex", gap: 6, alignItems: "center" }}><Lock size={14} aria-hidden="true" /> Votre logo sur vos documents : inclus à partir du palier Essentiel.</span>}
        </div>

        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: ".85rem", fontWeight: 700 }}>Clauses de votre contrat de location</span>
          <details>
            <summary style={{ cursor: "pointer", color: "#334155" }}>Voir les {meta.clausesStandard.length} clauses standard toujours incluses</summary>
            <ol style={{ margin: "6px 0 0", paddingLeft: 20, color: "#475569", fontSize: ".84rem" }}>{meta.clausesStandard.map((c) => <li key={c}>{c}</li>)}</ol>
          </details>
          {meta.droits.clausesContrat
            ? <textarea style={{ ...champ, minHeight: 96 }} maxLength={6000} placeholder="Une clause par ligne, ajoutée après les clauses standard." value={profil.clausesContrat || ""} onChange={(e) => maj("clausesContrat", e.target.value)} />
            : <span style={{ color: "#64748b", fontSize: ".82rem", display: "flex", gap: 6, alignItems: "center" }}><Lock size={14} aria-hidden="true" /> Vos propres clauses : incluses à partir du palier Business.</span>}
        </div>

        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: ".85rem", fontWeight: 700 }}>Votre propre contrat (PDF)</span>
          {meta.droits.contratTeleverse ? (
            <>
              <span style={{ color: "#475569", fontSize: ".82rem" }}>
                Téléversez votre contrat : VIT AUTO le fait précéder d'une page de conditions particulières remplie automatiquement (parties, véhicule, dates, prix), puis l'envoie au client pour signature.
              </span>
              {profil.contratModele?.url
                ? <span style={{ fontSize: ".85rem", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><CheckCircle2 size={16} color="#047857" aria-hidden="true" /> {profil.contratModele.nom} ({profil.contratModele.pages} page{profil.contratModele.pages > 1 ? "s" : ""})
                    <button type="button" style={{ ...bouton, background: "#fff", color: "#b91c1c", border: "1.5px solid #fecaca", minHeight: 36 }} onClick={() => enregistrer({ contratModele: null })}>Retirer</button></span>
                : null}
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: ".85rem" }}><FileUp size={16} aria-hidden="true" />
                <input type="file" accept="application/pdf" aria-label="Téléverser votre contrat" onChange={(e) => choisirModele(e.target.files?.[0])} />
              </label>
            </>
          ) : verrou("Votre propre contrat, complété automatiquement : inclus à partir du palier Business.")}
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" style={bouton} disabled={envoi} onClick={() => enregistrer()}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
          {message && <span role="status" style={{ color: message.ok ? "#047857" : "#b91c1c" }}>{message.texte}</span>}
        </div>
      </section>

      <section style={carte} aria-labelledby="docs-registre">
        <h2 id="docs-registre" style={{ margin: 0, fontSize: "1.05rem", display: "flex", gap: 8, alignItems: "center" }}><FileText size={18} aria-hidden="true" /> Documents émis</h2>
        <p style={{ margin: 0, color: "#475569", fontSize: ".85rem" }}>Les documents se créent depuis le dossier concerné : une commande (Commandes › Gérer), une demande d'achat (Opportunités) ou un dossier d'import.</p>
        <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
          {meta.droits.exportComptable ? (
            <>
              <label style={{ display: "grid", gap: 4, fontSize: ".82rem" }}>Du<input type="date" style={{ ...champ, width: 160 }} value={periode.du} onChange={(e) => setPeriode({ ...periode, du: e.target.value })} /></label>
              <label style={{ display: "grid", gap: 4, fontSize: ".82rem" }}>Au<input type="date" style={{ ...champ, width: 160 }} value={periode.au} onChange={(e) => setPeriode({ ...periode, au: e.target.value })} /></label>
              <button type="button" style={{ ...bouton, display: "inline-flex", gap: 6, alignItems: "center" }}
                onClick={() => downloadAuthFile(`/api/documents-pro/export-comptable?du=${periode.du}&au=${periode.au}`, `registre-${periode.du}-${periode.au}.csv`, token)}>
                <Sheet size={16} aria-hidden="true" /> Export comptable
              </button>
            </>
          ) : verrou("Export comptable (factures, avoirs, reçus) : inclus à partir du palier Business.")}
        </div>
        {documents.length === 0 ? <p style={{ margin: 0, color: "#64748b" }}>Aucun document pour l'instant.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".86rem" }}>
              <thead><tr style={{ textAlign: "left", color: "#64748b" }}><th style={{ padding: 6 }}>Numéro</th><th style={{ padding: 6 }}>Client</th><th style={{ padding: 6 }}>Montant</th><th style={{ padding: 6 }}>Statut</th><th style={{ padding: 6 }} aria-label="Télécharger" /></tr></thead>
              <tbody>
                {documents.map((d) => (
                  <tr key={d._id} style={{ borderTop: "1px solid #e2e8f0" }}>
                    <td style={{ padding: 6 }}><strong>{d.numero}</strong><br /><span style={{ color: "#64748b" }}>{NOMS[d.type] || d.type}</span></td>
                    <td style={{ padding: 6 }}>{d.destinataire?.nom || "—"}</td>
                    <td style={{ padding: 6 }}>{new Intl.NumberFormat("fr-FR").format(d.totalTTC || 0)} {d.devise}</td>
                    <td style={{ padding: 6 }}>{STATUTS[d.statut] || d.statut}</td>
                    <td style={{ padding: 6 }}><button type="button" aria-label={`Télécharger ${d.numero}`} style={{ ...bouton, background: "#fff", color: "#0f1b3f", border: "1.5px solid #cbd5e1", minHeight: 40 }} onClick={() => downloadAuthFile(`/api/documents-pro/${d._id}/pdf`, `${d.numero}.pdf`, token)}><Download size={16} aria-hidden="true" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
