import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import styles from "./InsuranceRequest.module.css";
import { useI18n } from "../context/I18nContext";
import { libelleOu } from "../utils/localeLangue";

const TYPE_OPTIONS = [
  { value: "auto",          label: "Assurance auto (véhicule personnel)" },
  { value: "location",      label: "Assurance location (véhicule loué)" },
  { value: "import_export", label: "Assurance import/export" },
];

const STATUS_LABELS = {
  pending:  { l: "🔍 En attente",  c: "#d97706", bg: "#fef3c7" },
  approved: { l: "✅ Approuvée",   c: "#10b981", bg: "#d1fae5" },
  rejected: { l: "❌ Refusée",     c: "#dc2626", bg: "#fee2e2" },
};

export default function InsuranceRequest() {
  const { t } = useI18n();
  const { isAuthenticated, token } = useAuth();
  // Prime tenue dans sa devise (champ `devise`, DH au Maroc) : affichée telle
  // quelle ; une ancienne demande sans devise s'affiche comme avant.
  const { fmtResa } = useCurrency();
  const typeLibelle = (v) => { const o = TYPE_OPTIONS.find((x) => x.value === v); return o ? libelleOu(t, `as.t.${v}`, o.label) : v; };
  const moisLibelle = (n) => t(Number(n) > 1 ? "as.mois" : "as.mois1", { n });
  const navigate = useNavigate();

  const [form, setForm] = useState({ type: "auto", vehicleInfo: "", coveragePeriodMonths: 12, notes: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [myRequests, setMyRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadMine = useCallback(async () => {
    if (!token) { setLoading(false); return; }
    try {
      const r = await fetch("/api/insurance/mine", { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setMyRequests((await r.json()).requests || []);
    } catch { /* ignore */ }
    setLoading(false);
  }, [token]);

  useEffect(() => { loadMine(); }, [loadMine]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) { navigate("/login", { state: { from: { pathname: "/insurance-request" } } }); return; }
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const r = await fetch("/api/insurance", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.message || t("si.dem.e.envoi")); return; }
      setForm({ type: "auto", vehicleInfo: "", coveragePeriodMonths: 12, notes: "" });
      loadMine();
    } catch {
      setError(t("si.dem.e.serveur"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1><Ico e="🔒" /> {t("as.titre")}</h1>
        <p>{t("as.intro")}</p>
      </div>

      <div className={styles.grid}>
        <form className={styles.form} onSubmit={handleSubmit}>
          <h2>{t("si.dem.nouvelle")}</h2>
          <label>{t("as.type")}</label>
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{typeLibelle(o.value)}</option>)}
          </select>

          <label>{t("si.dem.vehicule")}</label>
          <input
            placeholder={t("si.dem.vehiculeEx")}
            value={form.vehicleInfo}
            onChange={(e) => setForm({ ...form, vehicleInfo: e.target.value })}
          />

          <label>{t("as.duree")}</label>
          <select value={form.coveragePeriodMonths} onChange={(e) => setForm({ ...form, coveragePeriodMonths: Number(e.target.value) })}>
            <option value={1}>{moisLibelle(1)}</option>
            <option value={6}>{moisLibelle(6)}</option>
            <option value={12}>{moisLibelle(12)}</option>
            <option value={24}>{moisLibelle(24)}</option>
          </select>

          <label>{t("si.dem.infos")}</label>
          <textarea
            placeholder={t("as.notesEx")}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />

          {error && <div className={styles.error}>{error}</div>}

          <button type="submit" disabled={submitting}>
            {submitting ? t("si.dem.envoi") : isAuthenticated ? t("si.dem.envoyer") : t("si.dem.seConnecterContinuer")}
          </button>
        </form>

        <div className={styles.history}>
          <h2>{t("si.dem.mes")}</h2>
          {!isAuthenticated ? (
            <p className={styles.muted}>{t("si.dem.connectez")} <Link to="/login">{t("si.dem.seConnecter")}</Link></p>
          ) : loading ? (
            <p className={styles.muted}>{t("si.chargement")}</p>
          ) : myRequests.length === 0 ? (
            <p className={styles.muted}>{t("si.dem.aucune")}</p>
          ) : (
            <div className={styles.list}>
              {myRequests.map((r) => {
                const st = STATUS_LABELS[r.status] || { l: r.status, c: "#475569", bg: "#f1f5f9" };
                const aRegler = r.status === "approved" && r.premium != null && !r.isPaid;
                return (
                  <div key={r._id} className={styles.item} style={{ flexDirection: "column", alignItems: "stretch" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                      <div>
                        <strong>{typeLibelle(r.type)}</strong>
                        <div className={styles.itemMeta}>{r.vehicleInfo || "—"} · {moisLibelle(r.coveragePeriodMonths)}</div>
                        {r.status === "approved" && r.premium != null && (
                          <div className={styles.premium}>
                            {t("as.prime", { montant: fmtResa(r, r.premium) })}{r.isPaid ? <> — <Ico e="✅" /> {t("as.payee")}</> : ""}
                            {r.isPaid && (
                              <button
                                type="button"
                                style={{ marginLeft: 10, background: "none", border: "none", color: "#1e3a6e", cursor: "pointer", textDecoration: "underline", fontSize: ".82rem" }}
                                onClick={async () => {
                                  const res = await fetch(`/api/insurance/${r._id}/receipt`, { headers: { Authorization: `Bearer ${token}` } });
                                  if (!res.ok) return;
                                  const blob = await res.blob();
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url; a.download = `recu-assurance-${r._id}.pdf`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                              >
                                <Ico e="📥" /> {t("si.dem.recu")}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <span className={styles.badge} style={{ color: st.c, background: st.bg }}>{libelleOu(t, `si.dem.st.${r.status}`, st.l)}</span>
                    </div>

                    {aRegler && (
                      // Référentiel financier v1.0 : VIT AUTO n'encaisse aucune
                      // prime pour le compte d'un assureur (route de paiement
                      // fermée, 403 HORS_PERIMETRE) — le client règle l'assureur.
                      <p className={styles.muted} style={{ marginTop: 8 }}>
                        {t("as.direct")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
