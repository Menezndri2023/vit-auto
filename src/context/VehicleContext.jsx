import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { useAuth } from "./AuthContext";
import { useCurrency } from "./CurrencyContext";
import { avecStatutAffiche } from "../utils/contestation";

// Convertit une commande MongoDB (backend) en format plat utilisé par les dashboards
const normalizeBackendBooking = (brut) => {
  const b = avecStatutAffiche(brut);
  const pos = b.location?.pickupPosition;
  const hasGps = pos && pos.lat != null && pos.lng != null;
  const veh = b.vehicle;
  const drv = b.driver;
  return {
    id:            b._id?.toString(),
    createdAt:     b.createdAt,
    updatedAt:     b.updatedAt,
    status:        b.status,
    type:          b.type,
    reference:     b.reference,
    vehicleName:   veh
      ? [veh.title, veh.marque, veh.modele].filter(Boolean).join(" ")
      : (drv ? `${drv.firstName || ""} ${drv.lastName || ""}`.trim() : (b.activity?.title || b.part?.title || "Véhicule")),
    vehicleId:     veh?._id?.toString() || (typeof veh === "string" ? veh : null),
    vehicleMode:   veh?.type === "vente" ? "Acheter" : (veh?.type || null),
    // Pièce détachée (secteur « pièces ») — commande livrée
    piece:         b.piece || null,
    partId:        b.part?._id?.toString() || (typeof b.part === "string" ? b.part : null),
    // Client
    firstName:     b.clientInfo?.firstName,
    lastName:      b.clientInfo?.lastName,
    email:         b.clientInfo?.email,
    phone:         b.clientInfo?.phone,
    clientInfo:    b.clientInfo,
    clientVerification: b.clientVerification,
    clientKycSnapshot: b.clientKycSnapshot,
    partnerKycVerification: b.partnerKycVerification,
    // Location
    location:      b.location,
    startDate:     b.location?.startDate,
    endDate:       b.location?.endDate,
    days:          b.location?.days,
    pickupLocation: b.location?.pickupLocation,
    pickupMethod:  b.location?.pickupMethod
      || (b.location?.pickupPosition?.lat != null ? "livraison"
          : b.location?.pickupLocation && !b.location.pickupLocation.startsWith("Retrait") ? "livraison"
          : "retrait"),
    pickupAddress: pos?.address || b.location?.pickupLocation,
    pickupLat:     hasGps ? pos.lat : null,
    pickupLng:     hasGps ? pos.lng : null,
    returnLocation: b.location?.returnLocation,
    selectedOptions: b.location?.options || {},
    deliveryFee:   b.location?.deliveryFee,
    // Essai
    essai:         b.essai,
    preferredDate: b.essai?.preferredDate,
    preferredTime: b.essai?.preferredTime,
    notes:         b.essai?.notes || b.chauffeur?.notes,
    // Chauffeur
    chauffeur:     b.chauffeur,
    // Leasing
    leasing:       b.leasing,
    // Finances — dans la devise de la réservation (lot 3b-2, 2026-12-03 : DH au
    // Maroc, € en France) ; "USD" pour une réservation antérieure.
    devise:        b.devise || "USD",
    montantTotal:  b.montantTotal,
    montantBase:   b.montantBase,
    montantOptions: b.montantOptions,
    total:         b.montantTotal,
    baseTotal:     b.montantBase,
    optionsTotal:  b.montantOptions,
    fraisService: b.fraisService ?? 0,
    commissionRate:    b.commissionRate,
    commissionAmount:  b.commissionAmount,
    partnerPayout:     b.partnerPayout,
    cautionAmount:     b.cautionAmount,
    cautionClaim:      b.cautionClaim,
    pricePerDay:       veh?.pricePerDay,
    pricePerDayDevise: veh?.prixDevise || null, // devise du tarif ci-dessus (2026-12-03)
    // Paiement & transaction
    paidWith:      b.payment?.method,
    isPaid:        b.isPaid,
    paidAt:        b.paidAt,
    transaction:   b.transaction,
    clientValidation: b.clientValidation,
    // Annulation
    cancelReason:  b.cancelReason,
    cancelledAt:   b.cancelledAt,
    vendorNote:    b.cancelReason,
    // Contrat
    contract:      b.contract?._id || b.contract,
    // Contact partenaire (pour appel depuis le dashboard client)
    partnerPhone:  veh?.contactTel || drv?.phone || null,
    partnerName:   veh?.contactNom || (drv ? `${drv.firstName} ${drv.lastName}` : null),
    _fromBackend:  true,
  };
};

const VehicleContext = createContext(null);

// Normalize a vehicle from the MongoDB backend to match frontend field expectations
const normalizeVehicle = (v) => {
  if (!v || !v._id) return v; // Local fixture data already in correct format
  // Extraire l'ID propriétaire quel que soit le format (populate ou ref)
  const ownerId = v.owner?._id?.toString()
    || (typeof v.owner === "string" ? v.owner : null)
    || v.ownerId?.toString()
    || null;
  // L'annonceur affiché est l'ENTITÉ qui publie (« RENT À CAR CÔTE D'AZUR »),
  // pas le prénom du gérant (« Aleksandr ») — le catalogue ne renvoie de
  // toute façon que le prénom (2026-09-16).
  const ownerName = v.business?.companyName
    || (v.owner?.firstName ? `${v.owner.firstName} ${v.owner.lastName || ""}`.trim() : null)
    || v.contactNom || v.partnerName || null;

  return {
    ...v,
    id:           v._id?.toString() || v.id,
    name:         v.title || `${v.marque || ""} ${v.modele || ""}`.trim() || "Véhicule",
    image:        (Array.isArray(v.images) && v.images[0]) || v.image || null,
    mode:         v.type === "vente" ? "Acheter" : "Louer",
    type:         v.vehicleType || "Voiture",
    fuel:         v.carburant || "",
    seats:        v.nombrePlaces ?? 5,
    buyPrice:     v.priceForSale,
    description:  v.description || "",
    transmission: v.transmission || "",
    listingType:  v.type,
    leasing:      v.leasing || null,
    credit:       v.credit  || null,
    promotions:   v.promotions || [],
    // Partenaire — pour affichage et lien profil
    ownerId,
    ownerName,
    // Note de l'agence (Booking Engine — avis bidirectionnels, 2026-09) —
    // User.partnerRating, calculée à partir des avis clients ciblant le
    // partenaire (targetType "partner"), distincte de la note du véhicule.
    ownerRating:      v.owner?.partnerRating?.noteMoyenne || 0,
    ownerReviewCount: v.owner?.partnerRating?.nombreAvis  || 0,
    // Aucun contact direct partenaire n'est plus jamais transmis pour une
    // annonce (voir vehicleController.getVehicles/getVehicleById côté
    // backend) — l'appel se fait uniquement via le service client centralisé.
    ownerCity:            v.owner?.city  || v.ville || null,
    // Concessionnaire = attribut de l'ENTITÉ (PartnerBusiness.isConcessionnaire),
    // pas du compte partenaire — seule getVehicleById peuple `business` (populate),
    // absent en liste catalogue (v.business y reste un simple ObjectId ou absent).
    isConcessionnaire:    !!(v.business && typeof v.business === "object" && v.business.isConcessionnaire),
    // Badge commercial Fondateur (référentiel unique, 23/12/2026) : il ne
    // fait que changer la couleur du badge « Vérifié », jamais l'ouvrir.
    fondateur:           v.owner?.fondateur === true,
    // Badge « Vérifié » : identité du partenaire réellement vérifiée, calculée
    // par le serveur (décision de l'exploitant, 14/12/2026). Ni la
    // certification ni l'Offre Partenaire Fondateur ne le remplacent.
    identiteVerifiee:    v.owner?.identiteVerifiee === true,
    // Badge « Entreprise vérifiée » (21/12/2026) : registre de commerce
    // contrôlé par l'équipe, calculé par le serveur.
    entrepriseVerifiee:  v.owner?.entrepriseVerifiee === true,
    // Bug réel corrigé (audit) : VehicleCard.jsx lit `car.rating`/`car.reviews`
    // depuis toujours, mais ces champs n'existaient nulle part côté backend
    // (le vrai modèle utilise `noteMoyenne`/`nombreAvis`, voir Vehicle.js) —
    // la note moyenne n'apparaissait donc JAMAIS sur les cartes du catalogue,
    // alors qu'elle sert justement à aider la décision avant de cliquer.
    rating:  v.noteMoyenne || null,
    reviews: v.nombreAvis  || 0,
  };
};

export const useVehicles = () => {
  const ctx = useContext(VehicleContext);
  if (!ctx) throw new Error("useVehicles must be used within VehicleProvider");
  return ctx;
};

const STORAGE_KEY = "vit-auto-bookings";

const loadBookings = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    // Migration : ajouter status manquant aux anciennes commandes
    return parsed.map((b) => (!b.status ? { ...b, status: "À confirmer" } : b));
  } catch {
    return [];
  }
};

const saveBookings = (bookings) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
  } catch {
    // ignore
  }
};

export const VehicleProvider = ({ children }) => {
  const { token, user, authReady } = useAuth();
  const { catalogCountry, paysPret } = useCurrency();
  // Vide au départ (pas la fixture démo BMW X5/Tesla Model 3 ci-dessous) — sinon
  // chaque visiteur voyait ces véhicules fictifs s'afficher puis se faire
  // remplacer par le vrai catalogue dès que loadVehicles() aboutit (quelques
  // centaines de ms à plusieurs secondes selon la connexion Mongo), ce qui
  // ressemblait à un bug plutôt qu'à un chargement. La fixture ne sert plus
  // que de repli si le chargement réel échoue (voir loadVehicles ci-dessous).
  // 08/12/2026 (audit B-08) : la fixture est SUPPRIMÉE. Ses véhicules inventés
  // portaient de faux avis (« 4,9 — 124 avis ») et des prix fantaisistes : en
  // panne d'API sans cache, un visiteur les voyait comme de vraies annonces.
  // Repli désormais : le cache local de la dernière visite, sinon rien.
  const [vehicles, setVehicles] = useState([]);
  const [partnerVehicles, setPartnerVehicles] = useState([]);
  const [partnerBookings, setPartnerBookings] = useState([]); // Commandes reçues (partenaire) — depuis backend
  const [drivers, setDrivers] = useState([]);
  const [activities, setActivities] = useState([]);
  // Pièces détachées (secteur « pièces », 2026-09-14) — voir SparePart.js.
  const [parts, setParts] = useState([]);
  const [bookings, setBookings] = useState(() => loadBookings());
  const [vehiclesLoading, setVehiclesLoading] = useState(false);

  // Cache local du catalogue (stale-while-revalidate) : au démarrage, la liste
  // enregistrée à la dernière visite s'affiche IMMÉDIATEMENT, puis l'API la
  // remplace. Sans lui, chaque ouverture de l'app attendait 4 requêtes
  // séquentielles de 100 annonces (≈ 0,7 à 1,5 s chacune depuis l'Afrique)
  // avant le premier véhicule (« beaucoup plus rapide », 2026-09-18). Le cache
  // n'est jamais montré seul plus de CACHE_TTL_MS : au-delà, il sert de
  // premier affichage mais la liste est de toute façon rechargée.
  const CACHE_KEY = "vit-auto-catalogue-v1";
  const CACHE_TTL_MS = 15 * 60 * 1000;
  const lireCache = () => {
    try {
      const brut = localStorage.getItem(CACHE_KEY); if (!brut) return null;
      const { at, vehicles: liste } = JSON.parse(brut);
      if (!Array.isArray(liste) || !liste.length) return null;
      return { age: Date.now() - (at || 0), liste };
    } catch { return null; }
  };
  const ecrireCache = (liste) => {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), vehicles: liste })); } catch { /* quota : tant pis */ }
  };

  const loadVehicles = useCallback(async () => {
    setVehiclesLoading(true);
    try {
      const chargerPage = async (page) => {
        const response = await fetch(`/api/vehicles?limit=100&page=${page}`);
        if (!response.ok) throw new Error("Failed to fetch vehicles");
        return response.json();
      };
      const premiere = await chargerPage(1);
      const liste1 = Array.isArray(premiere) ? premiere : (premiere.vehicles || []);
      const totalPages = Array.isArray(premiere) ? 1 : Math.min(premiere.pages || 1, 20);
      // Pages suivantes EN PARALLÈLE (elles se chargeaient l'une après l'autre).
      const suites = totalPages > 1
        ? await Promise.all(Array.from({ length: totalPages - 1 }, (_, i) => chargerPage(i + 2).then((d) => (Array.isArray(d) ? d : (d.vehicles || []))).catch(() => [])))
        : [];
      const normalized = [...liste1, ...suites.flat()].map(normalizeVehicle);
      setVehicles(normalized);
      ecrireCache(normalized);
    } catch {
      // Repli sur le cache local (jamais de véhicule fictif), uniquement si rien
      // n'est déjà affiché — jamais écraser un catalogue réel.
      setVehicles((prev) => (prev.length === 0 ? (lireCache()?.liste || []) : prev));
    } finally {
      setVehiclesLoading(false);
    }
  }, []);

  useEffect(() => {
    // Premier affichage depuis le cache local, sans attendre le réseau.
    const cache = lireCache();
    if (cache) setVehicles(cache.liste);
    // Différé après le premier rendu (requestIdleCallback) pour ne pas faire concurrence
    // aux ressources critiques du premier affichage (JS/CSS/police/image LCP) sur TOUTES
    // les routes, y compris celles qui n'affichent aucun véhicule (login, profil, kyc...).
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback || clearTimeout;
    const id = idle(() => loadVehicles());
    return () => cancelIdle(id);
  }, [loadVehicles]);

  // Véhicules mis en avant par un admin (carousel d'accueil/"Véhicules en
  // vedette") — bug réel corrigé (audit) : ce n'était jusqu'ici JAMAIS une
  // vraie sélection admin (featured n'existait même pas sur le schéma), juste
  // les premiers véhicules disponibles de la page 1 du catalogue général,
  // qui aurait aussi pu en manquer des vrais si le catalogue dépasse 50
  // annonces. Requête backend dédiée, filtrée strictement sur featured:true.
  const [featuredVehicles, setFeaturedVehicles] = useState([]);
  // Toujours faux depuis le 2026-10-09 : la vedette ne montre plus que le pays
  // du visiteur (gardé pour les composants qui l'affichent).
  const [featuredInternational] = useState(false);
  const [featuredLoading, setFeaturedLoading] = useState(false);
  // Règle de l'exploitant (2026-10-09) : la vedette du PAYS du visiteur, et
  // rien d'autre — plus de repli sur la sélection mondiale quand son pays n'a
  // rien de mis en avant (la section est alors simplement absente). Attend que
  // le pays soit connu (paysPret) : plus de vedette étrangère affichée avant
  // la détection.
  const loadFeaturedVehicles = useCallback(async () => {
    if (!paysPret) return;
    setFeaturedLoading(true);
    try {
      const r = await fetch(`/api/vehicles?featured=true&limit=12&country=${encodeURIComponent(catalogCountry)}`);
      const data = r.ok ? await r.json() : [];
      const list = Array.isArray(data) ? data : (data.vehicles || []);
      setFeaturedVehicles(list.map(normalizeVehicle));
    } catch {
      // Section vide si le backend est indisponible.
    } finally {
      setFeaturedLoading(false);
    }
  }, [catalogCountry, paysPret]);

  useEffect(() => {
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback || clearTimeout;
    const id = idle(() => loadFeaturedVehicles());
    return () => cancelIdle(id);
  }, [loadFeaturedVehicles]);

  // Load the partner's own vehicles (pending + approved + rejected)
  const loadPartnerVehicles = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/vehicles/mine", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.vehicles) setPartnerVehicles(data.vehicles.map(normalizeVehicle));
    } catch { /* backend unavailable */ }
  }, [token]);

  // Commandes reçues par le partenaire (depuis le backend — inclut les coords GPS)
  // businessId optionnel : segmente par entité (PartnerBusiness) pour un
  // partenaire qui en gère plusieurs — voir bookingController.getPartnerBookings.
  const loadPartnerOrders = useCallback(async (businessId) => {
    if (!token) return;
    try {
      const qs = businessId ? `?businessId=${businessId}` : "";
      const res = await fetch(`/api/bookings/partner${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const { bookings: raw } = await res.json();
      if (Array.isArray(raw)) setPartnerBookings(raw.map(normalizeBackendBooking));
    } catch { /* backend unavailable */ }
  }, [token]);

  // Commandes du client connecté — le backend est la source de vérité
  // Les commandes locales (id numérique = timestamp) sont conservées seulement si
  // elles n'ont pas encore été synchronisées (hors ligne)
  const loadMyOrders = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/bookings/mine", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const { bookings: raw } = await res.json();
      if (Array.isArray(raw)) {
        const fromBackend = raw.map(normalizeBackendBooking);
        const backendIds  = new Set(fromBackend.map((b) => String(b.id)));
        setBookings((prev) => {
          // Garder les commandes locales (id numérique) UNIQUEMENT si elles ne sont pas encore
          // présentes dans le backend (évite doublons et entrées orphelines).
          // Purge en plus les entrées locales périmées : une commande créée
          // hors ligne (ou dont l'appel POST a échoué) restait sinon dans le
          // localStorage indéfiniment, sans jamais correspondre à une
          // réservation serveur — d'où des lignes fantômes sur lesquelles
          // aucune action (message, gestion, documents) ne peut aboutir.
          const STALE_LOCAL_MS = 24 * 60 * 60 * 1000;
          const now = Date.now();
          const localOnly = prev.filter(
            (b) => !b._fromBackend && typeof b.id === "number" && !backendIds.has(String(b.id))
              && (now - new Date(b.createdAt || b.id).getTime()) < STALE_LOCAL_MS
          );
          const merged = [...fromBackend, ...localOnly];
          saveBookings(merged);
          return merged;
        });
      }
    } catch { /* backend unavailable — conserver les données locales */ }
  }, [token]);

  useEffect(() => {
    if (authReady && (user?.role === "partenaire" || user?.role === "admin")) {
      loadPartnerVehicles();
    }
  }, [authReady, loadPartnerVehicles, user?.role]);

  useEffect(() => {
    if (authReady && (user?.role === "partenaire" || user?.role === "admin")) {
      loadPartnerOrders();
    }
  }, [authReady, loadPartnerOrders, user?.role]);

  // Charger les commandes "client" de l'utilisateur connecté — pour TOUS les rôles
  // (un partenaire peut aussi avoir fait des réservations en tant que client)
  useEffect(() => {
    if (authReady && token) {
      loadMyOrders();
    }
  }, [authReady, loadMyOrders, token]);

  // Chauffeurs, activités et pièces sont filtrés PAR LE SERVEUR sur le pays du
  // visiteur — strictement depuis le 2026-10-09 (utils/repliMondial.js) :
  // charger le catalogue mondial entier pour le filtrer ensuite dans le
  // navigateur ne tenait qu'aux volumes actuels (12 activités, 1 chauffeur).
  // `paysOk`/`repliInternational` restent en place côté catalogue : ils
  // reconnaissent le repli au fait qu'aucune annonce reçue n'est du pays du
  // visiteur, et affichent le bandeau qui l'explique.
  // `null` tant que le pays n'est pas connu : rien n'est chargé avant.
  const paramsPays = paysPret ? `?country=${encodeURIComponent(catalogCountry)}` : null;

  useEffect(() => {
    const loadDrivers = async () => {
      try {
        const response = await fetch(`/api/drivers${paramsPays}`);
        if (!response.ok) {
          setDrivers([]);
          return;
        }
        const data = await response.json();
        if (Array.isArray(data)) setDrivers(data);
      } catch {
        setDrivers([]);
      }
    };
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback || clearTimeout;
    if (paramsPays === null) return undefined;
    const id = idle(loadDrivers);
    return () => cancelIdle(id);
  }, [paramsPays]);

  // Activités (section OTHERS — Quad, Surf, Montgolfière, Jetski, Jet privé,
  // Bateau...) — même chargement différé que drivers ci-dessus.
  useEffect(() => {
    const loadActivities = async () => {
      try {
        const response = await fetch(`/api/activities${paramsPays}`);
        if (!response.ok) {
          setActivities([]);
          return;
        }
        const data = await response.json();
        if (Array.isArray(data)) setActivities(data);
      } catch {
        setActivities([]);
      }
    };
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback || clearTimeout;
    if (paramsPays === null) return undefined;
    const id = idle(loadActivities);
    return () => cancelIdle(id);
  }, [paramsPays]);

  // Pièces détachées — même chargement différé que activities ci-dessus.
  useEffect(() => {
    const loadParts = async () => {
      try {
        const response = await fetch(`/api/parts${paramsPays}`);
        if (!response.ok) { setParts([]); return; }
        const data = await response.json();
        if (Array.isArray(data)) setParts(data);
      } catch {
        setParts([]);
      }
    };
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback || clearTimeout;
    if (paramsPays === null) return undefined;
    const id = idle(loadParts);
    return () => cancelIdle(id);
  }, [paramsPays]);

  const getItemById = (id) => {
    const sid = String(id);
    return (
      vehicles.find((v) => v._id === sid || String(v.id) === sid) ||
      partnerVehicles.find((v) => v._id === sid || String(v.id) === sid) ||
      drivers.find((d) => d._id === sid || String(d.id) === sid) ||
      activities.find((a) => a._id === sid || String(a.id) === sid) ||
      parts.find((p) => p._id === sid || String(p.id) === sid)
    );
  };

  const addVehicle = async (newVehicle) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch("/api/vehicles", {
      method: "POST",
      headers,
      body: JSON.stringify(newVehicle),
    });
    if (!response.ok) {
      // Remonter le vrai message/code backend (ex: CERTIFICATION_REQUIRED) plutôt
      // qu'une erreur générique — le 413 (photos trop volumineuses) ne renvoie pas
      // de JSON, d'où le fallback.
      const data = await response.json().catch(() => null);
      const err = new Error(data?.message || `Erreur serveur (${response.status}).`);
      if (data?.code) err.code = data.code;
      if (Array.isArray(data?.manquants)) err.manquants = data.manquants; // pièces à fournir (lot C)
      throw err;
    }
    const data = await response.json();
    const saved = normalizeVehicle(data.vehicle || data);
    // Always add to partner's own listing
    setPartnerVehicles((prev) => [saved, ...prev]);
    // If auto-approved, also add to public catalogue
    if (saved.status === "approved" && saved.available !== false) {
      setVehicles((prev) => [saved, ...prev]);
    }
    return saved;
  };

  // PATCH /api/vehicles/:id — édition d'une annonce déjà publiée (le serveur
  // n'accepte que les champs de la whitelist EDITABLE, voir vehicleController.js).
  const updateVehicle = async (id, patch) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`/api/vehicles/${id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(patch),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || `Erreur serveur (${response.status}).`);
    const saved = normalizeVehicle(data.vehicle || data);
    setPartnerVehicles((prev) => prev.map((v) => (v._id === saved._id || String(v.id) === String(saved.id)) ? saved : v));
    setVehicles((prev) => prev.map((v) => (v._id === saved._id || String(v.id) === String(saved.id)) ? saved : v));
    return saved;
  };

  const addDriver = async (newDriver) => {
    const pending = { ...newDriver, status: "pending" };
    setDrivers((prev) => [...prev, pending]);
    try {
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch("/api/drivers", {
        method: "POST",
        headers,
        body: JSON.stringify(pending),
      });
      if (!response.ok) throw new Error("Unable to add driver");
      const saved = await response.json();
      setDrivers((prev) => prev.map((d) => (d.id === newDriver.id ? saved : d)));
    } catch {
      // fallback
    }
  };

  // Publier une annonce activité (partenaire) — même pattern que addVehicle
  // (endpoint dédié, jamais de fallback silencieux : une erreur remonte au
  // formulaire avec le vrai message/code backend, ex: CERTIFICATION_REQUIRED).
  const addActivity = async (newActivity) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch("/api/activities", {
      method: "POST",
      headers,
      body: JSON.stringify(newActivity),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const err = new Error(data?.message || `Erreur serveur (${response.status}).`);
      if (data?.code) err.code = data.code;
      if (Array.isArray(data?.manquants)) err.manquants = data.manquants; // pièces à fournir (lot C)
      throw err;
    }
    const data = await response.json();
    const saved = data.activity || data;
    setActivities((prev) => [saved, ...prev]);
    return saved;
  };

  const updateActivity = async (id, patch) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`/api/activities/${id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(patch),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || `Erreur serveur (${response.status}).`);
    const saved = data.activity || data;
    setActivities((prev) => prev.map((a) => (a._id === saved._id ? saved : a)));
    return saved;
  };

  const deleteActivity = async (id) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`/api/activities/${id}`, { method: "DELETE", headers });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.message || `Erreur serveur (${response.status}).`);
    }
    setActivities((prev) => prev.filter((a) => a._id !== id));
  };

  // Pièces détachées — même contrat que addActivity/updateActivity/deleteActivity.
  const addPart = async (newPart) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch("/api/parts", { method: "POST", headers, body: JSON.stringify(newPart) });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const err = new Error(data?.message || `Erreur serveur (${response.status}).`);
      if (data?.code) err.code = data.code;
      if (Array.isArray(data?.manquants)) err.manquants = data.manquants; // pièces à fournir (lot C)
      throw err;
    }
    const data = await response.json();
    const saved = data.part || data;
    setParts((prev) => [saved, ...prev]);
    return saved;
  };

  const updatePart = async (id, patch) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`/api/parts/${id}`, { method: "PATCH", headers, body: JSON.stringify(patch) });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || `Erreur serveur (${response.status}).`);
    const saved = data.part || data;
    setParts((prev) => prev.map((p) => (p._id === saved._id ? saved : p)));
    return saved;
  };

  const deletePart = async (id) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`/api/parts/${id}`, { method: "DELETE", headers });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.message || `Erreur serveur (${response.status}).`);
    }
    setParts((prev) => prev.filter((p) => p._id !== id));
  };

  const getMyActivities = useCallback(async () => {
    if (!token) return [];
    try {
      const res = await fetch("/api/activities/mine", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return [];
      const data = await res.json();
      return data.activities || [];
    } catch {
      return [];
    }
  }, [token]);

  const approveActivity = useCallback(async (id, status = "approved") => {
    try {
      if (!token) return null;
      const res = await fetch(`/api/activities/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      const updated = data.activity || data;
      setActivities((prev) => prev.map((a) => (a._id === updated._id ? { ...a, status } : a)));
      return updated;
    } catch {
      return null;
    }
  }, [token]);

  const approveVehicle = async (id) => {
    try {
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(`/api/vehicles/${id}/status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status: "approved" }),
      });
      if (!response.ok) throw new Error("Failed");
      const vehicle = await response.json();
      setVehicles((prev) => prev.map((v) => (v._id === vehicle._id || v.id === vehicle._id ? { ...v, status: "approved" } : v)));
      return vehicle;
    } catch {
      return null;
    }
  };

  const approveDriver = useCallback(async (id, status = "approved") => {
    try {
      if (!token) return null;
      const res = await fetch(`/api/drivers/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      const updated = data.driver || data;
      setDrivers((prev) => prev.map((d) =>
        (d._id === updated._id || d._id === id) ? { ...d, status } : d
      ));
      return updated;
    } catch {
      return null;
    }
  }, [token]);

  const addBooking = (booking) => {
    const next = [...bookings, booking];
    setBookings(next);
    saveBookings(next);
    // Resync immédiat avec le backend pour récupérer la vraie réservation (avec id MongoDB, statut, etc.)
    if (token) setTimeout(() => loadMyOrders(), 1500);
  };

  // Retire une réservation ajoutée de façon optimiste (addBooking) quand le
  // serveur a explicitement refusé sa création (véhicule indisponible, KYC
  // insuffisant, etc.) — évite qu'une réservation fantôme (jamais enregistrée
  // en base) reste visible localStorage/écran, notamment pour un visiteur
  // sans token (pas de resync loadMyOrders possible dans ce cas).
  const removeLocalBooking = (bookingRef) => {
    setBookings((prev) => {
      const next = prev.filter((b) => b.reference !== bookingRef);
      saveBookings(next);
      return next;
    });
  };

  // reasonCode obligatoire (voir constants/bookingCancelReasons.js — liste
  // CLIENT_CANCEL_REASONS) ; reason = texte libre facultatif. Retourne
  // { ok, message } — même pattern que updateBookingStatus ci-dessous (rollback
  // si le backend refuse, jamais d'échec avalé en silence).
  const removeBooking = useCallback(async (id, reasonCode, reason = "") => {
    const sid = String(id);
    let prevBookings;
    setBookings((prev) => {
      prevBookings = prev;
      const next = prev.map((b) =>
        String(b.id) === sid || String(b._id) === sid ? { ...b, status: "cancelled" } : b
      );
      saveBookings(next);
      return next;
    });

    if (!token) return { ok: true };

    try {
      const res = await fetch(`/api/bookings/${id}/cancel`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reasonCode, reason }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        if (prevBookings) { setBookings(prevBookings); saveBookings(prevBookings); }
        return { ok: false, message: d.message || "Impossible d'annuler la réservation." };
      }
      return { ok: true };
    } catch {
      if (prevBookings) { setBookings(prevBookings); saveBookings(prevBookings); }
      return { ok: false, message: "Erreur réseau — la réservation n'a pas été annulée." };
    }
  }, [token]);

  // Met à jour le statut d'une commande (localStorage + partnerBookings + backend).
  // Retourne { ok, message } — mise à jour optimiste annulée (rollback) si le
  // backend refuse (ex: 409 "financement non accepté", voir bookingController
  // updateBookingStatus) ; avant ce correctif l'échec était avalé en silence
  // (fetch().catch(() => {})) et l'appelant affichait quand même un toast de
  // succès, laissant le partenaire croire que le changement avait eu lieu.
  // `extra` : champs métier joints au changement de statut (pièce détachée :
  // suivi d'expédition, acompte reçu — voir bookingController.updateBookingStatus).
  const updateBookingStatus = useCallback(async (id, status, note = "", cancelReasonCode = null, extra = {}) => {
    const sid = String(id);
    const validStatuses = [
      "pending", "confirmed", "preparing", "ready", "in_progress",
      "client_arrived", "client_absent",
      "transaction_concluded", "transaction_not_concluded",
      "waiting_client_validation",
      "completed", "cancelled", "disputed",
    ];
    if (!validStatuses.includes(status)) return { ok: false, message: "Statut invalide." };

    let prevBookings, prevPartnerBookings;
    setBookings((prev) => {
      prevBookings = prev;
      const next = prev.map((b) => String(b.id) === sid ? { ...b, status, vendorNote: note } : b);
      saveBookings(next);
      return next;
    });
    setPartnerBookings((prev) => {
      prevPartnerBookings = prev;
      return prev.map((b) => String(b.id) === sid ? { ...b, status, vendorNote: note } : b);
    });

    if (!token) return { ok: true };

    const rollback = () => {
      if (prevBookings) { setBookings(prevBookings); saveBookings(prevBookings); }
      if (prevPartnerBookings) setPartnerBookings(prevPartnerBookings);
    };

    try {
      const res = await fetch(`/api/bookings/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status, cancelReason: note, cancelReasonCode, ...extra }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        rollback();
        return { ok: false, message: d.message || "Impossible de mettre à jour le statut." };
      }
      return { ok: true };
    } catch {
      rollback();
      return { ok: false, message: "Erreur réseau — le statut n'a pas été mis à jour." };
    }
  }, [token]);

  const value = useMemo(
    () => ({
      vehicles,
      vehiclesLoading,
      featuredVehicles,
      featuredInternational,
      featuredLoading,
      partnerVehicles,
      partnerBookings,
      drivers,
      activities,
      parts,
      bookings,
      getItemById,
      addVehicle,
      updateVehicle,
      addDriver,
      addActivity,
      updateActivity,
      deleteActivity,
      getMyActivities,
      addPart,
      updatePart,
      deletePart,
      addBooking,
      removeLocalBooking,
      removeBooking,
      updateBookingStatus,
      approveVehicle,
      approveDriver,
      approveActivity,
      loadPartnerVehicles,
      loadPartnerOrders,
      loadMyOrders,
      refreshVehicles: loadVehicles,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vehicles, vehiclesLoading, featuredVehicles, featuredInternational, featuredLoading, partnerVehicles, partnerBookings, drivers, activities, parts, bookings, loadPartnerVehicles, loadPartnerOrders, loadMyOrders, updateBookingStatus, loadVehicles, getMyActivities, approveActivity]
  );

  return <VehicleContext.Provider value={value}>{children}</VehicleContext.Provider>;
};

