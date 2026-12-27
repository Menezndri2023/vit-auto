import Ico from "../components/Icone/Ico";
import { useEffect, useState, useCallback } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { pointsToUSD, MAX_LOYALTY_BALANCE_POINTS } from "../constants/loyalty";
import LoyaltyTierBadge from "../components/LoyaltyTierBadge/LoyaltyTierBadge";
import styles from "./Loyalty.module.css";
import { lienPublic } from "../utils/origineApi.js";
import { useI18n } from "../context/I18nContext";
import { dateLangue } from "../utils/localeLangue";

// Motifs connus : traduits par `fid.r.<motif>` (2026-12-27).
const MOTIFS = ["booking_completed", "booking_redeemed", "booking_creation_failed", "booking_admin_rejected"];

// Avantages des paliers, rédigés par le serveur (server/constants/loyaltyTiers.js) :
// traduits par leur texte français, affichés tels quels s'ils sont inconnus.
const AVANTAGES = {
  "Points sur chaque commande complétée": "fid.perk.points",
  "+25% de points sur chaque commande": "fid.perk.plus25",
  "+50% de points sur chaque commande": "fid.perk.plus50",
  "Support prioritaire": "fid.perk.support",
  "Avantages exclusifs Founding": "fid.perk.founding",
};

// Le "reason" d'un bonus de parrainage encode l'id du filleul
// (`referral_<clientId>`, voir bookingController.awardReferralBonusIfEligible)
// pour garantir qu'un même filleul ne peut jamais déclencher deux fois le
// bonus — jamais un libellé fixe à faire correspondre dans REASON_LABEL.
// Un ajustement décidé par l'équipe porte son motif en clair après le préfixe
// (voir MANUAL_ADJUSTMENT_PREFIX côté serveur) : le client doit lire POURQUOI
// son solde a bougé, pas un code interne.
const reasonLabel = (t, reason) => {
  if (reason?.startsWith("referral_")) return t("fid.r.referral");
  if (reason?.startsWith("admin_adjust:")) return t("fid.r.adjust", { motif: reason.slice("admin_adjust:".length) });
  return MOTIFS.includes(reason) ? t(`fid.r.${reason}`) : reason;
};

const TYPE_STYLE = {
  credit:   { emoji: "➕", className: "credit" },
  debit:    { emoji: "➖", className: "debit" },
  rollback: { emoji: "↩️", className: "rollback" },
  referral: { emoji: "🎉", className: "credit" },
};

export default function Loyalty() {
  const { isAuthenticated, authFetch, user } = useAuth();
  const { success: toastSuccess } = useToast();
  const { t, lang } = useI18n();
  // Valeur du solde dans la devise du pays du client (grille fidélité, lot
  // 3b-2) quand le serveur la donne ; sinon l'ancien affichage converti.
  const { fmtUSD, formatLiteral } = useCurrency();
  const [status,  setStatus]  = useState(null);
  const [tiers,   setTiers]   = useState([]);
  const [history, setHistory] = useState([]);
  const [page,    setPage]    = useState(1);
  const [pages,   setPages]   = useState(1);
  const [loading, setLoading] = useState(true);

  const loadStatus = useCallback(async () => {
    try {
      const [statusRes, tiersRes] = await Promise.all([
        authFetch("/api/loyalty/me"),
        authFetch("/api/loyalty/tiers"),
      ]);
      if (statusRes.ok) setStatus(await statusRes.json());
      if (tiersRes.ok) setTiers((await tiersRes.json()).tiers || []);
    } catch { /* écran vide affiché par défaut */ }
    setLoading(false);
  }, [authFetch]);

  const loadHistory = useCallback(async (p) => {
    try {
      const res = await authFetch(`/api/loyalty/me/history?page=${p}&limit=10`);
      if (res.ok) {
        const data = await res.json();
        setHistory(data.transactions || []);
        setPages(data.pages || 1);
      }
    } catch { /* liste vide affichée par défaut */ }
  }, [authFetch]);

  useEffect(() => { loadStatus(); }, [loadStatus]);
  useEffect(() => { loadHistory(page); }, [loadHistory, page]);

  if (!isAuthenticated) return <Navigate to="/login" state={{ from: { pathname: "/loyalty" } }} replace />;

  if (loading) return <div className={styles.page}><div className={styles.skeleton} /></div>;

  const tier = status?.tier;
  const nextTier = status?.nextTier;
  const progressPct = nextTier
    ? Math.min(100, Math.round(((status.lifetimePoints - (tier?.minLifetimePoints || 0)) / (nextTier.minLifetimePoints - (tier?.minLifetimePoints || 0))) * 100))
    : 100;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1><Ico e="🎁" /> {t("fid.title")}</h1>
        <p>{t("fid.intro")}</p>
      </div>

      <div className={styles.statusCard}>
        <div className={styles.statusTop}>
          {tier && <LoyaltyTierBadge tierKey={tier.key} label={tier.label} size="lg" />}
          <div className={styles.balances}>
            <div>
              <strong>{status?.points ?? 0}</strong>
              {/* La valeur du solde était affichée en dollars, symbole en dur :
                  un client ivoirien lisait « ≈ 3.00 $ » pour une remise qu'il
                  paiera en francs CFA. On convertit dans SA devise (fmtUSD
                  applique le taux du jour), comme partout ailleurs sur le site.
                  `pointsValueUSD` vient du serveur — le taux de conversion des
                  points n'est plus réécrit ici. */}
              <span>{t("fid.available", { valeur: status?.devise && status?.valeurSolde != null ? formatLiteral(status.valeurSolde, status.devise) : fmtUSD(status?.pointsValueUSD ?? pointsToUSD(status?.points)) })}</span>
              {/* Un solde qui cesse de grimper sans explication ressemble à un
                  bug. Le plafond n'est annoncé qu'une fois atteint, pour ne pas
                  encombrer l'écran des clients que ça ne concerne pas. */}
              {(status?.points ?? 0) >= (status?.maxBalance ?? MAX_LOYALTY_BALANCE_POINTS) && (
                <span style={{ color: "#b45309" }}>
                  {t("fid.max", { n: status?.maxBalance ?? MAX_LOYALTY_BALANCE_POINTS })}
                </span>
              )}
            </div>
            <div>
              <strong>{status?.lifetimePoints ?? 0}</strong>
              <span>{t("fid.lifetime")}</span>
            </div>
          </div>
        </div>

        {nextTier ? (
          <div className={styles.progressBlock}>
            <div className={styles.progressLabel}>
              {t("fid.toNext", { n: status.pointsToNextTier, palier: t(`fid.tier.${nextTier.key}`) === `fid.tier.${nextTier.key}` ? nextTier.label : t(`fid.tier.${nextTier.key}`) })}
            </div>
            <div className={styles.progressBar}>
              <div className={styles.progressFill} style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        ) : (
          <div className={styles.progressLabel}><Ico e="🏆" /> {t("fid.top")}</div>
        )}
      </div>

      {user?.referralCode && (
        <div className={styles.statusCard}>
          <div className={styles.progressLabel} style={{ marginBottom: 10 }}>
            <Ico e="🎁" /> {t("fid.referral")}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <code style={{ background: "#f1f5f9", padding: "8px 14px", borderRadius: 8, fontWeight: 700, letterSpacing: 1 }}>
              {user.referralCode}
            </code>
            <button
              type="button"
              onClick={() => {
                const link = lienPublic(`/register?ref=${user.referralCode}`);
                navigator.clipboard?.writeText(link).then(() => toastSuccess(t("fid.copied")));
              }}
              style={{ background: "#0f1b3f", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontWeight: 700, cursor: "pointer" }}
            >
              <Ico e="📋" /> {t("fid.copy")}
            </button>
          </div>
        </div>
      )}

      <h2 className={styles.sectionTitle}>{t("fid.tiers")}</h2>
      <div className={styles.tierGrid}>
        {tiers.map((p) => (
          <div key={p.key} className={`${styles.tierCard} ${p.key === tier?.key ? styles.tierCardActive : ""}`}>
            <LoyaltyTierBadge tierKey={p.key} label={p.label} />
            <p className={styles.tierThreshold}>
              {p.minLifetimePoints === 0 ? t("fid.fromStart") : t("fid.from", { n: p.minLifetimePoints })}
            </p>
            <p className={styles.tierMultiplier}>{t("fid.mult", { m: p.multiplier })}</p>
            <ul>
              {p.perks.map((perk) => <li key={perk}>{AVANTAGES[perk] ? t(AVANTAGES[perk]) : perk}</li>)}
            </ul>
          </div>
        ))}
      </div>

      <h2 className={styles.sectionTitle}>{t("fid.history")}</h2>
      {history.length === 0 ? (
        <p className={styles.empty}>{t("fid.noHistory")}</p>
      ) : (
        <>
          <div className={styles.historyList}>
            {history.map((tx) => {
              const style = TYPE_STYLE[tx.type] || TYPE_STYLE.credit;
              return (
                <div key={tx._id} className={styles.historyRow}>
                  <span className={`${styles.historyIcon} ${styles[style.className]}`}><Ico e={style.emoji} /></span>
                  <div className={styles.historyInfo}>
                    <strong>{reasonLabel(t, tx.reason)}</strong>
                    <span>{dateLangue(tx.createdAt, lang, { day: "2-digit", month: "long", year: "numeric" })}</span>
                  </div>
                  <span className={`${styles.historyPoints} ${styles[style.className]}`}>
                    {tx.type === "debit" ? "-" : "+"}{tx.points}
                  </span>
                </div>
              );
            })}
          </div>
          {pages > 1 && (
            <div className={styles.pagination}>
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t("esp.prev")}</button>
              <span>{t("esp.page", { p: page, n: pages })}</span>
              <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{t("esp.next")}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
