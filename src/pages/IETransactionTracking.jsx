import Ico from "../components/Icone/Ico";
import { LienDossierExport } from "../components/IntervenantMission/IntervenantMission";
import { useState, useEffect, useCallback } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import styles from "./IETransactionTracking.module.css";
import ConditionsIncoterm from "../components/ConditionsIncoterm/ConditionsIncoterm";
import ConditionsLiberation from "../components/LitigesConditions/ConditionsLiberation";
import LitigesTransaction from "../components/LitigesConditions/LitigesTransaction";
import DocumentsReservation from "../components/DocumentsPro/DocumentsReservation";
import { useI18n } from "../context/I18nContext";
import { libelleOu, localeDe } from "../utils/localeLangue";

const fmtPrice = (p, c = "EUR", loc = "fr-FR") =>
  p != null ? `${Number(p).toLocaleString(loc)} ${c}` : "—";
const fmtDate = (d, loc = "fr-FR") =>
  d ? new Date(d).toLocaleString(loc, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

// Contrairement aux réservations classiques (location/essai — voir
// VendorDashboard.jsx), le partenaire ne voyait ici que nom/téléphone/email du
// client, sans aucune indication de vérification d'identité — même champ
// User.kycStatus pourtant déjà exposé côté location. Même config que
// VendorDashboard.jsx pour un rendu cohérent entre les deux flux.
const KYC_CFG = {
  VERIFIE:               { label: "KYC Vérifié",    color: "#059669", bg: "#d1fae5", icon: "✅" },
  EN_ATTENTE:            { label: "KYC En attente", color: "#d97706", bg: "#fef3c7", icon: "⏳" },
  A_REVOIR_MANUELLEMENT: { label: "KYC En révision", color: "#2563eb", bg: "#dbeafe", icon: "🔍" },
  REFUSE:                { label: "KYC Refusé",     color: "#dc2626", bg: "#fee2e2", icon: "❌" },
};

// ── Définition des 14 étapes ───────────────────────────────────────────────
const STEPS = [
  { status: "reserved",             label: "Réservation",         icon: "📋", step: 4  },
  { status: "confirmed",            label: "Confirmation",         icon: "✅", step: 5  },
  { status: "in_discussion",        label: "Discussion",           icon: "💬", step: 6  },
  { status: "inspection_requested", label: "Inspection demandée",  icon: "🔍", step: 7  },
  { status: "inspection_done",      label: "Inspection terminée",  icon: "🔍", step: 7  },
  { status: "offer_sent",           label: "Offre finale",         icon: "📄", step: 8  },
  { status: "offer_accepted",       label: "Offre acceptée",       icon: "🤝", step: 8  },
  // Libellés neutres (séquestre suspendu, 2026-10-30) : la plateforme ne dit
  // jamais détenir ni sécuriser les fonds. Les statuts restent ceux du modèle.
  { status: "payment_pending",      label: "Règlement à effectuer", icon: "💳", step: 9  },
  { status: "payment_submitted",    label: "Paiement déclaré",     icon: "⏳", step: 9  },
  { status: "in_escrow",            label: "Paiement confirmé",    icon: "✅", step: 9  },
  { status: "preparing",            label: "Préparation export",   icon: "📦", step: 10 },
  { status: "shipped",              label: "Expédié",              icon: "🚢", step: 11 },
  { status: "in_transit",           label: "En transit",           icon: "🌍", step: 11 },
  { status: "delivered",            label: "Livré",                icon: "📬", step: 12 },
  { status: "funds_released",       label: "Exportateur réglé",    icon: "💰", step: 13 },
  { status: "completed",            label: "Terminé",              icon: "⭐", step: 14 },
];

const STATUS_ORDER = STEPS.map((s) => s.status);
// Libellé d'un statut dans la langue choisie (repli : libellé français).
const libelleStatut = (t, status) => {
  const fr = STEPS.find((s) => s.status === status)?.label || OFF_TRACK_STATUS[status]?.label;
  return fr ? libelleOu(t, `itx.st.${status}`, fr) : status;
};

// États hors parcours nominal : absents de STEPS (ils n'ont pas d'étape dans la
// barre de progression), mais le bandeau de titre affichait alors leur code
// technique en anglais — « disputed », « cancelled » — au client.
const OFF_TRACK_STATUS = {
  disputed:  { label: "Litige en cours", icon: "⚠️" },
  cancelled: { label: "Transaction annulée", icon: "🚫" },
};

const DOC_LABELS = {
  commercialInvoice: "Facture commerciale",
  customsDocs:       "Documents douaniers",
  originCertificate: "Certificat d'origine",
  billOfLading:      "Connaissement (B/L)",
  inspectionDocs:    "Documents d'inspection",
  transportBooking:  "Réservation transport",
};

const DOC_STATUS_CFG = {
  en_attente: { label: "En attente", color: "#f59e0b", bg: "#fffbeb" },
  fourni:     { label: "Fourni",     color: "#3b82f6", bg: "#eff6ff" },
  valide:     { label: "Validé",     color: "#10b981", bg: "#ecfdf5" },
  non_requis: { label: "N/R",        color: "#94a3b8", bg: "#f8fafc" },
};

// ── Barre de progression ───────────────────────────────────────────────────
// Statuts où une réclamation peut être ouverte — miroir de
// server/services/litigeService.js (le serveur fait foi).
const STATUTS_RECLAMATION = ["offer_accepted", "payment_pending", "payment_submitted", "in_escrow", "preparing", "shipped", "in_transit", "delivered", "funds_released", "completed"];

// Échéance de la réservation (72 h), date et heure locales.
const fmtEcheance = (d, loc = "fr-FR") => new Date(d).toLocaleString(loc, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function ProgressBar({ status }) {
  const { t } = useI18n();
  const currentIdx = STATUS_ORDER.indexOf(status);
  const terminalStatuses = ["cancelled", "disputed"];

  if (terminalStatuses.includes(status)) {
    return (
      <div className={styles.progressWrap}>
        <div className={`${styles.statusBadge} ${styles[`badge_${status}`]}`}>
          {status === "cancelled" ? t("itx.pb.annulee") : t("itx.st.disputed")}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.progressWrap}>
      <div className={styles.stepsTrack}>
        {STEPS.filter((s) => !["inspection_requested", "offer_accepted", "payment_pending", "payment_submitted"].includes(s.status)).map((s, i, arr) => {
          const stepIdx   = STATUS_ORDER.indexOf(s.status);
          const isDone    = currentIdx >= stepIdx;
          const isCurrent = STATUS_ORDER[currentIdx] === s.status;
          return (
            <div key={s.status} className={styles.stepItem}>
              <div className={`${styles.stepDot} ${isDone ? styles.stepDotDone : ""} ${isCurrent ? styles.stepDotCurrent : ""}`}>
                {isDone ? "✓" : <Ico e={s.icon} />}
              </div>
              <p className={`${styles.stepLabel} ${isCurrent ? styles.stepLabelCurrent : ""}`}>{libelleStatut(t, s.status)}</p>
              {i < arr.length - 1 && (
                <div className={`${styles.stepLine} ${isDone && currentIdx > stepIdx ? styles.stepLineDone : ""}`} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Panneau d'action selon statut et rôle ─────────────────────────────────
function ActionPanel({ tx, role, canDoLogistics, token, onRefresh, paymentProfile, sequestreActif = false }) {
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState(null);
  const [form, setForm]                 = useState({});
  const [cancelReason, setCancelReason] = useState(null);  // null = form masqué
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fp = (p, c) => fmtPrice(p, c, loc);
  const fd = (d) => fmtDate(d, loc);
  const fe = (d) => fmtEcheance(d, loc);

  // ── "Devis partenaire" (niveau 2 de l'Import Cost Engine) ────────────────
  // Pré-remplit l'offre finale à partir du devis auto-calculé à la réservation
  // (tx.costEstimate) — le partenaire valide ou ajuste au lieu de repartir de
  // zéro. Une fois envoyée puis acceptée par le client, l'offre est verrouillée
  // (acceptOffer ne peut plus être suivi d'un nouvel appel à sendFinalOffer) :
  // c'est le niveau 3 "Prix garanti", déjà assuré par le pipeline existant.
  useEffect(() => {
    const est = tx.costEstimate;
    if (est?.available && ["confirmed", "in_discussion", "inspection_done"].includes(tx.status)) {
      setForm((f) => (f.vehiclePrice !== undefined ? f : {
        vehiclePrice: est.breakdown.vehiclePrice,
        exportFees:   Math.round((est.breakdown.portFees + est.breakdown.customs + est.breakdown.commission) * 100) / 100,
        shippingCost: Math.round((est.breakdown.inlandTransport + est.breakdown.seaFreight + est.breakdown.delivery) * 100) / 100,
        insurance:    est.breakdown.insurance,
        currency:     est.currency,
        prefilled:    true,
      }));
    }
  }, [tx.costEstimate, tx.status]);

  const call = async (url, method = "PATCH", body = {}) => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const base = `/api/import-export/transactions/${tx._id}`;

  // ── Réservation en attente côté acheteur : échéance des 72 h (lot 4b) ──
  if (tx.status === "reserved" && role === "client" && tx.reservationExpires) {
    return (
      <div className={styles.actionCard} data-testid="echeance-reservation">
        <h4>{t("itx.a.attenteConf")}</h4>
        <p>{t("itx.a.jusquau")} <strong>{fe(tx.reservationExpires)}</strong> {t("itx.a.jusquauSuite")}</p>
      </div>
    );
  }

  // ── Étape 5 : confirmation partenaire ─────────────────────────────────
  if (tx.status === "reserved" && role === "partner") {
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.a.actionConf")}</h4>
        <p>{t("itx.a.clientReserve")}</p>
        {tx.reservationExpires && (
          <p data-testid="echeance-reservation"><strong>{t("itx.a.avantLe", { date: fe(tx.reservationExpires) })}</strong> {t("itx.a.avantLeSuite")}</p>
        )}
        {cancelReason !== null ? (
          <div className={styles.inlineForm}>
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={t("itx.a.motifAnnulation")}
              className={styles.inlineInput}
            />
            <div className={styles.actionBtns}>
              <button className={styles.btnDanger} disabled={loading}
                onClick={() => { call(`${base}/cancel`, "PATCH", { reason: cancelReason }); setCancelReason(null); }}>
                {t("itx.a.confirmerAnnulation")}
              </button>
              <button className={styles.btnSecondary} onClick={() => setCancelReason(null)}>{t("itx.fermer")}</button>
            </div>
          </div>
        ) : (
          <div className={styles.actionBtns}>
            <button className={styles.btnPrimary} disabled={loading} onClick={() => call(`${base}/confirm`)}>
              <Ico e="✅" /> {t("itx.a.confirmerDispo")}
            </button>
            <button className={styles.btnDanger} disabled={loading} onClick={() => setCancelReason("")}>
              {t("itx.a.annulerResa")}
            </button>
          </div>
        )}
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 6 : client peut demander inspection ou passer à la discussion ─
  if (tx.status === "confirmed" && role === "client") {
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.a.confirme")}</h4>
        <p>{t("itx.a.confirmeAide")}</p>
        <div className={styles.actionBtns}>
          <button className={styles.btnSecondary} disabled={loading} onClick={() => call(`${base}/request-inspection`, "PATCH")}>
            <Ico e="🔍" /> {t("itx.a.demanderInsp")}
          </button>
        </div>
        <p className={styles.actionNote}>{t("itx.a.inspNote")}</p>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 8 : offre finale — partenaire ────────────────────────────────
  if (["confirmed", "in_discussion", "inspection_done"].includes(tx.status) && role === "partner") {
    const offerCurrency = form.currency || "EUR";
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.a.envoyerOffre")}</h4>
        <p>{t("itx.a.composer")}</p>
        {form.prefilled && (
          <p className={styles.actionNote}><Ico e="💡" /> {t("itx.a.prerempli")}</p>
        )}
        <div className={styles.offerForm}>
          <div className={styles.formRow2}>
            <label><span>{t("itx.o.prixVehicule", { devise: offerCurrency })}</span>
              <input type="number" placeholder="25000" value={form.vehiclePrice ?? ""} onChange={(e) => setForm((f) => ({ ...f, vehiclePrice: e.target.value }))} /></label>
            <label><span>{t("itx.o.fraisExport")}</span>
              <input type="number" placeholder="500" value={form.exportFees ?? ""} onChange={(e) => setForm((f) => ({ ...f, exportFees: e.target.value }))} /></label>
          </div>
          <div className={styles.formRow2}>
            <label><span>{t("itx.o.fraisTransport")}</span>
              <input type="number" placeholder="1200" value={form.shippingCost ?? ""} onChange={(e) => setForm((f) => ({ ...f, shippingCost: e.target.value }))} /></label>
            <label><span>{t("itx.o.assuranceOpt")}</span>
              <input type="number" placeholder="300" value={form.insurance ?? ""} onChange={(e) => setForm((f) => ({ ...f, insurance: e.target.value }))} /></label>
          </div>
          <label><span>{t("itx.delaiEstime")}</span><input placeholder={t("itx.o.delaiEx")} value={form.estimatedDelay ?? ""} onChange={(e) => setForm((f) => ({ ...f, estimatedDelay: e.target.value }))} /></label>
          <label><span>{t("itx.o.notes")}</span><textarea rows={2} placeholder={t("itx.o.notesEx")} value={form.notes ?? ""} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></label>
          {form.vehiclePrice && (
            <div className={styles.offerTotal}>
              <span>{t("itx.o.totalEstime")}</span>
              <strong>{fp(
                (Number(form.vehiclePrice) || 0) + (Number(form.exportFees) || 0) + (Number(form.shippingCost) || 0) + (Number(form.insurance) || 0), offerCurrency
              )}</strong>
            </div>
          )}
          <button className={styles.btnPrimary} disabled={loading || !form.vehiclePrice}
            onClick={() => call(`${base}/final-offer`, "POST", { ...form, currency: offerCurrency })}>
            <Ico e="📄" /> {t("itx.a.envoyerOffre")}
          </button>
        </div>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 8 : offre finale — client ────────────────────────────────────
  if (tx.status === "offer_sent" && role === "client") {
    const o = tx.finalOffer;
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.o.recue")}</h4>
        <div className={styles.offerBreakdown}>
          <div className={styles.offerLine}><span>{t("itx.l.prixVehicule")}</span><strong>{fp(o.vehiclePrice, o.currency)}</strong></div>
          <div className={styles.offerLine}><span>{t("itx.l.fraisExport")}</span><strong>{fp(o.exportFees, o.currency)}</strong></div>
          <div className={styles.offerLine}><span>{t("itx.l.fraisTransport")}</span><strong>{fp(o.shippingCost, o.currency)}</strong></div>
          {o.insurance > 0 && <div className={styles.offerLine}><span>{t("itx.l.assurance")}</span><strong>{fp(o.insurance, o.currency)}</strong></div>}
          <div className={`${styles.offerLine} ${styles.offerTotal}`}><span>{t("itx.l.total")}</span><strong>{fp(o.totalAmount, o.currency)}</strong></div>
          {o.estimatedDelay && <div className={styles.offerLine}><span><Ico e="⏱️" /> {t("itx.delaiEstime")}</span><strong>{o.estimatedDelay}</strong></div>}
          {o.notes && <p className={styles.offerNotes}>{o.notes}</p>}
        </div>
        {cancelReason !== null ? (
          <div className={styles.inlineForm}>
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={t("itx.o.motifRefus")}
              className={styles.inlineInput}
            />
            <div className={styles.actionBtns}>
              <button className={styles.btnDanger} disabled={loading}
                onClick={() => { call(`${base}/cancel`, "PATCH", { reason: cancelReason }); setCancelReason(null); }}>
                {t("itx.o.confirmerRefus")}
              </button>
              <button className={styles.btnSecondary} onClick={() => setCancelReason(null)}>{t("itx.fermer")}</button>
            </div>
          </div>
        ) : (
          <div className={styles.actionBtns}>
            <button className={styles.btnPrimary} disabled={loading} onClick={() => call(`${base}/accept-offer`)}>
              <Ico e="🤝" /> {t("itx.o.accepter")}
            </button>
            <button className={styles.btnDanger} disabled={loading} onClick={() => setCancelReason("")}>
              {t("itx.o.decliner")}
            </button>
          </div>
        )}
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 9 : règlement DIRECT (séquestre suspendu, 2026-10-30) ────────
  // Règle de l'exploitant (2026-10-31), dans cet ordre : conditions acceptées
  // par les DEUX parties → l'acheteur déclare son règlement (preuve
  // facultative) → le vendeur confirme la réception. Le serveur fait foi ;
  // VIT AUTO ne reçoit ni ne vérifie aucun fonds.
  if (tx.status === "payment_pending" && !sequestreActif && (role === "client" || role === "partner")) {
    const rd = tx.reglementDirect || {};
    const etape = rd.etat || "none";
    const declarer = (corps) => call(`${base}/reglement-direct`, "POST", corps);
    const joindrePreuve = (fichier) => {
      if (!fichier) { setForm((f) => ({ ...f, preuve: null })); return; }
      if (!(fichier.type.startsWith("image/") || fichier.type === "application/pdf")) { setError(t("itx.rd.formatPreuve")); return; }
      if (fichier.size > 8 * 1024 * 1024) { setError(t("itx.rd.poidsPreuve")); return; }
      const lecteur = new FileReader();
      lecteur.onload = () => setForm((f) => ({ ...f, preuve: { nom: fichier.name, fichier: lecteur.result } }));
      lecteur.readAsDataURL(fichier);
    };
    const ETAPES_RD = [
      ["terms_accepted", t("itx.rd.e1")],
      ["payment_declared", t("itx.rd.e2")],
      ["payment_confirmed", t("itx.rd.e3")],
    ];
    const rang = { none: 0, terms_accepted: 1, payment_declared: 2, payment_confirmed: 3 }[etape] ?? 0;
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.rd.titre")}</h4>
        <p>
          {t("itx.rd.intro1")} <strong>{t("itx.rd.intro2")}</strong>{t("itx.rd.intro3")}
        </p>
        <ol className={styles.actionNote} aria-label={t("itx.rd.aria")}>
          {ETAPES_RD.map(([cle, libelle], i) => <li key={cle}>{rang > i ? "✅" : "⏳"} {libelle}</li>)}
        </ol>
        <div className={styles.escrowInfo}>
          <div>{t("itx.rd.montant")} <strong>{fp(tx.finalOffer?.totalAmount, tx.finalOffer?.currency)}</strong></div>
          <p>{t("itx.rd.acheteur")} {rd.declareParAcheteurLe ? `${t("itx.rd.declareLe", { date: fd(rd.declareParAcheteurLe) })}${rd.referenceAcheteur ? ` (${t("itx.rd.ref", { ref: rd.referenceAcheteur })})` : ""}${rd.conditionsDeclaration?.version ? `, ${t("itx.rd.version", { v: rd.conditionsDeclaration.version })}` : ""}` : t("itx.rd.pasDeclare")}</p>
          {rd.preuveAcheteur?.url && <p>{t("itx.rd.preuve")} <a href={rd.preuveAcheteur.url} target="_blank" rel="noopener noreferrer">{rd.preuveAcheteur.nom || t("itx.rd.document")}</a> ({t("itx.rd.nonVerifiee")})</p>}
        </div>
        {etape === "none" && (
          <p className={styles.actionNote} role="status">
            {t("itx.rd.etape1")} {role === "client" ? t("itx.rd.ensuiteVous") : t("itx.rd.ensuiteAcheteur")}
          </p>
        )}
        {role === "client" && etape !== "none" && (
          <div className={styles.formRow2}>
            <label><span>{t("itx.rd.refLabel")}</span>
              <input placeholder={t("itx.rd.refEx")} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
            </label>
            <label><span>{t("itx.rd.preuveLabel")}</span>
              <input type="file" accept="image/*,application/pdf" onChange={(e) => joindrePreuve(e.target.files?.[0])} />
            </label>
            <div className={styles.actionBtns}>
              <button className={styles.btnPrimary} disabled={loading} onClick={() => declarer({ reference: form.reference, ...(form.preuve ? { preuve: form.preuve } : {}) })}>
                {etape === "payment_declared" ? t("itx.rd.maj") : t("itx.rd.declarer")}
              </button>
            </div>
          </div>
        )}
        {role === "partner" && etape === "terms_accepted" && (
          <p className={styles.actionNote} role="status">{t("itx.rd.attente")}</p>
        )}
        {role === "partner" && etape === "payment_declared" && (
          <>
            <p className={styles.actionNote}>{t("itx.rd.verifier")}</p>
            <div className={styles.actionBtns}>
              <button className={styles.btnPrimary} disabled={loading} onClick={() => declarer({})}>
                {t("itx.rd.confirmer")}
              </button>
            </div>
          </>
        )}
        <p className={styles.actionNote}>{t("itx.rd.note")}</p>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 9 : paiement (ancien flux de séquestre, inactif) ────────────
  // "Carte" redirige vers un vrai Stripe Checkout (payé et confirmé par
  // webhook — jamais déclaré). Les autres méthodes ne peuvent pas être
  // vérifiées automatiquement (pas d'intégration bancaire réelle) : le client
  // déclare son paiement, un admin VIT AUTO doit ensuite confirmer la
  // réception réelle avant de valider le paiement.
  if (tx.status === "payment_pending" && role === "client") {
    const isManual = form.method && form.method !== "carte";
    const isLc = form.method === "lc";
    const installmentAllowed = isManual;
    const depositPercent = Number(form.depositPercent) || 30;
    const total = tx.finalOffer?.totalAmount || 0;
    const payAction = async () => {
      setLoading(true); setError(null);
      try {
        const body = { ...form };
        if (form.installmentEnabled) {
          body.installment = { enabled: true, depositPercent };
        }
        const res = await fetch(`${base}/pay`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message);
        if (data.checkoutUrl) { window.location.href = data.checkoutUrl; return; }
        onRefresh();
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.ac.titre")}</h4>
        <p>{t("itx.ac.intro")}</p>
        {paymentProfile && (
          <p className={styles.actionNote}>
            <Ico e="ℹ️" /> {t("itx.ac.profil")} <strong>{paymentProfile.label}</strong> — {t("itx.ac.recommandees")} {paymentProfile.recommended?.map((m) => libelleOu(t, `itx.ac.m.${m}`, { carte: "Carte", virement: "Virement SWIFT", lc: "Lettre de Crédit" }[m] || m)).join(", ")}.
            {t("itx.ac.recoLibre")}
          </p>
        )}
        <div className={styles.escrowInfo}>
          <div><Ico e="💰" /> <strong>{fp(total, tx.finalOffer?.currency)}</strong></div>
        </div>
        <div className={styles.formRow2}>
          <label><span>{t("itx.ac.moyen")}</span>
            <select onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))} defaultValue="">
              <option value="">{t("itx.choisir")}</option>
              <option value="carte">{t("itx.ac.o.carte")}</option>
              <option value="virement">{t("itx.ac.o.virement")}</option>
              <option value="mobile_money">{t("itx.ac.o.mobile")}</option>
              <option value="crypto">{t("itx.ac.o.crypto")}</option>
              <option value="lc">{t("itx.ac.o.lc")}</option>
            </select>
          </label>
          {isManual && !isLc && (
            <label><span>{t("itx.ac.refTx")}</span><input placeholder={t("itx.ac.refTxEx")} onChange={(e) => setForm((f) => ({ ...f, transactionRef: e.target.value }))} /></label>
          )}
        </div>
        {isLc && (
          <div className={styles.formRow2}>
            <label><span>{t("itx.ac.refLc")}</span>
              <input placeholder={t("itx.ac.refLcEx")} onChange={(e) => setForm((f) => ({ ...f, lcReference: e.target.value }))} />
            </label>
          </div>
        )}
        {isLc && (
          <p className={styles.actionNote}>
            <Ico e="🏦" /> {t("itx.ac.lcNote")}
          </p>
        )}
        {installmentAllowed && (
          <div className={styles.formRow2}>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" checked={!!form.installmentEnabled} onChange={(e) => setForm((f) => ({ ...f, installmentEnabled: e.target.checked }))} />
              <span>{t("itx.ac.deuxFois")}</span>
            </label>
            {form.installmentEnabled && (
              <label><span>{t("itx.ac.pourcentage")}</span>
                <input type="number" min={1} max={99} placeholder="30" onChange={(e) => setForm((f) => ({ ...f, depositPercent: e.target.value }))} />
              </label>
            )}
          </div>
        )}
        {form.installmentEnabled && (
          <p className={styles.actionNote}>
            <Ico e="💡" /> {t("itx.ac.acompte")} <strong>{fp(Math.round(total * depositPercent / 100), tx.finalOffer?.currency)}</strong> ({depositPercent}%). {t("itx.ac.solde", { montant: fp(total - Math.round(total * depositPercent / 100), tx.finalOffer?.currency) })}
          </p>
        )}
        {isManual && (
          <p className={styles.actionNote}>
            <Ico e="⏳" /> {t("itx.ac.manuel")}
          </p>
        )}
        <button className={styles.btnPrimary} disabled={loading || !form.method || (isLc && !form.lcReference)} onClick={payAction}>
          {form.method === "carte" ? t("itx.ac.payerCarte") : t("itx.ac.declarer")}
        </button>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 9 : paiement déclaré, en attente de vérification VIT AUTO ────
  if (tx.status === "payment_submitted") {
    const inst = tx.payment?.installment;
    const depositVerified = !!inst?.depositPaidAt;
    const balanceDeclared = !!inst?.balanceSubmittedAt;
    const canPayBalance = role === "client" && inst?.enabled && depositVerified && !balanceDeclared;

    const payBalance = async () => {
      setLoading(true); setError(null);
      try {
        const res = await fetch(`${base}/pay-balance`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(form),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message);
        onRefresh();
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    return (
      <div className={styles.actionCard}>
        <h4><Ico e="⏳" /> {t("itx.pv.titre")}</h4>
        <p>
          {role === "client"
            ? t("itx.pv.vous")
            : t("itx.pv.client")}
        </p>
        <div className={styles.escrowInfo}>
          <div><Ico e="💰" /> <strong>{fp(tx.payment?.amount, tx.payment?.currency)}</strong></div>
          {tx.payment?.transactionRef && <p>{t("itx.pv.ref")} <code>{tx.payment.transactionRef}</code></p>}
          {tx.payment?.method === "lc" && tx.payment?.lc?.reference && (
            <p><Ico e="🏦" /> {t("itx.pv.lc")} <code>{tx.payment.lc.reference}</code> — {t("itx.pv.lcNote")}</p>
          )}
        </div>
        {inst?.enabled && (
          <div className={styles.escrowInfo}>
            <p>{t("itx.pv.acompte", { p: inst.depositPercent })} <strong>{fp(inst.depositAmount, tx.payment?.currency)}</strong> — {depositVerified ? t("itx.pv.verifie") : <><Ico e="⏳" /> {t("itx.pv.attente")}</>}</p>
            {depositVerified && (
              <p>{t("itx.pv.solde")} <strong>{fp(inst.balanceAmount || (tx.payment?.amount - inst.depositAmount), tx.payment?.currency)}</strong> — {balanceDeclared ? (inst.balancePaidAt ? t("itx.pv.verifie") : <><Ico e="⏳" /> {t("itx.pv.attente")}</>) : t("itx.pv.aDeclarer")}</p>
            )}
          </div>
        )}
        {canPayBalance && (
          <div className={styles.inlineForm}>
            <input placeholder={t("itx.pv.refSolde")} onChange={(e) => setForm((f) => ({ ...f, transactionRef: e.target.value }))} className={styles.inlineInput} />
            <button className={styles.btnPrimary} disabled={loading} onClick={payBalance}><Ico e="💰" /> {t("itx.pv.declarerSolde")}</button>
          </div>
        )}
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 11 : expédition — partenaire ─────────────────────────────────
  if (tx.status === "in_escrow" || (tx.status === "preparing" && canDoLogistics)) {
    if (!canDoLogistics) return null;
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.ex.titre")}</h4>
        <div className={styles.formRow2}>
          <label><span>{t("itx.ex.transporteur")}</span><input placeholder="MSC, CMA CGM…" onChange={(e) => setForm((f) => ({ ...f, carrier: e.target.value }))} /></label>
          <label><span>{t("itx.ex.suivi")}</span><input placeholder="MSCU1234567" onChange={(e) => setForm((f) => ({ ...f, trackingNumber: e.target.value }))} /></label>
        </div>
        <div className={styles.formRow2}>
          <label><span>{t("itx.ex.type")}</span>
            <select onChange={(e) => setForm((f) => ({ ...f, shippingType: e.target.value }))}>
              <option value="maritime">{t("ied.transport.maritime")}</option>
              <option value="terrestre">{t("ied.transport.terrestre")}</option>
              <option value="aerien">{t("ied.transport.aerien")}</option>
            </select>
          </label>
          <label><span>{t("itx.ex.depart")}</span><input type="date" onChange={(e) => setForm((f) => ({ ...f, departureDate: e.target.value }))} /></label>
        </div>
        <label><span>{t("itx.ex.arrivee")}</span><input type="date" onChange={(e) => setForm((f) => ({ ...f, estimatedArrival: e.target.value }))} /></label>
        <button className={styles.btnPrimary} disabled={loading}
          onClick={() => call(`${base}/ship`, "PATCH", { ...form, shippingType: form.shippingType || "maritime" })}>
          <Ico e="🚢" /> {t("itx.ex.marquer")}
        </button>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 12 : confirmation livraison — client ──────────────────────────
  if (["shipped", "in_transit"].includes(tx.status) && role === "client") {
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.re.titre")}</h4>
        <p>{t("itx.re.question")}</p>
        <label><span>{t("itx.re.notes")}</span><textarea rows={2} placeholder={t("itx.re.notesEx")} onChange={(e) => setForm((f) => ({ ...f, deliveryNotes: e.target.value }))} /></label>
        <div className={styles.actionBtns}>
          <button className={styles.btnPrimary} disabled={loading} onClick={() => call(`${base}/deliver`, "PATCH", form)}>
            <Ico e="📬" /> {t("itx.re.titre")}
          </button>
        </div>
        <p className={styles.actionNote}>{t("itx.re.probleme")}</p>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Versement à l'exportateur — admin seul, dès l'embarquement ─────────
  // Règle de l'exploitant (2026-10-07) : l'exportateur est payé une fois le
  // connaissement (B/L) validé ; le client ne libère plus les fonds lui-même.
  const partExportateur = tx.ventilation?.exportateur
    ?? (tx.directPurchase ? tx.finalOffer?.vehiclePrice : null) ?? tx.payment?.amount;
  if (sequestreActif && role === "admin" && !tx.payment?.releasedAt && ["shipped", "in_transit"].includes(tx.status)) {
    const blValide = tx.documents?.billOfLading?.status === "valide";
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.ad.payerEmbarquement")}</h4>
        <p>{blValide
          ? t("itx.ad.blValide")
          : t("itx.ad.validerBl")}</p>
        <div className={styles.escrowInfo}>
          <div><Ico e="💰" /> <strong>{fp(partExportateur, tx.payment?.currency)}</strong> → {t("itx.ad.exportateurAvant")}</div>
        </div>
        <div className={styles.actionBtns}>
          <button className={styles.btnPrimary} disabled={loading || !blValide} onClick={() => call(`${base}/release-funds`)}>
            <Ico e="💰" /> {t("itx.ad.verser")}
          </button>
        </div>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 13 : livré — l'admin verse si ce n'est pas déjà fait ; le client peut contester
  // Ancien flux livré pendant la suspension : rien à verser par VIT AUTO.
  if (tx.status === "delivered" && !sequestreActif && role === "admin") {
    return (
      <div className={styles.actionCard}>
        <h4>{t("itx.ad.livreeSuspendu")}</h4>
        <p>{t("itx.ad.livreeSuspenduAide")}</p>
      </div>
    );
  }
  if (tx.status === "delivered" && (role === "client" || role === "admin")) {
    return (
      <div className={styles.actionCard}>
        <h4>{role === "admin" ? t("itx.ad.payer") : t("itx.ad.livre")}</h4>
        <p>{role === "admin"
          ? t("itx.ad.clientConfirme")
          : t("itx.ad.versePart")}</p>
        <div className={styles.escrowInfo}>
          <div><Ico e="💰" /> <strong>{fp(partExportateur, tx.payment?.currency)}</strong> → {t("itx.fournisseur")}</div>
          <p>{t("itx.refAncien")} <code>{tx.payment?.escrowRef}</code></p>
        </div>
        {role === "admin" && (
          <div className={styles.actionBtns}>
            <button className={styles.btnPrimary} disabled={loading} onClick={() => call(`${base}/release-funds`)}>
              <Ico e="💰" /> {t("itx.ad.verser")}
            </button>
          </div>
        )}
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  // ── Étape 14 : évaluations ─────────────────────────────────────────────
  if (["funds_released", "completed"].includes(tx.status)) {
    const hasMyReview = (role === "client" && tx.clientReview?.rating) || (role === "partner" && tx.partnerReview?.rating);
    if (hasMyReview) return (
      <div className={styles.actionCard}>
        <h4><Ico e="✅" /> {t("itx.ev.deja")}</h4>
        {role === "client" && <div className={styles.stars}>{"⭐".repeat(tx.clientReview.rating)}</div>}
        {role === "partner" && <div className={styles.stars}>{"⭐".repeat(tx.partnerReview.rating)}</div>}
      </div>
    );
    return (
      <div className={styles.actionCard}>
        <h4><Ico e="⭐" /> {t("itx.ev.laissez")}</h4>
        <p>{t("itx.ev.trust")}</p>
        <div className={styles.starPicker}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={t("itx.ev.etoiles", { n })} className={`${styles.starBtn} ${(form.rating || 0) >= n ? styles.starActive : ""}`}
              onClick={() => setForm((f) => ({ ...f, rating: n }))}><Ico e="⭐" /></button>
          ))}
        </div>
        <textarea rows={2} placeholder={t("itx.ev.commentaire")} onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))} className={styles.reviewTextarea} />
        <button className={styles.btnPrimary} disabled={loading || !form.rating} onClick={() => call(`${base}/review`, "POST", form)}>
          {t("itx.ev.envoyer")}
        </button>
        {error && <p className={styles.err}>{error}</p>}
      </div>
    );
  }

  return null;
}

// ── Documents d'export ─────────────────────────────────────────────────────
function DocsPanel({ docs, txId, token, role, status, onRefresh }) {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fd = (d) => fmtDate(d, loc);

  const showDocs = ["payment_submitted", "in_escrow", "preparing", "shipped", "in_transit", "delivered", "funds_released", "completed"];
  if (!showDocs.includes(status)) return null;

  const updateDoc = async (docKey, newStatus) => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/import-export/transactions/${txId}/documents`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ documents: { [docKey]: { status: newStatus, uploadedAt: new Date() } } }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.message); }
      onRefresh();
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  // ── Fichier réel du document (facture, connaissement, certificat...) ──────
  // Le champ `url` existait sur le schéma mais aucune UI ne le renseignait
  // jamais — seul un statut ("fourni") était déclaré, sans jamais joindre le
  // document lui-même. Manque réel trouvé en audit.
  const MAX_DOC_MB = 8;
  const uploadDocFile = (docKey, file) => {
    if (!file) return;
    if (!["image/", "application/pdf"].some((p) => file.type.startsWith(p))) {
      setError(t("itx.d.formats")); return;
    }
    if (file.size > MAX_DOC_MB * 1024 * 1024) {
      setError(t("itx.d.tropLourd", { max: MAX_DOC_MB })); return;
    }
    setLoading(true); setError(null);
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const res = await fetch(`/api/import-export/transactions/${txId}/documents`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ documents: { [docKey]: { url: e.target.result, status: "fourni", uploadedAt: new Date() } } }),
        });
        if (!res.ok) { const d = await res.json(); throw new Error(d.message); }
        onRefresh();
      } catch (err) { setError(err.message); }
      finally { setLoading(false); }
    };
    reader.onerror = () => { setError(t("itx.d.lecture")); setLoading(false); };
    reader.readAsDataURL(file);
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}><span><Ico e="📄" /></span><h3>{t("itx.d.titre")}</h3></div>
      <div className={styles.docsList}>
        {Object.entries(DOC_LABELS).map(([key, label]) => {
          const doc    = docs?.[key] || {};
          const cfg0   = DOC_STATUS_CFG[doc.status || "en_attente"];
          const cfg    = { ...cfg0, label: libelleOu(t, `itx.docst.${doc.status || "en_attente"}`, cfg0.label) };
          return (
            <div key={key} className={styles.docItem}>
              <div className={styles.docLeft}>
                <span className={styles.docLabel}>{libelleOu(t, `itx.doc.${key}`, label)}</span>
                {doc.uploadedAt && <span className={styles.docDate}>{fd(doc.uploadedAt)}</span>}
                {doc.url && <a href={doc.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: ".78rem", color: "#1e3a6e" }}><Ico e="📎" /> {t("itx.d.voir")}</a>}
              </div>
              <div className={styles.docRight}>
                <span className={styles.docStatus} style={{ color: cfg.color, background: cfg.bg }}>{cfg.label}</span>
                {(role === "partner" || role === "admin") && doc.status !== "valide" && (
                  <label style={{ cursor: "pointer", fontSize: ".78rem", color: "#1e3a6e" }}>
                    <Ico e="📤" /> {doc.url ? t("itx.d.remplacer") : t("itx.d.joindre")}
                    <input type="file" accept="image/*,application/pdf" style={{ display: "none" }} disabled={loading}
                      onChange={(e) => uploadDocFile(key, e.target.files?.[0])} />
                  </label>
                )}
                {role === "partner" && doc.status !== "valide" && (
                  <select className={styles.docSelect} value={doc.status || "en_attente"} disabled={loading}
                    onChange={(e) => updateDoc(key, e.target.value)}>
                    <option value="en_attente">{t("itx.docst.en_attente")}</option>
                    <option value="fourni">{t("itx.docst.fourni")}</option>
                    <option value="non_requis">{t("itx.d.nonRequis")}</option>
                  </select>
                )}
                {role === "admin" && (
                  <select className={styles.docSelect} value={doc.status || "en_attente"} disabled={loading}
                    onChange={(e) => updateDoc(key, e.target.value)}>
                    <option value="en_attente">{t("itx.docst.en_attente")}</option>
                    <option value="fourni">{t("itx.docst.fourni")}</option>
                    <option value="valide">{t("itx.d.valider")}</option>
                    <option value="non_requis">{t("itx.d.nonRequis")}</option>
                  </select>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {error && <p className={styles.err}>{error}</p>}
    </div>
  );
}

// ── Suivi expédition ───────────────────────────────────────────────────────
function ShippingPanel({ shipping, txId, token, canDoLogistics, status, onRefresh }) {
  const [form, setForm]   = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fd = (d) => fmtDate(d, loc);

  const showShipping = ["shipped", "in_transit", "delivered", "funds_released", "completed"];
  if (!showShipping.includes(status) || !shipping?.shippedAt) return null;

  const update = async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/import-export/transactions/${txId}/tracking`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.message); }
      onRefresh(); setForm({});
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}><span><Ico e="🚢" /></span><h3>{t("itx.s.titre")}</h3></div>
      <div className={styles.shippingInfo}>
        {shipping.carrier       && <div className={styles.shippingRow}><span>{t("itx.ex.transporteur")}</span><strong>{shipping.carrier}</strong></div>}
        {shipping.trackingNumber && <div className={styles.shippingRow}><span>{t("itx.ex.suivi")}</span><strong className={styles.tracking}>{shipping.trackingNumber}</strong></div>}
        {shipping.shippingType   && <div className={styles.shippingRow}><span>{t("itx.ex.type")}</span><strong style={{ textTransform: "capitalize" }}>{libelleOu(t, `ied.transport.${shipping.shippingType}`, shipping.shippingType)}</strong></div>}
        {shipping.departureDate  && <div className={styles.shippingRow}><span>{t("itx.ex.depart")}</span><strong>{fd(shipping.departureDate)}</strong></div>}
        {shipping.estimatedArrival && <div className={styles.shippingRow}><span>{t("itx.ex.arrivee")}</span><strong>{fd(shipping.estimatedArrival)}</strong></div>}
        {shipping.currentStatus  && (
          <div className={styles.currentStatus}>
            <span><Ico e="📡" /> {t("itx.s.statut")}</span>
            <p>{shipping.currentStatus}</p>
          </div>
        )}
      </div>
      {canDoLogistics && ["shipped", "in_transit"].includes(status) && (
        <div className={styles.trackingUpdate}>
          <input placeholder={t("itx.s.nouveau")} value={form.currentStatus || ""} onChange={(e) => setForm((f) => ({ ...f, currentStatus: e.target.value }))} />
          <button className={styles.btnSecondary} disabled={loading || !form.currentStatus} onClick={update}>
            {t("itx.s.maj")}
          </button>
        </div>
      )}
      {error && <p className={styles.err}>{error}</p>}
    </div>
  );
}

// ── Historique ─────────────────────────────────────────────────────────────
function HistoryPanel({ history }) {
  const [open, setOpen] = useState(false);
  const { t, lang } = useI18n();
  const fd = (d) => fmtDate(d, localeDe(lang));
  if (!history?.length) return null;
  return (
    <div className={styles.section}>
      <button className={styles.historyToggle} onClick={() => setOpen((o) => !o)}>
        <Ico e="🕐" /> {t("itx.h.titre", { n: history.length })} {open ? "▲" : "▼"}
      </button>
      {open && (
        <div className={styles.historyList}>
          {[...history].reverse().map((h, i) => (
            <div key={i} className={styles.historyItem}>
              <span className={styles.historyDot} />
              <div>
                <p className={styles.historyStatus}>{libelleStatut(t, h.status)}</p>
                <p className={styles.historyDate}>{fd(h.changedAt)}</p>
                {h.note && <p className={styles.historyNote}>{h.note}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PAGE PRINCIPALE
// ═══════════════════════════════════════════════════════════════════════════
export default function IETransactionTracking() {
  const { id }        = useParams();
  const { user, token } = useAuth();
  const navigate      = useNavigate();
  const { selectChat, setOpen: setChatOpen } = useChat();
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const fp = (p, c) => fmtPrice(p, c, loc);
  const fd = (d) => fmtDate(d, loc);

  const [tx,      setTx]      = useState(null);
  const [paymentProfile, setPaymentProfile] = useState(null);
  // Séquestre lu sur la configuration publique ; FERMÉ tant qu'elle n'a pas
  // répondu — mieux vaut proposer le règlement direct à tort qu'un paiement.
  const [sequestreActif, setSequestreActif] = useState(false);
  useEffect(() => {
    fetch("/api/pricing/config").then((r) => (r.ok ? r.json() : null))
      .then((d) => setSequestreActif(d?.sequestreIeActif === true)).catch(() => {});
  }, []);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/import-export/transactions/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(t("itx.p.introuvable"));
      const d = await res.json();
      setTx(d.transaction);
      setPaymentProfile(d.paymentProfile || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, token, t]);

  useEffect(() => {
    if (!token) { navigate("/login"); return; }
    load();
  }, [load, token, navigate]);

  if (loading) return (
    <div className={styles.page}>
      <div className={styles.centeredLoad}><div className={styles.spinner} /><p>{t("itx.p.chargement")}</p></div>
    </div>
  );

  if (error || !tx) return (
    <div className={styles.page}>
      <div className={styles.centeredLoad}>
        <span className={styles.errIcon}><Ico e="😕" /></span>
        <p>{error || t("itx.p.introuvable")}</p>
        <Link to="/import-export/dashboard" className={styles.btnPrimary}>← {t("itx.p.mesTx")}</Link>
      </div>
    </div>
  );

  const userId     = user?._id?.toString();
  const isClient   = tx.client?._id?.toString() === userId || tx.client?.toString() === userId;
  const isPartner  = tx.partner?._id?.toString() === userId || tx.partner?.toString() === userId;
  const isAdmin    = user?.role === "admin";
  // Transitaire ou agent assigné (restructuration logistique 2026-09) — traité
  // comme "partner" pour cette page (mêmes actions de logistique : documents,
  // expédition), sauf s'il s'agit en réalité d'un admin, qui garde ses
  // pouvoirs complets (voir getTransactionById côté serveur pour l'accès).
  const isAssignee = tx.assignment?.assignedTo?._id?.toString() === userId || tx.assignment?.assignedTo?.toString() === userId;
  const role       = isClient ? "client" : isAdmin ? "admin" : (isPartner || isAssignee) ? "partner" : "admin";
  // `isAdmin` est évalué AVANT `isAssignee` ci-dessus, et les agents internes
  // SONT des comptes admin (getInternalAgents côté serveur) : un agent à qui
  // l'admin confie un dossier voyait donc role="admin" et perdait tous les
  // boutons de logistique (« Marquer comme expédié », suivi de transport),
  // alors que le serveur les lui autorise. Ce drapeau porte le droit d'AGIR sur
  // la logistique, indépendamment du rôle d'affichage.
  const canDoLogistics = isPartner || isAssignee;

  const currentStep = STEPS.find((s) => s.status === tx.status);

  const backTo    = role === "client" ? "/import-export/dashboard" : isPartner ? "/importer-dashboard" : isAssignee ? "/import-export/assigned" : "/admin";
  const backLabel = role === "client" ? t("itx.p.mesTx") : isPartner ? t("itx.p.espaceExportateur") : isAssignee ? t("itx.p.dossiers") : t("itx.p.admin");

  return (
    <div className={styles.page}>
      {/* ── Breadcrumb ── */}
      <div className={styles.breadcrumb}>
        <Link to={backTo}>{backLabel}</Link>
        <span>/</span>
        <span>{t("itx.p.transaction", { ref: tx._id?.slice(-8).toUpperCase() })}</span>
      </div>

      {/* ── En-tête ── */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          {tx.listing?.mainPhoto && <img src={tx.listing.mainPhoto} alt="" className={styles.headerImg} />}
          <div>
            <h1 className={styles.headerTitle}>{tx.listing?.title || t("itx.p.vehicule")}</h1>
            <p className={styles.headerMeta}>
              {tx.listing?.make} {tx.listing?.model} {tx.listing?.year} · <Ico e="🌍" /> {tx.listing?.sourceCountry}
              {tx.destCountry && <> → {tx.destCountry}{tx.destCity ? `, ${tx.destCity}` : ""}</>}
            </p>
            <p className={styles.headerRef}>{t("itx.p.ref")} TXN-{tx._id?.slice(-8).toUpperCase()} · {fd(tx.createdAt)}</p>
            {/* VIT AUTO Logistique : transport demandé à des prestataires partenaires,
                mise en relation gratuite — n'affecte ni le paiement ni la commission. */}
            {(role === "client" || (role === "partner" && isPartner)) && tx.status !== "cancelled" && (
              <p className={styles.headerRef}>
                <Link to={`/logistique?commande=transaction:${tx._id}`}><Ico e="📦" /> {t("itx.p.organiser")}</Link>
                {role === "partner" && isPartner && <> · <Link to="/logistique/vendeur">{t("itx.p.transportsVentes")}</Link></>}
              </p>
            )}
          </div>
        </div>
        <div className={styles.headerRight}>
          <span className={`${styles.statusChip} ${styles[`chip_${tx.status}`]}`}>
            {(currentStep?.icon || OFF_TRACK_STATUS[tx.status]?.icon)} {libelleStatut(t, tx.status)}
          </span>
          {tx.finalOffer?.totalAmount && (
            <p className={styles.headerPrice}>{fp(tx.finalOffer.totalAmount, tx.finalOffer.currency)}</p>
          )}
        </div>
      </div>

      {/* ── Barre de progression ── */}
      <div className={styles.card}><ProgressBar status={tx.status} /></div>

      {/* Conditions Incoterms® 2020 convenues entre l'acheteur et l'exportateur
          (lieu nommé, validation des deux parties, historique). */}
      {(role === "client" || role === "partner" || role === "admin") && <ConditionsIncoterm type="transaction" id={tx._id} />}
      {/* Conditions de libération versionnées (2026-10-31) : dès l'offre finale. */}
      {(role === "client" || (role === "partner" && isPartner) || role === "admin") && tx.finalOffer?.totalAmount > 0 && tx.status !== "cancelled" && (
        <ConditionsLiberation txId={tx._id} role={isPartner ? "partner" : role} onChange={load} />
      )}

      {/* Prise en charge logistique (restructuration 2026-09) — visible dès que
          les fonds sont sécurisés (voir ieTransactionController.onEscrowSecured) */}
      {tx.assignment?.assignedTo && (
        <div className={styles.card} style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: "1.4rem" }}>{tx.assignment.mode === "transitaire" ? "🚚" : "🧑‍💼"}</span>
          <div>
            <strong>
              {tx.assignment.mode === "transitaire" ? t("itx.p.transitaire") : t("itx.p.agent")} : {tx.assignment.assignedTo.firstName} {tx.assignment.assignedTo.lastName}
            </strong>
            <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
              {t("itx.p.prendEnCharge")}{tx.assignment.assignedTo.email ? ` — ${tx.assignment.assignedTo.email}` : ""}
            </p>
          </div>
        </div>
      )}

      <div className={styles.layout}>
        <div className={styles.main}>
          {/* Panneau d'action */}
          <ActionPanel tx={tx} role={role} canDoLogistics={canDoLogistics} token={token} onRefresh={load} paymentProfile={paymentProfile} sequestreActif={sequestreActif} />
          {/* Documents pro (lot 3) : proforma, mandat d'importation, liste de colisage, au nom du vendeur. */}
          {(isClient || isPartner) && (
            <DocumentsReservation source="ie" sourceId={tx._id} token={token} role={isPartner ? "partenaire" : "client"} />
          )}

          {/* Responsable du dossier chez l'exportateur, sans compte (lot import-export) */}
          {isPartner && <LienDossierExport txId={tx._id} statut={tx.status} />}

          {/* Documents export */}
          <DocsPanel docs={tx.documents} txId={tx._id} token={token} role={role} status={tx.status} onRefresh={load} />

          {/* Suivi expédition */}
          <ShippingPanel shipping={tx.shipping} txId={tx._id} token={token} canDoLogistics={canDoLogistics} status={tx.status} onRefresh={load} />

          {/* Inspection indépendante */}
          {tx.independentInspection?.requested && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}><span><Ico e="🔍" /></span><h3>{t("itx.i.titre")}</h3></div>
              <div className={styles.inspStatus}>
                {tx.independentInspection.completedAt ? (
                  <>
                    <span className={styles.inspDone}><Ico e="✅" /> {t("itx.i.terminee", { date: fd(tx.independentInspection.completedAt) })}</span>
                    {tx.independentInspection.reportNotes && (
                      <div className={styles.inspReport}>
                        <strong>{t("itx.i.rapport")}</strong>
                        <p>{tx.independentInspection.reportNotes}</p>
                      </div>
                    )}
                  </>
                ) : (
                  <span className={styles.inspPending}><Ico e="⏳" /> {t("itx.i.demandee", { date: fd(tx.independentInspection.requestedAt) })}</span>
                )}
              </div>
            </div>
          )}

          {/* Évaluations */}
          {(tx.clientReview?.rating || tx.partnerReview?.rating) && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}><span><Ico e="⭐" /></span><h3>{t("itx.ev.titre")}</h3></div>
              {tx.clientReview?.rating && (
                <div className={styles.reviewCard}>
                  <span className={styles.reviewRole}>{t("itx.client")}</span>
                  <div className={styles.stars}>{"⭐".repeat(tx.clientReview.rating)}</div>
                  {tx.clientReview.comment && <p>{tx.clientReview.comment}</p>}
                  <span className={styles.reviewDate}>{fd(tx.clientReview.createdAt)}</span>
                </div>
              )}
              {tx.partnerReview?.rating && (
                <div className={styles.reviewCard}>
                  <span className={styles.reviewRole}>{t("itx.fournisseur")}</span>
                  <div className={styles.stars}>{"⭐".repeat(tx.partnerReview.rating)}</div>
                  {tx.partnerReview.comment && <p>{tx.partnerReview.comment}</p>}
                  <span className={styles.reviewDate}>{fd(tx.partnerReview.createdAt)}</span>
                </div>
              )}
            </div>
          )}

          {/* Réclamations (2026-10-31) : ne modifient jamais le statut de la transaction. */}
          {(role === "client" || (role === "partner" && isPartner) || role === "admin") && (
            <LitigesTransaction txId={tx._id} role={isPartner ? "partner" : role} ouvrable={STATUTS_RECLAMATION.includes(tx.status)} />
          )}

          {/* Ancien litige (avant le 2026-10-31), conservé pour l'historique */}
          {tx.dispute?.opened && (
            <div className={`${styles.section} ${styles.disputeSection}`}>
              <div className={styles.sectionHeader}><span><Ico e="⚠" /></span><h3>{t("itx.l.titre")}</h3></div>
              <p><strong>{t("itx.l.motif")}</strong> {tx.dispute.reason}</p>
              <p className={styles.disputeDate}>{t("itx.l.ouvert", { date: fd(tx.dispute.openedAt) })}</p>
              {tx.dispute.resolution && (
                <div className={styles.resolution}>
                  <strong>{t("itx.l.resolution")}</strong>
                  <p>{tx.dispute.resolution}</p>
                </div>
              )}
            </div>
          )}

          {/* Historique */}
          <HistoryPanel history={tx.statusHistory} />
        </div>

        {/* ── Sidebar ── */}
        <div className={styles.sidebar}>
          {/* Interlocuteur */}
          <div className={styles.sideCard}>
            <h4>{t("itx.c.titre")}</h4>
            {(() => {
              const other = role === "client" ? tx.partner : tx.client;
              if (!other) return null;
              return (
                <div className={styles.contactCard}>
                  <div className={styles.contactAvatar}>
                    {other.profilePhoto ? <img src={other.profilePhoto} alt="" /> : <span>{other.firstName?.[0] || ""}{other.lastName?.[0] || ""}</span>}
                  </div>
                  <div>
                    <p className={styles.contactName}>{other.firstName} {other.lastName}</p>
                    {other.business?.name && <p className={styles.contactCo}>{other.business.name}</p>}
                    <p className={styles.contactRole}>{role === "client" ? t("itx.c.exportateur") : t("itx.client")}</p>
                    {role === "partner" && (() => {
                      const kycCfg = KYC_CFG[other.kycStatus] ? { ...KYC_CFG[other.kycStatus], label: libelleOu(t, `itx.kyc.${other.kycStatus}`, KYC_CFG[other.kycStatus].label) } : null;
                      return kycCfg ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 6, padding: "3px 10px", borderRadius: 999, fontSize: ".75rem", fontWeight: 700, color: kycCfg.color, background: kycCfg.bg }}>
                          <Ico e={kycCfg.icon} /> {kycCfg.label}
                        </span>
                      ) : (
                        <span style={{ display: "inline-block", marginTop: 6, padding: "3px 10px", borderRadius: 999, fontSize: ".75rem", fontWeight: 700, color: "#64748b", background: "#f1f5f9" }}>
                          {t("itx.c.kycNonSoumis")}
                        </span>
                      );
                    })()}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Devis estimatif (Import Cost Engine) — avant l'offre finale contractuelle */}
          {!tx.finalOffer?.totalAmount && tx.costEstimate?.available && (
            <div className={styles.sideCard}>
              <h4><Ico e="🧮" /> {t("itx.dv.titre")}</h4>
              <div className={styles.finLines}>
                <div className={styles.finLine}><span>{t("itx.f.vehicule")}</span><strong>{fp(tx.costEstimate.breakdown.vehiclePrice, tx.costEstimate.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("iel.cout.inlandTransport")}</span><strong>{fp(tx.costEstimate.breakdown.inlandTransport, tx.costEstimate.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("iel.cout.seaFreight")}</span><strong>{fp(tx.costEstimate.breakdown.seaFreight, tx.costEstimate.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("itx.l.assurance")}</span><strong>{fp(tx.costEstimate.breakdown.insurance, tx.costEstimate.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("iel.cout.portFees")}</span><strong>{fp(tx.costEstimate.breakdown.portFees, tx.costEstimate.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("iel.cout.customs")}</span><strong>{fp(tx.costEstimate.breakdown.customs, tx.costEstimate.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("iel.cout.delivery")}</span><strong>{fp(tx.costEstimate.breakdown.delivery, tx.costEstimate.currency)}</strong></div>
                {/* Frais de service acheteur (suspendu depuis le 2026-10-30) : affiché seulement s'il existe. */}
                {tx.costEstimate.breakdown.commission > 0 && <div className={styles.finLine}><span>{t("iel.cout.commission")}</span><strong>{fp(tx.costEstimate.breakdown.commission, tx.costEstimate.currency)}</strong></div>}
                <div className={`${styles.finLine} ${styles.finTotal}`}><span>{t("itx.dv.total")}</span><strong>{fp(tx.costEstimate.grandTotal, tx.costEstimate.currency)}</strong></div>
              </div>
              <p className={styles.actionNote}>{t("itx.dv.note")}</p>
            </div>
          )}

          {/* Récap financier */}
          {tx.finalOffer?.totalAmount && (
            <div className={styles.sideCard}>
              <h4>{t("itx.f.titre")}</h4>
              <div className={styles.finLines}>
                <div className={styles.finLine}><span>{t("itx.f.vehicule")}</span><strong>{fp(tx.finalOffer.vehiclePrice, tx.finalOffer.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("itx.f.export")}</span><strong>{fp(tx.finalOffer.exportFees, tx.finalOffer.currency)}</strong></div>
                <div className={styles.finLine}><span>{t("itx.f.transport")}</span><strong>{fp(tx.finalOffer.shippingCost, tx.finalOffer.currency)}</strong></div>
                {tx.finalOffer.insurance > 0 && <div className={styles.finLine}><span>{t("itx.l.assurance")}</span><strong>{fp(tx.finalOffer.insurance, tx.finalOffer.currency)}</strong></div>}
                <div className={`${styles.finLine} ${styles.finTotal}`}><span>{t("itx.l.total")}</span><strong>{fp(tx.finalOffer.totalAmount, tx.finalOffer.currency)}</strong></div>
              </div>
              {tx.payment?.escrowRef && (
                <p className={styles.escrowRef}>{t("itx.refAncien")} {tx.payment.escrowRef}</p>
              )}
              {/* Justificatif d'un paiement réel : reçu si payé via VIT AUTO, attestation
                  de règlement si réglé en direct et confirmé par l'exportateur. */}
              {(role === "client" || role === "partner") && (tx.payment?.paidAt || tx.reglementDirect?.confirmeParExportateurLe) && (
                <button
                  type="button"
                  style={{ marginTop: 8, background: "none", border: "none", color: "#1e3a6e", cursor: "pointer", textDecoration: "underline", fontSize: ".85rem", padding: 0 }}
                  onClick={async () => {
                    const res = await fetch(`/api/import-export/transactions/${tx._id}/receipt`, { headers: { Authorization: `Bearer ${token}` } });
                    if (!res.ok) return;
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url; a.download = `recu-ie-${tx._id}.pdf`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <Ico e="📥" /> {tx.payment?.paidAt ? t("itx.f.recu") : t("itx.f.attestation")}
                </button>
              )}
            </div>
          )}

          {/* Lien chat — le chat est déjà créé à la réservation (createTransactionChat,
              voir ieTransactionController.js), donc on l'ouvre directement par son ID
              plutôt que via getOrCreateChat (qui exige un bookingId réel — une
              IETransaction n'en a pas). */}
          {tx.chat && (
            <button
              type="button"
              className={styles.sideCard}
              style={{ width: "100%", textAlign: "left", cursor: "pointer", border: "none" }}
              onClick={() => {
                const other = role === "client" ? tx.partner : tx.client;
                selectChat({ _id: tx.chat, other, type: "client_partner" });
                setChatOpen(true);
              }}
            >
              <h4><Ico e="💬" /> {t("itx.m.titre")}</h4>
              <p className={styles.chatNote}>{t("itx.m.note")}</p>
            </button>
          )}

          {/* Lien vers l'annonce */}
          <Link to={`/import-export/listings/${tx.listing?._id}`} className={styles.listingLink}>
            <Ico e="👁" /> {t("itx.voirAnnonce")}
          </Link>
        </div>
      </div>
    </div>
  );
}
