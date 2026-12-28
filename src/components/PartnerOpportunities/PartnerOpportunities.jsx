import { useCallback, useEffect, useMemo, useState } from "react";
import DocumentsReservation from "../DocumentsPro/DocumentsReservation";
import { PartageLien } from "../IntervenantMission/IntervenantMission";
import { useAuth } from "../../context/AuthContext";
import { useCurrency } from "../../context/CurrencyContext";
import { useToast } from "../../context/ToastContext";
import {
  SALE_LEAD_COLORS, PARTNER_LEAD_FILTERS, fmtLeadDate,
} from "../../constants/salesLeads";
import { useI18n } from "../../context/I18nContext";
import { libelleOu, localeDe } from "../../utils/localeLangue";
import { statutLead, filtreLead, creneauLead, historiqueLead, dureeReponse } from "../../utils/salesLeadsLangue";
import { Banknote, CalendarDays, CheckCircle2, Link2, Lock, MessageCircle, MessageSquare, PartyPopper, Phone, RefreshCw, Target, X, HelpCircle, Timer } from "lucide-react";
import styles from "./PartnerOpportunities.module.css";

// « Mes opportunités » — dashboard partenaire (docs/vente-demande-essai.md
// §15/§16). Chaque carte propose UNIQUEMENT les actions possibles à son stade ;
// les formulaires s'ouvrent en place, jamais sur un autre écran.
const OUTCOMES = [
  { key: "completed",      label: "Essai réalisé",              testDrive: "completed" },
  { key: "no_show",        label: "Client absent",              testDrive: "no_show" },
  { key: "postponed",      label: "Essai reporté",              testDrive: "postponed" },
  { key: "interested",     label: "Client intéressé",           commercial: "interested" },
  { key: "negotiation",    label: "Négociation en cours",       commercial: "negotiation" },
  { key: "sold",           label: "Vente conclue",              sale: true },
  { key: "not_interested", label: "Client non intéressé",       commercial: "not_interested" },
  { key: "sold_elsewhere", label: "Véhicule vendu à un autre client", commercial: "sold_elsewhere" },
  { key: "other",          label: "Autre",                      commercial: "other" },
];
const CAN_ACCEPT   = ["SENT_TO_PARTNER"];
const CAN_OUTCOME  = ["PARTNER_ACCEPTED", "TEST_DRIVE_SCHEDULED", "CUSTOMER_NO_SHOW", "TEST_DRIVE_COMPLETED", "CUSTOMER_INTERESTED", "NEGOTIATION"];
// Lien de mission du commercial sans compte (lot Vendeur, 24/12/2026) : une
// fois le rendez-vous d'essai convenu, pour une société.
const CAN_LINK     = ["PARTNER_ACCEPTED", "CUSTOMER_CONFIRMED", "TEST_DRIVE_SCHEDULED", "CUSTOMER_NO_SHOW"];
const SOCIETES     = ["entreprise", "concessionnaire"];
const CAN_SELL     = ["PARTNER_ACCEPTED", "TEST_DRIVE_SCHEDULED", "TEST_DRIVE_COMPLETED", "CUSTOMER_INTERESTED", "NEGOTIATION"];

function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Étapes où le vendeur peut émettre ses documents de vente (le serveur
// reste juge : voir services/documentsPro/catalogue.js).
const STATUTS_DOCUMENTS_VENTE = ["TEST_DRIVE_COMPLETED", "CUSTOMER_INTERESTED", "NEGOTIATION", "SALE_PENDING", "SOLD"];

export default function PartnerOpportunities({ businessId = "" }) {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fmtResponseTime = (ms) => dureeReponse(t, ms);
  const { authFetch, token, user } = useAuth();
  const societe = SOCIETES.includes(user?.entityType) || SOCIETES.includes(user?.sellerType);
  const [liens, setLiens] = useState({}); // leadId → lien du commercial
  const emettreLien = async (lead, intervenant) => {
    setBusy(lead._id);
    try {
      const r = await authFetch(`/api/sales-leads/${lead._id}/lien-mission`, { method: "POST", body: JSON.stringify({ intervenant: intervenant || "" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("ve.op.lienIndispo"));
      setLiens((l) => ({ ...l, [lead._id]: d }));
    } catch (e) { toastError(e.message); } finally { setBusy(null); }
  };
  const { formatLiteral, currency, CURRENCIES } = useCurrency();
  // Montants par devise (lot 4b) : « 1 200 000 DH · 15 000 € ». Anciennes
  // statistiques sans détail par devise : 0.
  const montantsParDevise = (st, champ) => (st?.parDevise?.length
    ? st.parDevise.map((d) => formatLiteral(d[champ] || 0, d.devise)).join(" · ")
    : formatLiteral(0, currency?.code || "MAD"));
  // Commission d'une vente, dans la devise de la vente (lot 4b).
  const commissionDe = (lead) => formatLiteral(lead.commission?.amount ?? 0, lead.commission?.devise || lead.sale?.currency || "MAD");
  const { success, error: toastError } = useToast();
  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState({}); // leadId → { form, data }
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = businessId ? `?businessId=${businessId}` : "";
    try {
      const [a, b] = await Promise.all([authFetch(`/api/sales-leads/partner${qs}`), authFetch(`/api/sales-leads/partner/stats${qs}`)]);
      const da = await a.json().catch(() => ({})); const db = await b.json().catch(() => ({}));
      if (a.ok) setLeads(da.leads || []);
      if (b.ok) setStats(db.stats || null);
    } catch { /* toast inutile : l'onglet reste vide avec le message ci-dessous */ }
    setLoading(false);
  }, [authFetch, businessId]);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const f = PARTNER_LEAD_FILTERS.find((x) => x.key === filter);
    if (!f?.statuses) return leads;
    return leads.filter((l) => f.statuses.includes(l.status));
  }, [leads, filter]);

  const counts = useMemo(() => {
    const c = {};
    for (const f of PARTNER_LEAD_FILTERS) c[f.key] = f.statuses ? leads.filter((l) => f.statuses.includes(l.status)).length : leads.length;
    return c;
  }, [leads]);

  const act = async (lead, path, body, okMsg) => {
    setBusy(lead._id);
    try {
      const r = await authFetch(`/api/sales-leads/${lead._id}/${path}`, { method: "POST", body: JSON.stringify(body || {}) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("ve.op.actionImpossible"));
      setLeads((ls) => ls.map((l) => (l._id === lead._id ? d.lead : l)));
      setOpen((o) => ({ ...o, [lead._id]: null }));
      if (okMsg) success(okMsg);
      authFetch(`/api/sales-leads/partner/stats${businessId ? `?businessId=${businessId}` : ""}`).then((r) => r.ok && r.json()).then((d) => d && setStats(d.stats)).catch(() => {});
    } catch (e) { toastError(e.message); } finally { setBusy(null); }
  };

  const openForm = (lead, form, data = {}) => setOpen((o) => ({ ...o, [lead._id]: { form, data } }));
  const setData = (lead, patch) => setOpen((o) => ({ ...o, [lead._id]: { ...o[lead._id], data: { ...o[lead._id].data, ...patch } } }));

  const currencyOptions = useMemo(() => {
    const codes = new Set([currency?.code || "MAD", ...(CURRENCIES || []).map((c) => c.code)]);
    return [...codes].filter(Boolean);
  }, [CURRENCIES, currency]);

  return (
    <div className={styles.wrap}>
      <div className={styles.headRow}>
        <div>
          <h2 className={styles.h2}><Target size={15} aria-hidden="true" /> {t("ve.op.titre")}</h2>
          <p className={styles.sub}>{t("ve.op.sousTitre")}</p>
        </div>
        <button className={styles.ghost} onClick={load} disabled={loading}>{t("ve.op.actualiser")}</button>
      </div>

      {stats && (
        <div className={styles.kpis}>
          {[
            [t("ve.op.k.leads"), stats.leads],
            [t("ve.op.k.demandes"), stats.testDriveRequests],
            [t("ve.op.k.confirmes"), stats.confirmed],
            [t("ve.op.k.realises"), stats.completed],
            [t("ve.op.k.ventes"), stats.sales],
            [t("ve.op.k.conversion"), `${stats.conversionRate} %`],
            [t("ve.op.k.temps"), fmtResponseTime(stats.avgResponseMs)],
            // Par devise (lot 4b) : jamais un total qui mélange DH et euros.
            [t("ve.op.k.ca"), montantsParDevise(stats, "revenue")],
            [t("ve.op.k.commission"), montantsParDevise(stats, "commission")],
          ].map(([label, value]) => (
            <div key={label} className={styles.kpi}><span className={styles.kpiValue}>{value}</span><span className={styles.kpiLabel}>{label}</span></div>
          ))}
        </div>
      )}

      <div className={styles.filters}>
        {PARTNER_LEAD_FILTERS.map((f) => (
          <button key={f.key} className={[styles.filter, filter === f.key ? styles.filterOn : ""].join(" ")} onClick={() => setFilter(f.key)}>
            {filtreLead(t, f.key)}{counts[f.key] ? <span className={styles.count}>{counts[f.key]}</span> : null}
          </button>
        ))}
      </div>

      {loading && leads.length === 0 ? (
        <p className={styles.empty}>{t("ve.op.chargement")}</p>
      ) : visible.length === 0 ? (
        <div className={styles.empty}>
          <p><strong>{filter !== "all" ? t("ve.op.aucuneEtape") : t("ve.op.aucune")}</strong></p>
          <p>{t("ve.op.explication")}</p>
        </div>
      ) : (
        <div className={styles.list}>
          {visible.map((lead) => {
            const [bg, fg] = SALE_LEAD_COLORS[lead.status] || ["#e5e7eb", "#374151"];
            const f = open[lead._id];
            const isBusy = busy === lead._id;
            const requested = lead.requested?.date ? `${fmtLeadDate(lead.requested.date, false, loc)} · ${lead.requested.slot === "custom" ? lead.requested.customSlot : creneauLead(t, lead.requested.slot)}` : t("ve.op.rappel");
            const appt = lead.appointment?.date ? `${fmtLeadDate(lead.appointment.date, false, loc)}${lead.appointment.time ? t("ve.op.aHeure", { h: lead.appointment.time }) : ""}` : null;
            const waitingSince = lead.status === "SENT_TO_PARTNER" && lead.milestones?.sentToPartnerAt ? Date.now() - new Date(lead.milestones.sentToPartnerAt).getTime() : null;
            return (
              <article key={lead._id} className={[styles.card, lead.status === "SENT_TO_PARTNER" ? styles.cardNew : ""].join(" ")}>
                <header className={styles.cardHead}>
                  {lead.listingSnapshot?.image && <img src={lead.listingSnapshot.image} alt="" className={styles.thumb} />}
                  <div className={styles.cardTitle}>
                    <strong>{lead.listingSnapshot?.title || t("ve.op.vehicule")}</strong>
                    <span className={styles.meta}>{lead.reference} · {lead.client?.firstName} {lead.client?.lastName}{lead.client?.city ? ` · ${lead.client.city}` : ""}</span>
                  </div>
                  <span className={styles.badge} style={{ background: bg, color: fg }}>{statutLead(t, lead.status)}</span>
                </header>

                <div className={styles.facts}>
                  <span><CalendarDays size={15} aria-hidden="true" /> {appt ? t("ve.op.rdv", { d: appt }) : t("ve.op.souhaite", { d: requested })}</span>
                  {lead.contactDisclosed ? (
                    <span><Phone size={15} aria-hidden="true" /> <a href={`tel:${lead.client.phone}`}>{lead.client.phone}</a>{lead.client.whatsapp && <> · <a href={`https://wa.me/${String(lead.client.whatsapp).replace(/\D/g, "")}`} target="_blank" rel="noreferrer">WhatsApp</a></>}</span>
                  ) : (
                    <span title={t("ve.op.coordTitre")}><Lock size={15} aria-hidden="true" /> {lead.client?.phone} {t("ve.op.visibles")}</span>
                  )}
                  {lead.requested?.message && <span><MessageCircle size={15} aria-hidden="true" /> « {lead.requested.message} »</span>}
                  {waitingSince != null && <span className={waitingSince > 2 * 3600000 ? styles.late : ""}><Timer size={15} aria-hidden="true" /> {t("ve.op.attente", { d: fmtResponseTime(waitingSince) })}</span>}
                  {lead.status === "ALTERNATIVE_PROPOSED" && lead.alternative?.date && <span><RefreshCw size={15} aria-hidden="true" /> {t("ve.op.propose", { d: fmtLeadDate(lead.alternative.date, false, loc) + (lead.alternative.time ? t("ve.op.aHeure", { h: lead.alternative.time }) : "") })}</span>}
                  {lead.followUp?.response && <span><MessageSquare size={15} aria-hidden="true" /> {t("ve.op.client", { r: t(`ve.op.suivi.${lead.followUp.response}`) })}</span>}
                  {lead.status === "SALE_PENDING" && <span><Banknote size={15} aria-hidden="true" /> {t("ve.op.venteDeclaree", { prix: formatLiteral(lead.sale?.finalPrice, lead.sale?.currency || "MAD"), comm: lead.commission?.amount != null ? t("ve.op.commissionSuffixe", { c: commissionDe(lead) }) : "" })}</span>}
                  {lead.status === "SOLD" && <span><PartyPopper size={15} aria-hidden="true" /> {t("ve.op.vendu", { prix: formatLiteral(lead.sale?.finalPrice, lead.sale?.currency || "MAD"), c: commissionDe(lead) })}</span>}
                  {lead.status === "LOST" && lead.lostReason && <span><X size={15} aria-hidden="true" /> {lead.lostReason}</span>}
                </div>

                {/* ── Actions selon l'étape ── */}
                {!f && (
                  <div className={styles.actions}>
                    {CAN_ACCEPT.includes(lead.status) && (
                      <>
                        <button className={styles.primary} disabled={isBusy} onClick={() => openForm(lead, "accept", { time: "", address: "", instructions: "" })}><CheckCircle2 size={15} aria-hidden="true" /> {t("ve.op.accepter")}</button>
                        <button className={styles.secondary} disabled={isBusy} onClick={() => openForm(lead, "alternative", { date: "", time: "", note: "" })}><RefreshCw size={15} aria-hidden="true" /> {t("ve.op.autreCreneau")}</button>
                        <button className={styles.danger} disabled={isBusy} onClick={() => openForm(lead, "refuse", { reason: "vehicle_unavailable", note: "" })}>{t("ve.op.refuserBtn")}</button>
                      </>
                    )}
                    {CAN_OUTCOME.includes(lead.status) && (
                      <button className={styles.primary} disabled={isBusy} onClick={() => openForm(lead, "outcome", { key: "", note: "", newDate: "", newTime: "" })}><HelpCircle size={15} aria-hidden="true" /> {t("ve.op.resultatBtn")}</button>
                    )}
                    {CAN_SELL.includes(lead.status) && (
                      <button className={styles.success} disabled={isBusy} onClick={() => openForm(lead, "sale", { finalPrice: "", currency: lead.listingSnapshot?.currency || currency?.code || "MAD", soldAt: todayISO() })}><Banknote size={15} aria-hidden="true" /> {t("ve.op.res.sold")}</button>
                    )}
                    {societe && lead.requestType === "test_drive" && CAN_LINK.includes(lead.status) && (
                      <button className={styles.secondary} disabled={isBusy} onClick={() => openForm(lead, "lien", { intervenant: "" })}><Link2 size={15} aria-hidden="true" /> {t("ve.op.lienBtn")}</button>
                    )}
                    <button className={styles.ghost} onClick={() => openForm(lead, "history")}>{t("ve.op.historique")}</button>
                  </div>
                )}

                {f?.form === "accept" && (
                  <div className={styles.form}>
                    <p className={styles.formTitle}>{t("ve.op.confirmerEssai", { d: requested })}</p>
                    <div className={styles.row}>
                      <label>{t("ve.op.heure")}<input type="time" value={f.data.time} onChange={(e) => setData(lead, { time: e.target.value })} /></label>
                      <label>{t("ve.op.lieu")}<input value={f.data.address} onChange={(e) => setData(lead, { address: e.target.value })} placeholder={t("ve.op.lieuEx")} /></label>
                    </div>
                    <label>{t("ve.op.instructions")}<input value={f.data.instructions} onChange={(e) => setData(lead, { instructions: e.target.value })} placeholder={t("ve.op.instructionsEx")} /></label>
                    <div className={styles.actions}>
                      <button className={styles.primary} disabled={isBusy} onClick={() => act(lead, "accept", f.data, t("ve.op.okAccepte"))}>{t("ve.op.confirmer")}</button>
                      <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.annuler")}</button>
                    </div>
                  </div>
                )}

                {f?.form === "alternative" && (
                  <div className={styles.form}>
                    <p className={styles.formTitle}>{t("ve.op.autreCreneau")}</p>
                    <div className={styles.row}>
                      <label>{t("ve.op.date")}<input type="date" min={todayISO()} value={f.data.date} onChange={(e) => setData(lead, { date: e.target.value })} /></label>
                      <label>{t("ve.op.heure")}<input type="time" value={f.data.time} onChange={(e) => setData(lead, { time: e.target.value })} /></label>
                    </div>
                    <label>{t("ve.op.message")}<input value={f.data.note} onChange={(e) => setData(lead, { note: e.target.value })} placeholder={t("ve.op.messageEx")} /></label>
                    <div className={styles.actions}>
                      <button className={styles.primary} disabled={isBusy || !f.data.date} onClick={() => act(lead, "propose-alternative", f.data, t("ve.op.okAlternative"))}>{t("ve.op.envoyer")}</button>
                      <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.annuler")}</button>
                    </div>
                  </div>
                )}

                {f?.form === "refuse" && (
                  <div className={styles.form}>
                    <p className={styles.formTitle}>{t("ve.op.refuserTitre")}</p>
                    <label>{t("ve.op.motif")}
                      <select value={f.data.reason} onChange={(e) => setData(lead, { reason: e.target.value })}>
                        <option value="vehicle_unavailable">{t("ve.op.motifIndispo")}</option>
                        <option value="other">{t("ve.op.motifAutre")}</option>
                      </select>
                    </label>
                    {f.data.reason === "other" && <label>{t("ve.op.precision")}<input value={f.data.note} onChange={(e) => setData(lead, { note: e.target.value })} /></label>}
                    <div className={styles.actions}>
                      <button className={styles.danger} disabled={isBusy} onClick={() => act(lead, "refuse", f.data, t("ve.op.okRefus"))}>{t("ve.op.confirmerRefus")}</button>
                      <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.annuler")}</button>
                    </div>
                  </div>
                )}

                {f?.form === "outcome" && (
                  <div className={styles.form}>
                    <p className={styles.formTitle}>{t("ve.op.quelResultat")}</p>
                    <div className={styles.chips}>
                      {OUTCOMES.filter((o) => lead.requestType === "test_drive" || !o.testDrive).map((o) => (
                        <button key={o.key} type="button" className={[styles.chip, f.data.key === o.key ? styles.chipOn : ""].join(" ")}
                          onClick={() => o.sale ? openForm(lead, "sale", { finalPrice: "", currency: lead.listingSnapshot?.currency || currency?.code || "MAD", soldAt: todayISO() }) : setData(lead, { key: o.key })}>
                          {libelleOu(t, `ve.op.res.${o.key}`, o.label)}
                        </button>
                      ))}
                    </div>
                    {f.data.key === "postponed" && (
                      <div className={styles.row}>
                        <label>{t("ve.op.nouvelleDate")}<input type="date" min={todayISO()} value={f.data.newDate} onChange={(e) => setData(lead, { newDate: e.target.value })} /></label>
                        <label>{t("ve.op.heure")}<input type="time" value={f.data.newTime} onChange={(e) => setData(lead, { newTime: e.target.value })} /></label>
                      </div>
                    )}
                    <label>{t("ve.op.note")}<input value={f.data.note} onChange={(e) => setData(lead, { note: e.target.value })} /></label>
                    <div className={styles.actions}>
                      <button className={styles.primary} disabled={isBusy || !f.data.key || (f.data.key === "postponed" && !f.data.newDate)}
                        onClick={() => {
                          const o = OUTCOMES.find((x) => x.key === f.data.key);
                          act(lead, "outcome", { testDrive: o.testDrive, commercial: o.commercial, note: f.data.note, newDate: f.data.newDate, newTime: f.data.newTime }, t("ve.op.okResultat"));
                        }}>{t("ve.op.enregistrer")}</button>
                      <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.annuler")}</button>
                    </div>
                  </div>
                )}

                {f?.form === "lien" && (
                  <div className={styles.form}>
                    <p className={styles.formTitle}>{t("ve.op.lienTitre")}</p>
                    <p className={styles.hint}>{t("ve.op.lienAide")}</p>
                    <label>{t("ve.op.prenom")}<input value={f.data.intervenant} maxLength={60} onChange={(e) => setData(lead, { intervenant: e.target.value })} placeholder={t("ve.op.prenomEx")} /></label>
                    {!liens[lead._id]
                      ? (
                        <div className={styles.actions}>
                          <button className={styles.primary} disabled={isBusy} onClick={() => emettreLien(lead, f.data.intervenant)}>{t("ve.op.creerLien")}</button>
                          <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.fermer")}</button>
                        </div>
                      )
                      : (
                        <>
                          <PartageLien lien={liens[lead._id]} onRecreer={() => emettreLien(lead, f.data.intervenant)} envoi={isBusy} fin={t("ve.op.lienFin")} />
                          <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.fermer")}</button>
                        </>
                      )}
                  </div>
                )}

                {f?.form === "sale" && (
                  <div className={styles.form}>
                    <p className={styles.formTitle}>{t("ve.op.declarerTitre")}</p>
                    <div className={styles.row}>
                      <label>{t("ve.op.prixFinal")}<input type="number" min="1" inputMode="decimal" value={f.data.finalPrice} onChange={(e) => setData(lead, { finalPrice: e.target.value })} /></label>
                      <label>{t("ve.op.devise")}
                        <select value={f.data.currency} onChange={(e) => setData(lead, { currency: e.target.value })}>
                          {currencyOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </label>
                      <label>{t("ve.op.dateVente")}<input type="date" max={todayISO()} value={f.data.soldAt} onChange={(e) => setData(lead, { soldAt: e.target.value })} /></label>
                    </div>
                    <p className={styles.hint}>{t("ve.op.commissionAide", { j: lead.attribution?.windowDays || 90 })}</p>
                    <div className={styles.actions}>
                      <button className={styles.success} disabled={isBusy || !(Number(f.data.finalPrice) > 0)} onClick={() => act(lead, "declare-sale", f.data, t("ve.op.okVente"))}>{t("ve.op.declarer")}</button>
                      <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.annuler")}</button>
                    </div>
                  </div>
                )}

                {f?.form === "history" && (
                  <div className={styles.form}>
                    <p className={styles.formTitle}>{t("ve.op.historique")}</p>
                    <ol className={styles.timeline}>
                      {[...(lead.history || [])].reverse().map((h, i) => (
                        <li key={i}><span>{fmtLeadDate(h.timestamp, true, loc)}</span>{historiqueLead(t, h.action)}</li>
                      ))}
                    </ol>
                    <button className={styles.ghost} onClick={() => openForm(lead, null)}>{t("ve.op.fermer")}</button>
                  </div>
                )}
                {/* Documents pro (lot 2) : bon de commande, reçus d'acompte, facture de vente. */}
                {STATUTS_DOCUMENTS_VENTE.includes(lead.status) && (
                  <DocumentsReservation source="lead" sourceId={lead._id} token={token} role="partenaire" />
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
