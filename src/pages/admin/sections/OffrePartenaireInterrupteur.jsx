import { useEffect, useState } from "react";
import { Crown } from "lucide-react";
import { api } from "../../../utils/apiClient";
import styles from "../../AdminPanel.module.css";

// ── Offre Partenaire Fondateur : ouverte ou fermée (2026-12-11) ──────────────────────
// Fermeture AUTOMATIQUE à la date de fin ; l'admin général peut la fermer plus
// tôt, la rouvrir ou la reconduire avec une nouvelle date. Le serveur refuse
// tout autre poste (requireGeneralAdmin) : le message s'affiche ici.
const enDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

export default function OffrePartenaireInterrupteur() {
  const [etat, setEtat] = useState(null);
  const [date, setDate] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState(null);

  const charger = () => api.get("/api/admin/business-config/offre-fondateur")
    .then((d) => { setEtat(d); setDate(enDate(d?.finInscriptions)); })
    .catch(() => setEtat(null));
  useEffect(() => { charger(); }, []);

  const appliquer = async (ouverte) => {
    setEnvoi(true); setMessage(null);
    try {
      const d = await api.patch("/api/admin/business-config/offre-fondateur", { ouverte, finInscriptions: date || undefined });
      setEtat(d); setDate(enDate(d?.finInscriptions));
      setMessage({ ok: true, texte: d?.message || "Enregistré." });
    } catch (err) {
      setMessage({ ok: false, texte: err?.message || "Modification refusée." });
    } finally { setEnvoi(false); }
  };

  if (!etat) return null;
  const fin = new Date(etat.finInscriptions).toLocaleDateString("fr-FR", { timeZone: "UTC" });
  return (
    <div className={styles.chartCard}>
      <h3 className={styles.chartTitle}><Crown size={16} aria-hidden="true" /> Offre Partenaire Fondateur : inscriptions</h3>
      <p style={{ margin: "0 0 10px", fontSize: ".85rem", color: "#334155" }}>
        {etat.ouverte
          ? <>Ouverte. Elle se fermera automatiquement le <strong>{fin}</strong>.</>
          : etat.raison === "echue"
            ? <>Fermée automatiquement le <strong>{fin}</strong>.</>
            : <>Fermée par l'administration (date prévue : {fin}).</>}
        {" "}Fermée, elle n'est plus proposée ; les dossiers commencés peuvent être terminés et les fondateurs signés gardent leurs 12 mois.
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div>
          <label className={styles.uiLibelle} htmlFor="offre-fin">Date de fin des inscriptions</label>
          <input id="offre-fin" type="date" value={date} onChange={(e) => setDate(e.target.value)}
            style={{ padding: "6px 8px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem" }} />
        </div>
        <button className={styles.btnApprove} disabled={envoi} onClick={() => appliquer(true)}>
          {etat.ouverte ? "Enregistrer la date" : "Rouvrir / reconduire"}
        </button>
        {etat.ouverte && (
          <button className={styles.btnReject} disabled={envoi} onClick={() => appliquer(false)}>Fermer l'offre maintenant</button>
        )}
      </div>
      {message && <p role={message.ok ? "status" : "alert"} style={{ margin: "8px 0 0", fontSize: ".8rem", color: message.ok ? "#047857" : "#b91c1c" }}>{message.texte}</p>}
      <p style={{ margin: "6px 0 0", fontSize: ".76rem", color: "#64748b" }}>Réservé à l'administrateur général.</p>
    </div>
  );
}
