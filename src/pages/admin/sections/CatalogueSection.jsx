// Extrait d'AdminPanel.jsx (découpe par onglet, 2026-09-12) — logique inchangée.
import Ico from "../../../components/Icone/Ico";
import { useEffect, useState } from "react";
import { useCurrency } from "../../../context/CurrencyContext";
import { convertirSaisie, deviseDeSaisie, montantDeSaisie } from "../../../utils/saisieDevise";
import styles from "../../AdminPanel.module.css";
import { COUNTRIES_ALL, CURRENCIES as IE_CURRENCIES, getCountryFlag } from "../../../data/autocomplete";
import { MOIS_LONGS, BoutonActualiser, statutReferentielCfg } from "../shared.jsx";
import { AlertTriangle, CalendarDays, Car, CheckCircle2, ClipboardList, Globe, Hourglass, Landmark, MessageCircle, Pencil, Plus, Snowflake, Sparkles, Trash2, Trophy, UserRound, XCircle, Zap, Clock, Eye, FilePen, Shuffle } from "lucide-react";
import { annonceEnUSD, deviseDesPrix, montantEnUSD } from "../../../utils/prixAnnonce";
import ModaleTransfert from "./ModaleTransfert.jsx";

// ═══════════════════════════════════════════════════════════════════════════════
// CATALOGUE SECTION — Annonces & Validations (combiné)
// ═══════════════════════════════════════════════════════════════════════════════
export function CatalogueSection({ vehicles, vehiclesTotal, loadMoreVehicles, headers, onRefresh, showToast, setConfirm, rejectModal, setRejectModal, rejectReason, setRejectReason, updateVehicleStatus, deleteVehicle }) {
  const { COUNTRIES_CONFIG, fmtUSD, fmtPinned, CURRENCIES, rateFromUSD } = useCurrency();
  // Montant d'une annonce (dans sa devise depuis le 2026-12-03) → pivot USD.
  const enUSD = (v, m) => montantEnUSD(v, m, rateFromUSD);
  // 19/12/2026 : la sous-rubrique « Chauffeurs » a quitté Véhicules (écran
  // Chauffeurs unique). Un ancien lien `?sub=drivers` retombe sur « En attente ».
  const [subTab,         setSubTab]         = useState(() => { const sub = new URLSearchParams(window.location.search).get("sub"); return sub && sub !== "drivers" ? sub : "pending"; });
  const [vehSearch,      setVehSearch]      = useState("");
  const [vehPage,        setVehPage]        = useState(1);
  // Filtres pays/ville/type — purement côté client (comme vehSearch), le
  // backend GET /api/vehicles supporte déjà country/ville/type mais l'admin
  // charge tout le lot (vehiclesLimit) et filtrait jusqu'ici seulement par
  // statut/texte, rendant la gestion difficile sur un volume important.
  const [vehCountryFilter, setVehCountryFilter] = useState("");
  const [vehVilleFilter,   setVehVilleFilter]   = useState("");
  const [vehTypeFilter,    setVehTypeFilter]    = useState("");
  const [previewVehicle, setPreviewVehicle] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewImgIdx,  setPreviewImgIdx]  = useState(0);
  const [editVehicle,  setEditVehicle]  = useState(null); // véhicule brut en édition admin
  const [editForm,     setEditForm]     = useState(null);
  const [editPhotos,   setEditPhotos]   = useState([]);
  // Devise de saisie du prix à l'édition — même principe que VendorSubmit.jsx/
  // VendorDashboard.jsx (partenaire) : l'admin pouvait jusqu'ici seulement
  // modifier un prix déjà supposé en USD, sans jamais pouvoir raisonner dans
  // la devise locale du partenaire (bug/lacune réelle trouvée en audit).
  const [editPriceCurrency,    setEditPriceCurrency]    = useState("USD");
  const [editPriceEntryPerDay, setEditPriceEntryPerDay] = useState("");
  const [editPriceEntryForSale, setEditPriceEntryForSale] = useState("");
  // Bug réel corrigé (audit) : la caution était étiquetée "USD" ici aussi mais
  // n'avait aucune conversion (même bug que VendorSubmit.jsx/VendorDashboard.jsx).
  const [editCautionEntry, setEditCautionEntry] = useState("");
  // Tarifs semaine / mois facultatifs des loueurs (2026-09-17) : même saisie
  // que dans la modale partenaire (VendorDashboard), sinon l'admin ne pouvait
  // ni les voir ni les corriger.
  const [editWeekEntry,  setEditWeekEntry]  = useState("");
  const [editMonthEntry, setEditMonthEntry] = useState("");
  const [editLoading,  setEditLoading]  = useState(false);
  const [editSaving,   setEditSaving]   = useState(false);
  const [exportMode, setExportMode] = useState(false);
  const [exportForm, setExportForm] = useState({ price: "", currency: "XOF", availableIn: [], sourceCity: "" });
  const [exportAvailText, setExportAvailText] = useState("");
  const [exportSaving, setExportSaving] = useState(false);
  // Tarification saisonnière (Vehicle.seasonalRates) — même endpoint et même
  // format que VendorDashboard.jsx (le partenaire peut aussi l'éditer), admin
  // pouvant intervenir en plus (ex. correction directe sans passer par le partenaire).
  const [seasonalModal,    setSeasonalModal]    = useState(null);
  const [seasonalRules,    setSeasonalRules]    = useState([]);
  const [seasonalCurrency, setSeasonalCurrency] = useState("USD");
  const [seasonalSaving,   setSeasonalSaving]   = useState(false);
  const emptySeasonalRule = () => ({ label: "Haute saison", startMonth: 6, startDay: 15, endMonth: 9, endDay: 5, price: "", active: true });
  const openSeasonalModal = (vehicle) => {
    // Tarifs dans la devise de l'annonce (2026-12-03) → pivot USD du formulaire.
    const existing = Array.isArray(vehicle.seasonalRates) ? annonceEnUSD(vehicle, rateFromUSD).seasonalRates : [];
    const devise = deviseDeSaisie({ deviseSaisie: existing[0]?.priceEntryCurrency || vehicle.priceEntryCurrency, deviseAnnonce: vehicle.currency, pays: vehicle.country, COUNTRIES_CONFIG });
    setSeasonalCurrency(devise);
    setSeasonalRules(existing.map((r) => ({
      label: r.label || "",
      startMonth: r.startMonth || 6, startDay: r.startDay || 15,
      endMonth:   r.endMonth   || 9, endDay:   r.endDay   || 5,
      price:  montantDeSaisie({ saisi: r.pricePerDayEntered, usd: r.pricePerDay, deviseSaisie: r.priceEntryCurrency, devise, rateFromUSD }),
      active: r.active !== false,
    })));
    setSeasonalModal(vehicle);
  };
  const addSeasonalRule    = () => setSeasonalRules((rules) => [...rules, emptySeasonalRule()]);
  const removeSeasonalRule = (i) => setSeasonalRules((rules) => rules.filter((_, idx) => idx !== i));
  const updateSeasonalRule = (i, patch) => setSeasonalRules((rules) => rules.map((r, idx) => idx === i ? { ...r, ...patch } : r));
  const handleSaveSeasonal = async () => {
    if (!seasonalModal) return;
    const vid = seasonalModal._id || seasonalModal.id;
    setSeasonalSaving(true);
    try {
      const rules = seasonalRules.map((r) => {
        const entered = Number(r.price) || 0;
        const usd = seasonalCurrency === "USD" ? entered : Math.round((entered / rateFromUSD(seasonalCurrency)) * 100) / 100;
        return {
          label: r.label,
          startMonth: Number(r.startMonth), startDay: Number(r.startDay),
          endMonth: Number(r.endMonth), endDay: Number(r.endDay),
          pricePerDay: usd,
          pricePerDayEntered: entered,
          priceEntryCurrency: seasonalCurrency,
          active: r.active,
        };
      });
      const r = await fetch(`/api/vehicles/${vid}/seasonal-rates`, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ rules }),
      });
      const d = await r.json();
      if (r.ok) { showToast(rules.length > 0 ? "Tarifs saisonniers enregistrés." : "Tarifs saisonniers supprimés.", "success"); setSeasonalModal(null); onRefresh(); }
      else showToast(d.message || "Erreur.", "error");
    } catch { showToast("Erreur réseau.", "error"); }
    finally { setSeasonalSaving(false); }
  };

  const [thumbBackfilling, setThumbBackfilling] = useState(false);
  const [descBackfilling, setDescBackfilling] = useState(false);
  const PAGE = 12;

  // Suppression par sélection des annonces véhicules —
  // vidé au changement de sous-onglet/page pour ne jamais supprimer une
  // annonce hors du filtre actuellement affiché à l'écran.
  const [selectedVehicleIds, setSelectedVehicleIds] = useState(new Set());

  // La sélection multiple n'était vidée qu'après une suppression réussie. Un
  // admin qui cochait « tout sélectionner » sur les annonces en attente puis
  // changeait de sous-onglet, de recherche, de filtre ou de page gardait sa
  // sélection active : la barre affichait toujours « Supprimer 20 annonces »,
  // et la confirmation ne dit pas LESQUELLES — il supprimait des annonces
  // qu'il ne voyait plus à l'écran. On repart d'une sélection vide dès que la
  // liste affichée change.
  useEffect(() => { setSelectedVehicleIds(new Set()); }, [subTab, vehSearch, vehPage, vehCountryFilter, vehVilleFilter, vehTypeFilter]);
  const [bulkDeleting,       setBulkDeleting]        = useState(false);
  const toggleVehicleSelect = (id) => setSelectedVehicleIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const handleBulkDeleteVehicles = async () => {
    if (selectedVehicleIds.size === 0) return;
    if (!confirm(`Supprimer définitivement ${selectedVehicleIds.size} annonce(s) sélectionnée(s) ?`)) return;
    setBulkDeleting(true);
    try {
      const r = await fetch("/api/vehicles/bulk-delete", {
        method: "POST", headers, body: JSON.stringify({ ids: [...selectedVehicleIds] }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { showToast(d.message || "Annonces supprimées."); setSelectedVehicleIds(new Set()); onRefresh(); }
      else showToast(d.message || "Erreur lors de la suppression.", "error");
    } catch { showToast("Erreur réseau.", "error"); }
    setBulkDeleting(false);
  };

  // Transfert d'annonce vers un autre compte / ville / pays : ModaleTransfert.jsx
  // (partagée avec l'écran Chauffeurs).
  const [transfert, setTransfert] = useState(null);
  const openTransfer = (type, id, label, country, ville) => setTransfert({ type, id, label, country, ville });

  // ── Édition complète d'une annonce véhicule (admin) — même principe que
  // VendorDashboard.handleOpenEdit côté partenaire : getMyVehicles/getVehicles
  // (listes) ne renvoient qu'une image par véhicule (voir limitVehicleImages),
  // il faut recharger le véhicule en entier (getVehicleById, jamais tronqué).
  // Bug réel corrigé (audit) : pour une image chargée depuis une URL externe
  // (ex. Wikimedia, ImageKit — cas de `images[0]` déjà existant en édition,
  // pas seulement un nouvel upload en data URI), `img.onload` dessinait sur un
  // <canvas> puis appelait toDataURL() sans jamais définir `img.crossOrigin` —
  // le canvas devient "tainted" et toDataURL() lève une SecurityError
  // SYNCHRONE dans le handler onload. Cette exception n'était jamais catchée
  // et la Promise (resolve-only, pas de reject) ne se réglait alors JAMAIS :
  // tout appelant `await`-ant cette fonction restait bloqué indéfiniment
  // (ex. handleSaveEditVehicle → bouton "Envoi…" figé pour toujours).
  const compressImageAdmin = (dataUrl, maxDim, quality) =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width  = Math.round(img.width  * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        } catch {
          // Canvas tainted (hôte sans CORS) ou toute autre erreur de rendu —
          // on retombe sur l'URL/donnée d'origine plutôt que de bloquer
          // indéfiniment l'appelant.
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  const readFileAdmin = (file) =>
    new Promise((resolve) => {
      if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) return resolve(null);
      const reader = new FileReader();
      reader.onload = async (e) => resolve(await compressImageAdmin(e.target.result, 1600, 0.78));
      reader.readAsDataURL(file);
    });
  const addEditPhotosAdmin = async (files) => {
    const remaining = 6 - editPhotos.length;
    if (remaining <= 0) return;
    const results = await Promise.all(Array.from(files).slice(0, remaining).map(readFileAdmin));
    const valid = results.filter(Boolean).map((preview) => ({ id: `${Date.now()}-${Math.random()}`, preview }));
    setEditPhotos((prev) => [...prev, ...valid]);
  };
  const removeEditPhotoAdmin = (id) => setEditPhotos((prev) => prev.filter((p) => p.id !== id));

  const openEditVehicle = async (vid) => {
    setEditLoading(true);
    setEditVehicle({ _id: vid });
    setExportMode(false);
    setExportForm({ price: "", currency: "XOF", availableIn: [], sourceCity: "" });
    try {
      const r = await fetch(`/api/vehicles/${vid}`, { headers });
      const d = await r.json();
      if (!r.ok) throw new Error();
      // Montants de l'annonce dans sa devise (2026-12-03) → pivot USD : le
      // formulaire travaille en USD + montant saisi ; le serveur ramène tout
      // dans la devise de l'annonce (le montant saisi fait foi).
      const v = annonceEnUSD(d.vehicle, rateFromUSD);
      setEditVehicle(d.vehicle);
      // Si un montant exact a déjà été saisi (voir Vehicle.js pricePerDayEntered/
      // cautionEntered), le réafficher tel quel avec sa devise d'origine plutôt
      // que de retomber sur le prix USD stocké (arrondi) affiché comme si
      // c'était de l'USD (même correctif que VendorDashboard.jsx).
      // Devise d'ouverture : celle de la saisie, sinon de l'annonce, de son
      // pays, ou le dirham — jamais l'USD par défaut (voir utils/saisieDevise.js).
      const devise = deviseDeSaisie({ deviseSaisie: v.priceEntryCurrency, deviseAnnonce: v.currency, pays: v.country, COUNTRIES_CONFIG });
      const ouvrir = (saisi, usd) => montantDeSaisie({ saisi, usd, deviseSaisie: v.priceEntryCurrency, devise, rateFromUSD });
      setEditPriceCurrency(devise);
      setEditPriceEntryPerDay(ouvrir(v.pricePerDayEntered, v.pricePerDay));
      setEditPriceEntryForSale(ouvrir(v.priceForSaleEntered, v.priceForSale));
      setEditCautionEntry(ouvrir(v.cautionEntered, v.caution));
      setEditWeekEntry(ouvrir(v.pricePerWeekEntered, v.pricePerWeek));
      setEditMonthEntry(ouvrir(v.pricePerMonthEntered, v.pricePerMonth));
      setEditForm({
        type: v.type || "location",
        title: v.title || "", marque: v.marque || "", modele: v.modele || "",
        annee: v.annee || new Date().getFullYear(), etat: v.etat || "Bon état",
        vehicleType: v.vehicleType || "SUV", couleur: v.couleur || "",
        carburant: v.carburant || "Essence", transmission: v.transmission || "Automatique",
        nombrePlaces: v.nombrePlaces || 5, nombrePortes: v.nombrePortes || 5,
        kilometrage: v.kilometrage || "", climatisation: !!v.climatisation,
        rentalDurationType: v.rentalDurationType || "les_deux",
        pricePerDay: v.pricePerDay || "", priceForSale: v.priceForSale || "",
        caution: v.caution || "", pricePerWeek: v.pricePerWeek || "", pricePerMonth: v.pricePerMonth || "", country: v.country || "",
        ville: v.ville || "", adresse: v.adresse || "", description: v.description || "",
        contactNom: v.contactNom || "", contactTel: v.contactTel || "",
        currency: v.currency || "", // "" = automatique (devise du visiteur)
        ageMin: v.ageMin || "", dureeMinLocation: v.dureeMinLocation || 1, instantBook: !!v.instantBook, permisRequis: v.permisRequis !== false,
        assuranceOptionnelle: !!v.assuranceOptionnelle, withDriver: !!v.withDriver,
        available: v.available !== false,
      });
      setEditPhotos((v.images || []).map((preview, i) => ({ id: `existing-${i}`, preview })));
    } catch { showToast("Impossible de charger l'annonce", "error"); setEditVehicle(null); }
    setEditLoading(false);
  };

  // Même logique que VendorDashboard.jsx/VendorSubmit.jsx (partenaire) : le
  // champ affiché reste dans la devise choisie, editForm.pricePerDay/
  // priceForSale reçoit toujours la valeur CONVERTIE en USD (jamais la valeur
  // brute tapée) — c'est ce dernier qui part au serveur, le schéma Vehicle
  // n'ayant qu'un seul champ de prix, toujours en USD.
  const handleEditPriceEntryChange = (field, raw) => {
    if (field === "pricePerDay") setEditPriceEntryPerDay(raw);
    else if (field === "priceForSale") setEditPriceEntryForSale(raw);
    else if (field === "pricePerWeek") setEditWeekEntry(raw);
    else if (field === "pricePerMonth") setEditMonthEntry(raw);
    else setEditCautionEntry(raw);
    if (raw === "" || isNaN(Number(raw))) { setEditForm((p) => ({ ...p, [field]: "" })); return; }
    const num = Number(raw);
    const usd = editPriceCurrency === "USD" ? num : Math.round((num / rateFromUSD(editPriceCurrency)) * 100) / 100;
    setEditForm((p) => ({ ...p, [field]: usd }));
  };

  // Changer la devise CONVERTIT les montants affichés ; les prix en USD
  // (editForm) ne bougent pas — voir utils/saisieDevise.js (bug du 2026-12-02 :
  // le nombre était réinterprété, 19 000 USD devenaient 19 000 MAD).
  const handleEditPriceCurrencyChange = (code) => {
    const conv = (saisie) => convertirSaisie(saisie, editPriceCurrency, code, rateFromUSD);
    setEditPriceEntryPerDay(conv);
    setEditPriceEntryForSale(conv);
    setEditCautionEntry(conv);
    setEditWeekEntry(conv);
    setEditMonthEntry(conv);
    setEditPriceCurrency(code);
  };

  const handleSaveEditVehicle = async () => {
    if (!editVehicle || !editForm) return;
    if (editPhotos.length === 0) { showToast("Ajoutez au moins une photo", "error"); return; }
    setEditSaving(true);
    try {
      const images = editPhotos.map((p) => p.preview);
      const patch = {
        type: editForm.type, title: editForm.title, marque: editForm.marque, modele: editForm.modele,
        annee: Number(editForm.annee) || undefined, etat: editForm.etat, vehicleType: editForm.vehicleType,
        couleur: editForm.couleur, carburant: editForm.carburant, transmission: editForm.transmission,
        nombrePlaces: Number(editForm.nombrePlaces) || undefined, nombrePortes: Number(editForm.nombrePortes) || undefined,
        kilometrage: Number(editForm.kilometrage) || 0, climatisation: editForm.climatisation,
        rentalDurationType: editForm.rentalDurationType, caution: Number(editForm.caution) || 0,
        description: editForm.description, country: editForm.country || null,
        ville: editForm.ville, adresse: editForm.adresse, ageMin: Number(editForm.ageMin) || 0,
        dureeMinLocation: Math.max(1, Number(editForm.dureeMinLocation) || 1),
        instantBook: !!editForm.instantBook,
        contactNom: editForm.contactNom, contactTel: editForm.contactTel,
        currency: editForm.currency || null,
        permisRequis: editForm.permisRequis, assuranceOptionnelle: editForm.assuranceOptionnelle,
        withDriver: editForm.withDriver, available: editForm.available, images,
      };
      // Montant exact tel que tapé (évite la perte de précision de l'aller-
      // retour de conversion via l'USD stocké — voir Vehicle.js
      // pricePerDayEntered/cautionEntered ; même correctif que
      // VendorDashboard.jsx, manquant ici jusqu'ici — bug réel trouvé en audit).
      if (editForm.type === "vente") {
        patch.priceForSale = Number(editForm.priceForSale) || 0;
        patch.priceForSaleEntered = editPriceEntryForSale !== "" && !isNaN(Number(editPriceEntryForSale)) ? Number(editPriceEntryForSale) : null;
      } else {
        patch.pricePerDay = Number(editForm.pricePerDay) || 0;
        patch.pricePerDayEntered = editPriceEntryPerDay !== "" && !isNaN(Number(editPriceEntryPerDay)) ? Number(editPriceEntryPerDay) : null;
      }
      patch.cautionEntered = editCautionEntry !== "" && !isNaN(Number(editCautionEntry)) ? Number(editCautionEntry) : null;
      if (editForm.type !== "vente") {
        patch.pricePerWeek         = editForm.pricePerWeek !== "" ? Number(editForm.pricePerWeek) || null : null;
        patch.pricePerWeekEntered  = editWeekEntry !== "" && !isNaN(Number(editWeekEntry)) ? Number(editWeekEntry) : null;
        patch.pricePerMonth        = editForm.pricePerMonth !== "" ? Number(editForm.pricePerMonth) || null : null;
        patch.pricePerMonthEntered = editMonthEntry !== "" && !isNaN(Number(editMonthEntry)) ? Number(editMonthEntry) : null;
      }
      patch.priceEntryCurrency = editPriceCurrency;
      if (images[0]) patch.thumbnail = await compressImageAdmin(images[0], 480, 0.6);

      const r = await fetch(`/api/vehicles/${editVehicle._id}`, { method: "PATCH", headers, body: JSON.stringify(patch) });
      const d = await r.json().catch(() => null);
      if (r.ok) {
        showToast("Annonce mise à jour");
        setEditVehicle(null); setEditForm(null); setEditPhotos([]);
        onRefresh();
      } else showToast(d?.message || "Erreur mise à jour", "error");
    } catch { showToast("Erreur réseau", "error"); }
    setEditSaving(false);
  };

  const addExportAvail = () => {
    const c = exportAvailText.trim();
    if (c && !exportForm.availableIn.includes(c)) setExportForm((p) => ({ ...p, availableIn: [...p.availableIn, c] }));
    setExportAvailText("");
  };

  const handleConvertToExport = async () => {
    if (!editVehicle) return;
    if (!exportForm.price || Number(exportForm.price) <= 0) { showToast("Indiquez un prix d'export", "error"); return; }
    if (exportForm.availableIn.length === 0) { showToast("Indiquez au moins un pays de destination", "error"); return; }
    setExportSaving(true);
    try {
      const r = await fetch(`/api/vehicles/${editVehicle._id}/convert-to-export`, {
        method: "POST", headers,
        body: JSON.stringify({
          price: Number(exportForm.price), currency: exportForm.currency,
          availableIn: exportForm.availableIn, sourceCity: exportForm.sourceCity,
        }),
      });
      const d = await r.json().catch(() => null);
      if (r.ok) {
        showToast("Annonce transformée en export.");
        setEditVehicle(null); setEditForm(null); setEditPhotos([]); setExportMode(false);
        onRefresh();
      } else showToast(d?.message || "Erreur lors de la conversion", "error");
    } catch { showToast("Erreur réseau", "error"); }
    setExportSaving(false);
  };

  const openPreview = async (vid) => {
    setPreviewLoading(true);
    setPreviewVehicle(null);
    setPreviewImgIdx(0);
    try {
      const r = await fetch(`/api/vehicles/${vid}`, { headers });
      const d = await r.json();
      if (r.ok) setPreviewVehicle(d.vehicle);
      else showToast("Impossible de charger l'annonce", "error");
    } catch { showToast("Erreur réseau", "error"); }
    setPreviewLoading(false);
  };

  // Une annonce pré-approuvée paraîtra d'elle-même : c'est la seule catégorie
  // où l'INACTION de l'administrateur a une conséquence publique. Elle mérite
  // donc son propre onglet, et pas d'être noyée dans « En attente ».
  const estProgrammee = (v) => v.status === "pending" && v.publicationPlanifieeA && !v.publicationBloqueeA;

  const bloquerPublication = async (vid, nom) => {
    const motif = window.prompt(`Bloquer la publication de « ${nom} » — motif (visible par le partenaire) :`);
    if (!motif) return;
    try {
      const r = await fetch(`/api/vehicles/${vid}/publication`, {
        method: "PATCH", headers, body: JSON.stringify({ bloquer: true, motif }),
      });
      const d = await r.json();
      if (!r.ok) return showToast(d.message || "Blocage impossible", "error");
      showToast("Publication bloquée.", "success");
      onRefresh?.();
    } catch { showToast("Blocage impossible", "error"); }
  };

  const filtered = vehicles.filter((v) => {
    if (subTab === "scheduled") return estProgrammee(v);
    if (subTab === "pending")   return v.status === "pending";
    if (subTab === "approved")  return v.status === "approved";
    if (subTab === "rejected")  return v.status === "rejected";
    return true;
  }).filter((v) => {
    if (!vehSearch) return true;
    const q = vehSearch.toLowerCase();
    return [v.title, v.name, v.marque, v.modele].some((f) => f?.toLowerCase().includes(q));
  }).filter((v) => !vehCountryFilter || v.country === vehCountryFilter)
    .filter((v) => !vehVilleFilter || v.ville === vehVilleFilter)
    .filter((v) => !vehTypeFilter || v.type === vehTypeFilter);

  // Villes distinctes présentes dans le lot actuellement chargé — `ville` est
  // du texte libre côté modèle (pas d'enum), donc pas de liste fixe possible.
  const vehVilleOptions = [...new Set(vehicles.map((v) => v.ville).filter(Boolean))].sort();

  const paginated = filtered.slice((vehPage - 1) * PAGE, vehPage * PAGE);
  const totalPages = Math.ceil(filtered.length / PAGE);

  const SUB_TABS = [
    { k: "pending",  l: "En attente",  icon: <Hourglass size={16} aria-hidden="true" />, count: vehicles.filter(v => v.status === "pending").length, color: "#f59e0b" },
    { k: "scheduled", l: "Programmées", icon: <Clock size={16} aria-hidden="true" />, count: vehicles.filter(estProgrammee).length, color: "#1e3a6e" },
    { k: "approved", l: "Publiées",    icon: <CheckCircle2 size={16} aria-hidden="true" />, count: vehicles.filter(v => v.status === "approved").length, color: "#16a34a" },
    { k: "rejected", l: "Rejetées",    icon: <XCircle size={16} aria-hidden="true" />, count: vehicles.filter(v => v.status === "rejected").length, color: "#ef4444" },
    { k: "all",      l: "Toutes",      icon: <ClipboardList size={16} aria-hidden="true" />, count: vehicles.length, color: "#64748b" },
  ];

  const handleRejectVehicle = async () => {
    await updateVehicleStatus(rejectModal.vid, "rejected", rejectReason);
    setRejectModal(null); setRejectReason("");
  };

  return (
    <div className={styles.scrollZone}>
      {/* Stats rapides */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
        {SUB_TABS.slice(0, 4).map((t) => (
          <div key={t.k} className={styles.pvStatCard} style={{ borderLeftColor: t.color, cursor: "pointer" }} onClick={() => setSubTab(t.k)}>
            <div className={styles.pvStatVal} style={{ color: t.color }}>{t.count}</div>
            <div className={styles.pvStatLbl}>{t.l}</div>
          </div>
        ))}
      </div>

      {/* Sous-onglets */}
      <div style={{ display: "flex", gap: 0, borderBottom: "2px solid #e2e8f0", marginBottom: 20 }}>
        {SUB_TABS.map((t) => (
          <button key={t.k} onClick={() => { setSubTab(t.k); setVehPage(1); }}
            style={{ padding: "10px 18px", border: "none", background: "none", cursor: "pointer", fontWeight: 700, fontSize: "0.82rem", borderBottom: subTab === t.k ? `3px solid ${t.color}` : "3px solid transparent", color: subTab === t.k ? t.color : "#64748b", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 6 }}>
            <Ico e={t.icon} /> {t.l}
            <span style={{ fontSize: ".72rem", background: subTab === t.k ? t.color : "#e2e8f0", color: subTab === t.k ? "#fff" : "#64748b", borderRadius: 12, padding: "1px 7px", minWidth: 20, textAlign: "center" }}>{t.count}</span>
          </button>
        ))}
      </div>

      {/* Contenu Annonces */}
        <>
          <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
            <input className={styles.searchInput} placeholder="Rechercher une annonce…" value={vehSearch}
              onChange={(e) => { setVehSearch(e.target.value); setVehPage(1); }}
              style={{ flex: 1, minWidth: 200 }} />
            <select className={styles.searchInput} value={vehCountryFilter}
              onChange={(e) => { setVehCountryFilter(e.target.value); setVehPage(1); }}
              style={{ minWidth: 150 }}>
              <option value="">Tous les pays</option>
              {COUNTRIES_CONFIG.map((c) => (
                <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
              ))}
            </select>
            <select className={styles.searchInput} value={vehVilleFilter}
              onChange={(e) => { setVehVilleFilter(e.target.value); setVehPage(1); }}
              style={{ minWidth: 150 }}>
              <option value="">Toutes les villes</option>
              {vehVilleOptions.map((ville) => (
                <option key={ville} value={ville}>{ville}</option>
              ))}
            </select>
            <select className={styles.searchInput} value={vehTypeFilter}
              onChange={(e) => { setVehTypeFilter(e.target.value); setVehPage(1); }}
              style={{ minWidth: 130 }}>
              <option value="">Tous types</option>
              <option value="location">Location</option>
              <option value="vente">Vente</option>
            </select>
            {(vehCountryFilter || vehVilleFilter || vehTypeFilter) && (
              <button className={styles.btnSmall}
                onClick={() => { setVehCountryFilter(""); setVehVilleFilter(""); setVehTypeFilter(""); setVehPage(1); }}>
                ✕ Réinitialiser les filtres
              </button>
            )}
            <BoutonActualiser onClick={onRefresh} />
            {selectedVehicleIds.size > 0 && (
              <button className={styles.btnDanger} disabled={bulkDeleting} onClick={handleBulkDeleteVehicles}>
                <Trash2 size={16} aria-hidden="true" /> Supprimer la sélection ({selectedVehicleIds.size})
              </button>
            )}
            <button className={styles.btnSmall} disabled={thumbBackfilling}
              onClick={async () => {
                setThumbBackfilling(true);
                try {
                  const r = await fetch("/api/vehicles/backfill-thumbnails", { method: "POST", headers });
                  const d = await r.json();
                  showToast(r.ok ? d.message : (d.message || "Erreur"), r.ok ? "success" : "error");
                  if (r.ok) onRefresh();
                } catch { showToast("Erreur réseau", "error"); }
                setThumbBackfilling(false);
              }}>
              {thumbBackfilling ? "Génération…" : "Générer les vignettes manquantes"}
            </button>
            <button className={styles.btnSmall} disabled={descBackfilling}
              onClick={async () => {
                setDescBackfilling(true);
                try {
                  const r = await fetch("/api/vehicles/backfill-descriptions", { method: "POST", headers });
                  const d = await r.json();
                  showToast(r.ok ? d.message : (d.message || "Erreur"), r.ok ? "success" : "error");
                  if (r.ok) onRefresh();
                } catch { showToast("Erreur réseau", "error"); }
                setDescBackfilling(false);
              }}>
              {descBackfilling ? "Génération…" : "Générer les descriptions manquantes"}
            </button>
          </div>

          {filtered.length === 0 ? (
            <div className={styles.uiVide}>
              <div className={styles.uiVideIcone}><Car size={16} aria-hidden="true" /></div>
              <p style={{ fontWeight: 600 }}>Aucune annonce dans cette catégorie</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th style={{ width: 32 }}>
                      <input type="checkbox"
                        checked={paginated.length > 0 && paginated.every((v) => selectedVehicleIds.has(v._id || v.id))}
                        onChange={(e) => {
                          const pageIds = paginated.map((v) => v._id || v.id);
                          setSelectedVehicleIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) pageIds.forEach((id) => next.add(id));
                            else pageIds.forEach((id) => next.delete(id));
                            return next;
                          });
                        }} />
                    </th>
                    <th>Véhicule</th><th>Propriétaire</th><th>Type</th><th>Prix</th><th>Score</th><th>Statut</th><th>Date</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((v) => {
                    const vid = v._id || v.id;
                    const score = v.validationScore;
                    const SC = { approved: { l: "Publiée", c: "#16a34a", bg: "#dcfce7" }, pending: { l: "En attente", c: "#d97706", bg: "#fef3c7" }, rejected: { l: "Rejetée", c: "#dc2626", bg: "#fee2e2" } };
                    // Trois situations se cachaient derrière le seul mot « En
                    // attente » : celle qui va paraître toute seule, celle qu'un
                    // administrateur a bloquée, et celle qui attend vraiment un
                    // examen. Les distinguer est ce qui permet de ne perdre
                    // aucune annonce de vue — toutes restent listées.
                    const sc = v.status === "pending" && v.publicationBloqueeA
                      ? { l: "Bloquée", c: "#1e3a6e", bg: "#f4f6fb" }
                      : estProgrammee(v)
                        ? { l: `Paraît le ${new Date(v.publicationPlanifieeA).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`, c: "#0f1b3f", bg: "#eef1f8" }
                        : (SC[v.status] || SC.pending);
                    const owner = v.owner || v.userId;
                    return (
                      <tr key={vid} className={styles.tr}>
                        <td>
                          <input type="checkbox" checked={selectedVehicleIds.has(vid)} onChange={() => toggleVehicleSelect(vid)} />
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                            {(v.images?.[0] || v.image)
                              ? <img src={v.images?.[0] || v.image} alt="" loading="lazy" decoding="async" style={{ width: 46, height: 36, borderRadius: 6, objectFit: "cover", flexShrink: 0 }} />
                              : <div style={{ width: 46, height: 36, borderRadius: 6, background: "#e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.1rem" }}><Car size={16} aria-hidden="true" /></div>
                            }
                            <div>
                              <div style={{ fontWeight: 700, fontSize: ".87rem", color: "#0f1b3f" }}>{v.title || v.name}</div>
                              <div style={{ fontSize: ".74rem", color: "#94a3b8" }}>{v.marque} {v.modele} {v.annee}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ fontSize: ".82rem" }}>
                          {owner?.firstName || owner?.name || "—"}
                          <div style={{ fontSize: ".73rem", color: "#94a3b8" }}>{owner?.email || "—"}</div>
                        </td>
                        <td><span className={styles.badge} style={{ color: "#64748b", background: "#f1f5f9" }}>{v.type === "location" ? "Location" : "Vente"}</span></td>
                        <td style={{ fontSize: ".85rem", fontWeight: 700 }}>
                          {v.pricePerDay ? `${Number(v.pricePerDay).toLocaleString()} ${deviseDesPrix(v)} /j` : v.priceForSale ? `${Number(v.priceForSale).toLocaleString()} ${deviseDesPrix(v)}` : "—"}
                        </td>
                        <td>
                          {score != null && (
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <div style={{ width: 40, height: 4, background: "#e2e8f0", borderRadius: 4, overflow: "hidden" }}>
                                <div style={{ height: "100%", width: `${score}%`, background: score >= 65 ? "#16a34a" : score >= 40 ? "#f59e0b" : "#ef4444", borderRadius: 4 }} />
                              </div>
                              <span style={{ fontSize: ".78rem", fontWeight: 700 }}>{score}</span>
                            </div>
                          )}
                        </td>
                        <td><span className={styles.badge} style={{ color: sc.c, background: sc.bg }}>{sc.l}</span></td>
                        <td style={{ fontSize: ".78rem", color: "#94a3b8" }}>{v.createdAt ? new Date(v.createdAt).toLocaleDateString("fr-FR") : "—"}</td>
                        <td>
                          <div style={{ display: "flex", gap: 5 }}>
                            <button title="Visualiser l'annonce complète"
                              onClick={() => openPreview(vid)}
                              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "4px 10px", fontSize: ".75rem", fontWeight: 700, background: "#eff6ff", color: "#2563eb", border: "1.5px solid #bfdbfe", borderRadius: 6, cursor: "pointer" }}>
                              <Eye size={16} aria-hidden="true" />
                            </button>
                            <button title="Modifier l'annonce"
                              onClick={() => openEditVehicle(vid)}
                              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "4px 10px", fontSize: ".75rem", fontWeight: 700, background: "#f4f6fb", color: "#1e3a6e", border: "1.5px solid #d3dbec", borderRadius: 6, cursor: "pointer" }}>
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                            {v.type === "location" && (
                              <button title="Tarifs saisonniers"
                                onClick={() => openSeasonalModal(v)}
                                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "4px 10px", fontSize: ".75rem", fontWeight: 700, background: "#fefce8", color: "#a16207", border: "1.5px solid #fde68a", borderRadius: 6, cursor: "pointer" }}>
                                <CalendarDays size={16} aria-hidden="true" />
                              </button>
                            )}
                            <button title="Transférer vers un autre compte/entreprise/pays/ville"
                              onClick={() => openTransfer("vehicle", vid, v.title || v.name, v.country, v.ville)}
                              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "4px 10px", fontSize: ".75rem", fontWeight: 700, background: "#fff7ed", color: "#c2410c", border: "1.5px solid #fed7aa", borderRadius: 6, cursor: "pointer" }}>
                              <Shuffle size={16} aria-hidden="true" />
                            </button>
                            {v.status !== "approved" && (
                              <button className={styles.btnApprove} style={{ fontSize: ".75rem", padding: "4px 10px" }}
                                onClick={() => setConfirm({ message: `Approuver "${v.title || v.name}" ?`, action: () => updateVehicleStatus(vid, "approved") })}>
                                <CheckCircle2 size={16} aria-hidden="true" />
                              </button>
                            )}
                            {v.status !== "rejected" && (
                              <button className={styles.btnReject} style={{ fontSize: ".75rem", padding: "4px 10px" }}
                                onClick={() => { setRejectModal({ vid, name: v.title || v.name }); setRejectReason(""); }}>
                                ✕
                              </button>
                            )}
                            {/* Publication programmée : sans ce bouton, la fenêtre de
                                blocage n'existerait que côté serveur et personne ne
                                pourrait s'en servir. */}
                            {estProgrammee(v) && (
                              <button title={`Paraîtra le ${new Date(v.publicationPlanifieeA).toLocaleString("fr-FR")} — bloquer`}
                                onClick={() => bloquerPublication(vid, v.title || v.name)}
                                style={{ display: "inline-flex", alignItems: "center", padding: "4px 10px", fontSize: ".75rem", fontWeight: 700, background: "#f4f6fb", color: "#0f1b3f", border: "1.5px solid #d3dbec", borderRadius: 6, cursor: "pointer" }}>
                                <Clock size={16} aria-hidden="true" /> Bloquer
                              </button>
                            )}
                            <button className={styles.btnDeleteSm} style={{ fontSize: ".75rem" }}
                              onClick={() => setConfirm({ message: "Supprimer cette annonce ?", danger: true, action: () => deleteVehicle(vid) })}>
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className={styles.pagination}>
              <button className={styles.pageBtn} onClick={() => setVehPage(p => Math.max(1, p-1))} disabled={vehPage === 1}>‹</button>
              {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => i+1).map(p => (
                <button key={p} className={`${styles.pageBtn} ${p === vehPage ? styles.pageBtnActive : ""}`} onClick={() => setVehPage(p)}>{p}</button>
              ))}
              <button className={styles.pageBtn} onClick={() => setVehPage(p => Math.min(totalPages, p+1))} disabled={vehPage === totalPages}>›</button>
            </div>
          )}

          {/* Bug réel corrigé (audit) : plafond de 200 annonces chargées,
              invisible pour l'admin — voir loadMoreVehicles (AdminPanel). */}
          {vehicles.length < vehiclesTotal && (
            <div style={{ textAlign: "center", marginTop: 10 }}>
              <p style={{ fontSize: ".8rem", color: "#94a3b8", marginBottom: 6 }}>{vehicles.length} chargées sur {vehiclesTotal} au total</p>
              <button onClick={loadMoreVehicles}
                style={{ padding: "6px 16px", borderRadius: 10, border: "1.5px solid #1e3a6e", background: "#fff", color: "#1e3a6e", fontWeight: 700, fontSize: ".8rem", cursor: "pointer" }}>
                Charger plus
              </button>
            </div>
          )}
        </>

      {/* Modal rejet annonce */}
      {rejectModal && (
        <div className={styles.overlay} onClick={() => setRejectModal(null)}>
          <div className={styles.confirmBox} onClick={e => e.stopPropagation()}>
            <p className={styles.confirmMsg}>Raison du rejet pour « {rejectModal.name} »</p>
            <textarea style={{ width: "100%", borderRadius: 8, border: "1px solid #e2e8f0", padding: ".6rem", fontSize: ".9rem", marginBottom: ".75rem", resize: "vertical" }}
              rows={3} placeholder="Ex: Photos insuffisantes, description incomplète…"
              value={rejectReason} onChange={e => setRejectReason(e.target.value)} />
            <div className={styles.confirmActions}>
              <button className={styles.btnDanger} onClick={handleRejectVehicle}>Rejeter</button>
              <button className={styles.btnGhost} onClick={() => setRejectModal(null)}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL TRANSFERT ══ */}
      <ModaleTransfert key={transfert?.id || "aucun"} cible={transfert} onClose={() => setTransfert(null)} onDone={onRefresh} headers={headers} showToast={showToast} />

      {/* ══ MODAL PRÉVISUALISATION ANNONCE ══ */}
      {(previewLoading || previewVehicle) && (
        <div className={styles.overlay} onClick={() => { setPreviewVehicle(null); setPreviewLoading(false); }}
          style={{ alignItems: "flex-start", paddingTop: "2vh", overflowY: "auto" }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 16, width: "min(900px, 96vw)", maxHeight: "95dvh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 24px 60px rgba(0,0,0,.22)" }}>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 24px 14px", borderBottom: "1.5px solid #e2e8f0", flexShrink: 0 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 900, color: "#0f1b3f" }}>
                  <Eye size={16} aria-hidden="true" /> Prévisualisation de l'annonce
                </h2>
                {previewVehicle && <p style={{ margin: "2px 0 0", fontSize: ".78rem", color: "#94a3b8" }}>ID : {previewVehicle._id}</p>}
              </div>
              <button onClick={() => { setPreviewVehicle(null); setPreviewLoading(false); }}
                style={{ background: "#f1f5f9", border: "none", borderRadius: 8, width: 34, height: 34, fontSize: "1.1rem", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
            </div>

            {/* Body */}
            <div style={{ overflowY: "auto", padding: "20px 24px 24px", flex: 1 }}>
              {previewLoading && !previewVehicle ? (
                <div className={styles.uiVide}>
                  <div style={{ fontSize: "2rem", marginBottom: 10 }}><Hourglass size={16} aria-hidden="true" /></div>
                  <p>Chargement de l'annonce…</p>
                </div>
              ) : previewVehicle ? (() => {
                const v = previewVehicle;
                const imgs = v.images?.length ? v.images : v.image ? [v.image] : [];
                const o = v.owner || {};
                const KYC_COLORS = { VERIFIE: "#059669", EN_ATTENTE: "#d97706", REFUSE: "#dc2626", A_REVOIR_MANUELLEMENT: "#2563eb" };
                const kycC = KYC_COLORS[o.kycStatus] || "#94a3b8";
                const STATUS_CFG = { pending: { l: "En attente", c: "#d97706", bg: "#fef3c7" }, approved: { l: "Publiée", c: "#059669", bg: "#dcfce7" }, rejected: { l: "Rejetée", c: "#dc2626", bg: "#fee2e2" } };
                const sc = STATUS_CFG[v.status] || STATUS_CFG.pending;

                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

                    {/* Statut + actions rapides */}
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ background: sc.bg, color: sc.c, padding: "4px 14px", borderRadius: 99, fontWeight: 800, fontSize: ".82rem" }}>{sc.l}</span>
                      {v.autoValidated && <span style={{ background: "#eef1f8", color: "#1e3a6e", padding: "4px 12px", borderRadius: 99, fontWeight: 700, fontSize: ".78rem" }}><Sparkles size={16} aria-hidden="true" /> Validé automatiquement</span>}
                      {v.validationScore != null && (
                        <span style={{ background: v.validationScore >= 65 ? "#dcfce7" : v.validationScore >= 40 ? "#fef3c7" : "#fee2e2", color: v.validationScore >= 65 ? "#059669" : v.validationScore >= 40 ? "#d97706" : "#dc2626", padding: "4px 12px", borderRadius: 99, fontWeight: 700, fontSize: ".78rem" }}>
                          Score {v.validationScore}/100
                        </span>
                      )}
                      <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                        {v.status !== "approved" && (
                          <button className={styles.btnApprove} style={{ fontSize: ".8rem" }}
                            onClick={() => { updateVehicleStatus(v._id, "approved"); setPreviewVehicle(null); }}><CheckCircle2 size={16} aria-hidden="true" /> Valider</button>
                        )}
                        {v.status !== "rejected" && (
                          <button className={styles.btnReject} style={{ fontSize: ".8rem" }}
                            onClick={() => { setRejectModal({ vid: v._id, name: v.title }); setRejectReason(""); setPreviewVehicle(null); }}>✕ Rejeter</button>
                        )}
                      </div>
                    </div>

                    {/* Galerie photos */}
                    {imgs.length > 0 ? (
                      <div>
                        <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", background: "#0f1b3f", height: 280 }}>
                          <img src={imgs[previewImgIdx]} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                          {imgs.length > 1 && (
                            <>
                              <button onClick={() => setPreviewImgIdx(i => (i - 1 + imgs.length) % imgs.length)}
                                style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", background: "rgba(0,0,0,.5)", color: "#fff", border: "none", borderRadius: "50%", width: 36, height: 36, fontSize: "1.1rem", cursor: "pointer" }}>‹</button>
                              <button onClick={() => setPreviewImgIdx(i => (i + 1) % imgs.length)}
                                style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "rgba(0,0,0,.5)", color: "#fff", border: "none", borderRadius: "50%", width: 36, height: 36, fontSize: "1.1rem", cursor: "pointer" }}>›</button>
                              <span style={{ position: "absolute", bottom: 10, right: 14, background: "rgba(0,0,0,.55)", color: "#fff", fontSize: ".75rem", padding: "2px 10px", borderRadius: 99 }}>{previewImgIdx + 1} / {imgs.length}</span>
                            </>
                          )}
                        </div>
                        {imgs.length > 1 && (
                          <div style={{ display: "flex", gap: 6, marginTop: 8, overflowX: "auto", paddingBottom: 4 }}>
                            {imgs.map((img, i) => (
                              <img key={i} src={img} alt="" loading="lazy" decoding="async" onClick={() => setPreviewImgIdx(i)}
                                style={{ width: 64, height: 48, objectFit: "cover", borderRadius: 6, cursor: "pointer", border: i === previewImgIdx ? "2.5px solid #2563eb" : "2px solid #e2e8f0", flexShrink: 0 }} />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ height: 160, borderRadius: 12, background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "3rem", color: "#cbd5e1" }}><Car size={16} aria-hidden="true" /></div>
                    )}

                    {/* Deux colonnes : détails annonce + annonceur */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>

                      {/* ── Détails de l'annonce ── */}
                      <div style={{ background: "#f8fafc", borderRadius: 12, padding: "16px 18px" }}>
                        <h3 style={{ margin: "0 0 14px", fontSize: ".9rem", fontWeight: 800, color: "#0f1b3f", borderBottom: "1.5px solid #e2e8f0", paddingBottom: 8 }}><Car size={16} aria-hidden="true" /> Détails de l'annonce</h3>
                        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                          <h4 style={{ margin: "0 0 4px", fontSize: "1rem", fontWeight: 900, color: "#0f1b3f" }}>{v.title}</h4>
                          {[
                            ["Type", v.type === "location" ? "Location" : "Vente"],
                            ["Catégorie", v.vehicleType],
                            ["Marque / Modèle", [v.marque, v.modele].filter(Boolean).join(" ") || "—"],
                            ["Année", v.annee],
                            ["Couleur", v.couleur],
                            ["Kilométrage", v.kilometrage != null ? `${Number(v.kilometrage).toLocaleString("fr-FR")} km` : "—"],
                            ["État", v.etat],
                            ["Carburant", v.carburant],
                            ["Transmission", v.transmission],
                            ["Places", v.nombrePlaces],
                            ["Portes", v.nombrePortes],
                            ["Climatisation", v.climatisation ? "Oui" : "Non"],
                            ["Avec chauffeur", v.withDriver ? "Oui" : "Non"],
                            v.type === "location"
                              ? ["Prix / jour", v.pricePerDay ? (v.currency ? fmtPinned(enUSD(v, v.pricePerDay), v.currency) : fmtUSD(enUSD(v, v.pricePerDay))) : "—"]
                              : ["Prix vente", v.priceForSale ? (v.currency ? fmtPinned(enUSD(v, v.priceForSale), v.currency) : fmtUSD(enUSD(v, v.priceForSale))) : "—"],
                            v.type === "location" && v.pricePerWeek ? ["Tarif semaine", v.currency ? fmtPinned(enUSD(v, v.pricePerWeek), v.currency) : fmtUSD(enUSD(v, v.pricePerWeek))] : null,
                            v.type === "location" && v.pricePerMonth ? ["Tarif mensuel", v.currency ? fmtPinned(enUSD(v, v.pricePerMonth), v.currency) : fmtUSD(enUSD(v, v.pricePerMonth))] : null,
                            v.type === "location" && v.caution ? ["Caution", v.currency ? fmtPinned(enUSD(v, v.caution), v.currency) : fmtUSD(enUSD(v, v.caution))] : null,
                            ["Ville", v.ville || "—"],
                            ["Adresse", v.adresse || "—"],
                            ["Âge min", v.ageMin ? `${v.ageMin} ans` : "—"],
                            ["Vues", v.vues || 0],
                            ["Note moy.", v.noteMoyenne ? `${v.noteMoyenne}/5 (${v.nombreAvis} avis)` : "—"],
                            ["Publié le", v.createdAt ? new Date(v.createdAt).toLocaleDateString("fr-FR") : "—"],
                          ].filter(Boolean).map(([k, val]) => val != null && val !== "—" && (
                            <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: ".82rem", gap: 8 }}>
                              <span style={{ color: "#64748b", flexShrink: 0 }}>{k}</span>
                              <span style={{ fontWeight: 600, color: "#0f1b3f", textAlign: "right" }}>{val}</span>
                            </div>
                          ))}
                        </div>
                        {v.leasing?.disponible && (
                          <div style={{ marginTop: 10, padding: "8px 12px", background: "#eef1f8", borderRadius: 8 }}>
                            <div style={{ fontSize: ".78rem", fontWeight: 800, color: "#0f1b3f", marginBottom: 4 }}><Landmark size={16} aria-hidden="true" /> Leasing disponible</div>
                            <div style={{ fontSize: ".78rem", color: "#0f1b3f" }}>Apport : {fmtUSD(annonceEnUSD(v, rateFromUSD).leasing.apportInitial)} • {v.leasing.mensualite && `${fmtUSD(annonceEnUSD(v, rateFromUSD).leasing.mensualite)}/mois`} • {v.leasing.duree} mois • {v.leasing.tauxInteret}%</div>
                          </div>
                        )}
                      </div>

                      {/* ── Détails de l'annonceur ── */}
                      <div style={{ background: "#f8fafc", borderRadius: 12, padding: "16px 18px" }}>
                        <h3 style={{ margin: "0 0 14px", fontSize: ".9rem", fontWeight: 800, color: "#0f1b3f", borderBottom: "1.5px solid #e2e8f0", paddingBottom: 8 }}><UserRound size={16} aria-hidden="true" /> Annonceur</h3>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                          {o.profilePhoto
                            ? <img src={o.profilePhoto} alt="" loading="lazy" decoding="async" style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover", border: "3px solid #e2e8f0" }} />
                            : <div style={{ width: 52, height: 52, borderRadius: "50%", background: "#e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.4rem" }}><UserRound size={16} aria-hidden="true" /></div>}
                          <div>
                            <div style={{ fontWeight: 800, fontSize: ".95rem", color: "#0f1b3f" }}>{o.firstName} {o.lastName}</div>
                            <div style={{ fontSize: ".78rem", color: "#64748b" }}>{o.role || "partenaire"}</div>
                            {statutReferentielCfg(o) && <span style={{ fontSize: ".72rem", background: statutReferentielCfg(o).bg, color: statutReferentielCfg(o).color, padding: "1px 8px", borderRadius: 99, fontWeight: 700 }}><Trophy size={16} aria-hidden="true" /> {statutReferentielCfg(o).label}</span>}
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                          {[
                            ["Email", o.email],
                            ["Téléphone", o.phone],
                            ["Ville", o.ville],
                            ["Statut compte", o.isActive === false ? "Bloqué" : "Actif"],
                            ["Membre depuis", o.createdAt ? new Date(o.createdAt).toLocaleDateString("fr-FR") : "—"],
                          ].filter(([, val]) => val).map(([k, val]) => (
                            <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: ".82rem", gap: 8 }}>
                              <span style={{ color: "#64748b", flexShrink: 0 }}>{k}</span>
                              <span style={{ fontWeight: 600, color: "#0f1b3f", textAlign: "right" }}>{val}</span>
                            </div>
                          ))}
                          {o.kycStatus && (
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".82rem" }}>
                              <span style={{ color: "#64748b" }}>KYC</span>
                              <span style={{ fontWeight: 700, color: kycC }}>{o.kycStatus === "VERIFIE" ? "Vérifié" : o.kycStatus === "REFUSE" ? "Refusé" : o.kycStatus === "EN_ATTENTE" ? "En attente" : "En révision"}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Description */}
                    {v.description && (
                      <div style={{ background: "#f8fafc", borderRadius: 12, padding: "14px 18px" }}>
                        <h3 style={{ margin: "0 0 8px", fontSize: ".85rem", fontWeight: 800, color: "#0f1b3f" }}><FilePen size={16} aria-hidden="true" /> Description</h3>
                        <p style={{ margin: 0, fontSize: ".85rem", color: "#475569", lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{v.description}</p>
                      </div>
                    )}

                    {/* Erreurs / avertissements de validation */}
                    {(v.validationErrors?.length > 0 || v.validationWarnings?.length > 0) && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {v.validationErrors?.length > 0 && (
                          <div style={{ background: "#fff1f2", border: "1.5px solid #fca5a5", borderRadius: 10, padding: "12px 16px" }}>
                            <div style={{ fontWeight: 800, fontSize: ".82rem", color: "#dc2626", marginBottom: 6 }}><XCircle size={16} aria-hidden="true" /> Erreurs de validation</div>
                            {v.validationErrors.map((e, i) => <div key={i} style={{ fontSize: ".8rem", color: "#b91c1c" }}>• {e}</div>)}
                          </div>
                        )}
                        {v.validationWarnings?.length > 0 && (
                          <div style={{ background: "#fffbeb", border: "1.5px solid #fde68a", borderRadius: 10, padding: "12px 16px" }}>
                            <div style={{ fontWeight: 800, fontSize: ".82rem", color: "#d97706", marginBottom: 6 }}><AlertTriangle size={16} aria-hidden="true" /> Avertissements</div>
                            {v.validationWarnings.map((w, i) => <div key={i} style={{ fontSize: ".8rem", color: "#92400e" }}>• {w}</div>)}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Raison de rejet */}
                    {v.rejectionReason && (
                      <div style={{ background: "#fff1f2", border: "1.5px solid #fca5a5", borderRadius: 10, padding: "12px 16px" }}>
                        <div style={{ fontWeight: 800, fontSize: ".82rem", color: "#dc2626", marginBottom: 4 }}><MessageCircle size={16} aria-hidden="true" /> Raison du rejet</div>
                        <p style={{ margin: 0, fontSize: ".85rem", color: "#b91c1c" }}>{v.rejectionReason}</p>
                      </div>
                    )}

                  </div>
                );
              })() : null}
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL ÉDITION COMPLÈTE (admin) ══ */}
      {editVehicle && (
        <div className={styles.overlay} onClick={() => { setEditVehicle(null); setEditForm(null); setEditPhotos([]); }}
          style={{ alignItems: "flex-start", paddingTop: "2vh", overflowY: "auto" }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 16, width: "min(680px, 96vw)", maxHeight: "95dvh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 24px 60px rgba(0,0,0,.22)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 24px 14px", borderBottom: "1.5px solid #e2e8f0", flexShrink: 0 }}>
              <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 900, color: "#0f1b3f" }}><Pencil size={16} aria-hidden="true" /> Modifier l'annonce (admin)</h2>
              <button onClick={() => { setEditVehicle(null); setEditForm(null); setEditPhotos([]); }}
                style={{ background: "#f1f5f9", border: "none", borderRadius: 8, width: 34, height: 34, fontSize: "1.1rem", cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ overflowY: "auto", padding: "20px 24px 24px", flex: 1 }}>
              {editLoading || !editForm ? (
                <p style={{ textAlign: "center", color: "#94a3b8", padding: "2rem 0" }}>Chargement…</p>
              ) : (
                <>
                  <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                    {[{ v: "location", l: "Location" }, { v: "vente", l: "Vente" }].map((o) => (
                      <button key={o.v} type="button" onClick={() => { setExportMode(false); setEditForm((p) => ({ ...p, type: o.v })); }}
                        style={{ flex: 1, padding: "8px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: ".85rem",
                          border: !exportMode && editForm.type === o.v ? "2px solid #1e3a6e" : "1.5px solid #e2e8f0",
                          background: !exportMode && editForm.type === o.v ? "rgba(30, 58, 110,.08)" : "#fff",
                          color: !exportMode && editForm.type === o.v ? "#1e3a6e" : "#475569" }}>
                        {o.l}
                      </button>
                    ))}
                    <button type="button" onClick={() => setExportMode(true)}
                      style={{ flex: 1, padding: "8px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: ".85rem",
                        border: exportMode ? "2px solid #1e3a6e" : "1.5px solid #e2e8f0",
                        background: exportMode ? "rgba(30, 58, 110,.08)" : "#fff",
                        color: exportMode ? "#1e3a6e" : "#475569" }}>
                      <Globe size={16} aria-hidden="true" /> Exportation
                    </button>
                  </div>

                  {exportMode && (
                    <div style={{ marginBottom: 16, padding: 14, background: "#f8fafc", borderRadius: 10, border: "1.5px solid #e2e8f0" }}>
                      <p style={{ fontSize: ".8rem", color: "#475569", margin: "0 0 12px" }}>
                        Cette annonce sera transformée en <strong>annonce Import/Export</strong> (soumise à modération) et l'annonce {editForm.type === "vente" ? "vente" : "location"} actuelle sera archivée.
                      </p>
                      <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                        <div style={{ flex: 1 }}>
                          <label className={styles.uiLibelle}>Prix d'export *</label>
                          <input type="number" min="0" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                            value={exportForm.price} onChange={(e) => setExportForm((p) => ({ ...p, price: e.target.value }))} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <label className={styles.uiLibelle}>Devise</label>
                          <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                            value={exportForm.currency} onChange={(e) => setExportForm((p) => ({ ...p, currency: e.target.value }))}>
                            {IE_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                          </select>
                        </div>
                      </div>
                      <div style={{ marginBottom: 8 }}>
                        <label className={styles.uiLibelle}>Pays de destination *</label>
                        <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                          <input list="dl-export-avail-admin" style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                            value={exportAvailText} onChange={(e) => setExportAvailText(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addExportAvail())}
                            placeholder="Maroc, France…" />
                          <datalist id="dl-export-avail-admin">{COUNTRIES_ALL.map((c) => <option key={c} value={c} />)}</datalist>
                          <button type="button" onClick={addExportAvail}
                            style={{ padding: "8px 14px", background: "#1e3a6e", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: 700 }}>+</button>
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {exportForm.availableIn.map((c) => (
                            <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(30, 58, 110,.1)", color: "#1e3a6e", borderRadius: 99, padding: "3px 10px", fontSize: ".78rem", fontWeight: 600 }}>
                              {getCountryFlag(c)} {c}
                              <button onClick={() => setExportForm((p) => ({ ...p, availableIn: p.availableIn.filter((x) => x !== c) }))}
                                style={{ background: "none", border: "none", cursor: "pointer", color: "#1e3a6e", padding: 0, lineHeight: 1 }}>×</button>
                            </span>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 10 }}>
                        <button onClick={handleConvertToExport} disabled={exportSaving} className={styles.btnApprove} style={{ fontSize: ".85rem", padding: "8px 18px" }}>
                          {exportSaving ? "Conversion…" : "Transformer en annonce Export"}
                        </button>
                        <button onClick={() => setExportMode(false)} className={styles.btnGhost} style={{ fontSize: ".85rem", padding: "8px 18px" }}>Annuler</button>
                      </div>
                    </div>
                  )}

                  {!exportMode && (<>
                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: "block", fontSize: ".82rem", fontWeight: 600, marginBottom: 6 }}>Photos ({editPhotos.length}/6)</label>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {editPhotos.map((p) => (
                        <div key={p.id} style={{ position: "relative", width: 68, height: 68 }}>
                          <img src={p.preview} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8 }} />
                          <button type="button" onClick={() => removeEditPhotoAdmin(p.id)}
                            style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", border: "none", background: "#dc2626", color: "#fff", cursor: "pointer", fontSize: ".7rem" }}>✕</button>
                        </div>
                      ))}
                      {editPhotos.length < 6 && (
                        <label style={{ width: 68, height: 68, border: "1.5px dashed #cbd5e1", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: "1.3rem", color: "#94a3b8" }}>
                          +<input type="file" accept="image/*" multiple hidden onChange={(e) => addEditPhotosAdmin(e.target.files)} />
                        </label>
                      )}
                    </div>
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <label className={styles.uiLibelle}>Titre</label>
                    <input type="text" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                      value={editForm.title} onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))} />
                  </div>

                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Marque</label>
                      <input type="text" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.marque} onChange={(e) => setEditForm((p) => ({ ...p, marque: e.target.value }))} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Modèle</label>
                      <input type="text" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.modele} onChange={(e) => setEditForm((p) => ({ ...p, modele: e.target.value }))} />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Année</label>
                      <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.annee} onChange={(e) => setEditForm((p) => ({ ...p, annee: e.target.value }))}>
                        {Array.from({ length: 30 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>État</label>
                      <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.etat} onChange={(e) => setEditForm((p) => ({ ...p, etat: e.target.value }))}>
                        {["Neuf", "Comme neuf", "Bon état", "À réparer"].map((e_) => <option key={e_} value={e_}>{e_}</option>)}
                      </select>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Couleur</label>
                      <input type="text" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.couleur} onChange={(e) => setEditForm((p) => ({ ...p, couleur: e.target.value }))} />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                    <div style={{ flex: "1 1 140px" }}>
                      <label className={styles.uiLibelle}>Type de véhicule</label>
                      <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.vehicleType} onChange={(e) => setEditForm((p) => ({ ...p, vehicleType: e.target.value }))}>
                        {["SUV", "Berline", "Sportif", "Citadine", "Monospace", "Pick-up", "Cabriolet", "Utilitaire"].map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div style={{ flex: "1 1 140px" }}>
                      <label className={styles.uiLibelle}>Carburant</label>
                      <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.carburant} onChange={(e) => setEditForm((p) => ({ ...p, carburant: e.target.value }))}>
                        {["Essence", "Diesel", "Hybride", "Électrique", "GPL"].map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </div>
                    <div style={{ flex: "1 1 140px" }}>
                      <label className={styles.uiLibelle}>Transmission</label>
                      <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.transmission} onChange={(e) => setEditForm((p) => ({ ...p, transmission: e.target.value }))}>
                        {["Automatique", "Manuelle"].map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Places</label>
                      <input type="number" min="1" max="20" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.nombrePlaces} onChange={(e) => setEditForm((p) => ({ ...p, nombrePlaces: e.target.value }))} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Portes</label>
                      <input type="number" min="2" max="6" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.nombrePortes} onChange={(e) => setEditForm((p) => ({ ...p, nombrePortes: e.target.value }))} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Kilométrage</label>
                      <input type="number" min="0" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.kilometrage} onChange={(e) => setEditForm((p) => ({ ...p, kilometrage: e.target.value }))} />
                    </div>
                  </div>

                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: ".85rem", marginBottom: 12 }}>
                    <input type="checkbox" checked={editForm.climatisation} onChange={(e) => setEditForm((p) => ({ ...p, climatisation: e.target.checked }))} />
                    <Snowflake size={16} aria-hidden="true" /> Climatisation
                  </label>

                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>
                        {editForm.type === "vente" ? "Prix de vente" : "Prix / jour"}
                      </label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input type="number" min="0" style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                          value={editForm.type === "vente" ? editPriceEntryForSale : editPriceEntryPerDay}
                          onChange={(e) => handleEditPriceEntryChange(editForm.type === "vente" ? "priceForSale" : "pricePerDay", e.target.value)} />
                        <select style={{ width: "auto", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                          value={editPriceCurrency} onChange={(e) => handleEditPriceCurrencyChange(e.target.value)}>
                          {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                        </select>
                      </div>
                      {editPriceCurrency !== "USD" && (
                        <span style={{ fontSize: ".75rem", color: "#94a3b8" }}>
                          ≈ {Number((editForm.type === "vente" ? editForm.priceForSale : editForm.pricePerDay) || 0).toLocaleString("fr-FR")} USD (converti automatiquement)
                        </span>
                      )}
                    </div>
                    {editForm.type !== "vente" && (
                      <div style={{ flex: 1 }}>
                        <label className={styles.uiLibelle}>Caution</label>
                        <div style={{ display: "flex", gap: 6 }}>
                          <input type="number" min="0" style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                            value={editCautionEntry} onChange={(e) => handleEditPriceEntryChange("caution", e.target.value)} />
                          <span style={{ display: "flex", alignItems: "center", padding: "0 8px", fontSize: ".82rem", color: "#64748b" }}>{editPriceCurrency}</span>
                        </div>
                        {editPriceCurrency !== "USD" && (
                          <span style={{ fontSize: ".75rem", color: "#94a3b8" }}>≈ {Number(editForm.caution || 0).toLocaleString("fr-FR")} USD (converti automatiquement)</span>
                        )}
                      </div>
                    )}
                  </div>
                  {editForm.type !== "vente" && (
                    <div style={{ display: "flex", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
                      {[["pricePerWeek", editWeekEntry, "Tarif semaine (optionnel, dès 7 jours)"], ["pricePerMonth", editMonthEntry, "Tarif mensuel (optionnel, dès 30 jours)"]].map(([champ, entree, libelle]) => (
                        <div key={champ} style={{ flex: 1, minWidth: 200 }}>
                          <label className={styles.uiLibelle}>{libelle}</label>
                          <div style={{ display: "flex", gap: 6 }}>
                            <input type="number" min="0" style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                              value={entree} onChange={(e) => handleEditPriceEntryChange(champ, e.target.value)} />
                            <span style={{ display: "flex", alignItems: "center", padding: "0 8px", fontSize: ".82rem", color: "#64748b" }}>{editPriceCurrency}</span>
                          </div>
                          {editPriceCurrency !== "USD" && editForm[champ] !== "" && (
                            <span style={{ fontSize: ".75rem", color: "#94a3b8" }}>≈ {Number(editForm[champ] || 0).toLocaleString("fr-FR")} USD</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ marginBottom: 12 }}>
                    <label className={styles.uiLibelle}>Devise d'affichage de l'annonce</label>
                    <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                      value={editForm.currency || ""} onChange={(e) => setEditForm((p) => ({ ...p, currency: e.target.value }))}>
                      <option value="">Automatique (devise du visiteur)</option>
                      {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                    </select>
                    <span style={{ fontSize: ".75rem", color: "#94a3b8" }}>
                      {editForm.currency
                        ? `Tous les visiteurs verront le prix en ${editForm.currency}, quel que soit leur pays.`
                        : "Par défaut : chaque visiteur voit le prix converti dans sa propre devise détectée."}
                    </span>
                  </div>

                  {editForm.type !== "vente" && (
                    <div style={{ marginBottom: 12 }}>
                      <label className={styles.uiLibelle}>Durée de location proposée</label>
                      <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.rentalDurationType} onChange={(e) => setEditForm((p) => ({ ...p, rentalDurationType: e.target.value }))}>
                        <option value="les_deux">Courte et longue durée</option>
                        <option value="courte">Courte durée uniquement</option>
                        <option value="longue">Longue durée uniquement</option>
                      </select>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Pays</label>
                      <select style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.country} onChange={(e) => setEditForm((p) => ({ ...p, country: e.target.value }))}>
                        <option value="">— Non précisé —</option>
                        {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
                      </select>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Ville</label>
                      <input type="text" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.ville} onChange={(e) => setEditForm((p) => ({ ...p, ville: e.target.value }))} />
                    </div>
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <label className={styles.uiLibelle}>Adresse</label>
                    <input type="text" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                      value={editForm.adresse} onChange={(e) => setEditForm((p) => ({ ...p, adresse: e.target.value }))} />
                  </div>

                  {/* Bug réel corrigé (audit) : contactNom/contactTel sont saisis
                      une seule fois à la publication (identity.telephone, voir
                      VendorSubmit.jsx) et n'apparaissaient ensuite NULLE PART en
                      édition, même côté admin — aucun moyen de corriger un
                      numéro faux ou obsolète, alors que le backend l'accepte
                      déjà (EDITABLE, vehicleController.updateVehicle). */}
                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Nom du contact</label>
                      <input type="text" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.contactNom} onChange={(e) => setEditForm((p) => ({ ...p, contactNom: e.target.value }))} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className={styles.uiLibelle}>Téléphone du contact</label>
                      <input type="tel" style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                        value={editForm.contactTel} onChange={(e) => setEditForm((p) => ({ ...p, contactTel: e.target.value }))} />
                    </div>
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <label className={styles.uiLibelle}>Description</label>
                    <textarea rows={3} style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem", resize: "vertical" }}
                      value={editForm.description} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))} />
                  </div>

                  {editForm.type !== "vente" && (
                    <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                      <div style={{ flex: 1 }}>
                        <label className={styles.uiLibelle}>Âge minimum requis</label>
                        <input type="number" min="0" style={{ width: "100%", boxSizing: "border-box", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                          value={editForm.ageMin} onChange={(e) => setEditForm((p) => ({ ...p, ageMin: e.target.value }))} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label className={styles.uiLibelle}>Durée minimale de location (jours)</label>
                        <input type="number" min="1" max="30" style={{ width: "100%", boxSizing: "border-box", padding: "8px 12px", borderRadius: 8, border: "1.5px solid #e2e8f0", fontSize: ".85rem" }}
                          value={editForm.dureeMinLocation} onChange={(e) => setEditForm((p) => ({ ...p, dureeMinLocation: e.target.value }))} />
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                    {editForm.type !== "vente" && (
                      <>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: ".85rem" }}>
                          <input type="checkbox" checked={editForm.permisRequis} onChange={(e) => setEditForm((p) => ({ ...p, permisRequis: e.target.checked }))} />
                          Permis de conduire requis
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: ".85rem" }}>
                          <input type="checkbox" checked={editForm.assuranceOptionnelle} onChange={(e) => setEditForm((p) => ({ ...p, assuranceOptionnelle: e.target.checked }))} />
                          Assurance optionnelle proposée
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: ".85rem" }}>
                          <input type="checkbox" checked={editForm.withDriver} onChange={(e) => setEditForm((p) => ({ ...p, withDriver: e.target.checked }))} />
                          Disponible avec chauffeur
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: ".85rem" }} title="Re-vérifié côté serveur : sans effet si le partenaire propriétaire n'est pas certifié/Partenaire Fondateur">
                          <input type="checkbox" checked={editForm.instantBook} onChange={(e) => setEditForm((p) => ({ ...p, instantBook: e.target.checked }))} />
                          <Zap size={16} aria-hidden="true" /> Réservation instantanée
                        </label>
                      </>
                    )}
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: ".85rem", fontWeight: 700 }}>
                      <input type="checkbox" checked={editForm.available} onChange={(e) => setEditForm((p) => ({ ...p, available: e.target.checked }))} />
                      Annonce disponible (visible au catalogue)
                    </label>
                  </div>

                  <div style={{ display: "flex", gap: 10 }}>
                    <button onClick={handleSaveEditVehicle} disabled={editSaving} className={styles.btnApprove} style={{ fontSize: ".85rem", padding: "8px 18px" }}>
                      {editSaving ? "Envoi…" : "Enregistrer"}
                    </button>
                    <button onClick={() => { setEditVehicle(null); setEditForm(null); setEditPhotos([]); }} className={styles.btnGhost} style={{ fontSize: ".85rem", padding: "8px 18px" }}>
                      Annuler
                    </button>
                  </div>
                  </>)}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {seasonalModal && (
        <div className={styles.overlay} onClick={() => setSeasonalModal(null)}>
          <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <h3><CalendarDays size={16} aria-hidden="true" /> Tarifs saisonniers — {seasonalModal.title || seasonalModal.name}</h3>
            <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "#64748b" }}>
              Périodes de l'année (récurrentes chaque année) où un prix/jour différent s'applique automatiquement.
              Le prix normal du véhicule reste appliqué en dehors de ces périodes.
            </p>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>Devise de saisie</label>
              <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px", width: "100%" }}
                value={seasonalCurrency} onChange={(e) => {
                  // Les montants déjà saisis sont convertis, pas réinterprétés.
                  const code = e.target.value;
                  setSeasonalRules((rules) => rules.map((r) => ({ ...r, price: convertirSaisie(r.price, seasonalCurrency, code, rateFromUSD) })));
                  setSeasonalCurrency(code);
                }}>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
              </select>
            </div>

            {seasonalRules.length === 0 && (
              <p style={{ fontSize: "0.85rem", color: "#94a3b8", margin: "0 0 14px" }}>Aucune période saisonnière configurée pour ce véhicule.</p>
            )}

            {seasonalRules.map((rule, i) => (
              <div key={i} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, cursor: "pointer" }}>
                    <input type="checkbox" checked={rule.active}
                      onChange={(e) => updateSeasonalRule(i, { active: e.target.checked })} />
                    Période {i + 1} active
                  </label>
                  <button type="button" className={styles.btnDanger} style={{ padding: "3px 10px", fontSize: "0.78rem" }}
                    onClick={() => removeSeasonalRule(i)}>Supprimer</button>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>Libellé</label>
                  <input type="text" placeholder="Ex : Haute saison" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={rule.label}
                    onChange={(e) => updateSeasonalRule(i, { label: e.target.value })} />
                </div>

                <div style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "flex-end" }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>Du (jour/mois)</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input type="number" min="1" max="31" placeholder="Jour" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.startDay} onChange={(e) => updateSeasonalRule(i, { startDay: e.target.value })} />
                      <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.startMonth} onChange={(e) => updateSeasonalRule(i, { startMonth: e.target.value })}>
                        {MOIS_LONGS.map((m, idx) => <option key={idx} value={idx + 1}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>Au (jour/mois)</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input type="number" min="1" max="31" placeholder="Jour" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.endDay} onChange={(e) => updateSeasonalRule(i, { endDay: e.target.value })} />
                      <select className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 10px", width: "50%" }}
                        value={rule.endMonth} onChange={(e) => updateSeasonalRule(i, { endMonth: e.target.value })}>
                        {MOIS_LONGS.map((m, idx) => <option key={idx} value={idx + 1}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: 4 }}>Prix/jour pendant cette période ({seasonalCurrency})</label>
                  <input type="number" min="0" step="0.01" className={styles.rejectTextarea} style={{ minHeight: "auto", padding: "8px 12px" }}
                    value={rule.price}
                    onChange={(e) => updateSeasonalRule(i, { price: e.target.value })} />
                </div>
              </div>
            ))}

            <button type="button" className={styles.btnGhost} style={{ marginBottom: 14 }} onClick={addSeasonalRule}>
              <Plus size={16} aria-hidden="true" /> Ajouter une période
            </button>

            <div className={styles.confirmActions}>
              <button className={styles.btnApprove} onClick={handleSaveSeasonal} disabled={seasonalSaving}>
                {seasonalSaving ? "Envoi…" : "Enregistrer"}
              </button>
              <button className={styles.btnGhost} onClick={() => setSeasonalModal(null)}>Annuler</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
