import Ico from "../components/Icone/Ico";
import ChoixDansListe from "../components/ChoixDansListe/ChoixDansListe";
import { villesDuPays, zonesProposees } from "../constants/villes";
import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import RefusPublication from "../components/RefusPublication/RefusPublication";
import AvertissementQuota from "../components/AvertissementQuota/AvertissementQuota";
import { refusPublication } from "../utils/refusPublication";

import { estUniquementLoisirs, estUniquementPieces, couvreSecteur, SECTEUR_LABELS } from "../constants/partnerTaxonomy";
import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import { useToast } from "../context/ToastContext";
import { geocodeAddress, reverseGeocode, getCurrentPosition, messageErreurPosition } from "../utils/geo";
import { CALLING_CODES } from "../data/autocomplete";
import { api } from "../utils/apiClient";
import { LICENSE_CATEGORIES, LICENSE_CATEGORY_LABELS } from "../constants/licenseCategories";
import { AlertTriangle, Banknote, Building2, Camera, Car, CheckCircle2, ClipboardList, Clock, CreditCard, DoorOpen, FileText, Footprints, Fuel, Gauge, Globe, Handshake, Hourglass, IdCard, ImagePlus, Landmark, Lightbulb, Lock, Map as IconeCarte, MapPin, MessageCircle, Palette, Paperclip, Phone, Rocket, Sailboat, Settings, Shield, Snowflake, User, UserRound, Users, Wrench, XCircle, Zap } from "lucide-react";
import { EQUIPEMENTS_VENTE, RE_VIN } from "../constants/ficheVente";
import styles from "./VendorSubmit.module.css";
import { lireGeo } from "../utils/origineApi.js";
import { POLITIQUES_CARBURANT } from "../constants/ficheLocation";

// ─── Constantes ───────────────────────────────────────────────────────────────
// Parcours véhicule en 4 étapes (exploitant, 2026-12-22) — même schéma pour
// tous les métiers : quoi → bon à savoir → prix et disponibilité → photos et
// aperçu. L'identité et le type ne sont plus des étapes : un résumé « Publié
// par … · Modifier » et un choix de type replié en tête de la 1re étape.
// Les anciennes étapes (1 identité … 7 vérification) restent les briques de
// rendu et de contrôle (renderAncien / erreursEtape) ; l'étape 5 est répartie
// entre « Bon à savoir » et « Prix et disponibilité ».
const ETAPES_VEHICULE = [
  { id: 1, label: "Le véhicule",           Icone: Car },
  { id: 2, label: "Bon à savoir",          Icone: ClipboardList },
  { id: 3, label: "Prix et disponibilité", Icone: Banknote },
  { id: 4, label: "Photos et aperçu",      Icone: Camera },
];
// Erreurs de l'ancienne étape 5 qui relèvent du « Bon à savoir ».
const CLES_BON_A_SAVOIR = new Set(["kilometrage", "fuelPolicy", "insuranceIncluded", "ageMin", "permisAnneesMin", "statutAdministratif", "historique", "puissanceFiscale", "visiteTechnique"]);
const CLES_IDENTITE = ["nomEntreprise", "prenom", "nom", "telephone", "ville", "adresse"];
// Page du parcours véhicule qui affiche une erreur de l'ancienne étape `s`.
const pageVehicule = (s, cle) => (s <= 4 ? 1 : s === 5 ? (CLES_BON_A_SAVOIR.has(cle) ? 2 : 3) : 4);
// Brouillon véhicule enregistré avant le parcours en 4 étapes : ancienne étape → page.
const PAGE_ANCIENNE_ETAPE = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 2, 6: 4, 7: 4 };
// Parcours par métier (2026-12-10) : un chauffeur ne publie pas un véhicule.
// 4 étapes depuis le 22/12/2026, nommées selon ce qu'il remplit réellement :
// identité et type résumés + profil → zone et disponibilité → tarifs →
// photo, pièces et aperçu (anciennes étapes 3, 4, 5, 6 + 7).
const STEPS_CHAUFFEUR = [
  { id: 1, label: "Le chauffeur",              Icone: IdCard },
  { id: 2, label: "Zone et disponibilité",     Icone: Clock },
  { id: 3, label: "Tarifs",                    Icone: Banknote },
  { id: 4, label: "Photo, pièces et aperçu",   Icone: Camera },
];
// Page du parcours chauffeur qui affiche une erreur de l'ancienne étape `s`.
const pageChauffeur = (s) => (s <= 3 ? 1 : s === 4 ? 2 : s === 5 ? 3 : 4);
// Brouillon chauffeur enregistré avant le parcours en 4 étapes (7 étapes).
const PAGE_ANCIENNE_ETAPE_CHAUFFEUR = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 3, 6: 4, 7: 4 };
const etapesDe = (adType) => (adType === "chauffeur" ? STEPS_CHAUFFEUR : ETAPES_VEHICULE);

const VEHICLE_TYPES  = ["SUV", "Berline", "Sportif", "Citadine", "Monospace", "Pick-up", "Cabriolet", "Utilitaire"];
const FUELS          = ["Essence", "Diesel", "Hybride", "Électrique", "GPL"];
const TRANSMISSIONS  = ["Automatique", "Manuelle"];
const ETATS          = ["Neuf", "Comme neuf", "Bon état", "À réparer"];
const DISPOS         = ["Temps plein", "Weekends", "Soirées", "Sur demande", "En semaine"];
// Fiche chauffeur complète (exploitant, 2026-12-12) — mêmes codes que le
// serveur (server/utils/ficheChauffeur.js).
const JOURS_CHAUFFEUR   = [["lun", "Lun"], ["mar", "Mar"], ["mer", "Mer"], ["jeu", "Jeu"], ["ven", "Ven"], ["sam", "Sam"], ["dim", "Dim"]];
const OPTIONS_CHAUFFEUR = [["siege_enfant", "Siège enfant"], ["pancarte_accueil", "Accueil avec pancarte"], ["wifi", "Wi-Fi à bord"], ["eau", "Eau offerte"], ["accessibilite_pmr", "Accessible fauteuil roulant"]];
const INCLUS_CHAUFFEUR  = [["carburant", "Carburant"], ["peage", "Péages"], ["parking", "Parking et stationnement"]];
// Exemples de montants dans la devise du pays — jamais un ordre de grandeur
// FCFA pour un chauffeur marocain. Sans exemple connu : pas de chiffre.
const EXEMPLES_TARIFS_CHAUFFEUR = {
  MAD: { jour: 600, demi: 350, heure: 120, mois: 9000, transfert: 250, zone: 100, sup: 80, attente: 60 },
  EUR: { jour: 180, demi: 100, heure: 35, mois: 2800, transfert: 60, zone: 20, sup: 25, attente: 20 },
  XOF: { jour: 30000, demi: 18000, heure: 6000, mois: 450000, transfert: 15000, zone: 5000, sup: 4000, attente: 3000 },
};
// Exemples de la fiche location, à l'échelle de la devise du pays (2026-12-12) :
// « Ex : 50000 » (ordre de grandeur FCFA) n'avait aucun sens pour un loueur marocain.
const EXEMPLES_TARIFS_LOCATION = {
  MAD: { jour: 300, caution: 5000, semaine: 1800, mois: 6000, kmSup: 2, franchise: 5000, livraison: 100, livraisonKm: 4 },
  EUR: { jour: 45, caution: 800, semaine: 280, mois: 900, kmSup: 0.3, franchise: 1000, livraison: 20, livraisonKm: 1 },
  XOF: { jour: 25000, caution: 200000, semaine: 150000, mois: 500000, kmSup: 150, franchise: 300000, livraison: 5000, livraisonKm: 300 },
};
// Fiche vente (2026-12-12) : exemples de prix dans la devise du pays.
// Montant optionnel tapé → nombre, vide → null (le serveur distingue 0 et « non renseigné »).
const montantOuNull = (v) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : null);
const EXEMPLES_TARIFS_VENTE = {
  MAD: { vente: 120000, apport: 20000, mensualite: 3500, fraisDossier: 1500, optionAchat: 30000, prixKmSup: 2 },
  EUR: { vente: 12000, apport: 2000, mensualite: 350, fraisDossier: 150, optionAchat: 3000, prixKmSup: 0.2 },
  XOF: { vente: 6000000, apport: 1000000, mensualite: 175000, fraisDossier: 75000, optionAchat: 1500000, prixKmSup: 100 },
};
const STATUTS_ADMINISTRATIFS = [
  ["dedouane", "Dédouané et immatriculé dans le pays"],
  ["ww", "Immatriculation temporaire ou étrangère (WW)"],
  ["a_dedouaner", "À dédouaner"],
];
const JOURS_ESSAI = [["lun", "Lun"], ["mar", "Mar"], ["mer", "Mer"], ["jeu", "Jeu"], ["ven", "Ven"], ["sam", "Sam"], ["dim", "Dim"]];
const LANGUES        = ["Français", "Anglais", "Arabe", "Wolof", "Portugais", "Espagnol"];
const ANNEES         = Array.from({ length: 30 }, (_, i) => new Date().getFullYear() - i);

const fmt = (n) => Number(n || 0).toLocaleString("fr-FR");

// ─── Composant ─────────────────────────────────────────────────────────────────
const VendorSubmit = () => {
  const { user, token } = useAuth();
  const [refus, setRefus] = useState(null);
  const { success, error } = useToast();
  const { addVehicle, drivers } = useVehicles();
  const { CURRENCIES, COUNTRIES_CONFIG, currentCurrency } = useCurrency();
  const navigate = useNavigate();
  // Un partenaire du seul secteur activités & loisirs ne publie ni véhicule
  // ni chauffeur (précision de l'exploitant, 2026-09-14) : l'assistant
  // véhicule/chauffeur ne le concerne pas, il va droit au formulaire activité.
  useEffect(() => {
    if (user && estUniquementLoisirs(user)) navigate("/vendor/submit-activity", { replace: true });
    else if (user && estUniquementPieces(user)) navigate("/vendor/submit-part", { replace: true });
  }, [user, navigate]);

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [result, setResult] = useState(null); // { status, score, errors, warnings, vehicleName }

  // Photos : { id, preview (dataURL), name, size }
  const [photos, setPhotos] = useState([]);
  const MAX_PHOTOS = 20;   // aligné sur MAX_VEHICLE_IMAGES (serveur)
  const fileInputRef = useRef(null);

  // ── Étape 1 : Identité du partenaire ────────────────────────────────────────
  // Préremplie directement depuis les informations déjà connues du compte
  // (nom/prénom/téléphone/type de vendeur saisis à l'inscription) — le
  // partenaire n'a plus à retaper ce qu'il a déjà donné, juste à vérifier/
  // ajuster ville et adresse (propres à chaque annonce, jamais sur le compte).
  const [identity, setIdentity] = useState(() => ({
    typePubliant: user?.sellerType || "particulier",   // particulier | entreprise | professionnel
    nom:          user?.lastName  || "",
    prenom:       user?.firstName || "",
    nomEntreprise:"",
    telephone:    user?.phone     || "",
    ville:        "",
    adresse:      "",
  }));
  const [geoLocating, setGeoLocating] = useState(false);
  // Point GPS lu par « Utiliser ma position » (2026-12-16) : il était jeté —
  // seule l'adresse texte restait, regéocodée à la publication (souvent en
  // vain au Maroc) : 349 annonces publiées sur 458 n'avaient aucune
  // coordonnée, donc ni frais de livraison calculés ni « Près de moi ».
  const [pointGps, setPointGps] = useState(null); // { lat, lng, ville, adresse }

  // ── Entreprises du partenaire (facultatif) ─────────────────────────────────
  // Un partenaire multi-entités choisit ici quelle entreprise publie l'annonce —
  // son pays prime alors sur celui du compte (voir vehicleController.createVehicle).
  // Chargé une seule fois, jamais bloquant si la requête échoue (formulaire
  // toujours utilisable sans entreprise déclarée, comportement historique).
  // L'entreprise par défaut (si elle existe) est appliquée automatiquement —
  // le partenaire n'a besoin de rouvrir le sélecteur que pour en choisir une autre.
  const [businesses, setBusinesses] = useState([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState("");

  const applyBusinessToIdentity = (business) => {
    if (!business) return;
    setSelectedBusinessId(business._id);
    setIdentity((p) => ({
      ...p,
      typePubliant: p.typePubliant === "particulier" ? "entreprise" : p.typePubliant,
      // Repli comme les champs voisins : sans lui, une entité sans nom
      // posait `null` ici, et `identity.nomEntreprise.trim()` levait une
      // exception dès le premier « Suivant » — écran d'erreur, rechargement.
      nomEntreprise: business.companyName || p.nomEntreprise,
      // « — » = ville non renseignée (entreprise par défaut créée par le
      // serveur, utils/ensureDefaultPartnerBusiness.js) : jamais préremplie.
      ville: (business.ville && business.ville !== "—" ? business.ville : "") || p.ville,
      adresse: business.adresse || p.adresse,
      telephone: business.contactTel || p.telephone,
      nom: business.contactNom || p.nom,
    }));
  };

  useEffect(() => {
    api.get("/api/partner/businesses")
      .then((res) => {
        const list = res.businesses || [];
        setBusinesses(list);
        const def = list.find((b) => b.isDefault);
        if (def) applyBusinessToIdentity(def);
      })
      .catch(() => {});
  }, []);

  // Pré-remplissage indicatif téléphonique + ville par géolocalisation IP —
  // silencieux, jamais le numéro complet, jamais si déjà renseigné par
  // l'utilisateur (ex: retour en arrière dans le formulaire).
  useEffect(() => {
    if (identity.telephone || identity.ville) return;
    lireGeo()
      .then((d) => {
        if (!d?.country) return;
        setIdentity((p) => ({
          ...p,
          telephone: p.telephone || (CALLING_CODES[d.country] ? `${CALLING_CODES[d.country]} ` : p.telephone),
          ville: p.ville || d.city || p.ville,
        }));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Utiliser ma position" — GPS + reverse-geocode, plus précis que l'IP pour
  // la ville et surtout pour l'adresse exacte (jamais déductible d'une IP).
  const useMyLocation = () => {
    setGeoLocating(true);
    getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude, lng = pos.coords.longitude;
        const r = await reverseGeocode(lat, lng);
        if (r?.address || r?.city) {
          setIdentity((p) => ({ ...p, ville: r.city || p.ville, adresse: r.address || p.adresse }));
          setPointGps({ lat, lng, ville: r.city || identity.ville, adresse: r.address || identity.adresse });
          success("Position détectée — vérifiez les champs pré-remplis.");
        } else {
          // Adresse introuvable : le point reste utile (frais de livraison,
          // proximité) — l'adresse que le partenaire va saisir désigne ce lieu.
          setPointGps({ lat, lng, libre: true });
          error("Position enregistrée, mais l'adresse n'a pas pu être retrouvée : saisissez-la.");
        }
        setGeoLocating(false);
      },
      (err) => { error(messageErreurPosition(err)); setGeoLocating(false); },
      // Haute précision : c'est l'adresse du véhicule (repli automatique en
      // précision normale si elle échoue, voir utils/geo.js).
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  // ── Étape 2 : Type d'annonce
  // ?type=chauffeur (lien de la redirection après inscription et des
  // relances) : le type est présélectionné.
  const [adType, setAdType] = useState(() => {
    try { const t = new URLSearchParams(window.location.search).get("type"); return ["location", "vente", "chauffeur"].includes(t) ? t : ""; } catch { return ""; }
  }); // "location" | "vente" | "chauffeur"

  // Documents d'un profil chauffeur (identité + permis) : joints DANS ce
  // formulaire, à l'étape 6, sans vérification préalable — pour un
  // particulier, ce sont sa vérification (décision de l'exploitant,
  // 2026-09-15). L'ancien récapitulatif renvoyait vers /kyc avant même de
  // commencer : un compte réel y est resté bloqué cinq jours.

  // ── Leasing (LOA — pour vente uniquement)
  const [leasing, setLeasing] = useState({
    disponible:    false,
    apportInitial: "",
    mensualite:    "",
    duree:         36,
    tauxInteret:   8,
    description:   "",
    // Fiche complète (2026-12-13) : organisme, frais de dossier, option
    // d'achat, kilométrage annuel et km supplémentaire obligatoires.
    organisme:     "",
    fraisDossier:  "",
    optionAchat:   "",
    kmAnnuel:      "",
    prixKmSup:     "",
  });

  // ── Crédit classique (financement bancaire — pour vente uniquement)
  const [credit, setCredit] = useState({
    disponible:    false,
    apportInitial: "",
    mensualite:    "",
    duree:         36,
    tauxInteret:   8,
    description:   "",
    organisme:     "",
    fraisDossier:  "",
  });

  // ── Données véhicule
  const [vehicle, setVehicle] = useState({
    title: "", marque: "", modele: "", annee: new Date().getFullYear(),
    etat: "Bon état", couleur: "",
    carburant: "Essence", transmission: "Automatique",
    nombrePlaces: 5, nombrePortes: 4, climatisation: true, withDriver: false,
    kilometrage: "",
    pricePerDay: "", priceForSale: "", caution: "", pricePerMonth: "", pricePerWeek: "",
    rentalDurationType: "les_deux", // courte | longue | les_deux — location uniquement
    ageMin: 21, permisRequis: true, assuranceOptionnelle: true, dureeMinLocation: 1, instantBook: false,
    // Fiche location complète (2026-12-12) : obligatoires, affichés au client.
    // null = pas encore choisi (le formulaire refuse d'avancer).
    kmIllimite: null, kmParJour: "", prixKmSup: "", fuelPolicy: "", insuranceIncluded: null, franchise: "",
    permisAnneesMin: "",
    livraisonActive: null, livraisonForfait: "", livraisonRayonVilleKm: 15, livraisonPrixKm: "", livraisonRayonMaxKm: "",
    // Fiche vente complète (2026-12-12) : obligatoires, affichées à l'acheteur.
    statutAdministratif: "", carteGriseAuNom: null, nombreProprietaires: "", carnetEntretien: null, accidentDeclare: null,
    puissanceFiscale: "", visiteTechniqueValide: null, visiteTechniqueDate: "",
    vin: "", miseEnCirculation: "", equipements: [],
    prixNegociable: null, repriseAcceptee: null, garantieMois: "",
    essaiCreneaux: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "09:00", fin: "18:00" },
    conditionsLocation: "", conditionsVente: "",
    description: "", images: [""],
    // "" = automatique (chaque visiteur voit sa propre devise détectée par
    // IP/GPS, comportement par défaut) — une valeur explicite fige
    // l'affichage de CETTE annonce dans cette devise pour tous les visiteurs,
    // quel que soit leur pays (voir Vehicle.currency, PriceTag pinnedCurrency).
    // Distinct de `priceCurrency` ci-dessous, qui ne sert qu'à la saisie.
    currency: "",
  });

  // ── Devise de saisie du prix : tous les montants de l'annonce (prix,
  // caution, tarifs, leasing, crédit, tarifs chauffeur) restent dans cette
  // devise et partent avec `prixDevise` — aucun calcul en USD (zéro
  // conversion, 2026-12-06). `priceEntry*` garde le texte tapé.
  // Devise de saisie par défaut = celle du pays du partenaire (audit
  // 2026-11-30). Elle valait « USD » : un loueur marocain qui tapait 300 sans
  // toucher au menu publiait à 300 $/jour (≈ 2 975 DH). Brouillon restauré :
  // sa devise reprend la main (voir plus bas).
  const [priceCurrency, setPriceCurrency] = useState(() =>
    COUNTRIES_CONFIG.find((c) => c.code === user?.country)?.currency || currentCurrency?.code || "MAD");
  const [priceEntryPerDay, setPriceEntryPerDay] = useState("");
  const [priceEntryForSale, setPriceEntryForSale] = useState("");
  // Bug réel corrigé (audit) : la caution était étiquetée "USD" dans le
  // formulaire mais n'appliquait jamais la même conversion que pricePerDay/
  // priceForSale — un partenaire tapant sa caution dans sa devise locale (ex:
  // 8000 MAD) la voyait stockée telle quelle, traitée ensuite comme 8000 USD
  // partout (affichage ET Booking.cautionAmount, un vrai montant financier).
  // Même mécanique que le prix désormais : `cautionEntry` garde le nombre
  // brut tapé (dans priceCurrency, partagée avec le prix).
  const [cautionEntry, setCautionEntry] = useState("");
  // Tarifs chauffeur — même mécanique que pricePerDay/priceForSale/caution
  // ci-dessus (aucune n'existait pour le chauffeur avant ce correctif : les
  // 3 tarifs étaient jusqu'ici imposés en USD, sans sélecteur de devise).
  const [tarifEntry,            setTarifEntry]            = useState("");
  const [tarifDemiJourneeEntry, setTarifDemiJourneeEntry]  = useState("");
  const [tarifHeureEntry,       setTarifHeureEntry]        = useState("");
  const [tarifMoisEntry,        setTarifMoisEntry]         = useState("");
  // Tarif mensuel facultatif du véhicule (2026-09-16) — même mécanique que la caution.
  const [pricePerMonthEntry,    setPricePerMonthEntry]     = useState("");
  const [pricePerWeekEntry,     setPricePerWeekEntry]      = useState(""); // tarif semaine facultatif (2026-09-17)

  const DRIVER_ENTRY_FIELDS = { tarif: setTarifEntry, tarifDemiJournee: setTarifDemiJourneeEntry, tarifHeure: setTarifHeureEntry, tarifMois: setTarifMoisEntry };

  const handlePriceEntryChange = (field, raw) => {
    if (field === "pricePerDay") setPriceEntryPerDay(raw);
    else if (field === "priceForSale") setPriceEntryForSale(raw);
    else if (field === "caution") setCautionEntry(raw);
    else if (field === "pricePerMonth") setPricePerMonthEntry(raw);
    else if (field === "pricePerWeek") setPricePerWeekEntry(raw);
    else if (DRIVER_ENTRY_FIELDS[field]) DRIVER_ENTRY_FIELDS[field](raw);
    const setTarget = DRIVER_ENTRY_FIELDS[field] ? setDrv : setVeh;
    if (raw === "" || isNaN(Number(raw))) { setTarget(field, ""); return; }
    const num = Number(raw);
    // Le montant reste dans la devise tapée, envoyée avec `prixDevise`
    // (zéro conversion, 2026-12-06) — véhicule comme chauffeur.
    setTarget(field, num);
  };

  // Récapitulatif : le montant TEL QUE SAISI, avec sa devise — jamais l'USD
  // de stockage sans devise (« 30,25 /jour » pour 300 DH saisis).
  const symbolePrix = CURRENCIES.find((c) => c.code === priceCurrency)?.symbol || priceCurrency;
  const montantSaisi = (saisi, valeur) => {
    const m = saisi !== "" && saisi != null && !isNaN(Number(saisi)) ? saisi : valeur;
    return `${fmt(m)} ${symbolePrix}`;
  };

  // Chauffeur, location et vente : prix dans la devise du pays, sans choix
  // (zéro conversion, 2026-12-12) — un brouillon resté sur une autre devise y revient.
  const devisePays = COUNTRIES_CONFIG.find((c) => c.code === user?.country)?.currency || null;
  useEffect(() => {
    if ((adType === "chauffeur" || adType === "location" || adType === "vente") && devisePays && priceCurrency !== devisePays) setPriceCurrency(devisePays);
  }, [adType, devisePays, priceCurrency]);
  const exempleTarif = (k) => {
    const table = adType === "location" ? EXEMPLES_TARIFS_LOCATION : adType === "vente" ? EXEMPLES_TARIFS_VENTE : EXEMPLES_TARIFS_CHAUFFEUR;
    const v = table[priceCurrency]?.[k];
    return v ? `Ex : ${v}` : "";
  };

  // ── Données chauffeur
  // ── Outils de palier du secteur chauffeur ───────────────────────────────
  // Vides = comportement d'avant, à l'identique. Le serveur refuse de les
  // POSER sans le palier qui les ouvre, et son message nomme ce palier :
  // inutile de masquer les champs ici, où l'on ignore le palier réel.
  const [zonesTarif, setZonesTarif] = useState([]);
  const setZoneTarifField = (i, champ, valeur) =>
    setZonesTarif((prev) => prev.map((z, idx) => (idx === i ? { ...z, [champ]: valeur } : z)));
  const [dispo, setDispo] = useState({ active: false, dureeMinMois: 3, dureeMaxMois: 12, paliers: [], conditions: "" });
  // Transfert à prix fixe (2026-11-30) : aéroport ↔ ville, gare… un prix par
  // trajet, saisi dans la devise de l'annonce comme les autres tarifs.
  const [transfert, setTransfert] = useState({ actif: false, libelle: "", prixEntry: "", dureeHeures: 2 });
  // Prix du transfert dans la devise de l'annonce, tel que tapé (zéro conversion).
  const prixTransfert = transfert.prixEntry !== "" && !isNaN(Number(transfert.prixEntry)) ? Number(transfert.prixEntry) : null;
  const setPalierDispo = (i, champ, valeur) =>
    setDispo((p) => ({ ...p, paliers: p.paliers.map((x, idx) => (idx === i ? { ...x, [champ]: valeur } : x)) }));

  // Chauffeur particulier : c'est lui-même, son nom est déjà connu du compte
  // (une société saisit celui de son chauffeur).
  const chauffeurEstLeCompte = !["entreprise", "concessionnaire"].includes(user?.entityType || user?.sellerType);
  const [driver, setDriver] = useState({
    firstName: chauffeurEstLeCompte ? (user?.firstName || "") : "",
    lastName: chauffeurEstLeCompte ? (user?.lastName || "") : "",
    title: "", telephone: "",
    // Proposé aussi à l'embauche (CDD/CDI) : rend le CV obligatoire (24/12/2026).
    proposeEmploi: false,
    tarif: "", tarifDemiJournee: "", tarifHeure: "", tarifMois: "",
    disponibilite: "Temps plein", zone: "", ville: "",
    experience: "", langues: ["Français"],
    permisCategorie: ["B"], vehiculePersonnel: false, typeVehicule: "",
    description: "", images: [""],
    // Fiche complète (2026-12-12). Plus de « devise d'affichage » : les prix
    // sont dans la devise du pays (zéro conversion).
    experienceAnnees: "", permisExpiration: "",
    heuresParJournee: 8, tarifHeureSup: "",
    horaires: { jours: [], debut: "08:00", fin: "20:00", nuit: false },
    villesCouvertes: [], longueDistance: false,
    vehicule: { marque: "", modele: "", annee: "", places: "", bagages: "", climatisation: true },
    // null = pas encore répondu : la question est obligatoire.
    inclus: { carburant: null, peage: null, parking: null },
    attente: { gratuiteMinutes: 15, prixHeure: "" },
    options: [],
  });
  // CV exigé seulement si le chauffeur est proposé au mois ou à l'embauche
  // (même règle que le serveur, constants/documentsPartenaire.js cvRequis).
  const cvExige = !!driver.proposeEmploi || Number(driver.tarifMois) > 0;
  // Société (gérant + chauffeurs) : textes adressés au gérant, pièces du chauffeur.
  const estSociete = ["entreprise", "concessionnaire"].includes(user?.entityType || user?.sellerType) || identity.typePubliant === "entreprise";
  // Pièces du véhicule (profil « avec véhicule ») et autorisation de transport
  // (professionnel) : privées, vues par l'administration seulement.
  const [vehDocs, setVehDocs] = useState({ carteGrise: null, assurance: null, visiteTechnique: null });
  const [autorisationTransport, setAutorisationTransport] = useState(null);
  const setDrvObjet = (objet, champ, valeur) => setDriver((p) => ({ ...p, [objet]: { ...p[objet], [champ]: valeur } }));
  const basculer = (liste, v) => (liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v]);

  // Photo de profil du chauffeur — distincte des photos du véhicule (`photos`
  // plus bas) : toujours exigée, que le chauffeur ait son propre véhicule ou non.
  const [driverProfilePhoto, setDriverProfilePhoto] = useState(null);
  // CV du chauffeur (PDF ou image scannée) — obligatoire seulement s'il est
  // proposé au mois ou à l'embauche (24/12/2026), consultable par un employeur.
  const [driverCv, setDriverCv] = useState(null);
  const [driverCvName, setDriverCvName] = useState("");

  // Pièce d'identité + permis du chauffeur (restructuration 2026-09, même
  // principe que la réservation client) : joints directement à la création du
  // profil — remplace l'ancien aller-retour bloquant par /kyc (voir
  // driverController.processDriverDocuments). Le profil est publié dès que le
  // dossier du partenaire est complet (2026-12-16), sinon il attend la pièce.
  const [driverIdType, setDriverIdType] = useState("cni");
  const [driverIdFront, setDriverIdFront] = useState(null);
  const [driverIdBack, setDriverIdBack] = useState(null);
  const [driverLicenseFront, setDriverLicenseFront] = useState(null);
  const [driverLicenseBack, setDriverLicenseBack] = useState(null);

  const [errors, setErrors] = useState({});
  // Parcours véhicule : identité et type repliés en tête de la 1re étape.
  const [identiteOuverte, setIdentiteOuverte] = useState(false);
  const [typeOuvert, setTypeOuvert] = useState(false);

  // ── Brouillon (sauvegarde automatique) ──────────────────────────────────
  // Bug réel corrigé (audit) : aucune persistance en cours de saisie — une
  // fermeture d'onglet/rafraîchissement accidentel pendant les 7 étapes
  // faisait tout perdre. Les photos (base64, potentiellement plusieurs Mo)
  // et driverProfilePhoto/driverCv sont volontairement EXCLUS du brouillon
  // pour ne pas saturer le quota localStorage (~5-10 Mo) — seuls les champs
  // texte/nombre sont restaurés, l'utilisateur ré-ajoute ses photos.
  // AuthContext stocke tel quel ce que renvoie l'API (`user.id`, pas `user._id`
  // comme le document Mongo brut) — bug trouvé en test E2E réel : la première
  // version de ce correctif utilisait user?._id, toujours undefined ici,
  // désactivant silencieusement toute la fonctionnalité.
  const userId = user?.id || user?._id;
  const DRAFT_KEY = `vit_vendor_draft_v1_${userId || "anon"}`;
  // Bug réel corrigé (audit régression) : ce flag n'était pas scopé par
  // compte comme DRAFT_KEY ci-dessus — sur un poste partagé, un utilisateur B
  // qui se connecte après qu'un utilisateur A a entamé (puis abandonné) une
  // publication chauffeur héritait du flag de A, se retrouvant bloqué sur
  // l'étape "permis de conduire" en KYC.jsx après une simple vérification
  // d'identité sans aucun rapport avec un profil chauffeur.
  const DRIVER_INTENT_KEY = `vit_driver_intent_${userId || "anon"}`;
  const draftRestoredRef = useRef(false);

  useEffect(() => {
    if (!userId || draftRestoredRef.current) return;
    draftRestoredRef.current = true;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (!d || typeof d !== "object") return;
      // formatEtapes 3 = véhicule et chauffeur en 4 étapes ; 2 = véhicule en 4
      // étapes, chauffeur encore en 7 ; absent = véhicule en 7 étapes.
      if (d.step) {
        const page = d.formatEtapes === 3 ? d.step
          : d.adType === "chauffeur" ? PAGE_ANCIENNE_ETAPE_CHAUFFEUR[d.step]
          : d.formatEtapes === 2 ? d.step : PAGE_ANCIENNE_ETAPE[d.step];
        setStep(Math.min(Math.max(page || 1, 1), 4));
      }
      if (d.adType !== undefined) setAdType(d.adType);
      if (d.identity) setIdentity((p) => ({ ...p, ...d.identity }));
      if (d.selectedBusinessId) setSelectedBusinessId(d.selectedBusinessId);
      // Brouillon d'avant le 2026-12-06 (sans `formatSaisie`) : prix du
      // véhicule en USD → repris des montants tapés ; apport et mensualité en
      // USD → vidés (à ressaisir) plutôt que lus dans la devise.
      const ancienVeh = d.formatSaisie !== 2;
      const sansMontants = (f) => (ancienVeh ? { ...f, apportInitial: "", mensualite: "", fraisDossier: "", optionAchat: "", prixKmSup: "" } : f);
      const tapeVeh = (x) => (x !== undefined && x !== "" && !isNaN(Number(x)) ? Number(x) : "");
      if (d.leasing) setLeasing((p) => ({ ...p, ...sansMontants(d.leasing) }));
      if (d.credit) setCredit((p) => ({ ...p, ...sansMontants(d.credit) }));
      if (d.vehicle) setVehicle((p) => ({
        ...p, ...d.vehicle,
        // Brouillon d'avant la fiche vente : créneaux par défaut.
        essaiCreneaux: d.vehicle.essaiCreneaux?.jours ? d.vehicle.essaiCreneaux : p.essaiCreneaux,
        ...(ancienVeh ? {
          pricePerDay: tapeVeh(d.priceEntryPerDay), priceForSale: tapeVeh(d.priceEntryForSale), caution: tapeVeh(d.cautionEntry),
          pricePerMonth: tapeVeh(d.pricePerMonthEntry), pricePerWeek: tapeVeh(d.pricePerWeekEntry),
        } : {}),
      }));
      if (d.priceCurrency) setPriceCurrency(d.priceCurrency);
      if (d.priceEntryPerDay !== undefined) setPriceEntryPerDay(d.priceEntryPerDay);
      if (d.priceEntryForSale !== undefined) setPriceEntryForSale(d.priceEntryForSale);
      if (d.cautionEntry !== undefined) setCautionEntry(d.cautionEntry);
      if (d.pricePerMonthEntry !== undefined) setPricePerMonthEntry(d.pricePerMonthEntry);
      if (d.pricePerWeekEntry !== undefined) setPricePerWeekEntry(d.pricePerWeekEntry);
      if (d.tarifMoisEntry !== undefined) setTarifMoisEntry(d.tarifMoisEntry);
      if (d.tarifEntry !== undefined) setTarifEntry(d.tarifEntry);
      if (d.tarifDemiJourneeEntry !== undefined) setTarifDemiJourneeEntry(d.tarifDemiJourneeEntry);
      if (d.tarifHeureEntry !== undefined) setTarifHeureEntry(d.tarifHeureEntry);
      if (d.driver) {
        // Brouillon d'avant le 2026-12-06 : tarifs chauffeur en USD, sans le
        // montant tapé. Vidés (à ressaisir) plutôt que lus dans la devise.
        const ancien = d.tarifEntry === undefined;
        const tarifs = ancien ? { tarif: "", tarifDemiJournee: "", tarifHeure: "", tarifMois: "" } : {};
        if (ancien) setTarifMoisEntry("");
        setDriver((p) => ({ ...p, ...d.driver, ...tarifs }));
      }
      success("Brouillon restauré — pensez à réajouter vos photos.");
    } catch { /* brouillon corrompu — ignoré silencieusement */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [DRAFT_KEY, userId]);

  useEffect(() => {
    if (!userId) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          formatSaisie: 2, // montants dans la devise tapée (2026-12-06)
          formatEtapes: 3, // véhicule et chauffeur en 4 étapes (2026-12-22)
          step, adType, identity, selectedBusinessId, leasing, credit, vehicle,
          priceCurrency, priceEntryPerDay, priceEntryForSale, cautionEntry, pricePerMonthEntry, pricePerWeekEntry, tarifMoisEntry,
          tarifEntry, tarifDemiJourneeEntry, tarifHeureEntry, driver,
        }));
      } catch { /* quota plein — tant pis, brouillon simplement pas sauvegardé */ }
    }, 600);
    return () => clearTimeout(t);
  }, [userId, DRAFT_KEY, step, adType, identity, selectedBusinessId, leasing, credit, vehicle, priceCurrency, priceEntryPerDay, priceEntryForSale, cautionEntry, pricePerMonthEntry, pricePerWeekEntry, tarifMoisEntry, tarifEntry, tarifDemiJourneeEntry, tarifHeureEntry, driver]);

  // Un compte qui ne couvre qu'UN de ces métiers (loueur, vendeur ou
  // chauffeur seul) n'a pas de type à choisir : la 1re étape s'ouvre dessus.
  // Après la restauration du brouillon (même passage d'effets, déclaré après).
  useEffect(() => {
    if (adType || !user) return;
    const couverts = [["location", "loueur"], ["vente", "vendeur"], ["chauffeur", "chauffeur"]].filter(([, sec]) => couvreSecteur(user, sec));
    if (couverts.length === 1) setAdType(couverts[0][0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const clearDraft = () => {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  };

  const isPartner = !!user && ["partenaire", "admin"].includes(user.role);

  // Redirections via effect — jamais pendant le render (évite removeChild en StrictMode)
  useEffect(() => {
    if (!user) return;
    if (!token) {
      error("Session expirée ou incomplète. Reconnectez-vous pour publier.");
      navigate("/login", { replace: true });
    } else if (!isPartner) {
      error("Compte partenaire requis pour publier des annonces.");
      navigate("/register?role=partenaire", { replace: true });
    }
  }, [user, token, isPartner]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Garde d'accès ──────────────────────────────────────────────────────────
  if (!user) {
    return (
      <div className={styles.page}>
        <div className={styles.accessCard}>
          <div className={styles.accessIcon}><Lock size={40} aria-hidden="true" /></div>
          <h2>Connexion requise</h2>
          <p>Vous devez être connecté pour publier une annonce.</p>
          <button className={styles.primaryBtn} onClick={() => navigate("/login?returnTo=/vendor")}>
            Se connecter
          </button>
        </div>
      </div>
    );
  }

  if (!token || !isPartner) {
    // useEffect gère la redirection ; on évite tout rendu de formulaire
    return (
      <div className={styles.page}>
        <div className={styles.accessCard}>
          <div className={styles.accessIcon}><Handshake size={40} aria-hidden="true" /></div>
          <h2>Accès restreint</h2>
          <p>Seuls les partenaires peuvent publier des annonces.</p>
          <button className={styles.primaryBtn} onClick={() => navigate("/register?role=partenaire")}>
            Devenir partenaire
          </button>
        </div>
      </div>
    );
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────
  const setId   = (field, val) => setIdentity(p => ({ ...p, [field]: val }));
  const setVeh  = (field, val) => setVehicle(p => ({ ...p, [field]: val }));
  const setDrv  = (field, val) => setDriver(p => ({ ...p, [field]: val }));

  const handleVehChange = (e) => {
    const { name, value, type, checked } = e.target;
    setVehicle(p => ({
      ...p,
      [name]: type === "checkbox" ? checked
        : ["nombrePlaces","nombrePortes","annee","ageMin","dureeMinLocation","pricePerDay","priceForSale","caution","kilometrage"].includes(name)
          ? value === "" ? "" : Number(value)
          : value,
    }));
  };

  const handleDrvChange = (e) => {
    const { name, value, type, checked } = e.target;
    setDriver(p => ({
      ...p,
      [name]: type === "checkbox" ? checked
        : ["tarif","tarifDemiJournee","tarifHeure"].includes(name) ? (value === "" ? "" : Number(value))
        : value,
    }));
  };

  const toggleLangue = (lang) => {
    setDriver(p => ({
      ...p,
      langues: p.langues.includes(lang)
        ? p.langues.filter(l => l !== lang)
        : [...p.langues, lang],
    }));
  };

  // ── Gestion photos réelles ───────────────────────────────────────────────
  // Recompresse côté client (redimensionnement + JPEG qualité 0.78) avant conversion
  // en base64 : une photo de téléphone (3 à 8 Mo) dépasse vite, à plusieurs, la
  // limite de taille de requête du serveur (413) une fois envoyée en base64 —
  // ce qui se manifestait comme une erreur "impossible de joindre le serveur"
  // totalement opaque pour l'utilisateur.
  const MAX_DIMENSION = 1600;
  // Bug réel corrigé (audit, voir AdminPanel.jsx/VendorDashboard.jsx) : un
  // canvas "tainted" (image chargée depuis une URL externe sans CORS) fait
  // lever toDataURL() une SecurityError SYNCHRONE dans img.onload, jamais
  // catchée — la Promise ne se réglait alors JAMAIS, bloquant indéfiniment
  // l'appelant. Latent ici (dataUrl vient normalement d'un FileReader, donc
  // toujours same-origin) mais corrigé par cohérence/défense en profondeur.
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
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl); // recompression impossible → garder l'original
      img.src = dataUrl;
    });

  // Vignette dédiée (~480px, qualité 0.6) pour les vues liste (catalogue,
  // favoris, mes annonces) — la photo de couverture recompressée en 1600px/0.78
  // pèse encore plusieurs centaines de Ko ; multipliée par le nombre de
  // véhicules d'une page catalogue, ça se traduisait par des Mo de JSON et des
  // chargements interminables. Voir server/services/vehicleScoring.js.
  const THUMB_MAX_DIMENSION = 480;
  const compressThumbnail = (dataUrl) =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const scale = Math.min(1, THUMB_MAX_DIMENSION / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width  = Math.round(img.width  * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.6));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });

  const readFile = (file) =>
    new Promise((resolve) => {
      if (!file.type.startsWith("image/")) return resolve(null);
      if (file.size > 5 * 1024 * 1024) return resolve(null); // max 5 Mo
      const reader = new FileReader();
      reader.onload = async (e) => {
        const compressed = await compressImage(e.target.result);
        resolve({ id: `${file.name}-${Date.now()}`, preview: compressed, name: file.name, size: file.size });
      };
      reader.readAsDataURL(file);
    });

  const addFiles = async (files) => {
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) return;
    const toProcess = Array.from(files).slice(0, remaining);
    const results = await Promise.all(toProcess.map(readFile));
    const valid = results.filter(Boolean);
    setPhotos(prev => [...prev, ...valid]);
  };

  const removePhoto = (id) => setPhotos(prev => prev.filter(p => p.id !== id));

  const handleFileInput = (e) => addFiles(e.target.files);

  // ── Photo de profil chauffeur (fichier unique, distinct des photos véhicule) ──
  const handleProfilePhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const compressed = await compressImage(ev.target.result);
      setDriverProfilePhoto(compressed);
    };
    reader.readAsDataURL(file);
  };

  // ── CV chauffeur (PDF ou image, pas de recompression — un PDF resterait un PDF) ──
  const MAX_CV_MB = 8;
  const handleCvFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf = file.type === "application/pdf";
    const isImg = file.type.startsWith("image/");
    if (!isPdf && !isImg) { error("CV : PDF ou image uniquement."); return; }
    if (file.size > MAX_CV_MB * 1024 * 1024) { error(`CV trop volumineux (max ${MAX_CV_MB} Mo).`); return; }
    const reader = new FileReader();
    reader.onload = (ev) => { setDriverCv(ev.target.result); setDriverCvName(file.name); };
    reader.readAsDataURL(file);
  };

  // ── Pièce d'identité / permis chauffeur (restructuration 2026-09) ────────
  const handleDriverDocFile = (e, setter) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { error("Format non autorisé. Utilisez JPG, PNG ou WebP."); return; }
    if (file.size > 6 * 1024 * 1024) { error("Fichier trop volumineux (max 6 Mo)."); return; }
    const reader = new FileReader();
    reader.onload = (ev) => setter(ev.target.result);
    reader.readAsDataURL(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  // ─── Validation par étape ────────────────────────────────────────────────────
  // Un champ absent ou `null` ne doit pas faire tomber l'assistant : la
  // validation sert justement à traiter les valeurs incomplètes. Seize appels à
  // `.trim()` et `.length` s'y faisaient à nu — il suffisait qu'une seule valeur
  // vienne `null` de la base ou d'un brouillon ancien pour que le clic sur
  // « Suivant » lève une exception, remplace l'écran par la page d'erreur et
  // oblige à tout recharger, saisie perdue.
  const txt = (v) => String(v ?? "").trim();
  const liste = (v) => (Array.isArray(v) ? v : []);

  // `s` : étape à contrôler (l'étape affichée par défaut). La publication
  // contrôle TOUTES les étapes (2026-12-16) : un brouillon restauré ouvre
  // directement l'étape où il s'était arrêté, sans repasser par les
  // précédentes — un ancien brouillon chauffeur sans jours de disponibilité
  // allait ainsi jusqu'au serveur, qui refusait la publication.
  const erreursEtape = (s) => {
    const e = {};
    if (s === 1) {
      if (identity.typePubliant !== "particulier" && !txt(identity.nomEntreprise))
        e.nomEntreprise = "Nom de structure requis";
      if (identity.typePubliant === "particulier" && !txt(identity.prenom))
        e.prenom = "Prénom requis";
      if (!txt(identity.nom))       e.nom       = "Nom requis";
      if (!txt(identity.telephone)) e.telephone = "Téléphone requis";
      if (!txt(identity.ville))     e.ville     = "Ville requise";
      if (!txt(identity.adresse))   e.adresse   = "Adresse requise (utilisée pour le calcul de livraison)";
    }
    if (s === 2) {
      if (!adType) e.adType = "Choisissez un type d'annonce";
      // Un brouillon peut porter un type choisi avant un changement de secteur.
      const secteurDuType = { location: "loueur", vente: "vendeur", chauffeur: "chauffeur" }[adType];
      if (secteurDuType && !couvreSecteur(user, secteurDuType)) e.adType = `Votre compte ne couvre pas le secteur ${SECTEUR_LABELS[secteurDuType]} — demandez son ajout depuis « Mes secteurs ».`;
    }
    if (s === 3) {
      if (adType !== "chauffeur") {
        if (!txt(vehicle.title))  e.title  = "Titre requis";
        if (!txt(vehicle.marque)) e.marque = "Marque requise";
        if (!txt(vehicle.modele)) e.modele = "Modèle requis";
      } else {
        if (!txt(driver.firstName)) e.firstName = "Prénom requis";
        if (!txt(driver.lastName))  e.lastName  = "Nom requis";
        if (!txt(driver.title))     e.title     = "Titre du service requis";
        if (!txt(driver.experience))e.experience= "Expérience requise";
        if (!liste(driver.permisCategorie).length) e.permisCategorie = "Sélectionnez au moins une catégorie de permis";
        if (txt(driver.permisExpiration) && new Date(driver.permisExpiration) < new Date())
          e.permisExpiration = "Votre permis est expiré : il ne peut pas servir à publier un profil chauffeur";
      }
    }
    // Fiche vente : kilométrage obligatoire sauf véhicule neuf (2026-12-12).
    if (s === 4 && adType === "vente" && vehicle.etat !== "Neuf") {
      const km = vehicle.kilometrage;
      if (km === "" || km == null || !(Number(km) >= 0)) e.kilometrage = "Indiquez le kilométrage (obligatoire pour un véhicule d'occasion)";
    }
    // Numéro de châssis facultatif : contrôlé seulement s'il est saisi (2026-12-22).
    if (s === 4 && adType === "vente" && txt(vehicle.vin) && !RE_VIN.test(txt(vehicle.vin).toUpperCase().replace(/[\s-]/g, "")))
      e.vin = "Numéro de châssis : 17 lettres et chiffres, sans I, O ni Q";
    if (s === 4 && adType === "chauffeur") {
      if (!txt(driver.ville) && !liste(driver.villesCouvertes).length) e.zone = "Indiquez votre ville principale";
      if (!driver.disponibilite)       e.disponibilite= "Disponibilité requise";
      if (!liste(driver.horaires?.jours).length) e.horaires = "Cochez au moins un jour de disponibilité";
      if (driver.vehiculePersonnel) {
        const v = driver.vehicule || {};
        if (!txt(v.marque) || !txt(v.modele) || !(Number(v.places) > 0))
          e.vehicule = "Décrivez votre véhicule : marque, modèle et nombre de places passagers";
      }
    }
    if (s === 5) {
      if (adType === "location" && (!vehicle.pricePerDay || vehicle.pricePerDay < 1))
        e.pricePerDay = "Prix/jour requis";
      // Fiche location complète (2026-12-12) : mêmes règles que le serveur (utils/ficheLocation.js).
      if (adType === "location") {
        const n = (v) => v !== "" && v != null && Number.isFinite(Number(v));
        if (vehicle.kmIllimite == null) e.kilometrage = "Précisez le kilométrage : illimité ou limité";
        else if (vehicle.kmIllimite === false && !(Number(vehicle.kmParJour) >= 1)) e.kilometrage = "Kilométrage limité : indiquez les km inclus par jour";
        else if (vehicle.kmIllimite === false && !(Number(vehicle.prixKmSup) > 0)) e.kilometrage = "Kilométrage limité : indiquez le prix du kilomètre supplémentaire";
        if (!POLITIQUES_CARBURANT.some(([c]) => c === vehicle.fuelPolicy)) e.fuelPolicy = "Précisez la règle carburant";
        if (vehicle.insuranceIncluded == null) e.insuranceIncluded = "Précisez si l'assurance est incluse dans le prix";
        if (!(Number(vehicle.ageMin) >= 18 && Number(vehicle.ageMin) <= 99)) e.ageMin = "Âge minimum : entre 18 et 99 ans";
        if (!n(vehicle.permisAnneesMin) || Number(vehicle.permisAnneesMin) < 0 || Number(vehicle.permisAnneesMin) > 50) e.permisAnneesMin = "Indiquez les années de permis exigées (0 si aucune)";
        if (vehicle.livraisonActive == null) e.livraison = "Précisez si vous livrez le véhicule au client";
        else if (vehicle.livraisonActive === true && !n(vehicle.livraisonForfait)) e.livraison = "Livraison : indiquez le prix en ville (0 si offerte)";
        else if (vehicle.livraisonActive === true && n(vehicle.livraisonRayonMaxKm) && Number(vehicle.livraisonRayonMaxKm) < Number(vehicle.livraisonRayonVilleKm || 15)) e.livraison = "Livraison : la distance maximale doit être au moins égale au rayon du forfait";
      }
      if (adType === "vente" && (!vehicle.priceForSale || vehicle.priceForSale < 1))
        e.priceForSale = "Prix de vente requis";
      // Fiche vente complète (2026-12-12) : mêmes règles que le serveur (utils/ficheVente.js).
      if (adType === "vente") {
        const n = (v) => v !== "" && v != null && Number.isFinite(Number(v));
        const neuf = vehicle.etat === "Neuf";
        if (!vehicle.statutAdministratif || vehicle.carteGriseAuNom == null) e.statutAdministratif = "Précisez le statut administratif et si la carte grise est à votre nom";
        if ((!neuf && !n(vehicle.nombreProprietaires)) || vehicle.carnetEntretien == null || vehicle.accidentDeclare == null) e.historique = "Précisez l'historique : propriétaires, carnet d'entretien, accident";
        if (!(Number(vehicle.puissanceFiscale) >= 1 && Number(vehicle.puissanceFiscale) <= 100)) e.puissanceFiscale = "Indiquez la puissance fiscale (entre 1 et 100 CV)";
        if (!neuf && vehicle.visiteTechniqueValide == null) e.visiteTechnique = "Précisez si la visite technique est valide";
        if (vehicle.prixNegociable == null || vehicle.repriseAcceptee == null || !n(vehicle.garantieMois) || Number(vehicle.garantieMois) < 0 || Number(vehicle.garantieMois) > 120) e.commercial = "Précisez : prix négociable, reprise, garantie (0 si aucune)";
        const c = vehicle.essaiCreneaux || {};
        if (!(c.jours || []).length) e.essaiCreneaux = "Cochez au moins un jour pour les essais";
        else if (!(c.debut < c.fin)) e.essaiCreneaux = "Essais : l'heure de fin doit suivre l'heure de début";
        // Fiche leasing / crédit (2026-12-13) : mêmes règles que le serveur (utils/ficheLeasing.js).
        if (leasing.disponible) {
          if (!(Number(leasing.mensualite) > 0)) e.leasing = "Leasing : indiquez la mensualité";
          else if (!n(leasing.fraisDossier) || Number(leasing.fraisDossier) < 0) e.leasing = "Leasing : indiquez les frais de dossier (0 s'il n'y en a pas)";
          else if (String(leasing.organisme || "").trim().length < 2) e.leasing = "Leasing : nommez l'organisme financeur (banque ou société de financement)";
          else if (!n(leasing.optionAchat) || Number(leasing.optionAchat) < 0) e.leasing = "Leasing : indiquez le montant de l'option d'achat en fin de contrat";
          else if (!(Number(leasing.kmAnnuel) >= 1000 && Number(leasing.kmAnnuel) <= 200000)) e.leasing = "Leasing : indiquez le kilométrage annuel inclus (1 000 à 200 000 km)";
          else if (!n(leasing.prixKmSup) || Number(leasing.prixKmSup) < 0) e.leasing = "Leasing : indiquez le prix du kilomètre supplémentaire";
        }
        if (credit.disponible) {
          if (!(Number(credit.mensualite) > 0)) e.credit = "Crédit : indiquez la mensualité";
          else if (!n(credit.fraisDossier) || Number(credit.fraisDossier) < 0) e.credit = "Crédit : indiquez les frais de dossier (0 s'il n'y en a pas)";
          else if (String(credit.organisme || "").trim().length < 2) e.credit = "Crédit : nommez l'organisme financeur (banque ou société de financement)";
        }
      }
      // Chauffeur : prix libres, mais au moins UN (2026-11-30, même règle que
      // le serveur) — sans prix, aucune formule n'était réservable.
      if (adType === "chauffeur") {
        const unTarif = [driver.tarif, driver.tarifDemiJournee, driver.tarifHeure, driver.tarifMois].some((t) => Number(t) > 0);
        if (transfert.actif && !(prixTransfert > 0)) e.transfert = "Indiquez le prix du transfert";
        else if (transfert.actif && !txt(transfert.libelle)) e.transfert = "Indiquez le trajet du transfert (ex. « Aéroport ↔ centre-ville »)";
        else if (!unTarif && !(transfert.actif && prixTransfert > 0)) e.tarif = "Indiquez au moins un tarif : sans prix, aucun client ne peut vous réserver";
        const h = Number(driver.heuresParJournee);
        if (!(h >= 1 && h <= 24)) e.heuresParJournee = "Heures comprises dans une journée : entre 1 et 24";
        const i = driver.inclus || {};
        if ([i.carburant, i.peage, i.parking].some((x) => x !== true && x !== false))
          e.inclus = "Précisez ce que comprend votre prix : carburant, péages et parking (inclus ou en plus)";
      }
    }
    if (s === 6) {
      const desc = adType === "chauffeur" ? driver.description : vehicle.description;
      if (txt(desc).length > 0 && txt(desc).length < 10)
        e.description = "Description trop courte (min 10 caractères si renseignée)";
      if (adType === "chauffeur") {
        if (!driverProfilePhoto) e.driverProfilePhoto = "Photo de profil du chauffeur requise";
        if (cvExige && !driverCv) e.driverCv = "CV requis : ce chauffeur est proposé au mois ou à l'embauche";
        if (!driverLicenseFront) e.driverLicenseFront = "Permis de conduire (recto) requis";
        if (driver.vehiculePersonnel && photos.length === 0)
          e.photos = "Au moins 1 photo du véhicule est requise (chauffeur avec véhicule)";
        if (driver.vehiculePersonnel && (!vehDocs.carteGrise || !vehDocs.assurance))
          e.vehDocs = "Avec votre véhicule : joignez la carte grise et l'attestation d'assurance";
      } else if (photos.length === 0) {
        e.photos = "Au moins 1 photo est requise pour votre annonce véhicule";
      }
    }
    return e;
  };

  // Contrôle d'une étape AFFICHÉE : anciennes étapes regroupées sur la page
  // (voir pageVehicule et pageChauffeur).
  const erreursPage = (page) => {
    const pageDe = adType === "chauffeur" ? pageChauffeur : pageVehicule;
    const e = {};
    for (let s = 1; s <= 6; s++) {
      for (const [cle, msg] of Object.entries(erreursEtape(s))) {
        if (pageDe(s, cle) === page && !(cle in e)) e[cle] = msg;
      }
    }
    return e;
  };
  const validate = (page = step) => {
    const e = erreursPage(page);
    setErrors(e);
    if (page === 1) {
      if (CLES_IDENTITE.some((k) => k in e)) setIdentiteOuverte(true);
      if ("adType" in e) setTypeOuvert(true);
    }
    return Object.keys(e).length === 0;
  };

  const next = () => { if (validate()) setStep(s => s + 1); };
  const prev = () => { setErrors({}); setStep(s => Math.max(s - 1, 1)); };

  // ─── Soumission finale ───────────────────────────────────────────────────────
  const handleSubmit = async () => {
    // Bug réel corrigé (audit) : aucune garde de ré-entrance — un double-clic
    // sur "Publier l'annonce" pouvait créer deux annonces véhicule ou deux
    // profils chauffeur pour une seule soumission (seul disabled={submitting}
    // protégeait, insuffisant avant le rendu suivant).
    if (submitting) return;
    // Double-check token before API call
    if (!token) {
      error("Session invalide. Rechargez la page ou reconnectez-vous.");
      navigate("/login", { replace: true });
      return;
    }
    const nbEtapesControlees = etapesDe(adType).length;
    for (let etape = 1; etape <= nbEtapesControlees; etape++) {
      if (!validate(etape)) {
        setStep(etape);
        error(etape === step
          ? "Complétez les champs signalés avant de publier."
          : `Une information manque à l'étape ${etape} : complétez le champ signalé, puis revenez publier.`);
        return;
      }
    }
    setSubmitting(true);

    // Géocodage de l'adresse à la publication — sans coordonnées GPS enregistrées
    // ici, le calcul des frais de livraison (server/services/deliveryFee.js) ne
    // peut jamais s'exécuter côté serveur pour ce véhicule et retombe toujours
    // sur une estimation côté client (voir Booking.jsx). Non bloquant : une
    // adresse introuvable ne doit jamais empêcher la publication de l'annonce.
    // Le point GPS lu sur place prime, tant que l'adresse n'a pas été changée
    // depuis (sinon il désignerait un autre lieu).
    const gpsValable = pointGps && (pointGps.libre || (pointGps.adresse === identity.adresse && pointGps.ville === identity.ville));
    const coordonnees = gpsValable
      ? { lat: pointGps.lat, lng: pointGps.lng }
      : await geocodeAddress(`${identity.adresse}, ${identity.ville}`);

    const contactInfo = {
      ville: identity.ville,
      adresse: identity.adresse,
      coordonnees: coordonnees || undefined,
      contactNom: identity.typePubliant === "particulier"
        ? `${identity.prenom} ${identity.nom}`
        : identity.nomEntreprise || identity.nom,
      contactTel: identity.telephone,
    };

    const imageUrls = photos.map(p => p.preview);
    const thumbnail = photos[0]?.preview ? await compressThumbnail(photos[0].preview) : null;

    try {
      if (adType === "chauffeur") {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch("/api/drivers", {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...driver,
            // Ancien brouillon : la « devise d'affichage » n'existe plus.
            currency: undefined,
            // Zone lisible par la recherche, composée des villes choisies.
            zone: [driver.ville, ...liste(driver.villesCouvertes).filter((v) => v !== driver.ville)].filter(Boolean).join(", ")
              + (driver.longueDistance ? " · longues distances" : "") || driver.zone,
            heuresParJournee: Number(driver.heuresParJournee) || 8,
            tarifHeureSupEntered: driver.tarifHeureSup !== "" && !isNaN(Number(driver.tarifHeureSup)) ? Number(driver.tarifHeureSup) : null,
            tarifHeureSup: driver.tarifHeureSup !== "" && !isNaN(Number(driver.tarifHeureSup)) ? Number(driver.tarifHeureSup) : null,
            experienceAnnees: driver.experienceAnnees !== "" ? Number(driver.experienceAnnees) : null,
            permisExpiration: driver.permisExpiration || null,
            vehicule: driver.vehiculePersonnel ? {
              ...driver.vehicule,
              annee: driver.vehicule.annee !== "" ? Number(driver.vehicule.annee) : null,
              places: driver.vehicule.places !== "" ? Number(driver.vehicule.places) : null,
              bagages: driver.vehicule.bagages !== "" ? Number(driver.vehicule.bagages) : null,
            } : undefined,
            attente: {
              gratuiteMinutes: driver.attente.gratuiteMinutes !== "" ? Number(driver.attente.gratuiteMinutes) : null,
              prixHeure: driver.attente.prixHeure !== "" ? Number(driver.attente.prixHeure) : null,
            },
            ...(driver.vehiculePersonnel ? { vehiculeDocuments: vehDocs } : {}),
            ...(autorisationTransport ? { autorisationTransport } : {}),
            typePubliant: identity.typePubliant,
            businessId: selectedBusinessId || undefined,
            ...contactInfo,
            profilePhoto: driverProfilePhoto,
            cv: driverCv || undefined,
            proposeEmploi: !!driver.proposeEmploi,
            ...(driverIdFront ? { identityDocument: { type: driverIdType, frontImage: driverIdFront, backImage: driverIdBack || undefined } } : {}),
            licenseDocument: { frontImage: driverLicenseFront, backImage: driverLicenseBack || undefined },
            // Photos véhicule uniquement si "avec véhicule" — sinon rien à photographier.
            images: driver.vehiculePersonnel ? imageUrls : [],
            // Montant exact tel que tapé (voir Driver.js tarifEntered — même
            // principe que Vehicle.pricePerDayEntered pour ne jamais perdre de
            // précision à l'aller-retour de conversion).
            tarifEntered:            tarifEntry            !== "" && !isNaN(Number(tarifEntry))            ? Number(tarifEntry)            : null,
            tarifDemiJourneeEntered: tarifDemiJourneeEntry !== "" && !isNaN(Number(tarifDemiJourneeEntry)) ? Number(tarifDemiJourneeEntry) : null,
            tarifHeureEntered:       tarifHeureEntry       !== "" && !isNaN(Number(tarifHeureEntry))       ? Number(tarifHeureEntry)       : null,
            tarifMoisEntered:        tarifMoisEntry        !== "" && !isNaN(Number(tarifMoisEntry))        ? Number(tarifMoisEntry)        : null,
            priceEntryCurrency: priceCurrency,
            // Tarifs, zones et transfert envoyés dans la devise tapée.
            prixDevise: priceCurrency,
            // Une zone sans nom ou sans supplément ne désigne rien : écartée
            // ici plutôt qu'envoyée, sinon le serveur refuserait la
            // publication entière pour une ligne restée vide.
            zonesTarifaires: zonesTarif
              .filter((z) => z.nom.trim() && z.supplementEntry !== "")
              .map((z) => ({
                nom: z.nom.trim(),
                // Montant tapé : fait foi côté serveur (devise du pays de la fiche).
                supplementEntered: Number(z.supplementEntry),
                supplement: Number(z.supplementEntry),
              })),
            miseADisposition: {
              active: dispo.active,
              dureeMinMois: Number(dispo.dureeMinMois) || 1,
              dureeMaxMois: Number(dispo.dureeMaxMois) || 12,
              paliers: dispo.paliers
                .filter((p) => p.aPartirDeMois !== "" && p.remisePourcent !== "")
                .map((p) => ({ aPartirDeMois: Number(p.aPartirDeMois), remisePourcent: Number(p.remisePourcent) })),
              conditions: dispo.conditions.trim() || null,
            },
            forfaitTransfert: {
              actif: transfert.actif && prixTransfert > 0,
              libelle: transfert.libelle.trim() || null,
              prix: prixTransfert,
              prixEntered: transfert.prixEntry !== "" ? Number(transfert.prixEntry) : null,
              dureeHeures: Number(transfert.dureeHeures) || 2,
            },
          }),
        });
        if (res.ok) {
          clearDraft();
          try { localStorage.removeItem(DRIVER_INTENT_KEY); } catch { /* ignore */ }
          const data = await res.json();
          // Bug réel corrigé (audit UX) : le profil chauffeur retombait sur un
          // simple toast + redirection automatique, contrairement à l'annonce
          // véhicule qui affiche un écran de confirmation complet (statut,
          // numéro d'annonce, prochaine étape) — incohérence entre les deux
          // types d'annonce alors que les deux passent par la même validation
          // manuelle admin. Unifié sur le même écran résultat.
          setResult({
            status: data.driver?.status || "pending",
            score: null, errors: [], warnings: [],
            vehicleName: driver.title || `${driver.firstName} ${driver.lastName}`.trim(),
            id: data.driver?._id,
            type: "chauffeur",
            manquants: Array.isArray(data.manquants) ? data.manquants : [],
          });
          return;
        } else {
          const data = await res.json().catch(() => null);
          if (data?.code === "KYC_REQUIRED") {
            // Gate général partenaire "particulier" (compte jamais vérifié du
            // tout, hors sujet chauffeur) — inchangé, redirige vers /kyc.
            const r = refusPublication(data, user);
            try { localStorage.setItem(DRIVER_INTENT_KEY, "1"); } catch { /* ignore */ }
            setRefus({ ...r, lien: "/kyc?next=driver-docs" }); error(r.message);
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else if (data?.code === "FICHE_CHAUFFEUR_INCOMPLETE") {
            error(data.message || "Fiche incomplète : vérifiez les étapes précédentes.");
          } else if (data?.code === "DRIVER_DOCS_REQUIRED") {
            // Restructuration réservation 2026-09 : la pièce d'identité et le
            // permis se joignent désormais directement à CE formulaire (voir
            // driverIdFront/driverLicenseFront ci-dessus) — plus de redirection
            // vers /kyc, juste un message pour corriger l'étape 6 ci-dessus.
            error(data?.message || "Ajoutez votre pièce d'identité et votre permis de conduire ci-dessus pour publier votre annonce.");
          } else if (data?.code === "CERTIFICATION_REQUIRED") {
            // Bug réel corrigé (audit) : redirigeait vers /partner-onboarding,
            // le portail Founding Partner (5 étapes lourdes dont signature LOI
            // + Accord) — alors que la condition réellement vérifiée côté
            // serveur s'obtient en complétant son dossier (pièces du métier,
            // utils/publishingGate.js). Un partenaire
            // professionnel/entreprise qui veut juste publier une annonce
            // chauffeur se retrouvait engagé, sans le comprendre, dans le
            // processus le plus lourd du site — abandon quasi certain.
            const r = refusPublication(data, user);
            setRefus(r); error(r.message);
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            error(data?.message || "Erreur lors de la publication.");
          }
          return;
        }
      } else {
        const saved = await addVehicle({
          ...vehicle,
          type: adType,
          vehicleType: vehicle.vehicleType || "SUV",
          typePubliant: identity.typePubliant,
          businessId: selectedBusinessId || undefined,
          ...contactInfo,
          images: imageUrls,
          thumbnail,
          // Montant exact tel que tapé (voir handlePriceEntryChange plus haut)
          // — évite la perte de précision de l'aller-retour de conversion via
          // l'USD stocké (voir Vehicle.js pricePerDayEntered).
          pricePerDayEntered:  priceEntryPerDay  !== "" && !isNaN(Number(priceEntryPerDay))  ? Number(priceEntryPerDay)  : null,
          priceForSaleEntered: priceEntryForSale !== "" && !isNaN(Number(priceEntryForSale)) ? Number(priceEntryForSale) : null,
          cautionEntered:      cautionEntry      !== "" && !isNaN(Number(cautionEntry))      ? Number(cautionEntry)      : null,
          pricePerMonth:        adType === "location" && vehicle.pricePerMonth !== "" && vehicle.pricePerMonth != null ? Number(vehicle.pricePerMonth) : null,
          pricePerMonthEntered: adType === "location" && pricePerMonthEntry !== "" && !isNaN(Number(pricePerMonthEntry)) ? Number(pricePerMonthEntry) : null,
          pricePerWeek:         adType === "location" && vehicle.pricePerWeek !== "" && vehicle.pricePerWeek != null ? Number(vehicle.pricePerWeek) : null,
          pricePerWeekEntered:  adType === "location" && pricePerWeekEntry !== "" && !isNaN(Number(pricePerWeekEntry)) ? Number(pricePerWeekEntry) : null,
          priceEntryCurrency:  priceCurrency,
          // Prix, caution, tarifs, leasing et crédit : tous dans la devise tapée.
          prixDevise:          priceCurrency,
          // Fiche location complète (2026-12-12) : montants dans la devise du
          // pays, tels que tapés ; plus de devise d'affichage pour la location.
          ...(adType === "location" ? (() => {
            const num = (v) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : null);
            const km = vehicle.kmIllimite === false;
            const liv = vehicle.livraisonActive === true;
            const assur = vehicle.insuranceIncluded === true;
            return {
              ficheLocation: 2,
              currency: undefined,
              kmIllimite: vehicle.kmIllimite,
              kmParJour: km ? num(vehicle.kmParJour) : null,
              prixKmSup: km ? num(vehicle.prixKmSup) : null, prixKmSupEntered: km ? num(vehicle.prixKmSup) : null,
              fuelPolicy: vehicle.fuelPolicy,
              insuranceIncluded: vehicle.insuranceIncluded,
              franchise: assur ? num(vehicle.franchise) : null, franchiseEntered: assur ? num(vehicle.franchise) : null,
              ageMin: num(vehicle.ageMin),
              permisAnneesMin: num(vehicle.permisAnneesMin),
              livraisonActive: vehicle.livraisonActive,
              livraisonForfait: liv ? num(vehicle.livraisonForfait) : null, livraisonForfaitEntered: liv ? num(vehicle.livraisonForfait) : null,
              livraisonRayonVilleKm: liv ? num(vehicle.livraisonRayonVilleKm) : null,
              livraisonPrixKm: liv ? num(vehicle.livraisonPrixKm) : null, livraisonPrixKmEntered: liv ? num(vehicle.livraisonPrixKm) : null,
              livraisonRayonMaxKm: liv ? num(vehicle.livraisonRayonMaxKm) : null,
            };
          })() : {
            // Hors location : ces champs n'ont pas de sens, rien n'est envoyé.
            kmIllimite: undefined, kmParJour: undefined, prixKmSup: undefined, fuelPolicy: undefined, insuranceIncluded: undefined,
            franchise: undefined, permisAnneesMin: undefined, livraisonActive: undefined, livraisonForfait: undefined,
            livraisonRayonVilleKm: undefined, livraisonPrixKm: undefined, livraisonRayonMaxKm: undefined,
          }),
          // Fiche vente complète (2026-12-12) : prix dans la devise du pays.
          ...(adType === "vente" ? (() => {
            const num = (v) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : null);
            const vtOk = vehicle.visiteTechniqueValide === true;
            return {
              ficheVente: 2,
              ficheLeasing: 2,
              currency: undefined,
              kilometrage: num(vehicle.kilometrage),
              statutAdministratif: vehicle.statutAdministratif,
              carteGriseAuNom: vehicle.carteGriseAuNom,
              nombreProprietaires: num(vehicle.nombreProprietaires),
              carnetEntretien: vehicle.carnetEntretien,
              accidentDeclare: vehicle.accidentDeclare,
              puissanceFiscale: num(vehicle.puissanceFiscale),
              visiteTechniqueValide: vehicle.visiteTechniqueValide,
              visiteTechniqueDate: vtOk && vehicle.visiteTechniqueDate ? vehicle.visiteTechniqueDate : null,
              prixNegociable: vehicle.prixNegociable,
              repriseAcceptee: vehicle.repriseAcceptee,
              garantieMois: num(vehicle.garantieMois),
              essaiCreneaux: vehicle.essaiCreneaux,
              vin: txt(vehicle.vin).toUpperCase().replace(/[\s-]/g, "") || null,
              miseEnCirculation: vehicle.miseEnCirculation || null,
              equipements: liste(vehicle.equipements),
            };
          })() : {
            statutAdministratif: undefined, carteGriseAuNom: undefined, nombreProprietaires: undefined, carnetEntretien: undefined,
            accidentDeclare: undefined, puissanceFiscale: undefined, visiteTechniqueValide: undefined, visiteTechniqueDate: undefined,
            prixNegociable: undefined, repriseAcceptee: undefined, garantieMois: undefined, essaiCreneaux: undefined,
            vin: undefined, miseEnCirculation: undefined, equipements: undefined,
          }),
          leasing: adType === "vente" ? {
            disponible:    leasing.disponible,
            apportInitial: Number(leasing.apportInitial) || 0,
            mensualite:    Number(leasing.mensualite) || 0,
            duree:         Number(leasing.duree) || 36,
            tauxInteret:   Number(leasing.tauxInteret) || 8,
            description:   leasing.description,
            organisme:     String(leasing.organisme || "").trim(),
            fraisDossier:  montantOuNull(leasing.fraisDossier),
            optionAchat:   montantOuNull(leasing.optionAchat),
            kmAnnuel:      montantOuNull(leasing.kmAnnuel),
            prixKmSup:     montantOuNull(leasing.prixKmSup),
          } : undefined,
          credit: adType === "vente" ? {
            disponible:    credit.disponible,
            apportInitial: Number(credit.apportInitial) || 0,
            mensualite:    Number(credit.mensualite) || 0,
            duree:         Number(credit.duree) || 36,
            tauxInteret:   Number(credit.tauxInteret) || 8,
            description:   credit.description,
            organisme:     String(credit.organisme || "").trim(),
            fraisDossier:  montantOuNull(credit.fraisDossier),
          } : undefined,
        });

        // Afficher le résultat de validation
        clearDraft();
        setResult({
          status:      saved?.status,
          score:       saved?.validationScore,
          errors:      saved?.validationErrors   || [],
          warnings:    saved?.validationWarnings || [],
          vehicleName: saved?.name || saved?.title || vehicle.title,
          id:          saved?._id,
        });
        return; // ne pas naviguer ici, on affiche l'écran résultat
      }
    } catch (err) {
      const r = refusPublication(err, user);
      if (r) {
        // Le brouillon est conservé (clearDraft n'est appelé qu'après succès) :
        // on reste sur le formulaire, l'encadré dit quoi faire.
        setRefus(r); error(r.message);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        error(err.message || "Erreur lors de la publication. Réessayez.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Rendu des étapes ────────────────────────────────────────────────────────
  // Changer de type (page 1, véhicule comme chauffeur : 4 étapes chacun).
  const choisirType = (t) => {
    setAdType(t);
    setTypeOuvert(false);
    setErrors({});
    setStep(1);
  };

  const nomPubliant = identity.typePubliant === "particulier"
    ? [identity.prenom, identity.nom].map(txt).filter(Boolean).join(" ")
    : txt(identity.nomEntreprise);
  const blocIdentite = () => {
    if (identiteOuverte) return renderAncien(1);
    const manque = Object.keys(erreursEtape(1)).length > 0;
    return (
      <div className={`${styles.card} ${styles.resumeCarte}`}>
        <p className={styles.resumeTexte}>
          <UserRound size={16} aria-hidden="true" />
          {manque
            ? <span>Vos coordonnées de contact sont à compléter.</span>
            : <span>Publié par <strong>{nomPubliant}</strong> · {txt(identity.telephone)} · {txt(identity.ville)}</span>}
        </p>
        <button type="button" className={styles.resumeBouton} onClick={() => setIdentiteOuverte(true)}>
          {manque ? "Compléter" : "Modifier"}
        </button>
      </div>
    );
  };
  const LIBELLE_TYPE = { location: "Location de véhicule", vente: "Vente de véhicule", chauffeur: "Profil chauffeur" };
  const blocType = () => {
    if (!adType || typeOuvert) return renderAncien(2);
    return (
      <div className={`${styles.card} ${styles.resumeCarte}`}>
        <p className={styles.resumeTexte}>
          <ClipboardList size={16} aria-hidden="true" />
          <span>Annonce : <strong>{LIBELLE_TYPE[adType] || adType}</strong></span>
        </p>
        <button type="button" className={styles.resumeBouton} onClick={() => setTypeOuvert(true)}>Changer</button>
      </div>
    );
  };

  const renderStep = () => {
    if (adType === "chauffeur") {
      switch (step) {
        case 1: return <>{blocIdentite()}{blocType()}{renderAncien(3)}</>;
        case 2: return renderAncien(4);
        case 3: return renderAncien(5);
        default: return <>{renderAncien(6)}{renderAncien(7)}</>;
      }
    }
    switch (step) {
      case 1: return <>{blocIdentite()}{blocType()}{adType && <>{renderAncien(3)}{renderAncien(4)}</>}</>;
      case 2: return renderAncien(5, "regles");
      case 3: return renderAncien(5, "prix");
      default: return <>{renderAncien(6)}{renderAncien(7)}</>;
    }
  };

  const renderAncien = (n, partie = "tout") => {
    // « regles » = Bon à savoir, « prix » = Prix et disponibilité (étape 5 véhicule).
    const voir = (g) => partie === "tout" || partie === g;
    switch (n) {

      // ── ÉTAPE 1 : Identité ────────────────────────────────────────────────
      case 1:
        return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><UserRound size={16} aria-hidden="true" /> Votre identité</h2>
            <p className={styles.cardSub}>Ces informations apparaîtront comme contact de l'annonce.</p>

            {businesses.length > 0 && (
              <div className={`${styles.field} ${styles.mt2}`} style={{ marginBottom: 16 }}>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  Quelle entreprise publie cette annonce ?
                  <Link to="/vendor/dashboard?tab=entreprises" style={{ fontSize: ".76rem", fontWeight: 700, color: "#1e3a6e" }}>
                    + Gérer mes entreprises
                  </Link>
                </label>
                <select value={selectedBusinessId} onChange={(e) => {
                  setSelectedBusinessId(e.target.value);
                  applyBusinessToIdentity(businesses.find((b) => b._id === e.target.value));
                }}>
                  <option value="">Compte personnel (aucune entreprise)</option>
                  {businesses.map((b) => (
                    <option key={b._id} value={b._id}>{[b.companyName, [b.ville !== "—" && b.ville, b.country].filter(Boolean).join(", ")].filter(Boolean).join(" — ")}</option>
                  ))}
                </select>
                <small style={{ color: "#8493b0", fontSize: "0.78rem", marginTop: 3 }}>
                  Le pays/ville/adresse de l'annonce seront pré-remplis depuis l'entreprise choisie — modifiables ci-dessous.
                </small>
              </div>
            )}

            <div className={styles.typeToggle}>
              {[
                { v: "particulier",    Icone: User, label: "Particulier" },
                { v: "professionnel",  Icone: Building2, label: "Professionnel" },
                { v: "entreprise",     Icone: Landmark, label: "Entreprise" },
              ].map((choix) => { const { v, Icone, label } = choix; return (
                <button
                  key={v}
                  type="button"
                  className={`${styles.typeBtn} ${identity.typePubliant === v ? styles.typeBtnActive : ""}`}
                  onClick={() => setId("typePubliant", v)}
                >
                  <Icone size={16} aria-hidden="true" /> {label}
                </button>
              ); })}
            </div>

            <div className={styles.grid2}>
              {identity.typePubliant !== "particulier" && (
                <div className={`${styles.field} ${styles.colSpan2}`}>
                  <label>Nom de l'entreprise / structure *</label>
                  <input value={identity.nomEntreprise} onChange={e => setId("nomEntreprise", e.target.value)}
                    placeholder="Ex : Transport Elite SARL" />
                  {errors.nomEntreprise && <span className={styles.err}>{errors.nomEntreprise}</span>}
                </div>
              )}
              <div className={styles.field}>
                <label>{identity.typePubliant === "particulier" ? "Prénom *" : "Prénom du responsable *"}</label>
                <input value={identity.prenom} onChange={e => setId("prenom", e.target.value)}
                  placeholder="Ex : Mamadou" />
                {errors.prenom && <span className={styles.err}>{errors.prenom}</span>}
              </div>
              <div className={styles.field}>
                <label>{identity.typePubliant === "particulier" ? "Nom *" : "Nom du responsable *"}</label>
                <input value={identity.nom} onChange={e => setId("nom", e.target.value)}
                  placeholder="Ex : Bennani" />
                {errors.nom && <span className={styles.err}>{errors.nom}</span>}
              </div>
              <div className={styles.field}>
                <label>Téléphone *</label>
                <input value={identity.telephone} onChange={e => setId("telephone", e.target.value)}
                  placeholder="+212 6 00 00 00 00" type="tel" />
                {errors.telephone && <span className={styles.err}>{errors.telephone}</span>}
              </div>
              <div className={styles.field}>
                <label>Ville *</label>
                <input value={identity.ville} onChange={e => setId("ville", e.target.value)}
                  placeholder="Ex : Casablanca, Rabat, Tanger..." />
                {errors.ville && <span className={styles.err}>{errors.ville}</span>}
              </div>
              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  Adresse exacte *
                  <button type="button" onClick={useMyLocation} disabled={geoLocating}
                    style={{ fontSize: ".76rem", fontWeight: 700, color: "#1e3a6e", background: "none", border: "none", cursor: geoLocating ? "not-allowed" : "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <MapPin size={13} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {geoLocating ? "Localisation…" : "Utiliser ma position"}
                  </button>
                </label>
                <input value={identity.adresse} onChange={e => setId("adresse", e.target.value)}
                  placeholder="Ex : 12 boulevard d'Anfa, Casablanca — utilisée pour la livraison GPS" />
                {errors.adresse && <span className={styles.err}>{errors.adresse}</span>}
                <small style={{ color: "#8493b0", fontSize: "0.78rem", marginTop: "3px" }}>
                  <MapPin size={16} aria-hidden="true" /> Cette adresse servira à calculer automatiquement les frais de livraison pour vos clients.
                </small>
              </div>
            </div>
          </div>
        );

      // ── ÉTAPE 2 : Type d'annonce ──────────────────────────────────────────
      case 2:
        return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><ClipboardList size={16} aria-hidden="true" /> Type d'annonce</h2>
            <p className={styles.cardSub}>Quel service souhaitez-vous proposer ?</p>
            {errors.adType && <p className={styles.err}>{errors.adType}</p>}
            {/* Un type hors des secteurs du compte reste visible mais verrouillé :
                le serveur le refuserait de toute façon à la publication
                (SECTEUR_REQUIS), et échouer à l'étape 7 après six écrans
                remplis est le pire moment pour l'apprendre. Le renvoi va vers
                « Mes secteurs », où l'ajout se demande. */}
            {[["location", "loueur"], ["vente", "vendeur"], ["chauffeur", "chauffeur"]].some(([, s]) => !couvreSecteur(user, s)) && (
              <p className={styles.hint} style={{ marginBottom: 12 }}>
                <Lock size={16} aria-hidden="true" /> Les types grisés relèvent d'un secteur que votre compte ne couvre pas encore —
                <Link to="/vendor/dashboard?tab=annonces" style={{ marginLeft: 4, fontWeight: 700 }}>demander un secteur</Link>.
              </p>
            )}

            <div className={styles.adTypeGrid}>
              <button type="button" className={`${styles.adTypeCard} ${adType === "location" ? styles.adTypeActive : ""}`}
                disabled={!couvreSecteur(user, "loueur")} aria-disabled={!couvreSecteur(user, "loueur")}
                title={couvreSecteur(user, "loueur") ? undefined : `Secteur ${SECTEUR_LABELS.loueur} non couvert par votre compte`}
                onClick={() => choisirType("location")}>
                <div className={styles.adTypeIcon}><Car size={26} aria-hidden="true" /></div>
                <h3>Location de véhicule</h3>
                <p>Mettez votre véhicule en location à la journée. Définissez vos tarifs et conditions.</p>
                <ul className={styles.adTypeList}>
                  <li>✓ Tarif à la journée</li>
                  <li>✓ Caution paramétrable</li>
                  <li>✓ Conditions d'âge & permis</li>
                </ul>
              </button>

              <button type="button" className={`${styles.adTypeCard} ${adType === "vente" ? styles.adTypeActive : ""}`}
                disabled={!couvreSecteur(user, "vendeur")} aria-disabled={!couvreSecteur(user, "vendeur")}
                title={couvreSecteur(user, "vendeur") ? undefined : `Secteur ${SECTEUR_LABELS.vendeur} non couvert par votre compte`}
                onClick={() => choisirType("vente")}>
                <div className={styles.adTypeIcon}><Banknote size={26} aria-hidden="true" /></div>
                <h3>Vente de véhicule</h3>
                <p>Publiez votre véhicule à la vente. Les acheteurs peuvent demander un essai.</p>
                <ul className={styles.adTypeList}>
                  <li>✓ Prix de vente fixe</li>
                  <li>✓ Prise de rendez-vous essai</li>
                  <li>✓ Fiche technique complète</li>
                </ul>
              </button>

              <button type="button" className={`${styles.adTypeCard} ${adType === "chauffeur" ? styles.adTypeActive : ""}`}
                disabled={!couvreSecteur(user, "chauffeur")} aria-disabled={!couvreSecteur(user, "chauffeur")}
                title={couvreSecteur(user, "chauffeur") ? undefined : `Secteur ${SECTEUR_LABELS.chauffeur} non couvert par votre compte`}
                onClick={() => choisirType("chauffeur")}>
                <div className={styles.adTypeIcon}><IdCard size={26} aria-hidden="true" /></div>
                <h3>Service chauffeur</h3>
                <p>Proposez vos services de transport avec chauffeur privé ou professionnel.</p>
                <ul className={styles.adTypeList}>
                  <li>✓ Tarif à l'heure ou au jour</li>
                  <li>✓ Zone de couverture</li>
                  <li>✓ Profil vérifié</li>
                </ul>
              </button>

              {/* Activité culturelle/loisir (section OTHERS du catalogue — Quad,
                  Surf, Montgolfière, Jetski, Jet privé, Bateau...) — formulaire
                  dédié (champs trop différents des véhicules/chauffeur pour
                  s'insérer dans les étapes suivantes de cet assistant). */}
              <button type="button" className={styles.adTypeCard}
                disabled={!couvreSecteur(user, "loisirs")} aria-disabled={!couvreSecteur(user, "loisirs")}
                title={couvreSecteur(user, "loisirs") ? undefined : `Secteur ${SECTEUR_LABELS.loisirs} non couvert par votre compte`}
                onClick={() => navigate("/vendor/submit-activity")}>
                <div className={styles.adTypeIcon}><Sailboat size={26} aria-hidden="true" /></div>
                <h3>Activité (Activités et Loisirs)</h3>
                <p>Quad, Surf, Montgolfière, Jetski, Jet privé, Bateau... proposez une activité réservable, avec essai en option.</p>
                <ul className={styles.adTypeList}>
                  <li>✓ Prix par personne ou par sortie</li>
                  <li>✓ Capacité & durée de session</li>
                  <li>✓ Essai/découverte activable</li>
                </ul>
              </button>

              {/* Pièce détachée (secteur « pièces », 2026-09-14) — vente directe
                  ou importation, toujours livrée — formulaire dédié. */}
              <button type="button" className={styles.adTypeCard}
                disabled={!couvreSecteur(user, "pieces")} aria-disabled={!couvreSecteur(user, "pieces")}
                title={couvreSecteur(user, "pieces") ? undefined : `Secteur ${SECTEUR_LABELS.pieces} non couvert par votre compte`}
                onClick={() => navigate("/vendor/submit-part")}>
                <div className={styles.adTypeIcon}><Wrench size={26} aria-hidden="true" /></div>
                <h3>Pièce détachée</h3>
                <p>Pièce en stock ou importée à la commande, livrée au client — paiement à la réception.</p>
                <ul className={styles.adTypeList}>
                  <li>✓ Référence, compatibilité véhicules</li>
                  <li>✓ Stock, livraison, délai</li>
                  <li>✓ Vente directe ou importation</li>
                </ul>
              </button>
            </div>

            {adType === "chauffeur" && (
              <div className={styles.infoBanner} style={{ marginTop: 16 }}>
                <p style={{ margin: "0 0 6px", fontWeight: 700, color: "#0f1b3f" }}>
                  <FileText size={16} aria-hidden="true" /> {estSociete ? "Une fiche par chauffeur de votre société" : "Les documents, à joindre à la dernière étape de ce formulaire"}
                </p>
                {estSociete && (
                  <p style={{ margin: "0 0 6px", fontSize: ".85rem", color: "#334155" }}>
                    Vous gérez le compte de la société ; chaque chauffeur a sa fiche, avec son véhicule. Les pièces ci-dessous sont celles du <strong>chauffeur</strong>, pas les vôtres. Les demandes des clients arrivent sur le compte de la société : c'est vous qui confirmez.
                  </p>
                )}
                <ul style={{ margin: 0, paddingLeft: 20, fontSize: ".88rem", color: "#334155" }}>
                  <li>{estSociete ? "Le permis de conduire du chauffeur" : "Votre permis de conduire"} — recto, verso si présent</li>
                  <li>{estSociete ? "Son CV" : "Votre CV"}, seulement s'il est proposé au mois ou à l'embauche (PDF ou photo)</li>
                </ul>
                <p style={{ margin: "8px 0 0", fontSize: ".82rem", color: "#64748b" }}>
                  Le profil est publié dès l'envoi si le dossier est complet ; l'équipe VIT AUTO le contrôle ensuite.
                </p>
              </div>
            )}
          </div>
        );

      // ── ÉTAPE 3 : Informations principales ───────────────────────────────
      case 3:
        if (adType === "chauffeur") return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><IdCard size={16} aria-hidden="true" /> Profil du chauffeur</h2>
            <div className={styles.grid2}>
              <div className={styles.field}>
                <label>Prénom du chauffeur *</label>
                <input name="firstName" value={driver.firstName} onChange={handleDrvChange}
                  placeholder="Ex : Ibrahima" />
                {errors.firstName && <span className={styles.err}>{errors.firstName}</span>}
              </div>
              <div className={styles.field}>
                <label>Nom du chauffeur *</label>
                <input name="lastName" value={driver.lastName} onChange={handleDrvChange}
                  placeholder="Ex : Sarr" />
                {errors.lastName && <span className={styles.err}>{errors.lastName}</span>}
              </div>
              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Titre du service *</label>
                <input name="title" value={driver.title} onChange={handleDrvChange}
                  placeholder="Ex : Chauffeur VIP Casablanca — Disponible 7j/7" />
                {errors.title && <span className={styles.err}>{errors.title}</span>}
              </div>
              <div className={styles.field}>
                <label>Téléphone de contact</label>
                <input name="telephone" value={driver.telephone} onChange={handleDrvChange}
                  placeholder="+212 6 00 00 00 00" type="tel" />
              </div>
              <div className={styles.field}>
                <label htmlFor="drv-exp">Années d'expérience comme chauffeur *</label>
                <input id="drv-exp" type="number" min="0" max="60" inputMode="numeric" value={driver.experienceAnnees}
                  onChange={(e) => {
                    const v = e.target.value;
                    const n = Number(v);
                    setDriver((p) => ({ ...p, experienceAnnees: v, experience: v === "" || isNaN(n) ? "" : n < 1 ? "Moins d'un an" : `${n} an${n > 1 ? "s" : ""}` }));
                  }}
                  placeholder="Ex : 5" />
                {errors.experience && <span className={styles.err}>{errors.experience}</span>}
              </div>
              <div className={styles.field}>
                <label htmlFor="drv-permis-exp">Fin de validité du permis</label>
                <input id="drv-permis-exp" type="date" value={driver.permisExpiration}
                  onChange={(e) => setDrv("permisExpiration", e.target.value)} />
                <span className={styles.hint}>Vérifiée par l'administration avec la photo du permis.</span>
                {errors.permisExpiration && <span className={styles.err}>{errors.permisExpiration}</span>}
              </div>
              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Catégorie(s) de permis *</label>
                <div className={styles.checkboxGrid}>
                  {LICENSE_CATEGORIES.map((c) => (
                    <label key={c} className={styles.checkboxRow}>
                      <input type="checkbox"
                        checked={driver.permisCategorie.includes(c)}
                        onChange={(e) => setDrv("permisCategorie", e.target.checked
                          ? [...driver.permisCategorie, c]
                          : driver.permisCategorie.filter((x) => x !== c))} />
                      {LICENSE_CATEGORY_LABELS[c] || c}
                    </label>
                  ))}
                </div>
                {errors.permisCategorie && <span className={styles.err}>{errors.permisCategorie}</span>}
              </div>
            </div>
          </div>
        );

        return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><Car size={16} aria-hidden="true" /> Informations du véhicule</h2>
            <div className={styles.grid2}>
              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Titre de l'annonce *</label>
                <input name="title" value={vehicle.title} onChange={handleVehChange}
                  placeholder="Ex : BMW X5 2022 — Très bon état, full options" />
                {errors.title && <span className={styles.err}>{errors.title}</span>}
              </div>
              <div className={styles.field}>
                <label>Marque *</label>
                <input name="marque" value={vehicle.marque} onChange={handleVehChange}
                  placeholder="Ex : Toyota, Mercedes, Renault..." />
                {errors.marque && <span className={styles.err}>{errors.marque}</span>}
              </div>
              <div className={styles.field}>
                <label>Modèle *</label>
                <input name="modele" value={vehicle.modele} onChange={handleVehChange}
                  placeholder="Ex : Hilux, Classe C, Clio..." />
                {errors.modele && <span className={styles.err}>{errors.modele}</span>}
              </div>
              <div className={styles.field}>
                <label>Année</label>
                <select name="annee" value={vehicle.annee} onChange={handleVehChange}>
                  {ANNEES.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <div className={styles.field}>
                <label>État général</label>
                <select name="etat" value={vehicle.etat} onChange={handleVehChange}>
                  {ETATS.map(e => <option key={e} value={e}>{e}</option>)}
                </select>
              </div>
              <div className={styles.field}>
                <label>Type de véhicule</label>
                <select name="vehicleType" value={vehicle.vehicleType || "SUV"} onChange={e => setVeh("vehicleType", e.target.value)}>
                  {VEHICLE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className={styles.field}>
                <label>Couleur</label>
                <input name="couleur" value={vehicle.couleur} onChange={handleVehChange}
                  placeholder="Ex : Noir, Blanc, Gris métallisé..." />
              </div>
            </div>
          </div>
        );

      // ── ÉTAPE 4 : Caractéristiques techniques ─────────────────────────────
      case 4:
        if (adType === "chauffeur") return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><Settings size={16} aria-hidden="true" /> Disponibilité & Zone</h2>
            <div className={styles.grid2}>
              <div className={styles.field}>
                <label>Disponibilité *</label>
                <select name="disponibilite" value={driver.disponibilite} onChange={handleDrvChange}>
                  {DISPOS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                {errors.disponibilite && <span className={styles.err}>{errors.disponibilite}</span>}
              </div>
              <div className={styles.field}>
                <label htmlFor="drv-ville">Ville principale *</label>
                {/* Choisie dans une liste (lot D, 2026-12-11) : même orthographe que la recherche du client. */}
                <ChoixDansListe id="drv-ville" ariaLabel="Ville principale" value={driver.ville}
                  options={villesDuPays(user?.country)} vide="Choisir la ville" placeholderAutre="Ex : Mirleft"
                  onChange={(v) => setDriver((p) => ({ ...p, ville: v }))} />
                {errors.zone && <span className={styles.err}>{errors.zone}</span>}
              </div>

              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Autres villes où vous travaillez</label>
                <div className={styles.checkboxGrid}>
                  {villesDuPays(user?.country).filter((v) => v !== driver.ville).map((v) => (
                    <label key={v} className={`${styles.checkItem} ${driver.villesCouvertes.includes(v) ? styles.checkActive : ""}`}>
                      <input type="checkbox" checked={driver.villesCouvertes.includes(v)}
                        onChange={() => setDriver((p) => ({ ...p, villesCouvertes: basculer(p.villesCouvertes, v) }))} />
                      {v}
                    </label>
                  ))}
                </div>
                <label className={styles.checkboxRow} style={{ marginTop: 6 }}>
                  <input type="checkbox" checked={driver.longueDistance} onChange={(e) => setDrv("longueDistance", e.target.checked)} />
                  J'accepte les trajets longue distance (entre villes)
                </label>
              </div>

              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Jours de disponibilité *</label>
                <div className={styles.checkboxGrid}>
                  {JOURS_CHAUFFEUR.map(([code, lib]) => (
                    <label key={code} className={`${styles.checkItem} ${driver.horaires.jours.includes(code) ? styles.checkActive : ""}`}>
                      <input type="checkbox" checked={driver.horaires.jours.includes(code)}
                        onChange={() => setDrvObjet("horaires", "jours", basculer(driver.horaires.jours, code))} />
                      {lib}
                    </label>
                  ))}
                </div>
                {errors.horaires && <span className={styles.err}>{errors.horaires}</span>}
              </div>
              <div className={styles.field}>
                <label htmlFor="drv-debut">Début de service</label>
                <input id="drv-debut" type="time" value={driver.horaires.debut} onChange={(e) => setDrvObjet("horaires", "debut", e.target.value)} />
              </div>
              <div className={styles.field}>
                <label htmlFor="drv-fin">Fin de service</label>
                <input id="drv-fin" type="time" value={driver.horaires.fin} onChange={(e) => setDrvObjet("horaires", "fin", e.target.value)} />
              </div>
              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label className={styles.checkboxRow}>
                  <input type="checkbox" checked={driver.horaires.nuit} onChange={(e) => setDrvObjet("horaires", "nuit", e.target.checked)} />
                  J'accepte aussi des missions de nuit
                </label>
              </div>

              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Langues parlées</label>
                <div className={styles.checkboxGrid}>
                  {LANGUES.map(l => (
                    <label key={l} className={`${styles.checkItem} ${driver.langues.includes(l) ? styles.checkActive : ""}`}>
                      <input type="checkbox" checked={driver.langues.includes(l)}
                        onChange={() => toggleLangue(l)} />
                      {l}
                    </label>
                  ))}
                </div>
              </div>

              <div className={styles.field}>
                <label className={styles.switchLabel}>
                  <span>Je possède mon propre véhicule</span>
                  <input type="checkbox" name="vehiculePersonnel" checked={driver.vehiculePersonnel}
                    onChange={handleDrvChange} className={styles.switchInput} />
                  <span className={styles.switchSlider} />
                </label>
              </div>
              {driver.vehiculePersonnel && (
                <>
                  <div className={styles.field}>
                    <label>Type de véhicule</label>
                    <input name="typeVehicule" value={driver.typeVehicule} onChange={handleDrvChange}
                      placeholder="Ex : Berline, SUV, Minibus..." />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="drv-veh-marque">Marque *</label>
                    <input id="drv-veh-marque" maxLength={40} value={driver.vehicule.marque} onChange={(e) => setDrvObjet("vehicule", "marque", e.target.value)} placeholder="Ex : Dacia" />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="drv-veh-modele">Modèle *</label>
                    <input id="drv-veh-modele" maxLength={40} value={driver.vehicule.modele} onChange={(e) => setDrvObjet("vehicule", "modele", e.target.value)} placeholder="Ex : Lodgy" />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="drv-veh-annee">Année</label>
                    <input id="drv-veh-annee" type="number" min="1980" max={new Date().getFullYear() + 1} value={driver.vehicule.annee} onChange={(e) => setDrvObjet("vehicule", "annee", e.target.value)} placeholder={`Ex : ${new Date().getFullYear() - 3}`} />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="drv-veh-places">Places passagers *</label>
                    <input id="drv-veh-places" type="number" min="1" max="60" value={driver.vehicule.places} onChange={(e) => setDrvObjet("vehicule", "places", e.target.value)} placeholder="Ex : 4" />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="drv-veh-bagages">Valises (grandes)</label>
                    <input id="drv-veh-bagages" type="number" min="0" max="60" value={driver.vehicule.bagages} onChange={(e) => setDrvObjet("vehicule", "bagages", e.target.value)} placeholder="Ex : 3" />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.checkboxRow}>
                      <input type="checkbox" checked={driver.vehicule.climatisation === true} onChange={(e) => setDrvObjet("vehicule", "climatisation", e.target.checked)} />
                      Climatisation
                    </label>
                  </div>
                  {errors.vehicule && <span className={`${styles.err} ${styles.colSpan2}`}>{errors.vehicule}</span>}
                </>
              )}

              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Services en plus (facultatif)</label>
                <div className={styles.checkboxGrid}>
                  {OPTIONS_CHAUFFEUR.map(([code, lib]) => (
                    <label key={code} className={`${styles.checkItem} ${driver.options.includes(code) ? styles.checkActive : ""}`}>
                      <input type="checkbox" checked={driver.options.includes(code)}
                        onChange={() => setDriver((p) => ({ ...p, options: basculer(p.options, code) }))} />
                      {lib}
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );

        return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><Settings size={16} aria-hidden="true" /> Caractéristiques techniques</h2>
            <div className={styles.grid3}>
              <div className={styles.field}>
                <label>Carburant</label>
                <select name="carburant" value={vehicle.carburant} onChange={handleVehChange}>
                  {FUELS.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              <div className={styles.field}>
                <label>Transmission</label>
                <select name="transmission" value={vehicle.transmission} onChange={handleVehChange}>
                  {TRANSMISSIONS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className={styles.field}>
                <label>Nombre de places</label>
                <input type="number" name="nombrePlaces" min="1" max="20"
                  value={vehicle.nombrePlaces} onChange={handleVehChange} />
              </div>
              <div className={styles.field}>
                <label>Nombre de portes</label>
                <input type="number" name="nombrePortes" min="2" max="6"
                  value={vehicle.nombrePortes} onChange={handleVehChange} />
              </div>
              <div className={styles.field}>
                <label htmlFor="veh-km">Kilométrage{adType === "vente" && vehicle.etat !== "Neuf" ? " *" : ""}</label>
                <input id="veh-km" type="number" name="kilometrage" value={vehicle.kilometrage} min="0"
                  onChange={handleVehChange} placeholder="Ex : 45000" />
                {errors.kilometrage && adType === "vente" && <span className={styles.err}>{errors.kilometrage}</span>}
              </div>
            </div>

            <div className={styles.checkboxRow}>
              <label className={`${styles.checkItem} ${vehicle.climatisation ? styles.checkActive : ""}`}>
                <input type="checkbox" name="climatisation" checked={vehicle.climatisation} onChange={handleVehChange} />
                <Snowflake size={16} aria-hidden="true" /> Climatisation
              </label>
              {adType === "location" && (
                <label className={`${styles.checkItem} ${vehicle.withDriver ? styles.checkActive : ""}`}>
                  <input type="checkbox" name="withDriver" checked={vehicle.withDriver} onChange={handleVehChange} />
                  <UserRound size={16} aria-hidden="true" /> Option avec chauffeur disponible
                </label>
              )}
            </div>

            {/* Vente : facultatifs affichés à l'acheteur (2026-12-22). */}
            {adType === "vente" && (
              <div className={styles.grid2} style={{ marginTop: 16 }}>
                <div className={styles.field}>
                  <label htmlFor="vte-mec">1re mise en circulation — optionnel</label>
                  <input id="vte-mec" type="month" value={vehicle.miseEnCirculation} max={new Date().toISOString().slice(0, 7)}
                    onChange={(e) => setVehicle((p) => ({ ...p, miseEnCirculation: e.target.value }))} />
                </div>
                <div className={styles.field}>
                  <label htmlFor="vte-vin">Numéro de châssis (VIN) — optionnel</label>
                  <input id="vte-vin" value={vehicle.vin} maxLength={20} autoCapitalize="characters" spellCheck={false}
                    onChange={(e) => setVehicle((p) => ({ ...p, vin: e.target.value.toUpperCase() }))} placeholder="17 caractères, sur la carte grise" />
                  <span className={styles.hint}>Il rassure l'acheteur : il peut vérifier l'historique du véhicule.</span>
                  {errors.vin && <span className={styles.err}>{errors.vin}</span>}
                </div>
                <div className={`${styles.field} ${styles.colSpan2}`}>
                  <label>Équipements — optionnel</label>
                  <div className={styles.checkboxRow}>
                    {EQUIPEMENTS_VENTE.map(([c, l]) => {
                      const on = liste(vehicle.equipements).includes(c);
                      return (
                        <label key={c} className={`${styles.checkItem} ${on ? styles.checkActive : ""}`}>
                          <input type="checkbox" checked={on} onChange={() => setVehicle((p) => ({
                            ...p, equipements: on ? liste(p.equipements).filter((x) => x !== c) : [...liste(p.equipements), c],
                          }))} />
                          {l}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      // ── ÉTAPE 5 : Tarification ────────────────────────────────────────────
      case 5:
        if (adType === "chauffeur") {
          // Suggestion de prix — calculée depuis les chauffeurs déjà publiés dans
          // la même ville et le même profil (avec/sans véhicule) ; élargie à tout
          // le pays si trop peu de données locales. Jamais de chiffre inventé :
          // s'il n'y a pas assez de données réelles, aucune suggestion n'apparaît.
          const sameProfile = (drivers || []).filter(d => !!d.vehiculePersonnel === !!driver.vehiculePersonnel);
          const localPool = driver.ville
            ? sameProfile.filter(d => (d.ville || "").toLowerCase() === driver.ville.trim().toLowerCase())
            : [];
          const pool = localPool.length >= 2 ? localPool : sameProfile;
          const tarifs = pool.map(d => d.tarif).filter(t => Number(t) > 0);
          const suggestion = tarifs.length >= 2
            ? { min: Math.min(...tarifs), avg: Math.round(tarifs.reduce((a, b) => a + Number(b), 0) / tarifs.length), max: Math.max(...tarifs), n: tarifs.length, local: localPool.length >= 2 }
            : null;

          return (
            <div className={styles.card}>
              <h2 className={styles.cardTitle}><Banknote size={16} aria-hidden="true" /> Tarification du service</h2>
              <p className={styles.hint}>Fixez librement vos prix — au moins un est nécessaire pour que les clients puissent vous réserver.</p>
              {errors.tarif && <span className={styles.err} role="alert">{errors.tarif}</span>}

              {/* Transfert à prix fixe — la formule la plus demandée (2026-11-30). */}
              <div className={styles.pricePreview} style={{ marginBottom: "1rem", display: "grid", gap: 10 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, cursor: "pointer" }}>
                  <input type="checkbox" checked={transfert.actif} onChange={(e) => setTransfert((t) => ({ ...t, actif: e.target.checked }))} />
                  Proposer un transfert à prix fixe (aéroport, gare, hôtel)
                </label>
                <span className={styles.hint}>Le client voit un prix par trajet, connu d'avance — c'est ce qu'il cherche en premier. Aller-retour = 2 trajets.</span>
                {transfert.actif && (
                  <div className={styles.grid2}>
                    <div className={styles.field}>
                      <label>Trajet</label>
                      <input value={transfert.libelle} maxLength={80} onChange={(e) => setTransfert((t) => ({ ...t, libelle: e.target.value }))} placeholder="Ex : Aéroport Marrakech-Ménara ↔ Médina" />
                    </div>
                    <div className={styles.field}>
                      <label>Prix du trajet</label>
                      <div className={styles.inputAffix}>
                        <input type="number" min="0" value={transfert.prixEntry} onChange={(e) => setTransfert((t) => ({ ...t, prixEntry: e.target.value }))} placeholder={exempleTarif("transfert")} />
                        <span>{priceCurrency}</span>
                      </div>
                    </div>
                    <div className={styles.field}>
                      <label>Temps à bloquer sur votre planning</label>
                      <select value={transfert.dureeHeures} onChange={(e) => setTransfert((t) => ({ ...t, dureeHeures: Number(e.target.value) }))}>
                        {[1, 1.5, 2, 3, 4, 6].map((h) => <option key={h} value={h}>{String(h).replace(".", ",")} h</option>)}
                      </select>
                    </div>
                  </div>
                )}
                {errors.transfert && <span className={styles.err} role="alert">{errors.transfert}</span>}
              </div>
              {suggestion && (
                <div className={styles.pricePreview} style={{ marginBottom: "1rem" }}>
                  <div className={styles.priceItem}>
                    <span><Lightbulb size={16} aria-hidden="true" /> Prix suggéré {suggestion.local ? `(${driver.ville})` : "(national)"} — {suggestion.n} chauffeur{suggestion.n > 1 ? "s" : ""} {driver.vehiculePersonnel ? "avec véhicule" : "sans véhicule"}</span>
                    <strong>{fmt(suggestion.min)} – {fmt(suggestion.max)} <small>(moy. {fmt(suggestion.avg)})</small></strong>
                  </div>
                </div>
              )}
              <div className={styles.grid2}>
                <p className={`${styles.hint} ${styles.colSpan2}`}>
                  Tous vos prix sont en {priceCurrency}, la devise de votre pays — c'est ce que voit le client.
                </p>
                <div className={styles.field}>
                  <label>Tarif à la journée</label>
                  <div className={styles.inputAffix}>
                    <input type="number" value={tarifEntry}
                      onChange={(e) => handlePriceEntryChange("tarif", e.target.value)}
                      placeholder={exempleTarif("jour")} min="0" />
                    <span>{priceCurrency}</span>
                  </div>
                </div>
                <div className={styles.field}>
                  <label htmlFor="drv-heures">Heures comprises dans la journée *</label>
                  <input id="drv-heures" type="number" min="1" max="24" value={driver.heuresParJournee}
                    onChange={(e) => setDrv("heuresParJournee", e.target.value)} />
                  <span className={styles.hint}>8 h par défaut. Au-delà, l'heure supplémentaire s'applique.</span>
                  {errors.heuresParJournee && <span className={styles.err}>{errors.heuresParJournee}</span>}
                </div>
                <div className={styles.field}>
                  <label htmlFor="drv-heure-sup">Prix de l'heure supplémentaire</label>
                  <div className={styles.inputAffix}>
                    <input id="drv-heure-sup" type="number" min="0" value={driver.tarifHeureSup}
                      onChange={(e) => setDrv("tarifHeureSup", e.target.value)} placeholder={exempleTarif("sup")} />
                    <span>{priceCurrency}</span>
                  </div>
                </div>
                <div className={styles.field}>
                  <label>Tarif à la demi-journée</label>
                  <div className={styles.inputAffix}>
                    <input type="number" value={tarifDemiJourneeEntry}
                      onChange={(e) => handlePriceEntryChange("tarifDemiJournee", e.target.value)}
                      placeholder={exempleTarif("demi")} min="0" />
                    <span>{priceCurrency}</span>
                  </div>
                </div>
                <div className={styles.field}>
                  <label>Tarif au mois</label>
                  <div className={styles.inputAffix}>
                    <input type="number" value={tarifMoisEntry}
                      onChange={(e) => handlePriceEntryChange("tarifMois", e.target.value)}
                      placeholder={exempleTarif("mois")} min="0" />
                    <span>{priceCurrency}</span>
                  </div>
                  <span className={styles.hint}>Chauffeur à disposition 30 jours. Affiché « ou X / mois » sur votre annonce.</span>
                </div>
                {driver.vehiculePersonnel && (
                  <div className={styles.field}>
                    <label>Tarif à l'heure — optionnel, avec véhicule</label>
                    <div className={styles.inputAffix}>
                      <input type="number" value={tarifHeureEntry}
                        onChange={(e) => handlePriceEntryChange("tarifHeure", e.target.value)}
                        placeholder={exempleTarif("heure")} min="0" />
                      <span>{priceCurrency}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Ce que comprend le prix — obligatoire (exploitant, 2026-12-12) :
                  le client sait d'avance ce qu'il paiera en plus. */}
              <fieldset className={styles.field} style={{ border: 0, padding: 0, margin: "18px 0 0" }}>
                <legend className={styles.cardTitle} style={{ fontSize: ".95rem" }}>Ce que comprend votre prix *</legend>
                {INCLUS_CHAUFFEUR.map(([code, lib]) => (
                  <div key={code} role="radiogroup" aria-label={lib} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, minHeight: 44 }}>
                    <strong style={{ minWidth: 190 }}>{lib}</strong>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name={`inclus-${code}`} checked={driver.inclus[code] === true} onChange={() => setDrvObjet("inclus", code, true)} />
                      Inclus dans le prix
                    </label>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name={`inclus-${code}`} checked={driver.inclus[code] === false} onChange={() => setDrvObjet("inclus", code, false)} />
                      En plus, à la charge du client
                    </label>
                  </div>
                ))}
                {errors.inclus && <span className={styles.err} role="alert">{errors.inclus}</span>}
              </fieldset>

              <div className={styles.grid2} style={{ marginTop: 12 }}>
                <div className={styles.field}>
                  <label htmlFor="drv-attente-min">Attente gratuite (minutes)</label>
                  <input id="drv-attente-min" type="number" min="0" max="240" value={driver.attente.gratuiteMinutes}
                    onChange={(e) => setDrvObjet("attente", "gratuiteMinutes", e.target.value)} />
                  <span className={styles.hint}>Ex. retard d'un vol ou d'un client à la prise en charge.</span>
                </div>
                <div className={styles.field}>
                  <label htmlFor="drv-attente-prix">Prix de l'heure d'attente au-delà</label>
                  <div className={styles.inputAffix}>
                    <input id="drv-attente-prix" type="number" min="0" value={driver.attente.prixHeure}
                      onChange={(e) => setDrvObjet("attente", "prixHeure", e.target.value)} placeholder={exempleTarif("attente")} />
                    <span>{priceCurrency}</span>
                  </div>
                </div>
              </div>

              {(() => {
                // Incohérences signalées, jamais bloquantes (prix libres, aucun seuil).
                const jour = Number(driver.tarif) || 0, demi = Number(driver.tarifDemiJournee) || 0, heure = Number(driver.tarifHeure) || 0;
                const alertes = [];
                if (jour > 0 && demi > jour) alertes.push("Votre demi-journée coûte plus cher que votre journée.");
                if (jour > 0 && heure > 0 && heure > jour) alertes.push("Votre heure coûte plus cher que votre journée.");
                if (prixTransfert > 0 && /a[ée]roport/i.test(transfert.libelle)) {
                  for (const z of zonesTarif) {
                    if (/a[ée]roport/i.test(z.nom) && Number(z.supplementEntry) > prixTransfert)
                      alertes.push(`Le supplément de la zone « ${z.nom} » dépasse le prix de votre transfert aéroport.`);
                  }
                }
                return alertes.length > 0 && (
                  <div className={styles.pricePreview} role="status" style={{ marginTop: 12 }}>
                    <strong>À vérifier avant de publier :</strong>
                    <ul style={{ margin: "6px 0 0 18px" }}>{alertes.map((a) => <li key={a}>{a}</li>)}</ul>
                  </div>
                );
              })()}

              <h3 className={styles.cardTitle} style={{ fontSize: ".95rem", marginTop: 18 }}>
                <MapPin size={16} aria-hidden="true" /> Zones tarifaires <small style={{ fontWeight: 400, color: "#6d7a95" }}>(Espace Pro)</small>
              </h3>
              <span className={styles.hint}>
                Sans zone, un transfert aéroport est facturé comme une course intra-ville.
                Le supplément s'ajoute une fois par mission, jamais multiplié par la durée.
              </span>
              {zonesTarif.map((z, i) => (
                <div key={i} className={styles.ligneRepetable} style={{ marginTop: 8 }}>
                  <div className={styles.field}>
                    <label htmlFor={`zone-nom-${i}`}>Zone</label>
                    <ChoixDansListe id={`zone-nom-${i}`} ariaLabel="Zone" value={z.nom}
                      options={zonesProposees(driver.ville, user?.country)} vide="Choisir la zone" placeholderAutre="Ex : Gare Casa-Voyageurs"
                      onChange={(v) => setZoneTarifField(i, "nom", v)} />
                  </div>
                  <div className={styles.field}>
                    <label>Supplément ({priceCurrency})</label>
                    <input type="number" min="0" value={z.supplementEntry} onChange={(e) => setZoneTarifField(i, "supplementEntry", e.target.value)} placeholder={exempleTarif("zone")} />
                  </div>
                  <button type="button" className={styles.secondaryBtn} onClick={() => setZonesTarif((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Retirer la zone">✕</button>
                </div>
              ))}
              <button type="button" className={styles.secondaryBtn} style={{ marginTop: 8 }}
                onClick={() => setZonesTarif((prev) => [...prev, { nom: "", supplementEntry: "" }])}
                disabled={zonesTarif.length >= 12}>
                + Ajouter une zone
              </button>

              {driver.tarifMois > 0 && (
                <>
                  <h3 className={styles.cardTitle} style={{ fontSize: ".95rem", marginTop: 18 }}>
                    <FileText size={16} aria-hidden="true" /> Mise à disposition longue durée <small style={{ fontWeight: 400, color: "#6d7a95" }}>(inclus dans l'Espace Pro)</small>
                  </h3>
                  <span className={styles.hint}>
                    Sans contrat, douze mois coûtent douze fois un mois et se paient d'un bloc —
                    aucune entreprise ne signe à ces conditions. Activez pour proposer une remise
                    d'engagement et un règlement mois par mois.
                  </span>
                  <label className={styles.field} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <input type="checkbox" checked={dispo.active} onChange={(e) => setDispo((p) => ({ ...p, active: e.target.checked }))} />
                    <span>Proposer un contrat de mise à disposition</span>
                  </label>
                  {dispo.active && (
                    <>
                      <div className={styles.grid2}>
                        <div className={styles.field}>
                          <label>Engagement minimum (mois)</label>
                          <input type="number" min="1" max="24" value={dispo.dureeMinMois} onChange={(e) => setDispo((p) => ({ ...p, dureeMinMois: e.target.value }))} />
                          <span className={styles.hint}>En dessous, le client réserve au mois comme avant.</span>
                        </div>
                        <div className={styles.field}>
                          <label>Engagement maximum (mois)</label>
                          <input type="number" min="1" max="36" value={dispo.dureeMaxMois} onChange={(e) => setDispo((p) => ({ ...p, dureeMaxMois: e.target.value }))} />
                        </div>
                      </div>
                      {dispo.paliers.map((p, i) => (
                        <div key={i} className={styles.ligneRepetable} style={{ marginTop: 8 }}>
                          <div className={styles.field}>
                            <label>À partir de (mois)</label>
                            <input type="number" min="1" value={p.aPartirDeMois} onChange={(e) => setPalierDispo(i, "aPartirDeMois", e.target.value)} placeholder="Ex : 6" />
                          </div>
                          <div className={styles.field}>
                            <label>Remise (%)</label>
                            <input type="number" min="0" max="100" value={p.remisePourcent} onChange={(e) => setPalierDispo(i, "remisePourcent", e.target.value)} placeholder="Ex : 10" />
                          </div>
                          <button type="button" className={styles.secondaryBtn} onClick={() => setDispo((prev) => ({ ...prev, paliers: prev.paliers.filter((_, idx) => idx !== i) }))} aria-label="Retirer le palier">✕</button>
                        </div>
                      ))}
                      <button type="button" className={styles.secondaryBtn} style={{ marginTop: 8 }}
                        onClick={() => setDispo((p) => ({ ...p, paliers: [...p.paliers, { aPartirDeMois: "", remisePourcent: "" }] }))}
                        disabled={dispo.paliers.length >= 6}>
                        + Ajouter un palier de remise
                      </button>
                      <div className={styles.field} style={{ marginTop: 8 }}>
                        <label>Ce que vous vous engagez à fournir — optionnel</label>
                        <textarea value={dispo.conditions} onChange={(e) => setDispo((p) => ({ ...p, conditions: e.target.value }))} rows={3} maxLength={600}
                          placeholder="Ex : véhicule fourni, carburant à la charge du client, remplaçant en cas d'absence…" />
                      </div>
                    </>
                  )}
                </>
              )}

              {(driver.tarif > 0 || driver.tarifDemiJournee > 0 || driver.tarifHeure > 0) && (
                <div className={styles.pricePreview}>
                  {driver.tarif > 0 && <div className={styles.priceItem}><span>Tarif journée</span><strong>{montantSaisi(tarifEntry, driver.tarif)}</strong></div>}
                  {driver.tarifDemiJournee > 0 && <div className={styles.priceItem}><span>Tarif demi-journée</span><strong>{montantSaisi(tarifDemiJourneeEntry, driver.tarifDemiJournee)}</strong></div>}
                  {driver.vehiculePersonnel && driver.tarifHeure > 0 && <div className={styles.priceItem}><span>Tarif heure</span><strong>{montantSaisi(tarifHeureEntry, driver.tarifHeure)}</strong></div>}
                </div>
              )}
            </div>
          );
        }

        return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>
              {partie === "regles"
                ? <><ClipboardList size={16} aria-hidden="true" /> Bon à savoir pour le client</>
                : <><Banknote size={16} aria-hidden="true" /> {partie === "prix" ? "Prix et disponibilité" : "Tarification"}</>}
            </h2>
            {partie === "regles" && (
              <p className={styles.cardSub}>Ces règles sont affichées sur votre annonce : le client sait exactement à quoi s'attendre avant de réserver.</p>
            )}
            <div className={styles.grid2}>
              {/* Location et vente : zéro conversion (2026-12-12) — tout en devise du pays, aucun choix d'affichage. */}
              {!voir("prix") ? null : adType === "location" || adType === "vente" ? (
                <p className={`${styles.hint} ${styles.colSpan2}`} style={{ margin: 0 }}>
                  Tous vos prix sont en {priceCurrency}, la devise de votre pays — c'est ce que voit le client.
                </p>
              ) : (
              <div className={`${styles.field} ${styles.colSpan2}`}>
                <label>Devise d'affichage de l'annonce</label>
                <select name="currency" value={vehicle.currency} onChange={handleVehChange}>
                  <option value="">Automatique (devise du visiteur)</option>
                  {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
                <span className={styles.hint}>
                  {vehicle.currency
                    ? `Tous les visiteurs verront le prix en ${vehicle.currency}, quel que soit leur pays.`
                    : "Par défaut : chaque visiteur voit le prix converti dans sa propre devise (détectée automatiquement)."}
                </span>
              </div>
              )}
              {adType === "location" && <>
                {voir("prix") && <>
                <div className={styles.field}>
                  <label>Prix par jour *</label>
                  <div className={styles.inputAffix}>
                    <input id="loc-prix-jour" type="number" value={priceEntryPerDay}
                      onChange={(e) => handlePriceEntryChange("pricePerDay", e.target.value)}
                      placeholder={exempleTarif("jour")} min="0" />
                    <span>{priceCurrency}</span>
                  </div>
                  {errors.pricePerDay && <span className={styles.err}>{errors.pricePerDay}</span>}
                </div>
                <div className={styles.field}>
                  <label>Caution — optionnelle</label>
                  <div className={styles.inputAffix}>
                    <input type="number" value={cautionEntry}
                      onChange={(e) => handlePriceEntryChange("caution", e.target.value)}
                      placeholder={exempleTarif("caution")} min="0" />
                    <span>{priceCurrency}</span>
                  </div>
                </div>
                <div className={styles.field}>
                  <label>Tarif semaine — optionnel</label>
                  <div className={styles.inputAffix}>
                    <input type="number" value={pricePerWeekEntry}
                      onChange={(e) => handlePriceEntryChange("pricePerWeek", e.target.value)}
                      placeholder={exempleTarif("semaine")} min="0" />
                    <span>{priceCurrency}</span>
                  </div>
                  <span className={styles.hint}>Appliqué par tranche de 7 jours dès une semaine de location ; affiché « ou X / semaine » sur l'annonce.</span>
                </div>
                <div className={styles.field}>
                  <label>Tarif mensuel — optionnel</label>
                  <div className={styles.inputAffix}>
                    <input type="number" value={pricePerMonthEntry}
                      onChange={(e) => handlePriceEntryChange("pricePerMonth", e.target.value)}
                      placeholder={exempleTarif("mois")} min="0" />
                    <span>{priceCurrency}</span>
                  </div>
                  <span className={styles.hint}>Appliqué par tranche de 30 jours dès un mois de location ; affiché « ou X / mois » sur l'annonce.</span>
                </div>
                <div className={styles.field}>
                  <label>Durée de location proposée</label>
                  <select name="rentalDurationType" value={vehicle.rentalDurationType} onChange={handleVehChange}>
                    <option value="les_deux">Courte et longue durée</option>
                    <option value="courte">Courte durée uniquement</option>
                    <option value="longue">Longue durée uniquement</option>
                  </select>
                </div>
                </>}
                {voir("regles") && <>
                <div className={styles.field}>
                  <label htmlFor="loc-age">Âge minimum du conducteur *</label>
                  <div className={styles.inputAffix}>
                    <input id="loc-age" type="number" name="ageMin" value={vehicle.ageMin}
                      onChange={handleVehChange} min="18" max="99" />
                    <span>ans</span>
                  </div>
                  {errors.ageMin && <span className={styles.err}>{errors.ageMin}</span>}
                </div>
                <div className={styles.field}>
                  <label htmlFor="loc-permis">Années de permis exigées *</label>
                  <div className={styles.inputAffix}>
                    <input id="loc-permis" type="number" name="permisAnneesMin" value={vehicle.permisAnneesMin}
                      onChange={handleVehChange} min="0" max="50" placeholder="Ex : 2" />
                    <span>an(s)</span>
                  </div>
                  <span className={styles.hint}>0 si aucune ancienneté n'est exigée.</span>
                  {errors.permisAnneesMin && <span className={styles.err}>{errors.permisAnneesMin}</span>}
                </div>
                </>}
                {voir("prix") && (
                <div className={styles.field}>
                  <label>Durée minimale de location</label>
                  <div className={styles.inputAffix}>
                    <input type="number" name="dureeMinLocation" value={vehicle.dureeMinLocation}
                      onChange={handleVehChange} min="1" max="30" />
                    <span>jour{Number(vehicle.dureeMinLocation) > 1 ? "s" : ""}</span>
                  </div>
                </div>
                )}
                <div className={styles.field}>
                  <div className={styles.checkboxCol}>
                    {voir("regles") && <>
                    <label className={`${styles.checkItem} ${vehicle.permisRequis ? styles.checkActive : ""}`}>
                      <input type="checkbox" name="permisRequis" checked={vehicle.permisRequis} onChange={handleVehChange} />
                      <FileText size={16} aria-hidden="true" /> Permis de conduire requis
                    </label>
                    <label className={`${styles.checkItem} ${vehicle.assuranceOptionnelle ? styles.checkActive : ""}`}>
                      <input type="checkbox" name="assuranceOptionnelle" checked={vehicle.assuranceOptionnelle} onChange={handleVehChange} />
                      <Shield size={16} aria-hidden="true" /> Assurance optionnelle proposée
                    </label>
                    </>}
                    {/* Réservation instantanée — n'existait pas du tout jusqu'ici
                        (toute demande de location attendait une confirmation
                        manuelle du partenaire, quel que soit son délai de
                        réponse). Réservé aux partenaires vérifiés (référentiel
                        unique, 23/12/2026) pour limiter le risque de no-show — re-vérifié côté
                        serveur à chaque réservation, ce n'est jamais qu'une
                        indication ici. */}
                    {!voir("prix") ? null : user?.partenaireVerifie ? (
                      <label className={`${styles.checkItem} ${vehicle.instantBook ? styles.checkActive : ""}`}>
                        <input type="checkbox" name="instantBook" checked={vehicle.instantBook} onChange={handleVehChange} />
                        <Zap size={16} aria-hidden="true" /> Réservation instantanée (confirmée automatiquement, sans attendre votre validation)
                      </label>
                    ) : (
                      <p className={styles.hint} style={{ margin: 0 }}>
                        <Zap size={16} aria-hidden="true" /> Réservation instantanée ouverte dès que votre compte partenaire est vérifié — complétez <a href="/vendor/dossier">votre dossier</a> pour l'activer.
                      </p>
                    )}
                  </div>
                </div>
                {/* ── Ce que comprend le prix (obligatoire, 2026-12-12) ── */}
                {voir("regles") && <>
                <div className={`${styles.field} ${styles.colSpan2}`}>
                  <label>Kilométrage *</label>
                  <div role="radiogroup" aria-label="Kilométrage" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name="loc-km" checked={vehicle.kmIllimite === true} onChange={() => setVehicle((p) => ({ ...p, kmIllimite: true }))} />
                      Illimité
                    </label>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name="loc-km" checked={vehicle.kmIllimite === false} onChange={() => setVehicle((p) => ({ ...p, kmIllimite: false }))} />
                      Limité
                    </label>
                  </div>
                  {errors.kilometrage && <span className={styles.err}>{errors.kilometrage}</span>}
                </div>
                {vehicle.kmIllimite === false && <>
                  <div className={styles.field}>
                    <label htmlFor="loc-km-jour">Km inclus par jour *</label>
                    <div className={styles.inputAffix}>
                      <input id="loc-km-jour" type="number" name="kmParJour" value={vehicle.kmParJour} onChange={handleVehChange} min="1" placeholder="Ex : 200" />
                      <span>km</span>
                    </div>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="loc-km-sup">Prix du km supplémentaire *</label>
                    <div className={styles.inputAffix}>
                      <input id="loc-km-sup" type="number" name="prixKmSup" value={vehicle.prixKmSup} onChange={handleVehChange} min="0" step="any" placeholder={exempleTarif("kmSup")} />
                      <span>{priceCurrency}</span>
                    </div>
                  </div>
                </>}
                <div className={`${styles.field} ${styles.colSpan2}`}>
                  <label htmlFor="loc-carburant">Carburant *</label>
                  <select id="loc-carburant" name="fuelPolicy" value={POLITIQUES_CARBURANT.some(([c]) => c === vehicle.fuelPolicy) ? vehicle.fuelPolicy : ""} onChange={handleVehChange}>
                    <option value="">Choisir la règle carburant</option>
                    {POLITIQUES_CARBURANT.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
                  </select>
                  {errors.fuelPolicy && <span className={styles.err}>{errors.fuelPolicy}</span>}
                </div>
                <div className={`${styles.field} ${styles.colSpan2}`}>
                  <label>Assurance *</label>
                  <div role="radiogroup" aria-label="Assurance" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name="loc-assurance" checked={vehicle.insuranceIncluded === true} onChange={() => setVehicle((p) => ({ ...p, insuranceIncluded: true }))} />
                      Incluse dans le prix
                    </label>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name="loc-assurance" checked={vehicle.insuranceIncluded === false} onChange={() => setVehicle((p) => ({ ...p, insuranceIncluded: false }))} />
                      Non incluse
                    </label>
                  </div>
                  {errors.insuranceIncluded && <span className={styles.err}>{errors.insuranceIncluded}</span>}
                </div>
                {vehicle.insuranceIncluded === true && (
                  <div className={styles.field}>
                    <label htmlFor="loc-franchise">Franchise — optionnel</label>
                    <div className={styles.inputAffix}>
                      <input id="loc-franchise" type="number" name="franchise" value={vehicle.franchise} onChange={handleVehChange} min="0" placeholder={exempleTarif("franchise")} />
                      <span>{priceCurrency}</span>
                    </div>
                    <span className={styles.hint}>Montant restant à la charge du client en cas de sinistre.</span>
                  </div>
                )}
                <div className={`${styles.field} ${styles.colSpan2}`}>
                  <label>Conditions de location particulières — optionnel</label>
                  <textarea name="conditionsLocation" value={vehicle.conditionsLocation}
                    onChange={handleVehChange} rows={3}
                    placeholder="Ex : pénalité de retard à l'heure, état des lieux, sortie du pays interdite..." />
                </div>
                </>}

                {/* ── Livraison au choix du loueur (2026-12-12) ── */}
                {voir("prix") && <>
                <div className={`${styles.field} ${styles.colSpan2}`}>
                  <label>Livraison du véhicule au client *</label>
                  <div role="radiogroup" aria-label="Livraison" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name="loc-livraison" checked={vehicle.livraisonActive === true} onChange={() => setVehicle((p) => ({ ...p, livraisonActive: true }))} />
                      Je livre le véhicule
                    </label>
                    <label className={styles.checkboxRow}>
                      <input type="radio" name="loc-livraison" checked={vehicle.livraisonActive === false} onChange={() => setVehicle((p) => ({ ...p, livraisonActive: false }))} />
                      Retrait en agence uniquement
                    </label>
                  </div>
                  {errors.livraison && <span className={styles.err}>{errors.livraison}</span>}
                </div>
                {vehicle.livraisonActive === true && <>
                  <div className={styles.field}>
                    <label htmlFor="loc-liv-forfait">Prix de la livraison en ville *</label>
                    <div className={styles.inputAffix}>
                      <input id="loc-liv-forfait" type="number" name="livraisonForfait" value={vehicle.livraisonForfait} onChange={handleVehChange} min="0" placeholder={exempleTarif("livraison")} />
                      <span>{priceCurrency}</span>
                    </div>
                    <span className={styles.hint}>0 si la livraison est offerte.</span>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="loc-liv-rayon">Rayon couvert par ce prix</label>
                    <div className={styles.inputAffix}>
                      <input id="loc-liv-rayon" type="number" name="livraisonRayonVilleKm" value={vehicle.livraisonRayonVilleKm} onChange={handleVehChange} min="1" max="200" />
                      <span>km</span>
                    </div>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="loc-liv-km">Prix par km au-delà — optionnel</label>
                    <div className={styles.inputAffix}>
                      <input id="loc-liv-km" type="number" name="livraisonPrixKm" value={vehicle.livraisonPrixKm} onChange={handleVehChange} min="0" step="any" placeholder={exempleTarif("livraisonKm")} />
                      <span>{priceCurrency}</span>
                    </div>
                    <span className={styles.hint}>Sans prix au km, vous ne livrez pas au-delà du rayon.</span>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="loc-liv-max">Distance maximale — optionnel</label>
                    <div className={styles.inputAffix}>
                      <input id="loc-liv-max" type="number" name="livraisonRayonMaxKm" value={vehicle.livraisonRayonMaxKm} onChange={handleVehChange} min="1" placeholder="Ex : 60" />
                      <span>km</span>
                    </div>
                  </div>
                </>}
                </>}
              </>}

              {adType === "vente" && (
                <>
                  {voir("prix") && (
                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label htmlFor="vte-prix">Prix de vente *</label>
                    <div className={styles.inputAffix}>
                      <input id="vte-prix" type="number" value={priceEntryForSale}
                        onChange={(e) => handlePriceEntryChange("priceForSale", e.target.value)}
                        placeholder={exempleTarif("vente")} min="0" />
                      <span>{priceCurrency}</span>
                    </div>
                    {errors.priceForSale && <span className={styles.err}>{errors.priceForSale}</span>}
                  </div>
                  )}

                  {/* ── Fiche vente complète (2026-12-12) : affichée à l'acheteur ── */}
                  {voir("regles") && <>
                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label htmlFor="vte-statut">Statut administratif *</label>
                    <select id="vte-statut" value={vehicle.statutAdministratif} onChange={(e) => setVehicle((p) => ({ ...p, statutAdministratif: e.target.value }))}>
                      <option value="">Choisir…</option>
                      {STATUTS_ADMINISTRATIFS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
                    </select>
                    <span className={styles.hint}>Carte grise à votre nom ?</span>
                    <div role="radiogroup" aria-label="Carte grise" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-carteGriseAuNom" checked={vehicle.carteGriseAuNom === true} onChange={() => setVehicle((p) => ({ ...p, carteGriseAuNom: true }))} />
                        Oui, à mon nom
                      </label>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-carteGriseAuNom" checked={vehicle.carteGriseAuNom === false} onChange={() => setVehicle((p) => ({ ...p, carteGriseAuNom: false }))} />
                        Non
                      </label>
                    </div>
                    {errors.statutAdministratif && <span className={styles.err}>{errors.statutAdministratif}</span>}
                  </div>

                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label htmlFor="vte-proprio">Historique *</label>
                    {vehicle.etat !== "Neuf" && (
                      <input id="vte-proprio" type="number" min="1" max="20" value={vehicle.nombreProprietaires}
                        onChange={(e) => setVehicle((p) => ({ ...p, nombreProprietaires: e.target.value }))}
                        placeholder="Nombre de propriétaires (1 = première main)" aria-label="Nombre de propriétaires" />
                    )}
                    <span className={styles.hint}>Carnet d'entretien</span>
                    <div role="radiogroup" aria-label="Carnet d'entretien" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-carnetEntretien" checked={vehicle.carnetEntretien === true} onChange={() => setVehicle((p) => ({ ...p, carnetEntretien: true }))} />
                        Disponible
                      </label>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-carnetEntretien" checked={vehicle.carnetEntretien === false} onChange={() => setVehicle((p) => ({ ...p, carnetEntretien: false }))} />
                        Pas de carnet
                      </label>
                    </div>
                    <span className={styles.hint}>Accident déclaré</span>
                    <div role="radiogroup" aria-label="Accident déclaré" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-accidentDeclare" checked={vehicle.accidentDeclare === true} onChange={() => setVehicle((p) => ({ ...p, accidentDeclare: true }))} />
                        Oui
                      </label>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-accidentDeclare" checked={vehicle.accidentDeclare === false} onChange={() => setVehicle((p) => ({ ...p, accidentDeclare: false }))} />
                        Aucun
                      </label>
                    </div>
                    {errors.historique && <span className={styles.err}>{errors.historique}</span>}
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="vte-cv">Puissance fiscale *</label>
                    <div className={styles.inputAffix}>
                      <input id="vte-cv" type="number" min="1" max="100" value={vehicle.puissanceFiscale}
                        onChange={(e) => setVehicle((p) => ({ ...p, puissanceFiscale: e.target.value }))} placeholder="Ex : 6" />
                      <span>CV</span>
                    </div>
                    {errors.puissanceFiscale && <span className={styles.err}>{errors.puissanceFiscale}</span>}
                  </div>
                  {vehicle.etat !== "Neuf" && (
                    <div className={styles.field}>
                      <label>Visite technique valide *</label>
                      <div role="radiogroup" aria-label="Visite technique" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-visiteTechniqueValide" checked={vehicle.visiteTechniqueValide === true} onChange={() => setVehicle((p) => ({ ...p, visiteTechniqueValide: true }))} />
                        Oui
                      </label>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-visiteTechniqueValide" checked={vehicle.visiteTechniqueValide === false} onChange={() => setVehicle((p) => ({ ...p, visiteTechniqueValide: false }))} />
                        À refaire
                      </label>
                    </div>
                      {vehicle.visiteTechniqueValide === true && (
                        <input id="vte-vt-date" type="date" value={vehicle.visiteTechniqueDate} aria-label="Valable jusqu'au"
                          onChange={(e) => setVehicle((p) => ({ ...p, visiteTechniqueDate: e.target.value }))} />
                      )}
                      {errors.visiteTechnique && <span className={styles.err}>{errors.visiteTechnique}</span>}
                    </div>
                  )}
                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label>Conditions de vente particulières — optionnel</label>
                    <textarea name="conditionsVente" value={vehicle.conditionsVente}
                      onChange={handleVehChange} rows={3}
                      placeholder="Ex : pièces d'usure changées récemment, deux clés, factures disponibles..." />
                  </div>
                  </>}

                  {voir("prix") && <>
                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label>Conditions commerciales *</label>
                    <span className={styles.hint}>Prix</span>
                    <div role="radiogroup" aria-label="Prix négociable" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-prixNegociable" checked={vehicle.prixNegociable === true} onChange={() => setVehicle((p) => ({ ...p, prixNegociable: true }))} />
                        Négociable
                      </label>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-prixNegociable" checked={vehicle.prixNegociable === false} onChange={() => setVehicle((p) => ({ ...p, prixNegociable: false }))} />
                        Prix ferme
                      </label>
                    </div>
                    <span className={styles.hint}>Reprise de l'ancien véhicule de l'acheteur</span>
                    <div role="radiogroup" aria-label="Reprise" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-repriseAcceptee" checked={vehicle.repriseAcceptee === true} onChange={() => setVehicle((p) => ({ ...p, repriseAcceptee: true }))} />
                        J'accepte la reprise
                      </label>
                      <label className={styles.checkboxRow}>
                        <input type="radio" name="vte-repriseAcceptee" checked={vehicle.repriseAcceptee === false} onChange={() => setVehicle((p) => ({ ...p, repriseAcceptee: false }))} />
                        Pas de reprise
                      </label>
                    </div>
                    <div className={styles.inputAffix} style={{ maxWidth: 260 }}>
                      <input id="vte-garantie" type="number" min="0" max="120" value={vehicle.garantieMois} aria-label="Garantie en mois"
                        onChange={(e) => setVehicle((p) => ({ ...p, garantieMois: e.target.value }))} placeholder="Garantie (0 si aucune)" />
                      <span>mois</span>
                    </div>
                    {errors.commercial && <span className={styles.err}>{errors.commercial}</span>}
                  </div>

                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label>Quand recevez-vous les acheteurs pour un essai ? *</label>
                    <div className={styles.checkboxRow}>
                      {JOURS_ESSAI.map(([j, l]) => {
                        const on = vehicle.essaiCreneaux.jours.includes(j);
                        return (
                          <label key={j} className={`${styles.checkItem} ${on ? styles.checkActive : ""}`}>
                            <input type="checkbox" checked={on} onChange={() => setVehicle((p) => ({
                              ...p, essaiCreneaux: { ...p.essaiCreneaux, jours: on ? p.essaiCreneaux.jours.filter((x) => x !== j) : JOURS_ESSAI.map(([k]) => k).filter((k) => k === j || p.essaiCreneaux.jours.includes(k)) },
                            }))} />
                            {l}
                          </label>
                        );
                      })}
                    </div>
                    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                      <label htmlFor="vte-essai-debut" className={styles.hint}>De</label>
                      <input id="vte-essai-debut" type="time" value={vehicle.essaiCreneaux.debut} style={{ maxWidth: 140 }}
                        onChange={(e) => setVehicle((p) => ({ ...p, essaiCreneaux: { ...p.essaiCreneaux, debut: e.target.value } }))} />
                      <label htmlFor="vte-essai-fin" className={styles.hint}>à</label>
                      <input id="vte-essai-fin" type="time" value={vehicle.essaiCreneaux.fin} style={{ maxWidth: 140 }}
                        onChange={(e) => setVehicle((p) => ({ ...p, essaiCreneaux: { ...p.essaiCreneaux, fin: e.target.value } }))} />
                    </div>
                    <span className={styles.hint}>L'acheteur ne pourra demander un essai que sur ces jours et ces heures.</span>
                    {errors.essaiCreneaux && <span className={styles.err}>{errors.essaiCreneaux}</span>}
                  </div>

                  {/* ── LEASING OPTION ── */}
                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label className={`${styles.checkItem} ${leasing.disponible ? styles.checkActive : ""}`}
                      style={{ fontSize: "0.95rem", fontWeight: 700, padding: "0.75rem 1rem", borderRadius: "0.75rem" }}>
                      <input type="checkbox" checked={leasing.disponible}
                        onChange={(e) => setLeasing(p => ({ ...p, disponible: e.target.checked }))} />
                      <Landmark size={16} aria-hidden="true" /> Proposer l'option Leasing (paiement en mensualités)
                    </label>
                  </div>

                  {leasing.disponible && (
                    <>
                      <div className={styles.field}>
                        <label>Apport initial ({symbolePrix})</label>
                        <div className={styles.inputAffix}>
                          <input type="number" min="0" step="any" inputMode="decimal" value={leasing.apportInitial} aria-label={`Apport initial (${symbolePrix})`}
                            onChange={(e) => setLeasing(p => ({ ...p, apportInitial: e.target.value }))}
                            placeholder={exempleTarif("apport")} />
                          <span>{symbolePrix}</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label>Mensualité ({symbolePrix}/mois)</label>
                        <div className={styles.inputAffix}>
                          <input type="number" min="0" step="any" inputMode="decimal" value={leasing.mensualite} aria-label={`Mensualité (${symbolePrix}/mois)`}
                            onChange={(e) => setLeasing(p => ({ ...p, mensualite: e.target.value }))}
                            placeholder={exempleTarif("mensualite")} />
                          <span>{symbolePrix}/mois</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label>Durée du leasing</label>
                        <div className={styles.inputAffix}>
                          <select value={leasing.duree}
                            onChange={(e) => setLeasing(p => ({ ...p, duree: Number(e.target.value) }))}
                            style={{ flex: 1, padding: "0.65rem", borderRadius: "0.5rem", border: "1px solid #e2e8f0" }}>
                            {[12, 24, 36, 48, 60].map(m => (
                              <option key={m} value={m}>{m} mois ({Math.round(m / 12)} an{m > 12 ? "s" : ""})</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label>Taux d'intérêt annuel (%)</label>
                        <div className={styles.inputAffix}>
                          <input type="number" value={leasing.tauxInteret} min="0" max="30" step="0.5"
                            onChange={(e) => setLeasing(p => ({ ...p, tauxInteret: e.target.value }))}
                            placeholder="Ex : 8" />
                          <span>%/an</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="leasing-organisme">Organisme financeur *</label>
                        <input id="leasing-organisme" value={leasing.organisme} maxLength={120}
                          onChange={(e) => setLeasing(p => ({ ...p, organisme: e.target.value }))}
                          placeholder="Ex : banque ou société de financement" />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="leasing-fraisDossier">Frais de dossier * (0 si aucun)</label>
                        <div className={styles.inputAffix}>
                          <input id="leasing-fraisDossier" type="number" min="0" step="any" inputMode="decimal" value={leasing.fraisDossier}
                            onChange={(e) => setLeasing(p => ({ ...p, fraisDossier: e.target.value }))}
                            placeholder={exempleTarif("fraisDossier")} />
                          <span>{symbolePrix}</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="leasing-optionAchat">Option d'achat en fin de contrat *</label>
                        <div className={styles.inputAffix}>
                          <input id="leasing-optionAchat" type="number" min="0" step="any" inputMode="decimal" value={leasing.optionAchat}
                            onChange={(e) => setLeasing(p => ({ ...p, optionAchat: e.target.value }))}
                            placeholder={exempleTarif("optionAchat")} />
                          <span>{symbolePrix}</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="leasing-kmAnnuel">Kilométrage annuel inclus *</label>
                        <div className={styles.inputAffix}>
                          <input id="leasing-kmAnnuel" type="number" min="0" step="any" inputMode="decimal" value={leasing.kmAnnuel}
                            onChange={(e) => setLeasing(p => ({ ...p, kmAnnuel: e.target.value }))}
                            placeholder="Ex : 15000" />
                          <span>km/an</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="leasing-prixKmSup">Prix du km supplémentaire *</label>
                        <div className={styles.inputAffix}>
                          <input id="leasing-prixKmSup" type="number" min="0" step="any" inputMode="decimal" value={leasing.prixKmSup}
                            onChange={(e) => setLeasing(p => ({ ...p, prixKmSup: e.target.value }))}
                            placeholder={exempleTarif("prixKmSup")} />
                          <span>{symbolePrix}/km</span>
                        </div>
                      </div>
                      {errors.leasing && <span className={`${styles.err} ${styles.colSpan2}`}>{errors.leasing}</span>}
                      <div className={`${styles.field} ${styles.colSpan2}`}>
                        <label>Conditions du leasing (optionnel)</label>
                        <textarea rows={2} value={leasing.description} placeholder="Ex : Apport + 36 mensualités sans intérêts..."
                          onChange={(e) => setLeasing(p => ({ ...p, description: e.target.value }))}
                          style={{ width: "100%", padding: "0.65rem", borderRadius: "0.5rem", border: "1px solid #e2e8f0", resize: "vertical", fontFamily: "inherit" }} />
                      </div>
                      {leasing.mensualite > 0 && (
                        <div className={`${styles.pricePreview} ${styles.colSpan2}`} style={{ marginTop: 0 }}>
                          <div className={styles.priceItem}><span>Apport initial</span><strong>{montantSaisi("", leasing.apportInitial || 0)}</strong></div>
                          <div className={styles.priceItem}><span>Mensualité</span><strong>{montantSaisi("", leasing.mensualite)} / mois</strong></div>
                          <div className={styles.priceItem}><span>Durée</span><strong>{leasing.duree} mois</strong></div>
                          <div className={styles.priceItem}><span>Total estimé</span>
                            <strong style={{ color: "#1e3a6e" }}>
                              {montantSaisi("", Number(leasing.apportInitial || 0) + Number(leasing.mensualite) * Number(leasing.duree))}
                            </strong>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* ── CRÉDIT CLASSIQUE OPTION ── */}
                  <div className={`${styles.field} ${styles.colSpan2}`}>
                    <label className={`${styles.checkItem} ${credit.disponible ? styles.checkActive : ""}`}
                      style={{ fontSize: "0.95rem", fontWeight: 700, padding: "0.75rem 1rem", borderRadius: "0.75rem" }}>
                      <input type="checkbox" checked={credit.disponible}
                        onChange={(e) => setCredit(p => ({ ...p, disponible: e.target.checked }))} />
                      <CreditCard size={16} aria-hidden="true" /> Proposer l'option Crédit classique (financement bancaire, propriété immédiate)
                    </label>
                  </div>

                  {credit.disponible && (
                    <>
                      <div className={styles.field}>
                        <label>Apport initial ({symbolePrix})</label>
                        <div className={styles.inputAffix}>
                          <input type="number" min="0" step="any" inputMode="decimal" value={credit.apportInitial} aria-label={`Apport initial (${symbolePrix})`}
                            onChange={(e) => setCredit(p => ({ ...p, apportInitial: e.target.value }))}
                            placeholder={exempleTarif("apport")} />
                          <span>{symbolePrix}</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label>Mensualité ({symbolePrix}/mois)</label>
                        <div className={styles.inputAffix}>
                          <input type="number" min="0" step="any" inputMode="decimal" value={credit.mensualite} aria-label={`Mensualité (${symbolePrix}/mois)`}
                            onChange={(e) => setCredit(p => ({ ...p, mensualite: e.target.value }))}
                            placeholder={exempleTarif("mensualite")} />
                          <span>{symbolePrix}/mois</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label>Durée du crédit</label>
                        <div className={styles.inputAffix}>
                          <select value={credit.duree}
                            onChange={(e) => setCredit(p => ({ ...p, duree: Number(e.target.value) }))}
                            style={{ flex: 1, padding: "0.65rem", borderRadius: "0.5rem", border: "1px solid #e2e8f0" }}>
                            {[12, 24, 36, 48, 60].map(m => (
                              <option key={m} value={m}>{m} mois ({Math.round(m / 12)} an{m > 12 ? "s" : ""})</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label>Taux d'intérêt annuel (%)</label>
                        <div className={styles.inputAffix}>
                          <input type="number" value={credit.tauxInteret} min="0" max="30" step="0.5"
                            onChange={(e) => setCredit(p => ({ ...p, tauxInteret: e.target.value }))}
                            placeholder="Ex : 8" />
                          <span>%/an</span>
                        </div>
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="credit-organisme">Organisme financeur *</label>
                        <input id="credit-organisme" value={credit.organisme} maxLength={120}
                          onChange={(e) => setCredit(p => ({ ...p, organisme: e.target.value }))}
                          placeholder="Ex : banque ou société de financement" />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="credit-fraisDossier">Frais de dossier * (0 si aucun)</label>
                        <div className={styles.inputAffix}>
                          <input id="credit-fraisDossier" type="number" min="0" step="any" inputMode="decimal" value={credit.fraisDossier}
                            onChange={(e) => setCredit(p => ({ ...p, fraisDossier: e.target.value }))}
                            placeholder={exempleTarif("fraisDossier")} />
                          <span>{symbolePrix}</span>
                        </div>
                      </div>
                      {errors.credit && <span className={`${styles.err} ${styles.colSpan2}`}>{errors.credit}</span>}
                      <div className={`${styles.field} ${styles.colSpan2}`}>
                        <label>Conditions du crédit (optionnel)</label>
                        <textarea rows={2} value={credit.description} placeholder="Ex : Financement via partenaire bancaire agréé..."
                          onChange={(e) => setCredit(p => ({ ...p, description: e.target.value }))}
                          style={{ width: "100%", padding: "0.65rem", borderRadius: "0.5rem", border: "1px solid #e2e8f0", resize: "vertical", fontFamily: "inherit" }} />
                      </div>
                      {credit.mensualite > 0 && (
                        <div className={`${styles.pricePreview} ${styles.colSpan2}`} style={{ marginTop: 0 }}>
                          <div className={styles.priceItem}><span>Apport initial</span><strong>{montantSaisi("", credit.apportInitial || 0)}</strong></div>
                          <div className={styles.priceItem}><span>Mensualité</span><strong>{montantSaisi("", credit.mensualite)} / mois</strong></div>
                          <div className={styles.priceItem}><span>Durée</span><strong>{credit.duree} mois</strong></div>
                          <div className={styles.priceItem}><span>Total estimé</span>
                            <strong style={{ color: "#1e3a6e" }}>
                              {montantSaisi("", Number(credit.apportInitial || 0) + Number(credit.mensualite) * Number(credit.duree))}
                            </strong>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  </>}
                </>
              )}
            </div>

            {voir("prix") && (vehicle.pricePerDay > 0 || vehicle.priceForSale > 0) && (
              <div className={styles.pricePreview}>
                {adType === "location" && <>
                  <div className={styles.priceItem}><span>Prix / jour</span><strong>{montantSaisi(priceEntryPerDay, vehicle.pricePerDay)}</strong></div>
                  {vehicle.caution > 0 && <div className={styles.priceItem}><span>Caution</span><strong>{montantSaisi(cautionEntry, vehicle.caution)}</strong></div>}
                </>}
                {adType === "vente" && (
                  <div className={styles.priceItem}><span>Prix de vente</span><strong>{montantSaisi(priceEntryForSale, vehicle.priceForSale)}</strong></div>
                )}
              </div>
            )}
          </div>
        );

      // ── ÉTAPE 6 : Photos & Description ────────────────────────────────────
      case 6: {
        const isDriverMode = adType === "chauffeur";
        const desc = isDriverMode ? driver.description : vehicle.description;
        const canAdd = photos.length < MAX_PHOTOS;

        return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><Camera size={16} aria-hidden="true" /> Photos & Description</h2>

            {isDriverMode && (
              <div className={styles.field} style={{ marginBottom: "1.25rem" }}>
                <label>Photo de profil du chauffeur *</label>
                {errors.driverProfilePhoto && <span className={styles.err}>{errors.driverProfilePhoto}</span>}
                <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginTop: "0.5rem" }}>
                  {driverProfilePhoto
                    ? <img src={driverProfilePhoto} alt="" style={{ width: 96, height: 96, borderRadius: "50%", objectFit: "cover" }} />
                    : <div style={{ width: 96, height: 96, borderRadius: "50%", background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "2rem" }}><UserRound size={40} aria-hidden="true" /></div>}
                  <label className={styles.dropBtn} style={{ cursor: "pointer" }}>
                    {driverProfilePhoto ? "Changer la photo" : "Choisir une photo"}
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={handleProfilePhotoFile} />
                  </label>
                </div>
              </div>
            )}

            {isDriverMode && (
              <div className={styles.field} style={{ marginBottom: "1.25rem" }}>
                <label className={styles.checkboxRow} style={{ display: "flex", alignItems: "flex-start", gap: 8, minHeight: 44, marginBottom: 8 }}>
                  <input type="checkbox" checked={!!driver.proposeEmploi} style={{ marginTop: 3 }}
                    onChange={(ev) => setDriver((d) => ({ ...d, proposeEmploi: ev.target.checked }))} />
                  <span>Je propose aussi ce chauffeur à l'embauche (CDD ou CDI)</span>
                </label>
                <label>CV du chauffeur {cvExige ? "*" : "(facultatif)"}</label>
                <span className={styles.hint} style={{ display: "block" }}>
                  {cvExige
                    ? "Obligatoire : ce chauffeur est proposé au mois ou à l'embauche, l'employeur consulte son CV."
                    : "Demandé seulement si le chauffeur est proposé au mois (tarif au mois) ou à l'embauche."}
                </span>
                {errors.driverCv && <span className={styles.err}>{errors.driverCv}</span>}
                <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginTop: "0.5rem" }}>
                  <div style={{ width: 40, height: 40, borderRadius: 8, background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.3rem", flexShrink: 0 }}><FileText size={20} aria-hidden="true" /></div>
                  <label className={styles.dropBtn} style={{ cursor: "pointer" }}>
                    {driverCv ? "Changer le CV" : "Choisir un fichier (PDF ou image)"}
                    <input type="file" accept="application/pdf,image/*" style={{ display: "none" }} onChange={handleCvFile} />
                  </label>
                  {driverCvName && <span className={styles.hint} style={{ margin: 0 }}>{driverCvName}</span>}
                </div>
              </div>
            )}

            {/* Restructuration réservation 2026-09 : pièce d'identité + permis
                joints directement ici, à la publication du profil — remplace
                l'ancien aller-retour bloquant par /kyc (voir
                driverController.processDriverDocuments). Aucun OCR, aucune
                revue manuelle bloquante : le profil est publié dès que le
                dossier est complet (2026-12-16), l'admin contrôle après coup. */}
            {isDriverMode && (
              <div className={styles.field} style={{ marginBottom: "1.25rem" }}>
                <label>Pièce d'identité (facultatif)</label>
                {errors.driverIdFront && <span className={styles.err}>{errors.driverIdFront}</span>}
                <select className={styles.input} value={driverIdType} onChange={(e) => setDriverIdType(e.target.value)} style={{ margin: "0.5rem 0" }}>
                  <option value="cni">Carte d'identité</option>
                  <option value="passport">Passeport</option>
                  <option value="carte_sejour">Carte de séjour</option>
                </select>
                <div style={{ display: "flex", gap: "1rem" }}>
                  <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleDriverDocFile(e, setDriverIdFront)} />
                    {driverIdFront ? <img src={driverIdFront} alt="" style={{ maxHeight: 90, borderRadius: 8 }} /> : <span>Ajouter le recto</span>}
                  </label>
                  <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleDriverDocFile(e, setDriverIdBack)} />
                    {driverIdBack ? <img src={driverIdBack} alt="" style={{ maxHeight: 90, borderRadius: 8 }} /> : <span>Ajouter le verso (optionnel)</span>}
                  </label>
                </div>
              </div>
            )}

            {isDriverMode && (
              <div className={styles.field} style={{ marginBottom: "1.25rem" }}>
                <label>Permis de conduire *</label>
                {errors.driverLicenseFront && <span className={styles.err}>{errors.driverLicenseFront}</span>}
                <div style={{ display: "flex", gap: "1rem" }}>
                  <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleDriverDocFile(e, setDriverLicenseFront)} />
                    {driverLicenseFront ? <img src={driverLicenseFront} alt="" style={{ maxHeight: 90, borderRadius: 8 }} /> : <span>Ajouter le recto</span>}
                  </label>
                  <label style={{ flex: 1, cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleDriverDocFile(e, setDriverLicenseBack)} />
                    {driverLicenseBack ? <img src={driverLicenseBack} alt="" style={{ maxHeight: 90, borderRadius: 8 }} /> : <span>Ajouter le verso (optionnel)</span>}
                  </label>
                </div>
              </div>
            )}

            {/* Pièces du véhicule (2026-12-12) : privées, vues par l'administration seulement. */}
            {isDriverMode && driver.vehiculePersonnel && (
              <div className={styles.field} style={{ marginBottom: "1.25rem" }}>
                <label>Papiers du véhicule *</label>
                <span className={styles.hint}>Jamais montrés au client : il voit seulement « véhicule assuré ».</span>
                {errors.vehDocs && <span className={styles.err}>{errors.vehDocs}</span>}
                <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
                  {[["carteGrise", "Carte grise *"], ["assurance", "Attestation d'assurance *"], ["visiteTechnique", "Visite technique (optionnel)"]].map(([cle, lib]) => (
                    <label key={cle} style={{ flex: "1 1 160px", cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem" }}>
                      <input type="file" accept="image/*" style={{ display: "none" }}
                        onChange={(e) => handleDriverDocFile(e, (v) => setVehDocs((p) => ({ ...p, [cle]: v })))} />
                      {vehDocs[cle] ? <img src={vehDocs[cle]} alt="" style={{ maxHeight: 90, borderRadius: 8 }} /> : <span>{lib}</span>}
                    </label>
                  ))}
                </div>
              </div>
            )}
            {isDriverMode && identity.typePubliant !== "particulier" && (
              <div className={styles.field} style={{ marginBottom: "1.25rem" }}>
                <label>Autorisation de transport de personnes (si vous en avez une)</label>
                <span className={styles.hint}>Facultative ici ; l'administration la demande aux professionnels quand la loi du pays l'exige.</span>
                <label style={{ cursor: "pointer", border: "1.5px dashed #cbd5e1", borderRadius: 10, padding: 14, textAlign: "center", fontSize: "0.85rem", maxWidth: 260 }}>
                  <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleDriverDocFile(e, setAutorisationTransport)} />
                  {autorisationTransport ? <img src={autorisationTransport} alt="" style={{ maxHeight: 90, borderRadius: 8 }} /> : <span>Ajouter le document</span>}
                </label>
              </div>
            )}

            {(!isDriverMode || driver.vehiculePersonnel) && (
              <>
                {isDriverMode && <p className={styles.hint}><Car size={16} aria-hidden="true" /> Photos du véhicule (chauffeur avec véhicule) *</p>}
                {errors.photos && (
                  <p className={styles.err} style={{ marginBottom: "0.75rem" }}>{errors.photos}</p>
                )}

                {/* ── Zone upload ── */}
                <div className={styles.uploadSection}>
              <div className={styles.uploadMeta}>
                <span>{photos.length} / {MAX_PHOTOS} photos</span>
                <span className={styles.uploadHint}>JPG, PNG, WEBP · max 5 Mo par photo</span>
              </div>

              {/* Grille de photos */}
              {photos.length > 0 && (
                <div className={styles.photoGrid}>
                  {photos.map((p, idx) => (
                    <div key={p.id} className={`${styles.photoSlot} ${idx === 0 ? styles.photoMain : ""}`}>
                      <img src={p.preview} alt={p.name} />
                      {idx === 0 && <span className={styles.mainBadge}>Photo principale</span>}
                      <button
                        type="button"
                        className={styles.photoRemove}
                        onClick={() => removePhoto(p.id)}
                        title="Supprimer"
                      >✕</button>
                    </div>
                  ))}

                  {/* Slot pour ajouter si place restante */}
                  {canAdd && (
                    <button
                      type="button"
                      className={styles.photoAdd}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <span>+</span>
                      <small>Ajouter</small>
                    </button>
                  )}
                </div>
              )}

              {/* Zone drag & drop (si aucune photo ou toutes les slots pas remplies) */}
              {photos.length === 0 && (
                <div
                  className={`${styles.dropZone} ${dragOver ? styles.dropZoneActive : ""}`}
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <div className={styles.dropIcon}><ImagePlus size={40} aria-hidden="true" /></div>
                  <p className={styles.dropTitle}>Glissez vos photos ici</p>
                  <p className={styles.dropSub}>ou cliquez pour sélectionner</p>
                  <span className={styles.dropBtn}>Parcourir les fichiers</span>
                </div>
              )}

              {/* Bouton secondaire si déjà des photos mais pas au max */}
              {photos.length > 0 && canAdd && (
                <div
                  className={`${styles.dropZoneSmall} ${dragOver ? styles.dropZoneActive : ""}`}
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <span><Paperclip size={16} aria-hidden="true" /></span>
                  <span> Glisser ou cliquer pour ajouter d'autres photos</span>
                  <span className={styles.remainBadge}>
                    {`${MAX_PHOTOS - photos.length} restante${MAX_PHOTOS - photos.length > 1 ? "s" : ""}`}
                  </span>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: "none" }}
                onChange={handleFileInput}
              />
                </div>
              </>
            )}

            {/* ── Description ── */}
            <div className={`${styles.field} ${styles.mt2}`}>
              <label>
                Description
                <span className={styles.charCount}>{desc.length} / 1000</span>
              </label>
              <p className={styles.hint}>
                Décrivez ce que vous proposez — équipements, état, points forts, conditions...
                <em> (facultatif, 10 caractères minimum si renseignée)</em>
              </p>
              <textarea
                rows="6"
                value={desc}
                onChange={e => isDriverMode ? setDrv("description", e.target.value) : setVeh("description", e.target.value)}
                placeholder={isDriverMode
                  ? "Ex : Chauffeur expérimenté, ponctuel, véhicule climatisé, disponible 7j/7..."
                  : "Ex : Véhicule en excellent état, entretien récent, full options, GPS intégré, jamais accidenté..."}
                maxLength={1000}
              />
              {errors.description && <span className={styles.err}>{errors.description}</span>}
            </div>
          </div>
        );
      }

      // ── ÉTAPE 7 : Vérification & soumission ──────────────────────────────
      case 7: {
        const isC = adType === "chauffeur";
        const mainImg = isC ? driverProfilePhoto : (photos[0]?.preview || null);
        return (
          <div className={styles.card}>
            <h2 className={styles.cardTitle}><CheckCircle2 size={16} aria-hidden="true" /> Vérification de l'annonce</h2>
            <p className={styles.cardSub}>Vérifiez toutes les informations avant de publier. Une annonce complète est mise en ligne dès l'envoi.</p>

            <div className={styles.previewBox}>
              <div className={styles.previewHeader}>
                {mainImg && <img src={mainImg} alt="" className={styles.previewImg} onError={e => e.target.style.display="none"} />}
                <div>
                  <h3>{isC ? driver.title : vehicle.title}</h3>
                  <div className={styles.tagRow}>
                    <span className={styles.tagBlue}>{adType === "location" ? "Location" : adType === "vente" ? "Vente" : "Chauffeur"}</span>
                    {!isC && <span className={styles.tagGray}>{vehicle.vehicleType || "Véhicule"}</span>}
                    {!isC && <span className={styles.tagGray}>{vehicle.marque} {vehicle.modele} {vehicle.annee}</span>}
                  </div>
                </div>
              </div>

              <div className={styles.summaryGrid}>
                <div className={styles.summaryBlock}>
                  <h4>Contact</h4>
                  <p>{identity.typePubliant !== "particulier" && identity.nomEntreprise ? identity.nomEntreprise + " — " : ""}{identity.prenom} {identity.nom}</p>
                  <p><Phone size={16} aria-hidden="true" /> {identity.telephone}</p>
                  <p><MapPin size={16} aria-hidden="true" /> {identity.ville}{identity.adresse ? ", " + identity.adresse : ""}</p>
                </div>

                {!isC && (
                  <div className={styles.summaryBlock}>
                    <h4>Caractéristiques</h4>
                    <p><Fuel size={16} aria-hidden="true" /> {vehicle.carburant} · <Settings size={16} aria-hidden="true" /> {vehicle.transmission}</p>
                    <p><Users size={16} aria-hidden="true" /> {vehicle.nombrePlaces} places · <DoorOpen size={16} aria-hidden="true" /> {vehicle.nombrePortes} portes</p>
                    {vehicle.kilometrage && <p><Gauge size={16} aria-hidden="true" /> {fmt(vehicle.kilometrage)} km</p>}
                    {vehicle.couleur && <p><Palette size={16} aria-hidden="true" /> {vehicle.couleur}</p>}
                  </div>
                )}

                {adType === "location" && (
                  <div className={styles.summaryBlock}>
                    {/* Ce que le client verra dans « Bon à savoir » (2026-12-12). */}
                    <h4>Conditions</h4>
                    <p>{vehicle.kmIllimite === true ? "Kilométrage illimité" : `${vehicle.kmParJour || "?"} km inclus par jour, puis ${montantSaisi(vehicle.prixKmSup, vehicle.prixKmSup)} / km`}</p>
                    <p>Carburant : {(POLITIQUES_CARBURANT.find(([c]) => c === vehicle.fuelPolicy)?.[1] || "?").toLowerCase()}</p>
                    <p>{vehicle.insuranceIncluded ? `Assurance incluse${Number(vehicle.franchise) > 0 ? ` (franchise ${montantSaisi(vehicle.franchise, vehicle.franchise)})` : ""}` : "Assurance non incluse"}</p>
                    <p>Conducteur : {vehicle.ageMin} ans minimum{Number(vehicle.permisAnneesMin) > 0 ? `, ${vehicle.permisAnneesMin} an${Number(vehicle.permisAnneesMin) > 1 ? "s" : ""} de permis` : ""}</p>
                    <p>{vehicle.livraisonActive
                      ? `Livraison : ${Number(vehicle.livraisonForfait) > 0 ? montantSaisi(vehicle.livraisonForfait, vehicle.livraisonForfait) : "offerte"} jusqu'à ${vehicle.livraisonRayonVilleKm || 15} km${Number(vehicle.livraisonPrixKm) > 0 ? `, puis ${montantSaisi(vehicle.livraisonPrixKm, vehicle.livraisonPrixKm)} / km` : ""}${Number(vehicle.livraisonRayonMaxKm) > 0 ? ` (jusqu'à ${vehicle.livraisonRayonMaxKm} km)` : ""}`
                      : "Retrait en agence uniquement"}</p>
                  </div>
                )}

                {adType === "vente" && (
                  <div className={styles.summaryBlock} data-testid="recap-fiche-vente">
                    {/* Ce que l'acheteur verra dans « Bon à savoir » (2026-12-12). */}
                    <h4>Fiche vente</h4>
                    <p>{STATUTS_ADMINISTRATIFS.find(([c]) => c === vehicle.statutAdministratif)?.[1] || "Statut ?"} · carte grise {vehicle.carteGriseAuNom ? "à mon nom" : "pas à mon nom"}</p>
                    <p>{vehicle.etat === "Neuf" ? "Véhicule neuf" : Number(vehicle.nombreProprietaires) === 1 ? "Première main" : `${vehicle.nombreProprietaires || "?"} propriétaires`} · {vehicle.carnetEntretien ? "carnet d'entretien" : "sans carnet"} · {vehicle.accidentDeclare ? "accident déclaré" : "aucun accident déclaré"}</p>
                    <p>{vehicle.puissanceFiscale || "?"} CV{vehicle.etat !== "Neuf" ? ` · visite technique ${vehicle.visiteTechniqueValide ? `valide${vehicle.visiteTechniqueDate ? ` jusqu'au ${new Date(vehicle.visiteTechniqueDate).toLocaleDateString("fr-FR", { timeZone: "UTC" })}` : ""}` : "à refaire"}` : ""}</p>
                    {(vehicle.miseEnCirculation || txt(vehicle.vin) || liste(vehicle.equipements).length > 0) && (
                      <p>{[
                        vehicle.miseEnCirculation && `1re mise en circulation : ${vehicle.miseEnCirculation.split("-").reverse().join("/")}`,
                        txt(vehicle.vin) && `VIN ${txt(vehicle.vin)}`,
                        liste(vehicle.equipements).length > 0 && EQUIPEMENTS_VENTE.filter(([c]) => liste(vehicle.equipements).includes(c)).map(([, l]) => l).join(", "),
                      ].filter(Boolean).join(" · ")}</p>
                    )}
                    <p>{vehicle.prixNegociable ? "Prix négociable" : "Prix ferme"} · {vehicle.repriseAcceptee ? "reprise acceptée" : "pas de reprise"} · {Number(vehicle.garantieMois) > 0 ? `garantie ${vehicle.garantieMois} mois` : "sans garantie"}</p>
                    <p><Clock size={16} aria-hidden="true" /> Essais : {JOURS_ESSAI.filter(([c]) => vehicle.essaiCreneaux.jours.includes(c)).map(([, l]) => l).join(" ")} · {vehicle.essaiCreneaux.debut}–{vehicle.essaiCreneaux.fin}</p>
                  </div>
                )}

                {isC && (
                  <div className={styles.summaryBlock}>
                    <h4>Profil</h4>
                    <p><UserRound size={16} aria-hidden="true" /> {driver.firstName} {driver.lastName}</p>
                    <p><IconeCarte size={16} aria-hidden="true" /> {[driver.ville, ...driver.villesCouvertes].filter(Boolean).join(", ") || driver.zone}{driver.longueDistance ? " · longues distances" : ""}</p>
                    <p><Clock size={16} aria-hidden="true" /> {driver.disponibilite} · {JOURS_CHAUFFEUR.filter(([c]) => driver.horaires.jours.includes(c)).map(([, l]) => l).join(" ")} · {driver.horaires.debut}–{driver.horaires.fin}{driver.horaires.nuit ? " · nuit" : ""}</p>
                    <p>Journée = {driver.heuresParJournee} h · {INCLUS_CHAUFFEUR.map(([c, l]) => `${l} ${driver.inclus[c] === true ? "inclus" : driver.inclus[c] === false ? "en plus" : "?"}`).join(" · ")}</p>
                    <p><MessageCircle size={16} aria-hidden="true" /> {driver.langues.join(", ")}</p>
                    {/* Récap complet du véhicule (2026-12-12) : la simulation ne montrait ni modèle ni places pour une Dacia Lodgy 6 places. */}
                    <p>{driver.vehiculePersonnel ? <Car size={14} aria-hidden="true" /> : <Footprints size={14} aria-hidden="true" />} {driver.vehiculePersonnel
                      ? `Avec véhicule : ${[
                          [driver.vehicule.marque, driver.vehicule.modele, driver.vehicule.annee].filter(Boolean).join(" ") || driver.typeVehicule || "modèle non précisé",
                          driver.vehicule.places ? `${driver.vehicule.places} places` : null,
                          driver.vehicule.bagages ? `${driver.vehicule.bagages} valise${Number(driver.vehicule.bagages) > 1 ? "s" : ""}` : null,
                          driver.vehicule.climatisation ? "climatisé" : null,
                          `${photos.length} photo${photos.length > 1 ? "s" : ""}`,
                        ].filter(Boolean).join(" · ")}`
                      : "Sans véhicule"}</p>
                    {driver.options.length > 0 && <p>Options : {OPTIONS_CHAUFFEUR.filter(([c]) => driver.options.includes(c)).map(([, l]) => l).join(", ")}</p>}
                  </div>
                )}

                <div className={styles.summaryBlock}>
                  <h4>Tarif</h4>
                  {adType === "location" && <>
                    <p className={styles.bigPrice}>{montantSaisi(priceEntryPerDay, vehicle.pricePerDay)}<small>/jour</small></p>
                    {vehicle.caution > 0 && <p>Caution : {montantSaisi(cautionEntry, vehicle.caution)}</p>}
                  </>}
                  {adType === "vente" && (
                    <p className={styles.bigPrice}>{montantSaisi(priceEntryForSale, vehicle.priceForSale)}</p>
                  )}
                  {isC && (driver.tarif > 0 || driver.tarifDemiJournee > 0 || driver.tarifHeure > 0 ? (
                    <>
                      {driver.tarif > 0 && <p className={styles.bigPrice}>{montantSaisi(tarifEntry, driver.tarif)}<small>/jour</small></p>}
                      {driver.tarifDemiJournee > 0 && <p>{montantSaisi(tarifDemiJourneeEntry, driver.tarifDemiJournee)}/demi-j.</p>}
                      {driver.vehiculePersonnel && driver.tarifHeure > 0 && <p>{montantSaisi(tarifHeureEntry, driver.tarifHeure)}/h</p>}
                      {Number(driver.tarifHeureSup) > 0 && <p>Heure supplémentaire : {montantSaisi(driver.tarifHeureSup, driver.tarifHeureSup)}</p>}
                      <p>Attente : {Number(driver.attente.gratuiteMinutes) || 0} min offertes{Number(driver.attente.prixHeure) > 0 ? `, puis ${montantSaisi(driver.attente.prixHeure, driver.attente.prixHeure)}/h` : ""}</p>
                      {transfert.actif && prixTransfert > 0 && <p>Transfert : {transfert.libelle || "trajet fixe"} — {montantSaisi(transfert.prixEntry, prixTransfert)}</p>}
                    </>
                  ) : <p className={styles.bigPrice} style={{ fontSize: "1rem" }}>Tarif non fixé (à négocier)</p>)}
                </div>
              </div>

              <div className={styles.summaryBlock}>
                <h4>Description</h4>
                <p className={styles.descText}>{isC ? driver.description : vehicle.description}</p>
              </div>
            </div>

            <div className={styles.submitNotice}>
              <span><Ico e="ℹ️" /></span>
              <p>{isC
                ? `Le profil est publié dès l'envoi si le dossier est complet (${estSociete ? "identité du gérant, permis du chauffeur" : "identité, permis"}${cvExige ? ", CV" : ""}). Sinon, il paraît automatiquement dès que la pièce manquante est fournie.`
                : "Une annonce complète est publiée tout de suite. Si un élément demande une vérification (prix, photos, informations), notre équipe la contrôle avant sa mise en ligne et vous prévient."}</p>
            </div>
          </div>
        );
      }

      default: return null;
    }
  };

  // ─── Écran résultat de validation ───────────────────────────────────────────
  if (result) {
    const cfg = {
      approved: {
        icon:    <CheckCircle2 size={56} aria-hidden="true" />,
        title:   "Annonce approuvée et publiée !",
        color:   "#10b981",
        bg:      "#ecfdf5",
        border:  "#6ee7b7",
        desc:    "Votre annonce est maintenant visible dans le catalogue. Les clients peuvent la consulter et effectuer des réservations.",
        cta:     "Voir mon espace partenaire",
      },
      pending: {
        icon:    <Hourglass size={56} aria-hidden="true" />,
        title:   "Annonce en cours d'examen",
        color:   "#f59e0b",
        bg:      "#fffbeb",
        border:  "#fcd34d",
        desc:    "Un élément de votre annonce demande une vérification : notre équipe la contrôle et vous prévient dès qu'elle est en ligne.",
        cta:     "Suivre mes annonces",
      },
      rejected: {
        icon:    <XCircle size={56} aria-hidden="true" />,
        title:   "Annonce non conforme",
        color:   "#ef4444",
        bg:      "#fef2f2",
        border:  "#fca5a5",
        desc:    "Votre annonce ne répond pas aux critères de publication. Corrigez les points ci-dessous et soumettez à nouveau.",
        cta:     "Corriger et republier",
      },
    }[result.status] || {};
    // Profil chauffeur : publication directe dès que le dossier du partenaire
    // est complet (exploitant, 2026-12-16) ; sinon il paraît dès que la pièce
    // manquante est fournie.
    if (result.type === "chauffeur" && result.status === "approved") {
      Object.assign(cfg, {
        title: "Profil chauffeur en ligne !",
        desc:  "Votre profil est visible des clients, qui peuvent vous réserver dès maintenant. Vos missions apparaîtront dans votre espace, rubrique « Mes missions ».",
        cta:   "Aller à mon espace",
      });
    }
    if (result.type === "chauffeur" && result.status === "pending") {
      const PIECES = { contact: "adresse e-mail ou téléphone confirmé", identite: "vérification d'identité (pièce + selfie)", permis: estSociete ? "permis de conduire du chauffeur" : "permis de conduire", cv: "CV du chauffeur (proposé au mois ou à l'embauche)", registre: "registre de commerce", identite_representant: "identité du gérant ou représentant légal (pièce + selfie)" };
      const manque = (result.manquants || []).map((c) => PIECES[c] || c);
      Object.assign(cfg, manque.length ? {
        title: "Profil enregistré : il manque une pièce",
        desc:  `Votre profil sera publié automatiquement dès que votre dossier sera complet. À fournir : ${manque.join(", ")}.`,
        cta:   "Compléter mon dossier",
        lien:  "/vendor/dossier",
      } : {
        title: "Profil enregistré, en attente",
        desc:  "Le contrôle automatique a relevé un point à vérifier sur votre permis ou votre CV. L'équipe VIT AUTO vous prévient dès que votre profil est en ligne.",
        cta:   "Aller à mon espace",
      });
    }

    const scoreColor =
      result.score >= 65 ? "#10b981" :
      result.score >= 40 ? "#f59e0b" : "#ef4444";

    return (
      <div className={styles.page}>
        <div className={styles.resultCard} style={{ borderColor: cfg.border, background: cfg.bg }}>
          {/* Icone + titre */}
          <div className={styles.resultIcon} style={{ color: cfg.color }}><Ico e={cfg.icon} /></div>
          <h2 className={styles.resultTitle} style={{ color: cfg.color }}>{cfg.title}</h2>
          <p className={styles.resultDesc}>{cfg.desc}</p>

          {/* Nom de l'annonce */}
          {result.vehicleName && (
            <div className={styles.resultVehicle}>"{result.vehicleName}"</div>
          )}

          {/* N° annonce — demandé explicitement (repère pour le support/suivi) */}
          {result.id && (
            <p className={styles.resultRef} style={{ textAlign: "center", fontSize: ".8rem", color: "#64748b", margin: "4px 0 0" }}>
              N° annonce : <strong>#{String(result.id).slice(-8).toUpperCase()}</strong>
            </p>
          )}

          {/* Score de qualité */}
          {result.score != null && (
            <div className={styles.resultScoreWrap}>
              <div className={styles.resultScoreLabel}>
                Score de qualité : <strong style={{ color: scoreColor }}>{result.score}/100</strong>
              </div>
              <div className={styles.resultScoreBar}>
                <div
                  className={styles.resultScoreFill}
                  style={{ width: `${result.score}%`, background: scoreColor }}
                />
              </div>
            </div>
          )}

          {/* Erreurs bloquantes */}
          {result.errors.length > 0 && (
            <div className={styles.resultErrors}>
              <p className={styles.resultSectionTitle}>Problèmes à corriger :</p>
              <ul>
                {result.errors.map((e, i) => (
                  <li key={i}><XCircle size={16} aria-hidden="true" /> {e}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Avertissements */}
          {result.warnings.length > 0 && (
            <div className={styles.resultWarnings}>
              <p className={styles.resultSectionTitle}>
                {result.errors.length > 0 ? "Améliorations suggérées :" : "Points à améliorer :"}
              </p>
              <ul>
                {result.warnings.map((w, i) => (
                  <li key={i}><AlertTriangle size={16} aria-hidden="true" /> {w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Actions */}
          <div className={styles.resultActions}>
            <button
              className={styles.primaryBtn}
              onClick={() => navigate(cfg.lien || "/vendor/dashboard")}
            >
              {cfg.cta} →
            </button>
            {result.status === "rejected" && (
              <button
                className={styles.secondaryBtn}
                onClick={() => { setResult(null); setStep(1); }}
              >
                Modifier et soumettre à nouveau
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ─── UI principal ────────────────────────────────────────────────────────────
  const ETAPES = etapesDe(adType);
  return (
    <div className={styles.page}>
      {/* En-tête */}
      <div className={styles.header}>
        <h1>{adType === "chauffeur" ? "Publier votre profil chauffeur" : "Publier une annonce"}</h1>
        <p>Étape {step} sur {ETAPES.length} — {ETAPES[step - 1].label}</p>
        <button
          type="button"
          onClick={() => { clearDraft(); window.location.reload(); }}
          style={{ background: "none", border: "none", color: "#94a3b8", fontSize: ".78rem", textDecoration: "underline", cursor: "pointer", padding: 0 }}
        >
          Vider le brouillon et recommencer
        </button>
      </div>

      <RefusPublication refus={refus} />
      {!refus && <AvertissementQuota secteur={{ location: "loueur", vente: "vendeur", chauffeur: "chauffeur" }[adType]} />}

      {/* Bannière Import/Export — visible uniquement à l'étape 1, et
          seulement pour un compte qui couvre l'exportation : un loueur ou un
          vendeur n'a rien à y publier (secteurs séparés, règle de l'exploitant). */}
      {step === 1 && couvreSecteur(user, "exportateur") && (
        <div style={{
          background: "linear-gradient(135deg, rgba(30, 58, 110,.07), rgba(255,77,45,.06))",
          border: "1.5px solid rgba(30, 58, 110,.20)",
          borderRadius: 14,
          padding: "14px 20px",
          marginBottom: 20,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          flexWrap: "wrap",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ color: "#ff4d2d", display: "inline-flex" }}><Globe size={28} aria-hidden="true" /></span>
            <div>
              <strong style={{ display: "block", color: "#0f1b3f", fontSize: ".91rem", marginBottom: 2 }}>
                Vous importez ou exportez des véhicules ?
              </strong>
              <span style={{ color: "#64748b", fontSize: ".81rem" }}>
                Chine, France, Émirats et d'autres origines · Publiez dans la section dédiée Import/Export.
              </span>
            </div>
          </div>
          <Link
            to="/vendor/publish?tab=import-export"
            style={{
              display: "inline-block",
              padding: "8px 18px",
              background: "#ff4d2d",
              color: "#fff",
              borderRadius: 10,
              fontWeight: 700,
              textDecoration: "none",
              fontSize: ".83rem",
              whiteSpace: "nowrap",
            }}
          >
            Section Import/Export →
          </Link>
        </div>
      )}

      {/* Stepper */}
      <div className={styles.stepper}>
        {ETAPES.map((s, i) => (
          <div key={s.id} className={styles.stepWrap}>
            <div className={styles.stepCol}>
              <div className={`${styles.stepDot} ${step > s.id ? styles.done : step === s.id ? styles.active : ""}`}>
                {step > s.id ? "✓" : <s.Icone size={17} aria-hidden="true" />}
              </div>
              <span className={`${styles.stepLbl} ${step === s.id ? styles.stepLblActive : ""}`}>{s.label}</span>
            </div>
            {i < ETAPES.length - 1 && <div className={`${styles.stepLine} ${step > s.id ? styles.stepLineDone : ""}`} />}
          </div>
        ))}
      </div>

      {/* Contenu de l'étape — key force un remontage propre à chaque changement d'étape */}
      <div key={step}>
        {renderStep()}
      </div>

      {/* Navigation */}
      <div className={styles.nav}>
        {/* Le premier appui après une saisie était perdu : il refermait le
            clavier, la page se réagençait et le bouton se dérobait sous le
            doigt. Traité globalement — voir utils/appuiFiable.js. */}
        {step > 1 && (
          <button type="button" className={styles.prevBtn} onClick={prev}>
            ← Précédent
          </button>
        )}
        <div style={{ flex: 1 }} />
        {step < ETAPES.length ? (
          <button type="button" className={styles.nextBtn} onClick={next}>
            Suivant →
          </button>
        ) : (
          <button type="button" className={styles.submitBtn} onClick={handleSubmit} disabled={submitting}>
            {submitting ? "Envoi en cours..." : adType === "chauffeur"
              ? <><Rocket size={17} aria-hidden="true" /> Publier mon profil</>
              : <><Rocket size={17} aria-hidden="true" /> Publier l'annonce</>}
          </button>
        )}
      </div>
    </div>
  );
};

export default VendorSubmit;
