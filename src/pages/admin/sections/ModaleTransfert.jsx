// Transfert d'annonce (véhicule ou chauffeur) vers un autre compte /
// entreprise / ville / pays — outil de support admin (le propriétaire est
// immuable via l'édition normale, voir vehicleController.transferVehicle et
// driverController.transferDriver).
//
// Sorti de CatalogueSection.jsx le 19/12/2026 : l'écran Chauffeurs, devenu le
// seul écran de gestion des fiches chauffeur, en a besoin lui aussi.
import { useState } from "react";
import { Shuffle } from "lucide-react";
import { useCurrency } from "../../../context/CurrencyContext";
import styles from "../../AdminPanel.module.css";

const champ = { width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".88rem", boxSizing: "border-box" };
const etiquette = { fontSize: ".8rem", fontWeight: 700, color: "#374151", display: "block", marginBottom: 4 };

// `cible` : { type: "vehicle" | "driver", id, label, country, ville } ou null.
export default function ModaleTransfert({ cible, onClose, onDone, headers, showToast }) {
  const { COUNTRIES_CONFIG } = useCurrency();
  const [form, setForm] = useState(() => ({ ownerQuery: "", ownerResults: [], selectedOwner: null, country: cible?.country || "", ville: cible?.ville || "", businessId: "" }));
  const [saving, setSaving] = useState(false);
  if (!cible) return null;

  const chercherProprietaires = async (query) => {
    setForm((p) => ({ ...p, ownerQuery: query, selectedOwner: null }));
    if (query.trim().length < 2) { setForm((p) => ({ ...p, ownerResults: [] })); return; }
    try {
      const r = await fetch(`/api/users?search=${encodeURIComponent(query.trim())}&role=partenaire&limit=6`, { headers });
      if (r.ok) { const d = await r.json(); setForm((p) => ({ ...p, ownerResults: d.users || [] })); }
    } catch { /* recherche non bloquante */ }
  };

  const transferer = async () => {
    const { selectedOwner, country, ville, businessId } = form;
    const body = {};
    if (selectedOwner) body.ownerId = selectedOwner._id;
    if (country) body.country = country;
    if (ville.trim()) body.ville = ville.trim();
    if (businessId.trim()) body.businessId = businessId.trim();
    if (Object.keys(body).length === 0) { showToast("Choisissez au moins un changement à appliquer.", "error"); return; }
    setSaving(true);
    try {
      const url = cible.type === "vehicle" ? `/api/vehicles/${cible.id}/transfer` : `/api/drivers/${cible.id}/transfer`;
      const r = await fetch(url, { method: "PATCH", headers, body: JSON.stringify(body) });
      const d = await r.json().catch(() => null);
      if (r.ok) { showToast("Annonce transférée."); onClose(); onDone?.(); }
      else showToast(d?.message || "Erreur lors du transfert.", "error");
    } catch { showToast("Erreur réseau.", "error"); }
    setSaving(false);
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()} style={{ width: "min(480px, 92vw)" }}>
        <p className={styles.confirmMsg}>
          <Shuffle size={16} aria-hidden="true" /> Transférer « {cible.label} » ({cible.type === "vehicle" ? "véhicule" : "chauffeur"})
        </p>

        <div style={{ marginBottom: 12, position: "relative" }}>
          <label style={etiquette}>Nouveau propriétaire (nom ou email) — laisser vide pour ne pas changer</label>
          <input type="text" style={champ} placeholder="Ex : Yassine Bennani ou yassine@exemple.com"
            value={form.selectedOwner ? `${form.selectedOwner.firstName} ${form.selectedOwner.lastName} (${form.selectedOwner.email})` : form.ownerQuery}
            onChange={(e) => chercherProprietaires(e.target.value)} />
          {form.ownerResults.length > 0 && !form.selectedOwner && (
            <div style={{ border: "1.5px solid #e2e8f0", borderRadius: 8, marginTop: 4, maxHeight: 160, overflowY: "auto", background: "#fff" }}>
              {form.ownerResults.map((o) => (
                <button type="button" key={o._id} onClick={() => setForm((p) => ({ ...p, selectedOwner: o, ownerResults: [] }))}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", fontSize: ".82rem", cursor: "pointer", border: "none", borderBottom: "1px solid #f1f5f9", background: "#fff" }}>
                  {o.firstName} {o.lastName} — {o.email}
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
          <div>
            <label style={etiquette}>Pays</label>
            <select style={champ} value={form.country} onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}>
              <option value="">— Ne pas changer —</option>
              {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
            </select>
          </div>
          <div>
            <label style={etiquette}>Ville</label>
            <input type="text" style={champ} placeholder="Ne pas changer" value={form.ville} onChange={(e) => setForm((p) => ({ ...p, ville: e.target.value }))} />
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={etiquette}>ID entreprise (PartnerBusiness) — optionnel, avancé</label>
          <input type="text" style={champ} placeholder="Laisser vide pour ne pas rattacher" value={form.businessId} onChange={(e) => setForm((p) => ({ ...p, businessId: e.target.value }))} />
          <p style={{ margin: "4px 0 0", fontSize: ".74rem", color: "#94a3b8" }}>
            Doit appartenir au propriétaire final (nouveau ou actuel) — sinon rejeté par le serveur. Sinon, le nouveau propriétaire peut rattacher lui-même depuis son tableau de bord (Mes entreprises).
          </p>
        </div>

        <div className={styles.confirmActions}>
          <button className={styles.btnPrimary} onClick={transferer} disabled={saving}>{saving ? "…" : "Transférer"}</button>
          <button className={styles.btnGhost} onClick={onClose}>Annuler</button>
        </div>
      </div>
    </div>
  );
}
