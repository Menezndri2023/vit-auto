import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import styles from "./IEClientDashboard.module.css";
import { useI18n } from "../context/I18nContext";
import { localeDe, libelleOu } from "../utils/localeLangue";

const fmtPrice = (p, c = "EUR", lang) =>
  p != null ? `${Number(p).toLocaleString(localeDe(lang))} ${c}` : "—";
const fmtDate = (d, lang) =>
  d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "2-digit", month: "short", year: "numeric" }) : "—";

const STATUS_CFG = {
  reserved:             { label: "Réservation en attente", icon: "📋", color: "#2563eb",  bg: "#eff6ff" },
  confirmed:            { label: "Confirmé",               icon: "✅", color: "#059669",  bg: "#ecfdf5" },
  in_discussion:        { label: "En discussion",          icon: "💬", color: "#1e3a6e",  bg: "#f0f4ff" },
  inspection_requested: { label: "Inspection demandée",    icon: "🔍", color: "#d97706",  bg: "#fffbeb" },
  inspection_done:      { label: "Inspection terminée",    icon: "🔍", color: "#059669",  bg: "#ecfdf5" },
  offer_sent:           { label: "Offre reçue",            icon: "📄", color: "#1e3a6e",  bg: "#fdf4ff" },
  offer_accepted:       { label: "Offre acceptée",         icon: "🤝", color: "#1e3a6e",  bg: "#fdf4ff" },
  payment_pending:      { label: "Paiement requis",        icon: "💳", color: "#ea580c",  bg: "#fff7ed" },
  payment_submitted:    { label: "Paiement en vérification", icon: "⏳", color: "#d97706", bg: "#fffbeb" },
  in_escrow:            { label: "Paiement confirmé",      icon: "✅", color: "#059669",  bg: "#ecfdf5" },
  preparing:            { label: "Préparation export",     icon: "📦", color: "#1e3a6e",  bg: "#f0f4ff" },
  shipped:              { label: "Expédié",                icon: "🚢", color: "#2563eb",  bg: "#eff6ff" },
  in_transit:           { label: "En transit",             icon: "🌍", color: "#2563eb",  bg: "#eff6ff" },
  delivered:            { label: "Livré — Confirmer",      icon: "📬", color: "#d97706",  bg: "#fffbeb" },
  funds_released:       { label: "Exportateur réglé",      icon: "💰", color: "#059669",  bg: "#ecfdf5" },
  completed:            { label: "Terminé",                icon: "⭐", color: "#d97706",  bg: "#fffbeb" },
  disputed:             { label: "Litige en cours",        icon: "⚠️", color: "#dc2626",  bg: "#fef2f2" },
  cancelled:            { label: "Annulée",                icon: "❌", color: "#94a3b8",  bg: "#f1f5f9" },
};

const URGENCY = ["offer_sent", "payment_pending", "delivered"];

function TxCard({ tx }) {
  const { t, lang } = useI18n();
  const cfg = STATUS_CFG[tx.status] || { label: tx.status, icon: "📋", color: "#64748b", bg: "#f8fafc" };
  const isUrgent = URGENCY.includes(tx.status);

  return (
    <Link to={`/import-export/transaction/${tx._id}`} className={`${styles.txCard} ${isUrgent ? styles.txCardUrgent : ""}`}>
      <div className={styles.txImg}>
        {tx.listing?.mainPhoto
          ? <img src={tx.listing.mainPhoto} alt="" loading="lazy" decoding="async" />
          : <span><Ico e="🚗" /></span>
        }
        {isUrgent && <div className={styles.urgentBadge}>{t("iec.actionRequise")}</div>}
      </div>

      <div className={styles.txBody}>
        <div className={styles.txTop}>
          <p className={styles.txTitle}>{tx.listing?.title || t("iec.vehicule")}</p>
          <span className={styles.txStatus} style={{ color: cfg.color, background: cfg.bg }}>
            <Ico e={cfg.icon} /> {STATUS_CFG[tx.status] ? libelleOu(t, `iec.st.${tx.status}`, cfg.label) : cfg.label}
          </span>
        </div>

        <p className={styles.txMeta}>
          {tx.listing?.make} {tx.listing?.model} {tx.listing?.year}
          {tx.listing?.sourceCountry && <> · <Ico e="🌍" /> {tx.listing.sourceCountry}</>}
          {tx.destCountry && <> → {tx.destCountry}</>}
        </p>

        <div className={styles.txFooter}>
          <div className={styles.txPartner}>
            {tx.partner?.profilePhoto
              ? <img src={tx.partner.profilePhoto} alt="" loading="lazy" decoding="async" />
              : <span>{tx.partner?.firstName?.[0] || ""}{tx.partner?.lastName?.[0] || ""}</span>
            }
            <p>{tx.partner?.firstName} {tx.partner?.lastName}</p>
          </div>

          <div className={styles.txRight}>
            {tx.finalOffer?.totalAmount ? (
              <span className={styles.txPrice}>{fmtPrice(tx.finalOffer.totalAmount, tx.finalOffer.currency, lang)}</span>
            ) : tx.costEstimate?.available ? (
              <span className={styles.txPriceRef} title={t("iec.devisTitre")}>
                ~{fmtPrice(tx.costEstimate.grandTotal, tx.costEstimate.currency, lang)}
              </span>
            ) : (
              <span className={styles.txPriceRef}>{fmtPrice(tx.listing?.price, tx.listing?.currency, lang)}</span>
            )}
            <span className={styles.txDate}>{fmtDate(tx.createdAt, lang)}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function IEClientDashboard() {
  const { t } = useI18n();
  const { token } = useAuth();
  const navigate        = useNavigate();

  const [txList,   setTxList]   = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);
  const [filter,   setFilter]   = useState("all");
  const [total,    setTotal]    = useState(0);
  const [page,     setPage]     = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (filter !== "all") params.set("status", filter);
      const res = await fetch(`/api/import-export/transactions/mine?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Erreur ${res.status}`);
      const d = await res.json();
      setTxList(d.transactions || []);
      setTotal(d.total || 0);
    } catch (err) {
      console.error("IEClientDashboard:", err);
      setError(t("iec.erreurCharge"));
    } finally {
      setLoading(false);
    }
  }, [filter, page, token, t]);

  useEffect(() => {
    if (!token) { navigate("/login", { state: { from: { pathname: "/import-export/dashboard" } } }); return; }
    load();
  }, [load, token, navigate]);

  const filterGroups = [
    { value: "all",          label: t("iec.f.all") },
    { value: "reserved",     label: t("iec.f.reserved") },
    { value: "offer_sent",   label: t("iec.f.offer_sent") },
    { value: "payment_pending", label: t("iec.f.payment_pending") },
    { value: "in_transit",   label: t("iec.f.in_transit") },
    { value: "delivered",    label: t("iec.f.delivered") },
    { value: "completed",    label: t("iec.f.completed") },
  ];

  const urgentCount = txList.filter((x) => URGENCY.includes(x.status)).length;

  return (
    <div className={styles.page}>
      {/* ── En-tête ── */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("iec.titre")}</h1>
          <p className={styles.sub}>{t("iec.sub")}</p>
        </div>
        <Link to="/import-export/listings" className={styles.btnPrimary}>
          {t("iec.rechercher")}
        </Link>
      </div>

      {/* ── Alerte actions requises ── */}
      {urgentCount > 0 && (
        <div className={styles.urgentAlert}>
          <span><Ico e="⚡" /></span>
          <div>
            <strong>{t(urgentCount > 1 ? "iec.actions" : "iec.actions1", { n: urgentCount })}</strong>
            <p>{t("iec.alerte")}</p>
          </div>
        </div>
      )}

      {/* ── Filtres ── */}
      <div className={styles.filters}>
        {filterGroups.map((g) => (
          <button
            key={g.value}
            className={`${styles.filterBtn} ${filter === g.value ? styles.filterBtnActive : ""}`}
            onClick={() => { setFilter(g.value); setPage(1); }}
          >
            {g.label}
          </button>
        ))}
      </div>

      {/* ── Erreur de chargement ── */}
      {error && (
        <div className={styles.urgentAlert} style={{ borderColor: "#fca5a5", background: "#fef2f2" }}>
          <span><Ico e="⚠" /></span>
          <div>
            <strong style={{ color: "#dc2626" }}>{t("iec.erreurTitre")}</strong>
            <p style={{ color: "#991b1b" }}>{error}</p>
          </div>
        </div>
      )}

      {/* ── Liste ── */}
      {loading ? (
        <div className={styles.grid}>
          {[...Array(4)].map((_, i) => <div key={i} className={styles.skeleton} />)}
        </div>
      ) : txList.length === 0 ? (
        <div className={styles.empty}>
          <span><Ico e="🌍" /></span>
          <h3>{filter === "all" ? t("iec.aucune") : t("iec.aucuneCat")}</h3>
          <p>{t("iec.parcourez")}</p>
          <Link to="/import-export/listings" className={styles.btnPrimary}>{t("iec.voirAnnonces")}</Link>
        </div>
      ) : (
        <>
          <p className={styles.count}>{t(total > 1 ? "iec.nb" : "iec.nb1", { n: total })}</p>
          <div className={styles.grid}>
            {txList.map((tx) => <TxCard key={tx._id} tx={tx} />)}
          </div>

          {total > 12 && (
            <div className={styles.pagination}>
              {page > 1 && <button className={styles.pageBtn} onClick={() => setPage((p) => p - 1)}>{t("iec.precedent")}</button>}
              <span>{t("iec.page", { p: page, n: Math.ceil(total / 12) })}</span>
              {page < Math.ceil(total / 12) && <button className={styles.pageBtn} onClick={() => setPage((p) => p + 1)}>{t("iec.suivant")}</button>}
            </div>
          )}
        </>
      )}

      {/* ── CTA bas de page ── */}
      <div className={styles.bottomCta}>
        <div>
          <h3>{t("iec.comment")}</h3>
          <p>{t("iec.secu")}</p>
        </div>
        <Link to="/import-export" className={styles.btnGhost}>{t("iec.enSavoir")}</Link>
      </div>
    </div>
  );
}
