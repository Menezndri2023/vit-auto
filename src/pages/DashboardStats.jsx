import Ico from "../components/Icone/Ico";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { useI18n } from "../context/I18nContext";
import { localeDe } from "../utils/localeLangue";
import styles from "./DashboardStats.module.css";

// Page des statistiques (/stats) — les VRAIS chiffres (29/12/2026) : tous les
// services (location, chauffeur, loisirs, pièces, leasing, essai, vente,
// import-export, logistique), lus côté serveur dans le registre unique des
// transactions (GET /api/analytics/transactions) — la plateforme entière pour
// l'administration, ses propres transactions pour un partenaire. Chaque
// montant reste dans sa devise : affiché par devise, jamais converti ni
// additionné entre devises. Avant : les seules réservations du compte
// connecté, lues comme des dollars puis converties.

const PERIODES = ["7", "30", "90", "365"];
const STATUTS = [
  { cle: "terminee", couleur: "#10b981" },
  { cle: "en_cours", couleur: "#3b82f6" },
  { cle: "annulee", couleur: "#ef4444" },
  { cle: "litige", couleur: "#f59e0b" },
];
const SERVICES = ["location", "chauffeur", "loisirs", "pieces", "leasing", "essai", "vente", "import_export", "logistique"];
const COULEURS_TOP = ["#ff4d2d", "#f59e0b", "#10b981", "#1e3a6e", "#0ea5e9"];

const fmtNum = (n, lang) => Number(n || 0).toLocaleString(localeDe(lang));

/* ── Barres mensuelles : hauteur dans la devise principale, infobulle par devise ── */
function GraphiqueMensuel({ mois, montants, t, lang }) {
  const principale = useMemo(() => {
    const tot = {};
    mois.forEach((m) => Object.entries(m.volume).forEach(([d, v]) => { tot[d] = (tot[d] || 0) + v; }));
    return Object.entries(tot).sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [mois]);
  const max = Math.max(...mois.map((m) => m.volume[principale] || 0), 1);
  return (
    <div className={styles.chartWrap}>
      <div className={styles.chartBars}>
        {mois.map((m) => {
          const [a, mm] = m.mois.split("-").map(Number);
          const pct = Math.max(((m.volume[principale] || 0) / max) * 100, m.terminees > 0 ? 4 : 0);
          return (
            <div key={m.mois} className={styles.barCol}>
              <span className={styles.barTooltip}>{montants(m.volume)}</span>
              <div className={styles.barOuter}><div className={styles.barInner} style={{ height: `${pct}%` }} /></div>
              <span className={styles.barLabel}>{new Date(a, mm - 1, 1).toLocaleDateString(localeDe(lang), { month: "short" })}</span>
              <span className={styles.barCount}>{t("dst.transCourt", { n: m.terminees })}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Anneau des statuts ── */
function AnneauStatuts({ parStatut, t }) {
  const total = Object.values(parStatut).reduce((a, b) => a + b, 0) || 1;
  const r = 40, circ = 2 * Math.PI * r;
  let cumul = 0;
  const segments = STATUTS.filter((s) => parStatut[s.cle] > 0).map((s) => {
    const pct = (parStatut[s.cle] / total) * 100;
    const seg = { ...s, count: parStatut[s.cle], pct, start: cumul };
    cumul += pct;
    return seg;
  });
  return (
    <div className={styles.donutWrap}>
      <svg width="120" height="120" viewBox="0 0 120 120" className={styles.donutSvg}>
        {segments.map((s) => (
          <circle key={s.cle} r={r} cx={60} cy={60} fill="none" stroke={s.couleur} strokeWidth="20"
            strokeDasharray={`${(s.pct / 100) * circ} ${circ - (s.pct / 100) * circ}`} strokeDashoffset={circ - (s.start / 100) * circ}
            style={{ transform: "rotate(-90deg)", transformOrigin: "60px 60px" }} />
        ))}
        <text x="60" y="55" textAnchor="middle" fontSize="18" fontWeight="900" fill="#0f1b3f">{total}</text>
        <text x="60" y="70" textAnchor="middle" fontSize="9" fill="#8493b0">{t("dst.total")}</text>
      </svg>
      <div className={styles.donutLegend}>
        {segments.map((s) => (
          <div key={s.cle} className={styles.legendItem}>
            <span className={styles.legendDot} style={{ background: s.couleur }} />
            <span className={styles.legendLabel}>{t(`dst.statut.${s.cle}`)}</span>
            <span className={styles.legendCount}>{s.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const DashboardStats = () => {
  const { user, authFetch } = useAuth();
  const { formatLiteral, fmtParDevise } = useCurrency();
  const { t, lang } = useI18n();
  const [periode, setPeriode] = useState("30");
  const [exportEnCours, setExportEnCours] = useState(false);
  const [erreurExport, setErreurExport] = useState("");
  // Export du registre des transactions (CSV, chaque montant dans sa devise).
  const exporter = async () => {
    setExportEnCours(true); setErreurExport("");
    try {
      const r = await authFetch(`/api/analytics/transactions.csv?jours=${periode}`);
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = `vit-auto-transactions-${periode}j.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch { setErreurExport(t("dst.exportErreur")); }
    finally { setExportEnCours(false); }
  };
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");

  const isAdmin = user?.role === "admin";
  const isPartner = user?.role === "partenaire" || isAdmin;

  useEffect(() => {
    let actif = true;
    setErreur("");
    authFetch(`/api/analytics/transactions?jours=${periode}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!actif) return;
        if (r.ok) setDonnees(d); else setErreur(d.message || t("dst.erreur"));
      })
      .catch(() => actif && setErreur(t("dst.erreur")));
    return () => { actif = false; };
  }, [authFetch, periode, t]);

  // Montants par devise, chacun dans la sienne : « 153 080 DH · 12 150 € ».
  const montants = (parDevise) => {
    const e = Object.entries(parDevise || {});
    return e.length ? e.map(([d, m]) => formatLiteral(m, d)).join(" · ") : fmtParDevise([], () => 0);
  };
  const periodeLibelle = (p) => t(`dst.p.${p}`);

  if (!donnees) {
    return <div className={styles.page}><p className={styles.noData}>{erreur || t("dst.chargement")}</p></div>;
  }

  const d = donnees;
  const ps = d.parStatut || {};
  const services = SERVICES.filter((s) => d.parService?.[s]);
  const commissionsEtat = (etat) => montants(d.commissions?.parEtat?.[etat]);

  return (
    <div className={styles.page}>
      {/* ── En-tête ── */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{isAdmin ? t("dst.titreAdmin") : t("dst.titrePartenaire")}</h1>
          <p className={styles.sub}>
            {isAdmin
              ? t("dst.sousAdmin")
              : t(d.offres?.publiees > 1 ? "dst.sousPartenaire" : "dst.sousPartenaire1", { nom: user?.firstName || t("dst.vosAnnonces"), n: d.offres?.publiees || 0 })}
          </p>
        </div>
        <div className={styles.periodSelector}>
          {PERIODES.map((p) => (
            <button key={p} className={`${styles.periodBtn} ${periode === p ? styles.periodBtnActive : ""}`} onClick={() => setPeriode(p)}>
              {periodeLibelle(p)}
            </button>
          ))}
          <button type="button" className={styles.periodBtn} onClick={exporter} disabled={exportEnCours} data-testid="exporter-transactions">
            {exportEnCours ? t("dst.exportEnCours") : t("dst.exporter")}
          </button>
        </div>
      </div>
      {erreurExport && <p className={styles.noData}>{erreurExport}</p>}
      {erreur && <p className={styles.noData}>{erreur}</p>}
      <p className={styles.sub}>{t("dst.devisesNote")}</p>

      {/* ── Indicateurs ── */}
      <div className={styles.kpiRow}>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon} style={{ background: "rgba(16,185,129,.10)", color: "#10b981" }}><Ico e="💰" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{montants(d.volumeTermine)}</span>
            <span className={styles.kpiLabel}>{isAdmin ? t("dst.kpi.volume") : t("dst.kpi.revenus")}</span>
          </div>
          <div className={styles.kpiSub}>{t("dst.panierMoyen", { montant: montants(d.panierMoyen) })}</div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon} style={{ background: "rgba(59,130,246,.10)", color: "#3b82f6" }}><Ico e="📋" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{fmtNum(d.transactions, lang)}</span>
            <span className={styles.kpiLabel}>{t("dst.kpi.transactions")}</span>
          </div>
          <div className={styles.kpiSub}>
            <span style={{ color: "#10b981" }}>{t("dst.terminees", { n: ps.terminee || 0 })}</span>
            {" · "}
            <span style={{ color: "#06b6d4" }}>{t("dst.enCours", { n: ps.en_cours || 0 })}</span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIcon} style={{ background: "rgba(6,182,212,.10)", color: "#06b6d4" }}><Ico e="⏳" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{montants(d.montantEnCours)}</span>
            <span className={styles.kpiLabel}>{t("dst.kpi.enCours")}</span>
          </div>
          <div className={styles.kpiSub}>{t("dst.kpi.enCoursAide")}</div>
        </div>

        <div className={`${styles.kpiCard} ${d.tauxConversion >= 60 ? styles.kpiGood : d.tauxConversion >= 30 ? styles.kpiWarn : styles.kpiDanger}`}>
          <div className={styles.kpiIcon} style={{ background: "rgba(245,158,11,.10)", color: "#f59e0b" }}><Ico e="🎯" /></div>
          <div className={styles.kpiBody}>
            <span className={styles.kpiValue}>{d.tauxConversion} %</span>
            <span className={styles.kpiLabel}>{t("dst.kpi.conversion")}</span>
          </div>
          <div className={styles.kpiSub}>
            {t("dst.annulationsTaux")} <span style={{ color: "#ef4444" }}>{d.tauxAnnulation} %</span>
          </div>
        </div>
      </div>

      {/* ── Commissions VIT AUTO (registre des commissions) ── */}
      <div className={styles.topCard}>
        <div className={styles.chartHeader}>
          <h3><Ico e="🧾" /> {isAdmin ? t("dst.c.titreAdmin") : t("dst.c.titrePartenaire")}</h3>
          <span className={styles.chartSub}>{t("dst.c.source")}</span>
        </div>
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}><div><span className={styles.metricVal}>{montants(d.commissions?.total)}</span><span className={styles.metricLbl}>{t("dst.c.total")}</span></div></div>
          <div className={styles.metricCard}><div><span className={styles.metricVal}>{commissionsEtat("pending")}</span><span className={styles.metricLbl}>{t("dst.c.pending")}</span></div></div>
          <div className={styles.metricCard}><div><span className={styles.metricVal}>{commissionsEtat("confirmed")}</span><span className={styles.metricLbl}>{t("dst.c.confirmed")}</span></div></div>
          <div className={styles.metricCard}><div><span className={styles.metricVal}>{commissionsEtat("paid")}</span><span className={styles.metricLbl}>{t("dst.c.paid")}</span></div></div>
        </div>
      </div>

      {/* ── Graphiques ── */}
      <div className={styles.chartsRow}>
        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <h3>{t("dst.g.mensuels")}</h3>
            <span className={styles.chartSub}>{t("dst.g.sixMois")}</span>
          </div>
          {d.detailVerrouille
            ? <p className={styles.noData}>{d.detailVerrouille}</p>
            : d.parMois?.some((m) => m.terminees > 0)
              ? <GraphiqueMensuel mois={d.parMois} montants={montants} t={t} lang={lang} />
              : <p className={styles.noData}>{t("dst.g.aucune")}</p>}
        </div>
        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <h3>{t("dst.g.statuts")}</h3>
            <span className={styles.chartSub}>{periodeLibelle(periode)}</span>
          </div>
          {d.transactions > 0 ? <AnneauStatuts parStatut={ps} t={t} /> : <p className={styles.noData}>{t("dst.g.aucuneTransaction")}</p>}
        </div>
      </div>

      {/* ── Par service ── */}
      <div className={styles.topCard}>
        <div className={styles.chartHeader}>
          <h3><Ico e="🗂️" /> {t("dst.s.titre")}</h3>
          <span className={styles.chartSub}>{periodeLibelle(periode)}</span>
        </div>
        {services.length === 0 ? <p className={styles.noData}>{t("dst.g.aucuneTransaction")}</p> : (
          <div className={styles.topList}>
            {services.map((s) => {
              const x = d.parService[s];
              return (
                <div key={s} className={styles.topItem}>
                  <div className={styles.topBody}>
                    <div className={styles.topNameRow}>
                      <span className={styles.topName}>{t(`dst.service.${s}`)}</span>
                      <span className={styles.topRevenue}>{s === "logistique" ? t("dst.s.declare", { montant: montants(x.volume) }) : montants(x.volume)}</span>
                    </div>
                    <span className={styles.topCount}>
                      {t("dst.s.detail", { total: x.total, terminees: x.terminees, enCours: x.enCours, annulees: x.annulees })}
                      {x.litiges > 0 ? ` · ${t("dst.s.litiges", { n: x.litiges })}` : ""}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {Object.keys(d.logistiqueDeclaree || {}).length > 0 && <p className={styles.chartSub}>{t("dst.s.logistiqueNote")}</p>}
      </div>

      {/* ── Classement ── */}
      <div className={styles.topCard}>
        <div className={styles.chartHeader}>
          <h3><Ico e="🏆" /> {t("dst.g.top")}</h3>
          <span className={styles.chartSub}>{t("dst.g.classes")}</span>
        </div>
        {d.detailVerrouille ? <p className={styles.noData}>{d.detailVerrouille}</p>
          : !d.classement?.length ? <p className={styles.noData}>{t("dst.aucuneDonneePeriode")}</p> : (
            <div className={styles.topList}>
              {d.classement.map((v, i) => (
                <div key={`${v.service}-${v.libelle}`} className={styles.topItem}>
                  <span className={styles.topRank}>{i + 1}</span>
                  <div className={styles.topBody}>
                    <div className={styles.topNameRow}>
                      <span className={styles.topName}>{v.libelle}</span>
                      <span className={styles.topRevenue}>{montants(v.volume)}</span>
                    </div>
                    <div className={styles.topBar}><div className={styles.topBarFill} style={{ width: `${(v.terminees / d.classement[0].terminees) * 100}%`, background: COULEURS_TOP[i] || "#94a3b8" }} /></div>
                    <span className={styles.topCount}>{t(`dst.service.${v.service}`)} · {t(v.terminees > 1 ? "dst.transactionsN" : "dst.transaction1", { n: v.terminees })}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
      </div>

      {/* ── Offres ── */}
      <div className={styles.metricsGrid}>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="📦" /></span>
          <div><span className={styles.metricVal}>{fmtNum(d.offres?.publiees, lang)}</span><span className={styles.metricLbl}>{t("dst.m.actives")}</span></div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="⏳" /></span>
          <div><span className={styles.metricVal}>{fmtNum(d.offres?.enAttente, lang)}</span><span className={styles.metricLbl}>{t("dst.m.enAttente")}</span></div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="❌" /></span>
          <div><span className={styles.metricVal}>{fmtNum(ps.annulee, lang)}</span><span className={styles.metricLbl}>{t("dst.m.annulations")}</span></div>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricIcon}><Ico e="⚖️" /></span>
          <div><span className={styles.metricVal}>{fmtNum(ps.litige, lang)}</span><span className={styles.metricLbl}>{t("dst.m.litiges")}</span></div>
        </div>
      </div>

      {/* ── Liens rapides ── */}
      <div className={styles.quickLinks}>
        {isPartner && !isAdmin && (
          <>
            <Link to="/vendor/dashboard" className={styles.quickLink}><span><Ico e="🗂️" /></span><span>{t("dst.l.commandes")}</span></Link>
            <Link to="/vendor/publish" className={styles.quickLink}><span><Ico e="📦" /></span><span>{t("dst.l.publications")}</span></Link>
            <Link to="/vendor" className={styles.quickLink}><span><Ico e="➕" /></span><span>{t("dst.l.nouvelle")}</span></Link>
          </>
        )}
        {isAdmin && (
          <Link to="/admin" className={styles.quickLink}><span><Ico e="⚙️" /></span><span>{t("dst.l.admin")}</span></Link>
        )}
        <Link to="/catalogue" className={styles.quickLink}><span><Ico e="🔍" /></span><span>{t("dst.l.catalogue")}</span></Link>
      </div>
    </div>
  );
};

export default DashboardStats;
