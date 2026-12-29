import Ico from "../Icone/Ico";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useCurrency } from "../../context/CurrencyContext";
import { useToast } from "../../context/ToastContext";
import {
  SALE_LEAD_LABELS, SALE_LEAD_COLORS, fmtLeadDate as fmtLeadDateFr,
} from "../../constants/salesLeads";
import { useI18n } from "../../context/I18nContext";
import { libelleOu, localeDe } from "../../utils/localeLangue";
import { statutLead, creneauLead, historiqueLead, dureeReponse } from "../../utils/salesLeadsLangue";
import styles from "./AdminSalesLeads.module.css";

// Onglet admin « Leads vente » (docs/vente-demande-essai.md §17) : funnel
// complet, filtres, et fiche de chaque lead avec son historique horodaté.
const STATUSES = Object.keys(SALE_LEAD_LABELS);
const LEVEL_LABELS = { 1: "Niv. 1 — standard", 2: "Niv. 2 — important", 3: "Niv. 3 — forte valeur" };
const niveau = (t, n) => (LEVEL_LABELS[n] ? libelleOu(t, `asl.niv.${n}`, LEVEL_LABELS[n]) : n);

export default function AdminSalesLeads() {
  const { authFetch } = useAuth();
  const { t, lang } = useI18n();
  const fmtLeadDate = (d, avecHeure = false) => fmtLeadDateFr(d, avecHeure, localeDe(lang));
  const { formatLiteral } = useCurrency();
  // Montants des demandes dans leur devise (lot 4b) ; anciennes demandes en
  // USD : ancien affichage converti.
  const prixAnnonce = (snap) => (snap?.price != null ? formatLiteral(snap.price, snap.currency || "MAD") : "—");
  const montantsParDevise = (st, champ) => (st?.parDevise?.length
    ? st.parDevise.map((d) => formatLiteral(d[champ] || 0, d.devise)).join(" · ")
    : formatLiteral(0, "MAD"));
  const commissionDe = (l) => formatLiteral(l.commission?.amount ?? 0, l.commission?.devise || l.sale?.currency || "MAD");
  const { success, error: toastError } = useToast();
  const [params, setParams] = useSearchParams();
  const [funnel, setFunnel] = useState(null);
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ status: "", stage: "", level: "", city: "", search: "", from: "", to: "", minPrice: "", maxPrice: "" });
  const [selectedId, setSelectedId] = useState(params.get("lead") || null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ status: "", reason: "", level: "", internalNotes: "" });

  const query = useMemo(() => {
    const q = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) q.set(k, v); });
    return q.toString();
  }, [filters]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, b] = await Promise.all([authFetch(`/api/sales-leads/admin?${query}`), authFetch("/api/sales-leads/admin/funnel")]);
      const da = await a.json().catch(() => ({})); const db = await b.json().catch(() => ({}));
      if (a.ok) setLeads(da.leads || []);
      if (b.ok) setFunnel(db);
    } catch { /* l'onglet reste vide */ }
    setLoading(false);
  }, [authFetch, query]);

  useEffect(() => { load(); }, [load]);

  const openLead = useCallback(async (id) => {
    setSelectedId(id);
    setParams((p) => { const n = new URLSearchParams(p); if (id) n.set("lead", id); else n.delete("lead"); return n; }, { replace: true });
    if (!id) { setDetail(null); return; }
    try {
      const r = await authFetch(`/api/sales-leads/${id}`);
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setDetail(d.lead); setForm({ status: d.lead.status, reason: "", level: String(d.lead.qualification?.level || 1), internalNotes: d.lead.internalNotes || "" }); }
      else toastError(d.message || t("asl.introuvable"));
    } catch { toastError(t("asl.introuvable")); }
  }, [authFetch, setParams, toastError, t]);

  useEffect(() => { if (selectedId && !detail) openLead(selectedId); }, [selectedId, detail, openLead]);

  const act = async (path, body, okMsg) => {
    if (!detail) return;
    setBusy(true);
    try {
      const r = await authFetch(`/api/sales-leads/${detail._id}/admin/${path}`, { method: "POST", body: JSON.stringify(body || {}) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("asl.actionImpossible"));
      setDetail(d.lead);
      setLeads((ls) => ls.map((l) => (l._id === d.lead._id ? { ...l, ...d.lead, partner: l.partner } : l)));
      if (okMsg) success(okMsg);
      authFetch("/api/sales-leads/admin/funnel").then((r) => r.ok && r.json()).then((d) => d && setFunnel(d)).catch(() => {});
    } catch (e) { toastError(e.message); } finally { setBusy(false); }
  };

  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const [bg, fg] = SALE_LEAD_COLORS[detail?.status] || ["#e5e7eb", "#374151"];

  return (
    <div className={styles.wrap}>
      <div className={styles.headRow}>
        <div>
          <h2 className={styles.h2}><Ico e="🎯" /> {t("asl.titre")}</h2>
          <p className={styles.sub}>{t("asl.sousTitre")}</p>
        </div>
        <button className={styles.ghost} onClick={load} disabled={loading}>{t("asl.actualiser")}</button>
      </div>

      {funnel && (
        <>
          <div className={styles.funnel}>
            {funnel.funnel.map((s, i) => (
              <button key={s.key} className={[styles.stage, filters.stage === s.key ? styles.stageOn : ""].join(" ")}
                onClick={() => setFilters((f) => ({ ...f, stage: f.stage === s.key ? "" : s.key, status: "" }))}>
                <span className={styles.stageCount}>{s.count}</span>
                <span className={styles.stageLabel}>{libelleOu(t, `asl.etape.${s.key}`, s.label)}</span>
                {i > 0 && funnel.funnel[i - 1].count > 0 && <span className={styles.stageRate}>{Math.round((s.count / funnel.funnel[i - 1].count) * 100)} %</span>}
              </button>
            ))}
          </div>
          <div className={styles.kpis}>
            {[
              [t("asl.kpi.aQualifier"), funnel.pendingQualification, funnel.pendingQualification > 0],
              [t("asl.kpi.ventesAConfirmer"), funnel.pendingSales, funnel.pendingSales > 0],
              [t("asl.kpi.conversion"), `${funnel.stats?.conversionRate ?? 0} %`],
              [t("asl.kpi.reponse"), dureeReponse(t, funnel.stats?.avgResponseMs)],
              [t("asl.kpi.ca"), montantsParDevise(funnel.stats, "revenue")],
              [t("asl.kpi.commissions"), montantsParDevise(funnel.stats, "commission")],
            ].map(([label, value, alert]) => (
              <div key={label} className={[styles.kpi, alert ? styles.kpiAlert : ""].join(" ")}><span className={styles.kpiValue}>{value}</span><span className={styles.kpiLabel}>{label}</span></div>
            ))}
          </div>
        </>
      )}

      <div className={styles.filters}>
        <input placeholder={t("asl.f.recherche")} value={filters.search} onChange={setF("search")} />
        <select value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, stage: "" }))}>
          <option value="">{t("asl.f.tousStatuts")}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{statutLead(t, s)}</option>)}
        </select>
        <select value={filters.level} onChange={setF("level")}>
          <option value="">{t("asl.f.tousNiveaux")}</option>
          {[1, 2, 3].map((l) => <option key={l} value={l}>{niveau(t, l)}</option>)}
        </select>
        <input placeholder={t("asl.f.ville")} value={filters.city} onChange={setF("city")} />
        <input type="date" value={filters.from} onChange={setF("from")} title={t("asl.f.du")} />
        <input type="date" value={filters.to} onChange={setF("to")} title={t("asl.f.au")} />
        {/* Bornes en dirhams, comparées aux demandes en DH (lot 4b, aucune conversion). */}
        <input type="number" min="0" placeholder={t("asl.f.prixMin")} aria-label={t("asl.f.prixMin")} value={filters.minPrice} onChange={setF("minPrice")} />
        <input type="number" min="0" placeholder={t("asl.f.prixMax")} aria-label={t("asl.f.prixMax")} value={filters.maxPrice} onChange={setF("maxPrice")} />
      </div>

      <div className={styles.split}>
        <div className={styles.tableWrap}>
          {loading && leads.length === 0 ? <p className={styles.empty}>{t("asl.chargement")}</p> : leads.length === 0 ? <p className={styles.empty}>{t("asl.aucun")}</p> : (
            <table className={styles.table}>
              <thead><tr><th>{t("asl.col.reference")}</th><th>{t("asl.col.client")}</th><th>{t("asl.col.vehicule")}</th><th>{t("asl.col.partenaire")}</th><th>{t("asl.col.niv")}</th><th>{t("asl.col.statut")}</th><th>{t("asl.col.cree")}</th></tr></thead>
              <tbody>
                {leads.map((l) => {
                  const [b, f] = SALE_LEAD_COLORS[l.status] || ["#e5e7eb", "#374151"];
                  return (
                    <tr key={l._id} className={selectedId === l._id ? styles.rowOn : ""} onClick={() => openLead(l._id)}>
                      <td className={styles.mono}>{l.reference}</td>
                      <td>{l.client?.firstName} {l.client?.lastName}<br /><small>{l.client?.city || "—"}</small></td>
                      <td>{l.listingSnapshot?.title}<br /><small>{prixAnnonce(l.listingSnapshot)}</small></td>
                      <td>{l.partner?.firstName} {l.partner?.lastName}</td>
                      <td><span className={[styles.level, l.qualification?.level === 3 ? styles.level3 : l.qualification?.level === 2 ? styles.level2 : ""].join(" ")}>{l.qualification?.level}</span></td>
                      <td><span className={styles.badge} style={{ background: b, color: f }}>{statutLead(t, l.status)}</span></td>
                      <td><small>{fmtLeadDate(l.createdAt)}</small></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {detail && (
          <aside className={styles.detail}>
            <div className={styles.detailHead}>
              <div>
                <p className={styles.mono}>{detail.reference} · {detail.requestType === "callback" ? t("asl.rappel") : t("asl.essai")} · {niveau(t, detail.qualification?.level)}</p>
                <h3 className={styles.h3}>{detail.listingSnapshot?.title}</h3>
                <span className={styles.badge} style={{ background: bg, color: fg }}>{statutLead(t, detail.status)}</span>
              </div>
              <button className={styles.ghost} onClick={() => openLead(null)} aria-label={t("asl.fermer")}>×</button>
            </div>

            <dl className={styles.dl}>
              <dt>{t("asl.col.client")}</dt><dd>{detail.client?.firstName} {detail.client?.lastName} · <a href={`tel:${detail.client?.phone}`}>{detail.client?.phone}</a>{detail.client?.whatsapp && detail.client.whatsapp !== detail.client.phone ? ` · WA ${detail.client.whatsapp}` : ""}{detail.client?.email ? ` · ${detail.client.email}` : ""}<br /><small>{detail.client?.city || "—"} {detail.client?.country ? `(${detail.client.country})` : ""} · {detail.client?.userId ? t("asl.compteClient") : t("asl.invite")}</small></dd>
              <dt>{t("asl.col.partenaire")}</dt><dd>{detail.partner?.firstName} {detail.partner?.lastName}<br /><small>{detail.partner?.email} · {detail.partner?.phone || "—"}</small></dd>
              <dt>{t("asl.col.vehicule")}</dt><dd>{detail.listingSnapshot?.title} · {prixAnnonce(detail.listingSnapshot)} · {detail.listingSnapshot?.ville || "—"}</dd>
              <dt>{t("asl.d.souhait")}</dt><dd>{detail.requested?.date ? `${fmtLeadDate(detail.requested.date)} — ${detail.requested.slot === "custom" ? detail.requested.customSlot : creneauLead(t, detail.requested.slot)}` : t("asl.rappel")}{detail.requested?.message ? <><br /><small>« {detail.requested.message} »</small></> : null}</dd>
              {detail.qualification?.reasons?.length > 0 && <><dt>{t("asl.d.signaux")}</dt><dd>{detail.qualification.reasons.join(", ")}</dd></>}
              {detail.appointment?.date && <><dt>{t("asl.d.rdv")}</dt><dd>{fmtLeadDate(detail.appointment.date)}{detail.appointment.time ? t("asl.aHeure", { h: detail.appointment.time }) : ""}{detail.appointment.address ? ` · ${detail.appointment.address}` : ""}</dd></>}
              {detail.sla?.responseTimeMs != null && <><dt>{t("asl.d.reponse")}</dt><dd>{dureeReponse(t, detail.sla.responseTimeMs)}</dd></>}
              {detail.outcome?.testDrive || detail.outcome?.commercial ? <><dt>{t("asl.d.resultat")}</dt><dd>{[detail.outcome.testDrive, detail.outcome.commercial].filter(Boolean).join(" · ")}{detail.outcome.note ? <><br /><small>{detail.outcome.note}</small></> : null}</dd></> : null}
              {detail.followUp?.response && <><dt>{t("asl.d.suivi")}</dt><dd>{detail.followUp.response}</dd></>}
              {detail.sale?.finalPrice && <><dt>{t("asl.d.vente")}</dt><dd>{t("asl.venteLe", { montant: formatLiteral(detail.sale.finalPrice, detail.sale.currency || "USD"), date: fmtLeadDate(detail.sale.soldAt) })}<br /><small>{t("asl.commission", { taux: Math.round((detail.commission?.rate || 0) * 10000) / 100, montant: commissionDe(detail) })} · {detail.commission?.dueWithinAttribution ? t("asl.dansFenetre") : t("asl.horsFenetre")}</small></dd></>}
              <dt>{t("asl.d.attribution")}</dt><dd>{t("asl.attributionTexte", { n: detail.attribution?.windowDays, date: fmtLeadDate(detail.attribution?.expiresAt) })}</dd>
              {detail.lostReason && <><dt>{t("asl.d.perdu")}</dt><dd>{detail.lostReason}</dd></>}
              {detail.partnerNotes && <><dt>{t("asl.d.notePartenaire")}</dt><dd>{detail.partnerNotes}</dd></>}
            </dl>

            {/* ── Actions ── */}
            {["NEW", "QUALIFYING"].includes(detail.status) && (
              <div className={styles.actionBox}>
                <strong>{t("asl.a.qualification")}</strong>
                <div className={styles.row}>
                  <select value={form.level} onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}>
                    {[1, 2, 3].map((l) => <option key={l} value={l}>{niveau(t, l)}</option>)}
                  </select>
                  <button className={styles.primary} disabled={busy} onClick={() => act("qualify", { level: Number(form.level), transmit: true }, t("asl.a.transmisOk"))}>{t("asl.a.transmettre")}</button>
                </div>
              </div>
            )}
            {detail.status === "SALE_PENDING" && (
              <div className={styles.actionBox}>
                <strong>{t("asl.a.venteDeclaree")}</strong>
                <div className={styles.row}>
                  <button className={styles.success} disabled={busy} onClick={() => act("confirm-sale", {}, t("asl.a.venteConfirmeeOk"))}>{t("asl.a.confirmerVente")}</button>
                  <input placeholder={t("asl.a.motifRejet")} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />
                  <button className={styles.danger} disabled={busy} onClick={() => act("reject-sale", { reason: form.reason }, t("asl.a.rejeteeOk"))}>{t("asl.a.rejeter")}</button>
                </div>
              </div>
            )}
            <div className={styles.actionBox}>
              <strong>{t("asl.a.intervention")}</strong>
              <div className={styles.row}>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                  {STATUSES.filter((s) => s !== "SOLD").map((s) => <option key={s} value={s}>{statutLead(t, s)}</option>)}
                </select>
                <input placeholder={t("asl.a.motif")} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />
                <button className={styles.secondary} disabled={busy || form.status === detail.status} onClick={() => act("status", { status: form.status, reason: form.reason }, t("asl.a.statutOk"))}>{t("asl.a.appliquer")}</button>
              </div>
              <div className={styles.row}>
                <textarea rows={2} placeholder={t("asl.a.notes")} value={form.internalNotes} onChange={(e) => setForm((f) => ({ ...f, internalNotes: e.target.value }))} />
                <button className={styles.secondary} disabled={busy} onClick={() => act("assign", { internalNotes: form.internalNotes }, t("asl.a.prisOk"))}>{t("asl.a.prendre")}</button>
              </div>
            </div>

            <div className={styles.actionBox}>
              <strong>{t("asl.historique")}</strong>
              <ol className={styles.timeline}>
                {[...(detail.history || [])].reverse().map((h, i) => (
                  <li key={i}>
                    <span>{fmtLeadDate(h.timestamp, true)} · {h.actorType}{h.source ? ` · ${h.source}` : ""}</span>
                    {historiqueLead(t, h.action)}{h.from && h.to && h.from !== h.to ? ` (${statutLead(t, h.from)} → ${statutLead(t, h.to)})` : ""}
                    {h.metadata?.reason ? <small> — {h.metadata.reason}</small> : null}
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
