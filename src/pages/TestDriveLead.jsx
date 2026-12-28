import Ico from "../components/Icone/Ico";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import DocumentsReservation from "../components/DocumentsPro/DocumentsReservation";
import { getCustomerServiceContact } from "../utils/customerServiceContact";
import { SALE_LEAD_COLORS, fmtLeadDate } from "../constants/salesLeads";
import { useI18n } from "../context/I18nContext";
import { localeDe } from "../utils/localeLangue";
import { statutLead, creneauLead, historiqueLead } from "../utils/salesLeadsLangue";
import styles from "./TestDriveLead.module.css";

// Suivi d'une demande d'essai côté client (docs/vente-demande-essai.md §5, §6,
// §10) — accessible connecté (compte propriétaire) ou par le lien signé reçu
// par SMS/WhatsApp/e-mail (`?t=`), sans créer de compte.
const SLOTS = ["morning", "afternoon", "evening", "custom"];
const TERMINAL = ["SOLD", "LOST", "CANCELLED"];
const CANCELABLE = ["NEW", "QUALIFYING", "SENT_TO_PARTNER", "PARTNER_ACCEPTED", "ALTERNATIVE_PROPOSED", "CUSTOMER_CONFIRMED", "TEST_DRIVE_SCHEDULED"];
const FOLLOW_UP_OK = ["TEST_DRIVE_SCHEDULED", "TEST_DRIVE_COMPLETED", "CUSTOMER_INTERESTED", "NEGOTIATION", "CUSTOMER_NO_SHOW"];

function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export default function TestDriveLead() {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const { reference } = useParams();
  const [params] = useSearchParams();
  const token = params.get("t");
  const { isAuthenticated, authFetch, authReady, token: jetonSession } = useAuth();
  const [lead, setLead] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [otherSlot, setOtherSlot] = useState(null); // { date, slot, customSlot }
  const [cancelling, setCancelling] = useState(false);

  const call = useCallback(async (path, options = {}) => {
    const q = token ? `?t=${encodeURIComponent(token)}` : "";
    const url = `/api/sales-leads/public/${encodeURIComponent(reference)}${path}${q}`;
    const doFetch = isAuthenticated ? authFetch : (u, o) => fetch(u, { ...o, headers: { "Content-Type": "application/json", ...o.headers } });
    const res = await doFetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || t("ve.cl.erreur"));
    return data;
  }, [reference, token, isAuthenticated, authFetch, t]);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setLoading(true);
    call("")
      .then((d) => { if (!cancelled) setLead(d.lead); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [call, authReady]);

  const act = async (path, body) => {
    setBusy(true); setError("");
    try {
      const d = await call(path, { method: "POST", body: JSON.stringify(body || {}) });
      setLead(d.lead);
      setOtherSlot(null); setCancelling(false);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const service = useMemo(() => getCustomerServiceContact(lead?.listingSnapshot?.country), [lead]);
  const [bg, fg] = SALE_LEAD_COLORS[lead?.status] || ["#e5e7eb", "#374151"];
  const isPast = lead?.appointment?.endAt && new Date(lead.appointment.endAt) < new Date();
  const showFollowUp = lead && FOLLOW_UP_OK.includes(lead.status) && !lead.followUp?.response && (lead.status !== "TEST_DRIVE_SCHEDULED" || isPast);

  if (loading) return <div className={styles.page}><div className={styles.card}>{t("ve.op.chargement")}</div></div>;
  if (!lead) {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.h1}>{t("ve.cl.introuvable")}</h1>
          <p className={styles.muted}>{error || t("ve.cl.lienInvalide")} {!isAuthenticated && <>{t("ve.cl.siCompte")} <Link to={`/login?next=/essai/${reference}`}>{t("ve.cl.connectezVous")}</Link>.</>}</p>
          <Link to="/catalogue" className={styles.primary}>{t("ve.cl.voirVehicules")}</Link>
        </div>
      </div>
    );
  }

  const v = lead.listingSnapshot || {};
  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.head}>
          {v.image && <img src={v.image} alt="" className={styles.thumb} />}
          <div>
            <p className={styles.ref}>{lead.requestType === "callback" ? t("ve.cl.demandeRappel") : t("ve.filtre.requests")} · {lead.reference}</p>
            <h1 className={styles.h1}>{v.title}</h1>
            <p className={styles.muted}>{[v.ville, v.annee].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <span className={styles.badge} style={{ background: bg, color: fg }}>{statutLead(t, lead.status)}</span>

        {/* ── Rendez-vous ── */}
        {lead.appointment?.date && !["CANCELLED", "LOST"].includes(lead.status) && (
          <section className={styles.section}>
            <h2 className={styles.h2}><Ico e="📅" /> {t("ve.cl.rdv")}</h2>
            <p className={styles.big}>{fmtLeadDate(lead.appointment.date, false, loc)}{lead.appointment.time ? t("ve.op.aHeure", { h: lead.appointment.time }) : ""}</p>
            {lead.appointment.address && <p className={styles.line}><Ico e="📍" /> {lead.appointment.address}</p>}
            {lead.appointment.instructions && <p className={styles.line}><Ico e="ℹ️" /> {lead.appointment.instructions}</p>}
            <p className={styles.line}><Ico e="☎️" /> {t("ve.cl.service")} <a href={`tel:${service.tel}`}>{service.display}</a></p>
          </section>
        )}

        {/* ── Créneau proposé par le vendeur ── */}
        {lead.status === "ALTERNATIVE_PROPOSED" && lead.alternative?.date && (
          <section className={`${styles.section} ${styles.highlight}`}>
            <h2 className={styles.h2}><Ico e="🔄" /> {t("ve.cl.nouveauCreneau")}</h2>
            <p className={styles.big}>{fmtLeadDate(lead.alternative.date, false, loc)}{lead.alternative.time ? t("ve.op.aHeure", { h: lead.alternative.time }) : lead.alternative.slot ? ` (${creneauLead(t, lead.alternative.slot) || lead.alternative.slot})` : ""}</p>
            {lead.alternative.note && <p className={styles.line}>« {lead.alternative.note} »</p>}
            {!otherSlot ? (
              <div className={styles.actions}>
                <button className={styles.primary} disabled={busy} onClick={() => act("/alternative", { accept: true })}>{t("ve.op.accepter")}</button>
                <button className={styles.secondary} disabled={busy} onClick={() => setOtherSlot({ date: "", slot: "", customSlot: "" })}>{t("ve.cl.choisirAutre")}</button>
              </div>
            ) : (
              <div className={styles.form}>
                <label className={styles.field}><span>{t("ve.op.nouvelleDate")}</span><input type="date" min={todayISO()} value={otherSlot.date} onChange={(e) => setOtherSlot({ ...otherSlot, date: e.target.value })} /></label>
                <div className={styles.chips}>
                  {SLOTS.map((k) => (
                    <button key={k} type="button" className={[styles.chip, otherSlot.slot === k ? styles.chipOn : ""].join(" ")} onClick={() => setOtherSlot({ ...otherSlot, slot: k })}>{k === "custom" ? t("ve.creneau.autre") : creneauLead(t, k)}</button>
                  ))}
                </div>
                {otherSlot.slot === "custom" && <input className={styles.input} placeholder={t("ve.cl.creneauEx")} value={otherSlot.customSlot} onChange={(e) => setOtherSlot({ ...otherSlot, customSlot: e.target.value })} />}
                <div className={styles.actions}>
                  <button className={styles.primary} disabled={busy || !otherSlot.date || !otherSlot.slot} onClick={() => act("/alternative", { accept: false, newDate: otherSlot.date, newSlot: otherSlot.slot, customSlot: otherSlot.customSlot })}>{t("ve.cl.envoyerVendeur")}</button>
                  <button className={styles.secondary} disabled={busy} onClick={() => setOtherSlot(null)}>{t("ve.cl.retour")}</button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ── Suivi après l'essai ── */}
        {showFollowUp && (
          <section className={`${styles.section} ${styles.highlight}`}>
            <h2 className={styles.h2}>{t("ve.cl.poursuivre")}</h2>
            <p className={styles.muted}>{t("ve.cl.espere")}</p>
            <div className={styles.grid2}>
              <button className={styles.primary} disabled={busy} onClick={() => act("/follow-up", { response: "interested" })}>{t("ve.cl.interesse")}</button>
              <button className={styles.primary} disabled={busy} onClick={() => act("/follow-up", { response: "offer" })}>{t("ve.cl.offre")}</button>
              <button className={styles.secondary} disabled={busy} onClick={() => act("/follow-up", { response: "thinking" })}>{t("ve.cl.reflechis")}</button>
              <button className={styles.secondary} disabled={busy} onClick={() => act("/follow-up", { response: "not_interested" })}>{t("ve.cl.plusInteresse")}</button>
            </div>
          </section>
        )}
        {lead.followUp?.response && (
          <p className={styles.muted}>{t("ve.cl.votreReponse")} <strong>{t(`ve.op.suivi.${lead.followUp.response}`)}</strong>. {["interested", "offer"].includes(lead.followUp.response) && t("ve.cl.contact")}</p>
        )}

        {/* ── Demande initiale ── */}
        <section className={styles.section}>
          <h2 className={styles.h2}>{t("ve.cl.votreDemande")}</h2>
          {lead.requested?.date && <p className={styles.line}>{t("ve.op.souhaite", { d: `${fmtLeadDate(lead.requested.date, false, loc)} — ${lead.requested.slot === "custom" ? lead.requested.customSlot : creneauLead(t, lead.requested.slot)}` })}</p>}
          {lead.requested?.message && <p className={styles.line}>« {lead.requested.message} »</p>}
          <p className={styles.line}>{t("ve.cl.contactLib")} {lead.client?.firstName} {lead.client?.lastName} · {lead.client?.phone}{lead.client?.city ? ` · ${lead.client.city}` : ""}</p>
          {lead.status === "LOST" && lead.lostReason && <p className={styles.line}>{t("ve.cl.motif")} {lead.lostReason}</p>}
        </section>

        {/* Documents du vendeur (bon de commande à signer, reçus, facture). */}
        {isAuthenticated && jetonSession && lead._id && (
          <DocumentsReservation source="lead" sourceId={lead._id} token={jetonSession} role="client" />
        )}

        {/* ── Historique ── */}
        {lead.history?.length > 0 && (
          <section className={styles.section}>
            <h2 className={styles.h2}>{t("ve.op.historique")}</h2>
            <ol className={styles.timeline}>
              {[...lead.history].reverse().map((h, i) => (
                <li key={i}><span>{fmtLeadDate(h.timestamp, true, loc)}</span>{historiqueLead(t, h.action)}</li>
              ))}
            </ol>
          </section>
        )}

        {error && <p className={styles.error} role="alert">{error}</p>}

        {CANCELABLE.includes(lead.status) && !TERMINAL.includes(lead.status) && (
          !cancelling ? (
            <button className={styles.link} disabled={busy} onClick={() => setCancelling(true)}>{t("ve.cl.annuler")}</button>
          ) : (
            <div className={styles.actions}>
              <button className={styles.danger} disabled={busy} onClick={() => act("/cancel", { reason: "Annulée par le client" })}>{t("ve.cl.confirmerAnnulation")}</button>
              <button className={styles.secondary} disabled={busy} onClick={() => setCancelling(false)}>{t("ve.cl.garder")}</button>
            </div>
          )
        )}

        <p className={styles.footnote}>
          {t("ve.cl.pied")} <a href={`tel:${service.tel}`}>{service.display}</a>.
          {isAuthenticated && <> · <Link to="/dashboard">{t("ve.cl.monEspace")}</Link></>}
        </p>
      </div>
    </div>
  );
}
