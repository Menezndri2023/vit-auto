// Configuration métier → « Paiement : acomptes et annulations » (paiement,
// lot 7 — 2026-11-28). Trois réglages que SEUL l'exploitant fixe ; rien n'est
// prérempli : un champ vide reste « non fixé » et la fonction reste inactive.
//   1. modalitesPaiement   : ouverture des acomptes et bornes par service ;
//   2. politiquesAnnulation: modèles parmi lesquels le partenaire choisit ;
//   3. activationPaiement  : prestataires autorisés par pays.
// Le serveur revalide l'ensemble (services/payment/configPaiement.js).
import { useEffect, useState } from "react";
import { HandCoins, Percent, Globe, Plus, Trash2 } from "lucide-react";
import styles from "../../AdminPanel.module.css";
import { api } from "../../../utils/apiClient";
import ChampMontant from "../../../components/ChampMontant/ChampMontant";

const SERVICES = [["location", "Location"], ["chauffeur", "Chauffeur"], ["activite", "Activités"], ["piece", "Pièces"]];
const ECHEANCES = [["avant_debut", "Avant le début"], ["au_debut", "Au début"], ["a_la_fin", "À la fin"]];
const CAS = [
  ["partenaire", "Annulation par le partenaire"],
  ["vitauto", "Annulation par VIT AUTO"],
  ["indisponibilite", "Service devenu indisponible"],
  ["prestationCommencee", "Prestation commencée ou réalisée"],
  ["soldeImpaye", "Solde non réglé par le client"],
];
const PRESTATAIRES = [["stripe", "Stripe"], ["wave", "Wave"], ["orange_money", "Orange Money"], ["paydunya", "PayDunya"], ["charipay", "ChariPay"]];

const champ = { padding: "8px 10px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem", boxSizing: "border-box", minHeight: 40 };
const vide = (v) => (v == null ? "" : String(v));
const lib = { fontSize: ".78rem", fontWeight: 600, color: "#475569", display: "block", marginBottom: 4 };

const politiqueVide = () => ({ code: "", libelle: "", description: "", client: [{ heuresAvantDebutMin: "", remboursementPct: "" }], partenaire: "", vitauto: "", indisponibilite: "", prestationCommencee: "", soldeImpaye: "", fraisServiceRemboursables: null, actif: true });

function depuisConfig(config) {
  const m = config?.modalitesPaiement || {};
  const parService = {};
  for (const [s] of SERVICES) {
    const b = m.parService?.[s] || {};
    parService[s] = { acompteMinPct: vide(b.acompteMinPct), acompteMaxPct: vide(b.acompteMaxPct), acompteMinUSD: vide(b.acompteMinUSD), echeancesSolde: b.echeancesSolde || [], joursAvantDebutMax: vide(b.joursAvantDebutMax) };
  }
  const modeles = (config?.politiquesAnnulation?.modeles || []).map((p) => ({
    ...politiqueVide(), ...p, description: p.description || "",
    client: (p.client || []).map((c) => ({ heuresAvantDebutMin: vide(c.heuresAvantDebutMin), remboursementPct: vide(c.remboursementPct) })),
    ...Object.fromEntries(CAS.map(([k]) => [k, vide(p[k])])),
  }));
  return {
    modalites: { acomptesAutorises: m.acomptesAutorises === true, parService },
    modeles,
    parPays: { ...(config?.activationPaiement?.parPays || {}) },
  };
}

export default function PaiementConfigSection({ bizConfig, bizSaving, savePricingSection }) {
  const [f, setF] = useState(() => depuisConfig(bizConfig));
  const [nouveauPays, setNouveauPays] = useState("");
  useEffect(() => { setF(depuisConfig(bizConfig)); }, [bizConfig]);
  // État réel des prestataires (2026-12-02) : cocher un prestataire non
  // branché, ou tant que les paiements en ligne sont fermés, ne change rien
  // pour le client — l'écran le dit au lieu de laisser croire à une panne.
  const [etat, setEtat] = useState(null);
  useEffect(() => {
    api.get("/api/admin/business-config/prestataires").then(setEtat).catch(() => setEtat(null));
  }, []);
  const statut = (k) => {
    const v = etat?.prestataires?.[k];
    if (v === true) return { t: "Branché", c: "#047857", bg: "#ecfdf5" };
    if (v === null) return { t: "Pas encore intégré", c: "#64748b", bg: "#f1f5f9" };
    if (v === false) return { t: "Clés absentes", c: "#b45309", bg: "#fffbeb" };
    return null;
  };

  const setBorne = (s, k, v) => setF((p) => ({ ...p, modalites: { ...p.modalites, parService: { ...p.modalites.parService, [s]: { ...p.modalites.parService[s], [k]: v } } } }));
  const basculerEcheance = (s, e) => {
    const liste = f.modalites.parService[s].echeancesSolde;
    setBorne(s, "echeancesSolde", liste.includes(e) ? liste.filter((x) => x !== e) : [...liste, e]);
  };
  const setModele = (i, k, v) => setF((p) => ({ ...p, modeles: p.modeles.map((m, j) => (j === i ? { ...m, [k]: v } : m)) }));
  const setPalier = (i, j, k, v) => setModele(i, "client", f.modeles[i].client.map((c, n) => (n === j ? { ...c, [k]: v } : c)));
  const basculerPrestataire = (pays, nom) => setF((p) => {
    const liste = p.parPays[pays] || [];
    return { ...p, parPays: { ...p.parPays, [pays]: liste.includes(nom) ? liste.filter((x) => x !== nom) : [...liste, nom] } };
  });
  const ajouterPays = () => {
    const code = nouveauPays.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code) || f.parPays[code]) return;
    setF((p) => ({ ...p, parPays: { ...p.parPays, [code]: [] } }));
    setNouveauPays("");
  };
  const retirerPays = (code) => setF((p) => { const parPays = { ...p.parPays }; delete parPays[code]; return { ...p, parPays }; });

  return (
    <>
      <div className={styles.chartCard}>
        <h3 className={styles.chartTitle}><HandCoins size={16} aria-hidden="true" /> Acompte et solde — bornes VIT AUTO</h3>
        <p style={{ margin: "0 0 12px", fontSize: ".8rem", color: "#64748b" }}>
          Le partenaire choisit son acompte et le moment du solde <strong>à l'intérieur</strong> de ces bornes ; le choix est figé sur chaque réservation et montré au client avant confirmation.
          Tant que les acomptes sont fermés, ou qu'un service n'a pas de bornes, ce service se règle intégralement. Les paiements en ligne restent fermés en production quel que soit ce réglage.
        </p>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: ".85rem", fontWeight: 700, color: "#334155", marginBottom: 12, minHeight: 44 }}>
          <input type="checkbox" checked={f.modalites.acomptesAutorises} onChange={(e) => setF((p) => ({ ...p, modalites: { ...p.modalites, acomptesAutorises: e.target.checked } }))} />
          Autoriser les partenaires à demander un acompte
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
          {SERVICES.map(([s, nom]) => {
            const b = f.modalites.parService[s];
            return (
              <fieldset key={s} style={{ border: "1.5px solid #e2e8f0", borderRadius: 10, padding: 12, margin: 0, minWidth: 0 }}>
                <legend style={{ fontWeight: 800, fontSize: ".82rem", color: "#0f1b3f", padding: "0 4px" }}>{nom}</legend>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <label style={lib}>Acompte min. (%)<input type="number" min="1" max="100" value={b.acompteMinPct} onChange={(e) => setBorne(s, "acompteMinPct", e.target.value)} style={{ ...champ, width: "100%" }} /></label>
                  <label style={lib}>Acompte max. (%)<input type="number" min="1" max="100" value={b.acompteMaxPct} onChange={(e) => setBorne(s, "acompteMaxPct", e.target.value)} style={{ ...champ, width: "100%" }} /></label>
                  <label style={lib}>Montant min. (DH)<ChampMontant devise="MAD" valeurUSD={b.acompteMinUSD ?? ""} onChangeUSD={(v) => setBorne(s, "acompteMinUSD", v)} style={{ ...champ, width: "100%" }} /></label>
                  <label style={lib}>Solde : jours avant début (max.)<input type="number" min="0" step="1" value={b.joursAvantDebutMax} onChange={(e) => setBorne(s, "joursAvantDebutMax", e.target.value)} style={{ ...champ, width: "100%" }} /></label>
                </div>
                <div style={{ ...lib, marginTop: 8 }}>Moments autorisés pour le solde</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {ECHEANCES.map(([e, l]) => (
                    <label key={e} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".8rem", color: "#334155", minHeight: 36 }}>
                      <input type="checkbox" checked={b.echeancesSolde.includes(e)} onChange={() => basculerEcheance(s, e)} /> {l}
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
        <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "modalitesPaiement"}
          onClick={() => savePricingSection("modalitesPaiement", f.modalites)}>
          {bizSaving === "modalitesPaiement" ? "…" : "Enregistrer les bornes d'acompte"}
        </button>
      </div>

      <div className={styles.chartCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h3 className={styles.chartTitle} style={{ margin: 0 }}><Percent size={16} aria-hidden="true" /> Politiques d'annulation — modèles</h3>
          <button className={styles.btnGhost} onClick={() => setF((p) => ({ ...p, modeles: [...p.modeles, politiqueVide()] }))}><Plus size={14} aria-hidden="true" /> Nouveau modèle</button>
        </div>
        <p style={{ margin: "8px 0 12px", fontSize: ".8rem", color: "#64748b" }}>
          Chaque pourcentage est la part du montant <strong>réglé</strong> rendue au client. Un cas laissé vide n'est pas calculé : le remboursement est alors « à décider par l'équipe ».
          Le modèle est copié en entier sur la réservation : le modifier ici ne change pas les réservations existantes. Un modèle choisi par des partenaires se désactive, il ne se supprime pas.
          Modèles à faire valider par le juriste avant ouverture des paiements.
        </p>
        {f.modeles.length === 0 && <p style={{ color: "#94a3b8", fontSize: ".85rem" }}>Aucun modèle : toute annulation d'une commande réglée sera « à décider ».</p>}
        <div style={{ display: "grid", gap: 14 }}>
          {f.modeles.map((m, i) => (
            <fieldset key={i} style={{ border: "1.5px solid #e2e8f0", borderRadius: 10, padding: 12, margin: 0, minWidth: 0, opacity: m.actif ? 1 : 0.7 }}>
              <legend style={{ fontWeight: 800, fontSize: ".82rem", color: "#0f1b3f", padding: "0 4px" }}>{m.libelle || `Modèle ${i + 1}`}{m.actif ? "" : " (désactivé)"}</legend>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                <label style={lib}>Code<input type="text" maxLength={40} value={m.code} onChange={(e) => setModele(i, "code", e.target.value.toLowerCase())} placeholder="ex. souple" style={{ ...champ, width: "100%" }} /></label>
                <label style={lib}>Libellé montré au client<input type="text" maxLength={120} value={m.libelle} onChange={(e) => setModele(i, "libelle", e.target.value)} style={{ ...champ, width: "100%" }} /></label>
              </div>
              <label style={{ ...lib, marginTop: 8 }}>Description<textarea maxLength={1000} rows={2} value={m.description} onChange={(e) => setModele(i, "description", e.target.value)} style={{ ...champ, width: "100%", resize: "vertical" }} /></label>

              <div style={{ ...lib, marginTop: 8 }}>Annulation par le client — paliers</div>
              {m.client.map((c, j) => (
                <div key={j} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6, fontSize: ".8rem", color: "#334155" }}>
                  au moins
                  <input type="number" min="0" aria-label="Heures avant le début" value={c.heuresAvantDebutMin} onChange={(e) => setPalier(i, j, "heuresAvantDebutMin", e.target.value)} style={{ ...champ, width: 90 }} />
                  h avant le début →
                  <input type="number" min="0" max="100" aria-label="Pourcentage remboursé" value={c.remboursementPct} onChange={(e) => setPalier(i, j, "remboursementPct", e.target.value)} style={{ ...champ, width: 80 }} />
                  % remboursés
                  <button className={styles.btnDeleteSm} aria-label="Retirer ce palier" onClick={() => setModele(i, "client", m.client.filter((_, n) => n !== j))}><Trash2 size={14} aria-hidden="true" /></button>
                </div>
              ))}
              <button className={styles.btnGhost} style={{ fontSize: ".78rem" }} onClick={() => setModele(i, "client", [...m.client, { heuresAvantDebutMin: "", remboursementPct: "" }])}><Plus size={12} aria-hidden="true" /> Palier</button>
              <p style={{ fontSize: ".74rem", color: "#94a3b8", margin: "4px 0 0" }}>Le palier le plus exigeant atteint s'applique. Moins d'heures que le plus petit palier : « à décider ».</p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8, marginTop: 10 }}>
                {CAS.map(([k, l]) => (
                  <label key={k} style={lib}>{l} (%)
                    <input type="number" min="0" max="100" value={m[k]} placeholder="à décider" onChange={(e) => setModele(i, k, e.target.value)} style={{ ...champ, width: "100%" }} />
                  </label>
                ))}
                <label style={lib}>Frais de service client
                  <select value={m.fraisServiceRemboursables === true ? "oui" : m.fraisServiceRemboursables === false ? "non" : ""}
                    onChange={(e) => setModele(i, "fraisServiceRemboursables", e.target.value === "oui" ? true : e.target.value === "non" ? false : null)} style={{ ...champ, width: "100%" }}>
                    <option value="">À décider</option>
                    <option value="oui">Remboursés avec le reste</option>
                    <option value="non">Non remboursés</option>
                  </select>
                </label>
              </div>
              <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".82rem", minHeight: 44 }}>
                  <input type="checkbox" checked={m.actif !== false} onChange={(e) => setModele(i, "actif", e.target.checked)} /> Proposé aux partenaires
                </label>
                <button className={styles.btnDeleteSm} onClick={() => setF((p) => ({ ...p, modeles: p.modeles.filter((_, j) => j !== i) }))}><Trash2 size={14} aria-hidden="true" /> Supprimer le modèle</button>
              </div>
            </fieldset>
          ))}
        </div>
        <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "politiquesAnnulation"}
          onClick={() => savePricingSection("politiquesAnnulation", { modeles: f.modeles })}>
          {bizSaving === "politiquesAnnulation" ? "…" : "Enregistrer les politiques d'annulation"}
        </button>
      </div>

      <div className={styles.chartCard}>
        <h3 className={styles.chartTitle}><Globe size={16} aria-hidden="true" /> Prestataires de paiement autorisés par pays</h3>
        <p style={{ margin: "0 0 12px", fontSize: ".8rem", color: "#64748b" }}>
          Un pays absent de la liste n'ajoute aucune restriction. Un pays listé n'autorise que les prestataires cochés ; sans case cochée, aucun paiement en ligne n'y est possible.
          N'activer un prestataire qu'après sa confirmation écrite et un essai en bac à sable.
          Le client ne voit que les moyens permis dans le pays de l'annonce (carte → Stripe, Orange Money, Wave ; PayDunya les prend tous quand il est branché).
        </p>
        {etat && (!etat.paiementsOuverts || !etat.encaissementTiers) && (
          <p role="status" style={{ margin: "0 0 12px", padding: "10px 12px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: ".8rem" }}>
            Paiements en ligne <strong>fermés</strong> sur le serveur ({!etat.paiementsOuverts ? "paiements désactivés" : "encaissement pour compte de tiers non autorisé"}) : ce réglage est enregistré
            et s'appliquera à l'ouverture ; d'ici là, les clients règlent directement le partenaire.
          </p>
        )}
        {Object.keys(f.parPays).length === 0 && <p style={{ color: "#94a3b8", fontSize: ".85rem" }}>Aucun pays listé.</p>}
        {Object.keys(f.parPays).length > 0 && (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Pays</th>{PRESTATAIRES.map(([k, l]) => <th key={k}>{l}</th>)}<th /></tr>
                {etat && (
                  <tr><th style={{ fontWeight: 600, fontSize: ".72rem", color: "#64748b" }}>État</th>{PRESTATAIRES.map(([k]) => {
                    const st = statut(k);
                    return <th key={k}>{st && <span style={{ fontSize: ".7rem", fontWeight: 700, color: st.c, background: st.bg, borderRadius: 6, padding: "2px 6px", whiteSpace: "nowrap" }}>{st.t}</span>}</th>;
                  })}<th /></tr>
                )}
              </thead>
              <tbody>
                {Object.entries(f.parPays).sort(([a], [b]) => a.localeCompare(b)).map(([pays, liste]) => (
                  <tr key={pays} className={styles.tr}>
                    <td style={{ fontWeight: 700 }}>{pays}</td>
                    {PRESTATAIRES.map(([k, l]) => (
                      <td key={k}><input type="checkbox" aria-label={`${l} en ${pays}`} checked={(liste || []).includes(k)} onChange={() => basculerPrestataire(pays, k)} /></td>
                    ))}
                    <td><button className={styles.btnDeleteSm} aria-label={`Retirer ${pays}`} onClick={() => retirerPays(pays)}><Trash2 size={14} aria-hidden="true" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
          <input type="text" maxLength={2} value={nouveauPays} onChange={(e) => setNouveauPays(e.target.value.toUpperCase())} placeholder="MA" aria-label="Code pays à ajouter" style={{ ...champ, width: 70 }} />
          <button className={styles.btnGhost} onClick={ajouterPays}><Plus size={14} aria-hidden="true" /> Ajouter le pays</button>
        </div>
        <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "activationPaiement"}
          onClick={() => savePricingSection("activationPaiement", { parPays: f.parPays })}>
          {bizSaving === "activationPaiement" ? "…" : "Enregistrer l'activation par pays"}
        </button>
      </div>
    </>
  );
}
