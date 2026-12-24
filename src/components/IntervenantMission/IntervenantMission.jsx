import { useCallback, useEffect, useState } from "react";
import { UserCog, Link2, Copy, MessageCircle, MessageSquare } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

// ════════════════════════════════════════════════════════════════════════════
// INTERVENANT DE LA MISSION — côté gérant d'une société (lot « Intervenants »,
// 24/12/2026)
//
//   · Confier la mission à un autre de ses chauffeurs avant le départ : le
//     client est prévenu (nom + véhicule) et peut annuler sans frais.
//   · Lien de mission pour le chauffeur salarié, sans compte : envoyé depuis
//     le téléphone du gérant (WhatsApp ou SMS) ou copié.
// N'apparaît que pour une société, ou un compte qui gère plusieurs chauffeurs :
// le chauffeur indépendant suit déjà ses missions dans « Mes missions ».
// ════════════════════════════════════════════════════════════════════════════

const STATUTS_LIEN = ["confirmed", "preparing", "in_progress", "client_arrived", "driver_arrived", "waiting_client_validation"];
const SOCIETES = ["entreprise", "concessionnaire"];
const chiffres = (t) => String(t || "").replace(/[^\d]/g, "");

const boite = { background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", margin: "12px 0 0", display: "flex", flexDirection: "column", gap: 8 };
const titre = { display: "flex", alignItems: "center", gap: 6, fontWeight: 800, color: "#0f1b3f", fontSize: ".92rem" };
const aide = { margin: 0, fontSize: ".8rem", color: "#64748b" };
const bouton = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, padding: "8px 12px", borderRadius: 10, border: "1.5px solid #e2e8f0", background: "#fff", color: "#1e3a6e", font: "inherit", fontSize: ".84rem", fontWeight: 700, cursor: "pointer", textDecoration: "none" };
const principal = { ...bouton, background: "#1e3a6e", color: "#fff", borderColor: "#1e3a6e" };

export default function IntervenantMission({ bookingId, statut }) {
  const { user, token } = useAuth();
  const [donnees, setDonnees] = useState(null);
  const [choix, setChoix] = useState("");
  const [lien, setLien] = useState(null);
  const [message, setMessage] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  const entetes = useCallback(() => ({ "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }), [token]);

  const charger = useCallback(async () => {
    try {
      const r = await fetch(`/api/bookings/${bookingId}/intervenants`, { headers: entetes() });
      if (!r.ok) { setDonnees(null); return; }
      setDonnees(await r.json());
    } catch { setDonnees(null); }
  }, [bookingId, entetes]);

  useEffect(() => { charger(); }, [charger, statut]);

  const societe = SOCIETES.includes(user?.entityType) || SOCIETES.includes(user?.sellerType);
  if (!donnees || (!societe && donnees.intervenants.length === 0)) return null;

  const disponibles = donnees.intervenants.filter((i) => i.disponible);

  const remplacer = async () => {
    if (!choix) return;
    setEnvoi(true); setErreur(null); setMessage(null);
    try {
      const r = await fetch(`/api/bookings/${bookingId}/intervenant`, { method: "PATCH", headers: entetes(), body: JSON.stringify({ driverId: choix }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Changement refusé."); return; }
      setMessage(`Mission confiée à ${d.chauffeur?.nom}. Le client est prévenu et peut annuler sans frais.`);
      setChoix(""); setLien(null);
      await charger();
    } catch { setErreur("Réseau indisponible : réessayez."); }
    finally { setEnvoi(false); }
  };

  const emettre = async () => {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch(`/api/bookings/${bookingId}/lien-mission`, { method: "POST", headers: entetes() });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || "Lien indisponible."); return; }
      setLien(d);
    } catch { setErreur("Réseau indisponible : réessayez."); }
    finally { setEnvoi(false); }
  };

  const copier = async () => {
    try { await navigator.clipboard.writeText(lien.lien); setMessage("Lien copié."); }
    catch { setMessage("Copie impossible : sélectionnez le lien ci-dessous."); }
  };

  const tel = chiffres(lien?.telephone);
  const texte = encodeURIComponent(lien?.message || "");

  return (
    <section style={boite} aria-labelledby={`intervenant-${bookingId}`}>
      <div id={`intervenant-${bookingId}`} style={titre}><UserCog size={16} aria-hidden="true" /> Chauffeur de la mission</div>
      <p style={{ margin: 0, fontSize: ".88rem", color: "#1e293b" }}>
        <strong>{donnees.actuel.nom || "—"}</strong>{donnees.actuel.vehicule ? ` · ${donnees.actuel.vehicule}` : ""}
      </p>

      {donnees.remplacable && donnees.intervenants.length > 0 && (
        <>
          <label htmlFor={`choix-${bookingId}`} style={aide}>Confier la mission à un autre de vos chauffeurs (avant le départ) :</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select id={`choix-${bookingId}`} value={choix} onChange={(e) => setChoix(e.target.value)} style={{ flex: "1 1 200px", minHeight: 44, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 10px", font: "inherit" }}>
              <option value="">Choisir un chauffeur…</option>
              {donnees.intervenants.map((i) => (
                <option key={i.id} value={i.id} disabled={!i.disponible}>
                  {i.nom}{i.vehicule ? ` — ${i.vehicule}` : ""}{i.raison ? ` (${i.raison})` : ""}
                </option>
              ))}
            </select>
            <button type="button" style={principal} disabled={!choix || envoi} onClick={remplacer}>Confier la mission</button>
          </div>
          {disponibles.length === 0 && <p style={aide}>Aucun autre chauffeur libre sur ce créneau (fiche publiée et permis déposé).</p>}
          <p style={aide}>Le client reçoit le nom du nouveau chauffeur et son véhicule, et peut annuler sans frais.</p>
        </>
      )}

      {STATUTS_LIEN.includes(statut) && (
        <>
          <div style={{ ...titre, marginTop: 4 }}><Link2 size={16} aria-hidden="true" /> Lien de mission</div>
          <p style={aide}>Votre chauffeur n'a pas besoin de compte : avec ce lien, il voit la course, indique chaque étape et partage sa position pendant le trajet. Ni le téléphone ni le montant du client n'y figurent.</p>
          {!lien ? (
            <button type="button" style={bouton} disabled={envoi} onClick={emettre}>Créer le lien de mission</button>
          ) : (
            <>
              <input readOnly value={lien.lien} aria-label="Lien de mission" onFocus={(e) => e.target.select()} style={{ minHeight: 44, borderRadius: 10, border: "1.5px solid #e2e8f0", padding: "0 10px", font: "inherit", fontSize: ".8rem" }} />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <a style={principal} href={`https://wa.me/${tel}?text=${texte}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a>
                <a style={bouton} href={`sms:${tel ? `+${tel}` : ""}?&body=${texte}`}><MessageSquare size={16} aria-hidden="true" /> SMS</a>
                <button type="button" style={bouton} onClick={copier}><Copy size={16} aria-hidden="true" /> Copier</button>
              </div>
              <p style={aide}>Recréer le lien désactive le précédent. Il cesse de marcher à la fin de la mission ou si vous changez de chauffeur.</p>
              <button type="button" style={{ ...bouton, alignSelf: "flex-start" }} disabled={envoi} onClick={emettre}>Recréer le lien</button>
            </>
          )}
        </>
      )}

      {message && <p role="status" style={{ margin: 0, fontSize: ".84rem", color: "#15803d", fontWeight: 700 }}>{message}</p>}
      {erreur && <p role="status" style={{ margin: 0, fontSize: ".84rem", color: "#b91c1c" }}>{erreur}</p>}
    </section>
  );
}
