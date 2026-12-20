import { useCallback, useEffect, useState } from "react";

// ═══════════════════════════════════════════════════════════════════════════
// CRM — Tableau de bord commercial (lot 1, 20/12/2026)
// ═══════════════════════════════════════════════════════════════════════════
// Entonnoir Prospects → Contactés → Ont répondu → Inscrits → Actifs, taux de
// réponse et de conversion, résultats par métier, par ville et pour la
// campagne e-mail. Tout est calculé par /api/partner-crm/admin/tableau-bord ;
// un filtre métier ou ville recalcule l'ensemble.

const carte = { background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 14, marginBottom: 14 };
const titre = { fontSize: ".92rem", fontWeight: 800, color: "#0f1b3f", margin: "0 0 10px" };
const champ = { padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44 };
const COULEURS = ["#0f1b3f", "#1e40af", "#d97706", "#0284c7", "#16a34a"];
const fmt = (n) => (n ?? 0).toLocaleString("fr-FR");
const fmtPct = (n) => `${(n ?? 0).toLocaleString("fr-FR")} %`;

function Indicateur({ libelle, valeur, detail, couleur = "#0f1b3f" }) {
  return (
    <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
      <div style={{ fontSize: ".74rem", color: "#64748b", overflowWrap: "break-word" }}>{libelle}</div>
      <div style={{ fontSize: "1.35rem", fontWeight: 800, color: couleur }}>{valeur}</div>
      {detail && <div style={{ fontSize: ".72rem", color: "#94a3b8", overflowWrap: "break-word" }}>{detail}</div>}
    </div>
  );
}

function Entonnoir({ etapes }) {
  const max = Math.max(1, etapes[0]?.nombre || 0);
  return (
    <ol aria-label="Entonnoir de prospection" style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
      {etapes.map((e, i) => (
        <li key={e.cle} style={{ display: "grid", gridTemplateColumns: "minmax(90px, min(190px, 38%)) 1fr auto", gap: 10, alignItems: "center", fontSize: ".82rem" }}>
          <span style={{ color: "#334155", fontWeight: 600, overflowWrap: "break-word" }}>{e.libelle}</span>
          <span aria-hidden="true" style={{ background: "#f1f5f9", borderRadius: 6, height: 22, overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: `${Math.max(e.nombre ? 2 : 0, (e.nombre / max) * 100)}%`, background: COULEURS[i % COULEURS.length], borderRadius: 6 }} />
          </span>
          <span style={{ whiteSpace: "nowrap", fontWeight: 700, color: "#0f1b3f" }}>
            {fmt(e.nombre)}{i > 0 && <span style={{ fontWeight: 400, color: "#64748b" }}> · {fmtPct(e.taux)}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function TableauResultats({ libelle, lignes, colonne }) {
  if (!lignes?.length) return <p style={{ margin: 0, fontSize: ".82rem", color: "#94a3b8" }}>Aucune fiche pour ce filtre.</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table aria-label={libelle} style={{ width: "100%", borderCollapse: "collapse", fontSize: ".8rem" }}>
        <thead>
          <tr style={{ textAlign: "left", color: "#64748b" }}>
            {[colonne, "Fiches", "Avec e-mail", "Contactés", "Ont répondu", "Inscrits", "Abandons", "Taux de réponse", "Conversion"].map((h) => (
              <th key={h} scope="col" style={{ padding: "6px 8px", borderBottom: "1.5px solid #e2e8f0", fontWeight: 700 }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.cle} style={{ borderBottom: "1px solid #f1f5f9" }}>
              <th scope="row" style={{ padding: "6px 8px", textAlign: "left", fontWeight: 600, color: "#0f1b3f" }}>{l.cle}</th>
              <td style={{ padding: "6px 8px" }}>{fmt(l.total)}</td>
              <td style={{ padding: "6px 8px" }}>{fmt(l.avecEmail)}</td>
              <td style={{ padding: "6px 8px" }}>{fmt(l.contactes)}</td>
              <td style={{ padding: "6px 8px" }}>{fmt(l.interesses)}</td>
              <td style={{ padding: "6px 8px" }}>{fmt(l.inscrits)}</td>
              <td style={{ padding: "6px 8px" }}>{fmt(l.abandonnes)}</td>
              <td style={{ padding: "6px 8px" }}>{l.contactes ? fmtPct(l.tauxReponse) : "—"}</td>
              <td style={{ padding: "6px 8px" }}>{l.contactes ? fmtPct(l.tauxConversion) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CrmTableauBord({ headers }) {
  const [metier, setMetier] = useState("");
  const [ville, setVille] = useState("");
  const [donnees, setDonnees] = useState(null);
  const [options, setOptions] = useState({ metiers: [], villes: [] });
  const [erreur, setErreur] = useState("");

  const charger = useCallback(async () => {
    setErreur("");
    const q = new URLSearchParams();
    if (metier) q.set("metier", metier);
    if (ville) q.set("ville", ville);
    try {
      const r = await fetch(`/api/partner-crm/admin/tableau-bord${q.size ? `?${q}` : ""}`, { headers });
      if (!r.ok) throw new Error(`Tableau de bord indisponible (${r.status}).`);
      const d = await r.json();
      setDonnees(d);
      // Listes des filtres : prises sur la vue complète, pour ne pas se vider une fois filtrées.
      if (!metier && !ville) setOptions({ metiers: d.parMetier.map((l) => l.cle), villes: d.parVille.map((l) => l.cle) });
    } catch (e) { setErreur(e.message); }
  }, [headers, metier, ville]);
  useEffect(() => { charger(); }, [charger]);

  if (erreur) {
    return (
      <div role="alert" style={{ ...carte, borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b", fontSize: ".85rem" }}>
        {erreur} <button type="button" onClick={charger} style={{ ...champ, marginLeft: 8, background: "#fff", cursor: "pointer" }}>Réessayer</button>
      </div>
    );
  }
  if (!donnees) return <div style={carte} aria-busy="true">Calcul du tableau de bord…</div>;

  const { entonnoir, campagne: c, activite: a } = donnees;
  return (
    <section aria-label="Tableau de bord commercial">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <select aria-label="Métier" value={metier} onChange={(e) => setMetier(e.target.value)} style={champ}>
          <option value="">Tous les métiers</option>
          {options.metiers.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select aria-label="Ville" value={ville} onChange={(e) => setVille(e.target.value)} style={champ}>
          <option value="">Toutes les villes</option>
          {options.villes.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 10, marginBottom: 14 }}>
        <Indicateur libelle="Taux de réponse" valeur={fmtPct(donnees.tauxReponse)} detail="ont répondu / contactés" couleur="#d97706" />
        <Indicateur libelle="Conversion" valeur={fmtPct(donnees.tauxConversion)} detail="inscrits / contactés" couleur="#16a34a" />
        <Indicateur libelle="À relancer aujourd'hui" valeur={fmt(a.aRelancerAujourdhui)} detail="échéance dépassée ou du jour" couleur="#b91c1c" />
        <Indicateur libelle="Échanges notés" valeur={fmt(a.echanges7j)} detail={`7 derniers jours · ${fmt(a.echanges30j)} sur 30 jours`} />
        <Indicateur libelle="Sans e-mail, pas encore contactés" valeur={fmt(a.sansEmailNiContact)} detail="à joindre par téléphone ou WhatsApp" couleur="#64748b" />
      </div>

      <div style={carte}>
        <h3 style={titre}>Entonnoir de prospection</h3>
        <Entonnoir etapes={entonnoir} />
        <p style={{ margin: "10px 0 0", fontSize: ".74rem", color: "#94a3b8" }}>
          Chaque fiche compte à l'étape la plus avancée qu'elle a atteinte, même abandonnée ensuite ({fmt(donnees.abandonnes)} abandon{donnees.abandonnes > 1 ? "s" : ""}).
          Le pourcentage est le passage depuis l'étape précédente.
        </p>
      </div>

      <div style={carte}>
        <h3 style={titre}>Campagne e-mail de recrutement</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
          <Indicateur libelle="E-mails envoyés" valeur={fmt(c.envoyes)} detail={`${fmt(c.presentations)} présentation(s), ${fmt(c.relances)} relance(s)`} />
          <Indicateur libelle="Remis" valeur={fmt(c.remis)} couleur="#0284c7" />
          <Indicateur libelle="Ouverts" valeur={fmt(c.ouverts)} detail={`${fmtPct(c.tauxOuverture)} des remis`} couleur="#16a34a" />
          <Indicateur libelle="Rejetés" valeur={fmt(c.rejetes)} couleur="#b91c1c" />
          <Indicateur libelle="Désinscrits" valeur={fmt(c.desinscrits)} couleur="#64748b" />
        </div>
      </div>

      <div style={carte}>
        <h3 style={titre}>Par métier</h3>
        <TableauResultats libelle="Résultats par métier" lignes={donnees.parMetier} colonne="Métier" />
      </div>
      <div style={carte}>
        <h3 style={titre}>Par ville{donnees.villesTotal > donnees.parVille.length ? ` (${donnees.parVille.length} premières sur ${donnees.villesTotal})` : ""}</h3>
        <TableauResultats libelle="Résultats par ville" lignes={donnees.parVille} colonne="Ville" />
      </div>
    </section>
  );
}
