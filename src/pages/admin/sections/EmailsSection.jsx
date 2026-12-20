import { useCallback, useEffect, useState } from "react";
import { Badge, StatCard, fmtDate, BoutonActualiser } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { AlertTriangle, Mail, Ban, CheckCircle2, Upload } from "lucide-react";
import { raisonLisible } from "../../../utils/raisonEmail";

// Onglet « Emails & Livraison » — extrait d'AdminPanel.jsx le 2026-11-02.
// 20/12/2026 : liste de TOUS les envois récents (et plus seulement les échecs),
// filtrable sur la campagne de recrutement ; statuts et raisons en français.

const STATUTS = {
  queued:     { label: "En file",        color: "#64748b", bg: "#f1f5f9" },
  sent:       { label: "Envoyé",         color: "#1e3a6e", bg: "#eff6ff" },
  delivered:  { label: "Remis",          color: "#047857", bg: "#ecfdf5" },
  bounced:    { label: "Rejeté",         color: "#ef4444", bg: "#fef2f2" },
  complained: { label: "Signalé spam",   color: "#dc2626", bg: "#fef2f2" },
  failed:     { label: "Échec immédiat", color: "#b45309", bg: "#fffbeb" },
  simulated:  { label: "Non envoyé",     color: "#94a3b8", bg: "#f8fafc" },
};

const MODELES = {
  crm_recrutement_1: "Campagne recrutement — présentation",
  crm_recrutement_2: "Campagne recrutement — relance",
  crm_prospection_1: "Campagne — présentation",
  crm_prospection_2: "Campagne — relance",
  crm_prospection_test: "Campagne — e-mail de test",
  client_campagne: "Campagne clients",
  client_auto_bienvenue: "Clients — bienvenue",
  client_auto_sans_reservation: "Clients — pas encore de réservation",
  client_auto_inactif: "Clients — client inactif",
  client_test: "Campagne clients — e-mail de test",
};

const etat = (e) => (e.openedAt && !["bounced", "complained", "failed"].includes(e.status)
  ? { label: "Ouvert", color: "#047857", bg: "#d1fae5" }
  : STATUTS[e.status] || { label: e.status, color: "#94a3b8", bg: "#f8fafc" });

export default function EmailsSection({ headers, emailDeliveryLoading, emailStats, loadEmailDelivery }) {
  // Filtres combinables (20/12/2026) : campagne (recrutement aujourd'hui,
  // clients plus tard), métier du prospect, échecs seulement.
  const [campagne, setCampagne] = useState("");
  const [metier, setMetier] = useState("");
  const [statut, setStatut] = useState("");
  const [envois, setEnvois] = useState(null);
  const [resume, setResume] = useState(null);
  const [options, setOptions] = useState({ campagnes: {}, metiers: [] });

  const chargerEnvois = useCallback(async () => {
    const q = new URLSearchParams({ limit: "150" });
    if (campagne) q.set("campagne", campagne);
    if (metier) q.set("metier", metier);
    if (statut) q.set("statut", statut);
    try {
      const r = await fetch(`/api/comm/recent?${q}`, { headers });
      const d = r.ok ? await r.json() : {};
      setEnvois(d.envois || []);
      setResume(d.resume || null);
      if (d.campagnes || d.metiers) setOptions({ campagnes: d.campagnes || {}, metiers: d.metiers || [] });
    } catch { setEnvois([]); setResume(null); }
  }, [headers, campagne, metier, statut]);
  useEffect(() => { chargerEnvois(); }, [chargerEnvois]);

  const actualiser = () => { loadEmailDelivery?.(); chargerEnvois(); };

  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <div>
          <h2 className={styles.uiTitreSection}><Mail size={16} aria-hidden="true" /> Emails & Livraison</h2>
          <p className={styles.uiSousTitre}>
            Suivi réel des envois (Resend) — LOI, Accords, factures, confirmations, campagne de recrutement… Un e-mail « Envoyé » n'est confirmé « Remis » que via le webhook Resend
            (ou l'ouverture du message) ; « Rejeté / Signalé spam » signifie que le serveur destinataire a explicitement refusé l'e-mail.
          </p>
        </div>
        <BoutonActualiser onClick={actualiser} />
      </div>

      {emailDeliveryLoading ? (
        <div className={styles.loadingBox}><div className={styles.spinner} /></div>
      ) : (
        <>
          <div style={{ background: "#fffbeb", border: "1.5px solid #fcd34d", borderRadius: 10, padding: "10px 14px", marginBottom: 16, fontSize: ".82rem", color: "#92400e" }}>
            <AlertTriangle size={16} aria-hidden="true" /> Si « Rejetés / spam » reste élevé : vérifiez dans le dashboard Resend (Domains) que <code>vit-auto.com</code> est bien « Verified »
            (SPF/DKIM/DMARC) — un domaine non vérifié fait rejeter une grande partie des e-mails par Gmail/Outlook. Le webhook Resend doit aussi être
            configuré (Webhooks → email.delivered/bounced/complained/delivery_delayed → <code>RESEND_WEBHOOK_SECRET</code> côté serveur) pour que ce
            tableau reflète la réalité plutôt que de rester bloqué sur « Envoyé ».
          </div>

          <div className={styles.statsGrid} style={{ marginBottom: 20 }}>
            <StatCard icon={<Upload size={20} aria-hidden="true" />} label="Envoyés (e-mail)" value={emailStats?.email?.totalSent || 0} color="#1e3a6e" />
            <StatCard icon={<CheckCircle2 size={20} aria-hidden="true" />} label="Remis / ouverts" value={emailStats?.email?.totalOpened || 0} sub={`${emailStats?.email?.openRate || 0} % de taux d'ouverture`} color="#10b981" />
            <StatCard icon={<Ban size={20} aria-hidden="true" />} label="Rejetés / spam" value={(emailStats?.byStatus?.bounced || 0) + (emailStats?.byStatus?.complained || 0)} color="#ef4444" />
            <StatCard icon={<AlertTriangle size={20} aria-hidden="true" />} label="Échecs immédiats" value={emailStats?.byStatus?.failed || 0} color="#f59e0b" />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between", margin: "0 0 10px" }}>
            <h3 style={{ fontSize: ".95rem", fontWeight: 800, color: "#0f1b3f", margin: 0 }}>Envois récents</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <select aria-label="Campagne" value={campagne} onChange={(e) => setCampagne(e.target.value)} style={{ padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44 }}>
                <option value="">Toutes les campagnes</option>
                {Object.entries(options.campagnes).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <select aria-label="Métier" value={metier} onChange={(e) => setMetier(e.target.value)} style={{ padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44 }}>
                <option value="">Tous les métiers</option>
                {options.metiers.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <select aria-label="Statut" value={statut} onChange={(e) => setStatut(e.target.value)} style={{ padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".82rem", minHeight: 44 }}>
                <option value="">Tous les statuts</option>
                <option value="echecs">Échecs seulement</option>
              </select>
            </div>
          </div>

          {resume && envois?.length > 0 && (
            <p role="note" style={{ fontSize: ".82rem", color: "#475569", margin: "0 0 10px" }}>
              Pour ce filtre : <strong>{resume.total}</strong> envoyé{resume.total > 1 ? "s" : ""} · <strong>{resume.remis}</strong> remis · <strong>{resume.ouverts}</strong> ouvert{resume.ouverts > 1 ? "s" : ""} · <strong>{resume.rejetes}</strong> rejeté{resume.rejetes > 1 ? "s" : ""}
            </p>
          )}

          {envois === null ? (
            <div className={styles.loadingBox}><div className={styles.spinner} /></div>
          ) : envois.length === 0 ? (
            <div style={{ textAlign: "center", padding: "20px 0", color: "#94a3b8" }}>
              <p style={{ margin: 0 }}>Aucun envoi pour ce filtre.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Destinataire</th>
                    <th>Message</th>
                    <th>Métier</th>
                    <th>Statut</th>
                    <th>Détail</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {envois.map((e) => {
                    const st = etat(e);
                    const echec = ["bounced", "complained", "failed"].includes(e.status);
                    const raison = echec ? raisonLisible(e.errorMessage) : null;
                    return (
                      <tr key={e._id} className={styles.tr}>
                        <td style={{ fontSize: ".82rem", overflowWrap: "anywhere" }}>{e.to}</td>
                        <td style={{ fontSize: ".82rem" }}>
                          {MODELES[e.template] || e.template || "—"}
                          {e.subject && <span className={styles.vehMeta}>{e.subject}</span>}
                        </td>
                        <td style={{ fontSize: ".8rem" }}>{e.context?.metier || "—"}</td>
                        <td><Badge label={st.label} color={st.color} bg={st.bg} /></td>
                        <td style={{ fontSize: ".78rem", color: "#64748b", maxWidth: 320 }}>
                          {echec ? (
                            <>
                              {raison}
                              {e.errorMessage && raison !== e.errorMessage && (
                                <details><summary style={{ cursor: "pointer", minHeight: 24 }}>Message d'origine</summary>{e.errorMessage}</details>
                              )}
                            </>
                          ) : e.openedAt ? `Ouvert le ${fmtDate(e.openedAt)}` : e.deliveredAt ? `Remis le ${fmtDate(e.deliveredAt)}` : "—"}
                        </td>
                        <td className={styles.tdDate}>{fmtDate(e.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
