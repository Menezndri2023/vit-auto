import { useEffect, useState } from "react";
import Ico from "../../../components/Icone/Ico";
import { Badge } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { Bell, MessageCircle, Radio, Globe, Mail, Megaphone, Smartphone } from "lucide-react";

// État RÉEL d'un canal (19/12/2026), lu dans /api/health comme l'onglet Santé
// système. La carte affichait en dur « Email (Nodemailer) : À configurer » et
// « WhatsApp : Bientôt » alors que les e-mails partent par Resend et que
// WhatsApp Meta fonctionne.
const ACTIF = "#10b981", ATTENTION = "#f59e0b", ETEINT = "#94a3b8";
function etatCanal(services, cle) {
  const entree = Object.entries(services || {}).find(([k]) => k.toLowerCase() === cle);
  if (!entree) return { status: "État inconnu", color: ETEINT };
  const v = String(entree[1]);
  if (cle === "email") {
    if (v === "resend") return { status: "Actif (Resend)", color: ACTIF };
    if (v === "smtp") return { status: "Actif (SMTP)", color: ACTIF };
    if (v === "console") return { status: "Non envoyé (console)", color: ATTENTION };
  }
  if (["configured", "ready", "connected", "true"].includes(v)) return { status: "Actif", color: ACTIF };
  if (["disabled", "false"].includes(v)) return { status: "Désactivé", color: ETEINT };
  return { status: v, color: ATTENTION };
}

// Onglet « Notifications & Broadcast » — extrait d'AdminPanel.jsx le 2026-11-02 :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function NotificationsSection({
  broadcastForm, broadcastSending, sendBroadcast, setBroadcastForm, headers,
}) {
  const [services, setServices] = useState(null);
  useEffect(() => {
    let actif = true;
    // /api/health : 503 quand le système est dégradé, avec le détail quand même.
    fetch("/api/health", { headers })
      .then((r) => r.json().catch(() => null))
      .then((d) => { if (actif && d?.services) setServices(d.services); })
      .catch(() => {});
    return () => { actif = false; };
  }, [headers]);
  const charge = services === null;
  const canal = (cle) => (charge ? { status: "Vérification…", color: ETEINT } : etatCanal(services, cle));
  return (
    <div className={styles.tabContent}>
      <h2 style={{ fontSize:"1.1rem", fontWeight:800, color:"#0f1b3f", margin:"0 0 1.5rem" }}><Bell size={16} aria-hidden="true" /> Centre de notifications</h2>

      {/* Broadcast */}
      <div className={styles.chartCard} style={{ marginBottom:"1.5rem" }}>
        <h3 className={styles.chartTitle}><Megaphone size={16} aria-hidden="true" /> Envoyer une notification groupée</h3>
        <div style={{ display:"flex", flexDirection:"column", gap:10, maxWidth:520 }}>
          <input style={{ borderRadius:8, border:"1.5px solid #e2e8f0", padding:"10px 14px", fontSize:"0.9rem", fontFamily:"inherit" }}
            placeholder="Titre *" value={broadcastForm.titre}
            onChange={e => setBroadcastForm({ ...broadcastForm, titre: e.target.value })} />
          <textarea style={{ borderRadius:8, border:"1.5px solid #e2e8f0", padding:"10px 14px", fontSize:"0.9rem", resize:"vertical", fontFamily:"inherit" }}
            rows={3} placeholder="Message *" value={broadcastForm.message}
            onChange={e => setBroadcastForm({ ...broadcastForm, message: e.target.value })} />
          <select style={{ borderRadius:8, border:"1.5px solid #e2e8f0", padding:"10px 14px", fontSize:"0.9rem" }}
            value={broadcastForm.targetRole} onChange={e => setBroadcastForm({ ...broadcastForm, targetRole: e.target.value })}>
            <option value="all">Tous les utilisateurs</option>
            <option value="client">Clients uniquement</option>
            <option value="partenaire">Partenaires uniquement</option>
            <option value="chauffeur">Chauffeurs uniquement</option>
            <option value="importateur">Importateurs</option>
          </select>
          <input style={{ borderRadius:8, border:"1.5px solid #e2e8f0", padding:"10px 14px", fontSize:"0.9rem", fontFamily:"inherit" }}
            placeholder="Lien interne (ex: /catalogue) — optionnel" value={broadcastForm.lien}
            onChange={e => setBroadcastForm({ ...broadcastForm, lien: e.target.value })} />
          <button className={styles.btnPrimary} style={{ width:"fit-content" }}
            disabled={broadcastSending} onClick={sendBroadcast}>
            {broadcastSending ? "Envoi en cours…" : "Envoyer la notification"}
          </button>
        </div>
      </div>

      {/* Canaux disponibles */}
      <div className={styles.chartCard}>
        <h3 className={styles.chartTitle}><Radio size={16} aria-hidden="true" /> Canaux de communication</h3>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))", gap:12 }}>
          {[
            { icon:<Bell size={16} aria-hidden="true" />, label:"Notifications in-app", status:"Actif", color:ACTIF },
            { icon:<Mail size={16} aria-hidden="true" />, label:"E-mail", ...canal("email") },
            { icon:<MessageCircle size={16} aria-hidden="true" />, label:"WhatsApp", ...canal("whatsapp") },
            { icon:<Globe size={16} aria-hidden="true" />, label:"Notifications push", ...canal("push") },
            { icon:<Smartphone size={16} aria-hidden="true" />, label:"SMS", status:"Non proposé", color:ETEINT },
          ].map(c => (
            <div key={c.label} style={{ background:"#f8fafc", borderRadius:12, padding:"16px", border:"1.5px solid #e2e8f0" }}>
              <div style={{ fontSize:"1.5rem", marginBottom:8 }}><Ico e={c.icon} /></div>
              <div style={{ fontWeight:700, fontSize:"0.88rem", color:"#0f1b3f", marginBottom:4 }}>{c.label}</div>
              <Badge label={c.status} color={c.color} bg={c.color+"18"} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
