import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { AlertTriangle, BarChart3, Building2, Car, CheckCircle2, ClipboardList, CreditCard, Crown, Eye, FilePen, FileText, Globe, Handshake, House, Landmark, Link2, Lock, MapPin, Medal, Menu, MessageCircle, MousePointerClick, Package, PenLine, Plus, Rocket, Save, ScrollText, Search, Send, ShieldCheck, Star, Store, Target, Trash2, TrendingUp, Trophy, Upload, UserRound, XCircle, Zap, LifeBuoy, Hourglass } from "lucide-react";
import styles from "./PartnerPMSDashboard.module.css";
import VerrouOutil from "../components/VerrouOutil/VerrouOutil.jsx";
import VerrouPanneau from "../components/VerrouOutil/VerrouPanneau.jsx";
import { useOutils } from "../hooks/useOutils";
import useValidationPartenaire, { estValide } from "../hooks/useValidationPartenaire";
import CompteVerifie from "../components/CompteVerifie/CompteVerifie";
import ChampListe from "../components/ChampListe/ChampListe";
import { noterOuvertureEspace } from "../utils/mesureEspace";
import { useOffrePartenaire } from "../hooks/useOffrePartenaire";
import { useI18n } from "../context/I18nContext";
import { libelleOu, localeDe } from "../utils/localeLangue";

const API = (path, token, opts = {}) =>
  fetch(`/api/pms${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
  });

// Formats selon la langue de l'interface (28/12/2026) : chaque section passe sa locale.
const fmtNumL = (n, loc = "fr-FR") => Number(n || 0).toLocaleString(loc);
const fmtDateL = (d, loc = "fr-FR") => d ? new Date(d).toLocaleDateString(loc, { day: "2-digit", month: "short", year: "numeric" }) : "—";
const SYMBOLES = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€" };
const fmtMoneyL = (n, c = "USD", loc = "fr-FR") => `${fmtNumL(n, loc)} ${SYMBOLES[c] || c}`;

// ── Statut badges ─────────────────────────────────────────────────────────────
const LEAD_STATUS = {
  nouveau:       { label: "Nouveau",        color: "#3b82f6", bg: "#eff6ff" },
  contacte:      { label: "Contacté",       color: "#33508f", bg: "#f4f6fb" },
  en_discussion: { label: "En discussion",  color: "#f59e0b", bg: "#fffbeb" },
  devis_envoye:  { label: "Devis envoyé",   color: "#0891b2", bg: "#ecfeff" },
  negociation:   { label: "Négociation",    color: "#d97706", bg: "#fef3c7" },
  gagne:         { label: "Gagné ✓",        color: "#059669", bg: "#ecfdf5" },
  perdu:         { label: "Perdu",          color: "#dc2626", bg: "#fef2f2" },
  archive:       { label: "Archivé",        color: "#94a3b8", bg: "#f8fafc" },
};

const QUOTE_STATUS = {
  brouillon: { label: "Brouillon",    color: "#64748b", bg: "#f8fafc" },
  envoye:    { label: "Envoyé",       color: "#3b82f6", bg: "#eff6ff" },
  vu:        { label: "Vu",           color: "#33508f", bg: "#f4f6fb" },
  accepte:   { label: "Accepté ✓",   color: "#059669", bg: "#ecfdf5" },
  refuse:    { label: "Refusé",       color: "#dc2626", bg: "#fef2f2" },
  expire:    { label: "Expiré",       color: "#f59e0b", bg: "#fffbeb" },
  commande:  { label: "Commandé",     color: "#0891b2", bg: "#ecfeff" },
};

const URGENCY = {
  faible: { label: "Faible",  color: "#94a3b8" },
  moyen:  { label: "Moyen",   color: "#f59e0b" },
  eleve:  { label: "Élevé",   color: "#f97316" },
  urgent: { label: "Urgent!", color: "#dc2626" },
};

// ── Badge pill ───────────────────────────────────────────────────────────────
const StatusBadge = ({ cfg, val, pre }) => {
  const { t } = useI18n();
  const base = cfg[val] || { label: val, color: "#94a3b8", bg: "#f8fafc" };
  const c = { ...base, label: cfg[val] && pre ? libelleOu(t, `${pre}.${val}`, base.label) : base.label };
  return (
    <span style={{ display:"inline-block", padding:"3px 10px", borderRadius:999,
      fontSize:".72rem", fontWeight:700, background:c.bg, color:c.color }}>
      {c.label}
    </span>
  );
};

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: VUE ACCUEIL (Dashboard home)
// ══════════════════════════════════════════════════════════════════════════════
function HomeSection({ token, user, onNav, businessId }) {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fmtNum = (n) => fmtNumL(n, loc);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    setError(false);
    setLoading(true);
    const qs = businessId ? `?businessId=${businessId}` : "";
    API(`/overview${qs}`, token).then((r) => r.ok ? r.json() : null).then(setData)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [token, businessId]);

  const kpiCards = data ? [
    { icon:<Target size={18} aria-hidden="true" />, label:t("pms.k.leadsTotaux"),    value:data.leadsStats?.total || 0,  sub:t("pms.k.nouveaux", { n: data.leadsStats?.nouveau || 0 }), color:"#3b82f6" },
    { icon:<CheckCircle2 size={18} aria-hidden="true" />, label:t("pms.k.leadsGagnes"),    value:data.leadsStats?.gagne || 0,  sub:t("pms.k.taux", { p: data.leadsStats?.conversionRate || 0 }), color:"#059669" },
    { icon:<FileText size={18} aria-hidden="true" />, label:t("pms.k.devisEnvoyes"),   value:data.quotesStats?.envoye || 0,sub:t("pms.k.acceptes", { n: data.quotesStats?.accepte || 0 }), color:"#33508f" },
    { icon:<Car size={18} aria-hidden="true" />, label:t("pms.k.vehicules"),       value:data.vehicles?.total || 0,    sub:t("pms.k.disponibles", { n: data.vehicles?.available || 0 }), color:"#f59e0b" },
  ] : [];

  if (loading) return <div className={styles.loader}>{t("pms.chargement")}</div>;
  if (error) return <div className={styles.emptyHint}>{t("pms.h.erreur")}</div>;

  return (
    <div className={styles.section}>
      {/* ── Bienvenue ── */}
      <div className={styles.welcomeBanner}>
        <div>
          <h2 className={styles.welcomeTitle}>{t("pms.h.bienvenue", { nom: user?.firstName || "" })}</h2>
          <p className={styles.welcomeSub}>
            {data?.showroom?.isPublished
              ? t("pms.h.enLigne", { n: fmtNum(data.showroom.viewCount) })
              : t("pms.h.nonPublie")}
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button className={styles.btnPrimary} onClick={() => onNav("leads")}>{t("pms.nouveauLead")}</button>
          <button className={styles.btnSecondary} onClick={() => onNav("quotes")}>{t("pms.nouveauDevis")}</button>
        </div>
      </div>

      {/* ── KPIs ── */}
      <div className={styles.kpiGrid}>
        {kpiCards.map((k) => (
          <div key={k.label} className={styles.kpiCard} style={{ borderTopColor: k.color }}>
            <div className={styles.kpiIcon} style={{ background: k.color + "18", color: k.color }}><Ico e={k.icon} /></div>
            <div className={styles.kpiValue}>{fmtNum(k.value)}</div>
            <div className={styles.kpiLabel}>{k.label}</div>
            <div className={styles.kpiSub}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* ── Pipeline rapide ── */}
      {data && (
        <div className={styles.pipelineRow}>
          <div className={styles.pipelineCard}>
            <h3 className={styles.pipelineTitle}>{t("pms.h.pipeline")}</h3>
            {Object.entries(LEAD_STATUS).slice(0, 6).map(([k, v]) => (
              <div key={k} className={styles.pipelineItem}>
                <span className={styles.pipelineDot} style={{ background: v.color }} />
                <span className={styles.pipelineName}>{libelleOu(t, `pms.lead.${k}`, v.label)}</span>
                <span className={styles.pipelineCount} style={{ color: v.color }}>
                  {data.leadsStats?.[k] || 0}
                </span>
              </div>
            ))}
            <button className={styles.pipelineLink} onClick={() => onNav("leads")}>{t("pms.h.voirLeads")}</button>
          </div>

          <div className={styles.pipelineCard}>
            <h3 className={styles.pipelineTitle}>{t("pms.h.parPays")}</h3>
            {Object.entries(data.leadsByCountry || {}).slice(0, 6).map(([country, count]) => (
              <div key={country} className={styles.pipelineItem}>
                <span className={styles.pipelineName}><Globe size={18} aria-hidden="true" /> {country}</span>
                <span className={styles.pipelineCount}>{count}</span>
              </div>
            ))}
            {Object.keys(data.leadsByCountry || {}).length === 0 && (
              <p className={styles.emptyHint}>{t("pms.h.aucunLead")}</p>
            )}
          </div>

          <div className={styles.pipelineCard}>
            <h3 className={styles.pipelineTitle}>{t("pms.h.activite")}</h3>
            <div className={styles.miniChart}>
              {(data.monthlyLeads || []).map((m) => {
                const max = Math.max(...(data.monthlyLeads || []).map((x) => x.count), 1);
                return (
                  <div key={m.month} className={styles.miniBar}>
                    <div className={styles.miniBarFill} style={{ height: `${(m.count / max) * 100}%` }} />
                    <span className={styles.miniBarLabel}>{m.debut ? new Date(m.debut).toLocaleDateString(loc, { month: "short" }) : m.month}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Liens rapides ── */}
      <div className={styles.quickLinks}>
        {[
          { icon:<Building2 size={18} aria-hidden="true" />, label:"Mon Entreprise",    sub:"Profil & certification",         nav:"company"      },
          { icon:<Store size={18} aria-hidden="true" />, label:"Mon Showroom",       sub:"Vitrine publique",               nav:"showroom"     },
          { icon:<Car size={18} aria-hidden="true" />, label:"Ma Flotte",          sub:"Gérer mes véhicules",            nav:"fleet"        },
          { icon:<BarChart3 size={18} aria-hidden="true" />, label:"Analytics",          sub:"Statistiques complètes",         nav:"analytics"    },
          { icon:<Star size={18} aria-hidden="true" />, label:"Score de confiance", sub:"Trust Center VIT AUTO",          nav:"performance"  },
          { icon:<Package size={18} aria-hidden="true" />, label:"Commandes",          to:"/vendor/dashboard"                                   },
        ].map((q) => (
          <div
            key={q.label}
            className={styles.quickCard}
            onClick={() => q.nav ? onNav(q.nav) : null}
          >
            {q.to ? (
              <Link to={q.to} className={styles.quickCardInner}>
                <span className={styles.quickIcon}><Ico e={q.icon} /></span>
                <span className={styles.quickLabel}>{libelleOu(t, `pms.q.${q.nav || "commandes"}`, q.label)}</span>
                {q.sub && <span className={styles.quickSub}>{libelleOu(t, `pms.q.${q.nav}Sub`, q.sub)}</span>}
              </Link>
            ) : (
              <div className={styles.quickCardInner}>
                <span className={styles.quickIcon}><Ico e={q.icon} /></span>
                <span className={styles.quickLabel}>{libelleOu(t, `pms.q.${q.nav || "commandes"}`, q.label)}</span>
                {q.sub && <span className={styles.quickSub}>{libelleOu(t, `pms.q.${q.nav}Sub`, q.sub)}</span>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: LEADS
// ══════════════════════════════════════════════════════════════════════════════
function LeadsSection({ token, showToast, businessId, businesses = [] }) {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fmtNum = (n) => fmtNumL(n, loc);
  const fmtDate = (d) => fmtDateL(d, loc);
  const fmtMoney = (n, c) => fmtMoneyL(n, c, loc);
  // Les LECTURES restent ouvertes (un partenaire rétrogradé garde ses leads) ;
  // seules les écritures exigent le palier — d'où des boutons désactivés et
  // non une section masquée.
  const outils = useOutils();
  const crmFerme = outils.ferme("crmLeadsDevis");
  // Budget d'un prospect dans la devise du pays du partenaire (2026-12-03).
  const { deviseSaisie, symboleDe } = useCurrency();
  const [leads, setLeads]     = useState([]);
  const [total, setTotal]     = useState(0);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("");
  const [selected, setSelected] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ buyer: {}, vehicle: {}, budget: { currency: deviseSaisie }, status: "nouveau", urgency: "moyen", source: "website", businessId: "" });
  const [saving, setSaving]   = useState(false);
  const [followUpNote, setFollowUpNote] = useState("");
  // Bug réel corrigé (audit) : ce composant n'envoyait jamais `page`/`limit` —
  // le backend (pmsController.getLeads) plafonne alors à 20 résultats, page 1,
  // sans qu'aucun contrôle ("Charger plus") n'existe ici pour voir la suite.
  // Un partenaire avec plus de 20 leads ne voyait jamais que les 20 plus
  // récents, malgré un total correct affiché en en-tête.
  const [limit, setLimit] = useState(20);

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: String(limit) });
    if (filterStatus) params.set("status", filterStatus);
    if (businessId) params.set("businessId", businessId);
    API(`/leads?${params}`, token)
      .then((r) => r.ok ? r.json() : { leads: [], total: 0 })
      .then((d) => { setLeads(d.leads || []); setTotal(d.total || 0); })
      .finally(() => setLoading(false));
  }, [token, filterStatus, limit, businessId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setLimit(20); }, [filterStatus, businessId]);

  const setF = (path, val) => {
    setForm((prev) => {
      const keys = path.split(".");
      if (keys.length === 1) return { ...prev, [path]: val };
      return { ...prev, [keys[0]]: { ...prev[keys[0]], [keys[1]]: val } };
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await API("/leads", token, { method: "POST", body: JSON.stringify(form) });
      if (!r.ok) throw new Error((await r.json()).message);
      setShowForm(false);
      setForm({ buyer: {}, vehicle: {}, budget: { currency: deviseSaisie }, status: "nouveau", urgency: "moyen", source: "website" });
      showToast(t("pms.l.cree"), "success");
      load();
    } catch (e) { showToast(e.message, "error"); }
    finally { setSaving(false); }
  };

  const openNewLeadForm = () => {
    setForm({ buyer: {}, vehicle: {}, budget: { currency: deviseSaisie }, status: "nouveau", urgency: "moyen", source: "website", businessId: businessId || "" });
    setShowForm(true);
  };

  const updateStatus = async (id, status) => {
    try {
      const r = await API(`/leads/${id}`, token, { method: "PUT", body: JSON.stringify({ status }) });
      if (!r.ok) throw new Error((await r.json()).message);
      if (selected?._id === id) setSelected((s) => ({ ...s, status }));
      setLeads((prev) => prev.map((l) => l._id === id ? { ...l, status } : l));
    } catch (e) { showToast(e.message || t("pms.l.errMaj"), "error"); }
  };

  const addFollowUp = async (id) => {
    if (!followUpNote.trim()) return;
    try {
      const r = await API(`/leads/${id}/followup`, token, { method: "POST", body: JSON.stringify({ note: followUpNote, method: "phone" }) });
      if (!r.ok) throw new Error((await r.json()).message);
      showToast(t("pms.l.suiviAjoute"), "success");
      setFollowUpNote("");
      const r2 = await API(`/leads/${id}`, token);
      if (r2.ok) setSelected(await r2.json());
    } catch (e) { showToast(e.message || t("pms.erreur"), "error"); }
  };

  const deleteLead = async (id) => {
    if (!window.confirm(t("pms.l.confirmer"))) return;
    try {
      const r = await API(`/leads/${id}`, token, { method: "DELETE" });
      if (!r.ok) throw new Error((await r.json()).message);
      setSelected(null);
      showToast(t("pms.l.supprime"), "success");
      load();
    } catch (e) { showToast(e.message || t("pms.erreur"), "error"); }
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Target size={18} aria-hidden="true" /> {t("pms.l.titre")}</h2>
          <p className={styles.sectionSub}>{total > 1 ? t("pms.l.prospects", { n: fmtNum(total) }) : t("pms.l.prospect", { n: fmtNum(total) })}</p>
        </div>
        <button className={styles.btnPrimary} onClick={() => openNewLeadForm()} disabled={crmFerme}>{t("pms.nouveauLead")}</button>
      </div>
      <VerrouOutil outils={outils} feature="crmLeadsDevis" nom={t("pms.verrou.nom")}
        lecture={t("pms.verrou.leads")} />

      {/* Filtres */}
      <div className={styles.filterRow}>
        {["", "nouveau", "contacte", "en_discussion", "devis_envoye", "gagne", "perdu"].map((s) => (
          <button
            key={s}
            className={`${styles.filterBtn} ${filterStatus === s ? styles.filterActive : ""}`}
            onClick={() => setFilterStatus(s)}
          >
            {s ? libelleOu(t, `pms.lead.${s}`, LEAD_STATUS[s]?.label || s) : t("pms.l.tous")}
          </button>
        ))}
      </div>

      {/* Layout leads */}
      <div className={styles.leadLayout}>
        {/* Liste */}
        <div className={styles.leadList}>
          {loading ? (
            <div className={styles.loader}>{t("pms.chargement")}</div>
          ) : leads.length === 0 ? (
            <div className={styles.emptyState}>
              <span><Target size={18} aria-hidden="true" /></span>
              <p>{t("pms.l.aucun")}</p>
              <button className={styles.btnPrimary} onClick={() => openNewLeadForm()} disabled={crmFerme}>{t("pms.l.premier")}</button>
            </div>
          ) : leads.map((l) => (
            <div
              key={l._id}
              className={`${styles.leadCard} ${selected?._id === l._id ? styles.leadCardActive : ""}`}
              onClick={() => setSelected(l)}
            >
              <div className={styles.leadCardTop}>
                <span className={styles.leadName}>{l.buyer?.name || l.buyer?.email || t("pms.l.inconnu")}</span>
                <StatusBadge cfg={LEAD_STATUS} pre="pms.lead" val={l.status} />
              </div>
              <div className={styles.leadCardMeta}>
                <span><Globe size={18} aria-hidden="true" /> {l.buyer?.country || "—"}</span>
                <span><Car size={18} aria-hidden="true" /> {l.vehicle?.make} {l.vehicle?.model}</span>
                {l.urgency && <span style={{ color: URGENCY[l.urgency]?.color, fontWeight:700 }}>{libelleOu(t, `pms.urg.${l.urgency}`, URGENCY[l.urgency]?.label)}</span>}
              </div>
              <div className={styles.leadCardDate}>{fmtDate(l.createdAt)}</div>
            </div>
          ))}
          {!loading && leads.length < total && (
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <p style={{ fontSize: ".78rem", color: "#94a3b8", marginBottom: 6 }}>{t("pms.surTotal", { n: leads.length, total })}</p>
              <button className={styles.btnSecondary} onClick={() => setLimit((l) => l + 20)}>{t("pms.chargerPlus")}</button>
            </div>
          )}
        </div>

        {/* Détail lead */}
        {selected ? (
          <div className={styles.leadDetail}>
            <div className={styles.leadDetailHeader}>
              <h3>{selected.buyer?.name || selected.buyer?.email}</h3>
              <div style={{ display:"flex", gap:8 }}>
                <button className={styles.btnDanger} onClick={() => deleteLead(selected._id)} aria-label={t("pms.supprimer")}><Trash2 size={18} aria-hidden="true" /></button>
                <button className={styles.btnSecondary} onClick={() => setSelected(null)}>✕</button>
              </div>
            </div>

            {/* Statut rapide */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>{t("pms.l.changer")}</p>
              <div className={styles.statusRow}>
                {Object.entries(LEAD_STATUS).map(([k, v]) => (
                  <button
                    key={k}
                    style={{ background: selected.status === k ? v.color : v.bg, color: selected.status === k ? "#fff" : v.color,
                      border:`1px solid ${v.color}`, borderRadius:8, padding:"4px 10px", fontSize:".72rem", fontWeight:700, cursor:"pointer" }}
                    onClick={() => updateStatus(selected._id, k)}
                  >
                    {libelleOu(t, `pms.lead.${k}`, v.label)}
                  </button>
                ))}
              </div>
            </div>

            {/* Infos acheteur */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>{t("pms.l.acheteur")}</p>
              <table className={styles.infoTable}>
                {[
                  [t("pms.f.nom"),       selected.buyer?.name],
                  ["Email",     selected.buyer?.email],
                  [t("pms.f.tel"), selected.buyer?.phone],
                  ["WhatsApp",  selected.buyer?.whatsapp],
                  [t("pms.f.pays"),      selected.buyer?.country],
                  [t("pms.f.societe"),   selected.buyer?.company],
                ].map(([k, v]) => v ? (
                  <tr key={k}><td>{k}</td><td>{v}</td></tr>
                ) : null)}
              </table>
            </div>

            {/* Véhicule souhaité */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>{t("pms.l.vehiculeRecherche")}</p>
              <table className={styles.infoTable}>
                {[
                  [t("pms.f.marque"),    selected.vehicle?.make],
                  [t("pms.f.modele"),    selected.vehicle?.model],
                  [t("pms.f.annee"),     selected.vehicle?.year],
                  [t("pms.f.quantite"),  selected.vehicle?.quantity],
                  [t("pms.f.condition"), selected.vehicle?.conditions],
                  [t("pms.f.notes"),     selected.vehicle?.notes],
                ].map(([k, v]) => v ? (
                  <tr key={k}><td>{k}</td><td>{v}</td></tr>
                ) : null)}
              </table>
            </div>

            {/* Budget */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>{t("pms.l.budget")}</p>
              <table className={styles.infoTable}>
                {[
                  [t("pms.f.budgetMin"), selected.budget?.min ? fmtMoney(selected.budget.min, selected.budget.currency) : null],
                  [t("pms.f.budgetMax"), selected.budget?.max ? fmtMoney(selected.budget.max, selected.budget.currency) : null],
                  ["Incoterm",   selected.budget?.incoterm],
                  [t("pms.f.paiement"),   selected.budget?.financing],
                  [t("pms.f.destination"),selected.destinationCountry],
                  [t("pms.f.port"),       selected.destinationPort],
                ].map(([k, v]) => v ? (
                  <tr key={k}><td>{k}</td><td>{v}</td></tr>
                ) : null)}
              </table>
            </div>

            {/* Suivi */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>{t("pms.l.historique", { n: selected.followUps?.length || 0 })}</p>
              {selected.followUps?.map((f, i) => (
                <div key={i} className={styles.followUpItem}>
                  <span className={styles.followUpDate}>{fmtDate(f.date)}</span>
                  <span className={styles.followUpNote}>{f.note}</span>
                </div>
              ))}
              <div className={styles.followUpInput}>
                <input
                  placeholder={t("pms.l.noteEx")}
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addFollowUp(selected._id)}
                />
                <button onClick={() => addFollowUp(selected._id)} disabled={crmFerme} aria-label={t("pms.l.ajouterNote")}>+</button>
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.leadDetailEmpty}>
            <span><MousePointerClick size={18} aria-hidden="true" /></span>
            <p>{t("pms.l.selectionnez")}</p>
          </div>
        )}
      </div>

      {/* Formulaire nouveau lead */}
      {showForm && (
        <div className={styles.overlay} onClick={() => setShowForm(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>{t("pms.l.nouveauTitre")}</h3>
              <button onClick={() => setShowForm(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              {businesses.length > 1 && (
                <label style={{ display: "block", marginBottom: 12 }}>
                  {t("pms.f.entreprise")}
                  <select value={form.businessId || ""} onChange={(e) => setF("businessId", e.target.value)}>
                    <option value="">{t("pms.f.nonRattache")}</option>
                    {businesses.map((b) => <option key={b._id} value={b._id}>{b.companyName}</option>)}
                  </select>
                </label>
              )}
              <p className={styles.fieldGroupLabel}>{t("pms.l.acheteur")}</p>
              <div className={styles.formGrid2}>
                <label>{t("pms.f.nom")}<input value={form.buyer.name || ""} onChange={(e) => setF("buyer.name", e.target.value)} placeholder={t("pms.f.nomEx")} /></label>
                <label>Email<input type="email" value={form.buyer.email || ""} onChange={(e) => setF("buyer.email", e.target.value)} /></label>
                <label>{t("pms.f.tel")}<input value={form.buyer.phone || ""} onChange={(e) => setF("buyer.phone", e.target.value)} /></label>
                <label>WhatsApp<input value={form.buyer.whatsapp || ""} onChange={(e) => setF("buyer.whatsapp", e.target.value)} /></label>
                <label>{t("pms.f.pays")}<input value={form.buyer.country || ""} onChange={(e) => setF("buyer.country", e.target.value)} placeholder={t("pms.f.paysEx")} /></label>
                <label>{t("pms.f.societe")}<input value={form.buyer.company || ""} onChange={(e) => setF("buyer.company", e.target.value)} /></label>
              </div>

              <p className={styles.fieldGroupLabel}>{t("pms.l.vehiculeRecherche")}</p>
              <div className={styles.formGrid3}>
                <label>{t("pms.f.marque")}<input value={form.vehicle.make || ""} onChange={(e) => setF("vehicle.make", e.target.value)} placeholder="Toyota" /></label>
                <label>{t("pms.f.modele")}<input value={form.vehicle.model || ""} onChange={(e) => setF("vehicle.model", e.target.value)} placeholder="Land Cruiser" /></label>
                <label>{t("pms.f.quantite")}<input type="number" min="1" value={form.vehicle.quantity || 1} onChange={(e) => setF("vehicle.quantity", e.target.value)} /></label>
              </div>

              <p className={styles.fieldGroupLabel}>{t("pms.l.budgetPriorite")}</p>
              <div className={styles.formGrid3}>
                <label>{t("pms.f.budgetMin")} ({symboleDe(form.budget.currency || deviseSaisie)})<input type="number" value={form.budget.min || ""} onChange={(e) => setF("budget.min", e.target.value)} /></label>
                <label>{t("pms.f.budgetMax")} ({symboleDe(form.budget.currency || deviseSaisie)})<input type="number" value={form.budget.max || ""} onChange={(e) => setF("budget.max", e.target.value)} /></label>
                <label>
                  {t("pms.f.urgence")}
                  <select value={form.urgency} onChange={(e) => setF("urgency", e.target.value)}>
                    {Object.entries(URGENCY).map(([k, v]) => <option key={k} value={k}>{libelleOu(t, `pms.urg.${k}`, v.label)}</option>)}
                  </select>
                </label>
              </div>
              <div className={styles.formGrid2}>
                <label>{t("pms.f.paysDestination")}<input value={form.destinationCountry || ""} onChange={(e) => setForm((p) => ({ ...p, destinationCountry: e.target.value }))} /></label>
                <label>
                  {t("pms.f.source")}
                  <select value={form.source} onChange={(e) => setForm((p) => ({ ...p, source: e.target.value }))}>
                    {["website","whatsapp","email","phone","referral","showroom","import_export","other"].map((s) => <option key={s} value={s}>{t(`pms.src.${s}`)}</option>)}
                  </select>
                </label>
              </div>

              <div className={styles.modalFooter}>
                <button className={styles.btnSecondary} onClick={() => setShowForm(false)}>{t("pms.annuler")}</button>
                <button className={styles.btnPrimary} onClick={save} disabled={saving}>
                  {saving ? t("pms.enregistrement") : t("pms.l.creer")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: DEVIS (Quotation Builder)
// ══════════════════════════════════════════════════════════════════════════════
function QuotesSection({ token, showToast, businessId, businesses = [] }) {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fmtDate = (d) => fmtDateL(d, loc);
  const fmtMoney = (n, c) => fmtMoneyL(n, c, loc);
  // Devis dans la devise du pays du partenaire par défaut (lot 5b-2) ; il peut
  // en choisir une autre pour un acheteur étranger.
  const { deviseSaisie } = useCurrency();
  const outils = useOutils();
  const crmFerme = outils.ferme("crmLeadsDevis");
  const [quotes, setQuotes]   = useState([]);
  // Bug réel corrigé (audit) : ce composant n'envoyait jamais `page`/`limit` —
  // le backend (pmsController.getQuotes) plafonne alors à 20 résultats, page 1
  // — un devis ancien (déjà "vu"/"accepté") sortait de cette fenêtre et
  // devenait invisible dès que le partenaire dépassait 20 devis actifs.
  const [quotesTotal, setQuotesTotal] = useState(0);
  const [quotesLimit, setQuotesLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({
    buyer: {},
    vehicles: [{ make:"", model:"", year: new Date().getFullYear(), quantity:1, unitPrice:0, currency: deviseSaisie }],
    lines: [
      { description:t("pms.d.lVehicules"), qty:1, unitPrice:0, currency: deviseSaisie, category:"vehicule" },
      { description:t("pms.d.lMaritime"), qty:1, unitPrice:0, currency: deviseSaisie, category:"transport" },
      { description:t("pms.d.lAssurance"), qty:1, unitPrice:0, currency: deviseSaisie, category:"assurance" },
      { description:t("pms.d.lInspection"), qty:1, unitPrice:0, currency: deviseSaisie, category:"inspection" },
      { description:t("pms.d.lPort"), qty:1, unitPrice:0, currency: deviseSaisie, category:"port" },
    ],
    incoterm:"CIF", currency: deviseSaisie, discount:0, taxRate:0,
    paymentTerms:t("pms.d.conditionsDefaut"),
    deliveryTime:t("pms.d.delaiDefaut"),
    validityDays:30,
    portOfLoading:"", portOfDischarge:"",
    notes:"", businessId:"",
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: String(quotesLimit) });
    if (businessId) params.set("businessId", businessId);
    API(`/quotes?${params}`, token)
      .then((r) => r.ok ? r.json() : { quotes: [], total: 0 })
      .then((d) => { setQuotes(d.quotes || []); setQuotesTotal(d.total || 0); })
      .finally(() => setLoading(false));
  }, [token, quotesLimit, businessId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setQuotesLimit(20); }, [businessId]);

  const setF = (key, val) => setForm((p) => ({ ...p, [key]: val }));
  const setFNested = (key, subkey, val) => setForm((p) => ({ ...p, [key]: { ...p[key], [subkey]: val } }));

  const openBuilder = () => {
    setForm((p) => ({ ...p, businessId: businessId || "" }));
    setShowBuilder(true);
  };

  const updateLine = (i, field, val) => {
    const newLines = [...form.lines];
    newLines[i] = { ...newLines[i], [field]: val };
    setF("lines", newLines);
  };

  const subtotal = form.lines.reduce((s, l) => s + (Number(l.qty) || 1) * (Number(l.unitPrice) || 0), 0);
  const discountAmt = Math.round(subtotal * ((form.discount || 0) / 100));
  const afterDiscount = subtotal - discountAmt;
  const taxAmt = Math.round(afterDiscount * ((form.taxRate || 0) / 100));
  const total = afterDiscount + taxAmt;

  const save = async (asDraft = true) => {
    setSaving(true);
    try {
      const body = { ...form, status: asDraft ? "brouillon" : "envoye" };
      const r = await API("/quotes", token, { method: "POST", body: JSON.stringify(body) });
      if (!r.ok) throw new Error((await r.json()).message);
      showToast(asDraft ? t("pms.d.enregistre") : t("pms.d.envoye"), "success");
      setShowBuilder(false);
      load();
    } catch (e) { showToast(e.message, "error"); }
    finally { setSaving(false); }
  };

  const sendQuote = async (id) => {
    try {
      const r = await API(`/quotes/${id}/send`, token, { method: "POST" });
      if (!r.ok) throw new Error((await r.json()).message);
      showToast(t("pms.d.marque"), "success");
      load();
    } catch (e) { showToast(e.message || t("pms.erreur"), "error"); }
  };

  const deleteQuote = async (id) => {
    if (!window.confirm(t("pms.d.confirmer"))) return;
    try {
      const r = await API(`/quotes/${id}`, token, { method: "DELETE" });
      if (!r.ok) throw new Error((await r.json()).message);
      setSelected(null);
      showToast(t("pms.d.supprime"), "success");
      load();
    } catch (e) { showToast(e.message || t("pms.erreur"), "error"); }
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><FileText size={18} aria-hidden="true" /> {t("pms.d.titre")}</h2>
          <p className={styles.sectionSub}>{t("pms.d.crees", { n: quotesTotal || quotes.length })}</p>
        </div>
        <button className={styles.btnPrimary} onClick={openBuilder} disabled={crmFerme}>{t("pms.nouveauDevis")}</button>
      </div>
      <VerrouOutil outils={outils} feature="crmLeadsDevis" nom={t("pms.verrou.nom")}
        lecture={t("pms.verrou.devis")} />

      {/* Liste devis */}
      {loading ? (
        <div className={styles.loader}>{t("pms.chargement")}</div>
      ) : quotes.length === 0 ? (
        <div className={styles.emptyState}>
          <span><FileText size={18} aria-hidden="true" /></span>
          <p>{t("pms.d.aucun")}</p>
          <button className={styles.btnPrimary} onClick={openBuilder} disabled={crmFerme}>{t("pms.d.premier")}</button>
        </div>
      ) : (
        <div className={styles.quoteGrid}>
          {quotes.map((q) => (
            <div key={q._id} className={styles.quoteCard} onClick={() => setSelected(selected?._id === q._id ? null : q)}>
              <div className={styles.quoteCardTop}>
                <span className={styles.quoteNumber}>{q.quoteNumber}</span>
                <StatusBadge cfg={QUOTE_STATUS} pre="pms.devis" val={q.status} />
              </div>
              <div className={styles.quoteCardBuyer}>{q.buyer?.name || q.buyer?.email || "—"}</div>
              <div className={styles.quoteCardTotal}>{fmtMoney(q.total, q.currency)}</div>
              <div className={styles.quoteCardDate}>{fmtDate(q.createdAt)}</div>
              <div className={styles.quoteCardActions}>
                {q.status === "brouillon" && (
                  <button className={styles.btnSmPrimary} disabled={crmFerme} onClick={(e) => { e.stopPropagation(); sendQuote(q._id); }}>
                    <Send size={18} aria-hidden="true" /> {t("pms.d.envoyer")}
                  </button>
                )}
                <button className={styles.btnSmDanger} onClick={(e) => { e.stopPropagation(); deleteQuote(q._id); }}>
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {!loading && quotes.length < quotesTotal && (
        <div style={{ textAlign: "center", padding: "12px 0" }}>
          <p style={{ fontSize: ".78rem", color: "#94a3b8", marginBottom: 6 }}>{t("pms.surTotal", { n: quotes.length, total: quotesTotal })}</p>
          <button className={styles.btnSecondary} onClick={() => setQuotesLimit((l) => l + 20)}>{t("pms.chargerPlus")}</button>
        </div>
      )}

      {/* ── Quotation Builder ── */}
      {showBuilder && (
        <div className={styles.overlay} onClick={() => setShowBuilder(false)}>
          <div className={`${styles.modal} ${styles.modalLarge}`} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3><FileText size={18} aria-hidden="true" /> {t("pms.d.creerPro")}</h3>
              <button onClick={() => setShowBuilder(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              {businesses.length > 1 && (
                <label style={{ display: "block", marginBottom: 12 }}>
                  {t("pms.d.emettrice")}
                  <select value={form.businessId || ""} onChange={(e) => setF("businessId", e.target.value)}>
                    <option value="">{t("pms.f.nonRattache")}</option>
                    {businesses.map((b) => <option key={b._id} value={b._id}>{b.companyName}</option>)}
                  </select>
                </label>
              )}
              {/* Acheteur */}
              <p className={styles.fieldGroupLabel}>{t("pms.d.infosAcheteur")}</p>
              <div className={styles.formGrid3}>
                <label>{t("pms.f.nomObl")}<input value={form.buyer.name || ""} onChange={(e) => setFNested("buyer","name",e.target.value)} /></label>
                <label>Email<input type="email" value={form.buyer.email || ""} onChange={(e) => setFNested("buyer","email",e.target.value)} /></label>
                <label>{t("pms.f.pays")}<input value={form.buyer.country || ""} onChange={(e) => setFNested("buyer","country",e.target.value)} /></label>
              </div>

              {/* Lignes devis */}
              <p className={styles.fieldGroupLabel}>{t("pms.d.lignes")}</p>
              <table className={styles.quoteTable}>
                <thead>
                  <tr><th>{t("pms.d.description")}</th><th>{t("pms.d.qte")}</th><th>{t("pms.d.prixUnitaire", { c: form.currency })}</th><th>{t("pms.d.total")}</th></tr>
                </thead>
                <tbody>
                  {form.lines.map((l, i) => (
                    <tr key={i}>
                      <td><input value={l.description} onChange={(e) => updateLine(i, "description", e.target.value)} /></td>
                      <td><input type="number" min="0" value={l.qty} onChange={(e) => updateLine(i, "qty", e.target.value)} style={{ width:60 }} /></td>
                      <td><input type="number" min="0" value={l.unitPrice} onChange={(e) => updateLine(i, "unitPrice", e.target.value)} /></td>
                      <td className={styles.quoteLineTotal}>{fmtMoney((l.qty || 1) * (l.unitPrice || 0), form.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button className={styles.btnSecondarySmall} onClick={() => setF("lines", [...form.lines, { description:"", qty:1, unitPrice:0, currency:form.currency, category:"autre" }])}>
                {t("pms.d.ajouterLigne")}
              </button>

              {/* Totaux */}
              <div className={styles.quoteTotals}>
                <div className={styles.quoteTotalRow}>
                  <span>{t("pms.d.sousTotal")}</span>
                  <span>{fmtMoney(subtotal, form.currency)}</span>
                </div>
                <div className={styles.quoteTotalRow}>
                  <span>{t("pms.d.remise")} <input type="number" min="0" max="100" value={form.discount} onChange={(e) => setF("discount", Number(e.target.value) || 0)} style={{ width:50, marginLeft:8 }} /></span>
                  <span>- {fmtMoney(discountAmt, form.currency)}</span>
                </div>
                <div className={styles.quoteTotalRow}>
                  <span>{t("pms.d.tva")} <input type="number" min="0" max="100" value={form.taxRate} onChange={(e) => setF("taxRate", Number(e.target.value) || 0)} style={{ width:50, marginLeft:8 }} /></span>
                  <span>+ {fmtMoney(taxAmt, form.currency)}</span>
                </div>
                <div className={`${styles.quoteTotalRow} ${styles.quoteTotalFinal}`}>
                  <span>{t("pms.d.totalMaj")}</span>
                  <span>{fmtMoney(total, form.currency)}</span>
                </div>
              </div>

              {/* Conditions */}
              <p className={styles.fieldGroupLabel}>{t("pms.d.conditions")}</p>
              <div className={styles.formGrid3}>
                <label>
                  Incoterm
                  <select value={form.incoterm} onChange={(e) => setF("incoterm", e.target.value)}>
                    {["FOB","CIF","EXW","DAP","autre"].map((v) => <option key={v} value={v}>{v === "autre" ? t("pms.src.other") : v}</option>)}
                  </select>
                </label>
                <label>
                  {t("pms.d.devise")}
                  <select value={form.currency} onChange={(e) => setF("currency", e.target.value)}>
                    {[...new Set([deviseSaisie, "MAD", "EUR", "XOF", "USD", "CNY", "AED", "GBP"].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>{t("pms.d.validite")}<input type="number" min="1" value={form.validityDays} onChange={(e) => setF("validityDays", Number(e.target.value) || 30)} /></label>
                <label>{t("pms.d.portEmb")}<input value={form.portOfLoading} onChange={(e) => setF("portOfLoading", e.target.value)} placeholder={t("pms.d.portEmbEx")} /></label>
                <label>{t("pms.d.portDest")}<input value={form.portOfDischarge} onChange={(e) => setF("portOfDischarge", e.target.value)} placeholder={t("pms.d.portDestEx")} /></label>
                <label>{t("pms.d.delai")}<input value={form.deliveryTime} onChange={(e) => setF("deliveryTime", e.target.value)} /></label>
              </div>
              <label>{t("pms.d.conditionsPaiement")}<input value={form.paymentTerms} onChange={(e) => setF("paymentTerms", e.target.value)} /></label>
              <label style={{ marginTop:12 }}>{t("pms.d.notes")}<textarea rows={2} value={form.notes} onChange={(e) => setF("notes", e.target.value)} /></label>

              <div className={styles.modalFooter}>
                <button className={styles.btnSecondary} onClick={() => setShowBuilder(false)}>{t("pms.annuler")}</button>
                <button className={styles.btnSecondary} onClick={() => save(true)} disabled={saving}><Save size={18} aria-hidden="true" /> {t("pms.d.brouillon")}</button>
                <button className={styles.btnPrimary} onClick={() => save(false)} disabled={saving}>
                  {saving ? t("pms.enregistrement") : t("pms.d.creerEnvoyer")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: SHOWROOM (Builder)
// ══════════════════════════════════════════════════════════════════════════════
function ShowroomSection({ token, showToast }) {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fmtNum = (n) => fmtNumL(n, loc);
  const outils = useOutils();
  const showroomFerme = outils.ferme("showroom");
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [tab, setTab]         = useState("identite");

  useEffect(() => {
    API("/showroom/me", token)
      .then((r) => r.ok ? r.json() : {})
      .then(setData)
      .finally(() => setLoading(false));
  }, [token]);

  const set = (key, val) => setData((p) => ({ ...p, [key]: val }));
  const setNested = (parent, key, val) => setData((p) => ({ ...p, [parent]: { ...(p[parent] || {}), [key]: val } }));

  const save = async () => {
    setSaving(true);
    try {
      const r = await API("/showroom/me", token, { method: "PUT", body: JSON.stringify(data) });
      if (!r.ok) throw new Error((await r.json()).message);
      setData(await r.json());
      showToast(t("pms.sr.sauvegarde"), "success");
    } catch (e) { showToast(e.message, "error"); }
    finally { setSaving(false); }
  };

  const publish = async () => {
    setSaving(true);
    try {
      const r = await API("/showroom/me/publish", token, { method: "POST" });
      if (!r.ok) throw new Error((await r.json()).message);
      setData(await r.json());
      showToast(t("pms.sr.publie"), "success");
    } catch (e) { showToast(e.message, "error"); }
    finally { setSaving(false); }
  };

  const TABS = [
    { id:"identite",    label:"Identité"     },
    { id:"description", label:"Description"  },
    { id:"contact",     label:"Contact"       },
    { id:"horaires",    label:"Horaires"      },
    { id:"equipe",      label:"Équipe"        },
    { id:"medias",      label:"Médias"        },
  ];

  if (loading) return <div className={styles.loader}>{t("pms.chargement")}</div>;

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Store size={18} aria-hidden="true" /> {t("pms.q.showroom")}</h2>
          <p className={styles.sectionSub}>
            {data?.isPublished
              ? <span style={{ color:"#059669" }}><CheckCircle2 size={18} aria-hidden="true" /> {t("pms.sr.publieVues", { n: fmtNum(data.viewCount) })}</span>
              : <span style={{ color:"#f59e0b" }}><AlertTriangle size={18} aria-hidden="true" /> {t("pms.sr.nonPublie")}</span>}
          </p>
        </div>
        <div style={{ display:"flex", gap:8 }}>
          <button className={styles.btnSecondary} onClick={save} disabled={saving || showroomFerme}><Save size={18} aria-hidden="true" /> {t("pms.sr.sauvegarder")}</button>
          {!data?.isPublished && (
            <button className={styles.btnPrimary} onClick={publish} disabled={saving || showroomFerme}><Rocket size={18} aria-hidden="true" /> {t("pms.sr.publier")}</button>
          )}
          {data?.isPublished && (
            <Link to={`/showroom/${data.partnerId}`} target="_blank" className={styles.btnSecondary}>
              <Eye size={18} aria-hidden="true" /> {t("pms.sr.voir")}
            </Link>
          )}
        </div>
      </div>

      <VerrouOutil outils={outils} feature="showroom" nom={t("pms.sr.verrou")} />

      {/* Onglets */}
      <div className={styles.tabRow}>
        {TABS.map((o) => (
          <button key={o.id} className={`${styles.tabBtn} ${tab === o.id ? styles.tabActive : ""}`} onClick={() => setTab(o.id)}>
            {libelleOu(t, `pms.sr.tab.${o.id}`, o.label)}
          </button>
        ))}
      </div>

      <div className={styles.showroomForm}>
        {/* ── Identité ── */}
        {tab === "identite" && (
          <div className={styles.formGrid2}>
            <label>{t("pms.sr.nomEntreprise")}<input value={data?.companyName || ""} onChange={(e) => set("companyName", e.target.value)} /></label>
            <label>{t("pms.sr.slogan")}<input value={data?.tagline || ""} onChange={(e) => set("tagline", e.target.value)} placeholder={t("pms.sr.sloganEx")} /></label>
            <label>{t("pms.sr.annee")}<input type="number" value={data?.foundedYear || ""} onChange={(e) => set("foundedYear", e.target.value)} /></label>
            <label>{t("pms.sr.employes")}<input value={data?.employeesCount || ""} onChange={(e) => set("employeesCount", e.target.value)} placeholder="10-50" /></label>
            <label>{t("pms.sr.surface")}<input value={data?.showroomSurface || ""} onChange={(e) => set("showroomSurface", e.target.value)} placeholder="500 m²" /></label>
            <label>{t("pms.sr.capacite")}<input value={data?.annualCapacity || ""} onChange={(e) => set("annualCapacity", e.target.value)} placeholder={t("pms.sr.capaciteEx")} /></label>
            <label className={styles.fullCol}>{t("pms.sr.marques")}
              <ChampListe valeurs={data?.brands} onChange={(l) => set("brands", l)} placeholder="Toyota, BMW, Mercedes…" />
            </label>
            <label className={styles.fullCol}>{t("pms.sr.paysExport")}
              <ChampListe valeurs={data?.exportCountries} onChange={(l) => set("exportCountries", l)} placeholder={t("pms.sr.paysExportEx")} />
            </label>
          </div>
        )}

        {/* ── Description ── */}
        {tab === "description" && (
          <div>
            <label>{t("pms.sr.presentation")}
              <textarea rows={8} value={data?.description || ""} onChange={(e) => set("description", e.target.value)} placeholder={t("pms.sr.presentationEx")} />
            </label>
          </div>
        )}

        {/* ── Contact ── */}
        {tab === "contact" && (
          <div className={styles.formGrid2}>
            <label>{t("pms.sr.adresse")}<input value={data?.address || ""} onChange={(e) => set("address", e.target.value)} /></label>
            <label>{t("pms.sr.ville")}<input value={data?.city || ""} onChange={(e) => set("city", e.target.value)} /></label>
            <label>{t("pms.f.pays")}<input value={data?.country || ""} onChange={(e) => set("country", e.target.value)} /></label>
            <label>{t("pms.f.tel")}<input value={data?.phone || ""} onChange={(e) => set("phone", e.target.value)} /></label>
            <label>WhatsApp<input value={data?.whatsapp || ""} onChange={(e) => set("whatsapp", e.target.value)} /></label>
            <label>WeChat<input value={data?.wechat || ""} onChange={(e) => set("wechat", e.target.value)} /></label>
            <label>{t("pms.sr.email")}<input type="email" value={data?.email || ""} onChange={(e) => set("email", e.target.value)} /></label>
            <label>{t("pms.src.website")}<input value={data?.website || ""} onChange={(e) => set("website", e.target.value)} placeholder="https://…" /></label>
            <label>Facebook<input value={data?.social?.facebook || ""} onChange={(e) => setNested("social","facebook",e.target.value)} /></label>
            <label>LinkedIn<input value={data?.social?.linkedin || ""} onChange={(e) => setNested("social","linkedin",e.target.value)} /></label>
          </div>
        )}

        {/* ── Horaires ── */}
        {tab === "horaires" && (
          <div>
            {["lundi","mardi","mercredi","jeudi","vendredi","samedi","dimanche"].map((jour) => (
              <div key={jour} className={styles.hoursRow}>
                <span className={styles.hoursDay}>{t(`pms.jour.${jour}`)}</span>
                <label style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <input type="checkbox" checked={!!data?.openingHours?.[jour]?.closed}
                    onChange={(e) => setData((p) => ({ ...p, openingHours: { ...(p.openingHours||{}), [jour]: { ...(p.openingHours?.[jour]||{}), closed: e.target.checked } } }))} />
                  {t("pms.sr.ferme")}
                </label>
                {!data?.openingHours?.[jour]?.closed && (
                  <>
                    <input type="time" value={data?.openingHours?.[jour]?.open || "09:00"}
                      onChange={(e) => setData((p) => ({ ...p, openingHours: { ...(p.openingHours||{}), [jour]: { ...(p.openingHours?.[jour]||{}), open: e.target.value } } }))} />
                    <span>→</span>
                    <input type="time" value={data?.openingHours?.[jour]?.close || "18:00"}
                      onChange={(e) => setData((p) => ({ ...p, openingHours: { ...(p.openingHours||{}), [jour]: { ...(p.openingHours?.[jour]||{}), close: e.target.value } } }))} />
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ── Équipe ── */}
        {tab === "equipe" && (
          <div>
            {(data?.team || []).map((m, i) => (
              <div key={i} className={styles.teamMember}>
                <div className={styles.formGrid3}>
                  <label>{t("pms.f.nom")}<input value={m.name || ""} onChange={(e) => { const eq = [...(data.team||[])]; eq[i]={...eq[i],name:e.target.value}; set("team",eq); }} /></label>
                  <label>{t("pms.sr.role")}<input value={m.role || ""} onChange={(e) => { const eq = [...(data.team||[])]; eq[i]={...eq[i],role:e.target.value}; set("team",eq); }} /></label>
                  <label>{t("pms.sr.langues")}<ChampListe valeurs={m.languages} onChange={(l) => { const eq=[...(data.team||[])]; eq[i]={...eq[i],languages:l}; set("team",eq); }} placeholder="FR, EN, AR" /></label>
                </div>
                <button className={styles.btnSmDanger} onClick={() => set("team", (data.team||[]).filter((_,j) => j !== i))}>{t("pms.sr.retirer")}</button>
              </div>
            ))}
            <button className={styles.btnSecondarySmall} onClick={() => set("team", [...(data.team||[]), { name:"", role:"", languages:[] }])}>
              {t("pms.sr.ajouterMembre")}
            </button>
          </div>
        )}

        {/* ── Médias ── */}
        {tab === "medias" && (
          <div>
            <p className={styles.detailLabel}>{t("pms.sr.photos")}</p>
            <p className={styles.fieldHint}>{t("pms.sr.photosAide")}</p>
            {(data?.photos || []).map((p, i) => (
              <div key={i} className={styles.mediaRow}>
                <input value={p.url || ""} onChange={(e) => { const arr=[...(data.photos||[])]; arr[i]={...arr[i],url:e.target.value}; set("photos",arr); }} placeholder={t("pms.sr.urlPhoto")} />
                <input value={p.caption || ""} onChange={(e) => { const arr=[...(data.photos||[])]; arr[i]={...arr[i],caption:e.target.value}; set("photos",arr); }} placeholder={t("pms.sr.legende")} />
                <button className={styles.btnSmDanger} onClick={() => set("photos", (data.photos||[]).filter((_,j)=>j!==i))}>✕</button>
              </div>
            ))}
            <button className={styles.btnSecondarySmall} onClick={() => set("photos", [...(data.photos||[]), { url:"", caption:"", type:"showroom" }])}>
              {t("pms.sr.ajouterPhoto")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: PERFORMANCE / TRUST CENTER
// ══════════════════════════════════════════════════════════════════════════════

function PerformanceSection({ token, user }) {
  const { t } = useI18n();
  const valide = estValide(useValidationPartenaire(token));
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    API("/performance", token)
      .then((r) => r.ok ? r.json() : null)
      .then(setData)
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) return <div className={styles.loader}>{t("pms.p.calcul")}</div>;
  if (!data)   return <div className={styles.loader}>{t("pms.p.erreur")}</div>;

  const meters = [
    { label:t("pms.p.completion"),       val:data.completionRate,   color:"#059669", icon:<CheckCircle2 size={18} aria-hidden="true" /> },
    { label:t("pms.p.conversion"), val:data.conversionRate,   color:"#3b82f6", icon:<Target size={18} aria-hidden="true" /> },
    { label:t("pms.p.acceptation"), val:data.quoteRate,        color:"#33508f", icon:<FileText size={18} aria-hidden="true" /> },
    { label:t("pms.p.annulation"), val:100 - data.cancellationRate, color:"#f59e0b", icon:<Zap size={18} aria-hidden="true" /> },
  ];

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Star size={18} aria-hidden="true" /> {t("pms.p.titre")}</h2>
          <p className={styles.sectionSub}>{t("pms.p.tempsReel")}</p>
        </div>
      </div>

      {/* Score global */}
      <div className={styles.trustScoreCard}>
        <div className={styles.trustScoreCircle}>
          <svg viewBox="0 0 120 120" className={styles.trustSvg}>
            <circle cx="60" cy="60" r="52" fill="none" stroke="#e2e8f0" strokeWidth="10" />
            <circle cx="60" cy="60" r="52" fill="none"
              stroke={data.score >= 75 ? "#059669" : data.score >= 50 ? "#f59e0b" : "#dc2626"}
              strokeWidth="10" strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 52}`}
              strokeDashoffset={`${2 * Math.PI * 52 * (1 - data.score / 100)}`}
              transform="rotate(-90 60 60)" />
            <text x="60" y="55" textAnchor="middle" fontSize="24" fontWeight="900" fill="#0f172a">{data.score}</text>
            <text x="60" y="72" textAnchor="middle" fontSize="11" fill="#64748b">/100</text>
          </svg>
        </div>
        <div className={styles.trustScoreInfo}>
          <h3>{t("pms.p.scoreTitre")}</h3>
          <p className={styles.trustScoreLevel}>
            {data.score >= 85 ? t("pms.p.n85")
             : data.score >= 70 ? t("pms.p.n70")
             : data.score >= 50 ? t("pms.p.n50")
             : t("pms.p.n0")}
          </p>
          <p className={styles.trustScoreSub}>
            {t("pms.p.base", { c: data.totalOrders, l: data.leadsTotal, d: data.quotesTotal })}
          </p>
        </div>
      </div>

      {/* Métriques détaillées */}
      <div className={styles.metricsGrid}>
        {meters.map((m) => (
          <div key={m.label} className={styles.metricCard}>
            <div className={styles.metricIcon}><Ico e={m.icon} /></div>
            <div className={styles.metricValue} style={{ color: m.color }}>{m.val}%</div>
            <div className={styles.metricLabel}>{m.label}</div>
            <div className={styles.metricBar}>
              <div className={styles.metricBarFill} style={{ width:`${m.val}%`, background:m.color }} />
            </div>
          </div>
        ))}
      </div>

      {/* Stats chiffres */}
      <div className={styles.trustStats}>
        {[
          { label:t("pms.p.commandesTotales"),  val:data.totalOrders },
          { label:t("pms.p.terminees"),          val:data.completed },
          { label:t("pms.p.annulees"),           val:data.cancelled },
          { label:t("pms.k.leadsGagnes"),       val:`${data.leadsWon} / ${data.leadsTotal}` },
          { label:t("pms.p.devisAcceptes"),     val:`${data.quotesAccepted} / ${data.quotesTotal}` },
        ].map((s) => (
          <div key={s.label} className={styles.trustStatItem}>
            <span className={styles.trustStatVal}>{s.val}</span>
            <span className={styles.trustStatLabel}>{s.label}</span>
          </div>
        ))}
      </div>

      {/* Badges */}
      <div className={styles.badgesSection}>
        <h3 className={styles.badgesSectionTitle}>{t("pms.p.badges")}</h3>
        <div className={styles.badgesGrid}>
          {[
            { icon:<CheckCircle2 size={18} aria-hidden="true" />, label:"VERIFIED",         desc:t("pms.p.bVerified"),      earned:valide, gradient:"linear-gradient(135deg,#059669,#10b981)" },
            { icon:<Star size={18} aria-hidden="true" />, label:t("pms.p.bFondateur"),  desc:t("pms.p.bFondateurDesc"),  earned: !!user?.isFounder, gradient:"linear-gradient(135deg,#d97706,#f59e0b)" },
            { icon:<Trophy size={18} aria-hidden="true" />, label:"PREMIUM EXPORTER",  desc:t("pms.p.bPremium"), earned:data.score >= 85, gradient:"linear-gradient(135deg,#1e3a6e,#33508f)" },
          ].map((b) => (
            <div key={b.label} className={`${styles.badgeCard} ${!b.earned ? styles.badgeLocked : ""}`}>
              {b.earned && <div style={{ background:b.gradient }} className={styles.badgeEarned} />}
              <span className={styles.badgeIcon}>{b.earned ? <Ico e={b.icon} /> : <Lock size={22} aria-hidden="true" />}</span>
              <span className={styles.badgeName}>{b.label}</span>
              <span className={styles.badgeDesc}>{b.desc}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Vérification partenaire — distinct du score de performance ci-dessus :
          calculé par un admin sur des critères de conformité (licence, adresse,
          documents...), pas déduit automatiquement des commandes. Auparavant
          visible uniquement côté admin ou publiquement une fois vérifié — un
          partenaire ne savait jamais précisément ce qui lui manquait. */}
      {valide && (
        <div className={styles.badgesSection}>
          <h3 className={styles.badgesSectionTitle}><ShieldCheck size={18} aria-hidden="true" /> {t("pms.p.verif")}</h3>
          <p className={styles.sectionSub}><CheckCircle2 size={18} aria-hidden="true" /> {t("pms.p.verifOk")}</p>
        </div>
      )}
      {/* Référentiel unique (23/12/2026) : plus de score sur 100 ni de niveau
          de confiance — le dossier dit exactement ce qui manque. */}
      {!valide && (
        <div className={styles.badgesSection}>
          <h3 className={styles.badgesSectionTitle}><ShieldCheck size={18} aria-hidden="true" /> {t("pms.p.verif")}</h3>
          <p className={styles.sectionSub}>
            {t("pms.p.verifKo")}
          </p>
          <Link to="/vendor/dossier" className={styles.btnPrimary}>{t("pms.p.completer")}</Link>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: SOCIÉTÉ (liens vers certification existante)
// ══════════════════════════════════════════════════════════════════════════════
function CompanySection({ token }) {
  const { t } = useI18n();
  const valide = estValide(useValidationPartenaire(token));
  return (
    <div className={styles.section}>
      {valide && <CompteVerifie />}
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Building2 size={18} aria-hidden="true" /> {t("pms.q.company")}</h2>
          {/* Référentiel unique (23/12/2026) : la certification en huit étapes
              est retirée, un seul dossier par partenaire. */}
          <p className={styles.sectionSub}>{t("pms.c.pieces")}</p>
        </div>
        <Link to="/vendor/dossier" className={styles.btnPrimary}>{t("pms.c.ouvrir")}</Link>
      </div>

      <div className={styles.companyLinks}>
        <Link to="/importer-dashboard" className={styles.companyLinkCard}>
          <span><Globe size={18} aria-hidden="true" /></span>
          <div>
            <strong>{t("pms.c.profilExp")}</strong>
            <p>{t("pms.c.profilExpDesc")}</p>
          </div>
          <span>→</span>
        </Link>
        <Link to="/importer-dashboard" className={styles.companyLinkCard}>
          <span><Package size={18} aria-hidden="true" /></span>
          <div>
            <strong>{t("pms.c.tbIe")}</strong>
            <p>{t("pms.c.tbIeDesc")}</p>
          </div>
          <span>→</span>
        </Link>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: FLOTTE (liens vers pages véhicules)
// ══════════════════════════════════════════════════════════════════════════════
function FleetSection() {
  const { t } = useI18n();
  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}><Car size={18} aria-hidden="true" /> {t("pms.fl.titre")}</h2>
      </div>
      <div className={styles.fleetCards}>
        {[
          { icon:<Plus size={18} aria-hidden="true" />, cle:"ajouter", title:"Ajouter un véhicule",        desc:"Publier une nouvelle annonce",                        to:"/vendor/publish"       },
          { icon:<ClipboardList size={18} aria-hidden="true" />, cle:"annonces", title:"Mes annonces",               desc:"Gérer l'inventaire de mes véhicules",                 to:"/vendor/dashboard"     },
          { icon:<BarChart3 size={18} aria-hidden="true" />, cle:"ie", title:"Import/Export Listings",     desc:"Mes annonces pour l'export international",           to:"/importer-dashboard"   },
          { icon:<Upload size={18} aria-hidden="true" />, cle:"importer", title:"Importer ma flotte",         desc:"Fichier Excel/CSV ou Google Sheet — import en masse", to:"/partner-fleet-import" },
          { icon:<Link2 size={18} aria-hidden="true" />, cle:"api", title:"Synchronisation API",        desc:"Connecter votre système externe (à venir)",           soon:true                  },
        ].map((c) => (
          c.soon ? (
            <div key={c.title} className={`${styles.fleetCard} ${styles.fleetCardSoon}`}>
              <span className={styles.fleetCardIcon}><Ico e={c.icon} /></span>
              <div>
                <strong>{libelleOu(t, `pms.fl.${c.cle}`, c.title)} <span className={styles.soonBadge}>{t("pms.fl.bientot")}</span></strong>
                <p>{libelleOu(t, `pms.fl.${c.cle}Desc`, c.desc)}</p>
              </div>
            </div>
          ) : (
            <Link to={c.to} key={c.title} className={styles.fleetCard}>
              <span className={styles.fleetCardIcon}><Ico e={c.icon} /></span>
              <div>
                <strong>{libelleOu(t, `pms.fl.${c.cle}`, c.title)}</strong>
                <p>{libelleOu(t, `pms.fl.${c.cle}Desc`, c.desc)}</p>
              </div>
              <span>→</span>
            </Link>
          )
        ))}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: ANALYTICS
// ══════════════════════════════════════════════════════════════════════════════
function AnalyticsSection({ token }) {
  const { t } = useI18n();
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    API("/overview", token).then((r) => r.ok ? r.json() : null).then(setData).finally(() => setLoading(false));
  }, [token]);

  if (loading) return <div className={styles.loader}>{t("pms.a.chargement")}</div>;

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}><BarChart3 size={18} aria-hidden="true" /> {t("pms.q.analytics")}</h2>
      </div>

      {/* KPIs détaillés */}
      <div className={styles.analyticsGrid}>
        {[
          { label:t("pms.k.leadsTotaux"),          val:data?.leadsStats?.total || 0,       icon:<Target size={18} aria-hidden="true" />, color:"#3b82f6" },
          { label:t("pms.k.leadsGagnes"),          val:data?.leadsStats?.gagne || 0,       icon:<CheckCircle2 size={18} aria-hidden="true" />, color:"#059669" },
          { label:t("pms.a.perdus"),          val:data?.leadsStats?.perdu || 0,       icon:<XCircle size={18} aria-hidden="true" />, color:"#dc2626" },
          { label:t("pms.a.conversion"),    val:`${data?.leadsStats?.conversionRate || 0}%`, icon:<TrendingUp size={18} aria-hidden="true" />, color:"#059669" },
          { label:t("pms.a.devisCrees"),           val:data?.quotesStats?.total || 0,      icon:<FileText size={18} aria-hidden="true" />, color:"#33508f" },
          { label:t("pms.p.devisAcceptes"),        val:data?.quotesStats?.accepte || 0,    icon:<CheckCircle2 size={18} aria-hidden="true" />, color:"#059669" },
          { label:t("pms.q.commandes"),             val:data?.bookings?.total || 0,         icon:<Package size={18} aria-hidden="true" />, color:"#f59e0b" },
          { label:t("pms.a.enLigne"),    val:data?.vehicles?.available || 0,     icon:<Car size={18} aria-hidden="true" />, color:"#0891b2" },
        ].map((k) => (
          <div key={k.label} className={styles.analyticKpi}>
            <span className={styles.analyticIcon}><Ico e={k.icon} /></span>
            <span className={styles.analyticVal} style={{ color:k.color }}>{k.val}</span>
            <span className={styles.analyticLabel}>{k.label}</span>
          </div>
        ))}
      </div>

      {/* Leads par pays */}
      <h3 className={styles.analyticsSubTitle}>{t("pms.a.repartition")}</h3>
      <div className={styles.countryList}>
        {Object.entries(data?.leadsByCountry || {}).length === 0 ? (
          <p className={styles.emptyHint}>{t("pms.a.aucun")}</p>
        ) : Object.entries(data?.leadsByCountry || {}).sort(([,a],[,b]) => b - a).map(([country, count]) => {
          const max = Math.max(...Object.values(data.leadsByCountry || {}).map(Number));
          return (
            <div key={country} className={styles.countryRow}>
              <span className={styles.countryName}><Globe size={18} aria-hidden="true" /> {country}</span>
              <div className={styles.countryBar}>
                <div style={{ width:`${(count / max) * 100}%`, height:"100%", background:"#3b82f6", borderRadius:4 }} />
              </div>
              <span className={styles.countryCount}>{count}</span>
            </div>
          );
        })}
      </div>

      {/* Graphique mensuel */}
      <h3 className={styles.analyticsSubTitle}>{t("pms.a.mois")}</h3>
      <div className={styles.chartArea}>
        {(data?.monthlyLeads || []).map((m) => {
          const max = Math.max(...(data?.monthlyLeads || []).map((x) => x.count), 1);
          return (
            <div key={m.month} className={styles.chartBarWrap}>
              <span className={styles.chartVal}>{m.count}</span>
              <div className={styles.chartBarCol}>
                <div className={styles.chartBar} style={{ height:`${(m.count / max) * 100}%` }} />
              </div>
              <span className={styles.chartMonth}>{m.month}</span>
            </div>
          );
        })}
      </div>

      {/* Lien stats admin */}
      <div style={{ marginTop:24 }}>
        <Link to="/stats" className={styles.btnSecondary}>{t("pms.a.stats")}</Link>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: FOUNDING PARTNER ONBOARDING
// ══════════════════════════════════════════════════════════════════════════════
function OnboardingSection({ token }) {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  // Adhésion en ligne (23/12/2026) : plus de candidature ni de LOI à suivre ici.
  // Trois cas : fondateur en cours, offre retirée, ou pas encore adhéré.
  const offre = useOffrePartenaire();
  const [etat, setEtat] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setError(false);
    fetch("/api/partner-onboarding/adhesion", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("adhesion"))))
      .then(setEtat)
      .catch(() => setError(true));
  }, [token]);

  if (error) return <div className={styles.emptyHint}>{t("pms.o.erreur")}</div>;
  if (!etat) return <div className={styles.loader}>{t("pms.chargement")}</div>;

  const titre = (
    <h2 style={{ fontSize:"1.3rem", fontWeight:700, margin:"0 0 .5rem", color:"#1e293b" }}>
      <Crown size={18} aria-hidden="true" /> {t("pms.o.titre")}
    </h2>
  );

  if (etat.fondateur) {
    return (
      <div className={styles.section}>
        {titre}
        <p style={{ color:"#475569", margin:"0 0 1rem", lineHeight:1.6 }}>
          {etat.finOffre
            ? t("pms.o.activeJusqu", { date: new Date(etat.finOffre).toLocaleDateString(loc, { day:"numeric", month:"long", year:"numeric" }) })
            : t("pms.o.active")}
        </p>
        <Link to="/partner-onboarding" className={styles.btnPrimary}>{t("pms.o.voir")}</Link>
      </div>
    );
  }
  if (etat.retire) {
    return (
      <div className={styles.section}>
        {titre}
        <p style={{ color:"#475569", margin:0, lineHeight:1.6 }}>
          {etat.dossier?.motifRetrait
            ? t("pms.o.retireMotif", { motif: etat.dossier.motifRetrait })
            : t("pms.o.retire")}
        </p>
      </div>
    );
  }
  return (
    <div className={styles.section}>
      {titre}
      <p style={{ color:"#475569", margin:"0 0 1rem", lineHeight:1.6 }}>
        {t("pms.o.non")}
      </p>
      {offre.ouverte
        ? <Link to="/partner-onboarding" className={styles.btnPrimary}>{t("pms.o.decouvrir")}</Link>
        : <p style={{ color:"#475569", margin:0 }}>{t("pms.o.terminee")} <Link to="/plans">{t("pms.o.formules")}</Link>.</p>}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL PMS DASHBOARD
// ══════════════════════════════════════════════════════════════════════════════
const NAV_ITEMS = [
  { id:"home",        icon:<House size={18} aria-hidden="true" />, label:"Accueil"           },
  { id:"onboarding",  icon:<Crown size={18} aria-hidden="true" />, label:"Partenaire Fondateur"  },
  { id:"company",     icon:<Building2 size={18} aria-hidden="true" />, label:"Mon Entreprise"    },
  { id:"showroom",    icon:<Store size={18} aria-hidden="true" />, label:"Mon Showroom"      },
  { id:"fleet",       icon:<Car size={18} aria-hidden="true" />, label:"Flotte"            },
  { id:"leads",       icon:<Target size={18} aria-hidden="true" />, label:"Leads"             },
  { id:"quotes",      icon:<FileText size={18} aria-hidden="true" />, label:"Devis"             },
  { id:"analytics",   icon:<BarChart3 size={18} aria-hidden="true" />, label:"Analytics"         },
  { id:"performance", icon:<Star size={18} aria-hidden="true" />, label:"Score & Trust"     },
  null, // separator
  { id:"orders",      icon:<Package size={18} aria-hidden="true" />, label:"Commandes",    to:"/vendor/dashboard"         },
  { id:"messages",    icon:<MessageCircle size={18} aria-hidden="true" />, label:"Messages",     to:"/dashboard"                },
  { id:"kyc",         icon:<Lock size={18} aria-hidden="true" />, label:"KYC",          to:"/kyc"                      },
  { id:"plans",       icon:<CreditCard size={18} aria-hidden="true" />, label:"Abonnement",   to:"/plans"                    },
  // Mêmes adresses que « Outils Pro » (2026-12-10) : les demandes
  // d'assistance du partenaire vivent dans /vendor/pro, onglet Assistance.
  { id:"outilsPro",   icon:<Star size={18} aria-hidden="true" />, label:"Outils Pro",   to:"/vendor/pro"               },
  { id:"support",     icon:<LifeBuoy size={18} aria-hidden="true" />, label:"Assistance",   to:"/vendor/pro?onglet=support" },
];

export default function PartnerPMSDashboard() {
  const { t } = useI18n();
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { addToast } = useToast();
  const [activeSection, setActiveSection] = useState(searchParams.get("section") || "home");
  // Rubrique « Founding Partner » réservée aux participants (2026-12-10) :
  // un partenaire gratuit sans dossier voyait un dossier « Brouillon » qui ne
  // le concernait pas. Toujours joignable par ?section=onboarding.
  const [aDossierFondateur, setADossierFondateur] = useState(false);
  useEffect(() => {
    if (!token) return;
    fetch("/api/partner-onboarding/my/all", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setADossierFondateur((d?.onboardings || []).length > 0))
      .catch(() => {});
  }, [token]);
  const navVisible = NAV_ITEMS.filter((n) => !n || n.id !== "onboarding" || user?.isFounder || aDossierFondateur || activeSection === "onboarding");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ── Entités (PartnerBusiness) — un partenaire opérant plusieurs entreprises
  // (voir PartnerBusinessManager) doit pouvoir cloisonner ses leads/devis/
  // commandes par entité au lieu de tout voir mélangé. Le sélecteur ne
  // s'affiche que s'il y a au moins 2 entités — inutile sinon.
  const [businesses, setBusinesses] = useState([]);
  const [businessId, setBusinessId] = useState("");

  useEffect(() => {
    if (!token) return;
    fetch("/api/partner/businesses", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.ok ? r.json() : { businesses: [] })
      .then((d) => setBusinesses(d.businesses || []))
      .catch(() => {});
  }, [token]);

  const showToast = (msg, type = "info") => addToast?.(msg, type);

  const onNav = (section) => {
    setActiveSection(section);
    setSidebarOpen(false);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (!user) { navigate("/login?redirect=/partner-pms"); return; }
    if (!["partenaire", "admin"].includes(user.role)) { navigate("/register?role=partenaire"); }
  }, [user, navigate]);

  // « Ma flotte » au Pro (découpage des formules, exploitant 31/12/2026) :
  // l'accord Fondateur et la fiche entreprise (qui renvoie au dossier)
  // restent ouverts ; le reste de l'espace montre ce qu'il contient.
  const outilsEspace = useOutils();
  const SECTIONS_OUVERTES = ["onboarding", "company"];
  const renderSection = () => {
    if (outilsEspace.ferme("maFlotte") && !SECTIONS_OUVERTES.includes(activeSection)) {
      return (
        <VerrouPanneau planRequis={outilsEspace.planRequis("maFlotte")} titre={t("vrp.flotte.titre")} texte={t("vrp.flotte.texte")}
          contenu={[t("vrp.flotte.c1"), t("vrp.flotte.c2"), t("vrp.flotte.c3"), t("vrp.flotte.c4"), t("vrp.flotte.c5"), t("vrp.flotte.c6")]} />
      );
    }
    switch (activeSection) {
      case "home":        return <HomeSection token={token} user={user} onNav={onNav} businessId={businessId} />;
      case "onboarding":  return <OnboardingSection token={token} />;
      case "company":     return <CompanySection token={token} />;
      case "showroom":    return <ShowroomSection token={token} showToast={showToast} />;
      case "fleet":       return <FleetSection />;
      case "leads":       return <LeadsSection token={token} showToast={showToast} businessId={businessId} businesses={businesses} />;
      case "quotes":      return <QuotesSection token={token} showToast={showToast} businessId={businessId} businesses={businesses} />;
      case "analytics":   return <AnalyticsSection token={token} />;
      case "performance": return <PerformanceSection token={token} user={user} />;
      default:            return <HomeSection token={token} user={user} onNav={onNav} businessId={businessId} />;
    }
  };

  // Mesure d'usage des rubriques (étape 5, 2026-12-09).
  useEffect(() => { noterOuvertureEspace(token, "outils-avances", activeSection); }, [token, activeSection]);

  const itemActif = NAV_ITEMS.find((n) => n?.id === activeSection);
  const activeLabel = itemActif ? libelleOu(t, `pms.nav.${itemActif.id}`, itemActif.label) : t("pms.nav.home");

  return (
    <div className={styles.pms}>
      {/* ── Sidebar ── */}
      <aside className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarLogo}>
            <span className={styles.sidebarLogoIcon}><Handshake size={18} aria-hidden="true" /></span>
            <span className={styles.sidebarLogoText}>{t("pms.m.outils")}</span>
          </div>
          <button className={styles.sidebarClose} onClick={() => setSidebarOpen(false)}>✕</button>
        </div>

        {/* Infos partenaire */}
        <div className={styles.sidebarUser}>
          <div className={styles.sidebarAvatar}>{user?.firstName?.[0]}{user?.lastName?.[0]}</div>
          <div className={styles.sidebarUserInfo}>
            <span className={styles.sidebarUserName}>{user?.firstName} {user?.lastName}</span>
            <span className={styles.sidebarUserRole}>{t("pms.m.partenaire")}</span>
          </div>
        </div>

        {/* Navigation */}
        <nav className={styles.sidebarNav}>
          {navVisible.map((item, i) => {
            if (!item) return <div key={i} className={styles.navDivider} />;
            if (item.to) {
              return (
                <Link key={item.id} to={item.to} className={styles.navItem}>
                  <span className={styles.navIcon}><Ico e={item.icon} /></span>
                  <span className={styles.navLabel}>{libelleOu(t, `pms.nav.${item.id}`, item.label)}</span>
                  <span className={styles.navExternal}>↗</span>
                </Link>
              );
            }
            return (
              <button
                key={item.id}
                className={`${styles.navItem} ${activeSection === item.id ? styles.navItemActive : ""}`}
                onClick={() => onNav(item.id)}
              >
                <span className={styles.navIcon}><Ico e={item.icon} /></span>
                <span className={styles.navLabel}>{libelleOu(t, `pms.nav.${item.id}`, item.label)}</span>
              </button>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <Link to={`/showroom/${user?._id || user?.id || ""}`} className={styles.sidebarFooterLink}><Eye size={18} aria-hidden="true" /> {t("pms.m.showroomPublic")}</Link>
          <Link to="/" className={styles.sidebarFooterLink}>{t("pms.m.retour")}</Link>
        </div>
      </aside>

      {/* ── Overlay mobile ── */}
      {sidebarOpen && <div className={styles.sidebarOverlay} onClick={() => setSidebarOpen(false)} />}

      {/* ── Contenu principal ── */}
      <main className={styles.main}>
        {/* Top bar mobile */}
        <div className={styles.topBar}>
          <button className={styles.menuBtn} onClick={() => setSidebarOpen(true)} aria-label={t("pms.m.menu")}><Menu size={22} aria-hidden="true" /></button>
          <span className={styles.topBarTitle}>{activeLabel}</span>
          <div className={styles.topBarRight}>
            {businesses.length > 1 && (
              <select
                value={businessId}
                onChange={(e) => setBusinessId(e.target.value)}
                title={t("pms.m.filtrer")}
                style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: ".82rem", marginRight: 8 }}
              >
                <option value="">{t("pms.m.toutes")}</option>
                {businesses.map((b) => (
                  <option key={b._id} value={b._id}>{b.companyName}</option>
                ))}
              </select>
            )}
            <Link to="/vendor/publish" className={styles.topBarAction}>{t("pms.m.vehicule")}</Link>
          </div>
        </div>

        {/* Contenu de la section active */}
        <div className={styles.content}>
          {renderSection()}
        </div>
      </main>
    </div>
  );
}
