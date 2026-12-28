import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { getCountryFlag } from "../data/autocomplete";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import ReportButton from "../components/ReportButton/ReportButton";
import PriceTag from "../components/PriceTag/PriceTag";
import { INCOTERM_STAGES, getIncoterm, lieuNommeIncoterm } from "../constants/incoterms";
import { libelleIncoterm, resumeIncoterm, etapeIncoterm, partieIncoterm } from "../utils/incotermLangue";
import { libelleOu, localeDe } from "../utils/localeLangue";

// Lieu nommé affiché avec l'Incoterm (2026-12-09) : « FOB Shanghai » (port de
// départ) ou « CIF Casablanca » (port d'arrivée, s'il n'y en a qu'un).
const lieuIncoterm = (l) => {
  const lieu = lieuNommeIncoterm(l?.incoterm);
  if (lieu === "depart") return l.portDepart || "";
  if (lieu === "arrivee") return l.portsArrivee?.length === 1 ? l.portsArrivee[0] : "";
  return "";
};
import styles from "./IEListingDetail.module.css";
import { useI18n } from "../context/I18nContext";
import { lignesBonASavoir, libelleAnnulation } from "../utils/bonASavoir";

const fmtDate = (d, loc = "fr-FR") =>
  d ? new Date(d).toLocaleDateString(loc, { day: "2-digit", month: "short", year: "numeric" }) : "—";

const FUEL_LABELS = {
  essence: "Essence", diesel: "Diesel", hybride: "Hybride",
  hybride_rechargeable: "Hybride rechargeable", electrique: "Électrique",
  gpl: "GPL", gaz: "Gaz", autre: "Autre",
};
const TRANS_LABELS = {
  manuelle: "Manuelle", automatique: "Automatique", cvt: "CVT", semi_automatique: "Semi-auto",
};
const COND_LABELS = {
  neuf: "Neuf", occasion: "Occasion", reconditionne: "Reconditionné",
};
const RATING_LABEL = { excellent: "Excellent", bon: "Bon", moyen: "Moyen", mauvais: "Mauvais", na: "N/A" };
const RATING_COLOR = { excellent: "#10b981", bon: "#3b82f6", moyen: "#f59e0b", mauvais: "#ef4444", na: "#94a3b8" };
const BADGE_CFG   = { silver: "🥈 Silver", gold: "🥇 Gold", platinum: "💎 Platinum", none: "" };
const PAYMENT_METHOD_LABELS = {
  carte: "💳 Carte bancaire", virement: "🏦 Virement bancaire", mobile_money: "📱 Mobile Money",
  crypto: "₿ Cryptomonnaie", lc: "📄 Lettre de crédit (L/C)", cash: "💵 Espèces à la livraison",
};

// ── Composant galerie photos ───────────────────────────────────────────────
function Gallery({ photos, mainPhoto, title }) {
  const [active, setActive] = useState(0);
  const safePhotos = photos || [];
  const all = mainPhoto && !safePhotos.includes(mainPhoto) ? [mainPhoto, ...safePhotos] : safePhotos;

  if (!all.length) {
    return <div className={styles.galleryFallback}><span><Ico e="🚗" /></span><p>{title}</p></div>;
  }
  return (
    <div className={styles.gallery}>
      <div className={styles.galleryMain}>
        <img src={all[active]} alt={title} />
        {all.length > 1 && (
          <>
            <button className={`${styles.galleryArrow} ${styles.galleryArrowLeft}`}
              onClick={() => setActive((i) => (i - 1 + all.length) % all.length)}>‹</button>
            <button className={`${styles.galleryArrow} ${styles.galleryArrowRight}`}
              onClick={() => setActive((i) => (i + 1) % all.length)}>›</button>
            <div className={styles.galleryCounter}>{active + 1} / {all.length}</div>
          </>
        )}
      </div>
      {all.length > 1 && (
        <div className={styles.galleryThumbs}>
          {all.map((src, i) => (
            <button key={i} className={`${styles.galleryThumb} ${i === active ? styles.galleryThumbActive : ""}`}
              onClick={() => setActive(i)}>
              <img src={src} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Rapport d'inspection ───────────────────────────────────────────────────
function InspectionSection({ listingId }) {
  const { t, lang } = useI18n();
  const note = (r) => libelleOu(t, `iel.note.${r}`, RATING_LABEL[r]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch(`/api/import-export/listings/${listingId}/inspection-report`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { setReport(d?.report || null); setLoading(false); })
      .catch(() => setLoading(false));
  }, [listingId]);

  if (loading) return <div className={styles.card}><p className={styles.loading}>{t("iel.i.chargement")}</p></div>;
  if (!report) return (
    <div className={styles.card}>
      <div className={styles.sectionHeader}><span><Ico e="🔍" /></span><h3>{t("iel.i.titre")}</h3></div>
      <p className={styles.noReport}>{t("iel.i.enPreparation")}</p>
    </div>
  );

  const components = [
    { key: "engine",       label: "Moteur",        icon: "⚙️" },
    { key: "transmission", label: "Boîte de vitesses", icon: "🔧" },
    { key: "suspension",   label: "Suspension",    icon: "🛞" },
    { key: "brakes",       label: "Freins",        icon: "🛑" },
    { key: "tires",        label: "Pneus",         icon: "⬛" },
    { key: "bodywork",     label: "Carrosserie",   icon: "🚗" },
    { key: "interior",     label: "Intérieur",     icon: "🪑" },
    { key: "electronics",  label: "Électronique",  icon: "💡" },
    { key: "battery",      label: "Batterie (VE)", icon: "🔋" },
  ];

  return (
    <div className={styles.card}>
      <div className={styles.sectionHeader}>
        <span><Ico e="🔍" /></span><h3>{t("iel.i.titreFournisseur")}</h3>
        <div className={styles.overallBadge} style={{ background: RATING_COLOR[report.overallRating] + "22", color: RATING_COLOR[report.overallRating] }}>
          {note(report.overallRating)}
        </div>
      </div>

      <div className={styles.inspMeta}>
        {report.inspectorName && <span><Ico e="👤" /> {report.inspectorName}</span>}
        {report.inspectionDate && <span><Ico e="📅" /> {fmtDate(report.inspectionDate, localeDe(lang))}</span>}
        {report.inspectionLocation && <span><Ico e="📍" /> {report.inspectionLocation}</span>}
      </div>

      <div className={styles.inspGrid}>
        {components.map(({ key, label, icon }) => {
          const comp = report[key];
          if (!comp || comp.rating === "na") return null;
          return (
            <div key={key} className={styles.inspItem}>
              <span className={styles.inspIcon}><Ico e={icon} /></span>
              <div>
                <p className={styles.inspLabel}>{libelleOu(t, `iel.insp.${key}`, label)}</p>
                <span className={styles.inspRating} style={{ color: RATING_COLOR[comp.rating] }}>
                  {note(comp.rating)}
                </span>
                {comp.notes && <p className={styles.inspNotes}>{comp.notes}</p>}
              </div>
            </div>
          );
        })}
      </div>

      {report.overallNotes && (
        <div className={styles.overallNotes}>
          <strong>{t("iel.i.observations")}</strong>
          <p>{report.overallNotes}</p>
        </div>
      )}

      {report.defects?.length > 0 && (
        <div className={styles.defects}>
          <button className={styles.defectsToggle} onClick={() => setOpen((o) => !o)}>
            <Ico e="⚠" /> {t("iel.i.defauts", { n: report.defects.length })} {open ? "▲" : "▼"}
          </button>
          {open && (
            <div className={styles.defectsList}>
              {report.defects.map((d, i) => (
                <div key={i} className={styles.defectItem}>
                  <span className={styles.defectSeverity} data-severity={d.severity}>
                    {d.severity === "majeur" ? "🔴" : d.severity === "modere" ? "🟡" : "🟢"} {libelleOu(t, `iel.gravite.${d.severity}`, d.severity)}
                  </span>
                  <p>{d.description}</p>
                  {d.photo && <img src={d.photo} alt={t("iel.i.altDefaut")} className={styles.defectPhoto} loading="lazy" decoding="async" />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {report.photos?.length > 0 && (
        <div className={styles.inspPhotos}>
          {report.photos.map((src, i) => (
            <img key={i} src={src} alt={`Inspection ${i + 1}`} loading="lazy" decoding="async" />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Calculateur du coût total d'importation (Import Cost Engine) ───────────
// Estimation instantanée (niveau 1 — voir demande produit) : le client choisit
// un pays de destination (parmi ceux déclarés par le partenaire) et voit tout
// de suite le détail transport/fret/assurance/douanes/livraison/commission.
// La ligne « Frais de service VIT AUTO » est masquée à zéro (frais suspendus, 2026-10-30).
// Rien n'est verrouillé ici — seule l'offre finale du fournisseur fait foi.
const COST_LINE_LABELS = {
  vehiclePrice: "Prix du véhicule", inlandTransport: "Transport intérieur",
  seaFreight: "Fret maritime", insurance: "Assurance maritime",
  portFees: "Frais portuaires", customs: "Douanes / transit",
  delivery: "Livraison finale", commission: "Frais de service VIT AUTO",
};
function ImportCostCalculator({ listingId, availableIn }) {
  const { fmtFromCurrency, catalogCountry, COUNTRIES_CONFIG } = useCurrency();
  const { t, lang } = useI18n();
  const ligne = (key) => libelleOu(t, `iel.cout.${key}`, COST_LINE_LABELS[key] || key);

  // Le coût d'importation s'affiche pour LE PAYS DU VISITEUR, pas pour le
  // premier de la liste du vendeur. Un acheteur à Abidjan qui voit un coût
  // calculé pour le Maroc n'a aucune raison de s'en méfier — et le chiffre lui
  // est pourtant inutile. La détection vient du profil ou de l'adresse IP
  // (CurrencyContext), avec repli sur la première destination proposée.
  const paysVisiteur = useMemo(() => {
    if (!availableIn?.length) return "";
    const nom = COUNTRIES_CONFIG?.find((c) => c.code === catalogCountry)?.name;
    const correspond = nom && availableIn.find(
      (d) => d.localeCompare(nom, "fr", { sensitivity: "base" }) === 0
    );
    return correspond || availableIn[0] || "";
  }, [availableIn, catalogCountry, COUNTRIES_CONFIG]);

  const [destCountry, setDestCountry] = useState(paysVisiteur);
  const [destCity, setDestCity]       = useState("");
  const [result, setResult]           = useState(null);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState(null);
  // Distingue « pas encore calculé » de « barème absent » : sans cette nuance,
  // l'écran ne saurait pas s'il doit afficher un tiret ou rien du tout.
  const [nonConfigure, setNonConfigure] = useState(false);

  const compute = useCallback(async (pays = destCountry, ville = destCity) => {
    if (!pays) return;
    setLoading(true); setError(null); setResult(null); setNonConfigure(false);
    try {
      const params = new URLSearchParams({ destCountry: pays });
      if (ville) params.set("destCity", ville);
      const res = await fetch(`/api/import-cost/listings/${listingId}/estimate?${params}`);
      const d = await res.json();
      if (!res.ok || !d.available) {
        // Le barème du pays n'est pas renseigné, ou l'import y est interdit
        // (limite d'âge). Dans les deux cas on n'invente aucun montant : la
        // fiche affiche un tiret et la raison, jamais un chiffre approché.
        setNonConfigure(true);
        setError(d?.message || t("iel.c.indisponible"));
        return;
      }
      setResult(d);
    } catch { setError(t("iel.errReseau")); }
    finally { setLoading(false); }
  }, [listingId, destCountry, destCity, t]);

  // Calcul immédiat pour le pays du visiteur : le coût rendu est LA question
  // qu'il se pose, la lui faire demander d'un clic revient à la lui cacher.
  useEffect(() => {
    if (!paysVisiteur) return;
    setDestCountry(paysVisiteur);
    compute(paysVisiteur, "");
    // `compute` change à chaque frappe dans la ville : on ne relance qu'au
    // changement de pays détecté.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paysVisiteur, listingId]);

  if (!availableIn?.length) return null;

  return (
    <div className={styles.card}>
      <div className={styles.sectionHeader}><span><Ico e="🧮" /></span><h3>{t("iel.c.titre")}</h3></div>
      <p style={{ fontSize: ".85rem", color: "#64748b", margin: "0 0 14px" }}>
        {t("iel.c.aide")}
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <select value={destCountry} onChange={(e) => setDestCountry(e.target.value)}
          style={{ flex: "1 1 200px", padding: "9px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}>
          {availableIn.map((c) => <option key={c} value={c}>{getCountryFlag(c)} {c}</option>)}
        </select>
        <input value={destCity} onChange={(e) => setDestCity(e.target.value)} placeholder={t("iel.c.ville")}
          style={{ flex: "1 1 160px", padding: "9px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }} />
        <button onClick={() => compute()} disabled={loading || !destCountry}
          style={{ padding: "9px 18px", background: "#1e3a6e", color: "#fff", border: "none", borderRadius: 8, fontWeight: 700, cursor: "pointer" }}>
          {loading ? t("iel.calcul") : t("iel.c.calculer")}
        </button>
      </div>

      {/* Barème absent ou import interdit : on affiche la GRILLE avec des
          tirets plutôt qu'un message d'erreur rouge. Un tiret dit « pas encore
          disponible » ; une erreur rouge dit « quelque chose est cassé », et
          fait fuir un acheteur qui n'y est pour rien. Aucun montant approché
          n'est jamais présenté — c'est sur ce chiffre qu'on engage plusieurs
          millions de francs. */}
      {nonConfigure && !loading && (
        <div style={{ background: "#f8fafc", borderRadius: 10, padding: "14px 16px", border: "1.5px dashed #cbd5e1" }}>
          {Object.keys(COST_LINE_LABELS).map((key) => (
            <div key={key} style={{ display: "flex", justifyContent: "space-between", fontSize: ".85rem", padding: "5px 0", borderBottom: "1px solid #eef1f8" }}>
              <span style={{ color: "#94a3b8" }}>{ligne(key)}</span>
              <strong style={{ color: "#94a3b8" }}>—</strong>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1rem", fontWeight: 900, paddingTop: 10, marginTop: 4, color: "#64748b" }}>
            <span>{t("iel.totalAPayer")}</span>
            <span>{t("iel.c.enCours")}</span>
          </div>
          <p style={{ fontSize: ".78rem", color: "#64748b", margin: "10px 0 0", lineHeight: 1.5 }}>
            {error}
          </p>
        </div>
      )}

      {!nonConfigure && error && (
        <p style={{ color: "#dc2626", fontSize: ".85rem" }}><Ico e="❌" /> {error}</p>
      )}

      {result && (
        <div style={{ background: "#f8fafc", borderRadius: 10, padding: "14px 16px", border: "1.5px solid #e2e8f0" }}>
          {Object.entries(result.breakdown).filter(([key, value]) => key !== "commission" || Number(value) > 0).map(([key, value]) => (
            <div key={key} style={{ display: "flex", justifyContent: "space-between", fontSize: ".85rem", padding: "5px 0", borderBottom: "1px solid #eef1f8" }}>
              <span style={{ color: "#475569" }}>{ligne(key)}</span>
              <strong>{fmtFromCurrency(value, result.currency)}</strong>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1rem", fontWeight: 900, paddingTop: 10, marginTop: 4, color: "#0f1b3f" }}>
            <span>{t("iel.totalAPayer")}</span>
            <span><PriceTag amount={result.grandTotal} sourceCurrency={result.currency} /></span>
          </div>
          {result.prixVendeur && result.prixVendeur.devise !== result.currency && (
            // Lot 4c : le devis est dans la devise du client ; le prix de
            // l'exportateur, lui, reste celui qu'il a coté, dans sa devise.
            <p style={{ fontSize: ".72rem", color: "#64748b", margin: "8px 0 0" }}>
              {t("iel.c.prixExportateur", { montant: Number(result.prixVendeur.montant).toLocaleString(localeDe(lang)), devise: result.prixVendeur.devise })}
            </p>
          )}
          {!result.laneConfigured && (
            <p style={{ fontSize: ".72rem", color: "#94a3b8", margin: "8px 0 0" }}>
              {t("iel.c.fretGenerique")}
            </p>
          )}
          {result.ageSurchargeApplied && (
            <p style={{ fontSize: ".72rem", color: "#d97706", margin: "8px 0 0" }}>
              <Ico e="⚠" /> {t("iel.c.surtaxe")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Formulaire de réservation ──────────────────────────────────────────────
// ── Achat import-export en 3 étapes (lot 4b, 23/12/2026) ───────────────────
// Destination (et prix total pour l'achat direct) → vos informations (celles
// du compte, plus un message) → récapitulatif → confirmer. Même schéma que
// les autres services.
const ETAPES_ACHAT_IE = ["Destination", "Vos informations", "Récapitulatif"];
const CLES_ETAPES_ACHAT_IE = ["destination", "infos", "recap"];

function FriseAchatIE({ etape }) {
  const { t } = useI18n();
  const libelle = (i) => libelleOu(t, `iel.etape.${CLES_ETAPES_ACHAT_IE[i]}`, ETAPES_ACHAT_IE[i]);
  return (
    <div className={styles.modalSteps}>
      <p className={styles.modalStepLabel}>{t("pub.etapeSur", { n: etape, total: 3, label: libelle(etape - 1) })}</p>
      <div className={styles.modalStepBar} aria-hidden="true">
        {ETAPES_ACHAT_IE.map((l, i) => <span key={l} className={i < etape ? styles.modalStepOn : ""} />)}
      </div>
    </div>
  );
}

// Coordonnées transmises au fournisseur : celles du compte (modifiables
// depuis « Mon compte »), pour ne pas les ressaisir à chaque demande.
function VosInformationsIE({ notes, setNotes, placeholder }) {
  const { user } = useAuth();
  const nom = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const { t } = useI18n();
  return (
    <>
      <div className={styles.recapBox} data-testid="vos-informations-ie">
        <p><strong>{nom || t("iel.v.compte")}</strong></p>
        {user?.email && <p>{user.email}</p>}
        {user?.phone && <p>{user.phone}</p>}
        <p className={styles.recapNote}>{t("iel.v.coordonnees")} <Link to="/profile">{t("iel.v.modifier")}</Link></p>
      </div>
      <label className={styles.formFull}>
        <span>{t("iel.v.message")}</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={placeholder} />
      </label>
    </>
  );
}

function useFermerAvecEchap(onClose) {
  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
}

function ReservationModal({ listing, onClose, onSuccess }) {
  const { token } = useAuth();
  const { t } = useI18n();
  const [etape, setEtape] = useState(1);
  const [form, setForm] = useState({ destCountry: "", destCity: "", notes: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);
  useFermerAvecEchap(onClose);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (loading) return;
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/import-export/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ listingId: listing._id, ...form }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      onSuccess(data.transaction);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <button className={styles.modalClose} onClick={onClose} aria-label={t("ied.fermer")}>✕</button>

        <div className={styles.modalHeader}>
          <span className={styles.modalBadge}><Ico e="🆓" /> {t("iel.r.badge")}</span>
          <h2>{t("iel.r.titre")}</h2>
          <p className={styles.modalSub}>{listing.title}</p>
        </div>
        <FriseAchatIE etape={etape} />

        <div className={styles.reserveForm}>
          {etape === 1 && (
            <div className={styles.formRow}>
              <label>
                <span>{t("iel.paysDest")}</span>
                <input value={form.destCountry} onChange={(e) => set("destCountry", e.target.value)} placeholder={t("iel.r.paysEx")} />
              </label>
              <label>
                <span>{t("iel.ville")}</span>
                <input value={form.destCity} onChange={(e) => set("destCity", e.target.value)} placeholder={t("iel.villeEx")} />
              </label>
            </div>
          )}
          {etape === 2 && (
            <VosInformationsIE notes={form.notes} setNotes={(v) => set("notes", v)} placeholder={t("iel.r.messageEx")} />
          )}
          {etape === 3 && (
            <div className={styles.recapBox} data-testid="recapitulatif-ie">
              <p><strong>{listing.title}</strong></p>
              <p>{t("iel.recap.destination")} {[form.destCity, form.destCountry].filter(Boolean).join(", ")}</p>
              {form.notes && <p>{t("iel.recap.message")} {form.notes}</p>}
              <p className={styles.recapNote} data-testid="delai-reponse">
                {t("iel.r.delai")}
              </p>
            </div>
          )}
          {error && <p className={styles.formError}><Ico e="❌" /> {error}</p>}
          <div className={styles.modalActions}>
            {etape > 1
              ? <button type="button" className={styles.btnGhost} onClick={() => { setError(null); setEtape(etape - 1); }}>{t("pub.precedent")}</button>
              : <button type="button" className={styles.btnGhost} onClick={onClose}>{t("ied.annuler")}</button>}
            {etape < 3 && (
              <button type="button" className={styles.btnPrimary} disabled={etape === 1 && !form.destCountry.trim()} onClick={() => setEtape(etape + 1)}>
                {etape === 2 ? t("iel.voirRecap") : t("pub.suivant")}
              </button>
            )}
            {etape === 3 && (
              <button type="button" className={styles.btnPrimary} disabled={loading} onClick={submit}>
                {loading ? t("iel.r.enCours") : t("iel.r.confirmer")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// ACHAT DIRECT — au prix affiché, sans négociation (voir
// ieTransactionController.createDirectPurchase). Distinct de la réservation
// gratuite ci-dessus : le client voit le total réel (véhicule + transport/
// douane/assurance calculés par l'Import Cost Engine) avant de confirmer, et
// la transaction saute directement à "payment_pending" — pas de discussion,
// pas d'offre du fournisseur à attendre.
// ═══════════════════════════════════════════════════════════════════════════
function DirectPurchaseModal({ listing, onClose, onSuccess }) {
  const { token } = useAuth();
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const [etape, setEtape]             = useState(1);
  const [destCountry, setDestCountry] = useState(listing.availableIn?.[0] || "");
  const [destCity, setDestCity]       = useState("");
  const [notes, setNotes]             = useState("");
  const [estimate, setEstimate]       = useState(null);
  const [estimating, setEstimating]   = useState(false);
  const [purchasing, setPurchasing]   = useState(false);
  const [error, setError]             = useState(null);
  useFermerAvecEchap(onClose);

  const fetchEstimate = async () => {
    if (!destCountry) return;
    setEstimating(true); setError(null); setEstimate(null);
    try {
      const params = new URLSearchParams({ destCountry });
      if (destCity) params.set("destCity", destCity);
      const res = await fetch(`/api/import-cost/listings/${listing._id}/estimate?${params}`);
      const d = await res.json();
      if (!res.ok || !d.available) { setError(d.message || t("iel.c.indisponible")); return; }
      setEstimate(d);
    } catch { setError(t("iel.errReseau")); }
    finally { setEstimating(false); }
  };

  const confirmPurchase = async () => {
    // Bug réel corrigé (audit) : pas de garde de ré-entrance sur un achat
    // direct réel (création de transaction) — un double-clic pouvait créer
    // deux transactions pour le même achat.
    if (purchasing) return;
    setPurchasing(true); setError(null);
    try {
      const res = await fetch("/api/import-export/transactions/direct-purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ listingId: listing._id, destCountry, destCity, notes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      onSuccess(data.transaction);
    } catch (err) {
      setError(err.message);
    } finally {
      setPurchasing(false);
    }
  };

  const detailTotal = estimate && (
    <div className={styles.recapBox} data-testid="total-achat-ie">
      {Object.entries(estimate.breakdown).filter(([key, value]) => key !== "commission" || Number(value) > 0).map(([key, value]) => (
        <div key={key} style={{ display: "flex", justifyContent: "space-between", fontSize: ".82rem", padding: "4px 0", color: "#475569" }}>
          <span>{libelleOu(t, `iel.cout.${key}`, COST_LINE_LABELS[key] || key)}</span>
          <span>{Number(value).toLocaleString(loc)} {estimate.currency}</span>
        </div>
      ))}
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1rem", fontWeight: 900, paddingTop: 10, marginTop: 4, borderTop: "1px solid #e2e8f0", color: "#0f1b3f" }}>
        <span>{t("iel.totalAPayer")}</span>
        <strong>{estimate.grandTotal.toLocaleString(loc)} {estimate.currency}</strong>
      </div>
    </div>
  );

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <button className={styles.modalClose} onClick={onClose} aria-label={t("ied.fermer")}>✕</button>

        <div className={styles.modalHeader}>
          <span className={styles.modalBadge}><Ico e="🛒" /> {t("iel.a.badge")}</span>
          <h2>{t("iel.a.titre")}</h2>
          <p className={styles.modalSub}>{listing.title}</p>
        </div>

        {!listing.availableIn?.length ? (
          <p className={styles.formError}>{t("iel.a.aucuneDest")}</p>
        ) : (
          <>
            <FriseAchatIE etape={etape} />
            {etape === 1 && (
              <>
                <p className={styles.modalSub}>{t("iel.a.sous")}</p>
                <div className={styles.formRow}>
                  <label>
                    <span>{t("iel.paysDest")}</span>
                    <select value={destCountry} onChange={(e) => { setDestCountry(e.target.value); setEstimate(null); }}>
                      {listing.availableIn.map((c) => <option key={c} value={c}>{getCountryFlag(c)} {c}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>{t("iel.ville")}</span>
                    <input value={destCity} onChange={(e) => { setDestCity(e.target.value); setEstimate(null); }} placeholder={t("iel.villeEx")} />
                  </label>
                </div>
                {!estimate && (
                  <button type="button" className={styles.btnPrimary} onClick={fetchEstimate} disabled={estimating || !destCountry}>
                    {estimating ? t("iel.calcul") : t("iel.a.calculer")}
                  </button>
                )}
                {detailTotal}
              </>
            )}
            {etape === 2 && <VosInformationsIE notes={notes} setNotes={setNotes} placeholder={t("iel.a.messageEx")} />}
            {etape === 3 && (
              <>
                <div className={styles.recapBox} data-testid="recapitulatif-ie">
                  <p><strong>{listing.title}</strong></p>
                  <p>{t("iel.recap.destination")} {[destCity, destCountry].filter(Boolean).join(", ")}</p>
                  {notes && <p>{t("iel.recap.message")} {notes}</p>}
                </div>
                {detailTotal}
                <p className={styles.recapNote}>{t("iel.a.note")}</p>
              </>
            )}

            {error && <p className={styles.formError}><Ico e="❌" /> {error}</p>}

            <div className={styles.modalActions}>
              {etape > 1
                ? <button type="button" className={styles.btnGhost} onClick={() => { setError(null); setEtape(etape - 1); }}>{t("pub.precedent")}</button>
                : <button type="button" className={styles.btnGhost} onClick={onClose}>{t("ied.annuler")}</button>}
              {etape < 3 && (
                <button type="button" className={styles.btnPrimary} disabled={etape === 1 && !estimate} onClick={() => setEtape(etape + 1)}>
                  {etape === 2 ? t("iel.voirRecap") : t("pub.suivant")}
                </button>
              )}
              {etape === 3 && estimate && (
                <button type="button" className={styles.btnPrimary} onClick={confirmPurchase} disabled={purchasing}>
                  {purchasing ? t("iel.a.enCours") : t("iel.a.confirmer", { montant: `${estimate.grandTotal.toLocaleString(loc)} ${estimate.currency}` })}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PAGE PRINCIPALE
// ═══════════════════════════════════════════════════════════════════════════
export default function IEListingDetail() {
  const { id }        = useParams();
  const navigate      = useNavigate();
  const { user } = useAuth();

  const [listing,     setListing]     = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState(null);
  const [showReserve, setShowReserve] = useState(false);
  const [showDirectPurchase, setShowDirectPurchase] = useState(false);
  const [activeTab,   setActiveTab]   = useState("details");
  const { t, lang } = useI18n();
  const [bonASavoir,  setBonASavoir]  = useState([]);
  const [bonASavoirDetail, setBonASavoirDetail] = useState(null);
  const [annulation,  setAnnulation]  = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/import-export/listings/${id}`);
      if (!res.ok) throw new Error(t("iel.p.introuvableMsg"));
      const d = await res.json();
      setListing(d.listing);
      setBonASavoir(Array.isArray(d.bonASavoir) ? d.bonASavoir : []);
      setBonASavoirDetail(Array.isArray(d.bonASavoirDetail) ? d.bonASavoirDetail : null);
      setAnnulation(d.annulation || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => { load(); }, [load]);

  // Aperçu WhatsApp/Facebook spécifique à CETTE annonce — sans ce hook, le lien
  // partagé affiche toujours le titre/l'image génériques de la page d'accueil
  // (voir hooks/useDocumentMeta.js).
  useDocumentMeta(listing ? {
    title:       listing.title,
    description: listing.description,
    image:       listing.mainPhoto || listing.photos?.[0],
    url:         `https://vit-auto.com/import-export/listings/${id}`,
  } : {});

  const handleReservationSuccess = (transaction) => {
    setShowReserve(false);
    navigate(`/import-export/transaction/${transaction._id}`);
  };

  const handleReserveClick = () => {
    if (!user) { navigate("/login", { state: { from: { pathname: `/import-export/listings/${id}` } } }); return; }
    setShowReserve(true);
  };

  const handleDirectPurchaseSuccess = (transaction) => {
    setShowDirectPurchase(false);
    navigate(`/import-export/transaction/${transaction._id}`);
  };

  const handleDirectPurchaseClick = () => {
    if (!user) { navigate("/login", { state: { from: { pathname: `/import-export/listings/${id}` } } }); return; }
    setShowDirectPurchase(true);
  };

  if (loading) return (
    <div className={styles.page}>
      <div className={styles.loadingWrap}>
        <div className={styles.spinner} />
        <p>{t("iel.p.chargement")}</p>
      </div>
    </div>
  );

  if (error || !listing) return (
    <div className={styles.page}>
      <div className={styles.errorWrap}>
        <span><Ico e="😕" /></span>
        <h2>{t("iel.p.introuvable")}</h2>
        <p>{error}</p>
        <Link to="/import-export/listings" className={styles.btnPrimary}>{t("iel.p.retour")}</Link>
      </div>
    </div>
  );

  const badge = BADGE_CFG[listing.importerProfile?.badgeLevel || "none"];

  return (
    <div className={styles.page}>
      {/* ── Breadcrumb ── */}
      <div className={styles.breadcrumb}>
        <Link to="/">{t("iel.p.accueil")}</Link>
        <span>/</span>
        <Link to="/import-export">Import / Export</Link>
        <span>/</span>
        <Link to="/import-export/listings">{t("ied.k.annonces")}</Link>
        <span>/</span>
        <span>{listing.title}</span>
      </div>

      <div className={styles.layout}>
        {/* ── Colonne principale ── */}
        <div className={styles.main}>

          {/* Galerie */}
          <Gallery photos={listing.photos} mainPhoto={listing.mainPhoto} title={listing.title} />

          {/* En-tête véhicule */}
          <div className={styles.card}>
            <div className={styles.listingHeader}>
              <div>
                <h1 className={styles.title}>{listing.title}</h1>
                <div className={styles.metaRow}>
                  <span className={styles.badgePill}><Ico e="🌍" /> Import/Export</span>
                  {listing.incoterm && (
                    <span className={styles.badgePill} title={libelleIncoterm(t, getIncoterm(listing.incoterm))}><Ico e="📦" /> {listing.incoterm}{lieuIncoterm(listing) ? ` ${lieuIncoterm(listing)}` : ""}</span>
                  )}
                  <span className={styles.origin}>{getCountryFlag(listing.sourceCountry)} {listing.sourceCountry}</span>
                  {listing.sourceCity && <span>· {listing.sourceCity}</span>}
                  {badge && <span className={styles.badgePill}>{badge}</span>}
                  <span className={styles.condition}>{libelleOu(t, `ied.etat.${listing.condition}`, COND_LABELS[listing.condition] || listing.condition)}</span>
                </div>
                <div style={{ marginTop: 8 }}>
                  <ReportButton targetType="ie_listing" targetId={listing._id} compact />
                </div>
              </div>
              <div className={styles.priceBlock}>
                <span className={styles.price}><PriceTag amount={listing.price} sourceCurrency={listing.currency} /></span>
                {listing.negotiable && <span className={styles.neg}>{t("iel.negociable")}</span>}
              </div>
            </div>

            {/* Onglets */}
            <div className={styles.tabs}>
              {["details", "inspection", "transport", "fournisseur"].map((tab) => (
                <button
                  key={tab}
                  className={`${styles.tab} ${activeTab === tab ? styles.tabActive : ""}`}
                  onClick={() => setActiveTab(tab)}
                >
                  {{ details: t("iel.o.details"), inspection: t("iel.o.inspection"), transport: t("iel.o.transport"), fournisseur: t("iel.o.fournisseur") }[tab]}
                </button>
              ))}
            </div>
          </div>

          {/* ── Onglet Détails ── */}
          {activeTab === "details" && (
            <div className={styles.card}>
              <div className={styles.sectionHeader}><span><Ico e="📋" /></span><h3>{t("iel.d.caracteristiques")}</h3></div>
              <div className={styles.specsGrid}>
                <div className={styles.specItem}><span>{t("iel.d.marque")}</span><strong>{listing.make}</strong></div>
                <div className={styles.specItem}><span>{t("iel.d.modele")}</span><strong>{listing.model}</strong></div>
                <div className={styles.specItem}><span>{t("iel.d.annee")}</span><strong>{listing.year}</strong></div>
                <div className={styles.specItem}><span>{t("iel.d.km")}</span><strong>{listing.mileage?.toLocaleString(localeDe(lang)) || 0} km</strong></div>
                <div className={styles.specItem}><span>{t("iel.d.carburant")}</span><strong>{libelleOu(t, listing.fuelType === "gaz" ? "iel.fuel.gaz" : `fuel.${listing.fuelType}`, FUEL_LABELS[listing.fuelType] || listing.fuelType)}</strong></div>
                <div className={styles.specItem}><span>{t("iel.d.transmission")}</span><strong>{libelleOu(t, `iel.boite.${listing.transmission}`, TRANS_LABELS[listing.transmission] || listing.transmission)}</strong></div>
                {listing.bodyType && <div className={styles.specItem}><span>{t("iel.d.carrosserie")}</span><strong>{listing.bodyType}</strong></div>}
                {listing.color    && <div className={styles.specItem}><span>{t("iel.d.couleur")}</span><strong>{listing.color}</strong></div>}
                {listing.vin      && <div className={styles.specItem}><span>VIN</span><strong className={styles.vin}>{listing.vin}</strong></div>}
                <div className={styles.specItem}><span>{t("iel.d.stock")}</span><strong>{t("iel.d.unites", { n: listing.stockQty })}</strong></div>
              </div>

              {listing.description && (
                <div className={styles.description}>
                  <h4>{t("iel.d.description")}</h4>
                  <p>{listing.description}</p>
                </div>
              )}

              {listing.vehicleHistory && (
                <div className={styles.history}>
                  <h4><Ico e="📜" /> {t("iel.d.historique")}</h4>
                  <p>{listing.vehicleHistory}</p>
                </div>
              )}

              {listing.videoUrl && (() => {
                const ytMatch = listing.videoUrl.match(
                  /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/
                );
                if (!ytMatch) return null;
                return (
                  <div className={styles.videoWrap}>
                    <h4><Ico e="📹" /> {t("iel.d.video")}</h4>
                    <div className={styles.videoEmbed}>
                      <iframe
                        src={`https://www.youtube.com/embed/${ytMatch[1]}`}
                        title={t("iel.d.video")}
                        allowFullScreen
                      />
                    </div>
                  </div>
                );
              })()}

              {listing.availableIn?.length > 0 && (
                <div className={styles.availability}>
                  <h4><Ico e="🌍" /> {t("iel.d.livraison")}</h4>
                  <div className={styles.availTags}>
                    {listing.availableIn.map((c) => <span key={c}>{getCountryFlag(c)} {c}</span>)}
                  </div>
                </div>
              )}

              {listing.priceIncludes?.length > 0 && (
                <div className={styles.includes}>
                  <h4><Ico e="✅" /> {t("iel.d.prixInclut")}</h4>
                  <ul>{listing.priceIncludes.map((item, i) => <li key={i}>{item}</li>)}</ul>
                </div>
              )}

              {/* Bon à savoir (13/12/2026) : ce que le prix comprend, l'usure, la
                  livraison, les papiers et la règle d'annulation — avant de
                  réserver ou d'acheter, pas après. */}
              {(bonASavoir.length > 0 || annulation) && (
                <div className={`${styles.includes} ${styles.bonASavoir}`} data-testid="bon-a-savoir-import">
                  <h4><Ico e="ℹ️" /> {t("bas.titre")}</h4>
                  <ul>
                    {lignesBonASavoir(t, lang, bonASavoir, bonASavoirDetail).map((ligne, i) => <li key={i}>{ligne}</li>)}
                    {annulation?.libelle && <li>{libelleAnnulation(t, annulation)}</li>}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* ── Onglet Inspection ── */}
          {activeTab === "inspection" && <InspectionSection listingId={id} />}

          {/* ── Onglet Transport ── */}
          {activeTab === "transport" && (
            <div className={styles.card}>
              <div className={styles.sectionHeader}><span><Ico e="🚢" /></span><h3>{t("iel.t.titre")}</h3></div>

              {listing.incoterm && getIncoterm(listing.incoterm) && (
                <div className={styles.incotermBox}>
                  <h4><Ico e="📦" /> Incoterm : {libelleIncoterm(t, getIncoterm(listing.incoterm))}</h4>
                  <p className={styles.incotermSummary}>{resumeIncoterm(t, getIncoterm(listing.incoterm))}</p>
                  {(listing.portDepart || listing.portsArrivee?.length > 0) && (
                    <p className={styles.incotermSummary}>
                      {listing.portDepart && <>{t("iel.t.portDepart")} <strong>{listing.portDepart}</strong>. </>}
                      {listing.portsArrivee?.length > 0 && <>{t("iel.t.portsArrivee")} <strong>{listing.portsArrivee.join(", ")}</strong>.</>}
                    </p>
                  )}
                  <div className={styles.incotermStages}>
                    {INCOTERM_STAGES.map(([key, stageLabel]) => {
                      const who = getIncoterm(listing.incoterm).responsibilities[key];
                      return (
                        <div key={key} className={styles.incotermStage}>
                          <span>{etapeIncoterm(t, key, stageLabel)}</span>
                          <strong className={who === "vendeur" ? styles.incotermSeller : styles.incotermBuyer}>
                            {partieIncoterm(t, who)}
                          </strong>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className={styles.transportGrid}>
                {listing.estimatedShippingCost != null && (
                  <div className={styles.transportItem}>
                    <span><Ico e="💶" /></span>
                    <div>
                      <p>{t("iel.t.cout")}</p>
                      <strong><PriceTag amount={listing.estimatedShippingCost} sourceCurrency={listing.shippingCostCurrency} /></strong>
                    </div>
                  </div>
                )}
                {listing.estimatedDelay && (
                  <div className={styles.transportItem}>
                    <span><Ico e="⏱️" /></span>
                    <div>
                      <p>{t("iel.t.delai")}</p>
                      <strong>{listing.estimatedDelay}</strong>
                    </div>
                  </div>
                )}
                {listing.shippingType && (
                  <div className={styles.transportItem}>
                    <span><Ico e="🚢" /></span>
                    <div>
                      <p>{t("iel.t.type")}</p>
                      <strong style={{ textTransform: "capitalize" }}>{libelleOu(t, `ied.transport.${listing.shippingType}`, listing.shippingType)}</strong>
                    </div>
                  </div>
                )}
              </div>

              {listing.exportDocumentsAvailable?.length > 0 && (
                <div className={styles.exportDocs}>
                  <h4><Ico e="📄" /> {t("iel.t.documents")}</h4>
                  <div className={styles.docTags}>
                    {listing.exportDocumentsAvailable.map((doc, i) => (
                      <span key={i} className={styles.docTag}>✓ {doc}</span>
                    ))}
                  </div>
                </div>
              )}

              {listing.acceptedPaymentMethods?.length > 0 && (
                <div className={styles.exportDocs}>
                  <h4><Ico e="💳" /> {t("ied.f.paiements")}</h4>
                  <div className={styles.docTags}>
                    {listing.acceptedPaymentMethods.map((pm, i) => (
                      <span key={i} className={styles.docTag}>{libelleOu(t, `iel.pay.${pm}`, PAYMENT_METHOD_LABELS[pm] || pm)}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.transportNote}>
                <span><Ico e="ℹ️" /></span>
                <p>{t("iel.t.note")}</p>
              </div>
            </div>
          )}

          {activeTab === "transport" && (
            <ImportCostCalculator listingId={id} availableIn={listing.availableIn} />
          )}

          {/* ── Onglet Fournisseur ── */}
          {activeTab === "fournisseur" && (
            <div className={styles.card}>
              <div className={styles.sectionHeader}><span><Ico e="🏢" /></span><h3>{t("iel.f.titre")}</h3></div>
              <div className={styles.partnerCard}>
                <div className={styles.partnerAvatar}>
                  {listing.partner?.profilePhoto
                    ? <img src={listing.partner.profilePhoto} alt="" />
                    : <span>{listing.partner?.firstName?.[0] || ""}{listing.partner?.lastName?.[0] || ""}</span>
                  }
                </div>
                <div className={styles.partnerInfo}>
                  <h4>{listing.partner?.firstName} {listing.partner?.lastName}</h4>
                  {listing.partner?.business?.name && <p className={styles.company}>{listing.partner.business.name}</p>}
                  {listing.importerProfile?.companyName && <p className={styles.company}><Ico e="🏢" /> {listing.importerProfile.companyName}</p>}
                  {badge && <p className={styles.partnerBadge}>{badge} {t("iel.f.verifie")}</p>}
                  {listing.importerProfile?.operatingCountries?.length > 0 && (
                    <p className={styles.countries}><Ico e="🌍" /> {listing.importerProfile.operatingCountries.slice(0, 5).join(", ")}</p>
                  )}
                </div>
              </div>
              <div className={styles.partnerStats}>
                <div><span><Ico e="👁" /></span><strong>{listing.views || 0}</strong><p>{t("iel.f.vues")}</p></div>
                <div><span><Ico e="📩" /></span><strong>{listing.inquiries || 0}</strong><p>{t("iel.f.demandes")}</p></div>
                <div><span><Ico e="📅" /></span><strong>{fmtDate(listing.createdAt, localeDe(lang))}</strong><p>{t("iel.f.publie")}</p></div>
              </div>
            </div>
          )}
        </div>

        {/* ── Sidebar ── */}
        <div className={styles.sidebar}>
          <div className={styles.stickyCard}>
            <div className={styles.sidePrice}>
              <span className={styles.sidePriceLabel}>{t("iel.s.prix")}</span>
              <span className={styles.sidePriceValue}><PriceTag amount={listing.price} sourceCurrency={listing.currency} /></span>
              {listing.negotiable && <span className={styles.neg}>{t("iel.negociable")}</span>}
            </div>

            {listing.estimatedShippingCost != null && (
              <div className={styles.sideShipping}>
                <span><Ico e="🚢" /> {t("iel.s.transport")}</span>
                <strong><PriceTag amount={listing.estimatedShippingCost} sourceCurrency={listing.shippingCostCurrency} /></strong>
              </div>
            )}

            {listing.estimatedDelay && (
              <div className={styles.sideDelay}>
                <span><Ico e="⏱️" /> {t("iel.s.delai")}</span>
                <strong>{listing.estimatedDelay}</strong>
              </div>
            )}

            <button
              className={styles.btnReserve}
              onClick={handleDirectPurchaseClick}
              disabled={listing.status !== "approved" || listing.stockQty <= 0 || !listing.availableIn?.length}
            >
              {listing.stockQty <= 0 ? t("iel.s.epuise") : t("iel.s.achatDirect")}
            </button>

            <button
              className={styles.btnGhost}
              style={{ width: "100%", marginTop: 8 }}
              onClick={handleReserveClick}
              disabled={listing.status !== "approved" || listing.stockQty <= 0}
            >
              {listing.stockQty <= 0 ? t("iel.s.epuise") : <><Ico e="🆓" /> {t("iel.s.reserver")}</>}
            </button>

            <p className={styles.reserveNote}>
              {t("iel.s.note")}
            </p>

            <div className={styles.sideSteps}>
              <h4>{t("iel.s.comment")}</h4>
              {[
                t("iel.s.e1"),
                t("iel.s.e2"),
                t("iel.s.e3"),
                t("iel.s.e4"),
                t("iel.s.e5"),
                t("iel.s.e6"),
              ].map((step, i) => (
                <div key={i} className={styles.sideStep}>
                  <span className={styles.stepNum}>{i + 1}</span>
                  <p>{step}</p>
                </div>
              ))}
              <p style={{ fontSize: ".76rem", color: "#94a3b8", marginTop: 8, fontStyle: "italic" }}>
                {t("iel.s.noteDirect")}
              </p>
            </div>

            <div className={styles.sideContact}>
              <Link to="/import-export" className={styles.btnGhost}>{t("iel.s.toutes")}</Link>
            </div>
          </div>
        </div>
      </div>

      {showReserve && (
        <ReservationModal
          listing={listing}
          onClose={() => setShowReserve(false)}
          onSuccess={handleReservationSuccess}
        />
      )}
      {showDirectPurchase && (
        <DirectPurchaseModal
          listing={listing}
          onClose={() => setShowDirectPurchase(false)}
          onSuccess={handleDirectPurchaseSuccess}
        />
      )}
    </div>
  );
}
