// ═══════════════════════════════════════════════════════════════════════════
// Suivi de livraison — un seul parcours pour la location livrée à domicile et
// la pièce détachée (exploitant, 2026-11-29 : « un meilleur système GPS,
// parcours structuré et concordant pour les utilisateurs »).
//
//   Étapes, identiques pour le client et le partenaire :
//     location livrée : demandée → acceptée → en route → remise → terminée
//     pièce           : commandée → confirmée → en préparation → expédiée
//                       → livrée → réception confirmée
//   Pendant « en route » / « expédiée » (livraison locale), le partenaire ou
//   son livreur partage sa position ; le client voit la carte, la distance
//   restante et l'heure d'arrivée estimée. La position n'est montrée que
//   pendant le trajet, seulement au client et au partenaire de la commande,
//   et effacée à la remise (bookingController.updateBookingStatus).
// ═══════════════════════════════════════════════════════════════════════════
import mongoose from "mongoose";
import Booking from "../../models/Booking.js";
import { haversineKm } from "../deliveryFee.js";
import { ETAPES_CHAUFFEUR, RANG_STATUT_CHAUFFEUR, STATUT_EN_ROUTE_CHAUFFEUR } from "../../constants/parcoursChauffeur.js";

export class SuiviError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Position plus ancienne : considérée comme perdue (le partage s'est arrêté).
const FRAICHEUR_MS = 30 * 60 * 1000;
// Mise à jour plus rapprochée : ignorée (batterie, débit).
const INTERVALLE_MIN_MS = 10 * 1000;

const ETAPES = {
  location: [
    { cle: "demandee", libelle: "Demande envoyée" },
    { cle: "acceptee", libelle: "Acceptée par le partenaire" },
    { cle: "en_route", libelle: "En route vers vous" },
    { cle: "remise",   libelle: "Véhicule remis" },
    { cle: "terminee", libelle: "Location terminée" },
  ],
  // Chauffeur : étapes de constants/parcoursChauffeur.js (source unique, la
  // même que l'écran du client et celui du chauffeur — 2026-12-10).
  chauffeur: ETAPES_CHAUFFEUR.map((e) => ({ cle: e.cle, libelle: e.client })),
  piece: [
    { cle: "commandee",   libelle: "Commande envoyée" },
    { cle: "confirmee",   libelle: "Confirmée par le vendeur" },
    { cle: "preparation", libelle: "En préparation" },
    { cle: "en_route",    libelle: "Expédiée" },
    { cle: "livree",      libelle: "Livrée" },
    { cle: "receptionnee", libelle: "Réception confirmée" },
  ],
};

export const estLivraison = (b) => b?.type === "piece" || b?.type === "chauffeur" || (b?.type === "location" && b?.location?.pickupMethod === "livraison");

const parcoursDe = (b) => (b.type === "piece" ? "piece" : b.type === "chauffeur" ? "chauffeur" : "location");

/** Rang de l'étape atteinte (0 = première). */
export function rangEtape(b) {
  const s = b.status;
  if (b.type === "chauffeur") return RANG_STATUT_CHAUFFEUR[s] ?? 0;
  if (b.type === "piece") {
    return { pending: 0, confirmed: 1, preparing: 2, ready: 2, in_progress: 3, waiting_client_validation: 4, completed: 5 }[s] ?? 0;
  }
  if (s === "completed") return 4;
  if (["client_arrived", "transaction_concluded", "waiting_client_validation"].includes(s) || b.delivery?.status === "delivered") return 3;
  if (s === "in_progress" || b.delivery?.status === "on_the_way") return 2;
  if (["confirmed", "preparing", "ready"].includes(s)) return 1;
  return 0;
}

// Chauffeur : en route = parti chercher le client (« preparing »), jusqu'à la
// prise en charge. Avant le 2026-12-10, c'était « in_progress » : la carte ne
// s'ouvrait qu'une fois le client déjà à bord.
export const enRoute = (b) => (b.type === "chauffeur" ? b.status === STATUT_EN_ROUTE_CHAUFFEUR
  : b.type === "piece" ? b.status === "in_progress" : b.status === "in_progress" || b.delivery?.status === "on_the_way")
  && !["cancelled", "completed"].includes(b.status);

export function destination(b) {
  if (b.type === "chauffeur") {
    const p = b.chauffeur?.lieuDepartPosition || {};
    return { lat: p.lat ?? null, lng: p.lng ?? null, adresse: b.chauffeur?.lieuDepart || null };
  }
  if (b.type === "piece") {
    const d = b.piece?.delivery || {};
    return { lat: d.lat ?? null, lng: d.lng ?? null, adresse: [d.address, d.ville].filter(Boolean).join(", ") || null };
  }
  const p = b.location?.pickupPosition || {};
  return { lat: p.lat ?? null, lng: p.lng ?? null, adresse: p.address || b.location?.pickupLocation || null };
}

/** Distance et durée estimée (vitesse moyenne : ville 25 km/h, route 60 km/h). */
export function estimation(pos, dest) {
  if (pos?.lat == null || dest?.lat == null) return { distanceKm: null, etaMinutes: null };
  const km = haversineKm(pos.lat, pos.lng, dest.lat, dest.lng);
  const vitesse = km < 15 ? 25 : 60;
  return { distanceKm: Math.round(km * 10) / 10, etaMinutes: Math.max(1, Math.round((km * 1.25 / vitesse) * 60)) };
}

const proprietaireDe = (b) => String(b.vehicle?.owner?._id || b.vehicle?.owner || b.part?.owner?._id || b.part?.owner || b.driver?.owner?._id || b.driver?.owner || "");

async function charger(id) {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new SuiviError(404, "Commande introuvable.");
  const b = await Booking.findById(id).populate("vehicle", "owner title ville").populate("part", "owner title ville").populate("driver", "owner");
  if (!b) throw new SuiviError(404, "Commande introuvable.");
  if (!estLivraison(b)) throw new SuiviError(409, "Cette commande n'est pas livrée : aucun suivi de livraison.");
  return b;
}

function role(b, user) {
  if (user?.role === "admin") return "admin";
  if (String(b.client) === String(user?._id)) return "client";
  if (proprietaireDe(b) === String(user?._id)) return "partenaire";
  return null;
}

/** Vue du suivi pour le client, le partenaire ou l'administration. */
export async function lireSuivi({ id, user }) {
  const b = await charger(id);
  const qui = role(b, user);
  if (!qui) throw new SuiviError(403, "Accès refusé.");
  const etapes = ETAPES[parcoursDe(b)];
  const rang = b.status === "cancelled" ? -1 : rangEtape(b);
  const dest = destination(b);
  const route = enRoute(b);
  const pos = b.suiviLivraison?.position;
  const fraiche = route && pos?.lat != null && pos.majLe && Date.now() - new Date(pos.majLe).getTime() < FRAICHEUR_MS;
  const position = fraiche ? { lat: pos.lat, lng: pos.lng, precision: pos.precision, majLe: pos.majLe } : null;
  return {
    type: parcoursDe(b),
    reference: b.reference || null,
    annulee: b.status === "cancelled",
    etapes: etapes.map((e, i) => ({ ...e, faite: i < rang || (i === rang && i === etapes.length - 1), courante: i === rang && i !== etapes.length - 1 })),
    enRoute: route,
    destination: dest,
    position,
    partageActif: Boolean(b.suiviLivraison?.partageActif && fraiche),
    ...(position ? estimation(position, dest) : { distanceKm: null, etaMinutes: null }),
    transporteur: b.type === "piece" ? {
      nom: b.piece?.tracking?.carrier || null, numero: b.piece?.tracking?.trackingNumber || null,
      expedieeLe: b.piece?.tracking?.shippedAt || null, livreeLe: b.piece?.tracking?.deliveredAt || null,
      delaiJours: b.piece?.delivery?.daysMin != null ? [b.piece.delivery.daysMin, b.piece.delivery.daysMax] : null,
    } : null,
    enRouteDepuis: b.delivery?.onTheWaySentAt || b.piece?.tracking?.shippedAt || null,
    livreeLe: b.delivery?.deliveredAt || b.piece?.tracking?.deliveredAt || null,
    peutPartager: qui !== "client" && route,
  };
}

/** Le partenaire (ou l'administration) transmet la position du livreur. */
export async function majPosition({ id, user, lat, lng, precision = null, arret = false }) {
  const b = await charger(id);
  const qui = role(b, user);
  if (qui !== "partenaire" && qui !== "admin") throw new SuiviError(403, "Seul le partenaire de la commande partage la position du livreur.");
  // Lot D (2026-12-11) : on garde la TRACE du partage (début, fin, qui), jamais
  // les positions elles-mêmes — elles restent éphémères.
  const tracer = (action) => {
    if (!Array.isArray(b.auditTrail)) return;
    b.auditTrail.push({ action, actorType: qui === "admin" ? "ADMIN" : "PARTNER", actorId: user?._id || null, source: "DASHBOARD" });
  };
  if (arret) {
    if (b.suiviLivraison?.partageActif) tracer("gps_partage_arrete");
    b.suiviLivraison = { partageActif: false, position: undefined };
    await b.save();
    return { arrete: true };
  }
  if (!enRoute(b)) throw new SuiviError(409, b.type === "chauffeur"
    ? "La position ne se partage que pendant le trajet vers le client (mission « en route »)."
    : "La position ne se partage que pendant le trajet (commande « en route » ou « expédiée »).");
  const la = Number(lat); const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) throw new SuiviError(400, "Position invalide.");
  const prev = b.suiviLivraison?.position?.majLe;
  if (prev && Date.now() - new Date(prev).getTime() < INTERVALLE_MIN_MS) return { ignoree: true };
  if (!b.suiviLivraison?.partageActif) tracer("gps_partage_demarre");
  b.suiviLivraison = {
    partageActif: true,
    position: { lat: la, lng: lo, precision: Number.isFinite(Number(precision)) ? Math.round(Number(precision)) : null, majLe: new Date() },
  };
  await b.save();
  const est = estimation(b.suiviLivraison.position, destination(b));
  if (global._io && b.client) {
    global._io.to(`user_${b.client}`).emit("livraison_position", { bookingId: String(b._id), lat: la, lng: lo, majLe: b.suiviLivraison.position.majLe, ...est });
  }
  return { ok: true, ...est };
}
