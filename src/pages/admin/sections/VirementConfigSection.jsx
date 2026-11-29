// Configuration métier → « Virement et relances » (référentiel financier v1.0
// du 2026-11-28). Deux réglages que SEUL l'exploitant fixe, vides par défaut :
//   1. coordonneesBancaires : compte de VIT GLOBAL affiché aux partenaires
//      pour régler leurs abonnements, mises en avant et commissions — jamais
//      pour les sommes dues aux partenaires. Tant qu'il est vide, aucune
//      déclaration de virement n'est possible. Toute modification est
//      journalisée et signalée à tous les administrateurs.
//   2. relancesFactures : calendrier des rappels, désactivé par défaut. Aucune
//      pénalité ni suspension : seulement des rappels (3 au plus après échéance).
// Le serveur revalide l'ensemble (services/finance/configFinance.js).
import { useEffect, useState } from "react";
import { Landmark, BellRing } from "lucide-react";
import styles from "../../AdminPanel.module.css";

const champ = { padding: "8px 10px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem", boxSizing: "border-box", minHeight: 40, width: "100%" };
const lib = { fontSize: ".78rem", fontWeight: 600, color: "#475569", display: "block", marginBottom: 4 };
const vide = (v) => (v == null ? "" : String(v));

function depuisConfig(config) {
  const c = config?.coordonneesBancaires || {};
  const r = config?.relancesFactures || {};
  return {
    coordonnees: {
      beneficiaire: vide(c.beneficiaire), banque: vide(c.banque), rib: vide(c.rib), iban: vide(c.iban), bic: vide(c.bic),
      devises: (c.devises || []).join(", "), instructions: vide(c.instructions), contact: vide(c.contact),
    },
    relances: {
      actif: r.actif === true, joursAvantEcheance: vide(r.joursAvantEcheance), premiereRelanceJoursApres: vide(r.premiereRelanceJoursApres),
      frequenceJours: vide(r.frequenceJours), maxRelances: vide(r.maxRelances),
    },
  };
}

export default function VirementConfigSection({ bizConfig, bizSaving, savePricingSection }) {
  const [f, setF] = useState(() => depuisConfig(bizConfig));
  useEffect(() => { setF(depuisConfig(bizConfig)); }, [bizConfig]);
  const majC = (k) => (e) => setF((x) => ({ ...x, coordonnees: { ...x.coordonnees, [k]: e.target.value } }));
  const majR = (k) => (e) => setF((x) => ({ ...x, relances: { ...x.relances, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value } }));
  const c = f.coordonnees;
  const r = f.relances;

  const enregistrerCoordonnees = () => savePricingSection("coordonneesBancaires", {
    ...c, devises: c.devises.split(/[\s,;]+/).map((d) => d.trim().toUpperCase()).filter(Boolean),
  });
  const enregistrerRelances = () => savePricingSection("relancesFactures", r);

  const ligne = (k, label, props = {}) => (
    <label style={{ display: "block" }}><span style={lib}>{label}</span><input type="text" value={c[k]} onChange={majC(k)} style={champ} {...props} /></label>
  );

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className={styles.chartCard}>
        <h3 className={styles.chartTitle}><Landmark size={16} aria-hidden="true" /> Coordonnées de virement de VIT GLOBAL</h3>
        <p style={{ margin: "0 0 12px", fontSize: ".83rem", color: "#64748b" }}>
          Affichées aux partenaires pour régler ce qu'ils doivent à VIT AUTO (abonnements, mises en avant, commissions) et imprimées sur les factures. Jamais utilisées pour les paiements des clients. Toute modification est journalisée et signalée à tous les administrateurs.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {ligne("beneficiaire", "Bénéficiaire (raison sociale)", { maxLength: 160 })}
          {ligne("banque", "Banque", { maxLength: 160 })}
          {ligne("rib", "RIB", { maxLength: 60, inputMode: "numeric" })}
          {ligne("iban", "IBAN (si pertinent)", { maxLength: 60 })}
          {ligne("bic", "BIC / SWIFT (si nécessaire)", { maxLength: 20 })}
          {ligne("devises", "Devises acceptées (ex. MAD, USD)", { maxLength: 60 })}
          {ligne("contact", "Contact en cas de difficulté", { maxLength: 200 })}
        </div>
        <label style={{ display: "block", marginTop: 12 }}><span style={lib}>Instructions de paiement</span>
          <textarea value={c.instructions} onChange={majC("instructions")} maxLength={1000} rows={3} style={{ ...champ, minHeight: 80 }} />
        </label>
        <button className={styles.btnPrimary} style={{ marginTop: 12, minHeight: 44 }} disabled={bizSaving === "coordonneesBancaires"} onClick={enregistrerCoordonnees}>
          {bizSaving === "coordonneesBancaires" ? "Enregistrement…" : "Enregistrer les coordonnées"}
        </button>
      </div>

      <div className={styles.chartCard}>
        <h3 className={styles.chartTitle}><BellRing size={16} aria-hidden="true" /> Relances des factures de commissions</h3>
        <p style={{ margin: "0 0 12px", fontSize: ".83rem", color: "#64748b" }}>
          Les factures échues passent « en retard » chaque jour, que les relances soient actives ou non. Les rappels ne partent que si vous les activez ; un délai vide = ce rappel n'existe pas. Aucune pénalité, aucune suspension automatique. Chaque envoi est historisé sur la facture.
        </p>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: ".88rem", fontWeight: 700, minHeight: 44 }}>
          <input type="checkbox" checked={r.actif} onChange={majR("actif")} style={{ width: 20, height: 20 }} /> Activer les relances
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <label><span style={lib}>Rappel avant échéance (jours avant)</span><input type="number" min="0" step="1" value={r.joursAvantEcheance} onChange={majR("joursAvantEcheance")} style={champ} /></label>
          <label><span style={lib}>Première relance (jours après l'échéance)</span><input type="number" min="0" step="1" value={r.premiereRelanceJoursApres} onChange={majR("premiereRelanceJoursApres")} style={champ} /></label>
          <label><span style={lib}>Relances suivantes (tous les … jours)</span><input type="number" min="1" step="1" value={r.frequenceJours} onChange={majR("frequenceJours")} style={champ} /></label>
          <label><span style={lib}>Nombre de relances après échéance (1 à 3)</span><input type="number" min="1" max="3" step="1" value={r.maxRelances} onChange={majR("maxRelances")} style={champ} /></label>
        </div>
        <button className={styles.btnPrimary} style={{ marginTop: 12, minHeight: 44 }} disabled={bizSaving === "relancesFactures"} onClick={enregistrerRelances}>
          {bizSaving === "relancesFactures" ? "Enregistrement…" : "Enregistrer le calendrier"}
        </button>
      </div>
    </div>
  );
}
