import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import styles from "./IEClientDashboard.module.css";
import { useI18n } from "../context/I18nContext";
import { localeDe, libelleOu } from "../utils/localeLangue";

// Dashboard du transitaire/agent assigné (restructuration logistique
// Import/Export, 2026-09) — distinct de IEClientDashboard (l'acheteur) et
// d'ImporterDashboard (le vendeur/partenaire de l'annonce) : un transitaire
// externe n'est ni l'un ni l'autre, seulement la personne à qui la logistique
// de CE dossier précis a été confiée (voir IETransaction.assignment côté
// serveur). Réutilise le même module CSS que IEClientDashboard — même
// famille de pages, aucun style dédié nécessaire.

const fmtDate = (d, lang) =>
  d ? new Date(d).toLocaleDateString(localeDe(lang), { day: "2-digit", month: "short", year: "numeric" }) : "—";

const STATUS_CFG = {
  in_escrow:  { label: "Paiement confirmé — à préparer", icon: "✅", color: "#059669", bg: "#ecfdf5" },
  preparing:  { label: "Préparation export",           icon: "📦", color: "#1e3a6e", bg: "#f0f4ff" },
  shipped:    { label: "Expédié",                      icon: "🚢", color: "#2563eb", bg: "#eff6ff" },
  in_transit: { label: "En transit",                   icon: "🌍", color: "#2563eb", bg: "#eff6ff" },
  delivered:  { label: "Livré",                        icon: "📬", color: "#d97706", bg: "#fffbeb" },
  completed:  { label: "Terminé",                      icon: "⭐", color: "#94a3b8", bg: "#f1f5f9" },
  // Un dossier assigné peut aussi basculer sur ces états (litige ouvert pendant
  // le transit, fonds libérés, annulation) : sans eux, le transitaire lisait
  // « 📋 disputed » ou « 📋 funds_released » en anglais brut.
  funds_released: { label: "Exportateur réglé",            icon: "💰", color: "#059669", bg: "#ecfdf5" },
  disputed:       { label: "Litige en cours",          icon: "⚠️", color: "#dc2626", bg: "#fef2f2" },
  cancelled:      { label: "Annulé",                   icon: "🚫", color: "#94a3b8", bg: "#f1f5f9" },
};

// Libellés propres à cette page (sinon ceux de la page de l'acheteur).
const CLE_ASSIGNE = { in_escrow: "iec.as.st.in_escrow", delivered: "iec.as.st.delivered", cancelled: "iec.as.st.cancelled" };

function AssignedCard({ tx }) {
  const { t, lang } = useI18n();
  const cfg = STATUS_CFG[tx.status] || { label: tx.status, icon: "📋", color: "#64748b", bg: "#f8fafc" };
  const needsInspection = tx.documents?.inspectionDocs?.status === "en_attente";

  return (
    <Link to={`/import-export/transaction/${tx._id}`} className={styles.txCard}>
      <div className={styles.txImg}>
        {tx.listing?.mainPhoto ? <img src={tx.listing.mainPhoto} alt="" loading="lazy" decoding="async" /> : <span><Ico e="🚗" /></span>}
        {needsInspection && <div className={styles.urgentBadge}>{t("iec.as.inspection")}</div>}
      </div>

      <div className={styles.txBody}>
        <div className={styles.txTop}>
          <p className={styles.txTitle}>{tx.listing?.title || t("iec.vehicule")}</p>
          <span className={styles.txStatus} style={{ color: cfg.color, background: cfg.bg }}><Ico e={cfg.icon} /> {STATUS_CFG[tx.status] ? libelleOu(t, CLE_ASSIGNE[tx.status] || `iec.st.${tx.status}`, cfg.label) : cfg.label}</span>
        </div>

        <p className={styles.txMeta}>
          {tx.listing?.make} {tx.listing?.model} {tx.listing?.year}
          {tx.listing?.sourceCountry && <> · <Ico e="🌍" /> {tx.listing.sourceCountry}</>}
          {tx.destCountry && <> → {tx.destCountry}</>}
        </p>

        <div className={styles.txFooter}>
          <div className={styles.txPartner}>
            <span>{tx.client?.firstName?.[0] || ""}{tx.client?.lastName?.[0] || ""}</span>
            <p>{t("iec.as.client", { nom: `${tx.client?.firstName || ""} ${tx.client?.lastName || ""}` })}</p>
          </div>
          <div className={styles.txRight}>
            <span className={styles.txDate}>{fmtDate(tx.createdAt, lang)}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function IEAssignedTransactions() {
  const { t } = useI18n();
  const { token } = useAuth();
  const navigate   = useNavigate();

  const [txList,  setTxList]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);
  const [total,   setTotal]   = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/import-export/transactions/assigned?limit=50", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Erreur ${res.status}`);
      const d = await res.json();
      setTxList(d.transactions || []);
      setTotal(d.total || 0);
    } catch (err) {
      console.error("IEAssignedTransactions:", err);
      setError(t("iec.as.erreur"));
    } finally {
      setLoading(false);
    }
  }, [token, t]);

  useEffect(() => {
    if (!token) { navigate("/login", { state: { from: { pathname: "/import-export/assigned" } } }); return; }
    load();
  }, [load, token, navigate]);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("iec.as.titre")}</h1>
          <p className={styles.sub}>{t("iec.as.sub")}</p>
        </div>
      </div>

      {error && (
        <div className={styles.urgentAlert} style={{ borderColor: "#fca5a5", background: "#fef2f2" }}>
          <span><Ico e="⚠" /></span>
          <div>
            <strong style={{ color: "#dc2626" }}>{t("iec.erreurTitre")}</strong>
            <p style={{ color: "#991b1b" }}>{error}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className={styles.grid}>
          {[...Array(3)].map((_, i) => <div key={i} className={styles.skeleton} />)}
        </div>
      ) : txList.length === 0 ? (
        <div className={styles.empty}>
          <span><Ico e="📦" /></span>
          <h3>{t("iec.as.aucun")}</h3>
          <p>{t("iec.as.notifie")}</p>
        </div>
      ) : (
        <>
          <p className={styles.count}>{t(total > 1 ? "iec.as.nb" : "iec.as.nb1", { n: total })}</p>
          <div className={styles.grid}>
            {txList.map((tx) => <AssignedCard key={tx._id} tx={tx} />)}
          </div>
        </>
      )}
    </div>
  );
}
