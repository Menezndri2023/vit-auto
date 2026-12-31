import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import missionIntervenant from "../i18n/missionIntervenant";

// Enveloppe getCurrentPosition avec la même signature que l'API navigateur
// (callbacks success/error, err.code 1=refusé/2=indisponible/3=timeout) pour
// que les appelants existants n'aient pas à changer — mais utilise le plugin
// natif Capacitor.Geolocation sur iOS/Android (permission système native au
// lieu du prompt WebView, plus fiable en arrière-plan/premier-plan).
//
// Fiabilité (2026-12-10, test réel « le GPS client ne fonctionnait pas ») :
//  · la haute précision expire souvent en intérieur sur iPhone (code 3) ou
//    échoue faute de puce GPS (code 2) : un second essai part alors en
//    précision normale, avec une position récente (≤ 1 min) acceptée ;
//  · application native : la permission est demandée explicitement avant la
//    lecture, et un refus remonte en code 1 (message dédié, voir
//    messageErreurPosition).
export function getCurrentPosition(onSuccess, onError, options = {}) {
  const repli = { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 };
  if (Capacitor.isNativePlatform()) {
    const lire = (opts) => Geolocation.getCurrentPosition(opts);
    (async () => {
      try {
        const perm = await Geolocation.checkPermissions().catch(() => null);
        if (perm && perm.location !== "granted") {
          const r = await Geolocation.requestPermissions().catch(() => null);
          if (r && r.location === "denied") { onError?.({ code: 1, message: "permission denied" }); return; }
        }
        let pos;
        try { pos = await lire(options); } catch (e) {
          if (/denied|permission/i.test(e?.message || "")) throw e;
          pos = await lire(repli);
        }
        onSuccess(pos);
      } catch (err) {
        const denied = /denied|permission/i.test(err?.message || "");
        onError?.({ code: denied ? 1 : 2, message: err?.message });
      }
    })();
    return;
  }
  if (!navigator.geolocation) {
    onError?.({ code: 2, message: "Géolocalisation non supportée par ce navigateur." });
    return;
  }
  navigator.geolocation.getCurrentPosition(onSuccess, (err) => {
    if (err?.code === 1 || !options.enableHighAccuracy) { onError?.(err); return; }
    navigator.geolocation.getCurrentPosition(onSuccess, onError, repli);
  }, options);
}

// État de l'autorisation de localisation, SANS rien demander à l'utilisateur :
// "granted" | "denied" | "prompt" | "unknown". Sert à lire la position
// automatiquement quand elle est déjà permise, et à ne pas insister quand
// elle a été refusée (2026-12-10).
export async function permissionPosition() {
  try {
    if (Capacitor.isNativePlatform()) {
      const p = await Geolocation.checkPermissions();
      return ["granted", "denied", "prompt"].includes(p?.location) ? p.location
        : p?.location === "prompt-with-rationale" ? "prompt" : "unknown";
    }
    if (!navigator.geolocation) return "denied";
    if (!navigator.permissions?.query) return "unknown"; // Safari ancien : inconnu
    const r = await navigator.permissions.query({ name: "geolocation" });
    return r?.state || "unknown";
  } catch {
    return "unknown";
  }
}

// Position → adresse lisible pour un lieu de prise en charge (« 12 Rue X,
// Casablanca »), ou null si le service ne répond pas.
export async function adresseDePosition(lat, lng) {
  const r = await reverseGeocode(lat, lng);
  if (!r) return null;
  const morceaux = [r.address, r.city].filter(Boolean);
  // Nominatim renvoie parfois l'adresse complète (display_name) : on évite le doublon de ville.
  if (r.address && r.city && r.address.includes(r.city)) return r.address;
  return morceaux.join(", ") || null;
}

// Cause de l'échec : refusNatif, refusWeb, delai ou indisponible
// (permet aux pages traduites de choisir leur texte).
export function motifErreurPosition(err) {
  if (err?.code === 1) return Capacitor.isNativePlatform() ? "refusNatif" : "refusWeb";
  if (err?.code === 3) return "delai";
  return "indisponible";
}

const MESSAGES_POSITION = {
  refusNatif: "Localisation refusée : autorisez-la dans Réglages › VIT AUTO › Position, puis réessayez.",
  refusWeb: "Localisation refusée : autorisez-la pour ce site (icône à gauche de l'adresse, ou Réglages › Safari › Position), puis réessayez.",
  delai: "La position met trop de temps à arriver : rapprochez-vous d'une fenêtre ou saisissez l'adresse.",
  indisponible: "Position indisponible : activez la localisation de l'appareil ou saisissez l'adresse.",
};

// Message clair selon la cause (refus, indisponible, délai dépassé), dans la
// langue de la page (<html lang>, posé par le fournisseur de langue) : les
// traductions sont celles de i18n/missionIntervenant.js (mi.gps.*).
export function messageErreurPosition(err) {
  const motif = motifErreurPosition(err);
  const langue = (typeof document !== "undefined" && document.documentElement.lang) || "fr";
  return missionIntervenant[`mi.gps.${motif}`]?.[langue] || MESSAGES_POSITION[motif];
}

// Distance en km entre deux points GPS (formule de Haversine) — même formule
// que server/services/deliveryFee.js, dupliquée ici volontairement car le
// calcul se fait côté client (pas d'appel réseau nécessaire pour trier une
// liste déjà chargée par distance).
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Géocodage d'adresse texte → coordonnées GPS via Nominatim (OpenStreetMap,
// gratuit, sans clé API). Utilisé à la publication d'un véhicule (pour
// peupler Vehicle.coordonnees, requis par le calcul des frais de livraison
// server/services/deliveryFee.js) et lors d'une réservation (estimation de
// repli si /api/geo/delivery-fee échoue).
export async function geocodeAddress(address) {
  try {
    const res  = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`, { headers: { "Accept-Language": "fr" } });
    const data = await res.json();
    if (data.length > 0) return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
  } catch { /* réseau indisponible */ }
  return null;
}

// Coordonnées GPS → adresse texte (Nominatim reverse) — utilisé pour le
// pré-remplissage "Utiliser ma position" à la publication (ville + adresse),
// plus précis que la seule géolocalisation IP.
export async function reverseGeocode(lat, lng) {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`, { headers: { "Accept-Language": "fr" } });
    const data = await res.json();
    const a = data?.address;
    if (!a) return null;
    const road = [a.road, a.house_number].filter(Boolean).join(" ");
    const city = a.city || a.town || a.village || a.county || null;
    // postalCode ajouté (Booking Engine — livraison, 2026-09) pour
    // DeliveryMapPicker — champ additionnel, ne change rien pour les appelants
    // existants qui ne déstructurent que {address, city}.
    return { address: road || data.display_name || null, city, postalCode: a.postcode || null, country: a.country || null };
  } catch { /* réseau indisponible */ }
  return null;
}
