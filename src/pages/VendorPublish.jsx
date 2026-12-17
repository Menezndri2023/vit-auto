import { useState, useMemo, useEffect, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import PriceTag from "../components/PriceTag/PriceTag";
import { useVehicles } from "../context/VehicleContext";
import { useToast } from "../context/ToastContext";
import { PAYMENTS_ENABLED_FALLBACK, PAYMENTS_DISABLED_NOTICE } from "../config/featureFlags";
import { achatsNumeriquesPermis } from "../utils/achatsNumeriques";
import { Car, Globe, PackageOpen, CheckCircle2, Hourglass, XCircle, Wallet, Search, AlertTriangle, Lightbulb, Megaphone, Eye, Trash2, Zap, FilePen, Tag, Play, Archive, History, Award } from "lucide-react";
import { ListingForm } from "./ImporterDashboard";
import styles from "./VendorPublish.module.css";

// Montants véhicule/réservation stockés en USD (server/models/ExchangeRate.js) :
// ils s'affichent comme partout ailleurs — dirham par défaut, prix saisi par le
// partenaire tel quel (PriceTag). Jusqu'au 2026-12-02 ils sortaient en « USD »
// bruts (« 0 USD » de revenus, « 45 USD / jour »).
const fmtIE = (p, c = "EUR") => p ? `${Number(p).toLocaleString("fr-FR")} ${c}` : "—";

const fmtDate = (d) => d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) : "—";

// ── Constantes ────────────────────────────────────────────────────────────────

const STATUS_CFG = {
  approved: { label: "Publié",      color: "#10b981", bg: "#ecfdf5", dot: "#10b981" },
  pending:  { label: "En attente",  color: "#f59e0b", bg: "#fffbeb", dot: "#f59e0b" },
  rejected: { label: "Rejeté",      color: "#ef4444", bg: "#fef2f2", dot: "#ef4444" },
  draft:    { label: "Brouillon",   color: "#64748b", bg: "#f1f5f9", dot: "#64748b" },
  sold:     { label: "Vendu",       color: "#1e3a6e", bg: "#eef1f8", dot: "#1e3a6e" },
  archived: { label: "Archivé",     color: "#94a3b8", bg: "#f8fafc", dot: "#94a3b8" },
};

const TYPE_CFG = {
  location:  { label: "Location",  color: "#1e3a6e", bg: "rgba(30, 58, 110,.10)" },
  vente:     { label: "Vente",     color: "#ff4d2d", bg: "rgba(255,77,45,.10)"  },
  chauffeur: { label: "Chauffeur", color: "#0ea5e9", bg: "rgba(14,165,233,.10)" },
};

const IE_STATUS_CFG = {
  draft:    { label: "Brouillon",  color: "#94a3b8", bg: "#f8fafc" },
  pending:  { label: "En attente", color: "#f59e0b", bg: "#fffbeb" },
  approved: { label: "Publiée",    color: "#10b981", bg: "#ecfdf5" },
  rejected: { label: "Refusée",    color: "#ef4444", bg: "#fef2f2" },
  sold:     { label: "Vendue",     color: "#1e3a6e", bg: "#f0f4ff" },
  archived: { label: "Archivée",   color: "#64748b", bg: "#f8fafc" },
};

const PROFILE_STATUS = {
  none:      { label: "Non soumis",  color: "#94a3b8", bg: "#f8fafc", icon: "⬜" },
  pending:   { label: "En examen",   color: "#f59e0b", bg: "#fffbeb", icon: "⏳" },
  verified:  { label: "Vérifié",     color: "#10b981", bg: "#ecfdf5", icon: "✅" },
  rejected:  { label: "Refusé",      color: "#ef4444", bg: "#fef2f2", icon: "❌" },
  suspended: { label: "Suspendu",    color: "#ef4444", bg: "#fef2f2", icon: "🚫" },
};

const FILTER_TABS = [
  { key: "all",      label: "Toutes"      },
  { key: "approved", label: "Publiées"    },
  { key: "pending",  label: "En attente"  },
  { key: "rejected", label: "Rejetées"    },
  { key: "draft",    label: "Brouillons"  },
  { key: "sold",     label: "Vendues"     },
  { key: "archived", label: "Archivées"   },
];

// ── Utilitaires ───────────────────────────────────────────────────────────────

function vehicleStats(vehicleId, partnerBookings) {
  const bks = partnerBookings.filter((b) => String(b.vehicleId) === String(vehicleId));
  const completed = bks.filter((b) => b.status === "completed");
  const revenue   = completed.reduce((s, b) => s + (Number(b.partnerPayout) || 0), 0);
  return { bookings: bks.length, completed: completed.length, revenue };
}

const ScoreBar = ({ score }) => {
  const color = score >= 65 ? "#10b981" : score >= 40 ? "#f59e0b" : "#ef4444";
  return (
    <div className={styles.scoreWrap}>
      <div className={styles.scoreTrack}>
        <div style={{ width: `${score}%`, background: color, height: "100%", borderRadius: 99 }} />
      </div>
      <span style={{ color, fontSize: ".70rem", fontWeight: 800 }}>{score}/100</span>
    </div>
  );
};

// ── Carte véhicule standard ───────────────────────────────────────────────────
const VehicleCard = ({ v, bookings, onDelete, onBoost, onLifecycle, paymentsOpen }) => {
  const { fmtUSD: fmt } = useCurrency();
  const [showHistory, setShowHistory] = useState(false);
  const st   = STATUS_CFG[v.status]   || STATUS_CFG.pending;
  const tp   = TYPE_CFG[v.type]       || TYPE_CFG.location;
  const vst  = vehicleStats(v.id || v._id, bookings);
  const hasScore = v.validationScore != null && v.status !== "approved";
  const isLive = ["approved", "pending", "rejected"].includes(v.status);

  return (
    <div className={styles.card}>
      <div className={styles.cardThumb}>
        {v.image
          ? <img src={v.image} alt={v.name} loading="lazy" decoding="async" />
          : <span className={styles.cardThumbFallback}><Car size={40} aria-hidden="true" /></span>
        }
        <span className={styles.statusDot} style={{ background: st.dot }} title={st.label} />
      </div>
      <div className={styles.cardBody}>
        <div className={styles.cardTop}>
          <div className={styles.cardNameRow}>
            <span className={styles.cardName}>{v.name || v.title || "Véhicule"}</span>
            <span className={styles.typeBadge} style={{ color: tp.color, background: tp.bg }}>{tp.label}</span>
            <span className={styles.statusBadge} style={{ color: st.color, background: st.bg }}>{st.label}</span>
          </div>
          <p className={styles.cardMeta}>
            {v.type === "location"
              ? <PriceTag amountUSD={v.pricePerDay || 0} enteredAmount={v.pricePerDayEntered} enteredCurrency={v.priceEntryCurrency} pinnedCurrency={v.currency} devisePrix={v.prixDevise} suffix=" / jour" />
              : <PriceTag amountUSD={v.priceForSale || 0} enteredAmount={v.priceForSaleEntered} enteredCurrency={v.priceEntryCurrency} pinnedCurrency={v.currency} devisePrix={v.prixDevise} />}
            {v.ville ? ` · ${v.ville}` : ""}
            {v.year  ? ` · ${v.year}`  : ""}
          </p>
        </div>
        {hasScore && <ScoreBar score={v.validationScore} />}
        {v.validationErrors?.length > 0 && v.status !== "approved" && (
          <div className={styles.errorsBox}>
            {v.validationErrors.slice(0, 3).map((e, i) => (
              <span key={i} className={styles.errorTag}><XCircle size={12} aria-hidden="true" /> {e}</span>
            ))}
          </div>
        )}
        <div className={styles.miniStats}>
          <div className={styles.miniStat}><span className={styles.miniVal}>{vst.bookings}</span><span className={styles.miniLbl}>Réservations</span></div>
          <div className={styles.miniStatDivider} />
          <div className={styles.miniStat}><span className={styles.miniVal}>{vst.completed}</span><span className={styles.miniLbl}>Terminées</span></div>
          <div className={styles.miniStatDivider} />
          <div className={styles.miniStat}><span className={styles.miniVal} style={{ color: "#10b981" }}>{fmt(vst.revenue)}</span><span className={styles.miniLbl}>Revenus</span></div>
        </div>
        <div className={styles.cardActions}>
          {/* Actif même paiements fermés : la demande ne prélève rien, elle
              part au support qui l'active (voir purchaseBoost). */}
          {v.status === "approved" && onBoost && (
            <button
              className={styles.boostBtn}
              onClick={() => onBoost(v)}
              title={!paymentsOpen ? PAYMENTS_DISABLED_NOTICE : undefined}
            >
              <Zap size={14} aria-hidden="true" /> Booster
            </button>
          )}
          {v.status === "rejected" && (
            <span className={styles.rejectTip}>Corrigez votre annonce et soumettez à nouveau</span>
          )}
          {isLive && (
            <button className={styles.deleteBtn} style={{ background: "#f1f5f9", color: "#475569" }} onClick={() => onLifecycle(v, "draft")}><FilePen size={14} aria-hidden="true" /> Brouillon</button>
          )}
          {isLive && (
            <button className={styles.deleteBtn} style={{ background: "#eef1f8", color: "#1e3a6e" }} onClick={() => onLifecycle(v, "sold")}><Tag size={14} aria-hidden="true" /> Marquer vendu</button>
          )}
          {["draft", "archived"].includes(v.status) && (
            <button className={styles.deleteBtn} style={{ background: "#ecfdf5", color: "#10b981" }} onClick={() => onLifecycle(v, "pending")}><Play size={14} aria-hidden="true" /> Remettre en vente</button>
          )}
          {v.status === "draft" && (
            <button className={styles.deleteBtn} style={{ background: "#f8fafc", color: "#94a3b8" }} onClick={() => onLifecycle(v, "archived")}><Archive size={14} aria-hidden="true" /> Archiver</button>
          )}
          {v.statusHistory?.length > 0 && (
            <button className={styles.deleteBtn} style={{ background: "none", color: "#94a3b8" }} onClick={() => setShowHistory((s) => !s)}>
              <History size={14} aria-hidden="true" /> Historique
            </button>
          )}
          <button className={styles.deleteBtn} onClick={() => onDelete(v)}><Trash2 size={14} aria-hidden="true" /> Supprimer</button>
        </div>
        {showHistory && (
          <div style={{ marginTop: 8, borderTop: "1px solid #f1f5f9", paddingTop: 8, fontSize: ".76rem", color: "#64748b" }}>
            {v.statusHistory.slice().reverse().map((h, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
                <span>{STATUS_CFG[h.status]?.label || h.status}</span>
                <span>{new Date(h.changedAt).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ── Modal boost ───────────────────────────────────────────────────────────────
// 4 paliers de mise en avant configurables admin (PricingConfig.boosts, voir
// pricingEngine.getBoostPrice) — POST /api/subscriptions/boost {vehicleId, tier},
// activé après confirmation admin du paiement (subscriptionController.js).
const BOOST_TIERS = [
  { tier: "24h",           label: "Flash 24 h",       days: "1 jour",   color: "#f59e0b" },
  { tier: "7d",             label: "Semaine",          days: "7 jours",  color: "#0ea5e9" },
  { tier: "30d",            label: "Mise en avant",    days: "30 jours", color: "#ff4d2d" },
  { tier: "international",  label: "Internationale",   days: "30 jours", color: "#33508f" },
];

const BoostModal = ({ vehicle, token, onClose, onBoosted }) => {
  const { fmtUSD } = useCurrency();
  const [prices, setPrices] = useState({});
  const [selected, setSelected] = useState("30d");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    fetch("/api/pricing/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.boosts) setPrices(d.boosts); })
      .catch(() => {});
  }, []);

  const handleBoost = async () => {
    const vehicleId = vehicle?.id || vehicle?._id;
    if (!vehicleId) return;
    setSubmitting(true);
    setErr(null);
    try {
      const res = await fetch("/api/subscriptions/boost", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ vehicleId, tier: selected }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { setErr(data?.message || "Erreur lors de la demande de mise en avant."); return; }
      onBoosted?.(data.message);
      onClose();
    } catch {
      setErr("Erreur réseau — réessayez.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.boostModal} onClick={(e) => e.stopPropagation()}>
        <button className={styles.modalClose} onClick={onClose}>✕</button>
        <h2 className={styles.boostTitle}><Zap size={20} aria-hidden="true" /> Booster mon annonce</h2>
        <p className={styles.boostSub}>Multipliez la visibilité de <strong>{vehicle?.name}</strong> et recevez plus de réservations.</p>
        <div className={styles.boostPacksGrid}>
          {BOOST_TIERS.map((b) => (
            <div
              key={b.tier}
              className={styles.boostPack}
              style={{ borderColor: b.color + (selected === b.tier ? "" : "44"), cursor: "pointer", outline: selected === b.tier ? `2px solid ${b.color}` : "none" }}
              onClick={() => setSelected(b.tier)}
            >
              <div className={styles.boostPackName} style={{ color: b.color }}>{b.label}</div>
              <div className={styles.boostPackPrice}>{prices[b.tier] != null ? fmtUSD(prices[b.tier]) : "…"}</div>
              <div className={styles.boostPackDays}>{b.days}</div>
              <ul className={styles.boostPackFeatures}>
                <li><span style={{ color: b.color }}>✓</span> Badge Sponsorisé</li>
                <li><span style={{ color: b.color }}>✓</span> Priorité dans le catalogue</li>
                {b.tier === "international" && <li><span style={{ color: b.color }}>✓</span> Visibilité multi-pays</li>}
              </ul>
            </div>
          ))}
        </div>
        {err && <p style={{ color: "#ef4444", fontSize: ".85rem", margin: "12px 0 0" }}>{err}</p>}
        <button
          className={styles.boostPackBtn}
          style={{ background: BOOST_TIERS.find((b) => b.tier === selected)?.color, opacity: submitting ? 0.7 : 1, cursor: submitting ? "not-allowed" : "pointer", marginTop: 12 }}
          onClick={handleBoost}
          disabled={submitting}
        >
          {submitting ? "Envoi…" : "Demander la mise en avant →"}
        </button>
        <p style={{ fontSize: ".72rem", color: "#94a3b8", margin: "8px 0 0" }}>
          Activée après confirmation du paiement par notre équipe.
        </p>
      </div>
    </div>
  );
};

// Formulaire d'annonce Import/Export : celui de l'espace exportateur
// (ImporterDashboard.ListingForm), fiche complète comprise — un seul
// formulaire à maintenir au lieu de deux qui divergeaient (13/12/2026).


// ═════════════════════════════════════════════════════════════════════════════
// PAGE PRINCIPALE
// ═════════════════════════════════════════════════════════════════════════════
const VendorPublish = () => {
  const { fmtUSD: fmt } = useCurrency();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, token } = useAuth();
  const { partnerVehicles, partnerBookings, loadPartnerVehicles } = useVehicles();
  const { success: toastOk, error: toastErr } = useToast();

  // ── Onglet principal : "vehicles" | "import-export"
  const [mainTab, setMainTab] = useState(
    searchParams.get("tab") === "import-export" ? "import-export" : "vehicles"
  );

  // ── Véhicules classiques
  const [filter, setFilter]         = useState("all");
  const [search, setSearch]         = useState("");
  const [boostVehicle, setBoost]    = useState(null);
  // Ouverture des paiements — décidée par le serveur (PAYMENTS_ENABLED), lue
  // dans la config publique ; fermée tant que la réponse n'est pas là.
  const [paymentsOpen, setPaymentsOpen] = useState(PAYMENTS_ENABLED_FALLBACK);
  useEffect(() => {
    fetch("/api/pricing/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setPaymentsOpen(d.paymentsEnabled ?? PAYMENTS_ENABLED_FALLBACK); })
      .catch(() => {});
  }, []);
  const [deleteVehicle, setDelete]  = useState(null);
  const [deleting, setDeleting]     = useState(false);

  // ── Import/Export listings
  const [ieListings, setIeListings]    = useState([]);
  const [ieProfile, setIeProfile]      = useState(null);
  const [ieLoading, setIeLoading]      = useState(false);
  const [showIeForm, setShowIeForm]    = useState(false);
  const [ieToast, setIeToast]          = useState(null);

  const showIeMsg = (msg, type = "success") => { setIeToast({ msg, type }); setTimeout(() => setIeToast(null), 3500); };

  const loadIeData = useCallback(async () => {
    if (!token) return;
    setIeLoading(true);
    try {
      const [pRes, lRes] = await Promise.all([
        fetch("/api/import-export/importer-profile", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/import-export/listings/mine",    { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (pRes.ok) { const d = await pRes.json(); setIeProfile(d.profile); }
      if (lRes.ok) { const d = await lRes.json(); setIeListings(d.listings || []); }
    } catch { /* ignoré volontairement */ }
    setIeLoading(false);
  }, [token]);

  useEffect(() => {
    if (mainTab === "import-export") loadIeData();
  }, [mainTab, loadIeData]);

  const deleteIeListing = async (id) => {
    if (!confirm("Supprimer cette annonce ?")) return;
    await fetch(`/api/import-export/listings/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    showIeMsg("Annonce supprimée.");
    loadIeData();
  };

  // ── Stats véhicules
  const published     = partnerVehicles.filter((v) => v.status === "approved").length;
  const pending       = partnerVehicles.filter((v) => v.status === "pending").length;
  const rejected      = partnerVehicles.filter((v) => v.status === "rejected").length;
  const totalRevenue  = useMemo(() =>
    (partnerBookings || []).filter((b) => b.status === "completed")
      .reduce((s, b) => s + (Number(b.partnerPayout) || 0), 0),
    [partnerBookings]
  );

  const filtered = useMemo(() => {
    let list = partnerVehicles;
    if (filter !== "all") list = list.filter((v) => v.status === filter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((v) =>
        (v.name || v.title || "").toLowerCase().includes(q) ||
        (v.ville || "").toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => (b.createdAt || 0) > (a.createdAt || 0) ? 1 : -1);
  }, [partnerVehicles, filter, search]);

  const confirmDelete = async () => {
    if (!deleteVehicle) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/vehicles/${deleteVehicle.id || deleteVehicle._id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) { toastOk("Annonce supprimée."); loadPartnerVehicles?.(); }
      else { toastErr("Impossible de supprimer cette annonce."); }
    } catch { toastErr("Erreur réseau — réessayez."); }
    finally { setDeleting(false); setDelete(null); }
  };

  // Brouillon/vendu/archivé/remise en vente — alternative à la suppression
  // définitive, qui casse l'historique des réservations liées à l'annonce.
  const handleLifecycle = async (vehicle, status) => {
    const id = vehicle.id || vehicle._id;
    try {
      const res = await fetch(`/api/vehicles/${id}/lifecycle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) { toastOk("Statut mis à jour."); loadPartnerVehicles?.(); }
      else { toastErr(d.message || "Erreur lors de la mise à jour."); }
    } catch { toastErr("Erreur réseau — réessayez."); }
  };

  const hasBadge   = !!ieProfile?.badgeLevel && ieProfile.badgeLevel !== "none";
  const isVerified = ieProfile?.status === "verified";

  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className={styles.page}>

      {/* ── En-tête ── */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Gestion des publications</h1>
          <p className={styles.sub}>Gérez, boostez et suivez vos annonces — véhicules & import/export.</p>
        </div>
        <div className={styles.headerActions}>
          {mainTab === "vehicles" && (
            <>
              <Link to="/partner-fleet-import" className={styles.importBtn}>
                <PackageOpen size={16} aria-hidden="true" /> Importer ma flotte
              </Link>
              <button className={styles.newBtn} onClick={() => navigate("/vendor")}>+ Nouvelle annonce</button>
            </>
          )}
          {mainTab === "import-export" && isVerified && (
            <button className={styles.newBtn} onClick={() => setShowIeForm(true)}><Globe size={16} aria-hidden="true" /> Nouvelle annonce IE</button>
          )}
        </div>
      </div>

      {/* ── Onglets principaux ── */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, borderBottom: "2px solid #f1f5f9" }}>
        {[
          { key: "vehicles",      Icone: Car, label: "Véhicules" },
          { key: "import-export", Icone: Globe, label: "Import / Export" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setMainTab(t.key)}
            style={{
              display: "inline-flex", alignItems: "center", gap: 7,
              padding: "10px 22px", border: "none", background: "none", cursor: "pointer",
              fontWeight: 700, fontSize: ".92rem",
              color: mainTab === t.key ? "#ff4d2d" : "#64748b",
              borderBottom: mainTab === t.key ? "2.5px solid #ff4d2d" : "2.5px solid transparent",
              marginBottom: -2, transition: "all .2s",
            }}
          >
            <t.Icone size={17} aria-hidden="true" /> {t.label}
            {t.key === "import-export" && ieListings.length > 0 && (
              <span style={{ marginLeft: 6, background: "#ff4d2d", color: "#fff", borderRadius: 99, padding: "1px 7px", fontSize: ".72rem" }}>
                {ieListings.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          ONGLET VÉHICULES
      ══════════════════════════════════════════════════════════════════════ */}
      {mainTab === "vehicles" && (
        <>
          {/* KPI */}
          <div className={styles.kpiRow}>
            <div className={styles.kpiCard}><span className={styles.kpiIcon}><PackageOpen size={20} aria-hidden="true" /></span><span className={styles.kpiValue}>{partnerVehicles.length}</span><span className={styles.kpiLabel}>Total annonces</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#10b981" }}><CheckCircle2 size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#10b981" }}>{published}</span><span className={styles.kpiLabel}>Publiées</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#f59e0b" }}><Hourglass size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#f59e0b" }}>{pending}</span><span className={styles.kpiLabel}>En attente</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#ef4444" }}><XCircle size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#ef4444" }}>{rejected}</span><span className={styles.kpiLabel}>Rejetées</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#10b981" }}><Wallet size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#10b981" }}>{fmt(totalRevenue)}</span><span className={styles.kpiLabel}>Revenus générés</span></div>
          </div>

          {/* Toolbar */}
          <div className={styles.toolbar}>
            <div className={styles.filterTabs}>
              {FILTER_TABS.map((t) => {
                const count = t.key === "all" ? partnerVehicles.length : partnerVehicles.filter((v) => v.status === t.key).length;
                return (
                  <button
                    key={t.key}
                    className={`${styles.filterTab} ${filter === t.key ? styles.filterTabActive : ""}`}
                    onClick={() => setFilter(t.key)}
                  >
                    {t.label}
                    {count > 0 && <span className={styles.filterCount}>{count}</span>}
                  </button>
                );
              })}
            </div>
            <div className={styles.searchWrap}>
              <span className={styles.searchIcon}><Search size={16} aria-hidden="true" /></span>
              <input className={styles.searchInput} placeholder="Rechercher par nom ou ville..." value={search} onChange={(e) => setSearch(e.target.value)} />
              {search && <button className={styles.searchClear} onClick={() => setSearch("")}>✕</button>}
            </div>
          </div>

          {rejected > 0 && (
            <div className={styles.rejectAlert}>
              <AlertTriangle size={18} aria-hidden="true" />
              <span>Vous avez <strong>{rejected} annonce{rejected > 1 ? "s" : ""} rejetée{rejected > 1 ? "s" : ""}</strong>.{" "}
                Corrigez les erreurs et publiez depuis{" "}
                <button className={styles.alertLink} onClick={() => navigate("/vendor")}>Nouvelle annonce</button>.
              </span>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}><Car size={48} aria-hidden="true" /></div>
              <h3>{search ? "Aucun résultat" : "Aucune annonce"}</h3>
              <p>{search ? `Aucune annonce ne correspond à "${search}".` : "Publiez votre première annonce pour commencer à recevoir des réservations."}</p>
              {!search && <button className={styles.newBtnSm} onClick={() => navigate("/vendor")}>Créer une annonce</button>}
            </div>
          ) : (
            <div className={styles.cardGrid}>
              {filtered.map((v) => (
                <VehicleCard key={v.id || v._id} v={v} bookings={partnerBookings || []} onDelete={setDelete} onBoost={achatsNumeriquesPermis() ? setBoost : undefined} onLifecycle={handleLifecycle} paymentsOpen={paymentsOpen} />
              ))}
            </div>
          )}

          {partnerVehicles.length > 0 && (
            <div className={styles.tipBox}>
              <span className={styles.tipIcon}><Lightbulb size={18} aria-hidden="true" /></span>
              <div>
                <strong>Conseil :</strong> Les annonces avec 4 photos ou plus et une description détaillée inspirent
                davantage confiance et <strong>reçoivent plus de demandes</strong>.
              </div>
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          ONGLET IMPORT / EXPORT
      ══════════════════════════════════════════════════════════════════════ */}
      {mainTab === "import-export" && (
        <div>
          {ieToast && (
            <div style={{ position: "fixed", top: 20, right: 20, zIndex: 9999, padding: "12px 20px", borderRadius: 12, background: ieToast.type === "error" ? "#ef4444" : "#10b981", color: "#fff", fontWeight: 700, boxShadow: "0 4px 20px rgba(0,0,0,.18)" }}>
              {ieToast.msg}
            </div>
          )}

          {/* Statut de vérification — même règle que la location et la vente
              (2026-12-11) : le profil exportateur est créé automatiquement dès
              que le partenaire peut publier (voir ensureImporterProfile). */}
          {!user?.isFounder && (!ieProfile || ieProfile.status === "none") ? (
            <div style={{ background: "#fffbeb", border: "1.5px solid #f59e0b", borderRadius: 14, padding: "20px 24px", marginBottom: 24, display: "flex", gap: 16, alignItems: "flex-start" }}>
              <span style={{ color: "#f59e0b", flexShrink: 0 }}><AlertTriangle size={28} aria-hidden="true" /></span>
              <div>
                <strong style={{ display: "block", marginBottom: 4 }}>Terminez votre vérification pour publier en export</strong>
                <p style={{ margin: "0 0 12px", color: "#92400e", fontSize: ".88rem" }}>
                  Comme pour la location et la vente : vérifiez votre identité, puis fournissez les documents demandés pour votre métier et votre entité. L'Offre Partenaire Fondateur n'est pas nécessaire.
                </p>
                <Link to="/partner-certification" style={{ display: "inline-block", padding: "9px 20px", background: "#f59e0b", color: "#fff", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  Terminer ma vérification →
                </Link>
              </div>
            </div>
          ) : ieProfile?.status === "pending" ? (
            <div style={{ background: "#fffbeb", border: "1.5px solid #f59e0b", borderRadius: 14, padding: "20px 24px", marginBottom: 24, display: "flex", gap: 16, alignItems: "center" }}>
              <span style={{ color: "#f59e0b", flexShrink: 0 }}><Hourglass size={28} aria-hidden="true" /></span>
              <div>
                <strong>Candidature en cours d'examen</strong>
                <p style={{ margin: "4px 0 0", color: "#92400e", fontSize: ".88rem" }}>Notre équipe examine votre dossier sous 48–72h ouvrables. Vous recevrez une notification.</p>
              </div>
            </div>
          ) : ieProfile?.status === "rejected" ? (
            <div style={{ background: "#fef2f2", border: "1.5px solid #fca5a5", borderRadius: 14, padding: "20px 24px", marginBottom: 24, display: "flex", gap: 16, alignItems: "flex-start" }}>
              <span style={{ color: "#ef4444", flexShrink: 0 }}><XCircle size={28} aria-hidden="true" /></span>
              <div>
                <strong>Candidature refusée</strong>
                {ieProfile.rejectionReason && <p style={{ margin: "4px 0 8px", color: "#7f1d1d", fontSize: ".85rem" }}>Motif : {ieProfile.rejectionReason}</p>}
                <Link to="/vendor/pro?onglet=support" style={{ display: "inline-block", padding: "9px 20px", background: "#ef4444", color: "#fff", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  Contacter le support →
                </Link>
              </div>
            </div>
          ) : ieProfile ? (
            <div style={{ background: "#ecfdf5", border: "1.5px solid #6ee7b7", borderRadius: 14, padding: "18px 24px", marginBottom: 24, display: "flex", gap: 16, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                <span style={{ color: "#10b981", flexShrink: 0 }}><CheckCircle2 size={28} aria-hidden="true" /></span>
                <div>
                  <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>Partenaire Fondateur {hasBadge && <Award size={16} aria-hidden="true" style={{ color: "#d97706" }} />} {hasBadge ? ieProfile.badgeLevel.toUpperCase() : ""}</strong>
                  <p style={{ margin: "2px 0 0", color: "#065f46", fontSize: ".85rem" }}>
                    Publiez vos véhicules à exporter — manuellement ou en masse (fichier/Google Sheet).
                  </p>
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button onClick={() => setShowIeForm(true)} style={{ padding: "9px 20px", background: "#10b981", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, cursor: "pointer" }}>
                  + Nouvelle annonce
                </button>
                <Link to="/partner-fleet-import?type=export" style={{ display: "inline-block", padding: "9px 20px", background: "#1e3a6e", color: "#fff", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  Importer en masse
                </Link>
                <Link to="/importer-dashboard" style={{ display: "inline-block", padding: "9px 20px", border: "1.5px solid #10b981", color: "#10b981", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  Tableau de bord complet →
                </Link>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: 24, color: "#94a3b8" }}>Chargement…</div>
          )}

          {/* KPIs Import/Export */}
          <div className={styles.kpiRow} style={{ marginBottom: 24 }}>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon}><Megaphone size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue}>{ieListings.length}</span>
              <span className={styles.kpiLabel}>Total annonces IE</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon} style={{ color: "#10b981" }}><CheckCircle2 size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue} style={{ color: "#10b981" }}>{ieListings.filter((l) => l.status === "approved").length}</span>
              <span className={styles.kpiLabel}>Publiées</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon} style={{ color: "#f59e0b" }}><Hourglass size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue} style={{ color: "#f59e0b" }}>{ieListings.filter((l) => l.status === "pending").length}</span>
              <span className={styles.kpiLabel}>En attente</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon} style={{ color: "#1e3a6e" }}><Eye size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue} style={{ color: "#1e3a6e" }}>{ieListings.reduce((acc, l) => acc + (l.views || 0), 0)}</span>
              <span className={styles.kpiLabel}>Vues totales</span>
            </div>
          </div>

          {/* Liste annonces IE */}
          {ieLoading ? (
            <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>
              <div className={styles.kpiIcon}><Hourglass size={24} aria-hidden="true" /></div>
              <p>Chargement…</p>
            </div>
          ) : ieListings.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}><Globe size={48} aria-hidden="true" /></div>
              <h3>Aucune annonce import/export</h3>
              <p>{isVerified ? "Publiez votre première annonce import/export." : "Terminez votre vérification partenaire pour publier des annonces."}</p>
              {isVerified && (
                <button className={styles.newBtnSm} onClick={() => setShowIeForm(true)}>Créer une annonce IE</button>
              )}
              {!user?.isFounder && (!ieProfile || ieProfile.status === "none") && (
                <Link to="/partner-certification" className={styles.newBtnSm} style={{ textDecoration: "none" }}>Terminer ma vérification</Link>
              )}
            </div>
          ) : (
            <div className={styles.cardGrid}>
              {ieListings.map((l) => {
                const st = IE_STATUS_CFG[l.status] || IE_STATUS_CFG.pending;
                return (
                  <div key={l._id} className={styles.card}>
                    <div className={styles.cardThumb}>
                      {l.mainPhoto
                        ? <img src={l.mainPhoto} alt={l.title} loading="lazy" decoding="async" />
                        : <span className={styles.cardThumbFallback}><Car size={40} aria-hidden="true" /></span>
                      }
                      <span className={styles.statusDot} style={{ background: st.color }} title={st.label} />
                    </div>
                    <div className={styles.cardBody}>
                      <div className={styles.cardTop}>
                        <div className={styles.cardNameRow}>
                          <span className={styles.cardName}>{l.title}</span>
                          <span className={styles.typeBadge} style={{ color: "#ff4d2d", background: "rgba(255,77,45,.10)" }}>IE</span>
                          <span className={styles.statusBadge} style={{ color: st.color, background: st.bg }}>{st.label}</span>
                        </div>
                        <p className={styles.cardMeta}>{l.make} {l.model} {l.year} · {l.sourceCountry} · {fmtDate(l.createdAt)}</p>
                        <p className={styles.cardMeta} style={{ color: "#10b981", fontWeight: 700 }}>{fmtIE(l.price, l.currency)}</p>
                      </div>
                      <div className={styles.miniStats}>
                        <div className={styles.miniStat}><span className={styles.miniVal}>{l.views || 0}</span><span className={styles.miniLbl}>Vues</span></div>
                        <div className={styles.miniStatDivider} />
                        <div className={styles.miniStat}><span className={styles.miniVal}>{l.inquiries || 0}</span><span className={styles.miniLbl}>Demandes</span></div>
                        <div className={styles.miniStatDivider} />
                        <div className={styles.miniStat}><span className={styles.miniVal}>{l.stockQty || 1}</span><span className={styles.miniLbl}>Stock</span></div>
                      </div>
                      {l.adminNote && (
                        <p style={{ fontSize: ".78rem", color: "#f59e0b", margin: "4px 0 0", padding: "4px 8px", background: "#fffbeb", borderRadius: 6 }}>
                          Note admin : {l.adminNote}
                        </p>
                      )}
                      <div className={styles.cardActions}>
                        <button className={styles.deleteBtn} onClick={() => deleteIeListing(l._id)}><Trash2 size={14} aria-hidden="true" /> Supprimer</button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Lien vers le tableau de bord complet */}
          {ieListings.length > 0 && (
            <div style={{ textAlign: "center", marginTop: 24 }}>
              <Link to="/importer-dashboard" style={{ color: "#1e3a6e", fontWeight: 700, textDecoration: "none" }}>
                Accéder au tableau de bord importateur complet →
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── Modal boost ── */}
      {boostVehicle && achatsNumeriquesPermis() && (
        <BoostModal
          vehicle={boostVehicle}
          token={token}
          onClose={() => setBoost(null)}
          onBoosted={(msg) => toastOk(msg || "Demande de mise en avant envoyée.")}
        />
      )}

      {/* ── Modal suppression ── */}
      {deleteVehicle && (
        <div className={styles.modalOverlay} onClick={() => setDelete(null)}>
          <div className={styles.deleteModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.deleteIcon} style={{ color: "#ef4444" }}><Trash2 size={40} aria-hidden="true" /></div>
            <h3>Supprimer cette annonce ?</h3>
            <p><strong>{deleteVehicle.name || deleteVehicle.title}</strong> sera définitivement supprimée. Cette action est irréversible.</p>
            <div className={styles.deleteActions}>
              <button className={styles.cancelBtn} onClick={() => setDelete(null)}>Annuler</button>
              <button className={styles.confirmDeleteBtn} onClick={confirmDelete} disabled={deleting}>
                {deleting ? "Suppression…" : "Supprimer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal nouvelle annonce IE ── */}
      {showIeForm && (
        <ListingForm
          token={token}
          onClose={() => setShowIeForm(false)}
          onSaved={() => { setShowIeForm(false); showIeMsg("Annonce publiée !"); loadIeData(); }}
        />
      )}
    </div>
  );
};

export default VendorPublish;
