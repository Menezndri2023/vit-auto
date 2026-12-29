import Ico from "../components/Icone/Ico";
import { useMemo, useState } from "react";
import { Navigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import { useI18n } from "../context/I18nContext";
import { localeDe, libelleOu } from "../utils/localeLangue";
import styles from "./DashboardStats.module.css";

const fmtNum = (n, lang) => Number(n || 0).toLocaleString(localeDe(lang));
// Montants des réservations tenus dans leur devise (booking.devise, lot 3 du
// 2026-12-03) : additionnés par devise, jamais convertis (« Plus aucun USD
// stocké ») ; une ancienne réservation sans devise est en USD.
const deviseDe = (b) => String(b?.devise || "USD").toUpperCase();

const STATUS_CFG = {
  pending:     { label: "En attente",  color: "#f59e0b" },
  confirmed:   { label: "Acceptée",   color: "#10b981" },
  preparing:   { label: "En cours",   color: "#06b6d4" },
  ready:       { label: "Prête",      color: "#33508f" },
  in_progress: { label: "En route",   color: "#3b82f6" },
  completed:   { label: "Terminée",   color: "#64748b" },
  cancelled:   { label: "Annulée",    color: "#ef4444" },
  "À confirmer": { label: "En attente", color: "#f59e0b" },
};

const PERIODS = [
  { key: "7",   label: "7 jours"   },
  { key: "30",  label: "30 jours"  },
  { key: "90",  label: "3 mois"    },
  { key: "365", label: "12 mois"   },
];

const statutLibelle = (t, s) => {
  const cfg = STATUS_CFG[s];
  if (!cfg) return s;
  return libelleOu(t, `dst.st.${s === "À confirmer" ? "pending" : s}`, cfg.label);
};
const periodeLibelle = (t, p) => (p ? libelleOu(t, `dst.p.${p.key}`, p.label) : "");

/* ── Filtre par période ── */
function filterByPeriod(items, days, dateField = "createdAt") {
  if (!days) return items;
  const since = Date.now() - days * 86_400_000;
  return items.filter((b) => {
    const ts = b[dateField] ? new Date(b[dateField]).getTime() : 0;
    return ts >= since;
  });
}

/* ── Barres mensuelles (CSS pur) ── */
function MonthlyChart({ bookings, montant, fmtParDevise, t, lang }) {
  const months = useMemo(() => {
    const map = {};
    const now  = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      map[key] = { label: d.toLocaleDateString(localeDe(lang), { month: "short" }), items: [], count: 0 };
    }
    bookings.forEach((b) => {
      if (!b.createdAt) return;
      const d   = new Date(b.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (map[key]) {
        map[key].items.push(b);
        map[key].count += 1;
      }
    });
    return Object.values(map);
  }, [bookings, lang]);

  // Hauteur des barres : revenu dans la devise qui pèse le plus sur les six
  // mois (le Maroc d'abord : le dirham) ; l'infobulle donne chaque devise.
  const principale = useMemo(() => {
    const tot = new Map();
    bookings.forEach((b) => tot.set(deviseDe(b), (tot.get(deviseDe(b)) || 0) + montant(b)));
    return [...tot.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [bookings, montant]);
  const revenuPrincipal = (m) => m.items.filter((b) => deviseDe(b) === principale).reduce((s, b) => s + montant(b), 0);
  const maxRev = Math.max(...months.map(revenuPrincipal), 1);

  return (
    <div className={styles.chartWrap}>
      <div className={styles.chartBars}>
        {months.map((m) => {
          const pct = Math.max((revenuPrincipal(m) / maxRev) * 100, m.count > 0 ? 4 : 0);
          return (
            <div key={m.label} className={styles.barCol}>
              <span className={styles.barTooltip}>{fmtParDevise(m.items, montant)}</span>
              <div className={styles.barOuter}>
                <div className={styles.barInner} style={{ height: `${pct}%` }} />
              </div>
              <span className={styles.barLabel}>{m.label}</span>
              <span className={styles.barCount}>{t("dst.resCourt", { n: m.count })}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Donut statuts (CSS pur) ── */
function StatusDonut({ bookings, t }) {
  const counts = useMemo(() => {
    const map = {};
    bookings.forEach((b) => {
      const s = b.status || "pending";
      map[s]  = (map[s] || 0) + 1;
    });
    return map;
  }, [bookings]);

  const total  = bookings.length || 1;
  const colors = Object.keys(counts).map((s) => STATUS_CFG[s]?.color || "#94a3b8");

  let cumul = 0;
  const segments = Object.entries(counts).map(([s, c], i) => {
    const pct   = (c / total) * 100;
    const start = cumul;
    cumul += pct;
    return { status: s, count: c, pct, start, color: colors[i] };
  });

  const r  = 40;
  const cx = 60;
  const cy = 60;
  const circumference = 2 * Math.PI * r;

  return (
    <div className={styles.donutWrap}>
      <svg width="120" height="120" viewBox="0 0 120 120" className={styles.donutSvg}>
        {segments.map((seg, i) => {
          const dash   = (seg.pct / 100) * circumference;
          const gap    = circumference - dash;
          const offset = circumference - (seg.start / 100) * circumference;
          return (
            <circle
              key={i}
              r={r} cx={cx} cy={cy}
              fill="none"
              stroke={seg.color}
              strokeWidth="20"
              strokeDasharray={`${dash} ${gap}`}
              strokeDashoffset={offset}
              style={{ transform: "rotate(-90deg)", transformOrigin: "60px 60px" }}
            />
          );
        })}
        <text x="60" y="55" textAnchor="middle" fontSize="18" fontWeight="900" fill="#0f1b3f">{total}</text>
        <text x="60" y="70" textAnchor="middle" fontSize="9"  fill="#8493b0">{t("dst.total")}</text>
      </svg>
      <div className={styles.donutLegend}>
        {segments.map((seg) => {
          const cfg = STATUS_CFG[seg.status] || { label: seg.status, color: "#94a3b8" };
          return (
            <div key={seg.status} className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: cfg.color }} />
              <span className={styles.legendLabel}>{statutLibelle(t, seg.status)}</span>
              <span className={styles.legendCount}>{seg.count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Top véhicules ── */
function TopVehicles({ bookings, montant, fmtParDevise, t }) {
  const ranked = useMemo(() => {
    const map = {};
    bookings.forEach((b) => {
      const vid = String(b.vehicleId);
      if (!map[vid]) map[vid] = { name: b.vehicleName || vid, count: 0, revenue: 0, items: [] };
      map[vid].count   += 1;
      map[vid].revenue += montant(b);
      map[vid].items.push(b);
    });

    return Object.values(map)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [bookings, montant]);

  const maxRev = Math.max(...ranked.map((r) => r.revenue), 1);

  if (ranked.length === 0) {
    return <p className={styles.noData}>{t("dst.aucuneDonneePeriode")}</p>;
  }

  return (
    <div className={styles.topList}>
      {ranked.map((v, i) => (
        <div key={v.name} className={styles.topItem}>
          <span className={styles.topRank}>{i + 1}</span>
          <div className={styles.topBody}>
            <div className={styles.topNameRow}>
              <span className={styles.topName}>{v.name}</span>
              <span className={styles.topRevenue}>{fmtParDevise(v.items, montant)}</span>
            </div>
            <div className={styles.topBar}>
              <div
                className={styles.topBarFill}
                style={{
                  width: `${(v.revenue / maxRev) * 100}%`,
                  background: ["#ff4d2d","#f59e0b","#10b981","#1e3a6e","#0ea5e9"][i] || "#94a3b8",
                }}
              />
            </div>
            <span className={styles.topCount}>{t(v.count > 1 ? "dst.reservations" : "dst.reservation1", { n: v.count })}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Page principale ── */
const DashboardStats = () => {
  const { user, isAuthenticated } = useAuth();
  const { vehicles, bookings, partnerVehicles, partnerBookings } = useVehicles();
  const { fmtParDevise, formatLiteral } = useCurrency();
  const { t, lang } = useI18n();

  const [period, setPeriod] = useState("30");

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  const isAdmin   = user?.role === "admin";
  const isPartner = user?.role === "partenaire" || isAdmin;
  // Montant retenu pour une réservation : total (admin), part du partenaire sinon.
  const montant = (b) => (isAdmin ? (Number(b.total) || 0) : (Number(b.partnerPayout) || Number(b.total) || 0));

  /* ── Sélection des données selon le rôle ── */
  const allVehicles = isAdmin
    ? vehicles
    : partnerVehicles;

  const allBookings = isAdmin
    ? bookings
    : (partnerBookings || bookings.filter((b) =>
        partnerVehicles.some((v) =>
          String(v.id || v._id) === String(b.vehicleId)
        )
      ));

  const periodDays = Number(period);
  const periodBks  = filterByPeriod(allBookings, periodDays);

  /* ── KPIs ── */
  const totalVehicles   = allVehicles.length;
  const approvedCount   = allVehicles.filter((v) => v.status === "approved").length;
  const pendingCount    = allVehicles.filter((v) => v.status === "pending").length;

  const totalBks        = periodBks.length;
  const completedBks    = periodBks.filter((b) => b.status === "completed");
  const cancelledBks    = periodBks.filter((b) => b.status === "cancelled");
  const activeBks       = periodBks.filter((b) => !["completed","cancelled"].includes(b.status));

  // Revenus et panier moyen par devise (aucune conversion).
  const totalRevenue    = fmtParDevise(completedBks, montant);
  const parDevise = new Map();
  completedBks.forEach((b) => { const x = parDevise.get(deviseDe(b)) || { s: 0, n: 0 }; parDevise.set(deviseDe(b), { s: x.s + montant(b), n: x.n + 1 }); });
  const avgBasket       = parDevise.size
    ? [...parDevise.entries()].sort((a, b) => b[1].s - a[1].s).map(([d, x]) => formatLiteral(x.s / x.n, d)).join(" · ")
    : fmtParDevise([], montant);

  const conversionRate  = totalBks
    ? Math.round((completedBks.length / totalBks) * 100)
    : 0;

  const cancelRate      = totalBks
    ? Math.round((cancelledBks.length / totalBks) * 100)
    : 0;

  /* ── Données pour graphique mensuel (toujours 6 mois) ── */
  const chartData = filterByPeriod(allBookings, 180);

  return (
    <div className={styles.page}>

      {/* ── En-tête ── */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>
            {isAdmin ? t("dst.titreAdmin") : t("dst.titrePartenaire")}
          </h1>
          <p className={styles.sub}>
            {isAdmin
              ? t("dst.sousAdmin")
              : t(approvedCount > 1 ? "dst.sousPartenaire" : "dst.sousPartenaire1", { nom: user?.firstName || t("dst.vosAnnonces"), n: approvedCount })}
          </p>
        </div>
        {/* Sélecteur période */}
        <div className={styles.periodSelector}>
          {PERIODS.map((p) => (
            <button
              key={p.key}
              className={`${styles.periodBtn} ${period === p.key ? styles.periodBtnActive : ""}`}
              onClick={() => setPeriod(p.key)}
            >
              {periodeLibelle(t, p)}
            </button>
          ))}
        </div>
      </div>

      {/* ── KPI Row ── */}
      <div className={styles.kpiRow}>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon} style={{ background: "rgba(30, 58, 110,.10)", color: "#1e3a6e" }}><Ico e="🚗" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{fmtNum(totalVehicles, lang)}</span>
            <span className={styles.kpiLabel}>{t("dst.kpi.vehicules")}</span>
          </div>
          <div className={styles.kpiSub}>
            <span style={{ color: "#10b981" }}><Ico e="✅" /> {t("dst.publies", { n: approvedCount })}</span>
            {pendingCount > 0 && <span style={{ color: "#f59e0b" }}> · <Ico e="⏳" /> {t("dst.enAttente", { n: pendingCount })}</span>}
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon} style={{ background: "rgba(16,185,129,.10)", color: "#10b981" }}><Ico e="💰" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{totalRevenue}</span>
            <span className={styles.kpiLabel}>{t("dst.kpi.revenus")}</span>
          </div>
          <div className={styles.kpiSub}>{t("dst.panierMoyen", { montant: avgBasket })}</div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon} style={{ background: "rgba(59,130,246,.10)", color: "#3b82f6" }}><Ico e="📋" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{fmtNum(totalBks, lang)}</span>
            <span className={styles.kpiLabel}>{t("dst.kpi.reservations")}</span>
          </div>
          <div className={styles.kpiSub}>
            <span style={{ color: "#10b981" }}>{t("dst.terminees", { n: completedBks.length })}</span>
            {" · "}
            <span style={{ color: "#06b6d4" }}>{t("dst.enCours", { n: activeBks.length })}</span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${conversionRate >= 60 ? styles.kpiGood : conversionRate >= 30 ? styles.kpiWarn : styles.kpiDanger}`}>
          <div className={styles.kpiIcon} style={{ background: "rgba(245,158,11,.10)", color: "#f59e0b" }}><Ico e="🎯" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{conversionRate} %</span>
            <span className={styles.kpiLabel}>{t("dst.kpi.conversion")}</span>
          </div>
          <div className={styles.kpiSub}>
            {t("dst.annulationsTaux")} <span style={{ color: "#ef4444" }}>{cancelRate} %</span>
          </div>
        </div>
      </div>

      {/* ── Graphiques row ── */}
      <div className={styles.chartsRow}>
        {/* Barres mensuelles */}
        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <h3>{t("dst.g.mensuels")}</h3>
            <span className={styles.chartSub}>{t("dst.g.sixMois")}</span>
          </div>
          {chartData.length > 0
            ? <MonthlyChart bookings={chartData} montant={montant} fmtParDevise={fmtParDevise} t={t} lang={lang} />
            : <p className={styles.noData}>{t("dst.g.aucune")}</p>
          }
        </div>

        {/* Donut statuts */}
        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <h3>{t("dst.g.statuts")}</h3>
            <span className={styles.chartSub}>{periodeLibelle(t, PERIODS.find((p) => p.key === period))}</span>
          </div>
          {periodBks.length > 0
            ? <StatusDonut bookings={periodBks} t={t} />
            : <p className={styles.noData}>{t("dst.g.aucuneResa")}</p>
          }
        </div>
      </div>

      {/* ── Top véhicules ── */}
      <div className={styles.topCard}>
        <div className={styles.chartHeader}>
          <h3><Ico e="🏆" /> {t("dst.g.top")}</h3>
          <span className={styles.chartSub}>{t("dst.g.classes")}</span>
        </div>
        <TopVehicles bookings={periodBks} montant={montant} fmtParDevise={fmtParDevise} t={t} />
      </div>

      {/* ── Métriques avancées ── */}
      <div className={styles.metricsGrid}>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="📅" /></span>
          <div>
            <span className={styles.metricVal}>{fmtNum(completedBks.length, lang)}</span>
            <span className={styles.metricLbl}>{t("dst.m.terminees")}</span>
          </div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="⚡" /></span>
          <div>
            <span className={styles.metricVal}>{fmtNum(activeBks.length, lang)}</span>
            <span className={styles.metricLbl}>{t("dst.m.enCours")}</span>
          </div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="❌" /></span>
          <div>
            <span className={styles.metricVal}>{fmtNum(cancelledBks.length, lang)}</span>
            <span className={styles.metricLbl}>{t("dst.m.annulations")}</span>
          </div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="📦" /></span>
          <div>
            <span className={styles.metricVal}>{fmtNum(approvedCount, lang)}</span>
            <span className={styles.metricLbl}>{t("dst.m.actives")}</span>
          </div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="💸" /></span>
          <div>
            <span className={styles.metricVal}>{avgBasket}</span>
            <span className={styles.metricLbl}>{t("dst.m.panier")}</span>
          </div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="🎯" /></span>
          <div>
            <span className={styles.metricVal}>{conversionRate} %</span>
            <span className={styles.metricLbl}>{t("dst.kpi.conversion")}</span>
          </div>
        </div>
      </div>

      {/* ── Liens rapides ── */}
      <div className={styles.quickLinks}>
        {isPartner && (
          <>
            <Link to="/vendor/dashboard" className={styles.quickLink}>
              <span><Ico e="🗂️" /></span>
              <span>{t("dst.l.commandes")}</span>
            </Link>
            <Link to="/vendor/publish" className={styles.quickLink}>
              <span><Ico e="📦" /></span>
              <span>{t("dst.l.publications")}</span>
            </Link>
            <Link to="/vendor" className={styles.quickLink}>
              <span><Ico e="➕" /></span>
              <span>{t("dst.l.nouvelle")}</span>
            </Link>
          </>
        )}
        {isAdmin && (
          <Link to="/admin" className={styles.quickLink}>
            <span><Ico e="⚙️" /></span>
            <span>{t("dst.l.admin")}</span>
          </Link>
        )}
        <Link to="/catalogue" className={styles.quickLink}>
          <span><Ico e="🔍" /></span>
          <span>{t("dst.l.catalogue")}</span>
        </Link>
      </div>
    </div>
  );
};

export default DashboardStats;
