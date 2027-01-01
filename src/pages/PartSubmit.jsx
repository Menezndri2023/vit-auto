import Ico from "../components/Icone/Ico";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { libelleOu } from "../utils/localeLangue";
import RefusPublication from "../components/RefusPublication/RefusPublication";
import AvertissementQuota from "../components/AvertissementQuota/AvertissementQuota";
import { refusPublication } from "../utils/refusPublication";

import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import { useToast } from "../context/ToastContext";
import { api } from "../utils/apiClient";
import {
  PART_CATEGORIES, PART_CATEGORY_LABELS, PART_CATEGORY_ICONS,
  PART_CONDITIONS, PART_CONDITION_LABELS, PART_SALE_MODE_LABELS,
  PART_SHIPPING_MODES, PART_SHIPPING_MODE_LABELS, MAX_PART_QUANTITY,
} from "../constants/spareParts";
import styles from "./VendorSubmit.module.css";
import { Banknote, Camera, ClipboardList, Wrench } from "lucide-react";
import { FriseEtapes, NavEtapes } from "../components/EtapesPublication/EtapesPublication";
import { premiereEtapeEnErreur } from "../utils/etapesPublication";
import { lirePrefill } from "../utils/brouillonImport";

const MAX_PHOTOS = 8;

// Même recompression que ActivitySubmit.jsx / VendorSubmit.jsx.
const MAX_DIMENSION = 1600;
const compressImage = (dataUrl) =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width  = Math.round(img.width  * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

// Montant tapé → nombre (vide ou illisible = null), sans conversion.
const montantSaisi = (entry) =>
  entry !== "" && entry != null && !isNaN(Number(entry)) ? Number(entry) : null;

// Exemples de montants dans la devise du pays (lot 4a) — jamais un chiffre
// fixe qui n'aurait de sens que dans une devise.
const EXEMPLES_PRIX_PIECE = {
  MAD: { prix: 380, zone: 150 },
  EUR: { prix: 40, zone: 15 },
  XOF: { prix: 25000, zone: 10000 },
};
// Fiche complète envoyée par ce formulaire (voir server/utils/fichePiece.js).
const VERSION_FICHE_PIECE = 2;

// Parcours en 4 étapes (exploitant, 22/12/2026) : la pièce → bon à savoir →
// prix et disponibilité → photos et aperçu. Chaque erreur appartient à une étape.
const ETAPES_PIECE = [
  { id: 1, label: "La pièce", cle: "ppa.etape.piece", Icone: Wrench },
  { id: 2, label: "Bon à savoir", cle: "pub.etape.bonASavoir", Icone: ClipboardList },
  { id: 3, label: "Prix et disponibilité", cle: "pub.etape.prix", Icone: Banknote },
  { id: 4, label: "Photos et aperçu", cle: "pub.etape.photos", Icone: Camera },
];
const ETAPE_ERREUR = { title: 1, compat: 1, garantie: 2, retour: 2, etat: 2, priceEntry: 3, originCountry: 3, forfait: 3, delivery: 3, photos: 4 };

const PartSubmit = () => {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const [refus, setRefus] = useState(null);
  const ETAPES = ETAPES_PIECE.map((s) => ({ ...s, label: libelleOu(t, s.cle, s.label) }));
  const { addPart } = useVehicles();
  const { COUNTRIES_CONFIG, currencyCode } = useCurrency();
  const { success, error } = useToast();
  const navigate = useNavigate();

  const [businesses, setBusinesses] = useState([]);
  const [businessId, setBusinessId] = useState("");
  useEffect(() => {
    if (!token) return;
    api.get("/api/partner/businesses").then((res) => setBusinesses(res.businesses || [])).catch(() => {});
  }, [token]);

  const [category,    setCategory]    = useState("MOTEUR");
  const [title,       setTitle]       = useState("");
  const [description, setDescription] = useState("");
  const [brand,       setBrand]       = useState("");
  const [reference,   setReference]   = useState("");
  const [condition,   setCondition]   = useState("neuf");
  const [compat,      setCompat]      = useState([{ marque: "", modele: "", anneeDebut: "", anneeFin: "" }]);
  const [compatibilityText, setCompatibilityText] = useState("");
  // Fiche complète (exploitant, 2026-12-13) : garantie, retour, état détaillé.
  const [garantieMois,  setGarantieMois]  = useState("");
  const [retourAccepte, setRetourAccepte] = useState(null);
  const [retourJours,   setRetourJours]   = useState("");
  const [etatTeste,     setEtatTeste]     = useState(null);
  const [etatRemarque,  setEtatRemarque]  = useState("");

  const [saleMode,        setSaleMode]        = useState("direct");
  const [originCountry,   setOriginCountry]   = useState("");
  const [leadTimeDays,    setLeadTimeDays]    = useState(21);
  const [importFeesEntry, setImportFeesEntry] = useState("");
  const [customsIncluded, setCustomsIncluded] = useState(true);
  const [depositPercent,  setDepositPercent]  = useState(50);

  // Devise de la pièce = celle du pays de l'entité choisie, sinon du
  // partenaire (lot 4a, « zéro conversion ») : fixe, tous les montants y sont
  // tapés et enregistrés tels quels.
  const paysPiece = businesses.find((b) => b._id === businessId)?.country || user?.country;
  const priceCurrency = COUNTRIES_CONFIG.find((c) => c.code === paysPiece)?.currency || currencyCode || "MAD";
  const exemple = (k) => (EXEMPLES_PRIX_PIECE[priceCurrency]?.[k] != null ? t("pub.exN", { n: EXEMPLES_PRIX_PIECE[priceCurrency][k] }) : "");
  const [priceEntry,    setPriceEntry]    = useState("");
  const [stock,         setStock]         = useState("");
  const [seuilStockBas, setSeuilStockBas] = useState("");
  const [minOrderQty,   setMinOrderQty]   = useState(1);
  const [weightKg,      setWeightKg]      = useState("");

  const [shippingMode,    setShippingMode]    = useState("forfait");
  const [forfaitEntry,    setForfaitEntry]    = useState("");
  const [freeAboveEntry,  setFreeAboveEntry]  = useState("");
  const [deliveryDaysMin, setDeliveryDaysMin] = useState(1);
  const [deliveryDaysMax, setDeliveryDaysMax] = useState(5);
  const [shipCountries,   setShipCountries]   = useState([]);
  // ── Zones tarifaires de livraison (outil du palier Business) ────────────
  // Vide = un seul forfait pour tout le corridor, exactement comme avant.
  // Le serveur refuse de POSER des zones sans le palier qui les ouvre, et son
  // message nomme ce palier — inutile de masquer le champ ici.
  const [zones, setZones] = useState([]);
  const setZoneField = (i, champ, valeur) =>
    setZones((prev) => prev.map((z, idx) => (idx === i ? { ...z, [champ]: valeur } : z)));

  const [ville,      setVille]      = useState("");
  const [adresse,    setAdresse]    = useState("");
  const [photos,     setPhotos]     = useState([]);
  const [errors,     setErrors]     = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result,     setResult]     = useState(null);
  const [avance,     setAvance]     = useState(false);
  const [details,    setDetails]    = useState(false);
  const [etape,      setEtape]      = useState(1);

  // Ligne d'un import de catalogue à compléter (lot I3, 31/12/2026) : le
  // formulaire s'ouvre avec ce que le fichier contenait ; les photos restent à
  // ajouter. Lue une seule fois, puis effacée (voir utils/brouillonImport.js).
  const userIdPrefill = user?.id || user?._id;
  useEffect(() => {
    const d = lirePrefill("piece", userIdPrefill);
    if (!d) return;
    const txt = (v) => (v === undefined || v === null ? "" : String(v));
    const nombre = (v) => (v !== undefined && v !== "" && !isNaN(Number(v)) ? Number(v) : null);
    if (PART_CATEGORIES.includes(d.category)) setCategory(d.category);
    if (d.title) setTitle(txt(d.title));
    if (d.description) setDescription(txt(d.description));
    if (d.brand) setBrand(txt(d.brand));
    if (d.reference) setReference(txt(d.reference));
    if (d.brand || d.reference) setDetails(true);
    if (PART_CONDITIONS.includes(d.condition)) setCondition(d.condition);
    if (Array.isArray(d.compatibility) && d.compatibility.length) {
      setCompat(d.compatibility.slice(0, 30).map((c) => ({ marque: txt(c?.marque), modele: txt(c?.modele), anneeDebut: txt(c?.anneeDebut), anneeFin: txt(c?.anneeFin) })));
    }
    if (d.saleMode === "import" || d.saleMode === "direct") setSaleMode(d.saleMode);
    if (d.originCountry) setOriginCountry(txt(d.originCountry).toUpperCase());
    if (nombre(d.leadTimeDays) > 0) setLeadTimeDays(nombre(d.leadTimeDays));
    if (nombre(d.importFees) !== null) setImportFeesEntry(txt(d.importFees));
    if (nombre(d.depositPercent) !== null) setDepositPercent(nombre(d.depositPercent));
    if (nombre(d.price) > 0) setPriceEntry(txt(d.price));
    if (nombre(d.stock) !== null) setStock(txt(d.stock));
    if (nombre(d.minOrderQty) > 0) setMinOrderQty(nombre(d.minOrderQty));
    if (nombre(d.weightKg) > 0) setWeightKg(txt(d.weightKg));
    if (PART_SHIPPING_MODES.includes(d.shippingMode)) setShippingMode(d.shippingMode);
    if (nombre(d.forfait) !== null) setForfaitEntry(txt(d.forfait));
    if (nombre(d.freeAbove) !== null) setFreeAboveEntry(txt(d.freeAbove));
    if (nombre(d.deliveryDaysMin) > 0) setDeliveryDaysMin(nombre(d.deliveryDaysMin));
    if (nombre(d.deliveryDaysMax) > 0) setDeliveryDaysMax(nombre(d.deliveryDaysMax));
    if (d.ville) setVille(txt(d.ville));
    success(t("ppa.importRepris"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userIdPrefill]);

  // Montants envoyés tels que tapés, dans `priceCurrency` (lot 4a, « zéro
  // conversion ») : le serveur les enregistre dans la devise du pays de la
  // pièce, sans passer par le dollar.
  const priceNum      = montantSaisi(priceEntry);
  const forfaitNum    = montantSaisi(forfaitEntry);
  const freeAboveNum  = montantSaisi(freeAboveEntry);
  const importFeesNum = montantSaisi(importFeesEntry);

  const readFile = (file) =>
    new Promise((resolve) => {
      if (!file.type.startsWith("image/")) return resolve(null);
      if (file.size > 5 * 1024 * 1024) return resolve(null);
      const reader = new FileReader();
      reader.onload = async (e) => resolve({ id: `${file.name}-${Date.now()}`, preview: await compressImage(e.target.result) });
      reader.readAsDataURL(file);
    });
  const addFiles = async (files) => {
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) return;
    const results = await Promise.all(Array.from(files).slice(0, remaining).map(readFile));
    setPhotos((prev) => [...prev, ...results.filter(Boolean)]);
  };
  const removePhoto = (id) => setPhotos((prev) => prev.filter((p) => p.id !== id));

  const setCompatField = (i, field, value) =>
    setCompat((prev) => prev.map((c, idx) => (idx === i ? { ...c, [field]: value } : c)));

  const erreursPiece = () => {
    const e = {};
    if (!title.trim()) e.title = t("pub.err.titre");
    if (!(priceNum > 0)) e.priceEntry = t("ppa.err.prix");
    if (photos.length === 0) e.photos = t("ppa.err.photo");
    if (saleMode === "import" && !originCountry) e.originCountry = t("ppa.err.origine");
    if (shippingMode === "forfait" && forfaitEntry !== "" && !(forfaitNum >= 0)) e.forfait = t("ppa.err.forfait");
    if (Number(deliveryDaysMax) < Number(deliveryDaysMin)) e.delivery = t("ppa.err.delai");
    // Fiche complète — mêmes règles que le serveur (utils/fichePiece.js).
    const vehicule = compat.some((c) => c.marque.trim()) || compatibilityText.trim().length >= 3;
    if (!reference.trim() && !vehicule) e.compat = t("ppa.err.compat");
    const g = Number(garantieMois);
    if (garantieMois === "" || !Number.isInteger(g) || g < 0 || g > 120) e.garantie = t("ppa.err.garantie");
    if (retourAccepte == null) e.retour = t("ppa.err.retour");
    else if (retourAccepte) {
      const j = Number(retourJours);
      if (retourJours === "" || !Number.isInteger(j) || j < 1 || j > 90) e.retour = t("ppa.err.retourJours");
    }
    if (condition !== "neuf" && etatTeste == null) e.etat = t("ppa.err.teste");
    return e;
  };

  const haut = () => window.scrollTo?.({ top: 0, behavior: "smooth" });
  // Une erreur de délai se trouve dans les options de livraison : on les ouvre.
  const montrer = (e) => { setErrors(e); if (e.delivery) setAvance(true); };
  // Suivant : seules les erreurs de l'étape en cours bloquent.
  const suivant = () => {
    const e = Object.fromEntries(Object.entries(erreursPiece()).filter(([k]) => (ETAPE_ERREUR[k] || 1) === etape));
    montrer(e);
    if (Object.keys(e).length) return;
    setEtape((n) => Math.min(n + 1, ETAPES_PIECE.length));
    haut();
  };
  const precedent = () => { setErrors({}); setEtape((n) => Math.max(n - 1, 1)); haut(); };

  const handleSubmit = async () => {
    if (submitting) return;
    // Publier contrôle toute la fiche et ramène à la première étape incomplète.
    const e = erreursPiece();
    montrer(e);
    const premiere = premiereEtapeEnErreur(e, ETAPE_ERREUR);
    if (premiere) { setEtape(premiere); haut(); return; }
    setSubmitting(true);
    try {
      const saved = await addPart({
        category, title: title.trim(), description: description.trim(),
        brand: brand.trim(), reference: reference.trim(), condition,
        compatibility: compat.filter((c) => c.marque.trim()),
        compatibilityText: compatibilityText.trim(),
        fichePiece: VERSION_FICHE_PIECE,
        garantieMois: Number(garantieMois),
        retourAccepte,
        retourJours: retourAccepte ? Number(retourJours) : null,
        etatTeste: condition === "neuf" ? null : etatTeste,
        etatRemarque: condition === "neuf" ? null : etatRemarque.trim(),
        saleMode,
        importInfo: saleMode === "import"
          ? { originCountry, leadTimeDays: Number(leadTimeDays) || 21, fees: importFeesNum ?? 0, customsIncluded, depositPercent: Number(depositPercent) || 0 }
          : undefined,
        price: priceNum,
        prixDevise: priceCurrency,
        stock: stock === "" ? null : Number(stock),
        // Vide = aucune alerte. Le serveur refuse de POSER un seuil sans le
        // palier qui l'ouvre, et le message de refus nomme ce palier.
        seuilStockBas: seuilStockBas === "" ? null : Number(seuilStockBas),
        minOrderQty: Number(minOrderQty) || 1,
        weightKg: weightKg === "" ? null : Number(weightKg),
        shipping: {
          mode: shippingMode, forfait: forfaitNum ?? 0, freeAbove: freeAboveNum,
          deliveryDaysMin: Number(deliveryDaysMin) || 0, deliveryDaysMax: Number(deliveryDaysMax) || 0,
          countries: shipCountries,
          // Une zone sans aucun pays ne désigne rien : elle est écartée
          // plutôt qu'envoyée, sinon le serveur la refuserait en bloc et le
          // partenaire perdrait toute sa saisie pour une ligne restée vide.
          zones: zones
            .filter((z) => (z.countries || []).length > 0)
            .map((z) => ({
              countries: z.countries,
              forfait: montantSaisi(z.forfaitEntry) ?? 0,
              freeAbove: montantSaisi(z.freeAboveEntry),
              deliveryDaysMin: z.deliveryDaysMin === "" ? null : Number(z.deliveryDaysMin),
              deliveryDaysMax: z.deliveryDaysMax === "" ? null : Number(z.deliveryDaysMax),
            })),
        },
        ville: ville.trim(), adresse: adresse.trim(),
        images: photos.map((p) => p.preview),
        thumbnail: photos[0]?.preview || null,
        businessId: businessId || undefined,
      });
      setResult(saved);
      success(t("ppa.soumisePiece"));
    } catch (err) {
      const r = refusPublication(err, user);
      if (r) { setRefus(r); error(r.message); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      error(err.message || t("ppa.erreurEnvoi"));
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className={styles.page}>
        <div className={styles.resultCard}>
          <div className={styles.resultIcon}>{result.status === "approved" ? "✅" : "⏳"}</div>
          <h2 className={styles.resultTitle}>{result.status === "approved" ? t("ppa.publiee") : t("ppa.enVerification")}</h2>
          <p className={styles.resultDesc}>
            {result.status === "approved"
              ? t("ppa.visiblePiece")
              : t("ppa.enregistree")}
          </p>
          <div className={styles.resultActions}>
            <button type="button" className={styles.primaryBtn} onClick={() => navigate("/vendor/dashboard")}>{t("ppa.allerTdb")}</button>
            <button type="button" className={styles.secondaryBtn} onClick={() => { setResult(null); setTitle(""); setReference(""); setPhotos([]); setEtape(1); }}>{t("ppa.autrePiece")}</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1><Ico e="🔩" /> {t("ppa.titrePiece")}</h1>
        <p>{t("pub.etapeSur", { n: etape, total: ETAPES.length, label: ETAPES[etape - 1].label })}</p>
      </div>

      <RefusPublication refus={refus} />
      {!refus && <AvertissementQuota secteur="pieces" />}

      <FriseEtapes etapes={ETAPES} etape={etape} />

      <div key={etape}>
        {etape === 1 && (
          <>
            {businesses.length > 0 && (
              <div className={styles.card}>
                <h2 className={styles.cardTitle}>{t("ppa.entreprise")}</h2>
                <select className={styles.field} value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                  <option value="">{t("ppa.comptePerso")}</option>
                  {businesses.map((b) => <option key={b._id} value={b._id}>{b.name || b.companyName}</option>)}
                </select>
              </div>
            )}
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.etape.piece")}</h2>
              <label className={styles.field}>
                <span>{t("ppa.titre")}</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("ppa.titrePieceEx")} maxLength={160} />
              </label>
              {errors.title && <p className={styles.err}>{errors.title}</p>}
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>{t("ppa.categorie")}</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {PART_CATEGORIES.map((c) => <option key={c} value={c}>{PART_CATEGORY_ICONS[c] || "📦"} {libelleOu(t, `part.${c}`, PART_CATEGORY_LABELS[c] || c)}</option>)}
                  </select>
                </label>
                <label className={styles.field}>
                  <span>{t("ppa.etat")}</span>
                  <select value={condition} onChange={(e) => setCondition(e.target.value)}>
                    {PART_CONDITIONS.map((c) => <option key={c} value={c}>{libelleOu(t, `ppa.cond.${c}`, PART_CONDITION_LABELS[c])}</option>)}
                  </select>
                </label>
              </div>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>{t("ppa.reference")}</span>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("ppa.referenceEx")} maxLength={80} />
                </label>
                <label className={styles.field}>
                  <span>{t("ppa.compatibles")}</span>
                  <input value={compatibilityText} onChange={(e) => setCompatibilityText(e.target.value)} placeholder={t("ppa.compatiblesEx")} maxLength={500} />
                </label>
              </div>
              <p className={styles.hint} style={{ marginTop: 0 }}>{t("ppa.refOu")}</p>
              {errors.compat && <p className={styles.err}>{errors.compat}</p>}
              <button type="button" onClick={() => setDetails((v) => !v)} aria-expanded={details}
                style={{ background: "none", border: "none", padding: 0, marginTop: 12, cursor: "pointer", fontWeight: 700, color: "#0f1b3f", display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 8, minHeight: 44, textAlign: "left" }}>
                {details ? "▾" : "▸"} {t("ppa.plusDetails")} <span style={{ flexBasis: "100%", fontWeight: 400, color: "#6d7a95", fontSize: ".85rem" }}>{t("ppa.plusDetailsAide")}</span>
              </button>
              {details && (
                <div style={{ marginTop: 10 }}>
                <div className={styles.grid2}>
                  <label className={styles.field}>
                    <span>{t("ppa.fabricant")}</span>
                    <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder={t("ppa.fabricantEx")} maxLength={80} />
                  </label>
                  <label className={styles.field}>
                    <span>{t("ppa.poids")}</span>
                    <input type="number" min="0" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
                  </label>
                </div>
                <label className={styles.field}>
                  <span>{t("ppa.description")}</span>
                  <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={4000} placeholder={t("ppa.descEx")} />
                </label>
                <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "14px 0 6px" }}>{t("ppa.compatDetail")}</h3>
                {compat.map((c, i) => (
                  <div key={i} className={styles.ligneRepetable}>
                    <label className={styles.field}><span>{t("ppa.marque")}</span><input value={c.marque} onChange={(e) => setCompatField(i, "marque", e.target.value)} placeholder="Volkswagen" /></label>
                    <label className={styles.field}><span>{t("ppa.modele")}</span><input value={c.modele} onChange={(e) => setCompatField(i, "modele", e.target.value)} placeholder="Golf" /></label>
                    <label className={styles.field}><span>{t("ppa.de")}</span><input type="number" min="1950" max="2100" value={c.anneeDebut} onChange={(e) => setCompatField(i, "anneeDebut", e.target.value)} placeholder="2004" /></label>
                    <label className={styles.field}><span>{t("ppa.a")}</span><input type="number" min="1950" max="2100" value={c.anneeFin} onChange={(e) => setCompatField(i, "anneeFin", e.target.value)} placeholder="2012" /></label>
                    <button type="button" className={styles.secondaryBtn} onClick={() => setCompat((prev) => prev.filter((_, idx) => idx !== i))} disabled={compat.length === 1} aria-label={t("ppa.retirer")}>✕</button>
                  </div>
                ))}
                <button type="button" className={styles.secondaryBtn} onClick={() => setCompat((prev) => [...prev, { marque: "", modele: "", anneeDebut: "", anneeFin: "" }])} disabled={compat.length >= 30}>
                  {t("ppa.ajouterCompat")}
                </button>
                </div>
              )}
            </div>
          </>
        )}
        {etape === 2 && (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>{t("ppa.basAcheteur")}</h2>
            <p className={styles.hint} style={{ marginTop: 0 }}>{t("ppa.basAcheteurAide")}</p>
            <label className={styles.field}>
              <span>{t("ppa.garantie")} <small style={{ fontWeight: 400, color: "#6d7a95" }}>{t("ppa.garantieAide")}</small></span>
              <input id="piece-garantie" type="number" min="0" max="120" value={garantieMois} onChange={(e) => setGarantieMois(e.target.value)} placeholder={t("pub.exN", { n: 12 })} />
            </label>
            {errors.garantie && <p className={styles.err}>{errors.garantie}</p>}

            <div role="radiogroup" aria-label={t("ppa.retourAria")} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, minHeight: 44 }}>
              <strong style={{ minWidth: 190, fontWeight: 500 }}>{t("ppa.retourLabel")}</strong>
              <label className={styles.checkboxRow}>
                <input type="radio" name="piece-retour" checked={retourAccepte === true} onChange={() => setRetourAccepte(true)} />
                {t("ppa.accepte")}
              </label>
              <label className={styles.checkboxRow}>
                <input type="radio" name="piece-retour" checked={retourAccepte === false} onChange={() => setRetourAccepte(false)} />
                {t("ppa.niRetour")}
              </label>
            </div>
            {retourAccepte === true && (
              <label className={styles.field}>
                <span>{t("ppa.delaiRetour")}</span>
                <input id="piece-retour-jours" type="number" min="1" max="90" value={retourJours} onChange={(e) => setRetourJours(e.target.value)} placeholder={t("pub.exN", { n: 14 })} />
              </label>
            )}
            {errors.retour && <p className={styles.err}>{errors.retour}</p>}

            {condition !== "neuf" && (
              <>
                <div role="radiogroup" aria-label={t("ppa.testeeAria")} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, minHeight: 44 }}>
                  <strong style={{ minWidth: 190, fontWeight: 500 }}>{t("ppa.testee")}</strong>
                  <label className={styles.checkboxRow}>
                    <input type="radio" name="piece-etat" checked={etatTeste === true} onChange={() => setEtatTeste(true)} />
                    {t("ppa.ouiTestee")}
                  </label>
                  <label className={styles.checkboxRow}>
                    <input type="radio" name="piece-etat" checked={etatTeste === false} onChange={() => setEtatTeste(false)} />
                    {t("ppa.nonTestee")}
                  </label>
                </div>
                <label className={styles.field}>
                  <span>{t("ppa.remarqueEtat")} <small style={{ fontWeight: 400, color: "#6d7a95" }}>{t("pub.facultatif")}</small></span>
                  <input id="piece-etat-remarque" value={etatRemarque} onChange={(e) => setEtatRemarque(e.target.value)} placeholder={t("ppa.remarqueEx")} maxLength={200} />
                </label>
                {errors.etat && <p className={styles.err}>{errors.etat}</p>}
              </>
            )}
          </div>
        )}
        {etape === 3 && (
          <>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.prixStock")}</h2>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>{t("ppa.prixUnitaire")}</span>
                  <div className={styles.inputAffix}>
                    <input id="piece-prix" type="number" min="0" value={priceEntry} onChange={(e) => setPriceEntry(e.target.value)} placeholder={exemple("prix")} />
                    <span aria-label={t("ppa.devisePiece")} style={{ alignSelf: "center", padding: "0 10px", fontWeight: 600 }}>{priceCurrency}</span>
                  </div>
                </label>
                <label className={styles.field}>
                  <span>{t("ppa.stock")} <small style={{ fontWeight: 400, color: "#6d7a95" }}>{t("ppa.stockAide")}</small></span>
                  <input type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} placeholder={t("pub.exN", { n: 12 })} />
                </label>
              </div>
              {/* Seuil d'alerte — n'a de sens qu'avec un stock suivi : sur une pièce
                  « sur commande », il n'y a rien à surveiller. */}
              {stock !== "" && (
                <label className={styles.field}>
                  <span>
                    {t("ppa.alerteStock")}{" "}
                    <small style={{ fontWeight: 400, color: "#6d7a95" }}>{t("ppa.alerteStockAide")}</small>
                  </span>
                  <input type="number" min="0" value={seuilStockBas}
                    onChange={(e) => setSeuilStockBas(e.target.value)} placeholder={t("pub.exN", { n: 3 })} />
                </label>
              )}
              {errors.priceEntry && <p className={styles.err}>{errors.priceEntry}</p>}
              <p className={styles.hint}>{t("ppa.devisePays", { d: priceCurrency })}</p>
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.stockOuImport")}</h2>
              <div className={styles.grid2}>
                {Object.entries(PART_SALE_MODE_LABELS).map(([mode, label]) => (
                  <button key={mode} type="button" className={`${styles.adTypeCard} ${saleMode === mode ? styles.adTypeActive : ""}`} onClick={() => setSaleMode(mode)}>
                    <div className={styles.adTypeIcon}>{mode === "direct" ? "📦" : "🌍"}</div>
                    <h3>{libelleOu(t, `ppa.mode.${mode}`, label)}</h3>
                    <p>{mode === "direct" ? t("ppa.modeDirectAide") : t("ppa.modeImportAide")}</p>
                  </button>
                ))}
              </div>
              {saleMode === "import" && (
                <>
                  <div className={styles.grid2} style={{ marginTop: 12 }}>
                    <label className={styles.field}>
                      <span>{t("ppa.origine")}</span>
                      <select value={originCountry} onChange={(e) => setOriginCountry(e.target.value)}>
                        <option value="">{t("ppa.selectionner")}</option>
                        {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span>{t("ppa.delaiAnnonce")}</span>
                      <input type="number" min="1" max="120" value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} />
                    </label>
                  </div>
                  {errors.originCountry && <p className={styles.err}>{errors.originCountry}</p>}
                  <div className={styles.grid2}>
                    <label className={styles.field}>
                      <span>{t("ppa.fraisImport", { d: priceCurrency })}</span>
                      <input type="number" min="0" value={importFeesEntry} onChange={(e) => setImportFeesEntry(e.target.value)} placeholder={t("ppa.fraisImportEx")} />
                    </label>
                    <label className={styles.field}>
                      <span>{t("ppa.acompte")}</span>
                      <input type="number" min="0" max="100" value={depositPercent} onChange={(e) => setDepositPercent(e.target.value)} />
                    </label>
                  </div>
                  <label className={styles.switchLabel}>
                    <input type="checkbox" className={styles.switchInput} checked={customsIncluded} onChange={(e) => setCustomsIncluded(e.target.checked)} />
                    <span className={styles.switchSlider} />
                    {t("ppa.douaneIncluse")}
                  </label>
                </>
              )}
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.livraison")}</h2>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>{t("ppa.fraisLivraison")}</span>
                  <select value={shippingMode} onChange={(e) => setShippingMode(e.target.value)}>
                    {PART_SHIPPING_MODES.map((m) => <option key={m} value={m}>{libelleOu(t, `ppa.livr.${m}`, PART_SHIPPING_MODE_LABELS[m])}</option>)}
                  </select>
                </label>
                {shippingMode === "forfait" && (
                  <label className={styles.field}>
                    <span>{t("ppa.montantForfait", { d: priceCurrency })}</span>
                    <input type="number" min="0" value={forfaitEntry} onChange={(e) => setForfaitEntry(e.target.value)} placeholder={t("ppa.forfaitEx")} />
                  </label>
                )}
                {shippingMode === "distance" && (
                  <p className={styles.hint} style={{ alignSelf: "end" }}>{t("ppa.baremeAide")}</p>
                )}
              </div>
              {errors.forfait && <p className={styles.err}>{errors.forfait}</p>}
              <label className={styles.field}>
                <span>{t("ppa.villeExp")}</span>
                <input value={ville} onChange={(e) => setVille(e.target.value)} placeholder={t("ppa.villeEx")} />
              </label>
              <button type="button" onClick={() => setAvance((v) => !v)} aria-expanded={avance}
                style={{ background: "none", border: "none", padding: 0, marginTop: 4, cursor: "pointer", fontWeight: 700, color: "#0f1b3f", display: "flex", alignItems: "center", gap: 8, minHeight: 44 }}>
                {avance ? "▾" : "▸"} {t("ppa.optionsLivr")} <span style={{ fontWeight: 400, color: "#6d7a95", fontSize: ".85rem" }}>{t("ppa.optionsLivrAide")}</span>
              </button>
              {avance && (
                <div style={{ marginTop: 10 }}>
                                <div className={styles.grid2}>
                  {shippingMode === "forfait" && (
                    <label className={styles.field}>
                      <span>{t("ppa.offerteDes", { d: priceCurrency })}</span>
                      <input type="number" min="0" value={freeAboveEntry} onChange={(e) => setFreeAboveEntry(e.target.value)} />
                    </label>
                  )}
                  <label className={styles.field}>
                    <span>{t("ppa.qteMin", { n: MAX_PART_QUANTITY })}</span>
                    <input type="number" min="1" max={MAX_PART_QUANTITY} value={minOrderQty} onChange={(e) => setMinOrderQty(e.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span>{t("ppa.delaiMin")}</span>
                    <input type="number" min="0" max="120" value={deliveryDaysMin} onChange={(e) => setDeliveryDaysMin(e.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span>{t("ppa.delaiMax")}</span>
                    <input type="number" min="0" max="120" value={deliveryDaysMax} onChange={(e) => setDeliveryDaysMax(e.target.value)} />
                  </label>
                </div>
                {errors.delivery && <p className={styles.err}>{errors.delivery}</p>}
                <label className={styles.field}>
                  <span>{t("ppa.autresPays")}</span>
                  <select multiple value={shipCountries} onChange={(e) => setShipCountries([...e.target.selectedOptions].map((o) => o.value))} style={{ minHeight: 96 }}>
                    {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                  </select>
                </label>
                <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "18px 0 6px" }}>
                  {t("ppa.zonesLivr")}{" "}
                  <small style={{ fontWeight: 400, color: "#6d7a95" }}>{t("fp.inclusPro")}</small>
                </h3>
                <p style={{ fontSize: ".82rem", color: "#6d7a95", margin: "0 0 10px" }}>
                  {t("ppa.zonesLivrAide")}
                </p>
                {zones.map((z, i) => (
                  <div key={i} className={styles.ligneRepetable}>
                    <label className={styles.field}>
                      <span>{t("ppa.paysZone")}</span>
                      <select multiple value={z.countries}
                        onChange={(e) => setZoneField(i, "countries", [...e.target.selectedOptions].map((o) => o.value))}
                        style={{ minHeight: 80 }}>
                        {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span>{t("ppa.forfaitZone", { d: priceCurrency })}</span>
                      <input type="number" min="0" value={z.forfaitEntry} onChange={(e) => setZoneField(i, "forfaitEntry", e.target.value)} placeholder={exemple("zone")} />
                    </label>
                    <label className={styles.field}>
                      <span>{t("ppa.offerteZone", { d: priceCurrency })}</span>
                      <input type="number" min="0" value={z.freeAboveEntry} onChange={(e) => setZoneField(i, "freeAboveEntry", e.target.value)} placeholder={t("ppa.facultatif")} />
                    </label>
                    <label className={styles.field}>
                      <span>{t("ppa.delaiMinCourt")}</span>
                      <input type="number" min="0" max="120" value={z.deliveryDaysMin} onChange={(e) => setZoneField(i, "deliveryDaysMin", e.target.value)} placeholder={t("ppa.jAbrev")} />
                    </label>
                    <label className={styles.field}>
                      <span>{t("ppa.delaiMaxCourt")}</span>
                      <input type="number" min="0" max="120" value={z.deliveryDaysMax} onChange={(e) => setZoneField(i, "deliveryDaysMax", e.target.value)} placeholder={t("ppa.jAbrev")} />
                    </label>
                    <button type="button" className={styles.secondaryBtn} onClick={() => setZones((prev) => prev.filter((_, idx) => idx !== i))} aria-label={t("pub.retirerZone")}>✕</button>
                  </div>
                ))}
                <button type="button" className={styles.secondaryBtn}
                  onClick={() => setZones((prev) => [...prev, { countries: [], forfaitEntry: "", freeAboveEntry: "", deliveryDaysMin: "", deliveryDaysMax: "" }])}
                  disabled={zones.length >= 8}>
                  {t("ppa.ajouterZone")}
                </button>
                <label className={styles.field} style={{ marginTop: 14 }}>
                  <span>{t("ppa.adresseExp")}</span>
                  <input value={adresse} onChange={(e) => setAdresse(e.target.value)} />
                </label>
                </div>
              )}
            </div>
          </>
        )}
        {etape === 4 && (
          <>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.photosPiece")}</h2>
              <div className={styles.photoGrid}>
                {photos.map((p) => (
                  <div key={p.id} className={styles.previewBox}>
                    <img src={p.preview} alt="" className={styles.previewImg} />
                    <button type="button" className={styles.photoRemove} onClick={() => removePhoto(p.id)}>✕</button>
                  </div>
                ))}
                {photos.length < MAX_PHOTOS && (
                  <label className={styles.photoAdd}>
                    <input type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
                    <span className={styles.dropIcon}><Ico e="📷" /></span>
                    <span className={styles.dropTitle}>{t("pub.ajouter")}</span>
                  </label>
                )}
              </div>
              {errors.photos && <p className={styles.err}>{errors.photos}</p>}
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>{t("ppa.apercu")}</h2>
              <ul className={styles.hint} style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
                <li><strong>{title.trim() || t("ppa.sansTitre")}</strong> — {libelleOu(t, `part.${category}`, PART_CATEGORY_LABELS[category] || category)} · {libelleOu(t, `ppa.cond.${condition}`, PART_CONDITION_LABELS[condition])}</li>
                <li>{priceNum > 0 ? `${priceNum} ${priceCurrency}` : t("ppa.prixARenseigner")} · {stock === "" ? t("ppa.surCommande") : t("ppa.enStock", { n: stock })}{saleMode === "import" ? " · " + t("ppa.importee") : ""}</li>
                <li>{[reference.trim() && t("ppa.ref", { r: reference.trim() }), compatibilityText.trim()].filter(Boolean).join(" · ") || t("ppa.compatARenseigner")}</li>
                <li>{t("ppa.apGarantie")} {garantieMois === "" ? "—" : Number(garantieMois) === 0 ? t("pub.recap.sansGarantie") : t("ppa.nMois", { n: garantieMois })} · {retourAccepte == null ? t("ppa.retourAPreciser") : retourAccepte ? t("ppa.retourSous", { n: retourJours || "—" }) : t("ppa.niRetourMin")}</li>
                <li>{t("ppa.apLivraison")} {libelleOu(t, `ppa.livr.${shippingMode}`, PART_SHIPPING_MODE_LABELS[shippingMode])}{shippingMode === "forfait" && forfaitNum != null ? ` (${forfaitNum} ${priceCurrency})` : ""}{ville.trim() ? " · " + t("ppa.depuis", { v: ville.trim() }) : ""}</li>
              </ul>
            </div>
          </>
        )}
      </div>

      <NavEtapes etape={etape} total={ETAPES_PIECE.length} onPrecedent={precedent} onSuivant={suivant}
        onPublier={handleSubmit} envoi={submitting} libellePublier={t("ppa.publierPiece")}
        retour={<Link to="/vendor/dashboard" className={styles.prevBtn}>{t("ppa.retour")}</Link>} />
    </div>
  );
};

export default PartSubmit;
