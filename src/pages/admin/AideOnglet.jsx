import { useState } from "react";
import { Info, X } from "lucide-react";
import { AIDE_ONGLETS } from "../../constants/aideAdmin";

// Aide de l'onglet ouvert (lot 5 « clarté », 2026-12-10) : à quoi il sert,
// ce qu'on y fait. Repliable ; le choix est retenu sur cet appareil.
const CLE = "vit-admin-aide-masquee";
const lire = () => { try { return localStorage.getItem(CLE) === "1"; } catch { return false; } };

export default function AideOnglet({ onglet }) {
  const [masquee, setMasquee] = useState(lire);
  const aide = AIDE_ONGLETS[onglet];
  if (!aide) return null;
  const basculer = (v) => { setMasquee(v); try { localStorage.setItem(CLE, v ? "1" : "0"); } catch { /* stockage indisponible */ } };

  if (masquee) {
    return (
      <button type="button" onClick={() => basculer(false)} aria-label="Afficher l'aide de cet onglet"
        style={{ display: "inline-flex", alignItems: "center", gap: 6, margin: "0 0 10px", minHeight: 36, padding: "4px 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", color: "#1e3a6e", fontSize: ".78rem", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
        <Info size={14} aria-hidden="true" /> Aide
      </button>
    );
  }
  return (
    <div role="note" data-aide={onglet}
      style={{ display: "flex", gap: 10, alignItems: "flex-start", margin: "0 0 12px", padding: "10px 12px", borderRadius: 10, background: "#eef1f8", border: "1px solid #c7d2fe", color: "#0f1b3f", fontSize: ".84rem", lineHeight: 1.5 }}>
      <Info size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2, color: "#1e3a6e" }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div><strong>À quoi sert cet onglet :</strong> {aide.role}</div>
        <div><strong>Ce que vous y faites :</strong> {aide.action}</div>
      </div>
      <button type="button" onClick={() => basculer(true)} aria-label="Masquer l'aide"
        style={{ flexShrink: 0, minWidth: 36, minHeight: 36, border: "none", background: "transparent", color: "#475569", cursor: "pointer", borderRadius: 8 }}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
