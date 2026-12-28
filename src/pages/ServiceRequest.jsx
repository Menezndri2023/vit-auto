import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import styles from "./InsuranceRequest.module.css";
import { useI18n } from "../context/I18nContext";

// Une seule page générique pour les catégories "entièrement neuves" de la
// plateforme de services (inspection/transport/transit/douanes/
// immatriculation/garantie/financement/change de devises/séquestre) — même
// gabarit que /insurance-request (InsuranceRequest.jsx), paramétré par
// catégorie plutôt que dupliqué. Les champs propres à chaque catégorie sont
// stockés dans ServiceRequest.details (voir server/models/ServiceRequest.js).
const CATEGORY_META = {
  inspection: {
    icon: "🔍", title: "Inspection indépendante",
    desc: "Faites inspecter un véhicule par un expert VIT AUTO avant achat ou import.",
    fields: [
      { key: "location", label: "Ville / lieu de l'inspection", type: "text", placeholder: "Casablanca, Maroc" },
    ],
  },
  transport: {
    icon: "🚢", title: "Transport international",
    desc: "Organisez le transport de votre véhicule entre deux pays — maritime, terrestre ou aérien.",
    fields: [
      { key: "origin",      label: "Pays / ville d'origine",      type: "text", placeholder: "Dubaï, Émirats Arabes Unis" },
      { key: "destination", label: "Pays / ville de destination", type: "text", placeholder: "Casablanca, Maroc" },
      { key: "mode",        label: "Mode de transport souhaité",  type: "select", options: [["maritime", "Maritime"], ["terrestre", "Terrestre"], ["aerien", "Aérien"]] },
    ],
  },
  transit: {
    icon: "🛃", title: "Transit",
    desc: "Faites transiter votre véhicule via un pays tiers avant sa destination finale.",
    fields: [
      { key: "transitCountry",   label: "Pays de transit",    type: "text", placeholder: "Togo" },
      { key: "finalDestination", label: "Destination finale", type: "text", placeholder: "Burkina Faso" },
    ],
  },
  douanes: {
    icon: "🏛️", title: "Douanes",
    desc: "Faites dédouaner votre véhicule à l'import ou à l'export.",
    fields: [
      { key: "country",         label: "Pays de dédouanement",             type: "text", placeholder: "Côte d'Ivoire" },
      { key: "vehicleValue", label: "Valeur déclarée du véhicule ({devise})", type: "number", placeholder: "150000", montant: true },
    ],
  },
  immatriculation: {
    icon: "🪪", title: "Immatriculation",
    desc: "Faites immatriculer votre véhicule dans son pays de destination.",
    fields: [
      { key: "country", label: "Pays d'immatriculation", type: "text", placeholder: "Sénégal" },
    ],
  },
  garantie: {
    icon: "🛡️", title: "Garantie",
    desc: "Souscrivez une garantie mécanique/panne pour votre véhicule.",
    fields: [
      { key: "durationMonths", label: "Durée souhaitée (mois)", type: "number", placeholder: "12" },
    ],
  },
  financement: {
    icon: "🏦", title: "Financement",
    desc: "Demandez une solution de financement personnalisée pour votre achat.",
    fields: [
      { key: "amount",         label: "Montant à financer ({devise})", type: "number", placeholder: "100000", montant: true },
      { key: "durationMonths", label: "Durée souhaitée (mois)",    type: "number", placeholder: "36" },
    ],
  },
  change_devises: {
    icon: "💱", title: "Change de devises",
    desc: "Faites convertir un montant entre deux devises pour votre transaction.",
    fields: [
      { key: "amount",       label: "Montant",       type: "number", placeholder: "1000" },
      { key: "fromCurrency", label: "Devise source", type: "text",   placeholder: "USD" },
      { key: "toCurrency",   label: "Devise cible",  type: "text",   placeholder: "XOF" },
    ],
  },
};

// Clés de traduction : titres déjà traduits (svc.*), descriptions, champs,
// exemples de lieux (repli : la table française ci-dessus).
const TITRE_CLE = {
  inspection: "svc.inspection.title", transport: "svc.transport.title", transit: "svc.transit.title", douanes: "svc.customs.title",
  immatriculation: "svc.registration.title", garantie: "svc.warranty.title", financement: "svc.financing.title", change_devises: "svc.fx.title",
};
const EXEMPLE_CLE = { "Casablanca, Maroc": "casa", "Dubaï, Émirats Arabes Unis": "dubai", Togo: "togo", "Burkina Faso": "bf", "Côte d'Ivoire": "ci", "Sénégal": "sn" };

const STATUS_LABELS = {
  pending:  { l: "🔍 En attente",  c: "#d97706", bg: "#fef3c7" },
  approved: { l: "✅ Approuvée",   c: "#10b981", bg: "#d1fae5" },
  rejected: { l: "❌ Refusée",     c: "#dc2626", bg: "#fee2e2" },
};

export default function ServiceRequest() {
  const { t } = useI18n();
  // Traduction avec repli sur le texte français de la table.
  const trad = (cle, repli, params) => { const v = t(cle, params); return v === cle ? repli : v; };
  const { category } = useParams();
  const meta = CATEGORY_META[category];
  const { isAuthenticated, token } = useAuth();
  const { formatLiteral, deviseSaisie, symboleDe } = useCurrency();
  const navigate = useNavigate();

  const emptyDetails = useMemo(() => Object.fromEntries((meta?.fields || []).map((f) => [f.key, f.type === "select" ? f.options[0][0] : ""])), [meta]);

  const [vehicleInfo, setVehicleInfo] = useState("");
  const [details, setDetails] = useState(emptyDetails);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [myRequests, setMyRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { setDetails(emptyDetails); }, [emptyDetails]);

  const loadMine = useCallback(async () => {
    if (!token) { setLoading(false); return; }
    try {
      const r = await fetch("/api/service-requests/mine", { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setMyRequests(((await r.json()).requests || []).filter((req) => req.category === category));
    } catch { /* ignore */ }
    setLoading(false);
  }, [token, category]);

  useEffect(() => { loadMine(); }, [loadMine]);

  // Séquestre et change de devises : suspendus (activités soumises à
  // agrément) — le serveur refuse aussi toute demande.
  if (["sequestre", "change_devises"].includes(category)) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1>{t("si.dem.indispo.titre")}</h1>
          <p>{t("si.dem.indispo.texte")}</p>
          <p>{t("si.dem.retour")} <Link to="/services">{t("si.dem.liste")}</Link>.</p>
        </div>
      </div>
    );
  }

  if (!meta) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1>{t("si.dem.introuvable")}</h1>
          <p>{t("si.dem.retour")} <Link to="/services">{t("si.dem.liste")}</Link>.</p>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) { navigate("/login", { state: { from: { pathname: `/services/${category}` } } }); return; }
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const r = await fetch("/api/service-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        // Montants saisis et envoyés dans la devise du pays (lot 5a, zéro
        // conversion) : la devise accompagne les détails.
        body: JSON.stringify({ category, vehicleInfo, details: meta.fields.some((f) => f.montant) ? { ...details, devise: deviseSaisie } : details, notes }),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.message || t("si.dem.e.envoi")); return; }
      setVehicleInfo(""); setDetails(emptyDetails); setNotes("");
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
        <h1><Ico e={meta.icon} /> {trad(TITRE_CLE[category], meta.title)}</h1>
        <p>{trad(`si.dem.desc.${category}`, meta.desc)} {t("si.dem.devis")}</p>
      </div>

      <div className={styles.grid}>
        <form className={styles.form} onSubmit={handleSubmit}>
          <h2>{t("si.dem.nouvelle")}</h2>

          <label>{t("si.dem.vehicule")}</label>
          <input
            placeholder={t("si.dem.vehiculeEx")}
            value={vehicleInfo}
            onChange={(e) => setVehicleInfo(e.target.value)}
          />

          {meta.fields.map((f) => (
            <div key={f.key}>
              <label>{trad(`si.dem.f.${category}.${f.key}`, f.label, { devise: symboleDe(deviseSaisie) }).replace("{devise}", symboleDe(deviseSaisie))}</label>
              {f.type === "select" ? (
                <select value={details[f.key] ?? ""} onChange={(e) => setDetails((p) => ({ ...p, [f.key]: e.target.value }))}>
                  {f.options.map(([v, l]) => <option key={v} value={v}>{trad(`si.dem.mode.${v}`, l)}</option>)}
                </select>
              ) : (
                <input
                  type={f.type}
                  placeholder={EXEMPLE_CLE[f.placeholder] ? t(`si.dem.ph.${EXEMPLE_CLE[f.placeholder]}`) : f.placeholder}
                  value={details[f.key] ?? ""}
                  onChange={(e) => setDetails((p) => ({ ...p, [f.key]: e.target.value }))}
                />
              )}
            </div>
          ))}

          <label>{t("si.dem.infos")}</label>
          <textarea
            placeholder={t("si.dem.infosEx")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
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
                // Service exécuté par un prestataire : son devis se règle
                // directement auprès de lui (référentiel financier v1.0,
                // circuit C) — VIT AUTO n'encaisse pas ce prix.
                const aDevis = r.quotedAmount != null;
                const aRegler = r.status === "approved" && aDevis && !r.isPaid;
                return (
                  <div key={r._id} className={styles.item} style={{ flexDirection: "column", alignItems: "stretch" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                      <div>
                        <strong>{r.vehicleInfo || trad(TITRE_CLE[category], meta.title)}</strong>
                        {r.status === "approved" && aDevis && (
                          <div className={styles.premium}>
                            {t("si.dem.devisPropose", { montant: formatLiteral(r.quotedAmount, r.quotedCurrency || "USD") })}{r.isPaid ? <> — <Ico e="✅" /> {t("si.dem.paye")}</> : ""}
                            {r.isPaid && (
                              <button
                                type="button"
                                style={{ marginLeft: 10, background: "none", border: "none", color: "#1e3a6e", cursor: "pointer", textDecoration: "underline", fontSize: ".82rem" }}
                                onClick={async () => {
                                  // La route est montée sur /api/service-requests (server.js), pas /api/services —
                                  // 404 silencieux jusqu'à ce correctif (bug réel trouvé en audit).
                                  const res = await fetch(`/api/service-requests/${r._id}/receipt`, { headers: { Authorization: `Bearer ${token}` } });
                                  if (!res.ok) return;
                                  const blob = await res.blob();
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url; a.download = `recu-service-${r._id}.pdf`;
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
                      <span className={styles.badge} style={{ color: st.c, background: st.bg }}>{trad(`si.dem.st.${r.status}`, st.l)}</span>
                    </div>

                    {aRegler && (
                      <p className={styles.muted} style={{ marginTop: 8 }}>
                        {t("si.dem.direct")}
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
