import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { libelleOu, localeDe } from "../utils/localeLangue";
import { libelleIncoterm, resumeIncoterm, etapeIncoterm, groupeIncoterm, partieIncoterm } from "../utils/incotermLangue";
import styles from "./ImporterDashboard.module.css";
import { CAR_MAKES, BODY_TYPES, COUNTRIES_ALL, CURRENCIES, getCountryFlag } from "../data/autocomplete";
import { INCOTERMS, INCOTERM_STAGES, INCOTERM_GROUP_LABELS, getIncoterm, isIncotermCompatible, lieuNommeIncoterm } from "../constants/incoterms";
import { VERSION_FICHE_IE, ETAPE_ERREUR_IE, erreursAnnonceIE } from "../utils/ficheImportExport";
import AvertissementQuota from "../components/AvertissementQuota/AvertissementQuota";
import { Car, Ship, BadgeDollarSign, Images } from "lucide-react";
import { FriseEtapes } from "../components/EtapesPublication/EtapesPublication";
import { premiereEtapeEnErreur } from "../utils/etapesPublication";
import MiseEnAvantModal from "../components/MiseEnAvant/MiseEnAvantModal";

const toBase64 = (file) =>
  new Promise((res, rej) => { const r = new FileReader(); r.readAsDataURL(file); r.onload = () => res(r.result); r.onerror = rej; });

const fmtDate = (d, loc = "fr-FR") => d ? new Date(d).toLocaleDateString(loc, { day: "2-digit", month: "short", year: "numeric" }) : "—";
const fmtPrice = (p, c = "EUR") => p ? `${Number(p).toLocaleString("fr-FR")} ${c}` : "—";

// Cohérent avec IETransaction.escrow.method (server/models/IETransaction.js).
// Pas d'espèces pour un achat international (véhicule expédié par container/fret).
const PAYMENT_METHOD_OPTIONS = [
  { value: "carte",        label: "Carte bancaire" },
  { value: "virement",     label: "Virement bancaire" },
  { value: "mobile_money", label: "Mobile Money" },
  { value: "crypto",       label: "₿ Cryptomonnaie" },
  { value: "lc",           label: "Lettre de crédit (L/C)" },
];

const STATUS_CFG = {
  draft:    { label: "Brouillon",  color: "#94a3b8", bg: "#f8fafc" },
  pending:  { label: "En attente", color: "#f59e0b", bg: "#fffbeb" },
  approved: { label: "Publiée",    color: "#10b981", bg: "#ecfdf5" },
  rejected: { label: "Refusée",    color: "#ef4444", bg: "#fef2f2" },
  sold:     { label: "Vendue",     color: "#1e3a6e", bg: "#f0f4ff" },
  archived: { label: "Archivée",   color: "#64748b", bg: "#f8fafc" },
};

const PROFILE_STATUS = {
  none:          { label: "Non soumis",    color: "#94a3b8", bg: "#f8fafc",  icon: "⬜" },
  pending:       { label: "En examen",     color: "#f59e0b", bg: "#fffbeb",  icon: "⏳" },
  verified:      { label: "Vérifié",       color: "#10b981", bg: "#ecfdf5",  icon: "✅" },
  rejected:      { label: "Refusé",        color: "#ef4444", bg: "#fef2f2",  icon: "❌" },
  suspended:     { label: "Suspendu",      color: "#ef4444", bg: "#fef2f2",  icon: "🚫" },
};

const BADGE_ICONS = { silver: "🥈", gold: "🥇", platinum: "💎", none: "" };

/* ─── Formulaire nouvelle annonce ─────────────────────────────────────────── */
// Publication en 4 étapes (exploitant, 22-23/12/2026), comme les autres
// métiers : le véhicule / l'export (bon à savoir) / prix et paiement /
// photos et aperçu. Les contrôles restent ceux du serveur (controlerFicheIE).
const ETAPES_IE = [
  { id: 1, label: "Le véhicule", cle: "pub.etape.vehicule", Icone: Car },
  { id: 2, label: "Export", cle: "ied.etape.export", Icone: Ship },
  { id: 3, label: "Prix et paiement", cle: "ied.etape.prix", Icone: BadgeDollarSign },
  { id: 4, label: "Photos et aperçu", cle: "pub.etape.photos", Icone: Images },
];
// Aperçu de ce que verra l'acheteur (étape 4).
function ApercuAnnonceIE({ f, photos }) {
  const { t } = useI18n();
  const lignes = [
    [f.make && f.model ? `${f.make} ${f.model}${f.year ? ` (${f.year})` : ""}` : null],
    [f.condition === "neuf" ? t("ied.etat.neuf") : f.mileage ? `${Number(f.mileage).toLocaleString("fr-FR")} km` : null],
    [f.incoterm ? `${f.incoterm}${f.portDepart ? ` ${f.portDepart}` : ""}${f.portsArrivee ? ` → ${f.portsArrivee}` : ""}` : null],
    [f.estimatedDelay ? `${t("ied.ap.delai")} ${f.estimatedDelay}` : null],
    [(f.availableIn || []).length ? `${t("ied.ap.livraisonVers")} ${f.availableIn.join(", ")}` : null],
  ].map(([x]) => x).filter(Boolean);
  return (
    <div className={styles.fieldset} data-testid="apercu-annonce-ie">
      <label className={styles.fsLegend}>{t("ied.ap.titre")}</label>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        {photos[0] ? <img src={photos[0]} alt="" className={styles.photoThumb} /> : null}
        <div>
          <strong>{f.title || t("ied.ap.titreDefaut")}</strong>
          <p style={{ margin: "4px 0", fontWeight: 800 }}>{f.price ? fmtPrice(f.price, f.currency) : t("ied.ap.prixAIndiquer")}{f.negotiable ? ` · ${t("ied.ap.negociable")}` : ""}</p>
          {lignes.map((l) => <p key={l} style={{ margin: 0, fontSize: ".82rem", color: "#475569" }}>{l}</p>)}
        </div>
      </div>
    </div>
  );
}

// Exporté pour réutilisation côté admin (AdminPanel.jsx) — même formulaire
// complet, l'édition admin passe aussi par PUT /listings/:id (voir
// importExportController.updateListing, désormais compatible admin).
// Champs qu'une ligne d'import export refusée peut reprendre (lot I3,
// 31/12/2026) — voir server/services/vehicleImportService.brouillonDeLigneIE.
const CHAMPS_PREFILL_IE = ["title", "make", "model", "year", "mileage", "fuelType", "transmission", "bodyType", "color",
  "condition", "description", "sourceCountry", "sourceCity", "price", "currency", "negotiable", "stockQty", "availableIn"];
const filtrerPrefillIE = (p) => (p && typeof p === "object"
  ? Object.fromEntries(Object.entries(p).filter(([k, v]) => CHAMPS_PREFILL_IE.includes(k) && v !== null && v !== undefined
    && (k === "availableIn" ? Array.isArray(v) : ["string", "number", "boolean"].includes(typeof v))))
  : {});

export function ListingForm({ onClose, onSaved, token, listing, prefill = null }) {
  const isEdit = !!listing;
  const [f, setF] = useState(() => listing ? {
    title: listing.title || "", make: listing.make || "", model: listing.model || "",
    year: listing.year || new Date().getFullYear(),
    mileage: listing.mileage || 0, fuelType: listing.fuelType || "essence",
    transmission: listing.transmission || "automatique",
    bodyType: listing.bodyType || "", color: listing.color || "",
    condition: listing.condition || "occasion", description: listing.description || "",
    sourceCountry: listing.sourceCountry || "", sourceCity: listing.sourceCity || "",
    availableIn: listing.availableIn || [],
    price: listing.price || "", currency: listing.currency || "USD",
    negotiable: !!listing.negotiable, stockQty: listing.stockQty || 1,
    vin: listing.vin || "", vehicleHistory: listing.vehicleHistory || "",
    priceIncludes: listing.priceIncludes || [],
    estimatedShippingCost: listing.estimatedShippingCost || "",
    shippingCostCurrency: listing.shippingCostCurrency || "EUR",
    estimatedDelay: listing.estimatedDelay || "", shippingType: listing.shippingType || "",
    exportDocumentsAvailable: listing.exportDocumentsAvailable || [], videoUrl: listing.videoUrl || "",
    acceptedPaymentMethods: listing.acceptedPaymentMethods || [],
    incoterm: listing.incoterm || "", incotermPricing: listing.incotermPricing || [],
    portDepart: listing.portDepart || "", portsArrivee: (listing.portsArrivee || []).join(", "),
    businessId: listing.business || "",
  } : {
    title: "", make: "", model: "", year: new Date().getFullYear(),
    mileage: 0, fuelType: "essence", transmission: "automatique",
    bodyType: "", color: "", condition: "occasion", description: "",
    sourceCountry: "", sourceCity: "", availableIn: [],
    price: "", currency: "USD", negotiable: false, stockQty: 1,
    vin: "", vehicleHistory: "", priceIncludes: [],
    estimatedShippingCost: "", shippingCostCurrency: "EUR",
    estimatedDelay: "", shippingType: "", exportDocumentsAvailable: [], videoUrl: "",
    acceptedPaymentMethods: [], incoterm: "", incotermPricing: [], businessId: "",
    portDepart: "", portsArrivee: "",
    ...filtrerPrefillIE(prefill),
  });
  const [photos, setPhotos]         = useState(() => listing?.photos || []);
  const [availText, setAvailText]   = useState("");
  const [includeText, setIncludeText] = useState("");
  const [docText, setDocText]         = useState("");
  const [saving, setSaving]         = useState(false);
  const [err, setErr]               = useState(null);
  const [etape, setEtape]           = useState(1);
  const { t } = useI18n();
  const ETAPES = ETAPES_IE.map((s) => ({ ...s, label: libelleOu(t, s.cle, s.label) }));
  // Messages de contrôle (utils/ficheImportExport.js) affichés dans la langue
  // choisie ; le message français reste le repli.
  const msgErreur = (champ, message) => {
    if (champ === "incoterm" && /^Cet Incoterm/.test(message)) return libelleOu(t, "ied.err.incotermMaritime", message);
    if (champ === "portDepart" || champ === "portsArrivee") return t(`ied.err.${champ}`, { inc: f.incoterm || "" });
    return libelleOu(t, `ied.err.${champ}`, message);
  };

  // Entreprise du partenaire (facultatif, multi-entité/multi-pays) —
  // ImportExportListing accepte businessId depuis createListing/updateListing.
  const [businesses, setBusinesses] = useState([]);

  useEffect(() => {
    fetch("/api/partner/businesses", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.businesses || [];
        setBusinesses(list);
        if (!isEdit) {
          const def = list.find((b) => b.isDefault);
          if (def) set("businessId", def._id);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const addPhoto = useCallback(async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const b64 = await toBase64(file);
    setPhotos((p) => [...p, b64]);
  }, []);

  const removePhoto = (i) => setPhotos((p) => p.filter((_, idx) => idx !== i));

  const addAvail = () => {
    const c = availText.trim();
    if (c && !f.availableIn.includes(c)) set("availableIn", [...f.availableIn, c]);
    setAvailText("");
  };

  const addInclude = () => {
    const c = includeText.trim();
    if (c && !f.priceIncludes.includes(c)) set("priceIncludes", [...f.priceIncludes, c]);
    setIncludeText("");
  };

  const addDoc = () => {
    const c = docText.trim();
    if (c && !f.exportDocumentsAvailable.includes(c)) set("exportDocumentsAvailable", [...f.exportDocumentsAvailable, c]);
    setDocText("");
  };

  const save = useCallback(async () => {
    // Un document tapé sans appuyer sur « + » compte quand même : sinon la
    // fiche le réclamerait alors qu'il est sous les yeux du partenaire.
    const docEnCours = docText.trim();
    const documents = docEnCours && !f.exportDocumentsAvailable.includes(docEnCours)
      ? [...f.exportDocumentsAvailable, docEnCours] : f.exportDocumentsAvailable;
    // Fiche complète (13/12/2026) : le premier manque, comme le serveur, à
    // l'étape qui le porte.
    const manques = erreursAnnonceIE(f, documents);
    const premiere = premiereEtapeEnErreur(manques, ETAPE_ERREUR_IE);
    if (premiere) {
      setEtape(premiere);
      const [champ, message] = Object.entries(manques).find(([k]) => (ETAPE_ERREUR_IE[k] || 1) === premiere);
      setErr(msgErreur(champ, message));
      return;
    }
    setSaving(true); setErr(null);
    try {
      const url = isEdit ? `/api/import-export/listings/${listing._id}` : "/api/import-export/listings";
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        // businessId="" veut dire "compte personnel" — updateListing distingue
        // null (retirer l'entreprise) de undefined (ne pas toucher au champ),
        // donc "" doit être envoyé comme null explicite, jamais tel quel.
        body: JSON.stringify({ ...f, exportDocumentsAvailable: documents, businessId: f.businessId || null, photos, mainPhoto: photos[0] || null, ficheIE: VERSION_FICHE_IE }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.message); }
      onSaved();
    } catch (e) { setErr(e.message); }
    finally { setSaving(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- msgErreur ne dépend que de t et f
  }, [f, photos, token, onSaved, isEdit, listing, docText, t]);

  // « Suivant » ne contrôle que l'étape affichée.
  const suivant = () => {
    const docEnCours = docText.trim();
    const documents = docEnCours && !f.exportDocumentsAvailable.includes(docEnCours)
      ? [...f.exportDocumentsAvailable, docEnCours] : f.exportDocumentsAvailable;
    const ici = Object.entries(erreursAnnonceIE(f, documents)).filter(([k]) => (ETAPE_ERREUR_IE[k] || 1) === etape);
    if (ici.length) { setErr(msgErreur(ici[0][0], ici[0][1])); return; }
    setErr(null);
    setEtape((n) => Math.min(n + 1, ETAPES_IE.length));
  };
  const precedent = () => { setErr(null); setEtape((n) => Math.max(n - 1, 1)); };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.formModal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.formModalHeader}>
          <h3>{isEdit ? t("ied.f.modifier") : t("ied.f.nouvelle")}</h3>
          <button className={styles.closeBtn} onClick={onClose} aria-label={t("ied.fermer")}>✕</button>
        </div>
        <div className={styles.formScroll}>
          {/* Quota d'annonces du secteur, dès l'ouverture (création seulement :
              modifier une annonce n'en ajoute pas). L'encart ne s'affiche que
              pour le titulaire d'un compte partenaire — jamais côté admin. */}
          {!isEdit && <AvertissementQuota secteur="exportateur" />}
          {/* Datalists autocomplete */}
          <datalist id="dl-dash-makes">{CAR_MAKES.map((m) => <option key={m} value={m} />)}</datalist>
          <datalist id="dl-dash-bodies">{BODY_TYPES.map((b) => <option key={b} value={b} />)}</datalist>
          <datalist id="dl-dash-countries">{COUNTRIES_ALL.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="dl-dash-avail">{COUNTRIES_ALL.map((c) => <option key={c} value={c} />)}</datalist>

          <FriseEtapes etapes={ETAPES} etape={etape} />
          <p className={styles.etapeTitre}>{t("pub.etapeSur", { n: etape, total: ETAPES.length, label: ETAPES[etape - 1].label })}</p>
          {etape === 1 && (
            <>
          <div className={styles.fGrid2}>
            <label><span>{t("ied.f.titre")}</span><input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder={t("ied.f.titreEx")} /></label>
            <label><span>{t("ied.f.origine")}</span><input list="dl-dash-countries" value={f.sourceCountry} onChange={(e) => set("sourceCountry", e.target.value)} placeholder={t("ied.f.origineEx")} /></label>
          </div>
          {businesses.length > 0 && (
            <div className={styles.fGrid2}>
              <label><span>{t("ied.f.entreprise")}</span>
                <select value={f.businessId} onChange={(e) => set("businessId", e.target.value)}>
                  <option value="">{t("ied.f.comptePerso")}</option>
                  {businesses.map((b) => (
                    <option key={b._id} value={b._id}>{b.companyName} — {b.ville}, {b.country}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className={styles.fGrid3}>
            <label><span>{t("ied.f.marque")}</span><input list="dl-dash-makes" value={f.make} onChange={(e) => set("make", e.target.value)} placeholder="Toyota" /></label>
            <label><span>{t("ied.f.modele")}</span><input value={f.model} onChange={(e) => set("model", e.target.value)} placeholder="Land Cruiser" /></label>
            <label><span>{t("ied.f.annee")}</span><input type="number" min="1990" max={new Date().getFullYear() + 1} value={f.year} onChange={(e) => set("year", e.target.value)} /></label>
          </div>
          <div className={styles.fGrid2}>
            <label><span>{t("ied.f.km")}{f.condition === "neuf" ? "" : " *"}</span><input id="ie-mileage" type="number" min="0" value={f.mileage} onChange={(e) => set("mileage", e.target.value)} /></label>
          </div>
          <div className={styles.fGrid3}>
            <label><span>{t("ied.f.carburant")}</span>
              <select value={f.fuelType} onChange={(e) => set("fuelType", e.target.value)}>
                <option value="essence">{t("fuel.essence")}</option><option value="diesel">{t("fuel.diesel")}</option>
                <option value="hybride">{t("fuel.hybride")}</option><option value="hybride_rechargeable">{t("ied.f.hybrideRech")}</option>
                <option value="electrique">{t("fuel.electrique")}</option><option value="gpl">{t("fuel.gpl")}</option>
              </select>
            </label>
            <label><span>{t("ied.f.transmission")}</span>
              <select value={f.transmission} onChange={(e) => set("transmission", e.target.value)}>
                <option value="automatique">{t("catalogue.transmissionAuto")}</option><option value="manuelle">{t("catalogue.transmissionManual")}</option>
                <option value="cvt">CVT</option>
              </select>
            </label>
            <label><span>{t("ied.f.etat")}</span>
              <select value={f.condition} onChange={(e) => set("condition", e.target.value)}>
                <option value="neuf">{t("ied.etat.neuf")}</option><option value="occasion">{t("ied.etat.occasion")}</option>
                <option value="reconditionne">{t("ied.etat.reconditionne")}</option>
              </select>
            </label>
          </div>
          <div className={styles.fGrid2}>
            <label><span>{t("ied.f.carrosserie")}</span><input list="dl-dash-bodies" value={f.bodyType} onChange={(e) => set("bodyType", e.target.value)} placeholder={t("ied.f.carrosserieEx")} /></label>
            <label><span>{t("ied.f.couleur")}</span><input value={f.color} onChange={(e) => set("color", e.target.value)} placeholder={t("ied.f.couleurEx")} /></label>
          </div>
          <div className={styles.fGrid2}>
            <label><span>{t("ied.f.vin")}</span><input id="ie-vin" value={f.vin} onChange={(e) => set("vin", e.target.value)} placeholder="JT..." /></label>
          </div>
          <label className={styles.formFull}><span>{t("ied.f.historique")}</span><textarea rows={2} value={f.vehicleHistory} onChange={(e) => set("vehicleHistory", e.target.value)} placeholder={t("ied.f.historiqueEx")} /></label>

          <label className={styles.formFull}><span>{t("ied.f.description")}</span><textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder={t("ied.f.descriptionEx")} /></label>

            </>
          )}
          {etape === 2 && (
            <>
          {/* Incoterm (règle de vente export) */}
          <label><span>{t("ied.f.incoterm")}</span>
            <select id="ie-incoterm" value={f.incoterm} onChange={(e) => set("incoterm", e.target.value)}>
              <option value="">{t("ied.f.choisir")}</option>
              <optgroup label={groupeIncoterm(t, "multimodal")}>
                {INCOTERMS.filter((i) => i.group === "multimodal").map((i) => (
                  <option key={i.code} value={i.code}>{libelleIncoterm(t, i)}</option>
                ))}
              </optgroup>
              <optgroup label={groupeIncoterm(t, "maritime")}>
                {INCOTERMS.filter((i) => i.group === "maritime").map((i) => (
                  <option key={i.code} value={i.code} disabled={!isIncotermCompatible(i.code, f.shippingType)}>
                    {libelleIncoterm(t, i)}{!isIncotermCompatible(i.code, f.shippingType) ? ` (${t("ied.f.maritimeSeul")})` : ""}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <ChampsPorts f={f} set={set} requis />
          {f.incoterm && getIncoterm(f.incoterm) && (
            <div className={styles.fieldset} style={{ background: "#f8fafc" }}>
              <p style={{ margin: "0 0 8px", fontSize: ".82rem", color: "#475569" }}>{resumeIncoterm(t, getIncoterm(f.incoterm))}</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 6 }}>
                {INCOTERM_STAGES.map(([key, stageLabel]) => (
                  <div key={key} style={{ fontSize: ".78rem", color: "#334155" }}>
                    <strong>{etapeIncoterm(t, key, stageLabel)} :</strong> {partieIncoterm(t, getIncoterm(f.incoterm).responsibilities[key])}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={styles.fGrid2}>
            <label><span>{t("ied.f.delai")}</span><input id="ie-delai" value={f.estimatedDelay} onChange={(e) => set("estimatedDelay", e.target.value)} placeholder={t("ied.f.delaiEx")} /></label>
            <label><span>{t("ied.f.transport")}</span>
            <select id="ie-transport" value={f.shippingType} onChange={(e) => set("shippingType", e.target.value)}>
              <option value="">{t("ied.f.choisir")}</option>
              <option value="maritime">{t("ied.transport.maritime")}</option>
              <option value="terrestre">{t("ied.transport.terrestre")}</option>
              <option value="aerien">{t("ied.transport.aerien")}</option>
              <option value="multiple">{t("ied.transport.multiple")}</option>
            </select>
          </label>
          </div>
          {/* Documents export disponibles */}
          <div className={styles.fieldset}>
            <label className={styles.fsLegend}>{t("ied.f.documents")}</label>
            <div className={styles.addRow}>
              <input id="ie-documents" value={docText} onChange={(e) => setDocText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addDoc())} placeholder={t("ied.f.documentsEx")} />
              <button type="button" className={styles.btnAdd} onClick={addDoc}>+</button>
            </div>
            <div className={styles.tagList}>
              {f.exportDocumentsAvailable.map((c) => (
                <span key={c} className={styles.tag}>{c}<button onClick={() => set("exportDocumentsAvailable", f.exportDocumentsAvailable.filter((x) => x !== c))}>×</button></span>
              ))}
            </div>
          </div>

          {/* Disponibilité dans */}
          <div className={styles.fieldset}>
            <label className={styles.fsLegend}>{t("ied.f.disponible")}</label>
            <div className={styles.addRow}>
              <input list="dl-dash-avail" value={availText} onChange={(e) => setAvailText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addAvail())} placeholder={t("ied.f.disponibleEx")} />
              <button type="button" className={styles.btnAdd} onClick={addAvail}>+</button>
            </div>
            <div className={styles.tagList}>
              {f.availableIn.map((c) => (
                <span key={c} className={styles.tag}>{getCountryFlag(c)} {c}<button onClick={() => set("availableIn", f.availableIn.filter((x) => x !== c))}>×</button></span>
              ))}
            </div>
          </div>

          {/* Prix inclut */}
          <div className={styles.fieldset}>
            <label className={styles.fsLegend}>{t("ied.f.prixInclut")}</label>
            <div className={styles.addRow}>
              <input value={includeText} onChange={(e) => setIncludeText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addInclude())} placeholder={t("ied.f.prixInclutEx")} />
              <button type="button" className={styles.btnAdd} onClick={addInclude}>+</button>
            </div>
            <div className={styles.tagList}>
              {f.priceIncludes.map((c) => (
                <span key={c} className={styles.tag}>{c}<button onClick={() => set("priceIncludes", f.priceIncludes.filter((x) => x !== c))}>×</button></span>
              ))}
            </div>
          </div>

            </>
          )}
          {etape === 3 && (
            <>
          <div className={styles.fGrid2}>
            <label><span>{t("ied.f.prix")}</span><input type="number" min="0" value={f.price} onChange={(e) => set("price", e.target.value)} placeholder="25000" /></label>
            <label><span>{t("ied.f.devise")}</span>
              <select value={f.currency} onChange={(e) => set("currency", e.target.value)}>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </label>
          </div>
          <label className={styles.checkRow}>
            <input type="checkbox" checked={f.negotiable} onChange={(e) => set("negotiable", e.target.checked)} />
            <span>{t("ied.f.negociable")}</span>
          </label>

          {/* Prix par Incoterm ────────────────────────────────────────────
              Un prix seul ne veut rien dire : « 25 000 $ » signifie chargé à
              bord (FOB), fret payé (CFR) ou fret et assurance payés (CIF), avec
              des milliers de dollars d'écart. Et un exportateur travaille
              rarement sous une seule règle — FOB pour l'acheteur qui a son
              transitaire, CIF pour celui qui n'en a pas — avec un prix
              différent pour chacune. Sans cette grille, l'acheteur devait
              écrire pour demander si l'autre règle était possible, et à quel
              prix : une question posée sur chaque annonce. */}
          <div className={styles.fieldset}>
            <label className={styles.fsLegend}>{t("ied.f.autresRegles")}</label>
            <p style={{ margin: "0 0 10px", fontSize: ".78rem", color: "#64748b" }}>
              {t("ied.f.autresReglesAide")}
            </p>
            {INCOTERMS
              .filter((i) => i.code !== f.incoterm && isIncotermCompatible(i.code, f.shippingType))
              .map((i) => {
                const ligne = (f.incotermPricing || []).find((v) => v.incoterm === i.code);
                const actif = !!ligne;
                const majLignes = (lignes) => set("incotermPricing", lignes);
                return (
                  <div key={i.code}
                    style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 210, cursor: "pointer" }}
                      title={resumeIncoterm(t, getIncoterm(i.code))}>
                      <input type="checkbox" checked={actif}
                        onChange={(e) => majLignes(e.target.checked
                          ? [...(f.incotermPricing || []), { incoterm: i.code, price: "" }]
                          : (f.incotermPricing || []).filter((v) => v.incoterm !== i.code))} />
                      <span style={{ fontSize: ".82rem" }}>{libelleIncoterm(t, i)}</span>
                    </label>
                    {actif && (
                      <input type="number" min="0" style={{ maxWidth: 160 }}
                        value={ligne.price ?? ""}
                        placeholder={t("ied.f.prixVide")}
                        onChange={(e) => majLignes((f.incotermPricing || []).map((v) =>
                          v.incoterm === i.code ? { ...v, price: e.target.value } : v))} />
                    )}
                  </div>
                );
              })}
          </div>

          {/* Logistique export */}
          <div className={styles.fGrid2}>
            <label><span>{t("ied.f.coutLivraison")}</span><input type="number" min="0" value={f.estimatedShippingCost} onChange={(e) => set("estimatedShippingCost", e.target.value)} placeholder="1500" /></label>
            <label><span>{t("ied.f.deviseCout")}</span>
              <select value={f.shippingCostCurrency} onChange={(e) => set("shippingCostCurrency", e.target.value)}>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </label>
          </div>
          {/* Moyens de paiement acceptés */}
          <div className={styles.fieldset}>
            <label className={styles.fsLegend}>{t("ied.f.paiements")}</label>
            <div className={styles.tagList}>
              {PAYMENT_METHOD_OPTIONS.map((pm) => {
                const active = f.acceptedPaymentMethods.includes(pm.value);
                return (
                  <button type="button" key={pm.value}
                    onClick={() => set("acceptedPaymentMethods", active
                      ? f.acceptedPaymentMethods.filter((x) => x !== pm.value)
                      : [...f.acceptedPaymentMethods, pm.value])}
                    className={styles.tag}
                    style={active ? { background: "#1e3a6e", color: "#fff" } : { background: "#f1f5f9", color: "#475569" }}>
                    {libelleOu(t, `ied.pay.${pm.value}`, pm.label)}
                  </button>
                );
              })}
            </div>
          </div>

            </>
          )}
          {etape === 4 && (
            <>
          {/* Photos */}
          <div className={styles.fieldset}>
            <label className={styles.fsLegend}>{t("ied.f.photos", { n: photos.length })}</label>
            <div className={styles.photosRow}>
              {photos.map((p, i) => (
                <div key={i} style={{ position: "relative" }}>
                  <img src={p} className={styles.photoThumb} alt={`photo-${i}`} />
                  <button type="button" onClick={() => removePhoto(i)}
                    style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", border: "none", background: "#dc2626", color: "#fff", cursor: "pointer", fontSize: ".7rem" }}>✕</button>
                </div>
              ))}
              {photos.length < 8 && (
                <label className={styles.photoAdd}>
                  <input type="file" accept="image/*" onChange={addPhoto} />
                  <span>{t("ied.f.ajouterPhoto")}</span>
                </label>
              )}
            </div>
          </div>

          <label className={styles.formFull}><span>{t("ied.f.video")}</span><input value={f.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} placeholder="https://youtube.com/..." /></label>
              <ApercuAnnonceIE f={f} photos={photos} />
            </>
          )}
          {err && <p className={styles.formErr}><Ico e="❌" /> {err}</p>}
        </div>
        <div className={styles.formModalFooter}>
          {etape > 1
            ? <button type="button" className={styles.btnGhost} onClick={precedent}>{t("pub.precedent")}</button>
            : <button type="button" className={styles.btnGhost} onClick={onClose}>{t("ied.annuler")}</button>}
          {etape < ETAPES_IE.length && (
            <button type="button" className={isEdit ? styles.btnGhost : styles.btnPrimary} onClick={suivant}>{t("pub.suivant")}</button>
          )}
          {/* En modification, on enregistre depuis n'importe quelle étape. */}
          {(isEdit || etape === ETAPES_IE.length) && (
            <button type="button" className={styles.btnPrimary} onClick={save} disabled={saving}>
              {saving ? t("ied.envoi") : isEdit ? t("ied.f.enregistrer") : t("ied.f.publier")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const TX_STATUS_CFG = {
  reserved:             { label: "Réservé",            color: "#2563eb", bg: "#eff6ff" },
  confirmed:            { label: "Confirmé",            color: "#059669", bg: "#ecfdf5" },
  in_discussion:        { label: "En discussion",       color: "#1e3a6e", bg: "#f0f4ff" },
  inspection_requested: { label: "Inspection demandée", color: "#d97706", bg: "#fffbeb" },
  inspection_done:      { label: "Inspection terminée", color: "#059669", bg: "#ecfdf5" },
  offer_sent:           { label: "Offre envoyée",       color: "#1e3a6e", bg: "#fdf4ff" },
  offer_accepted:       { label: "Offre acceptée",      color: "#1e3a6e", bg: "#fdf4ff" },
  payment_pending:      { label: "Paiement en attente", color: "#ea580c", bg: "#fff7ed" },
  payment_submitted:    { label: "Paiement à vérifier",  color: "#d97706", bg: "#fffbeb" },
  in_escrow:            { label: "Paiement confirmé",     color: "#059669", bg: "#ecfdf5" },
  preparing:            { label: "Préparation export",  color: "#1e3a6e", bg: "#f0f4ff" },
  shipped:              { label: "Expédié",             color: "#2563eb", bg: "#eff6ff" },
  in_transit:           { label: "En transit",          color: "#2563eb", bg: "#eff6ff" },
  delivered:            { label: "Livré",               color: "#059669", bg: "#ecfdf5" },
  funds_released:       { label: "Exportateur réglé",       color: "#059669", bg: "#ecfdf5" },
  completed:            { label: "Terminé",             color: "#d97706", bg: "#fffbeb" },
  disputed:             { label: "Litige",              color: "#dc2626", bg: "#fef2f2" },
  cancelled:            { label: "Annulé",              color: "#94a3b8", bg: "#f1f5f9" },
};

// Ports nommés par l'Incoterm (2026-12-09). FOB, FCA… nomment le port de
// DÉPART ; CFR, CIF, DAP… le port d'ARRIVÉE, jusqu'où le vendeur paie le fret :
// celui-ci devient alors la précision la plus utile à l'acheteur. Plusieurs
// ports d'arrivée possibles, une annonce visant souvent plusieurs pays.
export function ChampsPorts({ f, set, requis = false }) {
  const arrivee = lieuNommeIncoterm(f.incoterm) === "arrivee";
  const { t } = useI18n();
  const facultatif = ` (${t("ied.facultatif")})`;
  return (
    <div className={styles.fGrid2}>
      <label><span>{t("ied.pt.depart")}{arrivee ? facultatif : requis && f.incoterm ? " *" : ""}</span>
        <input id="ie-port-depart" value={f.portDepart} onChange={(e) => set("portDepart", e.target.value)} placeholder={t("ied.pt.departEx")} maxLength={80} />
      </label>
      <label><span>{arrivee ? `${t("ied.pt.arrivee")}${requis ? " *" : ""} (${t("ied.pt.fretPaye", { inc: f.incoterm })})` : `${t("ied.pt.arrivee")}${facultatif}`}</span>
        <input id="ie-ports-arrivee" value={f.portsArrivee} onChange={(e) => set("portsArrivee", e.target.value)} placeholder={t("ied.pt.arriveeEx")} />
      </label>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════ */
// Saisie groupée de l'Incoterm et des conditions logistiques (2026-12-09).
// Un exportateur de plusieurs centaines d'annonces ne pouvait les renseigner
// qu'une par une. Ces champs précisent ce que couvre le prix : leur saisie
// groupée ne remet pas les annonces en modération (voir le serveur).
export function SaisieGroupeeLogistique({ headers, sansIncoterm, total, onClose, onDone }) {
  const [f, setF] = useState({ incoterm: "FOB", shippingType: "maritime", estimatedShippingCost: "", shippingCostCurrency: "USD", estimatedDelay: "", portDepart: "", portsArrivee: "", seulementSansIncoterm: true });
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const cible = f.seulementSansIncoterm ? sansIncoterm : total;
  const { t } = useI18n();

  const appliquer = async (e) => {
    e.preventDefault();
    setErreur("");
    if (!f.incoterm) { setErreur(t("ied.sg.choisir")); return; }
    setEnvoi(true);
    try {
      const r = await fetch("/api/import-export/listings/bulk-logistics", {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(f),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("ied.sg.errEnregistrement"));
      onDone(d);
    } catch (err) { setErreur(err.message); }
    setEnvoi(false);
  };

  return (
    <form className={styles.alertBox} style={{ display: "block", borderColor: "#1e3a6e" }} onSubmit={appliquer} aria-label={t("ied.sg.aria")}>
      <h3 style={{ margin: "0 0 6px" }}>{t("ied.sg.titre")}</h3>
      <p style={{ margin: "0 0 10px", fontSize: ".85rem", color: "#475569" }}>
        {t("ied.sg.aide")}
      </p>
      <div className={styles.fGrid3}>
        <label><span>{t("ied.sg.incoterm")}</span>
          <select value={f.incoterm} onChange={(e) => set("incoterm", e.target.value)}>
            <optgroup label={groupeIncoterm(t, "multimodal")}>
              {INCOTERMS.filter((i) => i.group === "multimodal").map((i) => <option key={i.code} value={i.code}>{libelleIncoterm(t, i)}</option>)}
            </optgroup>
            <optgroup label={groupeIncoterm(t, "maritime")}>
              {INCOTERMS.filter((i) => i.group === "maritime").map((i) => (
                <option key={i.code} value={i.code} disabled={!isIncotermCompatible(i.code, f.shippingType)}>
                  {libelleIncoterm(t, i)}{!isIncotermCompatible(i.code, f.shippingType) ? ` (${t("ied.f.maritimeSeul")})` : ""}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label><span>{t("ied.sg.transport")}</span>
          <select value={f.shippingType} onChange={(e) => set("shippingType", e.target.value)}>
            <option value="">{t("ied.sg.nePasModifier")}</option>
            <option value="maritime">{t("ied.transport.maritime")}</option>
            <option value="terrestre">{t("ied.transport.terrestre")}</option>
            <option value="aerien">{t("ied.transport.aerien")}</option>
            <option value="multiple">{t("ied.transport.multiple")}</option>
          </select>
        </label>
        <label><span>{t("ied.sg.delai")}</span><input value={f.estimatedDelay} onChange={(e) => set("estimatedDelay", e.target.value)} placeholder={t("ied.f.delaiEx")} /></label>
      </div>
      <ChampsPorts f={f} set={set} />
      <div className={styles.fGrid3}>
        <label><span>{t("ied.sg.fret")}</span><input type="number" min="0" value={f.estimatedShippingCost} onChange={(e) => set("estimatedShippingCost", e.target.value)} placeholder="1500" /></label>
        <label><span>{t("ied.sg.deviseFret")}</span>
          <select value={f.shippingCostCurrency} onChange={(e) => set("shippingCostCurrency", e.target.value)}>
            {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
        </label>
        <label style={{ alignSelf: "end" }}>
          <span><input type="checkbox" checked={f.seulementSansIncoterm} onChange={(e) => set("seulementSansIncoterm", e.target.checked)} /> {t("ied.sg.seulement")}</span>
        </label>
      </div>
      {erreur && <p role="alert" style={{ color: "#dc2626", margin: "8px 0" }}>{erreur}</p>}
      <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        <button type="submit" className={styles.btnPrimary} disabled={envoi || cible === 0}>
          {envoi ? t("ied.sg.enregistrement") : cible > 1 ? t("ied.sg.appliquerN", { n: cible }) : t("ied.sg.appliquer1", { n: cible })}
        </button>
        <button type="button" className={styles.btnGhost} onClick={onClose}>{t("ied.annuler")}</button>
      </div>
    </form>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════ */
export default function ImporterDashboard() {
  const { user, isAuthenticated, token } = useAuth();
  const { t, lang } = useI18n();
  const loc = localeDe(lang);

  const [activeTab, setActiveTab]   = useState("overview");
  const [profile, setProfile]       = useState(null);
  const [listings, setListings]     = useState([]);
  // Mise en avant d'une annonce (lot F3a) : { id, titre } — « Sélection export ».
  const [miseEnAvant, setMiseEnAvant] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [ieAnalytics, setIeAnalytics] = useState([]); // totaux par devise — voir getPartnerIEAnalytics
  const [loading, setLoading]       = useState(true);
  const [showForm, setShowForm]     = useState(false);
  const [editingListing, setEditingListing] = useState(null); // annonce complète en édition (getMyListings tronque `photos`)
  const [toast, setToast]           = useState(null);
  const [saisieGroupee, setSaisieGroupee] = useState(false);

  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const showMsg = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [pRes, lRes, txRes, aRes] = await Promise.all([
        fetch("/api/import-export/importer-profile", { headers }),
        fetch("/api/import-export/listings/mine",    { headers }),
        fetch("/api/import-export/transactions/partner?limit=50", { headers }),
        fetch("/api/import-export/transactions/partner/analytics", { headers }),
      ]);
      if (pRes.ok)  { const d = await pRes.json();  setProfile(d.profile); }
      if (lRes.ok)  { const d = await lRes.json();  setListings(d.listings || []); }
      if (txRes.ok) { const d = await txRes.json(); setTransactions(d.transactions || []); }
      if (aRes.ok)  { const d = await aRes.json();  setIeAnalytics(d.byCurrency || []); }
    } catch { /* ignoré volontairement */ }
    setLoading(false);
  }, [token, headers]);

  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);

  const deleteListing = async (id) => {
    if (!confirm(t("ied.supprimerQ"))) return;
    const res = await fetch(`/api/import-export/listings/${id}`, { method: "DELETE", headers });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showMsg(data.message || t("ied.errSupprimer"), "error");
      return;
    }
    showMsg(t("ied.supprimee"));
    load();
  };

  // /listings/mine (liste) ne renvoie plus le tableau `photos` complet — voir
  // importExportController.getMyListings (optimisation payload liste). Il faut
  // recharger l'annonce en entier (getListingById, jamais tronqué) pour éditer.
  const openEditListing = async (id) => {
    try {
      const r = await fetch(`/api/import-export/listings/${id}`, { headers });
      const d = await r.json();
      if (!r.ok) throw new Error();
      setEditingListing(d.listing);
      setShowForm(true);
    } catch { showMsg(t("ied.errCharger")); }
  };


  const pStatusBrut = PROFILE_STATUS[profile?.status] ? profile.status : "none";
  const pStatus = { ...PROFILE_STATUS[pStatusBrut], label: libelleOu(t, `ied.prof.${pStatusBrut}`, PROFILE_STATUS[pStatusBrut].label) };
  const badgeIcon = BADGE_ICONS[profile?.badgeLevel || "none"];
  const isVerified = profile?.status === "verified";

  const stats = [
    { icon: "📢", label: t("ied.k.annonces"),          value: listings.length },
    { icon: "✅", label: t("ied.k.publiees"),          value: listings.filter((l) => l.status === "approved").length, color: "#10b981" },
    { icon: "📋", label: t("ied.k.transactions"),      value: transactions.length, color: "#1e3a6e" },
    { icon: "🔴", label: t("ied.k.aTraiter"),         value: transactions.filter((x) => ["reserved", "in_escrow", "preparing"].includes(x.status)).length, color: "#ef4444" },
  ];

  return (
    <div className={styles.page}>
      {toast && <div className={`${styles.toast} ${toast.type === "error" ? styles.toastErr : ""}`}>{toast.msg}</div>}

      {/* ── Sidebar ── */}
      <aside className={styles.sidebar}>
        <div className={styles.sideProfile}>
          <div className={styles.sideAvatar}>
            {user?.profilePhoto
              ? <img src={user.profilePhoto} alt="avatar" />
              : <span>{user?.firstName?.[0]}{user?.lastName?.[0]}</span>
            }
          </div>
          <strong>{user?.firstName} {user?.lastName}</strong>
          <span className={styles.sideSub}>{profile?.companyName || t("ied.monEntreprise")}</span>
          <span className={styles.sideStatus} style={{ color: pStatus.color, background: pStatus.bg }}>
            <Ico e={pStatus.icon} /> {pStatus.label} {badgeIcon}
          </span>
        </div>

        <nav className={styles.sideNav}>
          {[
            { key: "overview",      icon: "📊", label: t("ied.nav.overview") },
            { key: "transactions",  icon: "📋", label: t("ied.k.transactions"), badge: transactions.filter((x) => ["reserved", "in_escrow", "preparing"].includes(x.status)).length },
            { key: "listings",      icon: "📢", label: t("ied.nav.listings") },
            { key: "profile",       icon: "🏢", label: t("ied.nav.profile") },
          ].map((o) => (
            <button
              key={o.key}
              className={`${styles.navBtn} ${activeTab === o.key ? styles.navActive : ""}`}
              onClick={() => setActiveTab(o.key)}
            >
              <span><Ico e={o.icon} /></span> {o.label}
              {o.badge > 0 && <span className={styles.navBadge}>{o.badge}</span>}
            </button>
          ))}
        </nav>

        <div className={styles.sideLinks}>
          <Link to="/import-export" className={styles.sideLink}><Ico e="🌍" /> {t("ied.lienPageIE")}</Link>
          <Link to="/partner-onboarding" className={styles.sideLink}><Ico e="🚀" /> {t("ied.lienFondateur")}</Link>
          <Link to="/vendor/dashboard" className={styles.sideLink}>{t("ied.lienDashboard")}</Link>
        </div>
      </aside>

      {/* ── Contenu ── */}
      <main className={styles.main}>
        {loading ? (
          <div className={styles.loadBox}><div className={styles.spinner} /><p>{t("ied.chargement")}</p></div>
        ) : (

          <>
            {/* ── VUE D'ENSEMBLE ── */}
            {activeTab === "overview" && (
              <div className={styles.tabContent}>
                <h2 className={styles.tabTitle}>{t("ied.nav.overview")}</h2>

                {/* Statut de vérification — même règle que le reste du site (2026-12-11) */}
                {!user?.isFounder && (!profile || profile.status === "none") ? (
                  <div className={styles.alertBox} style={{ borderColor: "#f59e0b" }}>
                    <span><Ico e="⚠" /></span>
                    <div>
                      <strong>{t("ied.v.terminez")}</strong>
                      <p>{t("ied.v.terminezAide")}</p>
                      <Link to="/vendor/dossier" className={styles.btnPrimary}>{t("ied.v.terminer")}</Link>
                    </div>
                  </div>
                ) : !user?.isFounder && profile?.status === "pending" ? (
                  <div className={styles.alertBox} style={{ borderColor: "#f59e0b" }}>
                    <span><Ico e="⏳" /></span>
                    <div>
                      <strong>{t("ied.v.examen")}</strong>
                      <p>{t("ied.v.examenAide")}</p>
                    </div>
                  </div>
                ) : !user?.isFounder && profile?.status === "rejected" ? (
                  <div className={styles.alertBox} style={{ borderColor: "#ef4444" }}>
                    <span><Ico e="❌" /></span>
                    <div>
                      <strong>{t("ied.v.refusee")}</strong>
                      {profile.rejectionReason && <p>{t("ied.v.motif")} {profile.rejectionReason}</p>}
                      <Link to="/vendor/dashboard?tab=assistance" className={styles.btnPrimary}>{t("ied.v.support")}</Link>
                    </div>
                  </div>
                ) : profile ? (
                  <div className={styles.verifiedBanner}>
                    <span className={styles.verifiedIcon}><Ico e="✅" /></span>
                    <div>
                      <strong>{t("ied.v.fondateur")} {badgeIcon} {profile.badgeLevel?.toUpperCase()}</strong>
                      <p>{t("ied.v.publiez")}</p>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button className={styles.btnPrimary} onClick={() => setShowForm(true)}>{t("ied.nouvelleAnnonce")}</button>
                      <Link to="/partner-fleet-import?type=export" className={styles.btnPrimary}><Ico e="📦" /> {t("ied.importerMasse")}</Link>
                    </div>
                  </div>
                ) : (
                  <div className={styles.loadBox}><div className={styles.spinner} /><p>{t("ied.chargement")}</p></div>
                )}

                {/* KPIs */}
                <div className={styles.statsGrid}>
                  {stats.map((s) => (
                    <div key={s.label} className={styles.statCard} style={{ borderTop: `3px solid ${s.color || "#e2e8f0"}` }}>
                      <span className={styles.statIcon}><Ico e={s.icon} /></span>
                      <span className={styles.statValue}>{s.value}</span>
                      <span className={styles.statLabel}>{s.label}</span>
                    </div>
                  ))}
                </div>

                {/* Totaux par devise — chaque transaction affichait sa propre devise
                    isolément, aucun total agrégé n'existait jusqu'ici. */}
                {ieAnalytics.length > 0 && (
                  <div className={styles.recentCard}>
                    <div className={styles.recentHeader}>
                      <h3><Ico e="💱" /> {t("ied.totaux")}</h3>
                      <button
                        className={styles.btnLink}
                        onClick={async () => {
                          try {
                            const r = await fetch("/api/import-export/transactions/partner/export", { headers });
                            if (!r.ok) { showMsg(t("ied.errExport"), "error"); return; }
                            const blob = await r.blob();
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url; a.download = `mes-transactions-export-${new Date().toISOString().slice(0, 10)}.csv`;
                            a.click();
                            URL.revokeObjectURL(url);
                          } catch { showMsg(t("ied.errReseau"), "error"); }
                        }}
                      >
                        <Ico e="📥" /> {t("ied.exporterCsv")}
                      </button>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {ieAnalytics.map((c) => (
                        <div key={c.currency} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: "8px 0", borderBottom: "1px solid #f1f5f9", fontSize: ".85rem" }}>
                          <strong>{c.currency} ({c.count > 1 ? t("ied.c.nTx", { n: c.count }) : t("ied.c.unTx", { n: c.count })})</strong>
                          <span>{t("ied.c.total")} <strong>{c.totalAmount.toLocaleString("fr-FR")} {c.currency}</strong></span>
                          {c.inEscrow > 0 && <span style={{ color: "#d97706" }}>{t("ied.c.ancien")} {c.inEscrow.toLocaleString("fr-FR")} {c.currency}</span>}
                          {c.totalPayout > 0 && <span style={{ color: "#059669" }}>{t("ied.c.verse")} {c.totalPayout.toLocaleString("fr-FR")} {c.currency}</span>}
                          {c.disputed > 0 && <span style={{ color: "#dc2626" }}>{t("ied.c.litige")} {c.disputed.toLocaleString("fr-FR")} {c.currency}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Dernières annonces */}
                {listings.length > 0 && (
                  <div className={styles.recentCard}>
                    <div className={styles.recentHeader}>
                      <h3>{t("ied.recentes")}</h3>
                      <button className={styles.btnLink} onClick={() => setActiveTab("listings")}>{t("ied.voirTout")}</button>
                    </div>
                    {listings.slice(0, 3).map((l) => {
                      const st0 = STATUS_CFG[l.status] ? l.status : "pending";
                      const st = { ...STATUS_CFG[st0], label: libelleOu(t, `ied.st.${st0}`, STATUS_CFG[st0].label) };
                      return (
                        <div key={l._id} className={styles.recentRow}>
                          {l.mainPhoto
                            ? <img src={l.mainPhoto} className={styles.recentThumb} alt={l.title} loading="lazy" decoding="async" />
                            : <div className={styles.recentThumbEmpty}><Ico e="🚗" /></div>
                          }
                          <div className={styles.recentInfo}>
                            <strong>{l.title}</strong>
                            <span>{l.make} {l.model} {l.year} — {l.sourceCountry}</span>
                          </div>
                          <div>
                            <span className={styles.badge} style={{ color: st.color, background: st.bg }}>{st.label}</span>
                            <span className={styles.price}>{fmtPrice(l.price, l.currency)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── TRANSACTIONS ── */}
            {activeTab === "transactions" && (
              <div className={styles.tabContent}>
                <h2 className={styles.tabTitle}>{t("ied.txTitre")}</h2>
                <p className={styles.tabSub}>{t("ied.txSous")}</p>

                {transactions.length === 0 ? (
                  <div className={styles.emptyState}>
                    <span><Ico e="📋" /></span>
                    <p>{t("ied.txVide")}</p>
                  </div>
                ) : (
                  <div className={styles.txList}>
                    {transactions.map((tx) => {
                      const cfg0 = TX_STATUS_CFG[tx.status] || { label: tx.status, color: "#64748b", bg: "#f8fafc" };
                      const cfg = { ...cfg0, label: libelleOu(t, `ied.tx.${tx.status}`, cfg0.label) };
                      const isUrgent = ["reserved", "in_escrow"].includes(tx.status);
                      return (
                        <Link
                          key={tx._id}
                          to={`/import-export/transaction/${tx._id}`}
                          className={`${styles.txRow} ${isUrgent ? styles.txRowUrgent : ""}`}
                        >
                          <div className={styles.txRowImg}>
                            {tx.listing?.mainPhoto
                              ? <img src={tx.listing.mainPhoto} alt="" loading="lazy" decoding="async" />
                              : <span><Ico e="🚗" /></span>
                            }
                          </div>
                          <div className={styles.txRowInfo}>
                            <strong>{tx.listing?.title || t("ied.vehicule")}</strong>
                            <span>{tx.listing?.make} {tx.listing?.model} {tx.listing?.year}</span>
                            <span>{t("ied.client")} {tx.client?.firstName} {tx.client?.lastName}</span>
                            {tx.destCountry && <span>→ {tx.destCountry}</span>}
                          </div>
                          <div className={styles.txRowRight}>
                            <span className={styles.badge} style={{ color: cfg.color, background: cfg.bg }}>{cfg.label}</span>
                            {tx.finalOffer?.totalAmount && (
                              <span className={styles.price}>{fmtPrice(tx.finalOffer.totalAmount, tx.finalOffer.currency)}</span>
                            )}
                            <span className={styles.txDate}>{fmtDate(tx.createdAt, loc)}</span>
                            {isUrgent && <span className={styles.urgentTag}>{t("ied.actionRequise")}</span>}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── ANNONCES ── */}
            {activeTab === "listings" && (
              <div className={styles.tabContent}>
                <div className={styles.tabHeader}>
                  <h2 className={styles.tabTitle}>{t("ied.annoncesTitre")}</h2>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {listings.some((l) => l.status !== "sold") && (
                      <button className={styles.btnGhost} onClick={() => setSaisieGroupee((v) => !v)}>{t("ied.incotermLot")}</button>
                    )}
                    {isVerified && (
                      <button className={styles.btnPrimary} onClick={() => setShowForm(true)}>{t("ied.nouvelleAnnonce")}</button>
                    )}
                  </div>
                </div>

                {saisieGroupee && (
                  <SaisieGroupeeLogistique
                    headers={headers}
                    total={listings.filter((l) => l.status !== "sold").length}
                    sansIncoterm={listings.filter((l) => l.status !== "sold" && !l.incoterm).length}
                    onClose={() => setSaisieGroupee(false)}
                    onDone={(d) => {
                      setSaisieGroupee(false);
                      showMsg(t("ied.sg.applique", { inc: d.incoterm, n: d.modifiees, ign: d.ignorees ? ` (${t("ied.sg.ignorees", { n: d.ignorees })})` : "" }));
                      load();
                    }}
                  />
                )}

                {!isVerified && (
                  <div className={styles.alertBox} style={{ borderColor: "#f59e0b" }}>
                    <span><Ico e="⚠" /></span>
                    <p>{t("ied.nonVerifA")} <strong>{t("ied.nonVerifB")}</strong> {t("ied.nonVerifC")}</p>
                  </div>
                )}

                {listings.length === 0 ? (
                  <div className={styles.emptyState}>
                    <span><Ico e="📢" /></span>
                    <p>{t("ied.aucuneAnnonce")}</p>
                    {isVerified && <button className={styles.btnPrimary} onClick={() => setShowForm(true)}>{t("ied.premiereAnnonce")}</button>}
                  </div>
                ) : (
                  <div className={styles.listingsGrid}>
                    {listings.map((l) => {
                      const st0 = STATUS_CFG[l.status] ? l.status : "pending";
                      const st = { ...STATUS_CFG[st0], label: libelleOu(t, `ied.st.${st0}`, STATUS_CFG[st0].label) };
                      return (
                        <div key={l._id} className={styles.listingCard}>
                          <div className={styles.listingImg}>
                            {l.mainPhoto ? <img src={l.mainPhoto} alt={l.title} loading="lazy" decoding="async" /> : <span><Ico e="🚗" /></span>}
                            <span className={styles.listingBadge} style={{ color: st.color, background: st.bg }}>{st.label}</span>
                          </div>
                          <div className={styles.listingBody}>
                            <strong className={styles.listingTitle}>{l.title}</strong>
                            <span className={styles.listingMeta}>{l.make} {l.model} {l.year} · {libelleOu(t, `ied.etat.${l.condition}`, l.condition)}</span>
                            <span className={styles.listingMeta}><Ico e="🌍" /> {l.sourceCountry} · {fmtDate(l.createdAt, loc)}</span>
                            <span className={styles.listingPrice}>{fmtPrice(l.price, l.currency)}</span>
                            <div className={styles.listingStats}>
                              <span><Ico e="👁" /> {t("ied.vues", { n: l.views || 0 })}</span>
                              <span><Ico e="💬" /> {t("ied.demandes", { n: l.inquiries || 0 })}</span>
                            </div>
                            {l.adminNote && (
                              <p className={styles.adminNote}>{t("ied.noteAdmin")} {l.adminNote}</p>
                            )}
                          </div>
                          <div className={styles.listingActions}>
                            <button className={styles.btnGhost} onClick={() => openEditListing(l._id)}><Ico e="✏️" /> {t("ied.modifier")}</button>
                            <button className={styles.btnDanger} onClick={() => deleteListing(l._id)}>{t("ied.supprimer")}</button>
                            {l.status === "approved" && (l.sponsoredUntil && new Date(l.sponsoredUntil) > new Date()
                              ? <span className={styles.listingMeta} data-en-avant>{t("mea.enCours", { date: fmtDate(l.sponsoredUntil, loc) })}</span>
                              : <button className={styles.btnGhost} data-mettre-en-avant="annonce_ie" onClick={() => setMiseEnAvant({ id: l._id, titre: l.title })}><Ico e="🚀" /> {t("mea.bouton")}</button>)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {miseEnAvant && (
              <MiseEnAvantModal cible="annonce_ie" annonce={miseEnAvant} onClose={() => setMiseEnAvant(null)}
                onDone={(d) => {
                  const b = [...(d?.subscription?.boosts || [])].reverse().find((x) => String(x.annonce) === String(miseEnAvant.id));
                  if (b?.endDate) setListings((ls) => ls.map((x) => (String(x._id) === String(miseEnAvant.id) ? { ...x, sponsoredUntil: b.endDate } : x)));
                }} />
            )}

            {/* ── PROFIL ── */}
            {activeTab === "profile" && (
              <div className={styles.tabContent}>
                <h2 className={styles.tabTitle}>{t("ied.nav.profile")}</h2>
                {!profile ? (
                  <div className={styles.emptyState}>
                    <span><Ico e="🏢" /></span>
                    <p>{t("ied.profilInactif")}</p>
                    <Link to="/vendor/dossier" className={styles.btnPrimary}>{t("ied.v.terminerCourt")}</Link>
                  </div>
                ) : (
                  <div className={styles.profileCard}>
                    <div className={styles.profileHeader}>
                      {profile.documents?.companyLogo && (
                        <img src={profile.documents.companyLogo} className={styles.companyLogo} alt="logo" />
                      )}
                      <div>
                        <h3>{profile.companyName}</h3>
                        <span className={styles.badge} style={{ color: pStatus.color, background: pStatus.bg }}>
                          <Ico e={pStatus.icon} /> {pStatus.label} {badgeIcon}
                        </span>
                        {profile.submittedAt && <p className={styles.profileDate}>{t("ied.p.soumis")} {fmtDate(profile.submittedAt, loc)}</p>}
                        {profile.reviewedAt && <p className={styles.profileDate}>{t("ied.p.examine")} {fmtDate(profile.reviewedAt, loc)}</p>}
                        {profile.rejectionReason && (
                          <p className={styles.rejectReason}>{t("ied.p.motifRefus")} {profile.rejectionReason}</p>
                        )}
                      </div>
                    </div>
                    <div className={styles.profileGrid}>
                      <div>
                        <p><strong>RCCM :</strong> {profile.rccm || "—"}</p>
                        <p><strong>NIF :</strong> {profile.taxId || "—"}</p>
                        <p><strong>{t("ied.p.agrement")}</strong> {profile.operatingLicense || "—"}</p>
                        <p><strong>{t("ied.p.adresse")}</strong> {profile.address}, {profile.city}, {profile.country}</p>
                      </div>
                      <div>
                        <p><strong>{t("ied.p.activites")}</strong> {(profile.activityType || []).join(", ")}</p>
                        <p><strong>{t("ied.p.pays")}</strong> {(profile.operatingCountries || []).join(", ") || "—"}</p>
                        <p><strong>{t("ied.p.categories")}</strong> {(profile.vehicleCategories || []).join(", ") || "—"}</p>
                        <p><strong>{t("ied.p.experience")}</strong> {t("ied.p.ans", { n: profile.yearsExperience || 0 })}</p>
                      </div>
                    </div>
                    {!user?.isFounder && profile.status === "not_submitted" && (
                      <Link to="/vendor/dossier" className={styles.btnPrimary}>{t("ied.v.terminer")}</Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {showForm && (
        <ListingForm
          token={token}
          listing={editingListing}
          onClose={() => { setShowForm(false); setEditingListing(null); }}
          onSaved={() => {
            setShowForm(false);
            showMsg(editingListing ? t("ied.majOk") : t("ied.publieeOk"));
            setEditingListing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
