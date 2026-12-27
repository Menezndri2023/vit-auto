import Ico from "../components/Icone/Ico";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useState, useEffect, useMemo } from "react";
import { useVehicles } from "../context/VehicleContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { useI18n } from "../context/I18nContext";
import { libelleTraduit } from "../i18n/libelles";
import ReportButton from "../components/ReportButton/ReportButton";
import PriceTag from "../components/PriceTag/PriceTag";
import AvisRessource from "../components/AvisRessource/AvisRessource";
import DeliveryMapPicker from "../components/DeliveryMapPicker/DeliveryMapPicker";
import {
  PART_CATEGORY_LABELS, PART_CATEGORY_ICONS, PART_CONDITION_LABELS, MAX_PART_QUANTITY,
} from "../constants/spareParts";
import styles from "./Booking.module.css";
import dbStyles from "./DriverBooking.module.css";
import { BandeauDemo } from "../components/BadgeDemo/BadgeDemo";
import BadgeDelaiReponse from "../components/BadgeDelaiReponse/BadgeDelaiReponse";
import { lignesBonASavoir, libelleAnnulation } from "../utils/bonASavoir";

// Fiche d'une pièce détachée + commande (secteur « pièces », 2026-09-14).
// Une pièce est TOUJOURS livrée : le client renseigne son adresse, le devis de
// livraison vient du serveur (même calcul que la facturation — voir
// services/partShipping.js), et la commande part directement chez le vendeur.
// État de la pièce : mêmes libellés que les annonces import-export.
const CLE_ETAT_PIECE = { neuf: "iel.condNew", occasion: "iel.condUsed", reconditionne: "iel.refurbished" };

const PartOrder = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getItemById } = useVehicles();
  const { user, token } = useAuth();
  const { success, error } = useToast();
  const { COUNTRIES_CONFIG, rateFromUSD } = useCurrency();
  const { t, lang } = useI18n();
  // Noms de pays : liste française d'origine en français, nom fourni par le
  // navigateur (code ISO) dans les autres langues.
  const nomPays = (code, nomFr) => {
    if (!code || lang === "fr") return nomFr || code;
    try { return new Intl.DisplayNames([lang === "zh" ? "zh-Hans" : lang], { type: "region" }).of(code) || nomFr || code; } catch { return nomFr || code; }
  };

  const fromContext = getItemById(id);
  const [fetched, setFetched] = useState(null);
  // « Bon à savoir » (garantie, retour, état) et règle d'annulation : toujours
  // lus sur la fiche serveur, même quand l'annonce vient du catalogue.
  const [extras, setExtras] = useState(null);
  useEffect(() => {
    if (!id) return;
    // Annonce absente du contexte (accès direct avant le chargement du
    // catalogue, ou fiche filtrée par pays) : on la lit directement.
    fetch(`/api/parts/${id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.part) return;
        setFetched(d.part);
        setExtras({ bonASavoir: d.bonASavoir || [], bonASavoirDetail: d.bonASavoirDetail || null, annulation: d.annulation || null, delaiReponse: d.delaiReponse || null });
      })
      .catch(() => {});
  }, [id, token]);
  const part = fromContext || fetched;

  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName,  setLastName]  = useState(user?.lastName  || "");
  const [email,     setEmail]     = useState(user?.email     || "");
  const [phone,     setPhone]     = useState(user?.phone     || "");
  const [quantity,  setQuantity]  = useState(1);
  const [address,   setAddress]   = useState(user?.address || "");
  const [ville,     setVille]     = useState(user?.defaultLocation?.city || "");
  const [country,   setCountry]   = useState(user?.country || "");
  // Coordonnées pré-remplies (22/12/2026) : le compte arrive souvent après
  // l'ouverture de la page — on complète les champs encore vides seulement.
  useEffect(() => {
    if (!user) return;
    setFirstName((v) => v || user.firstName || "");
    setLastName((v) => v || user.lastName || "");
    setEmail((v) => v || user.email || "");
    setPhone((v) => v || user.phone || "");
    setAddress((v) => v || user.address || "");
    setVille((v) => v || user.defaultLocation?.city || "");
    setCountry((v) => v || user.country || "");
  }, [user]);
  const [editInfos, setEditInfos] = useState(!(user?.firstName && user?.phone));
  const [position,  setPosition]  = useState(null);
  const [showMap,   setShowMap]   = useState(false);
  const [instructions, setInstructions] = useState("");
  const [quote,     setQuote]     = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (part?.minOrderQty > 1) setQuantity(part.minOrderQty);
  }, [part?.minOrderQty]);
  // Pays de livraison : celui du client s'il est desservi, sinon celui de
  // l'annonce — un client ivoirien qui commande une pièce marocaine voyait
  // « Côte d'Ivoire » présélectionné et un refus à l'envoi.
  useEffect(() => {
    if (!part) return;
    const desservis = [part.country, ...(part.shipping?.countries || [])].filter(Boolean);
    setCountry((c) => (c && desservis.includes(c)) ? c : (desservis[0] || c || ""));
  }, [part]);

  const photo = useMemo(() => part?.thumbnail || part?.images?.[0] || null, [part]);
  const [activePhoto, setActivePhoto] = useState(null);

  // Devis de livraison — recalculé à chaque changement de quantité/position.
  useEffect(() => {
    if (!part?._id) return;
    const q = new URLSearchParams({ quantity: String(quantity || 1) });
    if (position?.lat != null) { q.set("lat", position.lat); q.set("lng", position.lng); }
    const ctrl = new AbortController();
    fetch(`/api/parts/${part._id}/shipping-quote?${q}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setQuote(d); })
      .catch(() => {});
    return () => ctrl.abort();
  }, [part?._id, quantity, position]);

  if (!part) {
    return (
      <div className={styles.content} style={{ maxWidth: 560, margin: "40px auto" }}>
        <h1 className={dbStyles.driverName}>{t("po.notFound")}</h1>
        <p className={dbStyles.driverSubtitle}>{t("po.notFoundSub")}</p>
        <Link to="/catalogue?mode=Pieces" className={dbStyles.notFoundLink}>{t("po.backToParts")}</Link>
      </div>
    );
  }

  const isImport = part.saleMode === "import";
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const stockInsuffisant = part.stock != null && qty > part.stock;
  const needsPosition = part.shipping?.mode === "distance" && !position;
  // Pièce enregistrée dans la devise de son pays (lot 4a, `part.prixDevise`) :
  // prix, frais et devis sont déjà dans cette devise, affichés tels quels
  // (PriceTag devisePrix). Ancienne pièce en USD : montants dans la devise
  // saisie par le vendeur (380 DH), frais convertis au même taux.
  const entryCur = part.priceEntryCurrency || part.currency || null;
  const entered = (usd) => (entryCur && entryCur !== "USD" && part.priceEntered != null ? Math.round(usd * rateFromUSD(entryCur) * 100) / 100 : null);
  const sousTotalEntered = part.priceEntered != null ? part.priceEntered * qty : null;
  const fees = (quote?.importFees ?? (isImport ? part.importInfo?.fees || 0 : 0)) + (quote?.shipping?.fee ?? 0);
  const totalEntered = sousTotalEntered != null && quote?.total != null ? Math.round((sousTotalEntered + (entered(fees) ?? fees)) * 100) / 100 : null;
  const compat = (part.compatibility || []).map((c) =>
    `${c.marque}${c.modele ? ` ${c.modele}` : ""}${c.anneeDebut || c.anneeFin ? ` (${c.anneeDebut || "…"}–${c.anneeFin || "…"})` : ""}`);

  const handleMapConfirm = ({ lat, lng, address: addr, city }) => {
    setPosition({ lat, lng });
    if (addr) setAddress(addr);
    if (city) setVille(city);
    setShowMap(false);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    // POST /api/bookings exige un compte (routes/bookings.js) : sans ce
    // renvoi, un visiteur non connecté recevait « Token manquant » en toast
    // (Booking.jsx avait déjà ce garde, pas les autres tunnels).
    if (!token) {
      navigate("/login", { state: { from: { pathname: window.location.pathname + window.location.search } } });
      return;
    }
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim()) { error(t("ab.errFill")); return; }
    if (!address.trim() || !ville.trim() || !country) { error(t("po.errAddress")); return; }
    if (qty < (part.minOrderQty || 1) || qty > MAX_PART_QUANTITY) { error(t("po.errQuantity", { min: part.minOrderQty || 1, max: MAX_PART_QUANTITY })); return; }
    if (stockInsuffisant) { error(t("po.errStock", { n: part.stock })); return; }
    if (needsPosition) { error(t("po.errPosition")); return; }

    setSubmitting(true);
    try {
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/bookings", {
        method: "POST", headers,
        body: JSON.stringify({
          type: "piece",
          partId: part._id,
          clientInfo: { firstName, lastName, email, phone },
          piece: {
            quantity: qty,
            delivery: { address: address.trim(), ville: ville.trim(), country, lat: position?.lat ?? null, lng: position?.lng ?? null, instructions: instructions.trim() || undefined },
          },
          payment: { method: "cash" },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("po.errGeneric"));
      success(t("po.ok"));
      navigate("/booking/success", { state: { booking: data.booking, payment: { paymentMethod: "cash" } } });
    } catch (err) {
      error(err.message || t("po.errGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  // Annonce de démonstration : explication, aucun formulaire (le serveur
  // refuserait de toute façon : ANNONCE_DEMONSTRATION).
  if (part?.demo) {
    return (
    <div className={styles.content} style={{ maxWidth: 720, margin: "32px auto" }}>
        <BandeauDemo />
      </div>
    );
  }

  return (
    <div className={styles.content} style={{ maxWidth: 720, margin: "32px auto" }}>
      <Link to="/catalogue?mode=Pieces" className={dbStyles.backLink}>{t("po.allParts")}</Link>

      <div className={dbStyles.driverSummary} style={{ flexWrap: "wrap" }}>
        {photo
          ? <img src={activePhoto || photo} alt={part.title} className={dbStyles.driverAvatar} style={{ borderRadius: 12, width: 96, height: 96, objectFit: "cover" }} />
          : <div className={dbStyles.driverAvatarFallback}>{PART_CATEGORY_ICONS[part.category] || "📦"}</div>}
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <strong className={dbStyles.driverName}>{part.title}</strong>
          <p className={dbStyles.driverSubtitle}>
            {PART_CATEGORY_ICONS[part.category] || "📦"} {libelleTraduit(t, "part", part.category, PART_CATEGORY_LABELS)}
            {part.brand && <> · {part.brand}</>}
            {part.reference && <> · {t("catalogue.partRef")} {part.reference}</>}
          </p>
          <p className={dbStyles.driverMeta}>
            {CLE_ETAT_PIECE[part.condition] ? t(CLE_ETAT_PIECE[part.condition]) : (PART_CONDITION_LABELS[part.condition] || part.condition)} · {t(isImport ? "po.saleImport" : "po.saleStock")}
            {part.ville && <> · <Ico e="📍" /> {part.ville}</>}
            {part.noteMoyenne > 0 && <> · <Ico e="⭐" /> {part.noteMoyenne.toFixed(1)} ({part.nombreAvis || 0})</>}
          </p>
        </div>
        <div className={dbStyles.reportWrap}>
          <ReportButton targetType="part" targetId={part._id} compact />
        </div>
      </div>

      {part.images?.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 16px" }}>
          {part.images.map((img) => (
            <button key={img} type="button" onClick={() => setActivePhoto(img)}
              style={{ padding: 0, border: `2px solid ${(activePhoto || photo) === img ? "#ff4d2d" : "#e2e8f0"}`, borderRadius: 8, background: "none", cursor: "pointer" }}>
              <img src={img} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 6, display: "block" }} loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {part.description && <p className={dbStyles.description} style={{ whiteSpace: "pre-line" }}>{part.description}</p>}

      {(compat.length > 0 || part.compatibilityText) && (
        <div className={dbStyles.fieldBlock}>
          <span className={dbStyles.fieldLabel}><Ico e="🚗" /> {t("po.compatible")}</span>
          <p className={dbStyles.hoursHint} style={{ margin: 0 }}>{[...compat, part.compatibilityText].filter(Boolean).join(" · ")}</p>
        </div>
      )}

      {part.reference && (
        <div className={dbStyles.fieldBlock}>
          <span className={dbStyles.fieldLabel}>{t("po.reference")}</span>
          <p className={dbStyles.hoursHint} style={{ margin: 0 }}>{part.reference}</p>
        </div>
      )}

      <BadgeDelaiReponse delai={extras?.delaiReponse} />

      {(extras?.bonASavoir?.length > 0 || extras?.annulation) && (
        <div data-testid="bon-a-savoir-piece" className={dbStyles.fieldBlock} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px" }}>
          <span className={dbStyles.fieldLabel}>{t("po.goodToKnow")}</span>
          <ul className={dbStyles.hoursHint} style={{ margin: 0, paddingLeft: 18 }}>
            {lignesBonASavoir(t, lang, extras.bonASavoir, extras.bonASavoirDetail).map((l) => <li key={l}>{l}</li>)}
            {extras.annulation && <li>{t("fiche.cancellation")} {libelleAnnulation(t, extras.annulation)}.</li>}
          </ul>
        </div>
      )}

      <div className={dbStyles.fieldBlock} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px" }}>
        <span className={dbStyles.fieldLabel}><Ico e="🚚" /> {t("po.delivery")}</span>
        <p className={dbStyles.hoursHint} style={{ margin: 0 }}>
          {part.shipping?.mode === "gratuit" ? t("po.freeDelivery")
            : part.shipping?.mode === "forfait" ? <>{t("po.flatDelivery")} <PriceTag devisePrix={part.prixDevise} amountUSD={part.shipping.forfait || 0} pinnedCurrency={part.currency} compact />{part.shipping?.freeAbove != null && <> — {t("po.freeAbove")} <PriceTag devisePrix={part.prixDevise} amountUSD={part.shipping.freeAbove} pinnedCurrency={part.currency} compact /></>}</>
            : t("po.distanceDelivery")}
          {" · "}{t("po.delay", { min: part.shipping?.deliveryDaysMin ?? 1, max: part.shipping?.deliveryDaysMax ?? 5 })}
          {isImport && <> {t("po.afterImport", { n: part.importInfo?.leadTimeDays || "—", pays: part.importInfo?.originCountry ? nomPays(part.importInfo.originCountry, COUNTRIES_CONFIG.find((c) => c.code === part.importInfo.originCountry)?.name) : t("po.abroad") })}</>}
        </p>
        {isImport && (
          <p className={dbStyles.hoursHint}>
            {t("po.importFeesLine")} <PriceTag devisePrix={part.prixDevise} amountUSD={part.importInfo?.fees || 0} pinnedCurrency={part.currency} compact />
            {" "}{t(part.importInfo?.customsIncluded ? "po.customsIn" : "po.customsOut")}
            {part.importInfo?.depositPercent > 0 && <> · {t("po.depositLine", { n: part.importInfo.depositPercent })}</>}
          </p>
        )}
      </div>

      <h2 className={dbStyles.sectionTitle}>{t("po.step1")}</h2>
      <div className={dbStyles.fieldBlock}>
        <input type="number" min={part.minOrderQty || 1} max={part.stock != null ? Math.min(part.stock, MAX_PART_QUANTITY) : MAX_PART_QUANTITY}
          value={quantity} onChange={(e) => setQuantity(e.target.value)} className={dbStyles.textInput} style={{ maxWidth: 140 }} />
        <p className={dbStyles.hoursHint}>
          <PriceTag devisePrix={part.prixDevise} amountUSD={part.price} pinnedCurrency={part.currency} enteredAmount={part.priceEntered} enteredCurrency={part.priceEntryCurrency} compact /> {t("po.perUnit")}
          {part.stock != null && <> · {t("po.inStock", { n: part.stock })}</>}
          {part.minOrderQty > 1 && <> · {t("po.minimum", { n: part.minOrderQty })}</>}
        </p>
        {stockInsuffisant && <div className={dbStyles.conflictWarning}><Ico e="⛔" /> {t("po.stockShort")}</div>}
      </div>

      <h2 className={dbStyles.sectionTitle}>{t("po.step2")}</h2>
      {editInfos ? (
        <div className={dbStyles.formGrid2}>
          <input className={styles.input} placeholder={t("booking.firstNamePlaceholder")} value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" />
          <input className={styles.input} placeholder={t("booking.lastNamePlaceholder")} value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" />
          <input className={styles.input} type="email" placeholder={t("booking.emailPlaceholder")} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <input className={styles.input} type="tel" placeholder={t("booking.phonePlaceholder")} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
        </div>
      ) : (
        // Client connecté : ses coordonnées sont connues, une ligne suffit.
        <div className={dbStyles.fieldBlock} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "10px 14px" }}>
          <span style={{ fontSize: ".9rem", color: "#0f1b3f" }}><strong>{firstName} {lastName}</strong> · {phone}{email ? ` · ${email}` : ""}</span>
          <button type="button" onClick={() => setEditInfos(true)} style={{ background: "none", border: "none", color: "#2563eb", fontWeight: 700, cursor: "pointer", fontSize: ".85rem" }}>{t("common.edit")}</button>
        </div>
      )}

      <h2 className={dbStyles.sectionTitle}>{t("po.addressTitle")}</h2>
      <div className={dbStyles.formGrid2}>
        <input className={`${styles.input} ${dbStyles.fieldFull}`} placeholder={t("po.addressPh")} value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" />
        <input className={styles.input} placeholder={t("po.cityPh")} value={ville} onChange={(e) => setVille(e.target.value)} autoComplete="address-level2" />
        <select className={styles.input} value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="">{t("po.countryPh")}</option>
          {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {nomPays(c.code, c.name)}</option>)}
        </select>
        <input className={`${styles.input} ${dbStyles.fieldFull}`} placeholder={t("po.instructionsPh")} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      </div>
      {/* La carte n'est utile que si le vendeur facture au kilomètre : ailleurs
          elle encombrait le formulaire sans rien apporter. */}
      {part.shipping?.mode === "distance" && (
      <div className={dbStyles.fieldBlock}>
        <button type="button" onClick={() => setShowMap(true)}
          style={{ background: "#fff", color: "#0f1b3f", border: "1.5px solid #d1d9e8", padding: "10px 16px", borderRadius: 10, cursor: "pointer", fontWeight: 700 }}>
          <Ico e="🗺️" /> {t(position ? "po.mapEdit" : "po.mapPlace")}
        </button>
        {position && <p className={dbStyles.hoursHint}>{t("po.positionSaved", { lat: position.lat.toFixed(4), lng: position.lng.toFixed(4) })}</p>}
        {needsPosition && <p className={dbStyles.hoursHint} style={{ color: "#b45309" }}>{t("po.needsPosition")}</p>}
        {showMap && (
          <DeliveryMapPicker initialPosition={position} fallbackCenter={part.coordonnees?.lat != null ? part.coordonnees : undefined}
            onConfirm={handleMapConfirm} onClose={() => setShowMap(false)} />
        )}
      </div>
      )}

      <h2 className={dbStyles.sectionTitle}>{t("po.step3")}</h2>
      <p style={{ margin: "0 0 18px", fontSize: ".86rem", color: "#475569", lineHeight: 1.55 }}>
        <Ico e="💵" /> <strong>{t("po.cashOnDelivery")}</strong>{isImport && part.importInfo?.depositPercent > 0 && <> {t("po.depositPaid", { n: part.importInfo.depositPercent })}</>} {t("po.sellerInformed")}
      </p>

      <div className={dbStyles.totalBar} style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span className={dbStyles.totalLabel}>{t("po.partTimes", { n: qty })}</span><span><PriceTag devisePrix={part.prixDevise} amountUSD={part.price * qty} pinnedCurrency={part.currency} enteredAmount={sousTotalEntered} enteredCurrency={part.priceEntryCurrency} compact /></span></div>
        {isImport && <div style={{ display: "flex", justifyContent: "space-between" }}><span className={dbStyles.totalLabel}>{t("po.importFees")}</span><span><PriceTag devisePrix={part.prixDevise} amountUSD={quote?.importFees ?? part.importInfo?.fees ?? 0} pinnedCurrency={part.currency} compact /></span></div>}
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className={dbStyles.totalLabel}>{t("po.delivery")}</span>
          <span>{quote?.shipping?.fee == null ? (quote?.shipping?.detail || "—") : <PriceTag devisePrix={part.prixDevise} amountUSD={quote.shipping.fee} pinnedCurrency={part.currency} compact />}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #e2e8f0", paddingTop: 6 }}>
          <span className={dbStyles.totalLabel}>{t("ab.totalEstimated")}</span>
          <strong className={dbStyles.totalValue}>{quote?.total == null ? "—" : <PriceTag devisePrix={part.prixDevise} amountUSD={quote.total} pinnedCurrency={part.currency} enteredAmount={totalEntered} enteredCurrency={part.priceEntryCurrency} />}</strong>
        </div>
        {quote?.acompte > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".86rem", color: "#475569" }}>
            <span>{t("po.depositIncluded")}</span><span><PriceTag devisePrix={part.prixDevise} amountUSD={quote.acompte} pinnedCurrency={part.currency} compact /></span>
          </div>
        )}
      </div>

      <p data-testid="delai-reponse" style={{ margin: "10px 0", fontSize: ".86rem", color: "#475569", lineHeight: 1.55 }}>
        {t("po.responseDelay")}
      </p>
      <button onClick={handleSubmit} disabled={submitting || stockInsuffisant || needsPosition} className={dbStyles.submitBtn}>
        {submitting ? t("iel.sending") : t("po.order")}
      </button>

      <AvisRessource targetType="part" targetId={part._id} />
    </div>
  );
};

export default PartOrder;
