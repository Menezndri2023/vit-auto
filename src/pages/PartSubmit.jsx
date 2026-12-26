import Ico from "../components/Icone/Ico";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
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
  { id: 1, label: "La pièce", Icone: Wrench },
  { id: 2, label: "Bon à savoir", Icone: ClipboardList },
  { id: 3, label: "Prix et disponibilité", Icone: Banknote },
  { id: 4, label: "Photos et aperçu", Icone: Camera },
];
const ETAPE_ERREUR = { title: 1, compat: 1, garantie: 2, retour: 2, etat: 2, priceEntry: 3, originCountry: 3, forfait: 3, delivery: 3, photos: 4 };

const PartSubmit = () => {
  const { token, user } = useAuth();
  const [refus, setRefus] = useState(null);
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
  const exemple = (k) => (EXEMPLES_PRIX_PIECE[priceCurrency]?.[k] != null ? `Ex : ${EXEMPLES_PRIX_PIECE[priceCurrency][k]}` : "");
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
    if (!title.trim()) e.title = "Titre requis";
    if (!(priceNum > 0)) e.priceEntry = "Prix requis";
    if (photos.length === 0) e.photos = "Au moins une photo est requise";
    if (saleMode === "import" && !originCountry) e.originCountry = "Pays d'origine requis pour une importation";
    if (shippingMode === "forfait" && forfaitEntry !== "" && !(forfaitNum >= 0)) e.forfait = "Forfait invalide";
    if (Number(deliveryDaysMax) < Number(deliveryDaysMin)) e.delivery = "Le délai maximum doit être ≥ au minimum";
    // Fiche complète — mêmes règles que le serveur (utils/fichePiece.js).
    const vehicule = compat.some((c) => c.marque.trim()) || compatibilityText.trim().length >= 3;
    if (!reference.trim() && !vehicule) e.compat = "Indiquez la référence (OEM / constructeur) ou au moins un véhicule compatible.";
    const g = Number(garantieMois);
    if (garantieMois === "" || !Number.isInteger(g) || g < 0 || g > 120) e.garantie = "Indiquez la garantie en mois (0 si sans garantie, 120 au plus).";
    if (retourAccepte == null) e.retour = "Précisez si vous acceptez le retour ou l'échange.";
    else if (retourAccepte) {
      const j = Number(retourJours);
      if (retourJours === "" || !Number.isInteger(j) || j < 1 || j > 90) e.retour = "Indiquez sous combien de jours le retour est accepté (1 à 90).";
    }
    if (condition !== "neuf" && etatTeste == null) e.etat = "Pièce d'occasion ou reconditionnée : précisez si elle a été testée et fonctionne.";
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
      success("Annonce pièce soumise !");
    } catch (err) {
      const r = refusPublication(err, user);
      if (r) { setRefus(r); error(r.message); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      error(err.message || "Erreur lors de la soumission.");
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className={styles.page}>
        <div className={styles.resultCard}>
          <div className={styles.resultIcon}>{result.status === "approved" ? "✅" : "⏳"}</div>
          <h2 className={styles.resultTitle}>{result.status === "approved" ? "Annonce publiée !" : "Annonce en cours de vérification"}</h2>
          <p className={styles.resultDesc}>
            {result.status === "approved"
              ? "Votre pièce est visible dans la rubrique Pièces détachées du catalogue."
              : "Votre annonce est enregistrée ; vous serez notifié(e) dès sa mise en ligne."}
          </p>
          <div className={styles.resultActions}>
            <button type="button" className={styles.primaryBtn} onClick={() => navigate("/vendor/dashboard")}>Aller à mon tableau de bord</button>
            <button type="button" className={styles.secondaryBtn} onClick={() => { setResult(null); setTitle(""); setReference(""); setPhotos([]); setEtape(1); }}>Publier une autre pièce</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1><Ico e="🔩" /> Publier une pièce détachée</h1>
        <p>Étape {etape} sur {ETAPES_PIECE.length} — {ETAPES_PIECE[etape - 1].label}</p>
      </div>

      <RefusPublication refus={refus} />
      {!refus && <AvertissementQuota secteur="pieces" />}

      <FriseEtapes etapes={ETAPES_PIECE} etape={etape} />

      <div key={etape}>
        {etape === 1 && (
          <>
            {businesses.length > 0 && (
              <div className={styles.card}>
                <h2 className={styles.cardTitle}>Entreprise</h2>
                <select className={styles.field} value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                  <option value="">— Compte personnel —</option>
                  {businesses.map((b) => <option key={b._id} value={b._id}>{b.name || b.companyName}</option>)}
                </select>
              </div>
            )}
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>La pièce</h2>
              <label className={styles.field}>
                <span>Titre de l'annonce *</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex : Plaquettes de frein avant Bosch — Golf 5/6" maxLength={160} />
              </label>
              {errors.title && <p className={styles.err}>{errors.title}</p>}
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>Catégorie *</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {PART_CATEGORIES.map((c) => <option key={c} value={c}>{PART_CATEGORY_ICONS[c] || "📦"} {PART_CATEGORY_LABELS[c] || c}</option>)}
                  </select>
                </label>
                <label className={styles.field}>
                  <span>État</span>
                  <select value={condition} onChange={(e) => setCondition(e.target.value)}>
                    {PART_CONDITIONS.map((c) => <option key={c} value={c}>{PART_CONDITION_LABELS[c]}</option>)}
                  </select>
                </label>
              </div>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>Référence (OEM / constructeur) *</span>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex : 1K0698151" maxLength={80} />
                </label>
                <label className={styles.field}>
                  <span>Véhicules compatibles *</span>
                  <input value={compatibilityText} onChange={(e) => setCompatibilityText(e.target.value)} placeholder="Ex : Golf 5 et 6, toutes motorisations" maxLength={500} />
                </label>
              </div>
              <p className={styles.hint} style={{ marginTop: 0 }}>* La référence OU au moins un véhicule compatible.</p>
              {errors.compat && <p className={styles.err}>{errors.compat}</p>}
              <button type="button" onClick={() => setDetails((v) => !v)} aria-expanded={details}
                style={{ background: "none", border: "none", padding: 0, marginTop: 12, cursor: "pointer", fontWeight: 700, color: "#0f1b3f", display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 8, minHeight: 44, textAlign: "left" }}>
                {details ? "▾" : "▸"} Plus de détails <span style={{ flexBasis: "100%", fontWeight: 400, color: "#6d7a95", fontSize: ".85rem" }}>(fabricant, poids, description, compatibilité détaillée — facultatif)</span>
              </button>
              {details && (
                <div style={{ marginTop: 10 }}>
                <div className={styles.grid2}>
                  <label className={styles.field}>
                    <span>Fabricant / marque de la pièce</span>
                    <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Ex : Bosch, Valeo, origine constructeur" maxLength={80} />
                  </label>
                  <label className={styles.field}>
                    <span>Poids (kg)</span>
                    <input type="number" min="0" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
                  </label>
                </div>
                <label className={styles.field}>
                  <span>Description</span>
                  <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={4000} placeholder="Caractéristiques, garantie, contenu du lot…" />
                </label>
                <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "14px 0 6px" }}>Compatibilité détaillée</h3>
                {compat.map((c, i) => (
                  <div key={i} className={styles.ligneRepetable}>
                    <label className={styles.field}><span>Marque</span><input value={c.marque} onChange={(e) => setCompatField(i, "marque", e.target.value)} placeholder="Volkswagen" /></label>
                    <label className={styles.field}><span>Modèle</span><input value={c.modele} onChange={(e) => setCompatField(i, "modele", e.target.value)} placeholder="Golf" /></label>
                    <label className={styles.field}><span>De</span><input type="number" min="1950" max="2100" value={c.anneeDebut} onChange={(e) => setCompatField(i, "anneeDebut", e.target.value)} placeholder="2004" /></label>
                    <label className={styles.field}><span>À</span><input type="number" min="1950" max="2100" value={c.anneeFin} onChange={(e) => setCompatField(i, "anneeFin", e.target.value)} placeholder="2012" /></label>
                    <button type="button" className={styles.secondaryBtn} onClick={() => setCompat((prev) => prev.filter((_, idx) => idx !== i))} disabled={compat.length === 1} aria-label="Retirer">✕</button>
                  </div>
                ))}
                <button type="button" className={styles.secondaryBtn} onClick={() => setCompat((prev) => [...prev, { marque: "", modele: "", anneeDebut: "", anneeFin: "" }])} disabled={compat.length >= 30}>
                  + Ajouter un véhicule compatible
                </button>
                </div>
              )}
            </div>
          </>
        )}
        {etape === 2 && (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>Bon à savoir pour l'acheteur *</h2>
            <p className={styles.hint} style={{ marginTop: 0 }}>Ces informations sont affichées à l'acheteur avant qu'il commande.</p>
            <label className={styles.field}>
              <span>Garantie (mois) * <small style={{ fontWeight: 400, color: "#6d7a95" }}>(0 = sans garantie)</small></span>
              <input id="piece-garantie" type="number" min="0" max="120" value={garantieMois} onChange={(e) => setGarantieMois(e.target.value)} placeholder="Ex : 12" />
            </label>
            {errors.garantie && <p className={styles.err}>{errors.garantie}</p>}

            <div role="radiogroup" aria-label="Retour ou échange" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, minHeight: 44 }}>
              <strong style={{ minWidth: 190, fontWeight: 500 }}>Retour ou échange *</strong>
              <label className={styles.checkboxRow}>
                <input type="radio" name="piece-retour" checked={retourAccepte === true} onChange={() => setRetourAccepte(true)} />
                Accepté
              </label>
              <label className={styles.checkboxRow}>
                <input type="radio" name="piece-retour" checked={retourAccepte === false} onChange={() => setRetourAccepte(false)} />
                Ni retour ni échange
              </label>
            </div>
            {retourAccepte === true && (
              <label className={styles.field}>
                <span>Délai de retour (jours après réception) *</span>
                <input id="piece-retour-jours" type="number" min="1" max="90" value={retourJours} onChange={(e) => setRetourJours(e.target.value)} placeholder="Ex : 14" />
              </label>
            )}
            {errors.retour && <p className={styles.err}>{errors.retour}</p>}

            {condition !== "neuf" && (
              <>
                <div role="radiogroup" aria-label="Pièce testée" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, minHeight: 44 }}>
                  <strong style={{ minWidth: 190, fontWeight: 500 }}>Pièce testée et fonctionnelle ? *</strong>
                  <label className={styles.checkboxRow}>
                    <input type="radio" name="piece-etat" checked={etatTeste === true} onChange={() => setEtatTeste(true)} />
                    Oui, testée
                  </label>
                  <label className={styles.checkboxRow}>
                    <input type="radio" name="piece-etat" checked={etatTeste === false} onChange={() => setEtatTeste(false)} />
                    Non testée
                  </label>
                </div>
                <label className={styles.field}>
                  <span>Remarque sur l'état <small style={{ fontWeight: 400, color: "#6d7a95" }}>(facultatif)</small></span>
                  <input id="piece-etat-remarque" value={etatRemarque} onChange={(e) => setEtatRemarque(e.target.value)} placeholder="Ex : légères rayures, aucun choc" maxLength={200} />
                </label>
                {errors.etat && <p className={styles.err}>{errors.etat}</p>}
              </>
            )}
          </div>
        )}
        {etape === 3 && (
          <>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>Prix et stock</h2>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>Prix unitaire *</span>
                  <div className={styles.inputAffix}>
                    <input id="piece-prix" type="number" min="0" value={priceEntry} onChange={(e) => setPriceEntry(e.target.value)} placeholder={exemple("prix")} />
                    <span aria-label="Devise de la pièce" style={{ alignSelf: "center", padding: "0 10px", fontWeight: 600 }}>{priceCurrency}</span>
                  </div>
                </label>
                <label className={styles.field}>
                  <span>Stock disponible <small style={{ fontWeight: 400, color: "#6d7a95" }}>(vide = sur commande)</small></span>
                  <input type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Ex : 12" />
                </label>
              </div>
              {/* Seuil d'alerte — n'a de sens qu'avec un stock suivi : sur une pièce
                  « sur commande », il n'y a rien à surveiller. */}
              {stock !== "" && (
                <label className={styles.field}>
                  <span>
                    M'alerter quand le stock descend à{" "}
                    <small style={{ fontWeight: 400, color: "#6d7a95" }}>(vide = pas d'alerte · inclus dans l'Espace Pro)</small>
                  </span>
                  <input type="number" min="0" value={seuilStockBas}
                    onChange={(e) => setSeuilStockBas(e.target.value)} placeholder="Ex : 3" />
                </label>
              )}
              {errors.priceEntry && <p className={styles.err}>{errors.priceEntry}</p>}
              <p className={styles.hint}>Tous vos prix sont en {priceCurrency}, la devise de votre pays.</p>
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>En stock ou importée ?</h2>
              <div className={styles.grid2}>
                {Object.entries(PART_SALE_MODE_LABELS).map(([mode, label]) => (
                  <button key={mode} type="button" className={`${styles.adTypeCard} ${saleMode === mode ? styles.adTypeActive : ""}`} onClick={() => setSaleMode(mode)}>
                    <div className={styles.adTypeIcon}>{mode === "direct" ? "📦" : "🌍"}</div>
                    <h3>{label}</h3>
                    <p>{mode === "direct" ? "Vous l'avez : expédiée dès confirmation." : "Vous la commandez à l'étranger : délai, origine et frais annoncés au client."}</p>
                  </button>
                ))}
              </div>
              {saleMode === "import" && (
                <>
                  <div className={styles.grid2} style={{ marginTop: 12 }}>
                    <label className={styles.field}>
                      <span>Pays d'origine *</span>
                      <select value={originCountry} onChange={(e) => setOriginCountry(e.target.value)}>
                        <option value="">— Sélectionner —</option>
                        {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span>Délai annoncé (jours)</span>
                      <input type="number" min="1" max="120" value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} />
                    </label>
                  </div>
                  {errors.originCountry && <p className={styles.err}>{errors.originCountry}</p>}
                  <div className={styles.grid2}>
                    <label className={styles.field}>
                      <span>Frais d'importation par commande ({priceCurrency})</span>
                      <input type="number" min="0" value={importFeesEntry} onChange={(e) => setImportFeesEntry(e.target.value)} placeholder="Transport + douane" />
                    </label>
                    <label className={styles.field}>
                      <span>Acompte à la confirmation (%)</span>
                      <input type="number" min="0" max="100" value={depositPercent} onChange={(e) => setDepositPercent(e.target.value)} />
                    </label>
                  </div>
                  <label className={styles.switchLabel}>
                    <input type="checkbox" className={styles.switchInput} checked={customsIncluded} onChange={(e) => setCustomsIncluded(e.target.checked)} />
                    <span className={styles.switchSlider} />
                    Droits de douane inclus dans les frais d'importation
                  </label>
                </>
              )}
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>Livraison</h2>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>Frais de livraison</span>
                  <select value={shippingMode} onChange={(e) => setShippingMode(e.target.value)}>
                    {PART_SHIPPING_MODES.map((m) => <option key={m} value={m}>{PART_SHIPPING_MODE_LABELS[m]}</option>)}
                  </select>
                </label>
                {shippingMode === "forfait" && (
                  <label className={styles.field}>
                    <span>Montant du forfait ({priceCurrency})</span>
                    <input type="number" min="0" value={forfaitEntry} onChange={(e) => setForfaitEntry(e.target.value)} placeholder="0 = offerte" />
                  </label>
                )}
                {shippingMode === "distance" && (
                  <p className={styles.hint} style={{ alignSelf: "end" }}>Barème au kilomètre du pays, entre votre ville et l'adresse du client.</p>
                )}
              </div>
              {errors.forfait && <p className={styles.err}>{errors.forfait}</p>}
              <label className={styles.field}>
                <span>Ville d'expédition</span>
                <input value={ville} onChange={(e) => setVille(e.target.value)} placeholder="Ex : Casablanca" />
              </label>
              <button type="button" onClick={() => setAvance((v) => !v)} aria-expanded={avance}
                style={{ background: "none", border: "none", padding: 0, marginTop: 4, cursor: "pointer", fontWeight: 700, color: "#0f1b3f", display: "flex", alignItems: "center", gap: 8, minHeight: 44 }}>
                {avance ? "▾" : "▸"} Options de livraison <span style={{ fontWeight: 400, color: "#6d7a95", fontSize: ".85rem" }}>(délais, quantité minimale, pays desservis, zones, adresse)</span>
              </button>
              {avance && (
                <div style={{ marginTop: 10 }}>
                                <div className={styles.grid2}>
                  {shippingMode === "forfait" && (
                    <label className={styles.field}>
                      <span>Livraison offerte à partir de ({priceCurrency})</span>
                      <input type="number" min="0" value={freeAboveEntry} onChange={(e) => setFreeAboveEntry(e.target.value)} />
                    </label>
                  )}
                  <label className={styles.field}>
                    <span>Quantité minimale par commande (max. {MAX_PART_QUANTITY})</span>
                    <input type="number" min="1" max={MAX_PART_QUANTITY} value={minOrderQty} onChange={(e) => setMinOrderQty(e.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span>Délai de livraison minimum (jours)</span>
                    <input type="number" min="0" max="120" value={deliveryDaysMin} onChange={(e) => setDeliveryDaysMin(e.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span>Délai de livraison maximum (jours)</span>
                    <input type="number" min="0" max="120" value={deliveryDaysMax} onChange={(e) => setDeliveryDaysMax(e.target.value)} />
                  </label>
                </div>
                {errors.delivery && <p className={styles.err}>{errors.delivery}</p>}
                <label className={styles.field}>
                  <span>Autres pays desservis (votre pays l'est toujours)</span>
                  <select multiple value={shipCountries} onChange={(e) => setShipCountries([...e.target.selectedOptions].map((o) => o.value))} style={{ minHeight: 96 }}>
                    {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                  </select>
                </label>
                <h3 style={{ fontSize: ".9rem", color: "#0f1b3f", margin: "18px 0 6px" }}>
                  Zones tarifaires de livraison{" "}
                  <small style={{ fontWeight: 400, color: "#6d7a95" }}>(inclus dans l'Espace Pro)</small>
                </h3>
                <p style={{ fontSize: ".82rem", color: "#6d7a95", margin: "0 0 10px" }}>
                  Sans zone, un seul forfait s'applique à tous les pays desservis : livrer
                  dans votre ville coûte au client le même prix qu'à l'autre bout du
                  corridor. Une zone l'emporte sur le forfait unique pour les pays qu'elle
                  couvre ; un pays qui n'est dans aucune zone garde le forfait unique.
                </p>
                {zones.map((z, i) => (
                  <div key={i} className={styles.ligneRepetable}>
                    <label className={styles.field}>
                      <span>Pays de la zone</span>
                      <select multiple value={z.countries}
                        onChange={(e) => setZoneField(i, "countries", [...e.target.selectedOptions].map((o) => o.value))}
                        style={{ minHeight: 80 }}>
                        {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span>Forfait ({priceCurrency})</span>
                      <input type="number" min="0" value={z.forfaitEntry} onChange={(e) => setZoneField(i, "forfaitEntry", e.target.value)} placeholder={exemple("zone")} />
                    </label>
                    <label className={styles.field}>
                      <span>Offerte dès ({priceCurrency})</span>
                      <input type="number" min="0" value={z.freeAboveEntry} onChange={(e) => setZoneField(i, "freeAboveEntry", e.target.value)} placeholder="Facultatif" />
                    </label>
                    <label className={styles.field}>
                      <span>Délai min.</span>
                      <input type="number" min="0" max="120" value={z.deliveryDaysMin} onChange={(e) => setZoneField(i, "deliveryDaysMin", e.target.value)} placeholder="j" />
                    </label>
                    <label className={styles.field}>
                      <span>Délai max.</span>
                      <input type="number" min="0" max="120" value={z.deliveryDaysMax} onChange={(e) => setZoneField(i, "deliveryDaysMax", e.target.value)} placeholder="j" />
                    </label>
                    <button type="button" className={styles.secondaryBtn} onClick={() => setZones((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Retirer la zone">✕</button>
                  </div>
                ))}
                <button type="button" className={styles.secondaryBtn}
                  onClick={() => setZones((prev) => [...prev, { countries: [], forfaitEntry: "", freeAboveEntry: "", deliveryDaysMin: "", deliveryDaysMax: "" }])}
                  disabled={zones.length >= 8}>
                  + Ajouter une zone de livraison
                </button>
                <label className={styles.field} style={{ marginTop: 14 }}>
                  <span>Adresse d'expédition</span>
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
              <h2 className={styles.cardTitle}>Photos de la pièce *</h2>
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
                    <span className={styles.dropTitle}>Ajouter</span>
                  </label>
                )}
              </div>
              {errors.photos && <p className={styles.err}>{errors.photos}</p>}
            </div>
            <div className={styles.card}>
              <h2 className={styles.cardTitle}>Aperçu de votre annonce</h2>
              <ul className={styles.hint} style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
                <li><strong>{title.trim() || "Sans titre"}</strong> — {PART_CATEGORY_LABELS[category] || category} · {PART_CONDITION_LABELS[condition]}</li>
                <li>{priceNum > 0 ? `${priceNum} ${priceCurrency}` : "Prix à renseigner"} · {stock === "" ? "sur commande" : `${stock} en stock`}{saleMode === "import" ? " · importée" : ""}</li>
                <li>{[reference.trim() && `Réf. ${reference.trim()}`, compatibilityText.trim()].filter(Boolean).join(" · ") || "Compatibilité à renseigner"}</li>
                <li>Garantie : {garantieMois === "" ? "—" : Number(garantieMois) === 0 ? "sans garantie" : `${garantieMois} mois`} · {retourAccepte == null ? "retour à préciser" : retourAccepte ? `retour sous ${retourJours || "—"} jours` : "ni retour ni échange"}</li>
                <li>Livraison : {PART_SHIPPING_MODE_LABELS[shippingMode]}{shippingMode === "forfait" && forfaitNum != null ? ` (${forfaitNum} ${priceCurrency})` : ""}{ville.trim() ? ` · depuis ${ville.trim()}` : ""}</li>
              </ul>
            </div>
          </>
        )}
      </div>

      <NavEtapes etape={etape} total={ETAPES_PIECE.length} onPrecedent={precedent} onSuivant={suivant}
        onPublier={handleSubmit} envoi={submitting} libellePublier="Publier la pièce"
        retour={<Link to="/vendor/dashboard" className={styles.prevBtn}>← Retour</Link>} />
    </div>
  );
};

export default PartSubmit;
