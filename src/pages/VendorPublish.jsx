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
import { lirePrefill } from "../utils/brouillonImport";
import { useI18n } from "../context/I18nContext";
import { localeDe } from "../utils/localeLangue";
import styles from "./VendorPublish.module.css";

// Montants véhicule/réservation stockés en USD (server/models/ExchangeRate.js) :
// ils s'affichent comme partout ailleurs — dirham par défaut, prix saisi par le
// partenaire tel quel (PriceTag). Jusqu'au 2026-12-02 ils sortaient en « USD »
// bruts (« 0 USD » de revenus, « 45 USD / jour »).
const fmtIE = (p, c = "EUR", lang) => p ? `${Number(p).toLocaleString(localeDe(lang))} ${c}` : "—";

const fmtDate = (d, lang) => d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "2-digit", month: "short", year: "numeric" }) : "—";

// Libellés traduits (src/i18n/espacePartenaire.js) ; les couleurs restent ci-dessous.
const libStatut = (t, s) => (STATUS_CFG[s] ? t(`pub.st.${s}`) : s);
const libStatutIE = (t, s) => (["approved", "rejected", "sold", "archived"].includes(s) ? t(`pub.ie.${s}`) : t(`pub.st.${IE_STATUS_CFG[s] ? s : "pending"}`));
const dureeBoost = (t, jours) => (jours === 1 ? t("pub.j1") : t("pub.jn", { n: jours }));

// ── Constantes ────────────────────────────────────────────────────────────────

const STATUS_CFG = {
  approved: { color: "#10b981", bg: "#ecfdf5", dot: "#10b981" },
  pending:  { color: "#f59e0b", bg: "#fffbeb", dot: "#f59e0b" },
  rejected: { color: "#ef4444", bg: "#fef2f2", dot: "#ef4444" },
  draft:    { color: "#64748b", bg: "#f1f5f9", dot: "#64748b" },
  sold:     { color: "#1e3a6e", bg: "#eef1f8", dot: "#1e3a6e" },
  archived: { color: "#94a3b8", bg: "#f8fafc", dot: "#94a3b8" },
};

const TYPE_CFG = {
  location:  { color: "#1e3a6e", bg: "rgba(30, 58, 110,.10)" },
  vente:     { color: "#ff4d2d", bg: "rgba(255,77,45,.10)"  },
  chauffeur: { color: "#0ea5e9", bg: "rgba(14,165,233,.10)" },
};

const IE_STATUS_CFG = {
  draft:    { color: "#94a3b8", bg: "#f8fafc" },
  pending:  { color: "#f59e0b", bg: "#fffbeb" },
  approved: { color: "#10b981", bg: "#ecfdf5" },
  rejected: { color: "#ef4444", bg: "#fef2f2" },
  sold:     { color: "#1e3a6e", bg: "#f0f4ff" },
  archived: { color: "#64748b", bg: "#f8fafc" },
};

const FILTER_TABS = ["all", "approved", "pending", "rejected", "draft", "sold", "archived"];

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
  const { t, lang } = useI18n();
  const [showHistory, setShowHistory] = useState(false);
  const st   = STATUS_CFG[v.status]   || STATUS_CFG.pending;
  const stLabel = t(`pub.st.${STATUS_CFG[v.status] ? v.status : "pending"}`);
  const tp   = TYPE_CFG[v.type]       || TYPE_CFG.location;
  const tpLabel = t(`pub.t.${TYPE_CFG[v.type] ? v.type : "location"}`);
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
        <span className={styles.statusDot} style={{ background: st.dot }} title={stLabel} />
      </div>
      <div className={styles.cardBody}>
        <div className={styles.cardTop}>
          <div className={styles.cardNameRow}>
            <span className={styles.cardName}>{v.name || v.title || t("pub.vehicule")}</span>
            <span className={styles.typeBadge} style={{ color: tp.color, background: tp.bg }}>{tpLabel}</span>
            <span className={styles.statusBadge} style={{ color: st.color, background: st.bg }}>{stLabel}</span>
          </div>
          <p className={styles.cardMeta}>
            {v.type === "location"
              ? <PriceTag amountUSD={v.pricePerDay || 0} enteredAmount={v.pricePerDayEntered} enteredCurrency={v.priceEntryCurrency} pinnedCurrency={v.currency} devisePrix={v.prixDevise} suffix={t("pub.parJour")} />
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
          <div className={styles.miniStat}><span className={styles.miniVal}>{vst.bookings}</span><span className={styles.miniLbl}>{t("pub.resa")}</span></div>
          <div className={styles.miniStatDivider} />
          <div className={styles.miniStat}><span className={styles.miniVal}>{vst.completed}</span><span className={styles.miniLbl}>{t("pub.terminees")}</span></div>
          <div className={styles.miniStatDivider} />
          <div className={styles.miniStat}><span className={styles.miniVal} style={{ color: "#10b981" }}>{fmt(vst.revenue)}</span><span className={styles.miniLbl}>{t("pub.revenus")}</span></div>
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
              <Zap size={14} aria-hidden="true" /> {t("pub.booster")}
            </button>
          )}
          {v.status === "rejected" && (
            <span className={styles.rejectTip}>{t("pub.corrigez")}</span>
          )}
          {isLive && (
            <button className={styles.deleteBtn} style={{ background: "#f1f5f9", color: "#475569" }} onClick={() => onLifecycle(v, "draft")}><FilePen size={14} aria-hidden="true" /> {t("pub.brouillon")}</button>
          )}
          {isLive && (
            <button className={styles.deleteBtn} style={{ background: "#eef1f8", color: "#1e3a6e" }} onClick={() => onLifecycle(v, "sold")}><Tag size={14} aria-hidden="true" /> {t("pub.marquerVendu")}</button>
          )}
          {["draft", "archived"].includes(v.status) && (
            <button className={styles.deleteBtn} style={{ background: "#ecfdf5", color: "#10b981" }} onClick={() => onLifecycle(v, "pending")}><Play size={14} aria-hidden="true" /> {t("pub.remettre")}</button>
          )}
          {v.status === "draft" && (
            <button className={styles.deleteBtn} style={{ background: "#f8fafc", color: "#94a3b8" }} onClick={() => onLifecycle(v, "archived")}><Archive size={14} aria-hidden="true" /> {t("pub.archiver")}</button>
          )}
          {v.statusHistory?.length > 0 && (
            <button className={styles.deleteBtn} style={{ background: "none", color: "#94a3b8" }} onClick={() => setShowHistory((s) => !s)}>
              <History size={14} aria-hidden="true" /> {t("pub.historique")}
            </button>
          )}
          <button className={styles.deleteBtn} onClick={() => onDelete(v)}><Trash2 size={14} aria-hidden="true" /> {t("pub.supprimer")}</button>
        </div>
        {showHistory && (
          <div style={{ marginTop: 8, borderTop: "1px solid #f1f5f9", paddingTop: 8, fontSize: ".76rem", color: "#64748b" }}>
            {v.statusHistory.slice().reverse().map((h, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
                <span>{libStatut(t, h.status)}</span>
                <span>{new Date(h.changedAt).toLocaleString(localeDe(lang), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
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
  { tier: "24h",           jours: 1,  color: "#f59e0b" },
  { tier: "7d",             jours: 7,  color: "#0ea5e9" },
  { tier: "30d",            jours: 30, color: "#ff4d2d" },
  { tier: "international",  jours: 30, color: "#33508f" },
];

const BoostModal = ({ vehicle, token, onClose, onBoosted }) => {
  const { fmtUSD } = useCurrency();
  const { t } = useI18n();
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
      if (!res.ok) { setErr(data?.message || t("pub.boostKo")); return; }
      onBoosted?.(data.message);
      onClose();
    } catch {
      setErr(t("pub.reseauKo"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.boostModal} onClick={(e) => e.stopPropagation()}>
        <button className={styles.modalClose} onClick={onClose}>✕</button>
        <h2 className={styles.boostTitle}><Zap size={20} aria-hidden="true" /> {t("pub.boostTitre")}</h2>
        <p className={styles.boostSub}>{t("pub.boostSous", { nom: vehicle?.name || "" })}</p>
        <div className={styles.boostPacksGrid}>
          {BOOST_TIERS.map((b) => (
            <div
              key={b.tier}
              className={styles.boostPack}
              style={{ borderColor: b.color + (selected === b.tier ? "" : "44"), cursor: "pointer", outline: selected === b.tier ? `2px solid ${b.color}` : "none" }}
              onClick={() => setSelected(b.tier)}
            >
              <div className={styles.boostPackName} style={{ color: b.color }}>{t(`pub.b.${b.tier}`)}</div>
              <div className={styles.boostPackPrice}>{prices[b.tier] != null ? fmtUSD(prices[b.tier]) : "…"}</div>
              <div className={styles.boostPackDays}>{dureeBoost(t, b.jours)}</div>
              <ul className={styles.boostPackFeatures}>
                <li><span style={{ color: b.color }}>✓</span> {t("pub.badgeSpons")}</li>
                <li><span style={{ color: b.color }}>✓</span> {t("pub.priorite")}</li>
                {b.tier === "international" && <li><span style={{ color: b.color }}>✓</span> {t("pub.multiPays")}</li>}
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
          {submitting ? t("pub.envoi") : t("pub.demander")}
        </button>
        <p style={{ fontSize: ".72rem", color: "#94a3b8", margin: "8px 0 0" }}>
          {t("pub.activee")}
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
  const { t, lang } = useI18n();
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
  const [iePrefill, setIePrefill]      = useState(null);

  // Ligne d'un import d'annonces export à compléter (lot I3, 31/12/2026) :
  // le formulaire d'annonce s'ouvre avec ce que le fichier contenait. Lue une
  // seule fois, puis effacée (voir utils/brouillonImport.js).
  const userIdPrefill = user?.id || user?._id;
  useEffect(() => {
    const d = lirePrefill("export", userIdPrefill);
    if (!d) return;
    setIePrefill(d);
    setMainTab("import-export");
    setShowIeForm(true);
    toastOk(t("ppa.importRepris"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userIdPrefill]);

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
    if (!confirm(t("pub.ieSupprConf"))) return;
    await fetch(`/api/import-export/listings/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    showIeMsg(t("pub.supprimee"));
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
      if (res.ok) { toastOk(t("pub.supprimee")); loadPartnerVehicles?.(); }
      else { toastErr(t("pub.supprKo")); }
    } catch { toastErr(t("pub.reseauKo")); }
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
      if (res.ok) { toastOk(t("pub.statutMaj")); loadPartnerVehicles?.(); }
      else { toastErr(d.message || t("pub.majKo")); }
    } catch { toastErr(t("pub.reseauKo")); }
  };

  const hasBadge   = !!ieProfile?.badgeLevel && ieProfile.badgeLevel !== "none";
  const isVerified = ieProfile?.status === "verified";

  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className={styles.page}>

      {/* ── En-tête ── */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("pub.titre")}</h1>
          <p className={styles.sub}>{t("pub.sous")}</p>
        </div>
        <div className={styles.headerActions}>
          {mainTab === "vehicles" && (
            <>
              <Link to="/partner-fleet-import" className={styles.importBtn}>
                <PackageOpen size={16} aria-hidden="true" /> {t("pub.importer")}
              </Link>
              <button className={styles.newBtn} onClick={() => navigate("/vendor")}>{t("pub.nouvelle")}</button>
            </>
          )}
          {mainTab === "import-export" && isVerified && (
            <button className={styles.newBtn} onClick={() => setShowIeForm(true)}><Globe size={16} aria-hidden="true" /> {t("pub.nouvelleIe")}</button>
          )}
        </div>
      </div>

      {/* ── Onglets principaux ── */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, borderBottom: "2px solid #f1f5f9" }}>
        {[
          { key: "vehicles",      Icone: Car, label: t("pub.vehicules") },
          { key: "import-export", Icone: Globe, label: t("pub.ie") },
        ].map((o) => (
          <button
            key={o.key}
            onClick={() => setMainTab(o.key)}
            style={{
              display: "inline-flex", alignItems: "center", gap: 7,
              padding: "10px 22px", border: "none", background: "none", cursor: "pointer",
              fontWeight: 700, fontSize: ".92rem",
              color: mainTab === o.key ? "#ff4d2d" : "#64748b",
              borderBottom: mainTab === o.key ? "2.5px solid #ff4d2d" : "2.5px solid transparent",
              marginBottom: -2, transition: "all .2s",
            }}
          >
            <o.Icone size={17} aria-hidden="true" /> {o.label}
            {o.key === "import-export" && ieListings.length > 0 && (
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
            <div className={styles.kpiCard}><span className={styles.kpiIcon}><PackageOpen size={20} aria-hidden="true" /></span><span className={styles.kpiValue}>{partnerVehicles.length}</span><span className={styles.kpiLabel}>{t("pub.k.total")}</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#10b981" }}><CheckCircle2 size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#10b981" }}>{published}</span><span className={styles.kpiLabel}>{t("pub.f.approved")}</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#f59e0b" }}><Hourglass size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#f59e0b" }}>{pending}</span><span className={styles.kpiLabel}>{t("pub.f.pending")}</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#ef4444" }}><XCircle size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#ef4444" }}>{rejected}</span><span className={styles.kpiLabel}>{t("pub.f.rejected")}</span></div>
            <div className={styles.kpiCard}><span className={styles.kpiIcon} style={{ color: "#10b981" }}><Wallet size={20} aria-hidden="true" /></span><span className={styles.kpiValue} style={{ color: "#10b981" }}>{fmt(totalRevenue)}</span><span className={styles.kpiLabel}>{t("pub.k.revenus")}</span></div>
          </div>

          {/* Toolbar */}
          <div className={styles.toolbar}>
            <div className={styles.filterTabs}>
              {FILTER_TABS.map((cle) => {
                const count = cle === "all" ? partnerVehicles.length : partnerVehicles.filter((v) => v.status === cle).length;
                return (
                  <button
                    key={cle}
                    className={`${styles.filterTab} ${filter === cle ? styles.filterTabActive : ""}`}
                    onClick={() => setFilter(cle)}
                  >
                    {t(`pub.f.${cle}`)}
                    {count > 0 && <span className={styles.filterCount}>{count}</span>}
                  </button>
                );
              })}
            </div>
            <div className={styles.searchWrap}>
              <span className={styles.searchIcon}><Search size={16} aria-hidden="true" /></span>
              <input className={styles.searchInput} placeholder={t("pub.recherche")} value={search} onChange={(e) => setSearch(e.target.value)} />
              {search && <button className={styles.searchClear} onClick={() => setSearch("")}>✕</button>}
            </div>
          </div>

          {rejected > 0 && (
            <div className={styles.rejectAlert}>
              <AlertTriangle size={18} aria-hidden="true" />
              <span><strong>{t(rejected > 1 ? "pub.rejetees" : "pub.rejetees1", { n: rejected })}</strong>{" "}
                {t("pub.corrigezDepuis")}{" "}
                <button className={styles.alertLink} onClick={() => navigate("/vendor")}>{t("pub.nouvelleLien")}</button>.
              </span>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}><Car size={48} aria-hidden="true" /></div>
              <h3>{search ? t("pub.aucunRes") : t("pub.aucune")}</h3>
              <p>{search ? t("pub.aucuneCorresp", { q: search }) : t("pub.premiere")}</p>
              {!search && <button className={styles.newBtnSm} onClick={() => navigate("/vendor")}>{t("pub.creer")}</button>}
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
                <strong>{t("pub.conseil")}</strong> {t("pub.conseilTxt")}{" "}
                <strong>{t("pub.conseilFort")}</strong>.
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
                <strong style={{ display: "block", marginBottom: 4 }}>{t("pub.ie.verifTitre")}</strong>
                <p style={{ margin: "0 0 12px", color: "#92400e", fontSize: ".88rem" }}>
                  {t("pub.ie.verifTxt")}
                </p>
                <Link to="/vendor/dossier" style={{ display: "inline-block", padding: "9px 20px", background: "#f59e0b", color: "#fff", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  {t("pub.ie.terminer")}
                </Link>
              </div>
            </div>
          ) : ieProfile?.status === "pending" ? (
            <div style={{ background: "#fffbeb", border: "1.5px solid #f59e0b", borderRadius: 14, padding: "20px 24px", marginBottom: 24, display: "flex", gap: 16, alignItems: "center" }}>
              <span style={{ color: "#f59e0b", flexShrink: 0 }}><Hourglass size={28} aria-hidden="true" /></span>
              <div>
                <strong>{t("pub.ie.examen")}</strong>
                <p style={{ margin: "4px 0 0", color: "#92400e", fontSize: ".88rem" }}>{t("pub.ie.examenTxt")}</p>
              </div>
            </div>
          ) : ieProfile?.status === "rejected" ? (
            <div style={{ background: "#fef2f2", border: "1.5px solid #fca5a5", borderRadius: 14, padding: "20px 24px", marginBottom: 24, display: "flex", gap: 16, alignItems: "flex-start" }}>
              <span style={{ color: "#ef4444", flexShrink: 0 }}><XCircle size={28} aria-hidden="true" /></span>
              <div>
                <strong>{t("pub.ie.refusee")}</strong>
                {ieProfile.rejectionReason && <p style={{ margin: "4px 0 8px", color: "#7f1d1d", fontSize: ".85rem" }}>{t("dos.motif", { m: ieProfile.rejectionReason })}</p>}
                <Link to="/vendor/dashboard?tab=assistance" style={{ display: "inline-block", padding: "9px 20px", background: "#ef4444", color: "#fff", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  {t("pub.ie.support")}
                </Link>
              </div>
            </div>
          ) : ieProfile ? (
            <div style={{ background: "#ecfdf5", border: "1.5px solid #6ee7b7", borderRadius: 14, padding: "18px 24px", marginBottom: 24, display: "flex", gap: 16, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                <span style={{ color: "#10b981", flexShrink: 0 }}><CheckCircle2 size={28} aria-hidden="true" /></span>
                <div>
                  <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>{t("pub.ie.fondateur")} {hasBadge && <Award size={16} aria-hidden="true" style={{ color: "#d97706" }} />} {hasBadge ? ieProfile.badgeLevel.toUpperCase() : ""}</strong>
                  <p style={{ margin: "2px 0 0", color: "#065f46", fontSize: ".85rem" }}>
                    {t("pub.ie.publiez")}
                  </p>
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button onClick={() => setShowIeForm(true)} style={{ padding: "9px 20px", background: "#10b981", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, cursor: "pointer" }}>
                  {t("pub.nouvelle")}
                </button>
                <Link to="/partner-fleet-import?type=export" style={{ display: "inline-block", padding: "9px 20px", background: "#1e3a6e", color: "#fff", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  {t("pub.ie.masse")}
                </Link>
                <Link to="/importer-dashboard" style={{ display: "inline-block", padding: "9px 20px", border: "1.5px solid #10b981", color: "#10b981", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: ".88rem" }}>
                  {t("pub.ie.complet")}
                </Link>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: 24, color: "#94a3b8" }}>{t("pro.chargement")}</div>
          )}

          {/* KPIs Import/Export */}
          <div className={styles.kpiRow} style={{ marginBottom: 24 }}>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon}><Megaphone size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue}>{ieListings.length}</span>
              <span className={styles.kpiLabel}>{t("pub.ie.total")}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon} style={{ color: "#10b981" }}><CheckCircle2 size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue} style={{ color: "#10b981" }}>{ieListings.filter((l) => l.status === "approved").length}</span>
              <span className={styles.kpiLabel}>{t("pub.f.approved")}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon} style={{ color: "#f59e0b" }}><Hourglass size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue} style={{ color: "#f59e0b" }}>{ieListings.filter((l) => l.status === "pending").length}</span>
              <span className={styles.kpiLabel}>{t("pub.f.pending")}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiIcon} style={{ color: "#1e3a6e" }}><Eye size={20} aria-hidden="true" /></span>
              <span className={styles.kpiValue} style={{ color: "#1e3a6e" }}>{ieListings.reduce((acc, l) => acc + (l.views || 0), 0)}</span>
              <span className={styles.kpiLabel}>{t("pub.ie.vues")}</span>
            </div>
          </div>

          {/* Liste annonces IE */}
          {ieLoading ? (
            <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>
              <div className={styles.kpiIcon}><Hourglass size={24} aria-hidden="true" /></div>
              <p>{t("pro.chargement")}</p>
            </div>
          ) : ieListings.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}><Globe size={48} aria-hidden="true" /></div>
              <h3>{t("pub.ie.aucune")}</h3>
              <p>{isVerified ? t("pub.ie.premiere") : t("pub.ie.verifPub")}</p>
              {isVerified && (
                <button className={styles.newBtnSm} onClick={() => setShowIeForm(true)}>{t("pub.ie.creer")}</button>
              )}
              {!user?.isFounder && (!ieProfile || ieProfile.status === "none") && (
                <Link to="/vendor/dossier" className={styles.newBtnSm} style={{ textDecoration: "none" }}>{t("pub.ie.terminerCourt")}</Link>
              )}
            </div>
          ) : (
            <div className={styles.cardGrid}>
              {ieListings.map((l) => {
                const st = IE_STATUS_CFG[l.status] || IE_STATUS_CFG.pending;
                const stLabel = libStatutIE(t, l.status);
                return (
                  <div key={l._id} className={styles.card}>
                    <div className={styles.cardThumb}>
                      {l.mainPhoto
                        ? <img src={l.mainPhoto} alt={l.title} loading="lazy" decoding="async" />
                        : <span className={styles.cardThumbFallback}><Car size={40} aria-hidden="true" /></span>
                      }
                      <span className={styles.statusDot} style={{ background: st.color }} title={stLabel} />
                    </div>
                    <div className={styles.cardBody}>
                      <div className={styles.cardTop}>
                        <div className={styles.cardNameRow}>
                          <span className={styles.cardName}>{l.title}</span>
                          <span className={styles.typeBadge} style={{ color: "#ff4d2d", background: "rgba(255,77,45,.10)" }}>IE</span>
                          <span className={styles.statusBadge} style={{ color: st.color, background: st.bg }}>{stLabel}</span>
                        </div>
                        <p className={styles.cardMeta}>{l.make} {l.model} {l.year} · {l.sourceCountry} · {fmtDate(l.createdAt, lang)}</p>
                        <p className={styles.cardMeta} style={{ color: "#10b981", fontWeight: 700 }}>{fmtIE(l.price, l.currency, lang)}</p>
                      </div>
                      <div className={styles.miniStats}>
                        <div className={styles.miniStat}><span className={styles.miniVal}>{l.views || 0}</span><span className={styles.miniLbl}>{t("pub.ie.vuesCourt")}</span></div>
                        <div className={styles.miniStatDivider} />
                        <div className={styles.miniStat}><span className={styles.miniVal}>{l.inquiries || 0}</span><span className={styles.miniLbl}>{t("pub.ie.demandes")}</span></div>
                        <div className={styles.miniStatDivider} />
                        <div className={styles.miniStat}><span className={styles.miniVal}>{l.stockQty || 1}</span><span className={styles.miniLbl}>{t("pub.ie.stock")}</span></div>
                      </div>
                      {l.adminNote && (
                        <p style={{ fontSize: ".78rem", color: "#f59e0b", margin: "4px 0 0", padding: "4px 8px", background: "#fffbeb", borderRadius: 6 }}>
                          {t("pub.ie.noteAdmin", { n: l.adminNote })}
                        </p>
                      )}
                      <div className={styles.cardActions}>
                        <button className={styles.deleteBtn} onClick={() => deleteIeListing(l._id)}><Trash2 size={14} aria-hidden="true" /> {t("pub.supprimer")}</button>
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
                {t("pub.ie.acceder")}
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
          onBoosted={(msg) => toastOk(msg || t("pub.boostEnvoye"))}
        />
      )}

      {/* ── Modal suppression ── */}
      {deleteVehicle && (
        <div className={styles.modalOverlay} onClick={() => setDelete(null)}>
          <div className={styles.deleteModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.deleteIcon} style={{ color: "#ef4444" }}><Trash2 size={40} aria-hidden="true" /></div>
            <h3>{t("pub.supprTitre")}</h3>
            <p><strong>{deleteVehicle.name || deleteVehicle.title}</strong> {t("pub.supprTxt")}</p>
            <div className={styles.deleteActions}>
              <button className={styles.cancelBtn} onClick={() => setDelete(null)}>{t("pub.annuler")}</button>
              <button className={styles.confirmDeleteBtn} onClick={confirmDelete} disabled={deleting}>
                {deleting ? t("pub.suppression") : t("pub.supprimer")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal nouvelle annonce IE ── */}
      {showIeForm && (
        <ListingForm
          token={token}
          prefill={iePrefill}
          onClose={() => { setShowIeForm(false); setIePrefill(null); }}
          onSaved={() => { setShowIeForm(false); setIePrefill(null); showIeMsg(t("pub.ie.publiee")); loadIeData(); }}
        />
      )}
    </div>
  );
};

export default VendorPublish;
