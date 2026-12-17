import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { AlertTriangle, BarChart3, Building2, Car, CheckCircle2, ClipboardList, CreditCard, Crown, Eye, FilePen, FileText, Globe, Handshake, House, Landmark, Link2, Lock, MapPin, Medal, Menu, MessageCircle, MousePointerClick, Package, PenLine, Plus, Rocket, Save, ScrollText, Search, Send, ShieldCheck, Star, Store, Target, Trash2, TrendingUp, Trophy, Upload, UserRound, XCircle, Zap, LifeBuoy, Hourglass } from "lucide-react";
import styles from "./PartnerPMSDashboard.module.css";
import VerrouOutil from "../components/VerrouOutil/VerrouOutil.jsx";
import { useOutils } from "../hooks/useOutils";
import useValidationPartenaire, { estValide } from "../hooks/useValidationPartenaire";
import CompteVerifie from "../components/CompteVerifie/CompteVerifie";
import ChampListe from "../components/ChampListe/ChampListe";
import { noterOuvertureEspace } from "../utils/mesureEspace";
import { useOffrePartenaire } from "../hooks/useOffrePartenaire";

const API = (path, token, opts = {}) =>
  fetch(`/api/pms${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
  });

const fmtNum = (n) => Number(n || 0).toLocaleString("fr-FR");
const fmtDate = (d) => d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const SYMBOLES = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€" };
const fmtMoney = (n, c = "USD") => `${fmtNum(n)} ${SYMBOLES[c] || c}`;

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
const StatusBadge = ({ cfg, val }) => {
  const c = cfg[val] || { label: val, color: "#94a3b8", bg: "#f8fafc" };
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
    { icon:<Target size={18} aria-hidden="true" />, label:"Leads totaux",    value:data.leadsStats?.total || 0,  sub:`${data.leadsStats?.nouveau || 0} nouveaux`, color:"#3b82f6" },
    { icon:<CheckCircle2 size={18} aria-hidden="true" />, label:"Leads gagnés",    value:data.leadsStats?.gagne || 0,  sub:`Taux ${data.leadsStats?.conversionRate || 0}%`, color:"#059669" },
    { icon:<FileText size={18} aria-hidden="true" />, label:"Devis envoyés",   value:data.quotesStats?.envoye || 0,sub:`${data.quotesStats?.accepte || 0} acceptés`, color:"#33508f" },
    { icon:<Car size={18} aria-hidden="true" />, label:"Véhicules",       value:data.vehicles?.total || 0,    sub:`${data.vehicles?.available || 0} disponibles`, color:"#f59e0b" },
  ] : [];

  if (loading) return <div className={styles.loader}>Chargement…</div>;
  if (error) return <div className={styles.emptyHint}>Impossible de charger le tableau de bord. Vérifiez votre connexion et réessayez.</div>;

  return (
    <div className={styles.section}>
      {/* ── Bienvenue ── */}
      <div className={styles.welcomeBanner}>
        <div>
          <h2 className={styles.welcomeTitle}>Bienvenue, {user?.firstName}</h2>
          <p className={styles.welcomeSub}>
            {data?.showroom?.isPublished
              ? `Votre showroom est en ligne · ${fmtNum(data.showroom.viewCount)} vues`
              : "Votre showroom n'est pas encore publié"}
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button className={styles.btnPrimary} onClick={() => onNav("leads")}>+ Nouveau lead</button>
          <button className={styles.btnSecondary} onClick={() => onNav("quotes")}>+ Nouveau devis</button>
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
            <h3 className={styles.pipelineTitle}>Pipeline Leads</h3>
            {Object.entries(LEAD_STATUS).slice(0, 6).map(([k, v]) => (
              <div key={k} className={styles.pipelineItem}>
                <span className={styles.pipelineDot} style={{ background: v.color }} />
                <span className={styles.pipelineName}>{v.label}</span>
                <span className={styles.pipelineCount} style={{ color: v.color }}>
                  {data.leadsStats?.[k] || 0}
                </span>
              </div>
            ))}
            <button className={styles.pipelineLink} onClick={() => onNav("leads")}>Voir tous les leads →</button>
          </div>

          <div className={styles.pipelineCard}>
            <h3 className={styles.pipelineTitle}>Leads par pays</h3>
            {Object.entries(data.leadsByCountry || {}).slice(0, 6).map(([country, count]) => (
              <div key={country} className={styles.pipelineItem}>
                <span className={styles.pipelineName}><Globe size={18} aria-hidden="true" /> {country}</span>
                <span className={styles.pipelineCount}>{count}</span>
              </div>
            ))}
            {Object.keys(data.leadsByCountry || {}).length === 0 && (
              <p className={styles.emptyHint}>Aucun lead encore</p>
            )}
          </div>

          <div className={styles.pipelineCard}>
            <h3 className={styles.pipelineTitle}>Activité 6 derniers mois</h3>
            <div className={styles.miniChart}>
              {(data.monthlyLeads || []).map((m) => {
                const max = Math.max(...(data.monthlyLeads || []).map((x) => x.count), 1);
                return (
                  <div key={m.month} className={styles.miniBar}>
                    <div className={styles.miniBarFill} style={{ height: `${(m.count / max) * 100}%` }} />
                    <span className={styles.miniBarLabel}>{m.month}</span>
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
                <span className={styles.quickLabel}>{q.label}</span>
                {q.sub && <span className={styles.quickSub}>{q.sub}</span>}
              </Link>
            ) : (
              <div className={styles.quickCardInner}>
                <span className={styles.quickIcon}><Ico e={q.icon} /></span>
                <span className={styles.quickLabel}>{q.label}</span>
                {q.sub && <span className={styles.quickSub}>{q.sub}</span>}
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
      showToast("Lead créé avec succès", "success");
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
    } catch (e) { showToast(e.message || "Erreur lors de la mise à jour", "error"); }
  };

  const addFollowUp = async (id) => {
    if (!followUpNote.trim()) return;
    try {
      const r = await API(`/leads/${id}/followup`, token, { method: "POST", body: JSON.stringify({ note: followUpNote, method: "phone" }) });
      if (!r.ok) throw new Error((await r.json()).message);
      showToast("Suivi ajouté", "success");
      setFollowUpNote("");
      const r2 = await API(`/leads/${id}`, token);
      if (r2.ok) setSelected(await r2.json());
    } catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  const deleteLead = async (id) => {
    if (!window.confirm("Supprimer ce lead ?")) return;
    try {
      const r = await API(`/leads/${id}`, token, { method: "DELETE" });
      if (!r.ok) throw new Error((await r.json()).message);
      setSelected(null);
      showToast("Lead supprimé", "success");
      load();
    } catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Target size={18} aria-hidden="true" /> Gestion des Leads</h2>
          <p className={styles.sectionSub}>{fmtNum(total)} prospect{total > 1 ? "s" : ""}</p>
        </div>
        <button className={styles.btnPrimary} onClick={() => openNewLeadForm()} disabled={crmFerme}>+ Nouveau lead</button>
      </div>
      <VerrouOutil outils={outils} feature="crmLeadsDevis" nom="Leads et devis"
        lecture="Vos leads existants restent consultables." />

      {/* Filtres */}
      <div className={styles.filterRow}>
        {["", "nouveau", "contacte", "en_discussion", "devis_envoye", "gagne", "perdu"].map((s) => (
          <button
            key={s}
            className={`${styles.filterBtn} ${filterStatus === s ? styles.filterActive : ""}`}
            onClick={() => setFilterStatus(s)}
          >
            {s ? LEAD_STATUS[s]?.label || s : "Tous"}
          </button>
        ))}
      </div>

      {/* Layout leads */}
      <div className={styles.leadLayout}>
        {/* Liste */}
        <div className={styles.leadList}>
          {loading ? (
            <div className={styles.loader}>Chargement…</div>
          ) : leads.length === 0 ? (
            <div className={styles.emptyState}>
              <span><Target size={18} aria-hidden="true" /></span>
              <p>Aucun lead</p>
              <button className={styles.btnPrimary} onClick={() => openNewLeadForm()} disabled={crmFerme}>Créer le premier lead</button>
            </div>
          ) : leads.map((l) => (
            <div
              key={l._id}
              className={`${styles.leadCard} ${selected?._id === l._id ? styles.leadCardActive : ""}`}
              onClick={() => setSelected(l)}
            >
              <div className={styles.leadCardTop}>
                <span className={styles.leadName}>{l.buyer?.name || l.buyer?.email || "Acheteur inconnu"}</span>
                <StatusBadge cfg={LEAD_STATUS} val={l.status} />
              </div>
              <div className={styles.leadCardMeta}>
                <span><Globe size={18} aria-hidden="true" /> {l.buyer?.country || "—"}</span>
                <span><Car size={18} aria-hidden="true" /> {l.vehicle?.make} {l.vehicle?.model}</span>
                {l.urgency && <span style={{ color: URGENCY[l.urgency]?.color, fontWeight:700 }}>{URGENCY[l.urgency]?.label}</span>}
              </div>
              <div className={styles.leadCardDate}>{fmtDate(l.createdAt)}</div>
            </div>
          ))}
          {!loading && leads.length < total && (
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <p style={{ fontSize: ".78rem", color: "#94a3b8", marginBottom: 6 }}>{leads.length} sur {total} au total</p>
              <button className={styles.btnSecondary} onClick={() => setLimit((l) => l + 20)}>Charger plus</button>
            </div>
          )}
        </div>

        {/* Détail lead */}
        {selected ? (
          <div className={styles.leadDetail}>
            <div className={styles.leadDetailHeader}>
              <h3>{selected.buyer?.name || selected.buyer?.email}</h3>
              <div style={{ display:"flex", gap:8 }}>
                <button className={styles.btnDanger} onClick={() => deleteLead(selected._id)} aria-label="Supprimer"><Trash2 size={18} aria-hidden="true" /></button>
                <button className={styles.btnSecondary} onClick={() => setSelected(null)}>✕</button>
              </div>
            </div>

            {/* Statut rapide */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>Changer le statut</p>
              <div className={styles.statusRow}>
                {Object.entries(LEAD_STATUS).map(([k, v]) => (
                  <button
                    key={k}
                    style={{ background: selected.status === k ? v.color : v.bg, color: selected.status === k ? "#fff" : v.color,
                      border:`1px solid ${v.color}`, borderRadius:8, padding:"4px 10px", fontSize:".72rem", fontWeight:700, cursor:"pointer" }}
                    onClick={() => updateStatus(selected._id, k)}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Infos acheteur */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>Acheteur</p>
              <table className={styles.infoTable}>
                {[
                  ["Nom",       selected.buyer?.name],
                  ["Email",     selected.buyer?.email],
                  ["Téléphone", selected.buyer?.phone],
                  ["WhatsApp",  selected.buyer?.whatsapp],
                  ["Pays",      selected.buyer?.country],
                  ["Société",   selected.buyer?.company],
                ].map(([k, v]) => v ? (
                  <tr key={k}><td>{k}</td><td>{v}</td></tr>
                ) : null)}
              </table>
            </div>

            {/* Véhicule souhaité */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>Véhicule recherché</p>
              <table className={styles.infoTable}>
                {[
                  ["Marque",    selected.vehicle?.make],
                  ["Modèle",    selected.vehicle?.model],
                  ["Année",     selected.vehicle?.year],
                  ["Quantité",  selected.vehicle?.quantity],
                  ["Condition", selected.vehicle?.conditions],
                  ["Notes",     selected.vehicle?.notes],
                ].map(([k, v]) => v ? (
                  <tr key={k}><td>{k}</td><td>{v}</td></tr>
                ) : null)}
              </table>
            </div>

            {/* Budget */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>Budget</p>
              <table className={styles.infoTable}>
                {[
                  ["Budget min", selected.budget?.min ? fmtMoney(selected.budget.min, selected.budget.currency) : null],
                  ["Budget max", selected.budget?.max ? fmtMoney(selected.budget.max, selected.budget.currency) : null],
                  ["Incoterm",   selected.budget?.incoterm],
                  ["Paiement",   selected.budget?.financing],
                  ["Destination",selected.destinationCountry],
                  ["Port",       selected.destinationPort],
                ].map(([k, v]) => v ? (
                  <tr key={k}><td>{k}</td><td>{v}</td></tr>
                ) : null)}
              </table>
            </div>

            {/* Suivi */}
            <div className={styles.detailSection}>
              <p className={styles.detailLabel}>Historique de suivi ({selected.followUps?.length || 0})</p>
              {selected.followUps?.map((f, i) => (
                <div key={i} className={styles.followUpItem}>
                  <span className={styles.followUpDate}>{fmtDate(f.date)}</span>
                  <span className={styles.followUpNote}>{f.note}</span>
                </div>
              ))}
              <div className={styles.followUpInput}>
                <input
                  placeholder="Ajouter une note de suivi…"
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addFollowUp(selected._id)}
                />
                <button onClick={() => addFollowUp(selected._id)} disabled={crmFerme} aria-label="Ajouter la note de suivi">+</button>
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.leadDetailEmpty}>
            <span><MousePointerClick size={18} aria-hidden="true" /></span>
            <p>Sélectionnez un lead pour voir les détails</p>
          </div>
        )}
      </div>

      {/* Formulaire nouveau lead */}
      {showForm && (
        <div className={styles.overlay} onClick={() => setShowForm(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Nouveau Lead</h3>
              <button onClick={() => setShowForm(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              {businesses.length > 1 && (
                <label style={{ display: "block", marginBottom: 12 }}>
                  Entreprise
                  <select value={form.businessId || ""} onChange={(e) => setF("businessId", e.target.value)}>
                    <option value="">— Non rattaché —</option>
                    {businesses.map((b) => <option key={b._id} value={b._id}>{b.companyName}</option>)}
                  </select>
                </label>
              )}
              <p className={styles.fieldGroupLabel}>Acheteur</p>
              <div className={styles.formGrid2}>
                <label>Nom<input value={form.buyer.name || ""} onChange={(e) => setF("buyer.name", e.target.value)} placeholder="Jean Dupont" /></label>
                <label>Email<input type="email" value={form.buyer.email || ""} onChange={(e) => setF("buyer.email", e.target.value)} /></label>
                <label>Téléphone<input value={form.buyer.phone || ""} onChange={(e) => setF("buyer.phone", e.target.value)} /></label>
                <label>WhatsApp<input value={form.buyer.whatsapp || ""} onChange={(e) => setF("buyer.whatsapp", e.target.value)} /></label>
                <label>Pays<input value={form.buyer.country || ""} onChange={(e) => setF("buyer.country", e.target.value)} placeholder="Maroc" /></label>
                <label>Société<input value={form.buyer.company || ""} onChange={(e) => setF("buyer.company", e.target.value)} /></label>
              </div>

              <p className={styles.fieldGroupLabel}>Véhicule recherché</p>
              <div className={styles.formGrid3}>
                <label>Marque<input value={form.vehicle.make || ""} onChange={(e) => setF("vehicle.make", e.target.value)} placeholder="Toyota" /></label>
                <label>Modèle<input value={form.vehicle.model || ""} onChange={(e) => setF("vehicle.model", e.target.value)} placeholder="Land Cruiser" /></label>
                <label>Quantité<input type="number" min="1" value={form.vehicle.quantity || 1} onChange={(e) => setF("vehicle.quantity", e.target.value)} /></label>
              </div>

              <p className={styles.fieldGroupLabel}>Budget & Priorité</p>
              <div className={styles.formGrid3}>
                <label>Budget min ({symboleDe(form.budget.currency || deviseSaisie)})<input type="number" value={form.budget.min || ""} onChange={(e) => setF("budget.min", e.target.value)} /></label>
                <label>Budget max ({symboleDe(form.budget.currency || deviseSaisie)})<input type="number" value={form.budget.max || ""} onChange={(e) => setF("budget.max", e.target.value)} /></label>
                <label>
                  Urgence
                  <select value={form.urgency} onChange={(e) => setF("urgency", e.target.value)}>
                    {Object.entries(URGENCY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </label>
              </div>
              <div className={styles.formGrid2}>
                <label>Pays destination<input value={form.destinationCountry || ""} onChange={(e) => setForm((p) => ({ ...p, destinationCountry: e.target.value }))} /></label>
                <label>
                  Source
                  <select value={form.source} onChange={(e) => setForm((p) => ({ ...p, source: e.target.value }))}>
                    {["website","whatsapp","email","phone","referral","showroom","import_export","other"].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              </div>

              <div className={styles.modalFooter}>
                <button className={styles.btnSecondary} onClick={() => setShowForm(false)}>Annuler</button>
                <button className={styles.btnPrimary} onClick={save} disabled={saving}>
                  {saving ? "Enregistrement…" : "Créer le lead"}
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
      { description:"Véhicule(s)", qty:1, unitPrice:0, currency: deviseSaisie, category:"vehicule" },
      { description:"Transport maritime", qty:1, unitPrice:0, currency: deviseSaisie, category:"transport" },
      { description:"Assurance transport", qty:1, unitPrice:0, currency: deviseSaisie, category:"assurance" },
      { description:"Inspection pré-expédition", qty:1, unitPrice:0, currency: deviseSaisie, category:"inspection" },
      { description:"Frais portuaires", qty:1, unitPrice:0, currency: deviseSaisie, category:"port" },
    ],
    incoterm:"CIF", currency: deviseSaisie, discount:0, taxRate:0,
    paymentTerms:"30% acompte, 70% avant expédition",
    deliveryTime:"30-45 jours après paiement",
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
      showToast(asDraft ? "Devis enregistré" : "Devis envoyé", "success");
      setShowBuilder(false);
      load();
    } catch (e) { showToast(e.message, "error"); }
    finally { setSaving(false); }
  };

  const sendQuote = async (id) => {
    try {
      const r = await API(`/quotes/${id}/send`, token, { method: "POST" });
      if (!r.ok) throw new Error((await r.json()).message);
      showToast("Devis marqué comme envoyé", "success");
      load();
    } catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  const deleteQuote = async (id) => {
    if (!window.confirm("Supprimer ce devis ?")) return;
    try {
      const r = await API(`/quotes/${id}`, token, { method: "DELETE" });
      if (!r.ok) throw new Error((await r.json()).message);
      setSelected(null);
      showToast("Devis supprimé", "success");
      load();
    } catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><FileText size={18} aria-hidden="true" /> Générateur de Devis</h2>
          <p className={styles.sectionSub}>{quotesTotal || quotes.length} devis créés</p>
        </div>
        <button className={styles.btnPrimary} onClick={openBuilder} disabled={crmFerme}>+ Nouveau devis</button>
      </div>
      <VerrouOutil outils={outils} feature="crmLeadsDevis" nom="Leads et devis"
        lecture="Vos devis existants restent consultables." />

      {/* Liste devis */}
      {loading ? (
        <div className={styles.loader}>Chargement…</div>
      ) : quotes.length === 0 ? (
        <div className={styles.emptyState}>
          <span><FileText size={18} aria-hidden="true" /></span>
          <p>Aucun devis créé</p>
          <button className={styles.btnPrimary} onClick={openBuilder} disabled={crmFerme}>Créer mon premier devis</button>
        </div>
      ) : (
        <div className={styles.quoteGrid}>
          {quotes.map((q) => (
            <div key={q._id} className={styles.quoteCard} onClick={() => setSelected(selected?._id === q._id ? null : q)}>
              <div className={styles.quoteCardTop}>
                <span className={styles.quoteNumber}>{q.quoteNumber}</span>
                <StatusBadge cfg={QUOTE_STATUS} val={q.status} />
              </div>
              <div className={styles.quoteCardBuyer}>{q.buyer?.name || q.buyer?.email || "—"}</div>
              <div className={styles.quoteCardTotal}>{fmtMoney(q.total, q.currency)}</div>
              <div className={styles.quoteCardDate}>{fmtDate(q.createdAt)}</div>
              <div className={styles.quoteCardActions}>
                {q.status === "brouillon" && (
                  <button className={styles.btnSmPrimary} disabled={crmFerme} onClick={(e) => { e.stopPropagation(); sendQuote(q._id); }}>
                    <Send size={18} aria-hidden="true" /> Envoyer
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
          <p style={{ fontSize: ".78rem", color: "#94a3b8", marginBottom: 6 }}>{quotes.length} sur {quotesTotal} au total</p>
          <button className={styles.btnSecondary} onClick={() => setQuotesLimit((l) => l + 20)}>Charger plus</button>
        </div>
      )}

      {/* ── Quotation Builder ── */}
      {showBuilder && (
        <div className={styles.overlay} onClick={() => setShowBuilder(false)}>
          <div className={`${styles.modal} ${styles.modalLarge}`} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3><FileText size={18} aria-hidden="true" /> Créer un devis professionnel</h3>
              <button onClick={() => setShowBuilder(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              {businesses.length > 1 && (
                <label style={{ display: "block", marginBottom: 12 }}>
                  Entreprise émettrice
                  <select value={form.businessId || ""} onChange={(e) => setF("businessId", e.target.value)}>
                    <option value="">— Non rattaché —</option>
                    {businesses.map((b) => <option key={b._id} value={b._id}>{b.companyName}</option>)}
                  </select>
                </label>
              )}
              {/* Acheteur */}
              <p className={styles.fieldGroupLabel}>Informations acheteur</p>
              <div className={styles.formGrid3}>
                <label>Nom *<input value={form.buyer.name || ""} onChange={(e) => setFNested("buyer","name",e.target.value)} /></label>
                <label>Email<input type="email" value={form.buyer.email || ""} onChange={(e) => setFNested("buyer","email",e.target.value)} /></label>
                <label>Pays<input value={form.buyer.country || ""} onChange={(e) => setFNested("buyer","country",e.target.value)} /></label>
              </div>

              {/* Lignes devis */}
              <p className={styles.fieldGroupLabel}>Lignes du devis</p>
              <table className={styles.quoteTable}>
                <thead>
                  <tr><th>Description</th><th>Qté</th><th>Prix unitaire ({form.currency})</th><th>Total</th></tr>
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
                + Ajouter une ligne
              </button>

              {/* Totaux */}
              <div className={styles.quoteTotals}>
                <div className={styles.quoteTotalRow}>
                  <span>Sous-total</span>
                  <span>{fmtMoney(subtotal, form.currency)}</span>
                </div>
                <div className={styles.quoteTotalRow}>
                  <span>Remise (%) <input type="number" min="0" max="100" value={form.discount} onChange={(e) => setF("discount", Number(e.target.value) || 0)} style={{ width:50, marginLeft:8 }} /></span>
                  <span>- {fmtMoney(discountAmt, form.currency)}</span>
                </div>
                <div className={styles.quoteTotalRow}>
                  <span>TVA (%) <input type="number" min="0" max="100" value={form.taxRate} onChange={(e) => setF("taxRate", Number(e.target.value) || 0)} style={{ width:50, marginLeft:8 }} /></span>
                  <span>+ {fmtMoney(taxAmt, form.currency)}</span>
                </div>
                <div className={`${styles.quoteTotalRow} ${styles.quoteTotalFinal}`}>
                  <span>TOTAL</span>
                  <span>{fmtMoney(total, form.currency)}</span>
                </div>
              </div>

              {/* Conditions */}
              <p className={styles.fieldGroupLabel}>Conditions & Livraison</p>
              <div className={styles.formGrid3}>
                <label>
                  Incoterm
                  <select value={form.incoterm} onChange={(e) => setF("incoterm", e.target.value)}>
                    {["FOB","CIF","EXW","DAP","autre"].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <label>
                  Devise
                  <select value={form.currency} onChange={(e) => setF("currency", e.target.value)}>
                    {[...new Set([deviseSaisie, "MAD", "EUR", "XOF", "USD", "CNY", "AED", "GBP"].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>Validité (jours)<input type="number" min="1" value={form.validityDays} onChange={(e) => setF("validityDays", Number(e.target.value) || 30)} /></label>
                <label>Port d'embarquement<input value={form.portOfLoading} onChange={(e) => setF("portOfLoading", e.target.value)} placeholder="Shanghai, Guangzhou…" /></label>
                <label>Port de destination<input value={form.portOfDischarge} onChange={(e) => setF("portOfDischarge", e.target.value)} placeholder="Casablanca, Marrakech…" /></label>
                <label>Délai de livraison<input value={form.deliveryTime} onChange={(e) => setF("deliveryTime", e.target.value)} /></label>
              </div>
              <label>Conditions de paiement<input value={form.paymentTerms} onChange={(e) => setF("paymentTerms", e.target.value)} /></label>
              <label style={{ marginTop:12 }}>Notes internes<textarea rows={2} value={form.notes} onChange={(e) => setF("notes", e.target.value)} /></label>

              <div className={styles.modalFooter}>
                <button className={styles.btnSecondary} onClick={() => setShowBuilder(false)}>Annuler</button>
                <button className={styles.btnSecondary} onClick={() => save(true)} disabled={saving}><Save size={18} aria-hidden="true" /> Brouillon</button>
                <button className={styles.btnPrimary} onClick={() => save(false)} disabled={saving}>
                  {saving ? "Enregistrement…" : "Créer & Envoyer"}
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
      showToast("Showroom sauvegardé", "success");
    } catch (e) { showToast(e.message, "error"); }
    finally { setSaving(false); }
  };

  const publish = async () => {
    setSaving(true);
    try {
      const r = await API("/showroom/me/publish", token, { method: "POST" });
      if (!r.ok) throw new Error((await r.json()).message);
      setData(await r.json());
      showToast("Showroom publié !", "success");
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

  if (loading) return <div className={styles.loader}>Chargement…</div>;

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Store size={18} aria-hidden="true" /> Mon Showroom</h2>
          <p className={styles.sectionSub}>
            {data?.isPublished
              ? <span style={{ color:"#059669" }}><CheckCircle2 size={18} aria-hidden="true" /> Publié · {fmtNum(data.viewCount)} vues</span>
              : <span style={{ color:"#f59e0b" }}><AlertTriangle size={18} aria-hidden="true" /> Non publié</span>}
          </p>
        </div>
        <div style={{ display:"flex", gap:8 }}>
          <button className={styles.btnSecondary} onClick={save} disabled={saving || showroomFerme}><Save size={18} aria-hidden="true" /> Sauvegarder</button>
          {!data?.isPublished && (
            <button className={styles.btnPrimary} onClick={publish} disabled={saving || showroomFerme}><Rocket size={18} aria-hidden="true" /> Publier</button>
          )}
          {data?.isPublished && (
            <Link to={`/showroom/${data.partnerId}`} target="_blank" className={styles.btnSecondary}>
              <Eye size={18} aria-hidden="true" /> Voir
            </Link>
          )}
        </div>
      </div>

      <VerrouOutil outils={outils} feature="showroom" nom="Showroom personnalisé" />

      {/* Onglets */}
      <div className={styles.tabRow}>
        {TABS.map((t) => (
          <button key={t.id} className={`${styles.tabBtn} ${tab === t.id ? styles.tabActive : ""}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <div className={styles.showroomForm}>
        {/* ── Identité ── */}
        {tab === "identite" && (
          <div className={styles.formGrid2}>
            <label>Nom de l'entreprise<input value={data?.companyName || ""} onChange={(e) => set("companyName", e.target.value)} /></label>
            <label>Slogan<input value={data?.tagline || ""} onChange={(e) => set("tagline", e.target.value)} placeholder="Votre slogan commercial" /></label>
            <label>Année de création<input type="number" value={data?.foundedYear || ""} onChange={(e) => set("foundedYear", e.target.value)} /></label>
            <label>Nombre d'employés<input value={data?.employeesCount || ""} onChange={(e) => set("employeesCount", e.target.value)} placeholder="10-50" /></label>
            <label>Surface showroom<input value={data?.showroomSurface || ""} onChange={(e) => set("showroomSurface", e.target.value)} placeholder="500 m²" /></label>
            <label>Capacité annuelle<input value={data?.annualCapacity || ""} onChange={(e) => set("annualCapacity", e.target.value)} placeholder="200 véhicules/an" /></label>
            <label className={styles.fullCol}>Marques proposées (séparées par virgule)
              <ChampListe valeurs={data?.brands} onChange={(l) => set("brands", l)} placeholder="Toyota, BMW, Mercedes…" />
            </label>
            <label className={styles.fullCol}>Pays d'export
              <ChampListe valeurs={data?.exportCountries} onChange={(l) => set("exportCountries", l)} placeholder="Maroc, France, Sénégal…" />
            </label>
          </div>
        )}

        {/* ── Description ── */}
        {tab === "description" && (
          <div>
            <label>Présentation complète de l'entreprise
              <textarea rows={8} value={data?.description || ""} onChange={(e) => set("description", e.target.value)} placeholder="Décrivez votre entreprise, votre expertise, vos services…" />
            </label>
          </div>
        )}

        {/* ── Contact ── */}
        {tab === "contact" && (
          <div className={styles.formGrid2}>
            <label>Adresse<input value={data?.address || ""} onChange={(e) => set("address", e.target.value)} /></label>
            <label>Ville<input value={data?.city || ""} onChange={(e) => set("city", e.target.value)} /></label>
            <label>Pays<input value={data?.country || ""} onChange={(e) => set("country", e.target.value)} /></label>
            <label>Téléphone<input value={data?.phone || ""} onChange={(e) => set("phone", e.target.value)} /></label>
            <label>WhatsApp<input value={data?.whatsapp || ""} onChange={(e) => set("whatsapp", e.target.value)} /></label>
            <label>WeChat<input value={data?.wechat || ""} onChange={(e) => set("wechat", e.target.value)} /></label>
            <label>Email business<input type="email" value={data?.email || ""} onChange={(e) => set("email", e.target.value)} /></label>
            <label>Site web<input value={data?.website || ""} onChange={(e) => set("website", e.target.value)} placeholder="https://…" /></label>
            <label>Facebook<input value={data?.social?.facebook || ""} onChange={(e) => setNested("social","facebook",e.target.value)} /></label>
            <label>LinkedIn<input value={data?.social?.linkedin || ""} onChange={(e) => setNested("social","linkedin",e.target.value)} /></label>
          </div>
        )}

        {/* ── Horaires ── */}
        {tab === "horaires" && (
          <div>
            {["lundi","mardi","mercredi","jeudi","vendredi","samedi","dimanche"].map((jour) => (
              <div key={jour} className={styles.hoursRow}>
                <span className={styles.hoursDay}>{jour.charAt(0).toUpperCase() + jour.slice(1)}</span>
                <label style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <input type="checkbox" checked={!!data?.openingHours?.[jour]?.closed}
                    onChange={(e) => setData((p) => ({ ...p, openingHours: { ...(p.openingHours||{}), [jour]: { ...(p.openingHours?.[jour]||{}), closed: e.target.checked } } }))} />
                  Fermé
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
                  <label>Nom<input value={m.name || ""} onChange={(e) => { const t = [...(data.team||[])]; t[i]={...t[i],name:e.target.value}; set("team",t); }} /></label>
                  <label>Rôle<input value={m.role || ""} onChange={(e) => { const t = [...(data.team||[])]; t[i]={...t[i],role:e.target.value}; set("team",t); }} /></label>
                  <label>Langues<ChampListe valeurs={m.languages} onChange={(l) => { const t=[...(data.team||[])]; t[i]={...t[i],languages:l}; set("team",t); }} placeholder="FR, EN, AR" /></label>
                </div>
                <button className={styles.btnSmDanger} onClick={() => set("team", (data.team||[]).filter((_,j) => j !== i))}>Retirer</button>
              </div>
            ))}
            <button className={styles.btnSecondarySmall} onClick={() => set("team", [...(data.team||[]), { name:"", role:"", languages:[] }])}>
              + Ajouter un membre
            </button>
          </div>
        )}

        {/* ── Médias ── */}
        {tab === "medias" && (
          <div>
            <p className={styles.detailLabel}>Photos du showroom</p>
            <p className={styles.fieldHint}>Ajoutez les URLs de vos photos (showroom, bureau, entrepôt, équipe). Vous pourrez bientôt uploader directement.</p>
            {(data?.photos || []).map((p, i) => (
              <div key={i} className={styles.mediaRow}>
                <input value={p.url || ""} onChange={(e) => { const arr=[...(data.photos||[])]; arr[i]={...arr[i],url:e.target.value}; set("photos",arr); }} placeholder="URL de la photo" />
                <input value={p.caption || ""} onChange={(e) => { const arr=[...(data.photos||[])]; arr[i]={...arr[i],caption:e.target.value}; set("photos",arr); }} placeholder="Légende" />
                <button className={styles.btnSmDanger} onClick={() => set("photos", (data.photos||[]).filter((_,j)=>j!==i))}>✕</button>
              </div>
            ))}
            <button className={styles.btnSecondarySmall} onClick={() => set("photos", [...(data.photos||[]), { url:"", caption:"", type:"showroom" }])}>
              + Ajouter une photo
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
const VERIF_CRITERIA_LABELS = {
  businessLicense:   { icon:<Building2 size={18} aria-hidden="true" />, label: "Licence commerciale" },
  repIdentified:     { icon:<UserRound size={18} aria-hidden="true" />, label: "Représentant identifié" },
  exportCapacity:    { icon:<Globe size={18} aria-hidden="true" />, label: "Capacité d'export" },
  documentsReceived: { icon:<FileText size={18} aria-hidden="true" />, label: "Documents reçus" },
  addressVerified:   { icon:<MapPin size={18} aria-hidden="true" />, label: "Adresse vérifiée" },
  websiteVerified:   { icon:<Globe size={18} aria-hidden="true" />, label: "Site web vérifié" },
  verificationDone:  { icon:<CheckCircle2 size={18} aria-hidden="true" />, label: "Vérification finale" },
};

function PerformanceSection({ token, user }) {
  const valide = estValide(useValidationPartenaire(token));
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [verif, setVerif]     = useState(null);

  useEffect(() => {
    API("/performance", token)
      .then((r) => r.ok ? r.json() : null)
      .then(setData)
      .finally(() => setLoading(false));
    fetch("/api/partner-verif/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.ok ? r.json() : null)
      .then(setVerif)
      .catch(() => setVerif(null));
  }, [token]);

  if (loading) return <div className={styles.loader}>Calcul du score…</div>;
  if (!data)   return <div className={styles.loader}>Erreur de chargement</div>;

  const meters = [
    { label:"Taux de complétion",       val:data.completionRate,   color:"#059669", icon:<CheckCircle2 size={18} aria-hidden="true" /> },
    { label:"Taux de conversion leads", val:data.conversionRate,   color:"#3b82f6", icon:<Target size={18} aria-hidden="true" /> },
    { label:"Taux d'acceptation devis", val:data.quoteRate,        color:"#33508f", icon:<FileText size={18} aria-hidden="true" /> },
    { label:"Taux d'annulation (bas=bon)", val:100 - data.cancellationRate, color:"#f59e0b", icon:<Zap size={18} aria-hidden="true" /> },
  ];

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Star size={18} aria-hidden="true" /> Trust Center & Performance</h2>
          <p className={styles.sectionSub}>Score calculé en temps réel par VIT AUTO</p>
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
          <h3>Score de confiance VIT AUTO</h3>
          <p className={styles.trustScoreLevel}>
            {data.score >= 85 ? "Excellent — Partenaire Premium éligible"
             : data.score >= 70 ? "Très bon — Partenaire Vérifié"
             : data.score >= 50 ? "Bon — En progression"
             : "En construction"}
          </p>
          <p className={styles.trustScoreSub}>
            Basé sur {data.totalOrders} commandes · {data.leadsTotal} leads · {data.quotesTotal} devis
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
          { label:"Commandes totales",  val:data.totalOrders },
          { label:"Terminées",          val:data.completed },
          { label:"Annulées",           val:data.cancelled },
          { label:"Leads gagnés",       val:`${data.leadsWon} / ${data.leadsTotal}` },
          { label:"Devis acceptés",     val:`${data.quotesAccepted} / ${data.quotesTotal}` },
        ].map((s) => (
          <div key={s.label} className={styles.trustStatItem}>
            <span className={styles.trustStatVal}>{s.val}</span>
            <span className={styles.trustStatLabel}>{s.label}</span>
          </div>
        ))}
      </div>

      {/* Badges */}
      <div className={styles.badgesSection}>
        <h3 className={styles.badgesSectionTitle}>Badges VIT AUTO</h3>
        <div className={styles.badgesGrid}>
          {[
            { icon:<CheckCircle2 size={18} aria-hidden="true" />, label:"VERIFIED",         desc:"Entreprise & documents vérifiés",      earned:valide, gradient:"linear-gradient(135deg,#059669,#10b981)" },
            { icon:<Star size={18} aria-hidden="true" />, label:"PARTENAIRE FONDATEUR",  desc:"Offre Partenaire Fondateur (LOI + Accord)",  earned: !!user?.isFounder, gradient:"linear-gradient(135deg,#d97706,#f59e0b)" },
            { icon:<Trophy size={18} aria-hidden="true" />, label:"PREMIUM EXPORTER",  desc:"Score ≥ 85 + 50 commandes finalisées", earned:data.score >= 85, gradient:"linear-gradient(135deg,#1e3a6e,#33508f)" },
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
          <h3 className={styles.badgesSectionTitle}><ShieldCheck size={18} aria-hidden="true" /> Vérification partenaire</h3>
          <p className={styles.sectionSub}><CheckCircle2 size={18} aria-hidden="true" /> Compte vérifié : vos documents sont complets, aucune démarche n'est requise.</p>
        </div>
      )}
      {verif && !valide && (
        <div className={styles.badgesSection}>
          <h3 className={styles.badgesSectionTitle}>
            <ShieldCheck size={18} aria-hidden="true" /> Vérification partenaire {verif.verification && `— ${verif.verification.trustScore}/100`}
          </h3>
          {!verif.verification ? (
            <p className={styles.sectionSub}>
              Aucun dossier de vérification n'a encore été ouvert par notre équipe. Il s'ouvre automatiquement
              lors de l'examen de votre profil, ou dès la signature de votre Accord de Partenariat Fondateur.
            </p>
          ) : (
            <>
              <p className={styles.sectionSub}>
                Statut : <strong>{verif.verification.status}</strong> — niveau {verif.verification.trustLevel}
              </p>
              <div className={styles.metricsGrid}>
                {Object.entries(VERIF_CRITERIA_LABELS).map(([key, meta]) => {
                  const c = verif.verification.criteria?.[key];
                  const ok = !!c?.verified;
                  return (
                    <div key={key} className={styles.metricCard} style={{ opacity: ok ? 1 : .7 }}>
                      <div className={styles.metricIcon}>{ok ? <CheckCircle2 size={18} aria-hidden="true" /> : <Ico e={meta.icon} />}</div>
                      <div className={styles.metricValue} style={{ color: ok ? "#059669" : "#94a3b8", fontSize: ".95rem" }}>
                        {ok ? "Validé" : "En attente"}
                      </div>
                      <div className={styles.metricLabel}>{meta.label} · {verif.criteriaWeights?.[key]} pts</div>
                      {!ok && c?.note && (
                        <p style={{ margin: "6px 0 0", fontSize: ".75rem", color: "#dc2626" }}><AlertTriangle size={18} aria-hidden="true" /> {c.note}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: SOCIÉTÉ (liens vers certification existante)
// ══════════════════════════════════════════════════════════════════════════════
function CompanySection({ token }) {
  const valide = estValide(useValidationPartenaire(token));
  const levels = [
    { n:1, icon:<Building2 size={18} aria-hidden="true" />, label:"Entreprise",          route:"/partner-certification?level=1" },
    { n:2, icon:<UserRound size={18} aria-hidden="true" />, label:"Représentant",         route:"/partner-certification?level=2" },
    { n:3, icon:<BarChart3 size={18} aria-hidden="true" />, label:"Activité commerciale", route:"/partner-certification?level=3" },
    { n:4, icon:<Landmark size={18} aria-hidden="true" />, label:"Compte bancaire",      route:"/partner-certification?level=4" },
    { n:5, icon:<Car size={18} aria-hidden="true" />, label:"Véhicules",            route:"/partner-certification?level=5" },
    { n:6, icon:<Package size={18} aria-hidden="true" />, label:"Documents export",     route:"/partner-certification?level=6" },
    { n:7, icon:<FilePen size={18} aria-hidden="true" />, label:"Contrat & Charte",     route:"/partner-certification?level=7" },
    { n:8, icon:<Medal size={18} aria-hidden="true" />, label:"Badge final",          route:"/partner-certification?level=8" },
  ];

  return (
    <div className={styles.section}>
      {valide && <CompteVerifie suite="La certification en 8 étapes est facultative : elle ajoute des badges de confiance à votre profil public." />}
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}><Building2 size={18} aria-hidden="true" /> Mon Entreprise</h2>
          <p className={styles.sectionSub}>Certification VIT AUTO en 8 étapes{valide ? " — facultative" : ""}</p>
        </div>
        <Link to="/partner-certification" className={styles.btnPrimary}>Ouvrir la certification</Link>
      </div>

      <div className={styles.certLevels}>
        {levels.map((l) => (
          <Link to={l.route} key={l.n} className={styles.certLevel}>
            <div className={styles.certLevelNum}>{l.n}</div>
            <span className={styles.certLevelIcon}><Ico e={l.icon} /></span>
            <span className={styles.certLevelLabel}>{l.label}</span>
            <span className={styles.certLevelArrow}>→</span>
          </Link>
        ))}
      </div>

      <div className={styles.companyLinks}>
        <Link to="/importer-dashboard" className={styles.companyLinkCard}>
          <span><Globe size={18} aria-hidden="true" /></span>
          <div>
            <strong>Profil exportateur</strong>
            <p>Dossier complet pour l'activité import/export internationale</p>
          </div>
          <span>→</span>
        </Link>
        <Link to="/importer-dashboard" className={styles.companyLinkCard}>
          <span><Package size={18} aria-hidden="true" /></span>
          <div>
            <strong>Tableau de bord Import/Export</strong>
            <p>Gérez vos annonces et transactions internationales</p>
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
  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}><Car size={18} aria-hidden="true" /> Gestion de la Flotte</h2>
      </div>
      <div className={styles.fleetCards}>
        {[
          { icon:<Plus size={18} aria-hidden="true" />, title:"Ajouter un véhicule",        desc:"Publier une nouvelle annonce",                        to:"/vendor/publish"       },
          { icon:<ClipboardList size={18} aria-hidden="true" />, title:"Mes annonces",               desc:"Gérer l'inventaire de mes véhicules",                 to:"/vendor/dashboard"     },
          { icon:<BarChart3 size={18} aria-hidden="true" />, title:"Import/Export Listings",     desc:"Mes annonces pour l'export international",           to:"/importer-dashboard"   },
          { icon:<Upload size={18} aria-hidden="true" />, title:"Importer ma flotte",         desc:"Fichier Excel/CSV ou Google Sheet — import en masse", to:"/partner-fleet-import" },
          { icon:<Link2 size={18} aria-hidden="true" />, title:"Synchronisation API",        desc:"Connecter votre système externe (à venir)",           soon:true                  },
        ].map((c) => (
          c.soon ? (
            <div key={c.title} className={`${styles.fleetCard} ${styles.fleetCardSoon}`}>
              <span className={styles.fleetCardIcon}><Ico e={c.icon} /></span>
              <div>
                <strong>{c.title} <span className={styles.soonBadge}>Bientôt</span></strong>
                <p>{c.desc}</p>
              </div>
            </div>
          ) : (
            <Link to={c.to} key={c.title} className={styles.fleetCard}>
              <span className={styles.fleetCardIcon}><Ico e={c.icon} /></span>
              <div>
                <strong>{c.title}</strong>
                <p>{c.desc}</p>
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
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    API("/overview", token).then((r) => r.ok ? r.json() : null).then(setData).finally(() => setLoading(false));
  }, [token]);

  if (loading) return <div className={styles.loader}>Chargement des analytics…</div>;

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}><BarChart3 size={18} aria-hidden="true" /> Analytics</h2>
      </div>

      {/* KPIs détaillés */}
      <div className={styles.analyticsGrid}>
        {[
          { label:"Leads totaux",          val:data?.leadsStats?.total || 0,       icon:<Target size={18} aria-hidden="true" />, color:"#3b82f6" },
          { label:"Leads gagnés",          val:data?.leadsStats?.gagne || 0,       icon:<CheckCircle2 size={18} aria-hidden="true" />, color:"#059669" },
          { label:"Leads perdus",          val:data?.leadsStats?.perdu || 0,       icon:<XCircle size={18} aria-hidden="true" />, color:"#dc2626" },
          { label:"Taux de conversion",    val:`${data?.leadsStats?.conversionRate || 0}%`, icon:<TrendingUp size={18} aria-hidden="true" />, color:"#059669" },
          { label:"Devis créés",           val:data?.quotesStats?.total || 0,      icon:<FileText size={18} aria-hidden="true" />, color:"#33508f" },
          { label:"Devis acceptés",        val:data?.quotesStats?.accepte || 0,    icon:<CheckCircle2 size={18} aria-hidden="true" />, color:"#059669" },
          { label:"Commandes",             val:data?.bookings?.total || 0,         icon:<Package size={18} aria-hidden="true" />, color:"#f59e0b" },
          { label:"Véhicules en ligne",    val:data?.vehicles?.available || 0,     icon:<Car size={18} aria-hidden="true" />, color:"#0891b2" },
        ].map((k) => (
          <div key={k.label} className={styles.analyticKpi}>
            <span className={styles.analyticIcon}><Ico e={k.icon} /></span>
            <span className={styles.analyticVal} style={{ color:k.color }}>{k.val}</span>
            <span className={styles.analyticLabel}>{k.label}</span>
          </div>
        ))}
      </div>

      {/* Leads par pays */}
      <h3 className={styles.analyticsSubTitle}>Répartition par pays</h3>
      <div className={styles.countryList}>
        {Object.entries(data?.leadsByCountry || {}).length === 0 ? (
          <p className={styles.emptyHint}>Aucun lead enregistré</p>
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
      <h3 className={styles.analyticsSubTitle}>Leads — 6 derniers mois</h3>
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
        <Link to="/stats" className={styles.btnSecondary}>Voir les statistiques complètes →</Link>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SECTION: FOUNDING PARTNER ONBOARDING
// ══════════════════════════════════════════════════════════════════════════════
function OnboardingSection({ token }) {
  const offre = useOffrePartenaire();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // Aucun dossier (404 notStarted) : on ne montre pas un faux « Brouillon »
  // avec six étapes, mais une invitation à candidater (2026-12-10).
  const [sansDossier, setSansDossier] = useState(false);

  useEffect(() => {
    setError(false);
    fetch("/api/partner-onboarding/my", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => { if (r.status === 404) setSansDossier(true); return r.ok ? r.json() : null; })
      .then((d) => { if (d?.onboarding) setData(d.onboarding); else if (d) setSansDossier(true); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [token]);

  const STATUS_INFO = {
    brouillon:     { label: "Brouillon",               color: "#64748b", bg: "#f8fafc", icon:<FilePen size={18} aria-hidden="true" /> },
    soumis:        { label: "Soumis — En attente",     color: "#3b82f6", bg: "#eff6ff", icon: <Hourglass size={18} aria-hidden="true" /> },
    en_review:     { label: "En cours de revue",       color: "#f59e0b", bg: "#fffbeb", icon:<Search size={18} aria-hidden="true" /> },
    info_demandee: { label: "Infos requises",           color: "#f97316", bg: "#fff7ed", icon:<AlertTriangle size={18} aria-hidden="true" /> },
    loi_envoyee:   { label: "LOI à signer",            color: "#33508f", bg: "#f4f6fb", icon:<PenLine size={18} aria-hidden="true" /> },
    loi_signee:    { label: "LOI signée",              color: "#0891b2", bg: "#ecfeff", icon:<CheckCircle2 size={18} aria-hidden="true" /> },
    accord_envoye: { label: "Accord à signer",         color: "#33508f", bg: "#f4f6fb", icon:<ScrollText size={18} aria-hidden="true" /> },
    accord_signe:  { label: "Accord signé — Actif",   color: "#059669", bg: "#ecfdf5", icon:<Crown size={18} aria-hidden="true" /> },
    actif:         { label: "Partenaire Fondateur",    color: "#059669", bg: "#ecfdf5", icon:<Crown size={18} aria-hidden="true" /> },
    rejete:        { label: "Rejeté",                  color: "#dc2626", bg: "#fef2f2", icon:<XCircle size={18} aria-hidden="true" /> },
  };

  const STEPS = [
    { label: "Type & Infos",   done: (d) => !!d?.companyInfo?.legalName },
    { label: "Documents",      done: (d) => !!(d?.legalDocs?.businessRegistration || d?.legalDocs?.businessLicense) },
    { label: "Vérification",   done: (d) => d?.businessVerification?.brands?.length > 0 },
    // Sans dossier (statut absent), rien n'est soumis : l'étape restait cochée.
    { label: "Soumis",         done: (d) => !!d?.status && !["brouillon", "info_demandee"].includes(d.status) },
    { label: "LOI signée",     done: (d) => ["loi_signee", "accord_envoye", "accord_signe", "actif"].includes(d?.status) },
    { label: "Accord signé",   done: (d) => ["accord_signe", "actif"].includes(d?.status) },
  ];

  const status = data?.status || "brouillon";
  const si = STATUS_INFO[status] || STATUS_INFO.brouillon;
  const completion = data?.completionPercent || 0;
  const needsAction = ["loi_envoyee", "accord_envoye", "info_demandee"].includes(status);

  if (loading) return <div className={styles.loader}>Chargement…</div>;
  if (error) return <div className={styles.emptyHint}>Impossible de charger votre dossier de l'Offre Partenaire Fondateur. Vérifiez votre connexion et réessayez.</div>;
  if (sansDossier && !data) {
    return (
      <div className={styles.section}>
        <h2 style={{ fontSize:"1.3rem", fontWeight:700, margin:"0 0 .5rem", color:"#1e293b" }}>
          <Crown size={18} aria-hidden="true" /> Programme partenaire fondateur
        </h2>
        <p style={{ color:"#475569", margin:"0 0 1rem", lineHeight:1.6 }}>
          Vous ne participez pas à l'Offre Partenaire Fondateur. Votre Espace Gratuit vous donne déjà accès à la publication et au tableau de bord.
        </p>
        {offre.ouverte
          ? <Link to="/partner-onboarding" className={styles.btnPrimary}>Découvrir l'Offre Partenaire Fondateur →</Link>
          : <p style={{ color:"#475569", margin:0 }}>L'Offre Partenaire Fondateur est terminée. L'Espace Pro reste accessible sur abonnement : <Link to="/plans">voir les formules</Link>.</p>}
      </div>
    );
  }

  return (
    <div className={styles.section}>
      {/* ── Header ── */}
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:"1.5rem", flexWrap:"wrap", gap:"1rem" }}>
        <div>
          <h2 style={{ fontSize:"1.3rem", fontWeight:700, margin:"0 0 .25rem", color:"#1e293b" }}>
            <Crown size={18} aria-hidden="true" /> Offre Partenaire Fondateur
          </h2>
          <p style={{ color:"#64748b", fontSize:".88rem", margin:0 }}>
            Gérez votre candidature et suivez l'avancement de votre onboarding fondateur.
          </p>
        </div>
        <button
          onClick={() => navigate("/partner-onboarding")}
          style={{
            padding:".65rem 1.25rem", background: needsAction ? "#1e3a6e" : "#1a7a8a",
            color:"white", border:"none", borderRadius:"10px", fontSize:".88rem",
            fontWeight:600, cursor:"pointer", display:"flex", alignItems:"center", gap:".5rem",
          }}
        >
          {needsAction ? "Action requise" : "Gérer mon dossier"} →
        </button>
      </div>

      {/* ── Status + Progress ── */}
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"1rem", marginBottom:"1.5rem" }}>
        {/* Status card */}
        <div style={{ background: si.bg, border:`1.5px solid ${si.color}20`, borderRadius:14, padding:"1.25rem" }}>
          <div style={{ display:"flex", alignItems:"center", gap:".75rem", marginBottom:".75rem" }}>
            <span style={{ display:"inline-flex", color:si.color }}><Ico e={si.icon} /></span>
            <div>
              <div style={{ fontSize:".72rem", fontWeight:700, textTransform:"uppercase", letterSpacing:".08em", color:si.color }}>
                STATUT DOSSIER
              </div>
              <div style={{ fontSize:"1rem", fontWeight:700, color:"#1e293b" }}>{si.label}</div>
            </div>
          </div>
          {data?.referenceNumber && (
            <div style={{ fontSize:".75rem", color:"#64748b", fontFamily:"monospace" }}>
              Réf. {data.referenceNumber}
            </div>
          )}
          {status === "info_demandee" && data?.adminReview?.infoRequested && (
            <div style={{ marginTop:".75rem", fontSize:".78rem", color:"#92400e", background:"#fef3c7", padding:".5rem .75rem", borderRadius:8 }}>
              <strong>Info requise :</strong> {data.adminReview.infoRequested}
            </div>
          )}
        </div>

        {/* Progress card */}
        <div style={{ background:"white", border:"1px solid #e2e8f0", borderRadius:14, padding:"1.25rem" }}>
          <div style={{ fontSize:".72rem", fontWeight:700, textTransform:"uppercase", letterSpacing:".08em", color:"#64748b", marginBottom:".75rem" }}>
            COMPLÉTION DU DOSSIER
          </div>
          <div style={{ fontSize:"2.2rem", fontWeight:800, color:"#1a7a8a", marginBottom:".5rem" }}>
            {completion}%
          </div>
          <div style={{ height:10, background:"#e2e8f0", borderRadius:999, overflow:"hidden" }}>
            <div style={{ height:"100%", width:`${completion}%`, background:"linear-gradient(90deg, #f5a623, #fcd34d)", borderRadius:999, transition:"width .5s ease" }} />
          </div>
        </div>
      </div>

      {/* ── Steps progression ── */}
      <div style={{ background:"white", border:"1px solid #e2e8f0", borderRadius:14, padding:"1.25rem", marginBottom:"1.5rem" }}>
        <div style={{ fontSize:".72rem", fontWeight:700, textTransform:"uppercase", letterSpacing:".08em", color:"#64748b", marginBottom:"1rem" }}>
          ÉTAPES D'ONBOARDING
        </div>
        <div style={{ display:"flex", gap:0, position:"relative" }}>
          {STEPS.map((step, i) => {
            const done = step.done(data);
            return (
              <div key={i} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:".4rem", position:"relative" }}>
                {i < STEPS.length - 1 && (
                  <div style={{ position:"absolute", top:14, left:"50%", width:"100%", height:2, background: done ? "#1a7a8a" : "#e2e8f0", zIndex:0 }} />
                )}
                <div style={{
                  width:28, height:28, borderRadius:"50%", display:"flex", alignItems:"center", justifyContent:"center",
                  background: done ? "#1a7a8a" : "#f1f5f9", color: done ? "white" : "#94a3b8",
                  fontSize:".75rem", fontWeight:700, zIndex:1, border: done ? "none" : "2px solid #e2e8f0",
                  position:"relative",
                }}>
                  {done ? "✓" : i + 1}
                </div>
                <span style={{ fontSize:".65rem", color: done ? "#1a7a8a" : "#94a3b8", textAlign:"center", fontWeight: done ? 600 : 400 }}>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Commissions fondateur ── */}
      {["accord_signe", "actif"].includes(status) ? (
        <div style={{ background:"linear-gradient(135deg, #0d2137, #0f3460)", color:"white", borderRadius:14, padding:"1.5rem" }}>
          <div style={{ fontSize:".72rem", fontWeight:700, textTransform:"uppercase", letterSpacing:".08em", color:"#f5a623", marginBottom:".75rem" }}>
            VOS CONDITIONS FOUNDING PARTNER — VERROUILLÉES
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:"1rem" }}>
            {[
              { label: "Abonnement", val: "GRATUIT", sub: "12 mois" },
              { label: "Commission Location", val: `${data?.commissions?.location || 10}%`, sub: "grille standard" },
              { label: "Commission Vente", val: `${data?.commissions?.vente || 2}%`, sub: "grille standard" },
              { label: "Badge", val: "Fondateur", sub: "Exclusif" },
            ].map((item, i) => (
              <div key={i} style={{ textAlign:"center" }}>
                <div style={{ fontSize:"1.2rem", fontWeight:800, color: i === 0 ? "#4ade80" : i === 3 ? "#f5a623" : "#67e8f9" }}>
                  {item.val}
                </div>
                <div style={{ fontSize:".7rem", color:"rgba(255,255,255,.6)", marginTop:".15rem" }}>{item.label}</div>
                <div style={{ fontSize:".65rem", color:"rgba(255,255,255,.4)" }}>{item.sub}</div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ background:"#f0f9ff", border:"1.5px solid #bae6fd", borderRadius:14, padding:"1.25rem" }}>
          <div style={{ fontSize:".72rem", fontWeight:700, textTransform:"uppercase", letterSpacing:".08em", color:"#0369a1", marginBottom:".75rem" }}>
            CONDITIONS FOUNDING PARTNER (APRÈS SIGNATURE)
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:"1rem" }}>
            {[
              { label: "Abonnement", val: "12 mois", sub: "GRATUIT" },
              { label: "Location", val: "10%", sub: "grille standard" },
              { label: "Vente", val: "2%", sub: "grille standard" },
              { label: "Badge", val: <Crown size={26} aria-hidden="true" />, sub: "Partenaire Fondateur" },
            ].map((item, i) => (
              <div key={i} style={{ textAlign:"center" }}>
                <div style={{ fontSize:"1.4rem", fontWeight:800, color:"#0369a1" }}>{item.val}</div>
                <div style={{ fontSize:".7rem", color:"#0369a1", fontWeight:600 }}>{item.label}</div>
                <div style={{ fontSize:".65rem", color:"#64748b" }}>{item.sub}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── CTA Documents à signer ── */}
      {["loi_envoyee", "accord_envoye"].includes(status) && (
        <div style={{
          marginTop:"1.5rem", padding:"1.25rem", borderRadius:14,
          background: "linear-gradient(135deg, #1e3a6e, #0f1b3f)", color:"white",
          display:"flex", alignItems:"center", justifyContent:"space-between", gap:"1rem", flexWrap:"wrap",
        }}>
          <div>
            <strong style={{ fontSize:"1rem" }}>
              {status === "loi_envoyee" ? "Votre LOI est prête à signer !" : "L'Accord de Partenariat est prêt !"}
            </strong>
            <p style={{ fontSize:".85rem", opacity:.85, margin:".25rem 0 0" }}>
              {status === "loi_envoyee"
                ? "Signez votre Lettre d'Intention pour avancer vers l'accord de partenariat fondateur."
                : "Signez votre Accord de Partenariat pour activer votre statut Partenaire Fondateur et vos avantages."}
            </p>
          </div>
          <button
            onClick={() => navigate("/partner-onboarding")}
            style={{ padding:".7rem 1.4rem", background:"white", color:"#1e3a6e", border:"none", borderRadius:10, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap", fontSize:".88rem" }}
          >
            <PenLine size={18} aria-hidden="true" /> Signer maintenant →
          </button>
        </div>
      )}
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

  const renderSection = () => {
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

  const activeLabel = NAV_ITEMS.find((n) => n?.id === activeSection)?.label || "Accueil";

  return (
    <div className={styles.pms}>
      {/* ── Sidebar ── */}
      <aside className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarLogo}>
            <span className={styles.sidebarLogoIcon}><Handshake size={18} aria-hidden="true" /></span>
            <span className={styles.sidebarLogoText}>Outils avancés</span>
          </div>
          <button className={styles.sidebarClose} onClick={() => setSidebarOpen(false)}>✕</button>
        </div>

        {/* Infos partenaire */}
        <div className={styles.sidebarUser}>
          <div className={styles.sidebarAvatar}>{user?.firstName?.[0]}{user?.lastName?.[0]}</div>
          <div className={styles.sidebarUserInfo}>
            <span className={styles.sidebarUserName}>{user?.firstName} {user?.lastName}</span>
            <span className={styles.sidebarUserRole}>Partenaire VIT AUTO</span>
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
                  <span className={styles.navLabel}>{item.label}</span>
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
                <span className={styles.navLabel}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <Link to={`/showroom/${user?._id || user?.id || ""}`} className={styles.sidebarFooterLink}><Eye size={18} aria-hidden="true" /> Mon showroom public</Link>
          <Link to="/" className={styles.sidebarFooterLink}>← Retour au site</Link>
        </div>
      </aside>

      {/* ── Overlay mobile ── */}
      {sidebarOpen && <div className={styles.sidebarOverlay} onClick={() => setSidebarOpen(false)} />}

      {/* ── Contenu principal ── */}
      <main className={styles.main}>
        {/* Top bar mobile */}
        <div className={styles.topBar}>
          <button className={styles.menuBtn} onClick={() => setSidebarOpen(true)} aria-label="Ouvrir le menu"><Menu size={22} aria-hidden="true" /></button>
          <span className={styles.topBarTitle}>{activeLabel}</span>
          <div className={styles.topBarRight}>
            {businesses.length > 1 && (
              <select
                value={businessId}
                onChange={(e) => setBusinessId(e.target.value)}
                title="Filtrer par entreprise"
                style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: ".82rem", marginRight: 8 }}
              >
                <option value="">Toutes les entités</option>
                {businesses.map((b) => (
                  <option key={b._id} value={b._id}>{b.companyName}</option>
                ))}
              </select>
            )}
            <Link to="/vendor/publish" className={styles.topBarAction}>+ Véhicule</Link>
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
