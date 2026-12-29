import { MaintenanceSection } from "./MaintenanceSection.jsx";
import { JournalSecurite } from "./JournalSecurite.jsx";
import styles from "../../AdminPanel.module.css";
import { Plug, Stethoscope, Timer } from "lucide-react";
import { BoutonActualiser, EnTeteSection } from "../shared.jsx";

// Libellés français des états renvoyés par /api/health (valeurs techniques
// inchangées côté serveur).
const ETATS = { healthy: "opérationnel", degraded: "dégradé", unhealthy: "en panne", connected: "connecté", ready: "prêt", configured: "configuré", disabled: "désactivé", "sync-mode": "mode synchrone", unavailable: "indisponible", console: "console (non envoyé)", resend: "Resend", smtp: "SMTP", disconnected: "déconnecté", true: "actif", false: "inactif" };
const SERVICES = { database: "Base de données", redis: "Cache Redis", queues: "Files de tâches", socketio: "Temps réel (Socket.IO)", email: "E-mails", imagekit: "Images (ImageKit)", whatsapp: "WhatsApp", push: "Notifications push", sentry: "Suivi d'erreurs (Sentry)", fieldencryption: "Chiffrement des champs", adminalertemail: "Alertes e-mail admin" };
const libEtat = (v) => ETATS[String(v)] || String(v);
const ETATS_TACHE = {
  erreur:    { l: "Erreur au dernier passage", c: "#dc2626", bg: "#fef2f2" },
  en_retard: { l: "Arrêtée depuis plus de 26 h", c: "#d97706", bg: "#fffbeb" },
  en_cours:  { l: "En cours",                c: "#2563eb", bg: "#eff6ff" },
  ok:        { l: "OK",                      c: "#059669", bg: "#f0fdf4" },
};
const quand = (d) => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "jamais");

// Tâches automatiques du serveur (29/12/2026) : relances, facturation,
// campagnes, taux de change… — dernier passage, réussite ou erreur.
function TachesAutomatiques({ taches }) {
  if (!Array.isArray(taches)) return null;
  const alertes = taches.filter((t) => t.etat === "erreur" || t.etat === "en_retard").length;
  return (
    <div className={styles.chartCard} style={{ marginTop: 20 }} data-testid="taches-automatiques">
      <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#0f1b3f", margin: "0 0 4px" }}><Timer size={16} aria-hidden="true" /> Tâches automatiques</h3>
      <p style={{ fontSize: ".8rem", color: alertes ? "#b91c1c" : "#64748b", margin: "0 0 12px", fontWeight: alertes ? 700 : 400 }}>
        {alertes ? `${alertes} tâche${alertes > 1 ? "s" : ""} à surveiller sur ${taches.length}.` : `Les ${taches.length} tâches tournent normalement.`}
      </p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead><tr><th>Tâche</th><th>État</th><th>Dernier passage</th><th>Dernière réussite</th></tr></thead>
          <tbody>
            {taches.map((t) => {
              const e = ETATS_TACHE[t.etat] || ETATS_TACHE.ok;
              return (
                <tr key={t.nom} className={styles.tr}>
                  <td style={{ fontSize: ".84rem", fontWeight: 600 }}>{t.libelle}</td>
                  <td>
                    <span style={{ padding: "2px 8px", borderRadius: 6, background: e.bg, color: e.c, fontWeight: 700, fontSize: ".75rem" }}>{e.l}</span>
                    {t.messageErreur && <div style={{ fontSize: ".72rem", color: "#b91c1c", marginTop: 4 }}>{t.messageErreur}</div>}
                  </td>
                  <td style={{ fontSize: ".8rem", color: "#475569" }}>{quand(t.dernierPassage)}</td>
                  <td style={{ fontSize: ".8rem", color: "#475569" }}>{t.dernierSucces ? quand(t.dernierSucces) : "non mesurée"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Onglet « Santé système » — extrait d'AdminPanel.jsx le 2026-11-02, à l'identique :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function SanteSystemeSection({
  headers, loadSystemHealth, systemHealth, systemHealthLoading,
}) {
  return (
    <div className={styles.tabContent}>
      <EnTeteSection icone={Stethoscope} titre="Santé système" sousTitre="État des services du serveur et des intégrations en production.">
        <BoutonActualiser onClick={loadSystemHealth} />
      </EnTeteSection>

      {systemHealthLoading ? (
        <p style={{ color: "#64748b" }}>Chargement…</p>
      ) : !systemHealth ? (
        <p style={{ color: "#64748b" }}>Impossible de joindre /api/health.</p>
      ) : (
        <>
          <p style={{ color: "#64748b", fontSize: ".85rem", marginBottom: 16 }}>
            Statut global : <strong style={{ color: systemHealth.status === "healthy" ? "#059669" : "#dc2626" }}>{libEtat(systemHealth.status)}</strong>
            {" · "}En service depuis : {Math.floor((systemHealth.uptime || 0) / 3600)}h{Math.floor(((systemHealth.uptime || 0) % 3600) / 60)}min
            {systemHealth.memory && ` · Mémoire : ${systemHealth.memory.used} / ${systemHealth.memory.total}`}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10 }}>
            {Object.entries(systemHealth.services || {}).map(([name, value]) => {
              const ok = ["connected", "ready", "resend", "smtp", "configured", true].includes(value);
              const neutral = ["disabled", "sync-mode"].includes(value);
              const color = ok ? "#059669" : neutral ? "#94a3b8" : "#dc2626";
              const bg = ok ? "#f0fdf4" : neutral ? "#f8fafc" : "#fef2f2";
              return (
                <div key={name} className={styles.chartCard} style={{ background: bg, borderColor: color }}>
                  <div style={{ fontSize: ".72rem", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>{SERVICES[name.toLowerCase()] || name}</div>
                  <div style={{ fontSize: "1rem", fontWeight: 800, color }}>{libEtat(value)}</div>
                </div>
              );
            })}
          </div>
          <TachesAutomatiques taches={systemHealth.tachesAutomatiques} />
          {systemHealth.integrations && (
            <div style={{ marginTop: "1.5rem" }}>
              <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#0f1b3f", margin: "0 0 4px" }}><Plug size={16} aria-hidden="true" /> Intégrations configurées en production</h3>
              <p style={{ margin: "0 0 .75rem", fontSize: ".8rem", color: "#64748b" }}>Seuls les noms des variables manquantes sont affichés, jamais leurs valeurs. À compléter dans les variables d'environnement Render.</p>
              <div style={{ overflowX: "auto" }}>
                <table className={styles.table} style={{ width: "100%", fontSize: ".82rem" }}>
                  <thead><tr><th>Intégration</th><th>État</th><th>Variables manquantes</th></tr></thead>
                  <tbody>
                    {Object.entries(systemHealth.integrations).map(([nom, { etat, manquantes }]) => (
                      <tr key={nom}>
                        <td>{nom}</td>
                        <td style={{ fontWeight: 700, color: etat === "configuré" ? "#059669" : etat === "incomplet" ? "#d97706" : "#94a3b8" }}>{etat}</td>
                        <td style={{ fontFamily: "monospace", fontSize: ".75rem", overflowWrap: "anywhere" }}>{manquantes.join(", ") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
      <JournalSecurite headers={headers} />
      <MaintenanceSection headers={headers} />
    </div>
  );
}
