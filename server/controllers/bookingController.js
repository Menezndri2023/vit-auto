import { tropTot, NOTIFS_CLIENT_CHAUFFEUR, destinationRequise } from "../constants/parcoursChauffeur.js";
import logger from "../utils/logger.js";
import { especesUniquement, MESSAGE_ESPECES } from "../constants/paiement.js";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import { idsComptesDeTest } from "../utils/comptesDeTest.js";
import { devisePiece } from "../utils/prixPiece.js";
import { calculerLivraisonPiece, fraisImportationPiece } from "../services/partShipping.js";
import { prixParPersonne } from "../services/tarifGroupe.js";
import { montantContrat, construireEcheancier, echeancierAvecStatuts, statutEcheance } from "../services/miseADisposition.js";
import QRCode from "qrcode";
import { nouveauJeton, refusDeScan, horsCreneau } from "../services/billetActivite.js";
import { outilOuvert, messageRefus } from "../services/planAccess.js";
import { reserverStockPiece, restituerStockPiece, enregistrerVentePiece } from "../services/partStock.js";
import { MAX_PART_QUANTITY } from "../constants/spareParts.js";
import Payment from "../models/Payment.js";
import Notification from "../models/Notification.js";
import Contract from "../models/Contract.js";
import User from "../models/User.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import { dispatch, schedule } from "../queue/index.js";
import { QUEUE_NAMES } from "../queue/definitions.js";
import { resolveDeliveryFee, detectCountryFromCoords } from "../services/deliveryFee.js";
import { evaluateEligibility, ELIGIBILITY_MESSAGES } from "../services/eligibilityEngine.js";
import { computeLocationTotal } from "../utils/seasonalPricing.js";
import { annonceDansDevise, deviseDesPrix, facteurEntre, tarifJourDansDevise } from "../utils/prixAnnonce.js";
import { deviseDesTarifs } from "../utils/prixTarifs.js";
import { uniteParPoint, valeurPoint } from "../utils/fideliteDevise.js";
import { arrondirLocal, DEVISE_PAR_DEFAUT, deviseDuPays, formaterMontant } from "../utils/montantLocal.js";
// Frais de service suspendus (2026-10-30) : au règlement, le frais retenu est
// réécrit sur la réservation par fraisServiceAuReglement (zéro pendant la
// suspension), pour que reversement, contrat et affichage disent la même chose.
import { resolveCommissionRate, computeServiceFee, fraisServiceAuReglement, versionGrilleCourante } from "../services/pricingEngine.js";
import { modalitesPourReservation } from "../services/payment/modalites.js";
import { proposerRemboursement } from "../services/payment/annulation.js";
import { priceRentalOptions } from "../services/rentalOptions.js";
import { isWeatherDependent } from "../constants/activityTypes.js";
import { conditionsDeLAnnonce, normaliserSituation, VERSION_DEMANDE_FINANCEMENT } from "../utils/ficheLeasing.js";
import { controleHoraireActivite } from "../utils/ficheActivite.js";
import { convertAmount } from "../services/currencyEngine.js";
import { termesEnDeviseLocale, deviseLocaleAnnonce } from "../utils/contratEnDeviseLocale.js";
import { issueServiceInvoice } from "./serviceInvoiceController.js";
import { recordPartnerPayout } from "../utils/commissionLedger.js";
import { refusSiSuspendu, attribuerClient } from "../services/controle/controleCommercial.js";
import {
  CLIENT_CANCEL_REASONS, PARTNER_CANCEL_REASONS,
  CLIENT_CANCEL_REASON_CODES, PARTNER_CANCEL_REASON_CODES,
} from "../constants/bookingCancelReasons.js";
import { resolveTier, MAX_LOYALTY_BALANCE_POINTS, MAX_LOYALTY_DISCOUNT_RATE } from "../constants/loyaltyTiers.js";
import LoyaltyTransaction from "../models/LoyaltyTransaction.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { uploadBase64Document, uploadBase64Images, FOLDERS } from "../config/imagekit.js";
import { isMalformedObjectId } from "../utils/objectId.js";
import { prochainNumero, formatReference } from "../utils/sequence.js";
import { invokeController } from "../utils/invokeController.js";
import { csvCell } from "../utils/csv.js";
import { encryptField, decryptField } from "../utils/fieldEncryption.js";
import { signedDocumentUrl } from "../config/imagekit.js";
import { logAction } from "../middleware/auditLog.js";
import { nonBloquant, signalerNonBloquant } from "../utils/nonBloquant.js";
import { ouvrirLitigeCible, litigeOuvertPour, ajouterMessage, cloturerParDecision } from "../services/litigeService.js";
import { masquerContactsReservation, masquerCoordonnees, STATUTS_MASQUES } from "../services/controle/filtreCoordonnees.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { contactVerifie, refusContactNonVerifie } from "../middleware/auth.js";
import { CHAMPS_REFERENTIEL, statutPartenaire } from "../utils/referentielStatuts.js";
// Contestation d'une réservation (2026-11-01) : elle ne change plus le statut.
// La réservation reste « en attente de validation », contestée par le client
// (clientValidation.disputedAt), jusqu'à la décision de l'équipe. Le statut
// « disputed » n'est plus posé ; il reste lu pour les réservations anciennes.


export const estContestee = (b) => b?.status === "disputed" || (b?.status === "waiting_client_validation" && !!b?.clientValidation?.disputedAt);
// Statistiques : une réservation contestée compte parmi les litiges.
const STATUT_AVEC_CONTESTATION = { $cond: [
  { $and: [{ $eq: ["$status", "waiting_client_validation"] }, { $ne: [{ $ifNull: ["$clientValidation.disputedAt", null] }, null] }] },
  "disputed", "$status",
] };

const CLIENT_CANCEL_REASONS_MAP  = Object.fromEntries(CLIENT_CANCEL_REASONS);
const PARTNER_CANCEL_REASONS_MAP = Object.fromEntries(PARTNER_CANCEL_REASONS);

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ── Documents liés à la réservation (restructuration 2026-09) ────────────────
// Remplace le mur KYC (OCR + revue manuelle admin avant même d'accéder au
// formulaire) par une pièce jointe à LA COMMANDE : le client fournit sa pièce
// d'identité (et son permis si le véhicule l'exige) au moment de conclure sa
// réservation, jamais avant. Aucun OCR/face-match ici — juste une image
// validée (taille + type réel) et hébergée, transmise telle quelle au
// partenaire et conservée pour l'admin en cas de litige (voir
// Booking.clientKycSnapshot). Un client déjà kycStatus VERIFIE n'a rien à
// fournir (voir eligibilityEngine.evaluateEligibility).
const MAX_BOOKING_DOC_BYTES = 6 * 1024 * 1024; // cohérent avec kycController/driverController

async function processBookingDocuments(documents) {
  const identity = documents?.identity || null;
  const license  = documents?.license  || null;
  for (const [label, img] of [
    ["identité (recto)", identity?.frontImage], ["identité (verso)", identity?.backImage],
    ["permis (recto)", license?.frontImage], ["permis (verso)", license?.backImage],
  ]) {
    const check = validateImageDataUri(img, MAX_BOOKING_DOC_BYTES);
    if (!check.ok) return { error: `Document ${label} : ${check.message}` };
  }
  const [idFront, idBack, licFront, licBack] = await Promise.all([
    uploadBase64Document(identity?.frontImage || null, FOLDERS.bookingDocs || FOLDERS.docs),
    uploadBase64Document(identity?.backImage  || null, FOLDERS.bookingDocs || FOLDERS.docs),
    uploadBase64Document(license?.frontImage  || null, FOLDERS.bookingDocs || FOLDERS.docs),
    uploadBase64Document(license?.backImage   || null, FOLDERS.bookingDocs || FOLDERS.docs),
  ]);
  return {
    error: null,
    providedDocuments: { identity: !!idFront, license: !!licFront },
    uploaded: {
      idType: identity?.type || null,
      idFrontImage: idFront, idBackImage: idBack,
      licenseFrontImage: licFront, licenseBackImage: licBack,
    },
  };
}

// ── Numéro de pièce d'identité : chiffré au repos ────────────────────────────
// Chiffré au repos (audit sécurité 2026-09) : il était stocké en clair alors
// que les IMAGES de la même pièce, dans clientKycSnapshot, sont chiffrées
// depuis 2026-07. `decryptField` laisse intacte une valeur non chiffrée : les
// réservations antérieures restent lisibles sans migration préalable, et la
// migration peut donc passer sans interruption de service.
function encryptClientInfo(clientInfo) {
  if (!clientInfo?.passportNumber) return clientInfo;
  return { ...clientInfo, passportNumber: encryptField(clientInfo.passportNumber) };
}

// À appliquer sur TOUTE réponse qui expose clientInfo à un humain (fiche
// détaillée, liste admin, exports) — sinon le lecteur verrait « enc:v1:… ».
export function decryptClientInfo(booking) {
  if (!booking) return booking;
  const doc = typeof booking.toObject === "function" ? booking.toObject() : booking;
  if (doc.clientInfo?.passportNumber) {
    doc.clientInfo = { ...doc.clientInfo, passportNumber: decryptField(doc.clientInfo.passportNumber) };
  }
  if (doc.clientKycSnapshot) doc.clientKycSnapshot = dechiffrerInstantaneKyc(doc.clientKycSnapshot);
  if (doc.clientVerification?.idNumber) doc.clientVerification = { ...doc.clientVerification, idNumber: decryptField(doc.clientVerification.idNumber) };
  return doc;
}

// L'instantané KYC recopie la pièce d'identité du client telle qu'elle est
// stockée sur son compte : CHIFFRÉE (« enc:v1:… »). Lu sans déchiffrement, le
// loueur voyait des images cassées et le contrat imprimait « enc:v1:… » comme
// numéro de pièce (23/12/2026). Déchiffré à la lecture, jamais en base.
const CHAMPS_INSTANTANE_CHIFFRES = ["idNumber", "frontImage", "backImage", "selfie", "licenseFrontImage", "licenseBackImage"];
export function dechiffrerInstantaneKyc(snap) {
  if (!snap || typeof snap !== "object") return snap;
  const out = { ...snap };
  for (const f of CHAMPS_INSTANTANE_CHIFFRES) if (out[f]) out[f] = decryptField(out[f]);
  return out;
}

// ── Émettre un événement Socket.io sur tous les participants d'une commande ──
export function emitBookingUpdate(booking, eventName = "booking_updated", extra = {}) {
  const io = global._io;
  if (!io) return;
  const payload = {
    bookingId:  booking._id?.toString() || booking.id,
    reference:  booking.reference,
    status:     booking.status,
    contestee:  estContestee(booking),
    updatedAt:  new Date().toISOString(),
    ...extra,
  };
  // → Client
  if (booking.client) {
    io.to(`user_${booking.client}`).emit(eventName, payload);
  }
  // → Partenaire (propriétaire véhicule, chauffeur ou activité)
  const vOwner = booking.vehicle?.owner?._id?.toString()   || booking.vehicle?.owner?.toString();
  const dOwner = booking.driver?.owner?._id?.toString()    || booking.driver?.owner?.toString();
  const aOwner = booking.activity?.owner?._id?.toString()  || booking.activity?.owner?.toString();
  const pOwner = booking.part?.owner?._id?.toString()      || booking.part?.owner?.toString();
  if (vOwner) io.to(`partner_${vOwner}`).emit(eventName, payload);
  if (dOwner && dOwner !== vOwner) io.to(`partner_${dOwner}`).emit(eventName, payload);
  if (aOwner && aOwner !== vOwner && aOwner !== dOwner) io.to(`partner_${aOwner}`).emit(eventName, payload);
  if (pOwner && ![vOwner, dOwner, aOwner].includes(pOwner)) io.to(`partner_${pOwner}`).emit(eventName, payload);
  // → Admins
  io.to("admins").emit(eventName, payload);
}

// Annonce de démonstration (2026-11-29) : jamais réservable.
const REFUS_DEMO = { code: "ANNONCE_DEMONSTRATION", message: "Annonce de démonstration : elle montre à quoi ressemblera ce service, elle ne se réserve pas. Les annonces réelles apparaissent dès qu'un partenaire publie." };

// ── Mettre à jour la disponibilité d'un véhicule après un changement de statut
// Exportée pour vehicleController.js : un partenaire n'avait jusqu'ici AUCUN
// moyen de retirer manuellement un véhicule de la disponibilité (ex. en
// maintenance) — `available` était intégralement recalculé depuis les
// réservations actives, sans possibilité de forcer une pause. Manque réel
// trouvé en audit — voir Vehicle.manuallyPaused.
export async function syncVehicleAvailability(vehicleId) {
  if (!vehicleId) return;
  try {
    // Règle commune avec le planificateur horaire (services/disponibiliteVehicules.js).
    const { filtreOccupationDuJour } = await import("../services/disponibiliteVehicules.js");
    const [hasActiveBooking, vehicle] = await Promise.all([
      Booking.exists({ vehicle: vehicleId, ...filtreOccupationDuJour() }),
      Vehicle.findById(vehicleId).select("manuallyPaused status"),
    ]);
    // Un véhicule vendu (voir markVehicleSoldIfApplicable) ne doit plus jamais
    // redevenir "disponible" via cette synchro, qui ne raisonne qu'en termes
    // de réservations location actives.
    if (vehicle?.status === "sold") return;

    await Vehicle.findByIdAndUpdate(vehicleId, { available: !vehicle?.manuallyPaused && !hasActiveBooking });
  } catch (err) { signalerNonBloquant("bookingController", err); }
}

// ── Retire un véhicule vendu de la disponibilité — bug réel trouvé en audit :
// une vente (booking type "essai" sur un Vehicle.type "vente", conclue via
// recordTransaction/validateTransaction) ne délistait jamais le véhicule.
// syncVehicleAvailability ne se base QUE sur les réservations "location" en
// cours ; sans ce check, un véhicule vendu redevenait "disponible" au prochain
// appel de syncVehicleAvailability puisqu'aucune réservation location ne le
// couvre. Appelé sur chaque chemin qui peut amener un booking "essai" à
// "completed" (validateTransaction, adminForceComplete, resolveDispute,
// updateBookingStatus).
async function markVehicleSoldIfApplicable(booking) {
  if (booking.type !== "essai") return;
  try {
    const vehicleId = booking.vehicle?._id || booking.vehicle;
    if (!vehicleId) return;
    const vehicle = await Vehicle.findById(vehicleId);
    if (!vehicle || vehicle.type !== "vente" || vehicle.status === "sold") return;

    vehicle.status = "sold";
    vehicle.available = false;
    vehicle.statusHistory = vehicle.statusHistory || [];
    vehicle.statusHistory.push({ status: "sold", changedAt: new Date() });
    await vehicle.save();
  } catch (err) { signalerNonBloquant("bookingController", err); }
}

// Tarifs options : voir services/rentalOptions.js (grille du pays de
// l'annonce et prix du partenaire, dans la devise de ce pays — lot 3b-2).

// ── Durée fixe d'un rendez-vous d'essai (véhicule en vente) ────────────────────
// Sert uniquement à détecter les chevauchements de créneaux sur le même
// véhicule (voir essai.dateFin) — pas une contrainte métier configurable pour
// l'instant, un essai type dure environ une heure.
const ESSAI_DURATION_MS = 60 * 60 * 1000;

// ── Taux de commission par type ────────────────────────────────────────────────
// Résolution complète (standard / abonné premium / Founding Partner actif)
// déléguée à pricingEngine.resolveCommissionRate(type, ownerId) — signature
// conservée à l'identique pour ne pas toucher les points d'appel ci-dessous.
// Toutes les valeurs vivent désormais dans PricingConfig (voir
// server/models/PricingConfig.js), éditable admin sans redéploiement.

// ── Génération référence unique ────────────────────────────────────────────────
const REF_PREFIX = { location: "LOC", essai: "VENTE", chauffeur: "CHAUFF", leasing: "LEAS", activite: "ACT", piece: "PIECE" };

async function generateReference(type) {
  const year   = new Date().getFullYear();
  const prefix = REF_PREFIX[type] || "SVC";
  // Compteur atomique (utils/sequence.js), amorcé depuis les références
  // existantes la première fois — plus de scan regex ni de course.
  const numero = await prochainNumero(`booking:${prefix}:${year}`, () =>
    Booking.countDocuments({ reference: { $regex: new RegExp(`^VIT-${prefix}-${year}-`) } }));
  return formatReference(`VIT-${prefix}`, year, numero);
}

// ── Notifier un utilisateur ────────────────────────────────────────────────────
// ── Commission recalculée au règlement : clé de taux et assiette ────────────
// Une vente de pièce transfrontalière (importée à la commande ou livrée hors du
// pays du vendeur) relève de la clé « piece_import », une vente locale de
// « piece » — toutes deux à 5 % depuis la grille officielle du 2026-10-30 ; et
// sa commission ne porte que sur le prix des pièces (montantBase), jamais sur
// la livraison ni les frais d'importation — règle de l'exploitant du 2026-09-14, appliquée à la création mais perdue aux trois
// recalculs du règlement (recordTransaction, partnerConfirm, adminForceComplete),
// qui taxaient le montant total au taux « piece » (audit du 2026-10-05).
// Taux appliqué au règlement : celui fixé à la création pour une réservation
// à taux conservé (commissionFigee) ; recalcul selon la grille en vigueur pour
// les réservations antérieures au 2026-10-30, comme avant.
async function tauxAuReglement(booking, ownerId) {
  if (booking.commissionFigee) return booking.commissionRate;
  return resolveCommissionRate(cleCommission(booking), ownerId);
}

// Une commande de pièces détachées est une VENTE, pas une réservation
// (exploitant, 2026-10-30) : les messages communs le disent.
const motTransaction = (b) => (b?.type === "piece" ? "commande" : "réservation");
const MotTransaction = (b) => (b?.type === "piece" ? "Commande" : "Réservation");

export function cleCommission(booking) {
  if (booking?.type !== "piece") return booking?.type;
  return booking.piece?.international || booking.piece?.saleMode === "import" ? "piece_import" : "piece";
}
//
// Location, chauffeur, loisirs (exploitant, 2026-10-27) : l'assiette est la
// prestation vendue par VIT AUTO — prix + options fournies par VIT AUTO −
// remise fidélité. Les options fournies par le partenaire (son assurance…) et
// la livraison, qu'il assure, en sont exclues. Appliqué aux seules
// réservations créées sous cette règle (`assietteRegle`) : une réservation
// antérieure garde sa commission sur le total.
//
// Écrit comme « montant final − exclusions » pour rester juste quand l'admin
// clôture à un montant différent (adminForceComplete) ou que les dates
// changent : seules les parts du partenaire sont retirées.
export const ASSIETTE_REGLE = "prestation-2026-10-27";
export function assietteCommission(booking, montantFinal) {
  if (booking?.type === "piece" && Number.isFinite(booking.montantBase)) return booking.montantBase;
  if (booking?.assietteRegle !== ASSIETTE_REGLE) return montantFinal;
  const optionsPartenaire = Math.max((booking.montantOptions || 0) - (booking.montantOptionsVitAuto || 0), 0);
  const exclusions = (booking.location?.deliveryFee || 0) + optionsPartenaire;
  return Math.max((Number(montantFinal) || 0) - exclusions, 0);
}

export async function notify(userId, type, titre, message, lien = "/dashboard", { boutonsEmail } = {}) {
  if (!userId) return;
  const notif = await Notification.create({ user: userId, type, titre, message, lien, ...(boutonsEmail?.length ? { boutonsEmail } : {}) }).catch(() => null);
  // ── Émettre en temps réel via Socket.io ─────────────────────────────────
  if (notif && global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", {
      _id:     notif._id,
      type,
      titre,
      message,
      lien,
      lu:      false,
      createdAt: notif.createdAt,
    });
  }
  // Push natif (iOS/Android) — réveille l'app quand elle est fermée/en arrière-
  // plan ; le Socket.io ci-dessus ne fonctionne que si l'app est ouverte. Voir
  // dispatch.pushNotification (no-op silencieux si l'utilisateur n'a pas
  // enregistré d'appareil natif ou si Firebase n'est pas configuré).
  dispatch.pushNotification(userId, titre, message, { lien, type }).catch(nonBloquant("bookingController"));
}

// ── Notifier tous les admins ────────────────────────────────────────────────
// Bug réel corrigé (audit) : le commentaire de validateTransaction affirmait
// "Notifier partenaire et admin" à l'ouverture d'un litige, mais seul le
// partenaire était réellement notifié — l'admin ne découvrait un litige qu'en
// rechargeant manuellement l'onglet Litiges.
async function notifyAdmins(type, titre, message, lien = "/admin") {
  const admins = await User.find({ role: "admin", isActive: true }).limit(0).select("_id").lean();
  await Promise.all(admins.map((a) => notify(a._id, type, titre, message, lien)));
}

// ── Gate admin obligatoire (audit 2026-08) ─────────────────────────────────
// Un partenaire (jamais un admin, toujours laissé passer) ne peut agir sur
// une commande que si un admin l'a explicitement approuvée — sinon il ne
// devrait même pas la connaître (voir getPartnerBookings, qui la masque déjà
// de sa liste). Ce contrôle est une seconde ligne de défense pour les appels
// directs par ID (ex: PATCH /:id/status avec un id deviné/partagé). Écrit la
// réponse 409 lui-même (comme les gardes 403 déjà en place dans ce fichier)
// pour rester un simple `if (!assertPartnerCanAct(...)) return;` au point d'appel.
function assertPartnerCanAct(booking, req, res) {
  if (agitEnAdmin(req, "bookings")) return true;
  if (booking.adminValidation?.status !== "approved") {
    res.status(409).json({ message: "Cette demande est encore en attente de validation par notre équipe." });
    return false;
  }
  return true;
}

// ── Sondage post-service (client) ──────────────────────────────────────────────
// Une commande peut passer à "completed" depuis 4 endroits distincts
// (updateBookingStatus, validateTransaction, resolveDispute, adminForceComplete) —
// jusqu'ici seul le premier invitait le client à laisser un avis, et aucun des 4
// ne relançait le client s'il ne le faisait pas dans la foulée. Planifie un
// rappel différé (même schéma que dispatch.ieStepTransition côté Import/Export,
// voir import.worker.js "evaluation_prompt") — le worker revérifie qu'aucun avis
// n'a été laissé entre-temps avant d'envoyer la relance (voir notification.worker.js).
function schedulePostServiceSurvey(booking) {
  if (!booking?.client) return;
  schedule(QUEUE_NAMES.NOTIFICATION, "booking_review_reminder", {
    channel:   "booking_review_reminder",
    bookingId: booking._id.toString(),
    userId:    booking.client.toString(),
    type:      "system",
    titre:     "⭐ Comment s'est passée votre expérience ?",
    message:   `Donnez votre avis sur votre commande ${booking.reference || ""} — ça aide les autres clients à choisir en confiance.`,
    lien:      "/dashboard",
  }, 24 * 3600 * 1000).catch(nonBloquant("bookingController"));
}

// ── Fidélité client (Bug produit corrigé — audit) ───────────────────────────
// Aucun programme de fidélité n'existait avant ce correctif. 1 point par USD
// dépensé (montantTotal), crédité sur User.loyaltyPoints quand une commande
// atteint "completed" — appelée aux 4 mêmes points de sortie que
// schedulePostServiceSurvey ci-dessus (voir son commentaire pour la liste).
// Best-effort volontaire (jamais bloquant pour la complétion de la commande
// elle-même) : erreur avalée, jamais remontée à l'appelant.
//
// Programme à paliers (Bronze/Argent/Or, voir constants/loyaltyTiers.js) :
// le multiplicateur appliqué est celui du palier atteint AVANT ce crédit
// (loyaltyLifetimePoints actuel), jamais celui d'après — un client ne doit
// jamais bénéficier rétroactivement du palier qu'il vient tout juste
// d'atteindre avec cette même commande.
// Parrainage (2026-09) — montant fixe plutôt qu'un pourcentage : plus simple
// à expliquer au parrain ("500 points par filleul") et à auditer qu'un calcul
// proportionnel au montant, variable, de la commande du filleul.
const REFERRAL_BONUS_POINTS = 500;

// Crédite le parrain (referredBy) au moment précis où son filleul termine sa
// TOUTE PREMIÈRE réservation — jamais plus tard, jamais deux fois. Séparé de
// awardLoyaltyPoints pour rester lisible ; appelé juste après.
async function awardReferralBonusIfEligible(booking) {
  if (!booking?.client) return;
  try {
    const client = await User.findById(booking.client).select("referredBy").lean();
    if (!client?.referredBy) return;

    const completedCount = await Booking.countDocuments({ client: booking.client, status: "completed" });
    if (completedCount !== 1) return; // pas la première — déjà crédité ou pas encore éligible

    const alreadyCredited = await LoyaltyTransaction.exists({ user: client.referredBy, type: "referral", reason: `referral_${booking.client}` });
    if (alreadyCredited) return; // filet de sécurité en plus du compteur ci-dessus

    const referrer = await creditLoyaltyPoints(client.referredBy, REFERRAL_BONUS_POINTS);
    if (!referrer) return;

    const tierAfter = resolveTier(referrer.loyaltyLifetimePoints);
    if (tierAfter.key !== referrer.loyaltyTier) { referrer.loyaltyTier = tierAfter.key; await referrer.save(); }

    await LoyaltyTransaction.create({
      user: client.referredBy, type: "referral", points: REFERRAL_BONUS_POINTS,
      reason: `referral_${booking.client}`, balanceAfter: referrer.loyaltyPoints, tierAtTime: tierAfter.key,
    }).catch(nonBloquant("bookingController"));

    await notify(client.referredBy, "system", "🎉 Bonus de parrainage !",
      `Votre filleul a terminé sa première réservation — +${REFERRAL_BONUS_POINTS} points crédités sur votre compte.`,
      "/loyalty");
  } catch (err) {
    logger.error("awardReferralBonusIfEligible:", err);
  }
}

// Crédite des points en gardant le SOLDE sous son plafond, le cumul à vie
// n'étant lui jamais borné (c'est lui qui détermine le palier).
//
// Un `$inc` suivi d'un écrêtage en seconde requête laisserait une fenêtre où le
// solde dépasse le plafond, et deux crédits concurrents pourraient s'écraser :
// on passe donc par une mise à jour en PIPELINE, qui calcule le minimum
// côté serveur Mongo en une seule opération atomique.
async function creditLoyaltyPoints(userId, points) {
  return User.findByIdAndUpdate(
    userId,
    [{
      $set: {
        loyaltyPoints: {
          // $max autour du $min : un solde DÉJÀ au-dessus du plafond n'est
          // jamais rabaissé — il cesse simplement de grimper. Sans ce garde-fou,
          // abaisser un jour MAX_LOYALTY_BALANCE_POINTS détruirait en silence
          // les points excédentaires de chaque client au premier gain suivant,
          // sans trace ni mouvement dans LoyaltyTransaction.
          $max: [
            { $ifNull: ["$loyaltyPoints", 0] },
            {
              $min: [
                { $add: [{ $ifNull: ["$loyaltyPoints", 0] }, points] },
                MAX_LOYALTY_BALANCE_POINTS,
              ],
            },
          ],
        },
        loyaltyLifetimePoints: { $add: [{ $ifNull: ["$loyaltyLifetimePoints", 0] }, points] },
      },
    }],
    { returnDocument: "after" }
  ).select("loyaltyPoints loyaltyLifetimePoints loyaltyTier");
}

async function awardLoyaltyPoints(booking) {
  // Point de passage commun à TOUTES les clôtures (updateBookingStatus,
  // validateTransaction, forceComplete, résolution de litige) : une pièce
  // détachée compte sa vente ici, pour ne pas dupliquer l'appel à chaque chemin.
  if (booking?.type === "piece") await enregistrerVentePiece(booking).catch(nonBloquant("bookingController"));
  if (!booking?.client) return; // réservation invité sans compte — rien à créditer
  await awardReferralBonusIfEligible(booking);
  // 1 point par `uniteParPoint` dépensés dans la devise de la réservation
  // (grille du pays, lot 3b-2 ; 1 point par USD pour une réservation en USD).
  const unite = await uniteParPoint(booking.devise || "USD");
  if (!unite) return;
  const basePoints = Math.floor((Number(booking.montantTotal) || 0) / unite);
  if (basePoints <= 0) return;
  try {
    const user = await User.findById(booking.client).select("loyaltyLifetimePoints loyaltyTier").lean();
    if (!user) return;
    const tierBefore = resolveTier(user.loyaltyLifetimePoints);
    const points = Math.floor(basePoints * tierBefore.multiplier);

    const updated = await creditLoyaltyPoints(booking.client, points);
    if (!updated) return;

    const tierAfter = resolveTier(updated.loyaltyLifetimePoints);
    if (tierAfter.key !== updated.loyaltyTier) {
      updated.loyaltyTier = tierAfter.key;
      await updated.save();
    }

    await LoyaltyTransaction.create({
      user: booking.client, type: "credit", points, reason: "booking_completed",
      booking: booking._id, balanceAfter: updated.loyaltyPoints, tierAtTime: tierAfter.key,
    }).catch(nonBloquant("bookingController"));

    await notify(booking.client, "system", "🎁 Points de fidélité crédités",
      `+${points} points pour votre commande ${booking.reference || ""} — 100 points = ${formaterMontant(unite, booking.devise || "USD")} de remise sur vos prochaines réservations dans ce pays (solde plafonné à ${MAX_LOYALTY_BALANCE_POINTS} points).`,
      "/dashboard");

    if (tierAfter.key !== tierBefore.key) {
      await notify(booking.client, "loyalty_tier_up", `🏆 Palier ${tierAfter.label} atteint !`,
        `Félicitations, vous passez au palier ${tierAfter.label} — vos points sont désormais multipliés par ${tierAfter.multiplier}.`,
        "/loyalty");
    }
  } catch (err) {
    logger.error("awardLoyaltyPoints:", err);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. CRÉER UNE COMMANDE
// ═══════════════════════════════════════════════════════════════════════════════
// Statuts qui « occupent » une ressource — un créneau d'activité, un chauffeur,
// un véhicule. Partagé par la création et le report de séance : deux listes
// finiraient par diverger, et un report verrait alors moins de réservations
// que la création, donc autoriserait un surbooking qu'elle interdit.
const activeStatusesGeneric = ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"];

export const createBooking = async (req, res) => {
  // Déclaré hors du try — le filet de sécurité fidélité dans le catch (voir
  // plus bas) doit pouvoir y accéder même si l'échec survient après le débit
  // des points ; une déclaration `let` à l'intérieur du try ne serait pas
  // visible dans le catch (scope de bloc).
  let loyaltyPointsRedeemed = 0;
  try {
    const { type, clientInfo, vehicleId, driverId, activityId, partId, location, essai, chauffeur, activite, piece, leasing: leasingData, payment: paymentData } = req.body;

    if (!type || !clientInfo?.firstName || !clientInfo?.email) {
      return res.status(400).json({ message: "Type et informations client requis." });
    }

    // Identifiants malformés (id local, valeur tronquée, copier-coller) : sans
    // ce contrôle, findById lève un CastError rattrapé par le catch en bas de
    // fonction et renvoyé en 500 "Erreur serveur." — une réservation qui échoue
    // sans explication utilisable côté client.
    for (const [label, value] of [["vehicleId", vehicleId], ["driverId", driverId], ["activityId", activityId], ["partId", partId]]) {
      if (isMalformedObjectId(value)) {
        return res.status(400).json({ message: `${label} invalide.` });
      }
    }

    // ── Documents liés à la réservation (restructuration 2026-09) ────────────
    // Remplace le numéro de passeport en texte libre (ancien unique
    // justificatif, jamais vérifié) : le client joint désormais une vraie
    // pièce d'identité (et un permis si le véhicule l'exige) à SA réservation.
    // Validée pour la taille/le type réel seulement — aucun OCR, aucune revue
    // manuelle bloquante (voir processBookingDocuments ci-dessus et
    // eligibilityEngine.js).
    const docsResult = await processBookingDocuments(req.body?.documents);
    if (docsResult.error) {
      return res.status(400).json({ message: docsResult.error, code: "INVALID_DOCUMENT" });
    }

    // ── Vérification client — Niveau 1 (Booking Engine, 2026-09) ────────────────
    // Obligatoire pour réserver, quel que soit le véhicule (route passée
    // d'optionalAuth à authenticate, qui garantit déjà req.user en production —
    // le `!req.user` ci-dessous n'est qu'un filet défensif, jamais atteint hors
    // appel direct du contrôleur en test). Réutilise les champs déjà fiables et
    // déjà alimentés par l'inscription/OTP existante (authController.js) —
    // aucune nouvelle vérification construite.
    // Règle commune à toutes les transactions (middleware/auth.js, lot B).
    if (!contactVerifie(req.user)) return refusContactNonVerifie(res);

    // ── Validation des quantités (évite montants négatifs/NaN en aval) ─────────
    if (type === "location" && location?.days !== undefined) {
      const days = Number(location.days);
      if (!Number.isFinite(days) || days <= 0) {
        return res.status(400).json({ message: "Nombre de jours de location invalide." });
      }
      // Faille de FACTURATION corrigée (audit sécurité 2026-09) : `days` servait
      // seul au calcul du prix, tandis que le contrôle de disponibilité
      // utilisait startDate/endDate — les deux n'étaient JAMAIS confrontés. Un
      // client réservait donc du 1er au 31 octobre en déclarant « days: 1 » :
      // le véhicule était immobilisé un mois, facturé un jour, et la commission
      // comme le versement partenaire suivaient ce montant erroné.
      // La durée est désormais RECALCULÉE à partir des dates, qui font foi.
      const start = location?.startDate ? new Date(location.startDate) : null;
      const end   = location?.endDate   ? new Date(location.endDate)   : null;
      if (start && end && !isNaN(start) && !isNaN(end)) {
        const joursReels = Math.max(1, Math.ceil((end - start) / 86400000));
        if (joursReels !== days) {
          location.days = joursReels;
        }
      }
      // Plafond absolu : sans lui, une valeur démesurée (« days: 500000000 »)
      // faisait boucler jour par jour le calcul des tarifs saisonniers
      // (utils/seasonalPricing.js) et figeait le serveur — mono-thread — pendant
      // plusieurs minutes, pour toutes les requêtes de la plateforme.
      const MAX_RENTAL_DAYS = 365;
      if (Number(location.days) > MAX_RENTAL_DAYS) {
        return res.status(400).json({ message: `Durée de location trop longue (maximum ${MAX_RENTAL_DAYS} jours).` });
      }
    }
    if (type === "chauffeur" && chauffeur?.heures !== undefined) {
      const heures = Number(chauffeur.heures);
      if (!Number.isFinite(heures) || heures <= 0) {
        return res.status(400).json({ message: "Nombre d'heures invalide." });
      }
    }
    if (type === "activite" && activite?.participants !== undefined) {
      const participants = Number(activite.participants);
      if (!Number.isFinite(participants) || participants <= 0) {
        return res.status(400).json({ message: "Nombre de participants invalide." });
      }
    }
    if (type === "piece") {
      const q = Number(piece?.quantity ?? 1);
      if (!Number.isInteger(q) || q <= 0 || q > MAX_PART_QUANTITY) {
        return res.status(400).json({ message: `Quantité invalide (1 à ${MAX_PART_QUANTITY}).` });
      }
    }
    if (type === "leasing" && leasingData?.apportInitial !== undefined) {
      const apport = Number(leasingData.apportInitial);
      if (!Number.isFinite(apport) || apport < 0) {
        return res.status(400).json({ message: "Apport initial invalide." });
      }
      // "leasing" (LOA) et "credit" (crédit classique) partagent le même type
      // de réservation — voir Booking.leasing.financingType.
      if (leasingData.financingType && !["leasing", "credit"].includes(leasingData.financingType)) {
        return res.status(400).json({ message: "Type de financement invalide." });
      }
    }

    let montantBase = 0;
    let cautionAmount = 0;
    let leasingFige = null;
    // Devise de la réservation (2026-12-03, lot 3b-2 — « zéro conversion ») :
    // celle des prix de l'annonce réservée. Tous les montants ci-dessous y
    // sont calculés et enregistrés, sans passer par le dollar. "USD" = annonce
    // pas encore convertie.
    let deviseResa = "USD";
    let vehicle = null;
    let driver  = null;
    let ownerId = null;
    let essaiPreferredDate   = null;
    let essaiDateFinComputed = null;
    // Politique de location de l'entité partenaire (Booking Engine —
    // Éligibilité, 2026-09) — chargée au moment de valider l'éligibilité,
    // réutilisée plus bas pour le contrôle de zone de livraison.
    let rentalPolicyBusiness = null;
    // Réservation instantanée — voir plus bas (bloc "location") pour le calcul,
    // toujours re-vérifié côté serveur (jamais confiance dans Vehicle.instantBook
    // seul, un partenaire suspendu/déclassé après coup ne doit jamais en bénéficier).
    let instantConfirm = false;

    // ── Véhicule ───────────────────────────────────────────────────────────────
    if (["location", "essai", "leasing"].includes(type)) {
      if (!vehicleId) return res.status(400).json({ message: "vehicleId requis." });
      vehicle = await Vehicle.findById(vehicleId);
      if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });
      if (vehicle.demo) return res.status(409).json(REFUS_DEMO);
      { const suspendu = await refusSiSuspendu(vehicle.owner); if (suspendu) return res.status(409).json(suspendu); }
      deviseResa = deviseDesPrix(vehicle);
      // `available` est recalculé automatiquement (occupation/pause manuelle,
      // voir syncVehicleAvailability/getVehicleAvailability) sans jamais revérifier
      // `status` — un appel public sur GET /api/vehicles/:id/availability peut donc
      // repasser `available:true` un véhicule encore pending/rejected/draft. Seul
      // `status` fait foi de la modération admin, pour location/essai/leasing.
      if (vehicle.status !== "approved") {
        return res.status(409).json({ message: "Véhicule non disponible." });
      }
      if (!vehicle.available && type === "location") {
        return res.status(409).json({ message: "Véhicule non disponible." });
      }
      // ── Éligibilité — Niveaux 2/3 + âge (Booking Engine — Éligibilité, 2026-09) ──
      // Remplace le contrôle ad hoc de la Phase 1 (identité seule) par le
      // moteur combinant aussi l'âge minimum et le permis, selon le véhicule
      // ET la politique de l'entité partenaire (PartnerBusiness.rentalPolicy,
      // absente = comportement Phase 1 inchangé). La zone de livraison est
      // vérifiée plus bas, une fois la distance calculée.
      // UN VÉHICULE À L'IMPORT NE S'ESSAIE PAS — vérifié AVANT tout contrôle
      // propre au client.
      //
      // Neuf véhicules situés en Chine figuraient au catalogue en
      // `type: "vente"`, ce qui ouvrait un rendez-vous d'ESSAI pour une voiture
      // se trouvant à Shanghai. Le client prenait rendez-vous, le partenaire
      // recevait une demande impossible à honorer.
      //
      // L'ORDRE compte : placé après le contrôle d'éligibilité, ce refus était
      // précédé d'un « vérifiez votre identité ». On demandait donc au client
      // de fournir ses papiers pour une réservation qui ne pouvait de toute
      // façon jamais aboutir. Une impossibilité tenant au VÉHICULE doit se dire
      // avant toute exigence tenant au CLIENT.
      //
      // La règle porte sur le pays, jamais sur les neuf annonces du jour :
      // toute annonce future venue d'une origine d'import est couverte. Un
      // véhicule situé dans le pays du client reste essayable — c'est la
      // distance qui rend l'essai absurde, pas la nationalité du véhicule.
      //
      // Règle de l'exploitant (2026-12-03) : « seule la vente NATIONALE est en
      // demande d'essai » — tout véhicule situé hors du pays du client
      // s'achète par importation, quel que soit ce pays (plus seulement les
      // origines d'import Chine, Japon…).
      if (type === "essai") {
        const paysVehicule = vehicle.country ? String(vehicle.country).toUpperCase() : null;
        const paysClient = req.user?.country ? String(req.user.country).toUpperCase() : null;
        if (paysVehicule && paysClient && paysVehicule !== paysClient) {
          return res.status(400).json({
            code: "IMPORT_VEHICLE_NO_TEST_DRIVE",
            message: "Ce véhicule se trouve dans un autre pays : il s'achète à l'import, il ne se visite pas. Demandez plutôt une estimation du coût rendu dans votre pays.",
          });
        }
      }

      rentalPolicyBusiness = vehicle.business
        ? await PartnerBusiness.findById(vehicle.business).select("rentalPolicy coordonnees").lean()
        : null;
      const eligibility = evaluateEligibility({
        user: req.user, vehicle, rentalPolicy: rentalPolicyBusiness?.rentalPolicy,
        bookingType: type, providedDocuments: docsResult.providedDocuments,
      });
      if (!eligibility.eligible) {
        const failure = ELIGIBILITY_MESSAGES[eligibility.reasons[0]];
        return res.status(403).json({ message: failure.message, code: failure.code });
      }
      ownerId = vehicle.owner;

      if (type === "location") {
        // Durée minimale de location (Vehicle.dureeMinLocation, ex. "à partir
        // de 3 jours" pour HO RENT) — condition fixée par le partenaire à la
        // publication, vérifiée ici côté serveur (jamais confiance dans une
        // validation uniquement côté formulaire client).
        const minDays = vehicle.dureeMinLocation || 1;
        const requestedDays = Number(location?.days) || 1;
        if (requestedDays < minDays) {
          return res.status(400).json({ message: `Ce véhicule nécessite une location d'au moins ${minDays} jour(s).` });
        }
        const startDate = location?.startDate ? new Date(location.startDate) : null;
        const endDate   = location?.endDate   ? new Date(location.endDate)   : null;
        if (startDate && endDate) {
          if (endDate <= startDate) {
            return res.status(400).json({ message: "La date de fin doit être postérieure à la date de début." });
          }
          const conflict = await Booking.findOne({
            vehicle: vehicleId,
            status:  { $in: ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"] },
            "location.startDate": { $lt: endDate },
            "location.endDate":   { $gt: startDate },
          });
          if (conflict) {
            return res.status(409).json({
              message: "Ce véhicule est déjà réservé sur ces dates.",
              conflict: { startDate: conflict.location.startDate, endDate: conflict.location.endDate },
            });
          }
        }
        // Prix/jour toujours recalculé côté serveur (jamais confiance dans un
        // prix déjà remisé envoyé par le client) — applique la meilleure règle
        // de promotion éligible pour la durée réservée (voir Vehicle.promotions).
        // Prix de l'annonce dans sa devise, tel quel (lot 3b-2).
        montantBase = computeLocationTotal(vehicle, startDate, location?.days || 1);

        // Réservation instantanée : le partenaire a activé Vehicle.instantBook,
        // mais ça ne suffit jamais seul — re-vérifié à chaque réservation que le
        // partenaire est toujours VÉRIFIÉ au sens du référentiel unique
        // (utils/referentielStatuts.js, 23/12/2026) — pas figé à l'activation
        // du booléen : un partenaire suspendu depuis n'en bénéficie plus, même
        // si le champ est resté à true sur l'annonce. L'offre Fondateur ne
        // dispense de rien.
        if (vehicle.instantBook) {
          const ownerUser = await User.findById(vehicle.owner).select(CHAMPS_REFERENTIEL).lean();
          if (statutPartenaire(ownerUser).partenaireVerifie) {
            instantConfirm = true;
          }
        }
      }
      // Caution toujours dérivée de la configuration réelle du véhicule
      // (vehicle.caution, fixée par le partenaire à la publication), jamais
      // d'une estimation ou d'une valeur envoyée par le client — sinon trois
      // montants de caution différents peuvent coexister (véhicule, client,
      // contrat) sans jamais se recouper.
      if (type === "location") {
        cautionAmount = Number(vehicle.caution) || 0;
      }
      if (type === "leasing") {
        // Un client pouvait demander un financement (leasing ou crédit) sur
        // n'importe quel véhicule, même si le partenaire ne l'a jamais activé
        // (Vehicle.leasing.disponible / Vehicle.credit.disponible, tous deux
        // false par défaut) — seul le formulaire côté client vérifiait cela,
        // jamais le serveur. Bug réel trouvé en audit.
        const financingType = ["leasing", "credit"].includes(leasingData?.financingType) ? leasingData.financingType : "leasing";
        const financingTerms = vehicle[financingType];
        if (!financingTerms?.disponible) {
          return res.status(400).json({ message: financingType === "credit" ? "Le crédit classique n'est pas proposé pour ce véhicule." : "Le leasing (LOA) n'est pas proposé pour ce véhicule." });
        }
        // Conditions TOUJOURS relues sur l'annonce (2026-12-13) : elles étaient
        // recopiées telles qu'envoyées par le client, qui pouvait donc fixer
        // lui-même apport, mensualité, durée et taux — et l'assiette de la
        // commission (montantBase = apport).
        leasingFige = conditionsDeLAnnonce(vehicle, financingType);
        const demande = normaliserSituation(leasingData?.situation, { exiger: Number(leasingData?.demandeFinancement) >= VERSION_DEMANDE_FINANCEMENT });
        if (demande.erreurs.length) {
          return res.status(400).json({ code: "SITUATION_A_DECLARER", message: demande.erreurs[0], erreurs: demande.erreurs });
        }
        leasingFige.situation = demande.situation;
        montantBase = leasingFige.apportInitial;
      }
      if (type === "essai") {
        // Un véhicule en vente pouvait auparavant recevoir plusieurs demandes
        // d'essai sur le même créneau sans aucune détection — même principe
        // que le planning chauffeur (chauffeur.date/dateFin) : la date de fin
        // est calculée côté serveur (durée fixe d'un essai), jamais fournie
        // par le client.
        // Un essai n'a de sens que sur un véhicule "vente" — jusqu'ici
        // vérifié seulement côté UI, jamais côté serveur (bug réel trouvé en audit).
        if (vehicle.type !== "vente") {
          return res.status(400).json({ message: "Un essai ne peut être demandé que pour un véhicule à vendre." });
        }
        const preferredDate = essai?.preferredDate ? new Date(essai.preferredDate) : null;
        if (!preferredDate || isNaN(preferredDate.getTime())) {
          return res.status(400).json({ message: "Date et heure souhaitées pour l'essai requises." });
        }
        if (essai?.preferredTime) {
          const dateStr = preferredDate.toISOString().split("T")[0];
          const combined = new Date(`${dateStr}T${essai.preferredTime}:00`);
          if (!isNaN(combined.getTime())) preferredDate.setTime(combined.getTime());
        }
        if (preferredDate < new Date()) {
          return res.status(400).json({ message: "La date de l'essai ne peut pas être dans le passé." });
        }
        const essaiDateFin = new Date(preferredDate.getTime() + ESSAI_DURATION_MS);

        const conflict = await Booking.findOne({
          vehicle: vehicleId,
          status:  { $in: ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"] },
          "essai.preferredDate": { $lt: essaiDateFin },
          "essai.dateFin":       { $gt: preferredDate },
        });
        if (conflict) {
          return res.status(409).json({
            message: "Un essai est déjà prévu sur ce véhicule à ce créneau.",
            conflict: { preferredDate: conflict.essai.preferredDate, dateFin: conflict.essai.dateFin },
          });
        }

        essaiPreferredDate = preferredDate;
        essaiDateFinComputed = essaiDateFin;
      }
    }

    // ── Chauffeur ──────────────────────────────────────────────────────────────
    let chauffeurDateFin   = null;
    let chauffeurDateStart = null;
    if (type === "chauffeur") {
      if (!driverId) return res.status(400).json({ message: "driverId requis." });
      driver = await Driver.findById(driverId);
      if (!driver) return res.status(404).json({ message: "Chauffeur introuvable." });
      if (driver.demo) return res.status(409).json(REFUS_DEMO);
      // Même règle que le véhicule, l'activité et la pièce (audit 2026-11-30) :
      // un profil en attente, refusé ou archivé n'est pas réservable, même par
      // son lien direct. Le chauffeur était le seul service sans ce contrôle.
      if (driver.status !== "approved") return res.status(409).json({ message: "Chauffeur non disponible." });
      { const suspendu = await refusSiSuspendu(driver.owner); if (suspendu) return res.status(409).json(suspendu); }

      // ── Éligibilité — même principe que la location (Booking Engine —
      // Éligibilité, 2026-09) : un chauffeur professionnel conduit à la place
      // du client, exactement comme une location "avec chauffeur" — identité
      // exigée, jamais de permis (voir eligibilityEngine.js, withDriver:true).
      const chauffeurEligibility = evaluateEligibility({
        user: req.user, vehicle: { withDriver: true },
        bookingType: "chauffeur", providedDocuments: docsResult.providedDocuments,
      });
      if (!chauffeurEligibility.eligible) {
        const failure = ELIGIBILITY_MESSAGES[chauffeurEligibility.reasons[0]];
        return res.status(403).json({ message: failure.message, code: failure.code });
      }
      // Unité de facturation (2026-09-14) : à l'heure (tarifHeure), à la
      // demi-journée (tarifDemiJournee) ou à la journée (tarif). Le repli
      // « tarif journée × nombre d'heures » d'avant surfacturait dès qu'un
      // chauffeur n'avait pas de tarif horaire ; désormais l'unité choisie doit
      // avoir un tarif, sinon 400. Un client sans unité explicite est facturé à
      // l'heure (comportement historique), jamais au tarif journée × heures.
      // Transfert à prix fixe (2026-11-30) : aéroport ↔ ville, gare… un trajet
      // = un prix, connu d'avance. Le service le plus demandé au Maroc, qui
      // jusqu'ici se réservait « à l'heure » sans que le client sache combien
      // de temps compterait le chauffeur. Quantité = nombre de trajets (2 =
      // aller-retour) ; la durée bloquée sur le planning est celle déclarée.
      // Tarifs du chauffeur dans sa devise, tels quels (lot 3b-2).
      const tarifsChauffeur = driver;
      deviseResa = deviseDesTarifs(driver);
      const forfait = tarifsChauffeur.forfaitTransfert?.actif ? tarifsChauffeur.forfaitTransfert : null;
      const UNITES = {
        heure: { tarif: tarifsChauffeur.tarifHeure, heuresParUnite: 1 }, demi_journee: { tarif: tarifsChauffeur.tarifDemiJournee, heuresParUnite: 4 },
        journee: { tarif: tarifsChauffeur.tarif, heuresParUnite: 24 }, mois: { tarif: tarifsChauffeur.tarifMois, heuresParUnite: 24 * 30 },
        transfert: { tarif: forfait ? forfait.prix : 0, heuresParUnite: Number(forfait?.dureeHeures) || 2 },
      };
      const unite = chauffeur?.unite && UNITES[chauffeur.unite] ? chauffeur.unite : "heure";
      const quantite = Math.max(1, Math.floor(Number(chauffeur?.quantite ?? (unite === "heure" ? chauffeur?.heures : 1)) || 1));
      if (unite === "transfert" && quantite > 2) {
        return res.status(400).json({ message: "Un transfert se réserve pour un aller simple ou un aller-retour.", code: "TRANSFERT_QUANTITE" });
      }
      if (!(UNITES[unite].tarif > 0)) {
        const libelle = { heure: "à l'heure", demi_journee: "à la demi-journée", journee: "à la journée", mois: "au mois", transfert: "de transfert à prix fixe" }[unite];
        return res.status(400).json({ message: `Ce chauffeur ne propose pas de tarif ${libelle}.`, code: "DRIVER_RATE_UNAVAILABLE" });
      }
      montantBase = UNITES[unite].tarif * quantite;

      // ── Supplément de zone (outil `zonesTarifairesChauffeur`) ───────────
      // Ajouté UNE fois par mission, jamais multiplié par la durée : c'est le
      // déplacement qui coûte, pas le temps passé sur place. Une zone inconnue
      // est ignorée plutôt que refusée — le client choisit dans une liste, et
      // une zone retirée entre-temps ne doit pas bloquer sa réservation.
      const zoneDemandee = String(chauffeur?.zone || "").trim();
      const zoneTarifaire = zoneDemandee
        ? (tarifsChauffeur.zonesTarifaires || []).find((z) => String(z.nom).trim().toLowerCase() === zoneDemandee.toLowerCase())
        : null;
      const supplementZone = zoneTarifaire ? (Number(zoneTarifaire.supplement) || 0) : 0;
      montantBase += supplementZone;

      // ── Mise à disposition longue durée (outil `miseADisposition`) ──────
      // Un engagement qui atteint la durée minimale du chauffeur devient un
      // CONTRAT : remise par palier, et découpage du total en échéances
      // mensuelles. En dessous du minimum — ou si l'offre n'est pas active —
      // la mission reste facturée au mois comme avant, sans rien changer.
      let contrat = null;
      const offre = driver.miseADisposition;
      if (unite === "mois" && offre?.active && quantite >= (Number(offre.dureeMinMois) || 1)) {
        if (quantite > (Number(offre.dureeMaxMois) || 12)) {
          return res.status(400).json({
            message: `Ce chauffeur s'engage au maximum ${offre.dureeMaxMois} mois.`,
            code: "CONTRACT_TOO_LONG",
          });
        }
        const devis = montantContrat(tarifsChauffeur, quantite, deviseResa);
        // Le total du contrat REMPLACE le calcul tarif × quantité : c'est le
        // même montant, remise déduite. Le supplément de zone reste ajouté une
        // fois, comme pour toute mission.
        montantBase = arrondirLocal(devis.total + supplementZone, deviseResa);
        contrat = {
          dureeMois: devis.dureeMois,
          mensualite: devis.mensualite,
          remisePourcent: devis.remisePourcent,
          echeances: construireEcheancier({
            debut: chauffeur?.date ? new Date(chauffeur.date) : new Date(),
            dureeMois: devis.dureeMois,
            mensualite: devis.mensualite,
            supplementInitial: supplementZone,
            devise: deviseResa,
          }),
        };
      }

      if (chauffeur) {
        chauffeur.unite = unite; chauffeur.quantite = quantite; chauffeur.heures = quantite * UNITES[unite].heuresParUnite;
        chauffeur.zone = zoneTarifaire ? zoneTarifaire.nom : null;
        chauffeur.supplementZone = supplementZone;
        chauffeur.contrat = contrat;
        // Point de prise en charge (facultatif, « utiliser ma position ») :
        // destination du suivi GPS du chauffeur. Nettoyé, jamais pris tel quel.
        const lp = chauffeur.lieuDepartPosition;
        const la = Number(lp?.lat), lo = Number(lp?.lng);
        chauffeur.lieuDepartPosition = lp && Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180
          ? { lat: la, lng: lo } : undefined;
        // Textes libres saisis par le client (lieu, destination, précisions) :
        // chaînes seulement, longueur bornée, coordonnées masquées (contrôle
        // anti-contournement : le contact s'échange après acceptation).
        const texte = (v, max) => (typeof v === "string" && v.trim() ? masquerCoordonnees(v.trim().slice(0, max)).texte : undefined);
        chauffeur.lieuDepart = texte(chauffeur.lieuDepart, 200);
        chauffeur.destination = texte(chauffeur.destination, 200);
        chauffeur.notes = texte(chauffeur.notes, 500);
        // Passagers, bagages, numéro de vol (2026-12-12) : bornés, jamais pris tels quels.
        const borne = (v, min, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : null; };
        chauffeur.passagers = borne(chauffeur.passagers, 1, 60);
        chauffeur.bagages = borne(chauffeur.bagages, 0, 60);
        const volSaisi = typeof chauffeur.numeroVol === "string" ? chauffeur.numeroVol.trim() : "";
        chauffeur.numeroVol = /^[A-Za-z0-9]{2,3}\s?\d{1,5}[A-Za-z]?$/.test(volSaisi)
          ? volSaisi.toUpperCase().replace(/\s+/g, " ") : null;
        // Format inattendu : l'information n'est pas perdue, elle passe aux précisions.
        if (volSaisi && !chauffeur.numeroVol) {
          const ajout = `Vol indiqué : ${volSaisi.slice(0, 20)}`;
          chauffeur.notes = texte(chauffeur.notes ? `${chauffeur.notes} · ${ajout}` : ajout, 500);
        }
        // Un véhicule du chauffeur trop petit : refus clair plutôt qu'une mission impossible.
        const places = Number(driver.vehicule?.places) || 0;
        if (driver.vehiculePersonnel && places > 0 && chauffeur.passagers > places) {
          return res.status(400).json({ message: `Le véhicule de ce chauffeur accepte ${places} passager${places > 1 ? "s" : ""} au maximum.`, code: "PASSAGERS_TROP_NOMBREUX" });
        }
        // Lot D : un transfert ou une course vers l'aéroport sans destination
        // ne peut pas être chiffré ni préparé par le chauffeur.
        if (destinationRequise(unite, chauffeur.zone) && !chauffeur.destination) {
          return res.status(400).json({ code: "DESTINATION_REQUISE", message: "Indiquez la destination : elle est obligatoire pour un transfert ou une course vers l'aéroport." });
        }
      }
      ownerId = driver.owner;

      // Date/heure de mission requise pour pouvoir détecter les conflits de
      // planning — sans elle, deux clients pouvaient réserver le même
      // chauffeur en même temps sans qu'aucun contrôle ne l'empêche.
      const chauffeurDate = chauffeur?.date ? new Date(chauffeur.date) : null;
      if (!chauffeurDate || isNaN(chauffeurDate.getTime())) {
        return res.status(400).json({ message: "Date et heure de la mission requises." });
      }
      if (chauffeurDate < new Date()) {
        return res.status(400).json({ message: "La date de la mission ne peut pas être dans le passé." });
      }
      const heures = Number(chauffeur?.heures) || 1;
      chauffeurDateFin   = new Date(chauffeurDate.getTime() + heures * 3600000);
      chauffeurDateStart = chauffeurDate;

      const conflict = await Booking.findOne({
        driver:  driverId,
        status:  { $in: ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"] },
        "chauffeur.date":    { $lt: chauffeurDateFin },
        "chauffeur.dateFin": { $gt: chauffeurDate },
      });
      if (conflict) {
        return res.status(409).json({
          message: "Ce chauffeur est déjà réservé sur ce créneau.",
          conflict: { date: conflict.chauffeur.date, dateFin: conflict.chauffeur.dateFin },
        });
      }

      // ── Congés bloqués par le partenaire (voir driverController.addDriverBlackout) ─
      // Sans ce contrôle, un client pouvait réserver un chauffeur pendant une
      // période explicitement marquée indisponible — le blocage n'existait
      // jusqu'ici que dans l'affichage calendrier, jamais appliqué à la réservation.
      const onBlackout = (driver.blackoutDates || []).some(
        (b) => new Date(b.start) < chauffeurDateFin && new Date(b.end) > chauffeurDate
      );
      if (onBlackout) {
        return res.status(409).json({ message: "Ce chauffeur est indisponible sur cette période (congé)." });
      }
    }

    // ── Activité (section OTHERS — Quad, Surf, Montgolfière, Jetski, Jet
    // privé, Bateau...) ──────────────────────────────────────────────────────
    let activityObj          = null;
    let activityDateStart    = null;
    let activityDateFin      = null;
    let activityParticipants = 1;
    let activityIsEssai      = false;
    if (type === "activite") {
      if (!activityId) return res.status(400).json({ message: "activityId requis." });
      activityObj = await Activity.findById(activityId);
      if (!activityObj) return res.status(404).json({ message: "Activité introuvable." });
      if (activityObj.demo) return res.status(409).json(REFUS_DEMO);
      { const suspendu = await refusSiSuspendu(activityObj.owner); if (suspendu) return res.status(409).json(suspendu); }
      if (activityObj.status !== "approved") {
        return res.status(409).json({ message: "Activité non disponible." });
      }
      if (!activityObj.available || activityObj.manuallyPaused) {
        return res.status(409).json({ message: "Activité temporairement indisponible." });
      }
      ownerId = activityObj.owner;

      // "Essai" (découverte courte) — seulement si activé par le partenaire
      // sur CETTE annonce (voir Activity.essaiDisponible), jamais présumé
      // depuis le type d'activité seul.
      activityIsEssai = !!activite?.essai;
      if (activityIsEssai && !activityObj.essaiDisponible) {
        return res.status(400).json({ message: "Cette activité ne propose pas d'essai." });
      }
      // Sortie soumise à la météo (plongée, mer, air) : la condition est
      // affichée à la réservation et doit être acceptée explicitement.
      if (isWeatherDependent(activityObj) && !activite?.weatherAcknowledged) {
        return res.status(400).json({
          message: "Cette sortie est soumise aux conditions météo : merci de confirmer que vous en avez pris connaissance.",
          code: "WEATHER_ACK_REQUIRED",
        });
      }

      const activityDate = activite?.date ? new Date(activite.date) : null;
      if (!activityDate || isNaN(activityDate.getTime())) {
        return res.status(400).json({ message: "Date et heure de l'activité requises." });
      }
      if (activityDate < new Date()) {
        return res.status(400).json({ message: "La date de l'activité ne peut pas être dans le passé." });
      }

      activityParticipants = Math.max(1, Math.floor(Number(activite?.participants) || 1));
      if (activityParticipants > activityObj.capacity) {
        return res.status(400).json({ message: `Cette activité accepte au maximum ${activityObj.capacity} participant(s).` });
      }

      const durationMinutes = activityIsEssai
        ? (activityObj.essaiDurationMinutes || 30)
        : (activityObj.durationMinutes || 60);
      activityDateStart = activityDate;
      activityDateFin   = new Date(activityDate.getTime() + durationMinutes * 60000);

      // Horaires du partenaire (2026-12-12) : la sortie doit tenir dans sa
      // plage, un jour où il accueille (heure locale du pays de l'activité).
      const horsHoraires = controleHoraireActivite(activityObj.horaires, { debut: activityDate, dureeMinutes: durationMinutes, pays: activityObj.country });
      if (horsHoraires) return res.status(400).json({ code: "HORS_HORAIRES", message: horsHoraires });
      // Âge minimum : le client confirme que chaque participant l'a atteint.
      if (activityObj.ageMin > 0 && !activite?.ageConfirme) {
        return res.status(400).json({
          code: "AGE_MIN_A_CONFIRMER",
          message: `Cette activité est réservée aux participants de ${activityObj.ageMin} ans et plus : merci de le confirmer.`,
        });
      }

      // Capacité partagée sur un même créneau (ex: flotte de 5 quads) : la
      // somme des participants déjà réservés + ceux-ci ne doit jamais dépasser
      // Activity.capacity — contrairement au chauffeur/véhicule (exclusivité
      // stricte), plusieurs réservations peuvent coexister sur le même créneau
      // tant que la capacité totale n'est pas dépassée.
      const overlapping = await Booking.find({
        activity: activityId,
        status:   { $in: activeStatusesGeneric },
        "activite.date":    { $lt: activityDateFin },
        "activite.dateFin": { $gt: activityDateStart },
      }).select("activite.participants");
      const alreadyBooked = overlapping.reduce((sum, b) => sum + (b.activite?.participants || 1), 0);
      if (alreadyBooked + activityParticipants > activityObj.capacity) {
        return res.status(409).json({ message: "Capacité insuffisante sur ce créneau pour ce nombre de participants." });
      }

      // ── Congés bloqués par le partenaire (voir activityController
      // .addActivityBlackout) — même principe que Driver.blackoutDates : sans
      // ce contrôle, un client pouvait réserver une activité pendant une
      // période explicitement marquée indisponible (maintenance matériel...).
      const onActivityBlackout = (activityObj.blackoutDates || []).some(
        (b) => new Date(b.start) < activityDateFin && new Date(b.end) > activityDateStart
      );
      if (onActivityBlackout) {
        return res.status(409).json({ message: "Cette activité est indisponible sur cette période." });
      }

      // Prix toujours recalculé côté serveur (jamais confiance dans un montant
      // envoyé par le client) — "per_person" multiplie par le nombre de
      // participants, "per_session" reste forfaitaire quel que soit ce nombre
      // (voir Activity.priceUnit).
      // Les paliers de groupe (services/tarifGroupe.js) ne s'appliquent PAS à
      // un essai : un essai est individuel par nature, et son prix est déjà
      // une faveur commerciale.
      // Prix de l'activité dans sa devise, tels quels (lot 3b-2).
      const tarifsActivite = activityObj;
      deviseResa = deviseDesTarifs(activityObj);
      const unitPrice = activityIsEssai
        ? (tarifsActivite.essaiPrice ?? tarifsActivite.price)
        : prixParPersonne(tarifsActivite, activityParticipants);
      montantBase = activityObj.priceUnit === "per_person" ? unitPrice * activityParticipants : unitPrice;
    }

    // ── Pièce détachée (secteur « pièces », 2026-09-14) ───────────────────────
    // Toujours livrée : adresse obligatoire, frais de livraison et
    // d'importation recalculés côté serveur (services/partShipping.js), stock
    // réservé atomiquement (services/partStock.js). La commande part
    // directement chez le vendeur, comme tout service.
    let partObj = null;
    let pieceData = null;
    if (type === "piece") {
      if (!partId) return res.status(400).json({ message: "partId requis." });
      partObj = await SparePart.findById(partId);
      if (!partObj) return res.status(404).json({ message: "Pièce introuvable." });
      if (partObj.demo) return res.status(409).json(REFUS_DEMO);
      { const suspendu = await refusSiSuspendu(partObj.owner); if (suspendu) return res.status(409).json(suspendu); }
      if (partObj.status !== "approved") return res.status(409).json({ message: "Pièce non disponible." });
      if (!partObj.available || partObj.manuallyPaused) return res.status(409).json({ message: "Pièce temporairement indisponible." });
      ownerId = partObj.owner;

      const quantity = Math.max(1, Math.floor(Number(piece?.quantity) || 1));
      if (quantity < (partObj.minOrderQty || 1)) {
        return res.status(400).json({ message: `Quantité minimale : ${partObj.minOrderQty}.`, code: "MIN_ORDER_QTY" });
      }
      const d = piece?.delivery || {};
      const address = String(d.address || "").trim().slice(0, 300);
      const ville   = String(d.ville || "").trim().slice(0, 120);
      const country = String(d.country || "").trim().toUpperCase().slice(0, 2);
      if (!address || !ville || !country) {
        return res.status(400).json({ message: "Adresse de livraison complète requise (adresse, ville, pays).", code: "DELIVERY_ADDRESS_REQUIRED" });
      }
      const zones = [partObj.country, ...(partObj.shipping?.countries || [])].filter(Boolean);
      if (zones.length && !zones.includes(country)) {
        return res.status(400).json({ message: "Ce vendeur ne livre pas dans ce pays.", code: "DELIVERY_COUNTRY_NOT_SERVED" });
      }
      const lat = d.lat != null && d.lat !== "" ? Number(d.lat) : null;
      const lng = d.lng != null && d.lng !== "" ? Number(d.lng) : null;
      const livraison = await calculerLivraisonPiece(partObj, { quantity, clientLat: lat, clientLng: lng, destCountry: country });
      if (livraison.fee == null) {
        return res.status(400).json({ message: "Placez votre adresse sur la carte : ce vendeur facture la livraison selon la distance.", code: "DELIVERY_POSITION_REQUIRED" });
      }
      // Commande dans la devise de la pièce (lot 4a, « zéro conversion ») :
      // prix, frais d'importation et livraison sont déjà dans cette devise.
      deviseResa = devisePiece(partObj);
      const importFees = fraisImportationPiece(partObj);
      const depositPercent = partObj.saleMode === "import" ? (Number(partObj.importInfo?.depositPercent) || 0) : 0;
      montantBase = arrondirLocal(partObj.price * quantity, deviseResa);
      pieceData = {
        quantity, unitPrice: partObj.price, saleMode: partObj.saleMode,
        international: partObj.saleMode === "import" || (!!partObj.country && country !== partObj.country),
        unitPriceEntered: partObj.prixDevise ? partObj.price : (partObj.priceEntered ?? null),
        currency: partObj.prixDevise ? deviseResa : (partObj.priceEntryCurrency || partObj.currency || null),
        importFees, depositPercent,
        deposit: arrondirLocal((montantBase + importFees) * (depositPercent / 100), deviseResa),
        delivery: {
          address, ville, country, lat, lng,
          instructions: d.instructions ? String(d.instructions).trim().slice(0, 500) : null,
          fee: livraison.fee, distanceKm: livraison.distanceKm ?? null,
          daysMin: partObj.shipping?.deliveryDaysMin ?? null, daysMax: partObj.shipping?.deliveryDaysMax ?? null,
        },
      };
    }

    // ── Options location ───────────────────────────────────────────────────────
    // Tarifées d'après les conditions du PARTENAIRE, avec repli sur le
    // catalogue global (voir services/rentalOptions.js). Auparavant, toute
    // option cochée était facturée au tarif global, y compris chez un
    // partenaire qui ne la propose pas : la réservation partait, et le
    // désaccord se découvrait à la remise des clés.
    let montantOptions = 0;
    let montantOptionsVitAuto = 0;
    if (type === "location" && location?.options) {
      const { montant, montantVitAuto, refusees, devise: deviseOptions } = await priceRentalOptions(
        location.options, rentalPolicyBusiness?.rentalPolicy, location.days || 1, vehicle?.country || "MA"
      );
      // Options tarifées dans la devise du pays de l'annonce : une annonce pas
      // encore convertie (USD) ne peut pas les additionner sans conversion.
      if (montant > 0 && deviseOptions && deviseOptions !== deviseResa) {
        return res.status(409).json({ message: "Les options ne peuvent pas être ajoutées à cette annonce pour le moment. Retirez-les pour continuer.", code: "OPTIONS_DEVISE" });
      }
      if (refusees.length) {
        // Refus, jamais d'allègement silencieux : le client a choisi ces
        // options, il ne doit pas en découvrir l'absence sur place.
        return res.status(400).json({
          message: `Ce partenaire ne propose pas : ${refusees.join(", ")}. Retirez cette option pour continuer.`,
          code: "OPTION_NON_PROPOSEE",
          options: refusees,
        });
      }
      montantOptions = montant;
      montantOptionsVitAuto = montantVitAuto;
    }

    // ── Frais de livraison — recalculé côté serveur, jamais accepté depuis le client ──
    let deliveryFee = 0;
    // Livraison au choix du loueur (2026-12-12) : annonce en retrait seul.
    if (type === "location" && location?.pickupMethod === "livraison" && vehicle?.livraisonActive === false) {
      return res.status(400).json({ code: "LIVRAISON_NON_PROPOSEE", message: "Ce loueur ne livre pas ce véhicule : choisissez le retrait en agence." });
    }
    if (type === "location" && location?.pickupMethod === "livraison") {
      const cLat = location?.pickupPosition?.lat;
      const cLng = location?.pickupPosition?.lng;
      // Point de départ : l'annonce, sinon l'agence du loueur (2026-12-16) —
      // même règle que l'aperçu GET /api/geo/delivery-fee.
      const depart = vehicle?.coordonnees?.lat != null && vehicle?.coordonnees?.lng != null
        ? vehicle.coordonnees
        : rentalPolicyBusiness?.coordonnees?.lat != null && rentalPolicyBusiness?.coordonnees?.lng != null
          ? rentalPolicyBusiness.coordonnees : null;
      if (cLat != null && cLng != null && depart) {
        // Barème du pays de l'ANNONCE (lot 3b-2) : frais dans sa devise, celle
        // de la réservation. Position du client en repli si le pays manque.
        const countryCode = vehicle.country || detectCountryFromCoords(cLat, cLng);
        const fee = await resolveDeliveryFee({
          clientLat: cLat, clientLng: cLng,
          vehicleLat: depart.lat, vehicleLng: depart.lng,
          countryCode, rentalPolicy: rentalPolicyBusiness?.rentalPolicy, vehicle,
        });
        if (fee?.horsZone) {
          return res.status(403).json({ code: "DELIVERY_OUT_OF_ZONE", message: "Votre adresse est au-delà de la zone de livraison de ce loueur : choisissez le retrait en agence." });
        }
        // resolveDeliveryFee renvoie un montant dans la devise LOCALE du pays
        // (barème deliveryBaseRate/deliveryRatePerKm de CountryConfig) : celle
        // de la réservation, pris tel quel. Seule une annonce pas encore
        // convertie (USD) passe encore par le taux du jour.
        if (fee?.fee != null) {
          deliveryFee = String(fee.currency || "").toUpperCase() === deviseResa
            ? Number(fee.fee) || 0
            : (await convertAmount(fee.fee, fee.currency, deviseResa)) ?? 0;
        }
        // Zone de livraison (Booking Engine — Éligibilité, 2026-09) — vérifiée
        // ici, une fois la distance connue, plutôt que de réordonner le reste
        // de la fonction. rentalPolicyBusiness est déjà chargé plus haut.
        const zoneCheck = evaluateEligibility({
          user: req.user, vehicle, rentalPolicy: rentalPolicyBusiness?.rentalPolicy,
          deliveryDistanceKm: fee?.distanceKm ?? null,
        });
        if (zoneCheck.reasons.includes("DELIVERY_OUT_OF_ZONE")) {
          const failure = ELIGIBILITY_MESSAGES.DELIVERY_OUT_OF_ZONE;
          return res.status(403).json({ message: failure.message, code: failure.code });
        }
      } else if (vehicle?.livraisonActive === true && Number(vehicle.livraisonForfait) > 0) {
        // Distance incalculable (annonce non géolocalisée, ou position du client
        // absente) : le forfait en ville du loueur s'applique, jamais une
        // livraison offerte par accident (2026-12-12).
        const devForfait = String(vehicle.prixDevise || deviseResa).toUpperCase();
        deliveryFee = devForfait === deviseResa
          ? Number(vehicle.livraisonForfait)
          : (await convertAmount(Number(vehicle.livraisonForfait), devForfait, deviseResa)) ?? 0;
      }
    }

    // ── Remise fidélité (voir awardLoyaltyPoints ci-dessus) ────────────────────
    // Le solde d'un client est plafonné à MAX_LOYALTY_BALANCE_POINTS
    // (100 USD de récompense au total) et se déduit en POURCENTAGE du montant
    // de base, réservation après réservation : ce qui n'est pas consommé reste
    // acquis pour les suivantes. Ce plafond par réservation est aussi ce qui
    // empêche une location de tomber à un montant quasi nul, dont dépendent la
    // commission et le reversement partenaire.
    //
    // Débit atomique conditionnel (jamais de solde négatif, même sous requêtes
    // concurrentes) — le montant réellement débité est celui qui compte, jamais
    // celui demandé par le client.
    let loyaltyDiscount = 0;
    // Valeur d'un point dans la devise de la réservation (grille du pays,
    // lot 3b-2) : aucune remise si la fidélité n'existe pas dans cette devise.
    const valeurUnPoint = await valeurPoint(deviseResa);
    if (type === "location" && req.user?._id && Number(req.body?.pointsToRedeem) > 0 && valeurUnPoint) {
      const requestedPoints = Math.floor(Number(req.body.pointsToRedeem));
      const maxDiscount     = montantBase * MAX_LOYALTY_DISCOUNT_RATE;
      const maxPointsByCap  = Math.floor(maxDiscount / valeurUnPoint);
      const pointsToTry     = Math.min(requestedPoints, maxPointsByCap);
      if (pointsToTry > 0) {
        const debited = await User.updateOne(
          { _id: req.user._id, loyaltyPoints: { $gte: pointsToTry } },
          { $inc: { loyaltyPoints: -pointsToTry } }
        );
        if (debited.modifiedCount > 0) {
          loyaltyPointsRedeemed = pointsToTry;
          loyaltyDiscount = arrondirLocal(pointsToTry * valeurUnPoint, deviseResa);
          const afterDebit = await User.findById(req.user._id).select("loyaltyPoints").lean();
          await LoyaltyTransaction.create({
            user: req.user._id, type: "debit", points: pointsToTry, reason: "booking_redeemed",
            balanceAfter: afterDebit?.loyaltyPoints ?? null,
          }).catch(nonBloquant("bookingController"));
        }
      }
    }

    if (type === "piece" && pieceData) {
      // Livraison + frais d'importation s'ajoutent au total ; la commission ne
      // porte que sur le prix de la pièce (montantBase) — les frais de
      // logistique reviennent intégralement au vendeur.
      deliveryFee = pieceData.delivery.fee;
      montantOptions = pieceData.importFees;
    }
    // Tous les montants sont dans `deviseResa` (lot 3b-2) : additionnés tels
    // quels, arrondis à l'unité de cette devise (dirham, franc CFA, centime).
    const montantTotal    = Math.max(arrondirLocal(montantBase + montantOptions + deliveryFee - loyaltyDiscount, deviseResa), 0);
    const commissionRate  = await resolveCommissionRate(type === "piece" ? cleCommission({ type, piece: pieceData }) : type, ownerId);
    const assietteRegle    = type === "piece" ? null : ASSIETTE_REGLE;
    const commissionAmount = arrondirLocal(assietteCommission({
      type, montantBase, montantOptions, montantOptionsVitAuto, assietteRegle, location: { deliveryFee },
    }, montantTotal) * commissionRate, deviseResa);
    const fraisService  = await computeServiceFee(montantTotal, deviseResa);
    // Frais de service client : ligne à la charge du CLIENT, en plus du prix
    // (décision Q7 du 2026-11-28) — jamais retirés de la part du partenaire.
    const partnerPayout   = Math.max(arrondirLocal(montantTotal - commissionAmount, deviseResa), 0);

    const reference = await generateReference(type);

    // Récupérer le statut KYC réel + snapshot complet du client
    let clientKycStatus  = null;
    let clientKycScore   = 0;
    let clientKycSnapshot = null;
    if (req.user?._id) {
      const clientUser = await User.findById(req.user._id)
        .select("kycStatus kycScore kycOcrData kycFaceMatchScore identity driverLicenseOcr")
        .lean();
      if (clientUser) {
        clientKycStatus = clientUser.kycStatus || null;
        clientKycScore  = clientUser.kycScore  || 0;
        clientKycSnapshot = {
          idType:            clientUser.identity?.type           || docsResult.uploaded?.idType || clientInfo?.idType   || null,
          idNumber:          clientUser.identity?.number         || clientInfo?.idNumber || null,
          frontImage:        clientUser.identity?.frontImage     || docsResult.uploaded?.idFrontImage || null,
          backImage:         clientUser.identity?.backImage      || docsResult.uploaded?.idBackImage  || null,
          selfie:            clientUser.identity?.selfie         || null,
          licenseFrontImage: clientUser.driverLicenseOcr?.frontImage  || docsResult.uploaded?.licenseFrontImage || null,
          licenseBackImage:  clientUser.driverLicenseOcr?.backImage   || docsResult.uploaded?.licenseBackImage  || null,
          licenseNumber:     clientUser.driverLicenseOcr?.licenseNumber || null,
          licenseExpiry:     clientUser.driverLicenseOcr?.expiryDate   || null,
          licenseCategories: clientUser.driverLicenseOcr?.categories   || null,
          ocrData:           clientUser.kycOcrData        || null,
          faceMatchScore:    null, // plus d'analyse du visage (CNDP, 2026-10-09)
          kycStatus:         clientKycStatus,
          kycScore:          clientKycScore,
          snapshotAt:        new Date(),
        };
      } else if (docsResult.uploaded?.idFrontImage || docsResult.uploaded?.licenseFrontImage) {
        // Réservation invité — jamais atteint en production (route authenticate),
        // filet défensif pour ne pas perdre un document fourni sans req.user.
        clientKycSnapshot = {
          idType: docsResult.uploaded.idType || clientInfo?.idType || null,
          idNumber: clientInfo?.idNumber || null,
          frontImage: docsResult.uploaded.idFrontImage,
          backImage:  docsResult.uploaded.idBackImage,
          licenseFrontImage: docsResult.uploaded.licenseFrontImage,
          licenseBackImage:  docsResult.uploaded.licenseBackImage,
          snapshotAt: new Date(),
        };
      }
    }

    const bookingData = {
      type,
      reference,
      // Transmission DIRECTE au partenaire (règle de l'exploitant) : juste
      // après la création, le SYSTÈME approuve la réservation et la notifie
      // au partenaire, sans attente d'un administrateur (« transmission
      // directe » plus bas). `fastTrack` = réservation instantanée d'un
      // partenaire vérifié : cette approbation la confirme d'office.
      // (Remplace la description de l'ancienne validation admin obligatoire
      // de l'audit 2026-08, levée depuis — 26/12/2026.)
      adminValidation: { fastTrack: instantConfirm },
      clientInfo: encryptClientInfo({
        ...clientInfo,
        kycStatus:  clientKycStatus,
        kycScore:   clientKycScore,
      }),
      client:   req.user?._id || null,
      vehicle:  vehicle?._id  || null,
      driver:   driver?._id   || null,
      activity: activityObj?._id || null,
      part:     partObj?._id || null,
      piece:    type === "piece" ? pieceData : undefined,
      // deliveryFee toujours écrasé par la valeur calculée serveur ci-dessus, jamais celle du client
      location: type === "location" && location ? { ...location, deliveryFee } : (type === "location" ? location : undefined),
      // Suivi de livraison (Booking Engine, 2026-09) — voir Booking.js. Démarre
      // à "requested" dès la création si le client a choisi la livraison ;
      // confirmé automatiquement à l'acceptation partenaire (voir
      // bookingActionService.acceptBooking).
      delivery: (type === "location" && location?.pickupMethod === "livraison")
        ? { status: "requested", requestedDateTime: location?.startDate ? new Date(location.startDate) : null }
        : undefined,
      // preferredDate/dateFin toujours écrasés par les valeurs calculées serveur
      // ci-dessus (combinaison date+heure normalisée, dateFin de conflit),
      // jamais celles envoyées brutes par le client.
      essai:    type === "essai"    ? { ...essai, preferredDate: essaiPreferredDate, dateFin: essaiDateFinComputed } : undefined,
      // dateFin toujours écrasé par la valeur calculée serveur ci-dessus, jamais celle du client
      chauffeur: type === "chauffeur" ? { ...chauffeur, dateFin: chauffeurDateFin } : undefined,
      // date/dateFin/participants toujours écrasés par les valeurs calculées
      // serveur ci-dessus, jamais celles envoyées brutes par le client.
      activite: type === "activite" ? {
        ...activite,
        date: activityDateStart, dateFin: activityDateFin,
        participants: activityParticipants, essai: activityIsEssai,
        weatherAcknowledged: !!activite?.weatherAcknowledged,
        ageConfirme: !!activite?.ageConfirme,
      } : undefined,
      leasing:  type === "leasing"  ? leasingFige : undefined,
      // Modalités de paiement figées (lot 2, 2026-11-28) : présentées au client
      // avant confirmation, jamais recalculées.
      modalitesPaiement: await modalitesPourReservation({ type, annonce: vehicle || driver || activityObj || partObj, ownerId, montantTotal, piece: pieceData, devise: deviseResa }),
      montantBase,
      montantOptions,
      montantOptionsVitAuto,
      assietteRegle,
      montantTotal,
      loyaltyPointsRedeemed,
      loyaltyDiscount,
      cautionAmount,
      devise: deviseResa, // devise de l'annonce (lot 3b-2)
      commissionRate,
      commissionAmount,
      commissionFigee: true,
      grilleVersion: await versionGrilleCourante(),
      fraisService,
      partnerPayout,
      clientVerification: {
        idType:     clientInfo?.idType || null,
        idNumber:   clientInfo?.idNumber || null,
        isVerified: clientKycStatus === "VERIFIE",
        verifiedAt: clientKycStatus === "VERIFIE" ? new Date() : null,
      },
      clientKycSnapshot: clientKycSnapshot || undefined,
    };

    // ── Création (atomique si location avec dates, pour empêcher un double
    // booking en cas de deux requêtes concurrentes sur le même véhicule/dates —
    // le contrôle plus haut est un simple "fail fast", pas une garantie) ───────
    let booking;
    const activeStatuses = ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"];
    if (type === "location" && vehicle && location?.startDate && location?.endDate) {
      const startDate = new Date(location.startDate);
      const endDate   = new Date(location.endDate);
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const conflict = await Booking.findOne({
            vehicle: vehicleId,
            status:  { $in: activeStatuses },
            "location.startDate": { $lt: endDate },
            "location.endDate":   { $gt: startDate },
          }).session(session);
          if (conflict) {
            throw Object.assign(new Error("VEHICLE_CONFLICT"), { conflict });
          }
          const [created] = await Booking.create([bookingData], { session });
          booking = created;
        });
      } catch (txErr) {
        if (txErr.conflict) {
          return res.status(409).json({
            message: "Ce véhicule est déjà réservé sur ces dates.",
            conflict: { startDate: txErr.conflict.location.startDate, endDate: txErr.conflict.location.endDate },
          });
        }
        throw txErr;
      } finally {
        await session.endSession();
      }
    } else if (type === "essai" && vehicle && essaiPreferredDate && essaiDateFinComputed) {
      // Même garantie que "location" ci-dessus — la pré-vérification plus haut
      // (lignes ~296-307) n'était qu'un fail-fast, jamais une garantie contre
      // deux essais concurrents créés au même instant (bug réel trouvé en audit).
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const conflict = await Booking.findOne({
            vehicle: vehicleId,
            status:  { $in: activeStatuses },
            "essai.preferredDate": { $lt: essaiDateFinComputed },
            "essai.dateFin":       { $gt: essaiPreferredDate },
          }).session(session);
          if (conflict) {
            throw Object.assign(new Error("ESSAI_CONFLICT"), { conflict });
          }
          const [created] = await Booking.create([bookingData], { session });
          booking = created;
        });
      } catch (txErr) {
        if (txErr.conflict) {
          return res.status(409).json({
            message: "Un essai est déjà prévu sur ce véhicule à ce créneau.",
            conflict: { preferredDate: txErr.conflict.essai.preferredDate, dateFin: txErr.conflict.essai.dateFin },
          });
        }
        throw txErr;
      } finally {
        await session.endSession();
      }
    } else if (type === "chauffeur" && driver && chauffeurDateStart && chauffeurDateFin) {
      // Idem — la pré-vérification plus haut (lignes ~339-350) n'empêchait pas
      // deux missions concurrentes créées au même instant sur le même chauffeur.
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const conflict = await Booking.findOne({
            driver:  driverId,
            status:  { $in: activeStatuses },
            "chauffeur.date":    { $lt: chauffeurDateFin },
            "chauffeur.dateFin": { $gt: chauffeurDateStart },
          }).session(session);
          if (conflict) {
            throw Object.assign(new Error("DRIVER_CONFLICT"), { conflict });
          }
          const [created] = await Booking.create([bookingData], { session });
          booking = created;
        });
      } catch (txErr) {
        if (txErr.conflict) {
          return res.status(409).json({
            message: "Ce chauffeur est déjà réservé sur ce créneau.",
            conflict: { date: txErr.conflict.chauffeur.date, dateFin: txErr.conflict.chauffeur.dateFin },
          });
        }
        throw txErr;
      } finally {
        await session.endSession();
      }
    } else if (type === "activite" && activityObj && activityDateStart && activityDateFin) {
      // Même garantie que "chauffeur" ci-dessus — la pré-vérification plus
      // haut n'empêchait pas deux réservations concurrentes créées au même
      // instant de dépasser ensemble la capacité du créneau.
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const overlapping = await Booking.find({
            activity: activityId,
            status:   { $in: activeStatuses },
            "activite.date":    { $lt: activityDateFin },
            "activite.dateFin": { $gt: activityDateStart },
          }).select("activite.participants").session(session);
          const alreadyBooked = overlapping.reduce((sum, b) => sum + (b.activite?.participants || 1), 0);
          if (alreadyBooked + activityParticipants > activityObj.capacity) {
            throw Object.assign(new Error("ACTIVITY_CAPACITY"), {});
          }
          const [created] = await Booking.create([bookingData], { session });
          booking = created;
        });
      } catch (txErr) {
        if (txErr.message === "ACTIVITY_CAPACITY") {
          return res.status(409).json({ message: "Capacité insuffisante sur ce créneau pour ce nombre de participants." });
        }
        throw txErr;
      } finally {
        await session.endSession();
      }
    } else if (type === "piece" && partObj) {
      // Stock réservé AVANT la création (décrément conditionnel atomique) ;
      // restitué si l'insertion échoue.
      const reservation = await reserverStockPiece(partObj._id, pieceData.quantity);
      if (!reservation.ok) {
        return res.status(409).json({
          message: reservation.reason === "stock" ? `Stock insuffisant : ${reservation.stock} disponible(s).` : "Pièce indisponible.",
          code: "PART_STOCK", stock: reservation.stock ?? 0,
        });
      }
      bookingData.piece.stockReserved = reservation.tracked;
      try {
        booking = await Booking.create(bookingData);
      } catch (createErr) {
        if (reservation.tracked) await SparePart.updateOne({ _id: partObj._id }, { $inc: { stock: pieceData.quantity } }).catch(nonBloquant("bookingController"));
        throw createErr;
      }
    } else {
      booking = await Booking.create(bookingData);
    }

    // Contrôle VIT AUTO : le client est rattaché 12 mois au partenaire qu'il a
    // connu par la plateforme (preuve en cas de transaction hors plateforme).
    attribuerClient({ client: booking.client, _id: booking._id, vehicle: vehicle || null, driver: driver || null, activity: activityObj || null, part: partObj || null })
      .catch(nonBloquant("bookingController"));

    // ── Paiement en ligne optionnel ────────────────────────────────────────────
    // Aucun prestataire de paiement réel n'est branché (pas de vérification de
    // webhook signé) : on enregistre la demande en "pending" au lieu de confirmer
    // automatiquement — même traitement que paymentController.createPayment.
    // Décision produit (2026-09) : la location passe exclusivement en espèces
    // en attendant la configuration des vraies clés de paiement — filet de
    // sécurité serveur, indépendant de ce qu'envoie le frontend (Booking.jsx
    // ne propose déjà plus que "cash" pour ce type, mais on ne fait jamais
    // confiance au client pour une règle métier).
    const VALID_PAY_METHODS = ["card", "orange_money", "wave", "mtn", "moov", "paypal", "applepay", "virement", "test"];
    // Périmètre défini dans constants/paiement.js — il couvrait la seule
    // location, et les activités de loisir passaient à travers : un client
    // pouvait déclarer un paiement par carte sur une sortie en quad, sans
    // qu'aucun prestataire ne le vérifie.
    // Essai (gratuit) et leasing/crédit (apport et mensualités réglés au
    // partenaire ou à l'organisme de financement, référentiel financier v1.0
    // Q6) : aucun paiement n'est jamais enregistré ici, quoi qu'envoie le client.
    const payMethod = (especesUniquement(type) || ["essai", "leasing"].includes(type)) ? null : paymentData?.method;
    if (payMethod && payMethod !== "cash" && VALID_PAY_METHODS.includes(payMethod)) {
      try {
        const paiement = await Payment.create({
          booking: booking._id,
          amount:  montantTotal,
          devise:  deviseResa,
          method:  payMethod,
          status:  "pending",
          paymentDetails: {
            // Le client ne transmet que les 4 derniers chiffres (troncature faite
            // dans le navigateur) — voir Booking.jsx.
            cardLast4:    paymentData.cardLast4?.slice(-4) || null,
            cardHolder:   paymentData.cardHolder || null,
            mobileNumber: paymentData.mobileNumber
              ? paymentData.mobileNumber.replace(/\d(?=\d{2})/g, "*") // masquer sauf 2 derniers chiffres
              : null,
            provider:     payMethod,
          },
        });
        booking.payment = paiement._id;
        await booking.save();
      } catch (payErr) {
        logger.error("createBooking — payment creation failed (non-bloquant):", payErr.message);
        // Le booking reste en "pending" — le partenaire devra confirmer manuellement
      }
    }

    // ── Notifications + Email + SMS → Queue BullMQ (non-bloquant) ───────────────
    // Bug réel corrigé (audit) : pour type "chauffeur", `vehicle` reste null
    // (seul `driver` est peuplé) — la notification interne partenaire mise en
    // queue BullMQ (queue/index.js bookingCreated, branche vehicle?.owner._id)
    // et le nom affiché dans l'email de confirmation client (vehicleTitle)
    // sautaient silencieusement. Le seul filet de sécurité restant était
    // l'appel direct notify() ci-dessous, dont les erreurs sont avalées
    // (.catch(nonBloquant("bookingController"))) sans retry BullMQ, contrairement aux autres types de
    // booking. On construit un objet "vehicle"-compatible à partir du
    // chauffeur pour réutiliser exactement le même chemin que les autres types.
    const vehicleOrDriverForDispatch = vehicle
      ? { _id: vehicle._id, title: vehicle.title, owner: { _id: ownerId } }
      : driver
        ? { _id: driver._id, title: driver.title || `${driver.firstName} ${driver.lastName}`, owner: { _id: ownerId } }
        : activityObj
          ? { _id: activityObj._id, title: activityObj.title, owner: { _id: ownerId } }
          : partObj
            ? { _id: partObj._id, title: partObj.title, owner: { _id: ownerId } }
            : null;
    dispatch.bookingCreated(
      { _id: booking._id, reference, type, montantTotal, devise: deviseResa, location, status: booking.status },
      req.user ? { _id: req.user._id, email: req.user.email, phone: req.user.phone, firstName: req.user.firstName } : null,
      vehicleOrDriverForDispatch
    ).catch((e) => logger.error("dispatch.bookingCreated:", { error: e.message }));

    // Transmission DIRECTE au partenaire, pour TOUS les services (décision de
    // l'exploitant, 2026-09-14 : « location et activités comme tous les autres
    // services doivent être directs chez le partenaire, sans validation
    // obligatoire admin »). La gate admin de l'audit 2026-08 est levée : le
    // partenaire reçoit la demande à l'instant et l'accepte ou la refuse
    // (délai de réponse et rappels inchangés, voir partnerResponseReminders).
    // Même chemin que l'ancienne approbation admin, pour que notification,
    // WhatsApp, reçu (fastTrack → confirmed) et partnerNotifiedAt restent
    // uniques. Le score de fraude (queue AI) devient purement informatif.
    const direct = await invokeController(adminValidateBooking, {
      params: { id: booking._id.toString() }, body: { decision: "approved" },
      user: { role: "system" }, source: "SYSTEM",
    });
    if (direct.statusCode >= 400) {
      // Filet : une erreur dans la chaîne d'approbation (notification, WhatsApp,
      // reçu) ne doit jamais laisser la demande invisible du partenaire —
      // getPartnerBookings ne montre que les commandes approuvées.
      logger.error("transmission directe au partenaire refusée — filet appliqué", { reference, type, message: direct.body?.message });
      await Booking.updateOne({ _id: booking._id, "adminValidation.status": "pending" }, { $set: {
        "adminValidation.status": "approved", "adminValidation.validatedByType": "SYSTEM", "adminValidation.validatedAt": new Date(), partnerNotifiedAt: new Date(),
      } }).catch(nonBloquant("bookingController"));
      booking.adminValidation.status = "approved";
      if (ownerId) notify(ownerId, "booking_admin_approved", "📋 Nouvelle commande transmise",
        `${clientInfo.firstName} ${clientInfo.lastName} — ${type} ${reference}, à traiter.`, "/vendor/dashboard").catch(nonBloquant("bookingController"));
    } else {
      booking.adminValidation.status = "approved";
      if (direct.body?.booking?.status) booking.status = direct.body.booking.status;
    }

    // 1ère réservation de ce client (tous types confondus) — signalée
    // directement dans la réponse plutôt que via une notification/socket :
    // l'utilisateur est déjà sur l'écran de confirmation au moment exact où
    // ça se produit, pas besoin d'un aller-retour supplémentaire pour
    // déclencher l'animation de félicitations côté front (voir BookingSuccess.jsx).
    let isFirstBooking = false;
    if (req.user?._id) {
      const priorCount = await Booking.countDocuments({ client: req.user._id, _id: { $ne: booking._id } });
      isFirstBooking = priorCount === 0;
    }

    res.status(201).json({ booking, isFirstBooking });
  } catch (err) {
    logger.error("createBooking:", err);
    // Filet de sécurité fidélité : les points sont débités AVANT la création
    // du Booking (voir plus haut) pour rester dans le même flux synchrone que
    // le calcul de montantTotal — si la création échoue après ce débit
    // (erreur inattendue plus bas), les points sont recrédités plutôt que
    // perdus silencieusement.
    if (typeof loyaltyPointsRedeemed === "number" && loyaltyPointsRedeemed > 0 && req.user?._id) {
      await User.updateOne({ _id: req.user._id }, { $inc: { loyaltyPoints: loyaltyPointsRedeemed } }).catch(nonBloquant("bookingController"));
      await LoyaltyTransaction.create({
        user: req.user._id, type: "rollback", points: loyaltyPointsRedeemed, reason: "booking_creation_failed",
      }).catch(nonBloquant("bookingController"));
    }
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 1b. RÉSERVATION MULTIPLE (PANIER) — POST /bookings/batch
// ═══════════════════════════════════════════════════════════════════════════════
// Permet de réserver plusieurs véhicules en une seule action (retrait uniquement,
// sans options ni financement — un client qui a besoin de ces réglages fins
// repasse par le parcours détaillé /booking/:id véhicule par véhicule).
// Traitement "au mieux" : chaque véhicule est indépendant, un conflit sur l'un
// ne doit jamais annuler les autres. Authentification requise (pas de panier
// invité) : simplifie clientInfo et évite la confusion "j'ai un compte mais
// j'ai réservé en invité par erreur" sur un panier à plusieurs véhicules.
const MAX_BATCH_ITEMS = 8;

export const createBookingsBatch = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ message: "Le panier est vide." });
    }
    if (items.length > MAX_BATCH_ITEMS) {
      return res.status(400).json({ message: `Maximum ${MAX_BATCH_ITEMS} véhicules par panier.` });
    }
    const passportNumber = req.body?.passportNumber;

    // ── Vérification client — Niveau 1 (Booking Engine, 2026-09) ────────────────
    // Voir createBooking pour le même correctif et la même justification.
    // Règle commune à toutes les transactions (middleware/auth.js, lot B).
    if (!contactVerifie(req.user)) return refusContactNonVerifie(res);

    // ── Documents liés à la réservation (restructuration 2026-09) ────────────
    // Un seul document pour tout le panier (même client, plusieurs véhicules)
    // — voir createBooking pour la même logique côté réservation simple.
    const docsResult = await processBookingDocuments(req.body?.documents);
    if (docsResult.error) {
      return res.status(400).json({ message: docsResult.error, code: "INVALID_DOCUMENT" });
    }

    const clientInfo = {
      firstName: req.user.firstName,
      lastName:  req.user.lastName,
      email:     req.user.email,
      phone:     req.user.phone || null,
      passportNumber,
    };

    // Snapshot KYC récupéré une seule fois (identique pour tous les véhicules
    // du panier), même logique que createBooking ci-dessus.
    const clientUser = await User.findById(req.user._id)
      .select("kycStatus kycScore kycOcrData kycFaceMatchScore identity driverLicenseOcr")
      .lean();
    const clientKycStatus = clientUser?.kycStatus || null;
    const clientKycScore  = clientUser?.kycScore  || 0;
    const clientKycSnapshot = clientUser ? {
      idType:            clientUser.identity?.type           || docsResult.uploaded?.idType || null,
      idNumber:          clientUser.identity?.number         || null,
      frontImage:        clientUser.identity?.frontImage     || docsResult.uploaded?.idFrontImage || null,
      backImage:         clientUser.identity?.backImage      || docsResult.uploaded?.idBackImage  || null,
      selfie:            clientUser.identity?.selfie         || null,
      licenseFrontImage: clientUser.driverLicenseOcr?.frontImage  || docsResult.uploaded?.licenseFrontImage || null,
      licenseBackImage:  clientUser.driverLicenseOcr?.backImage   || docsResult.uploaded?.licenseBackImage  || null,
      licenseNumber:     clientUser.driverLicenseOcr?.licenseNumber || null,
      licenseExpiry:     clientUser.driverLicenseOcr?.expiryDate   || null,
      licenseCategories: clientUser.driverLicenseOcr?.categories   || null,
      ocrData:           clientUser.kycOcrData        || null,
      faceMatchScore:    null, // plus d'analyse du visage (CNDP, 2026-10-09)
      kycStatus:         clientKycStatus,
      kycScore:          clientKycScore,
      snapshotAt:        new Date(),
    } : undefined;

    const activeStatuses = ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"];
    const results = [];

    for (const item of items) {
      const { vehicleId, startDate: startRaw, endDate: endRaw } = item || {};
      try {
        if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
          results.push({ vehicleId, ok: false, message: "Véhicule invalide." });
          continue;
        }
        const vehicle = await Vehicle.findById(vehicleId);
        if (!vehicle) {
          results.push({ vehicleId, ok: false, message: "Véhicule introuvable." });
          continue;
        }
        if (vehicle.demo) {
          results.push({ vehicleId, ok: false, message: REFUS_DEMO.message });
          continue;
        }
        // Éligibilité (Booking Engine — Éligibilité, 2026-09) — voir createBooking.
        const batchRentalPolicy = vehicle.business
          ? await PartnerBusiness.findById(vehicle.business).select("rentalPolicy").lean()
          : null;
        const batchEligibility = evaluateEligibility({
          user: req.user, vehicle, rentalPolicy: batchRentalPolicy?.rentalPolicy,
          bookingType: "location", providedDocuments: docsResult.providedDocuments,
        });
        if (!batchEligibility.eligible) {
          const failure = ELIGIBILITY_MESSAGES[batchEligibility.reasons[0]];
          results.push({ vehicleId, ok: false, message: failure.message, code: failure.code });
          continue;
        }
        if (vehicle.type !== "location") {
          results.push({ vehicleId, ok: false, message: "Ce véhicule n'est pas disponible à la location." });
          continue;
        }
        if (vehicle.status !== "approved") {
          results.push({ vehicleId, ok: false, message: "Véhicule non disponible.", title: vehicle.title });
          continue;
        }
        if (!vehicle.available) {
          results.push({ vehicleId, ok: false, message: "Véhicule non disponible.", title: vehicle.title });
          continue;
        }

        const startDate = new Date(startRaw);
        const endDate   = new Date(endRaw);
        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate <= startDate) {
          results.push({ vehicleId, ok: false, message: "Dates invalides.", title: vehicle.title });
          continue;
        }
        if (startDate < new Date()) {
          results.push({ vehicleId, ok: false, message: "La date de début ne peut pas être dans le passé.", title: vehicle.title });
          continue;
        }

        const days = Math.max(1, Math.round((endDate - startDate) / 86400000));
        const minDays = vehicle.dureeMinLocation || 1;
        if (days < minDays) {
          results.push({ vehicleId, ok: false, message: `Ce véhicule nécessite une location d'au moins ${minDays} jour(s).`, title: vehicle.title });
          continue;
        }
        // Devise de l'annonce, montants tels quels (lot 3b-2 — zéro conversion).
        const deviseResa   = deviseDesPrix(vehicle);
        const montantBase  = arrondirLocal(computeLocationTotal(vehicle, startDate, days), deviseResa);
        const montantTotal = montantBase;
        const commissionRate   = await resolveCommissionRate("location", vehicle.owner);
        const commissionAmount = arrondirLocal(montantTotal * commissionRate, deviseResa);
        const fraisService   = await computeServiceFee(montantTotal, deviseResa);
        const partnerPayout    = Math.max(arrondirLocal(montantTotal - commissionAmount, deviseResa), 0); // frais de service à la charge du client (Q7)
        const reference = await generateReference("location");

        const bookingData = {
          type: "location",
          reference,
          clientInfo: encryptClientInfo({ ...clientInfo, kycStatus: clientKycStatus, kycScore: clientKycScore }),
          client:  req.user._id,
          vehicle: vehicle._id,
          location: { startDate, endDate, days, pickupMethod: "retrait", deliveryFee: 0 },
          // Panier : retrait sans option ni livraison — l'assiette vaut le
          // total, mais la règle est posée pour que les recalculs la suivent.
          montantBase, montantOptions: 0, montantOptionsVitAuto: 0, assietteRegle: ASSIETTE_REGLE, montantTotal,
          cautionAmount: Number(vehicle.caution) || 0,
          devise: deviseResa,
          commissionRate, commissionAmount, commissionFigee: true, grilleVersion: await versionGrilleCourante(), fraisService, partnerPayout,
          modalitesPaiement: await modalitesPourReservation({ type: "location", annonce: vehicle, ownerId: vehicle.owner, montantTotal, devise: deviseResa }),
          clientVerification: {
            idType: clientKycSnapshot?.idType || null,
            idNumber: clientKycSnapshot?.idNumber || null,
            isVerified: clientKycStatus === "VERIFIE",
            verifiedAt: clientKycStatus === "VERIFIE" ? new Date() : null,
          },
          clientKycSnapshot,
        };

        // Même garantie transactionnelle que createBooking (fenêtre de course
        // entre la pré-vérification et l'écriture) — un véhicule du panier ne
        // doit jamais être double-réservé.
        let booking;
        const session = await mongoose.startSession();
        try {
          await session.withTransaction(async () => {
            const conflict = await Booking.findOne({
              vehicle: vehicle._id,
              status:  { $in: activeStatuses },
              "location.startDate": { $lt: endDate },
              "location.endDate":   { $gt: startDate },
            }).session(session);
            if (conflict) throw Object.assign(new Error("VEHICLE_CONFLICT"), { conflict });
            const [created] = await Booking.create([bookingData], { session });
            booking = created;
          });
        } catch (txErr) {
          if (txErr.conflict) {
            results.push({ vehicleId, ok: false, message: "Ce véhicule est déjà réservé sur ces dates.", title: vehicle.title });
            continue;
          }
          throw txErr;
        } finally {
          await session.endSession();
        }

        syncVehicleAvailability(vehicle._id).catch(nonBloquant("bookingController"));
        // Transmission DIRECTE au partenaire — même règle et même chemin que
        // createBooking (règle de l'exploitant du 2026-09-14). Le panier était
        // resté sur l'ancienne validation admin obligatoire : chaque location
        // multi-véhicules restait invisible du partenaire (getPartnerBookings ne
        // montre que les commandes approuvées) jusqu'à une action de l'admin
        // que plus personne n'attendait (audit du 2026-10-05).
        const direct = await invokeController(adminValidateBooking, {
          params: { id: booking._id.toString() }, body: { decision: "approved" },
          user: { role: "system" }, source: "SYSTEM",
        });
        if (direct.statusCode >= 400) {
          logger.error("transmission directe au partenaire refusée (panier) — filet appliqué", { reference, message: direct.body?.message });
          await Booking.updateOne({ _id: booking._id, "adminValidation.status": "pending" }, { $set: {
            "adminValidation.status": "approved", "adminValidation.validatedByType": "SYSTEM", "adminValidation.validatedAt": new Date(), partnerNotifiedAt: new Date(),
          } }).catch(nonBloquant("bookingController"));
          notify(vehicle.owner, "booking_admin_approved", "📋 Nouvelle commande transmise",
            `${clientInfo.firstName} ${clientInfo.lastName} — location ${reference}, à traiter.`, "/vendor/dashboard").catch(nonBloquant("bookingController"));
        } else if (direct.body?.booking?.status) {
          booking.status = direct.body.booking.status;
        }
        booking.adminValidation.status = "approved";
        dispatch.bookingCreated(
          { _id: booking._id, reference, type: "location", montantTotal, location: bookingData.location, status: booking.status },
          { _id: req.user._id, email: req.user.email, phone: req.user.phone, firstName: req.user.firstName },
          { _id: vehicle._id, title: vehicle.title, owner: { _id: vehicle.owner } }
        ).catch((e) => logger.error("dispatch.bookingCreated (batch):", { error: e.message }));

        results.push({ vehicleId, ok: true, booking, title: vehicle.title });
      } catch (itemErr) {
        logger.error("createBookingsBatch (item):", itemErr);
        results.push({ vehicleId, ok: false, message: "Erreur lors de la réservation de ce véhicule." });
      }
    }

    const createdCount = results.filter((r) => r.ok).length;
    res.status(201).json({ results, createdCount, failedCount: results.length - createdCount });
  } catch (err) {
    logger.error("createBookingsBatch:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 2. MES COMMANDES (CLIENT)
// ═══════════════════════════════════════════════════════════════════════════════
export const getMyBookings = async (req, res) => {
  try {
    const { page = 1, limit = 30 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
    const safePage  = Math.max(Number(page) || 1, 1);

    const filter = {
      $or: [
        { client: req.user._id },
        // Réservations invité rattachées par e-mail : seulement si l'adresse a
        // été VÉRIFIÉE. Sans ce contrôle, créer un compte avec l'adresse d'un
        // tiers — sans la confirmer — listait ses réservations, avec ses
        // coordonnées complètes et le contact du partenaire.
        ...(req.user.emailVerified === true ? [{ client: null, "clientInfo.email": req.user.email }] : []),
      ],
    };

    const [bookings, total] = await Promise.all([
      Booking.find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .populate("vehicle", "title marque modele pricePerDay ville contactTel contactNom owner country prixDevise")
        .populate("driver",  "firstName lastName profilePhoto tarif zone phone owner country")
        .populate("activity", "title activityType price priceUnit owner country ville")
        .populate("part", "title category price saleMode owner country ville")
        .populate("payment", "method status amount devise")
        .lean(),
      Booking.countDocuments(filter),
    ]);

    res.json({ bookings: bookings.map((b) => masquerContactsReservation(decryptClientInfo(b), "client")), total, pages: Math.ceil(total / safeLimit), page: safePage });
  } catch (err) {
    logger.error("getMyBookings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 3. COMMANDES REÇUES (PARTENAIRE)
// ═══════════════════════════════════════════════════════════════════════════════
export const getPartnerBookings = async (req, res) => {
  try {
    const { page = 1, limit = 30, businessId } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
    const safePage  = Math.max(Number(page) || 1, 1);

    // Segmentation par entité (PartnerBusiness) — un partenaire à plusieurs
    // entités filtre ses commandes par entité via la même jointure
    // Vehicle.business/Driver.business que dans pmsController.getPartnerBookings
    // (Booking lui-même ne porte pas cette info, une commande n'appartenant
    // qu'à un seul véhicule/chauffeur qui, lui, appartient à une entité).
    const vehicleFilter  = { owner: req.user._id };
    const driverFilter   = { owner: req.user._id };
    const activityFilter = { owner: req.user._id };
    if (businessId && mongoose.Types.ObjectId.isValid(businessId)) {
      vehicleFilter.business  = businessId;
      driverFilter.business   = businessId;
      activityFilter.business = businessId;
    }
    const [myVehicles, myDrivers, myActivities, myParts] = await Promise.all([
      Vehicle.find(vehicleFilter).limit(0).select("_id"),
      Driver.find(driverFilter).limit(0).select("_id"),
      Activity.find(activityFilter).limit(0).select("_id"),
      SparePart.find(activityFilter).limit(0).select("_id"),
    ]);
    const vehicleIds  = myVehicles.map((v) => v._id);
    const driverIds   = myDrivers.map((d) => d._id);
    const activityIds = myActivities.map((a) => a._id);
    const partIds     = myParts.map((p) => p._id);
    // Gate admin obligatoire (audit 2026-08) : un partenaire ne doit jamais
    // voir une demande (ni ses coordonnées client) tant qu'un admin ne l'a pas
    // explicitement approuvée — voir Booking.adminValidation, createBooking,
    // adminValidateBooking.
    const filter = {
      $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }, { activity: { $in: activityIds } }, { part: { $in: partIds } }],
      "adminValidation.status": "approved",
    };

    const [bookings, total] = await Promise.all([
      Booking.find(filter)
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .populate("vehicle", "title marque modele owner pricePerDay contactNom contactTel prixDevise")
        .populate("driver",  "firstName lastName owner tarif phone")
        .populate("activity", "title activityType owner price")
        .populate("part", "title category owner price")
        .populate("payment", "method status amount")
        // Données KYC limitées : le partenaire voit le statut et le score, pas les données biométriques brutes
        .populate("client",  "firstName lastName email phone kycStatus kycScore kycBadge emailVerified phoneVerified")
        .populate("contract", "reference status createdAt")
        .lean(),
      Booking.countDocuments(filter),
    ]);

    res.json({ bookings: bookings.map((b) => masquerContactsReservation(decryptClientInfo(b), "partenaire")), total, pages: Math.ceil(total / safeLimit), page: safePage });
  } catch (err) {
    logger.error("getPartnerBookings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 4. TOUTES LES COMMANDES (ADMIN)
// ═══════════════════════════════════════════════════════════════════════════════
export const getAllBookings = async (req, res) => {
  try {
    const {
      status, type, search,
      dateFrom, dateTo,
      page = 1, limit = 30,
      sortBy = "createdAt", sortDir = "desc",
    } = req.query;

    // Plafond relevé (bug réel trouvé en audit) : même angle mort que
    // getUsers — voir loadMoreBookings (AdminPanel.jsx).
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 1000);
    const ALLOWED_SORT = ["createdAt", "updatedAt", "montantTotal", "status", "reference"];
    const safeSortBy  = ALLOWED_SORT.includes(sortBy) ? sortBy : "createdAt";
    const safeSortDir = sortDir === "asc" ? 1 : -1;

    const filter = {};
    if (status)  filter.status = status.includes(",") ? { $in: status.split(",") } : status;
    if (type)    filter.type   = type;
    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo)   filter.createdAt.$lte = new Date(dateTo);
    }
    if (search) {
      const s = escapeRegex(String(search).slice(0, 100));
      filter.$or = [
        { reference: { $regex: s, $options: "i" } },
        { "clientInfo.firstName": { $regex: s, $options: "i" } },
        { "clientInfo.lastName":  { $regex: s, $options: "i" } },
        { "clientInfo.email":     { $regex: s, $options: "i" } },
        { "clientInfo.phone":     { $regex: s, $options: "i" } },
      ];
    }

    const sort = { [safeSortBy]: safeSortDir };
    const [bookings, total] = await Promise.all([
      Booking.find(filter)
        .sort(sort)
        .skip((Math.max(Number(page), 1) - 1) * safeLimit)
        .limit(safeLimit)
        .populate("client",  "firstName lastName email phone kycStatus kycScore")
        .populate("vehicle", "title marque modele owner ville")
        .populate("driver",  "firstName lastName owner")
        .populate("activity", "title activityType owner")
        .populate("part", "title category owner")
        .lean(),
      Booking.countDocuments(filter),
    ]);

    // Compteurs par statut pour affichage rapide — respecte le filtre de dates s'il est
    // posé (évite un $group sans $match, qui scanne toute la collection à chaque appel),
    // mais ignore volontairement le filtre "status" pour garder tous les compteurs visibles.
    const countsFilter = {};
    if (filter.createdAt) countsFilter.createdAt = filter.createdAt;
    const counts = await Booking.aggregate([
      ...(Object.keys(countsFilter).length ? [{ $match: countsFilter }] : []),
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const byStatus = Object.fromEntries(counts.map(c => [c._id, c.count]));

    res.json({ bookings: bookings.map(decryptClientInfo), total, pages: Math.ceil(total / safeLimit), page: Number(page), byStatus });
  } catch (err) {
    logger.error("getAllBookings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 5. WORKFLOW PARTENAIRE : ACCEPTER / REFUSER / SUIVI LIVRAISON
// ═══════════════════════════════════════════════════════════════════════════════
// ── Reçu tripartite (Contract) ────────────────────────────────────────────────
// Extrait de updateBookingStatus : le reçu n'était créé QUE par ce chemin, alors
// que deux autres passent une réservation en "confirmed" sans y passer —
// adminValidateBooking (réservation instantanée / fastTrack) et l'acceptation
// d'un créneau alternatif. Résultat : sur une réservation instantanée, client et
// partenaire cliquaient sur « Mon contrat » et lisaient « Contrat introuvable.
// Il sera disponible après acceptation par le partenaire » — alors que le
// partenaire avait bien accepté. Jamais bloquant : un échec ici ne doit pas
// empêcher la confirmation.
export async function ensureBookingContract(booking, vendorUser = null) {
  if (!booking || booking.contract) return null;
  try {
    const veh = booking.vehicle;
      const ci  = booking.clientInfo;
      // Montants figés dans la devise du pays de l'annonce, au taux du jour (utils/contratEnDeviseLocale.js).
      const enDH = await termesEnDeviseLocale({
          startDate:        booking.location?.startDate,
          endDate:          booking.location?.endDate,
          days:             booking.location?.days,
          pickupLocation:   booking.location?.pickupLocation,
          returnLocation:   booking.location?.returnLocation,
          // Tarif de l'annonce dans l'unité des autres termes : la devise de
          // la réservation (lot 3b-2), USD pour une ancienne réservation.
          dailyRate:     await tarifJourDansDevise(veh, booking.devise),
          caution:       booking.cautionAmount ?? 0,
          fraisService:    booking.fraisService ?? 0,
          options:       booking.montantOptions ?? 0,
          base:          booking.montantBase,
          total:         booking.montantTotal,
          commissionRate:   booking.commissionRate,
          commission:    booking.commissionAmount,
          partnerPayout: booking.partnerPayout,
          apportInitial:    booking.leasing?.apportInitial ?? 0,
          mensualite:       booking.leasing?.mensualite    ?? 0,
          dureeLeasing:     booking.leasing?.duree         ?? 0,
          tauxInteret:      booking.leasing?.tauxInteret   ?? 0,
          totalLeasing:     booking.leasing?.totalLeasing  ?? 0,
        }, { deviseCible: await deviseLocaleAnnonce(veh), deviseSource: booking.devise || "USD" });
      const contract = await Contract.create({
        booking: booking._id,
        type:    booking.type,
        client: {
          firstName: ci?.firstName,
          lastName:  ci?.lastName,
          email:     ci?.email,
          phone:     ci?.phone,
          idType:    booking.clientVerification?.idType,
          idNumber:  booking.clientVerification?.idNumber,
        },
        vendor: {
          name:  veh?.contactNom || vendorUser?.firstName || "",
          email: vendorUser?.email,
          phone: veh?.contactTel || "",
        },
        vehicle: {
          name:    veh ? [veh.title, veh.marque, veh.modele].filter(Boolean).join(" ") : "",
          brand:   veh?.marque,
          year:    veh?.annee,
          color:   veh?.couleur,
          mileage: veh?.kilometrage,
        },
        terms: enDH.terms,
        currency: enDH.currency,
        tauxChange: enDH.tauxChange,
        status: "sent",
      });
    booking.contract = contract._id;
    await booking.save();
    return contract;
  } catch (contractErr) {
    logger.error("Auto-contrat échoué (non bloquant) :", contractErr.message);
    return null;
  }
}

export const updateBookingStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, cancelReason, cancelReasonCode } = req.body;

    // Motif catégorisé obligatoire pour toute annulation initiée par un
    // partenaire (ou un admin, cette route sert aussi son panel) — le texte
    // libre `cancelReason` reste facultatif. Avant ce correctif, un partenaire
    // pouvait annuler n'importe quelle réservation sans laisser aucune trace
    // exploitable du motif.
    if (status === "cancelled" && !PARTNER_CANCEL_REASON_CODES.includes(cancelReasonCode)) {
      return res.status(400).json({
        message: "Veuillez sélectionner un motif d'annulation.",
        allowedReasonCodes: PARTNER_CANCEL_REASON_CODES,
      });
    }

    const validStatuses = [
      "pending", "confirmed", "preparing", "ready", "in_progress", "completed", "cancelled",
      "client_arrived", "client_absent",
      "transaction_concluded", "transaction_not_concluded",
      "waiting_client_validation", "disputed",
      // Missions chauffeur : ce statut est écrit par le client (markDriverArrived)
      // mais était absent d'ici ET de VALID_TRANSITIONS ci-dessous. Conséquences
      // réelles : le sélecteur d'étape de l'admin proposait "📍 Chauffeur arrivé"
      // et échouait TOUJOURS en 400 ; et une mission dont le client oublie de
      // confirmer la fin restait bloquée sans aucune action possible pour le
      // partenaire ni l'admin (seul adminForceComplete s'en sortait).
      "driver_arrived",
    ];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }

    // ── Machine à états : transitions autorisées ──────────────────────────────
    // Le parcours "preparing" → "ready" → "in_progress" n'est pas suivi à l'identique
    // par tous les services (VendorDashboard.jsx a un workflow dédié par sous-type) :
    //   - location à l'agence   : confirmed → ready → client_arrived  (ni préparation ni "en route")
    //   - location livraison    : confirmed → in_progress → client_arrived (pas d'étape "prêt")
    //   - essai / vente         : confirmed → in_progress        (pas de préparation)
    //   - chauffeur             : preparing → in_progress        (pas d'étape "ready")
    //   - leasing               : ready → client_arrived         (signature directe)
    // Chaque étape intermédiaire du pipeline générique est donc acceptée comme
    // saut en avant légitime, tant qu'on ne saute pas les étapes qui déclenchent
    // une action métier dédiée (transaction, validation, résolution de litige).
    //
    // "confirmed → ready" (simplification des parcours partenaire, 2026-09) :
    // le clic "Commencer la préparation" ne faisait que déplacer un statut sans
    // action métier — la location à l'agence passe donc directement d'acceptée
    // à "véhicule prêt". "preparing" reste une transition valide : les
    // réservations déjà à ce statut continuent d'avancer normalement, et les
    // parcours qui s'en servent réellement (chauffeur, leasing) sont inchangés.
    const VALID_TRANSITIONS = {
      pending:                    ["confirmed", "cancelled"],
      confirmed:                  ["preparing", "ready", "in_progress", "cancelled"],
      preparing:                  ["ready", "in_progress", "cancelled"],
      ready:                      ["in_progress", "client_arrived", "cancelled"],
      // "waiting_client_validation" depuis in_progress : pièce détachée
      // livrée, le client confirme la réception (validateTransaction).
      in_progress:                ["client_arrived", "client_absent", "driver_arrived", "waiting_client_validation", "cancelled"],
      // Sorties d'une mission chauffeur dont le client a confirmé l'arrivée :
      // le partenaire ou l'admin peuvent la clore même si le client ne le fait
      // jamais (completeMission reste la voie normale, côté client).
      driver_arrived:             ["completed", "cancelled"],
      client_arrived:             ["transaction_concluded", "transaction_not_concluded", "client_absent"],
      client_absent:              ["in_progress", "cancelled"],
      transaction_concluded:      ["waiting_client_validation", "cancelled"],
      transaction_not_concluded:  ["in_progress", "cancelled"],
      // « disputed » n'est plus une étape (2026-11-01) : une contestation laisse
      // la réservation ici et se tranche par resolveDispute.
      waiting_client_validation:  ["completed"],
      disputed:                   ["completed", "cancelled"],
      completed:                  [],  // terminal
      cancelled:                  [],  // terminal
    };

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande non trouvée dans la base de données." });
    }

    const booking = await Booking.findById(id)
      .populate("vehicle", "owner title marque modele contactNom contactTel pricePerDay prixDevise")
      .populate("driver",  "owner firstName lastName")
      .populate("activity", "owner title activityType price")
      .populate("part", "owner title category price");

    if (!booking) return res.status(404).json({ message: "Commande introuvable." });

    // Ownership robuste : vérifier que l'ID propriétaire est bien défini avant comparaison
    const vehicleOwnerId  = booking.vehicle?.owner?._id?.toString()  || booking.vehicle?.owner?.toString();
    const driverOwnerId   = booking.driver?.owner?._id?.toString()   || booking.driver?.owner?.toString();
    const activityOwnerId = booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString() || booking.part?.owner?._id?.toString() || booking.part?.owner?.toString();
    const partOwnerId     = booking.part?.owner?._id?.toString()     || booking.part?.owner?.toString();
    const userId          = req.user._id.toString();

    const isOwner = (vehicleOwnerId && vehicleOwnerId === userId) ||
                    (driverOwnerId  && driverOwnerId  === userId) ||
                    (activityOwnerId && activityOwnerId === userId) ||
                    (partOwnerId && partOwnerId === userId);

    if (!agitEnAdmin(req, "bookings") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    // ── Vérifier la validité de la transition d'état ──────────────────────────
    // Bug réel corrigé (audit) : "cancelled" n'était pas une transition
    // autorisée depuis client_arrived/waiting_client_validation — une
    // réservation bloquée dans ces deux états ne pouvait alors JAMAIS être
    // annulée, ni par le partenaire ni par l'admin (aucun bouton de secours
    // dans AdminPanel.jsx). Un admin garde donc un droit d'annulation
    // d'urgence même hors machine à états, réservé à ce rôle (pas au
    // partenaire, pour ne pas contourner le workflow transaction/litige).
    const isAdminEmergencyCancel = agitEnAdmin(req, "bookings") && status === "cancelled";
    const allowed = (VALID_TRANSITIONS[booking.status] ?? []).filter((next) =>
      // Le passage in_progress → waiting_client_validation est propre à la
      // pièce détachée (livrée) ; les autres services y arrivent par
      // concludeTransaction.
      !(booking.status === "in_progress" && next === "waiting_client_validation" && booking.type !== "piece"));
    if (estContestee(booking) && booking.status === "waiting_client_validation" && !isAdminEmergencyCancel) {
      return res.status(409).json({ code: "CONTESTATION_EN_COURS", message: "Le client a contesté cette réservation : l'équipe VIT AUTO la tranche (résolution de la contestation)." });
    }
    if (!allowed.includes(status) && !isAdminEmergencyCancel) {
      return res.status(409).json({
        message: `Transition invalide : ${booking.status} → ${status}.`,
        allowedTransitions: allowed,
      });
    }

    // ── Financement (leasing/crédit) : aucune progression avant décision admin ──
    // setFinancingDecision existait déjà mais n'était vérifié nulle part —
    // un booking "leasing" pouvait avancer jusqu'à "completed" (apport collecté)
    // avant même que l'admin n'ait approuvé le financement. Bug réel trouvé en audit.
    if (booking.type === "leasing" && status !== "cancelled" && booking.leasing?.decision !== "accepte") {
      return res.status(409).json({
        message: booking.leasing?.decision === "refuse"
          ? "Ce financement a été refusé — la commande ne peut plus progresser."
          : "Acceptez d'abord la demande de financement (bouton « Accepter le financement »), après étude avec votre organisme.",
      });
    }

    // Mission chauffeur : ni départ ni démarrage des heures à l'avance
    // (constants/parcoursChauffeur.js — la mission de test avait « démarré »
    // la veille). L'administration garde la main.
    if (booking.type === "chauffeur" && !agitEnAdmin(req, "bookings")) {
      const attente = tropTot(status, booking.chauffeur?.date);
      if (attente) {
        const quand = attente.toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" });
        return res.status(409).json({ code: "TROP_TOT", disponibleA: attente,
          message: status === "preparing" ? `Trop tôt pour partir : possible à partir de ${quand} (3 h avant la prise en charge).` : `Trop tôt pour démarrer la mission : possible à partir de ${quand} (1 h avant la prise en charge).` });
      }
    }

    const statutAvant = booking.status;

    // Délai de réponse du partenaire (2026-11-30) : première décision sur une
    // demande en attente, quel que soit le canal. Base du « répond en général
    // en moins d'une heure » affiché sur le profil chauffeur.
    if (statutAvant === "pending" && ["confirmed", "cancelled"].includes(status) && !agitEnAdmin(req, "bookings") && !booking.partnerRespondedAt) {
      booking.partnerRespondedAt = new Date();
    }

    booking.status = status;
    // Date de clôture (13/12/2026) : la facture mensuelle de commission prend
    // les réservations terminées par `paidAt`. Une clôture par le partenaire
    // ou l'admin (mission chauffeur que le client n'a pas validée, litige
    // tranché) n'en posait pas : la commission n'était JAMAIS facturée. Même
    // règle que completeMission et adminForceComplete.
    if (status === "completed") booking.paidAt = booking.paidAt || new Date();
    if (status === "cancelled") {
      booking.cancelledAt      = new Date();
      booking.cancelReason     = cancelReason ? String(cancelReason).trim().slice(0, 500) : null;
      booking.cancelReasonCode = cancelReasonCode;
      booking.cancelledBy      = agitEnAdmin(req, "bookings") ? "admin" : "partenaire";
    }
    if (booking.type === "piece") {
      // Suivi d'expédition transmis par le vendeur avec le changement de statut.
      const t = req.body.tracking || {};
      if (status === "in_progress") {
        booking.piece.tracking.shippedAt = booking.piece.tracking.shippedAt || new Date();
        if (t.carrier !== undefined)        booking.piece.tracking.carrier = String(t.carrier || "").trim().slice(0, 80) || null;
        if (t.trackingNumber !== undefined) booking.piece.tracking.trackingNumber = String(t.trackingNumber || "").trim().slice(0, 80) || null;
      }
      if (status === "waiting_client_validation") booking.piece.tracking.deliveredAt = new Date();
      if (req.body.depositReceived === true && booking.piece.deposit > 0 && !booking.piece.depositReceivedAt) booking.piece.depositReceivedAt = new Date();
    }
    // Location livrée : le suivi de livraison suit le statut, quel que soit le
    // chemin (tableau de bord, WhatsApp, administration) — avant le 2026-11-29,
    // « En route » depuis le tableau de bord laissait la livraison « confirmée ».
    if (booking.type === "location" && booking.location?.pickupMethod === "livraison" && booking.delivery) {
      if (status === "in_progress" && ["confirmed", "requested", "rescheduled"].includes(booking.delivery.status)) {
        booking.delivery.status = "on_the_way";
        booking.delivery.onTheWaySentAt = booking.delivery.onTheWaySentAt || new Date();
      }
      if (["client_arrived", "transaction_concluded", "waiting_client_validation", "completed"].includes(status) && booking.delivery.status === "on_the_way") {
        booking.delivery.status = "delivered";
        booking.delivery.deliveredAt = booking.delivery.deliveredAt || new Date();
      }
    }
    // Position du livreur : effacée dès que la livraison est terminée ou annulée.
    // Chauffeur : effacée dès qu'il est arrivé au point de prise en charge.
    const finTrajet = ["client_arrived", "driver_arrived", "waiting_client_validation", "completed", "cancelled", "transaction_concluded"].includes(status)
      || (booking.type === "chauffeur" && status === "in_progress");
    if (finTrajet && booking.suiviLivraison?.position?.lat != null) {
      booking.suiviLivraison.position = undefined;
      booking.suiviLivraison.partageActif = false;
    }
    await booking.save();
    if (status === "cancelled") await restituerStockPiece(booking).catch(nonBloquant("bookingController"));

    // Points de fidélité : ils étaient rendus au client lors d'un rejet à la
    // validation admin (adminValidateBooking) et lors d'un échec de création,
    // mais PAS ici — une annulation par l'admin ou le partenaire remboursait
    // l'argent en détruisant définitivement les points utilisés, sans aucune
    // ligne LoyaltyTransaction. Le drapeau `loyaltyRolledBack` garantit qu'ils
    // ne sont rendus qu'une seule fois.
    if (status === "cancelled" && booking.loyaltyPointsRedeemed > 0 && booking.client && !booking.loyaltyRolledBack) {
      const claimed = await Booking.findOneAndUpdate(
        { _id: booking._id, loyaltyRolledBack: { $ne: true } },
        { $set: { loyaltyRolledBack: true } }
      );
      if (claimed) {
        const afterRollback = await User.findByIdAndUpdate(
          booking.client, { $inc: { loyaltyPoints: booking.loyaltyPointsRedeemed } }, { returnDocument: "after" }
        ).catch(() => null);
        await LoyaltyTransaction.create({
          user: booking.client, type: "rollback", points: booking.loyaltyPointsRedeemed,
          reason: "booking_cancelled", booking: booking._id,
          balanceAfter: afterRollback?.loyaltyPoints ?? null,
        }).catch(nonBloquant("bookingController"));
      }
    }

    if (status === "cancelled") {
      // Lot 8 (décision Q3 du 2026-11-28) : l'annulation ne rembourse plus
      // d'elle-même (le remboursement intégral était tenté systématiquement).
      // Elle CALCULE le montant remboursable d'après la politique acceptée par
      // le client, l'enregistre et alerte l'équipe, qui décide de l'exécution
      // (POST /api/payments/booking/:id/refund). Couvre aussi un acompte seul.
      await proposerRemboursement(booking, { par: booking.cancelledBy, motif: cancelReasonCode, statutAvant });
    }

    // ── Synchronisation temps réel (Socket.io) ─────────────────────────────
    emitBookingUpdate(booking);

    // Sync disponibilité du véhicule (non bloquant)
    syncVehicleAvailability(booking.vehicle?._id || booking.vehicle);

    // ── Reçu tripartite auto à la confirmation (voir ensureBookingContract) ────
    if (status === "confirmed") {
      await ensureBookingContract(booking, req.user);
    }

    // ── Notifications client ────────────────────────────────────────────────────
    const ref = booking.reference || "";
    const notifs = {
      confirmed:                  { type: "booking_confirmed", titre: `✅ ${MotTransaction(booking)} acceptée`, msg: `Votre ${motTransaction(booking)} ${ref} a été acceptée par le partenaire.` },
      preparing:                  { type: "system",            titre: "⚙️ Préparation en cours",      msg: booking.type === "piece" ? "Le vendeur prépare votre commande." : "Le partenaire prépare votre véhicule." },
      ready:                      { type: "system",            titre: booking.type === "piece" ? "📦 Commande prête !" : "🚗 Véhicule prêt !", msg: booking.type === "piece" ? "Votre commande est prête. Le vendeur va vous contacter." : "Votre véhicule est prêt. Le partenaire va vous contacter." },
      in_progress:                { type: "system",            titre: booking.type === "piece" ? "🚚 Commande en route" : "🚀 En route vers vous !", msg: booking.type === "piece" ? `Votre commande ${ref} est en route vers vous : suivez la livraison depuis votre espace.` : "Le partenaire est en route. Préparez votre pièce d'identité." },
      client_arrived:             { type: "system",            titre: "📍 Rendez-vous confirmé",      msg: "Le partenaire a confirmé votre présence au rendez-vous." },
      client_absent:              { type: "system",            titre: "⚠️ Absence signalée",          msg: "Le partenaire a signalé votre absence au rendez-vous." },
      transaction_concluded:      { type: "system",            titre: "💰 Transaction enregistrée",   msg: `Le partenaire a enregistré la transaction. Veuillez la valider.` },
      transaction_not_concluded:  { type: "system",            titre: "❌ Transaction non conclue",   msg: "Le partenaire a signalé que la transaction n'a pas abouti." },
      waiting_client_validation:  { type: "system",            titre: "✋ Validation requise",        msg: `Confirmez la transaction pour ${ref}. Vérifiez les détails dans votre tableau de bord.`, lien: "/dashboard" },
      completed:                  { type: "booking_completed", titre: "🏁 Commande terminée",         msg: `Merci pour votre confiance ! (${ref}) Laissez un avis.` },
      cancelled:                  { type: "booking_cancelled", titre: `❌ ${MotTransaction(booking)} annulée`, msg: `Votre ${motTransaction(booking)} ${ref} a été annulée. Motif : ${PARTNER_CANCEL_REASONS_MAP[cancelReasonCode] || cancelReasonCode}${cancelReason ? ` — ${cancelReason}` : ""}` },
      disputed:                   { type: "system",            titre: "⚠️ Litige signalé",            msg: `Un litige a été ouvert sur la commande ${ref}.`, lien: "/dashboard" },
    };
    if (booking.type === "chauffeur" && NOTIFS_CLIENT_CHAUFFEUR[status]) {
      const c = NOTIFS_CLIENT_CHAUFFEUR[status];
      notifs[status] = { type: notifs[status]?.type || "system", titre: c.titre, msg: c.msg(ref) };
    }
    const n = notifs[status];
    if (n && booking.client) {
      await notify(booking.client, n.type, n.titre, n.msg, n.lien || "/dashboard");
    }
    if (status === "completed") { await markVehicleSoldIfApplicable(booking); schedulePostServiceSurvey(booking); issueServiceInvoice(booking); await recordPartnerPayout(booking); await awardLoyaltyPoints(booking); }

    // Trace d'audit (Booking Engine, 2026-09) — couvre indifféremment un appel
    // HTTP direct (dashboard) et un appel programmatique via invokeController
    // (voir bookingActionService.js, utilisé par le webhook WhatsApp) : les
    // deux canaux exécutent cette même fonction, donc un seul point d'écriture
    // suffit à les auditer tous les deux.
    await Booking.findByIdAndUpdate(booking._id, {
      $push: {
        auditTrail: {
          action:    `status_${status}`,
          actorType: agitEnAdmin(req, "bookings") ? "ADMIN" : "PARTNER",
          actorId:   req.user._id,
          source:    req.source || "DASHBOARD",
        },
      },
    }).catch(nonBloquant("bookingController"));

    res.json({ booking: decryptClientInfo(booking) });
  } catch (err) {
    logger.error("updateBookingStatus:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 6. WORKFLOW PARTENAIRE : ENREGISTRER LA TRANSACTION CONCLUE (CASH)
// ═══════════════════════════════════════════════════════════════════════════════
export const recordTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const { paymentMethod, comment, financing } = req.body;
    let { finalAmount } = req.body;

    if (!finalAmount || finalAmount <= 0) {
      return res.status(400).json({ message: "Montant final requis et doit être positif." });
    }
    if (finalAmount > 500_000_000) {
      return res.status(400).json({ message: "Montant anormalement élevé — veuillez contacter le support." });
    }
    const allowedMethods = ["cash", "card", "orange_money", "wave", "mtn", "moov", "paypal", "virement"];
    if (!paymentMethod || !allowedMethods.includes(paymentMethod)) {
      return res.status(400).json({ message: `Mode de paiement invalide. Acceptés : ${allowedMethods.join(", ")}` });
    }
    // Mode de financement réellement conclu (essai/vente uniquement) — optionnel,
    // "comptant" par défaut pour tous les autres services (location, chauffeur...).
    const allowedFinancingTypes = ["comptant", "leasing", "credit"];
    const financingType = financing?.type && allowedFinancingTypes.includes(financing.type) ? financing.type : "comptant";
    if (financingType !== "comptant" && (!financing?.mensualite || financing.mensualite <= 0)) {
      return res.status(400).json({ message: "Mensualité requise pour un financement leasing/crédit." });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    const booking = await Booking.findById(id)
      .populate("vehicle", "owner")
      .populate("driver",  "owner")
      .populate("activity", "owner")
      .populate("part", "owner");

    if (!booking) return res.status(404).json({ message: "Commande introuvable." });
    finalAmount = await montantSaisiResa(finalAmount, req.body.devise, booking);

    // Cap : le montant final ne peut pas dépasser 10× le montant estimé (protection fraude)
    if (booking.montantTotal && finalAmount > booking.montantTotal * 10) {
      return res.status(400).json({ message: "Montant final incohérent avec le devis initial. Contactez le support." });
    }

    const _vOwnerId = booking.vehicle?.owner?._id?.toString() || booking.vehicle?.owner?.toString();
    const _dOwnerId  = booking.driver?.owner?._id?.toString()  || booking.driver?.owner?.toString();
    const _aOwnerId  = booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString() || booking.part?.owner?._id?.toString() || booking.part?.owner?.toString();
    const _userId    = req.user._id.toString();
    const isOwner = (_vOwnerId && _vOwnerId === _userId) || (_dOwnerId && _dOwnerId === _userId) || (_aOwnerId && _aOwnerId === _userId);

    if (!agitEnAdmin(req, "bookings") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    if (booking.status !== "client_arrived") {
      return res.status(409).json({ message: `Impossible d'enregistrer la transaction depuis le statut "${booking.status}". Le client doit d'abord être marqué comme arrivé.` });
    }

    // Recalcul commission sur montant final réel — `?? 0` (jamais `|| 1`,
    // bug réel corrigé en audit) : un fraisService légitimement à 0 aurait
    // sinon été remplacé par 1, grignotant 1 USD sur le partnerPayout.
    const commissionRate   = await tauxAuReglement(booking, _vOwnerId || _dOwnerId || _aOwnerId);
    const commissionAmount = arrondirLocal(assietteCommission(booking, finalAmount) * commissionRate, booking.devise || "USD");
    // Frais de service client : ligne à la charge du client, jamais retirés au partenaire (Q7, 2026-11-28).
    booking.fraisService = await fraisServiceAuReglement(booking);
    const partnerPayout    = Math.max(finalAmount - commissionAmount, 0);

    booking.transaction = {
      finalAmount,
      paymentMethod,
      comment:     comment || null,
      recordedAt:  new Date(),
      recordedBy:  req.user._id,
      financing: {
        type:          financingType,
        apportInitial: financingType !== "comptant" ? Number(financing?.apportInitial) || 0 : 0,
        mensualite:    financingType !== "comptant" ? Number(financing?.mensualite)    || 0 : 0,
        duree:         financingType !== "comptant" ? Number(financing?.duree)         || 0 : 0,
        tauxInteret:   financingType !== "comptant" ? Number(financing?.tauxInteret)   || 0 : 0,
      },
    };
    booking.commissionRate   = commissionRate;
    booking.commissionAmount = commissionAmount;
    booking.partnerPayout    = partnerPayout;
    booking.montantTotal     = finalAmount;
    booking.status           = "waiting_client_validation";

    // Si paiement en espèces, créer l'enregistrement Payment
    if (paymentMethod === "cash") {
      const payment = await Payment.create({
        booking: booking._id,
        amount:  finalAmount,
        devise:  booking.devise || "USD",
        method:  "cash",
        status:  "pending",  // En attente de validation client
        paymentDetails: { provider: "cash" },
      });
      booking.payment = payment._id;
    }

    await booking.save();

    // ── Socket.io : notifier le client en temps réel ───────────────────────
    emitBookingUpdate(booking, "booking_updated", {
      amount:        finalAmount,
      paymentMethod,
      requiresValidation: true,
    });

    // Notifier le client (in-app)
    if (booking.client) {
      await notify(
        booking.client,
        "system",
        "✋ Validation requise",
        `Le partenaire a enregistré votre transaction de ${formaterMontant(finalAmount, booking.devise || "USD")}. Veuillez valider dans votre tableau de bord.`,
        "/dashboard"
      );
    }

    res.json({ booking, message: "Transaction enregistrée. En attente de validation client." });
  } catch (err) {
    logger.error("recordTransaction:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 7. WORKFLOW CLIENT : VALIDER OU CONTESTER LA TRANSACTION
// ═══════════════════════════════════════════════════════════════════════════════
export const validateTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, disputeReason } = req.body;  // action: "validate" | "dispute"

    if (!["validate", "dispute"].includes(action)) {
      return res.status(400).json({ message: "Action invalide. Utilisez 'validate' ou 'dispute'." });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    const booking = await Booking.findById(id)
      .populate("vehicle", "owner title marque modele")
      .populate("driver",  "owner firstName lastName")
      .populate("activity", "owner title activityType")
      .populate("part", "owner title category");

    if (!booking) return res.status(404).json({ message: "Commande introuvable." });

    // Vérification stricte : seul le client lié par ID (ou admin) peut valider
    const isClientById = booking.client?.toString() === req.user._id.toString();

    if (!isClientById && !agitEnAdmin(req, "bookings")) {
      return res.status(403).json({ message: "Seul le client concerné peut valider cette transaction." });
    }

    if (booking.status !== "waiting_client_validation") {
      return res.status(409).json({ message: "Cette transaction n'est pas en attente de validation." });
    }
    if (estContestee(booking)) {
      return res.status(409).json({ code: "CONTESTATION_EN_COURS", message: "Votre contestation est en cours d'instruction : l'équipe VIT AUTO la tranchera avec le partenaire." });
    }

    // activity.owner inclus : sans lui, une réservation d'activité ne notifiait
    // jamais son partenaire (vehicle/driver sont null dans ce cas).
    const ownerId = booking.vehicle?.owner || booking.driver?.owner || booking.activity?.owner || booking.part?.owner;

    if (action === "validate") {
      booking.status = "completed";
      booking.clientValidation = { validatedAt: new Date(), disputedAt: null, disputeReason: null };
      booking.isPaid  = true;
      booking.paidAt  = new Date();

      // Finaliser le paiement
      if (booking.payment) {
        await Payment.findByIdAndUpdate(booking.payment, { status: "completed" });
      }

      // Notifier le partenaire
      await notify(
        ownerId,
        "booking_completed",
        "✅ Transaction validée",
        `Le client a validé la transaction ${booking.reference}. Commission VIT AUTO : ${formaterMontant(booking.commissionAmount, booking.devise || "USD")}.`,
        "/vendor/dashboard"
      );

      // Reçu PDF automatique par email — couvre notamment le règlement en
      // espèces sur place, qui ne passe jamais par un webhook de paiement.
      dispatch.transactionReceiptReady(booking, booking.clientInfo?.email, booking.client).catch(nonBloquant("bookingController"));
      schedulePostServiceSurvey(booking);
      issueServiceInvoice(booking);
      await recordPartnerPayout(booking);
      await awardLoyaltyPoints(booking);
    } else {
      // Statut inchangé : seule la contestation est enregistrée.
      booking.clientValidation = {
        validatedAt:   null,
        disputedAt:    new Date(),
        disputeReason: disputeReason || "Problème signalé sans détail.",
      };

      // Notifier partenaire et admin
      await notify(
        ownerId,
        "ie_dispute",
        "⚠️ Réservation contestée",
        `Le client a signalé un problème sur la commande ${booking.reference} : ${disputeReason || "Aucun détail fourni."} Répondez sous 72 h depuis votre espace partenaire.`,
        "/vendor/dashboard"
      );
      await notifyAdmins(
        "system",
        "⚠️ Nouvelle réclamation à traiter",
        `Réservation ${booking.reference} contestée par le client : ${disputeReason || "Aucun détail fourni."}`,
        "/admin?tab=litiges"
      ).catch(nonBloquant("bookingController"));
    }

    await booking.save();

    // Dossier de réclamation (2026-11-01) : échanges, pièces et décision de
    // l'équipe dans le modèle commun ; l'étape « contestée » reste celle de la
    // réservation. Un échec ici n'annule pas la contestation enregistrée.
    if (action === "dispute") {
      await ouvrirLitigeCible("reservation", booking, req.user, { description: booking.clientValidation.disputeReason, ouvertLe: booking.clientValidation.disputedAt, prevenirDansApp: false })
        .catch((e) => logger.error("ouvrirLitigeCible (validateTransaction):", e.message));
    }

    // ── Socket.io : notifier le partenaire en temps réel ──────────────────
    emitBookingUpdate(booking);

    // Sync disponibilité (quand terminée ou litige → véhicule peut redevenir dispo)
    if (action === "validate") {
      await markVehicleSoldIfApplicable(booking);
      syncVehicleAvailability(booking.vehicle?._id || booking.vehicle);
    }

    res.json({ booking, message: action === "validate" ? "Transaction validée avec succès." : "Réclamation enregistrée. L'équipe VIT AUTO l'instruit avec le partenaire." });
  } catch (err) {
    logger.error("validateTransaction:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8b. DATES BLOQUÉES D'UN VÉHICULE (pour calendrier de réservation)
// ═══════════════════════════════════════════════════════════════════════════════
export const getVehicleOccupiedDates = async (req, res) => {
  try {
    const { vehicleId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
      return res.status(400).json({ message: "vehicleId invalide." });
    }

    const activeStatuses = [
      "pending", "confirmed", "preparing", "ready", "in_progress",
      "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation",
    ];

    const bookings = await Booking.find({
      vehicle: vehicleId,
      status:  { $in: activeStatuses },
      "location.startDate": { $exists: true },
      "location.endDate":   { $exists: true },
    }).select("location.startDate location.endDate status reference -_id");

    const occupied = bookings.map((b) => ({
      startDate: b.location.startDate,
      endDate:   b.location.endDate,
      status:    b.status,
      reference: b.reference || "",
    }));

    // Générer la liste de tous les jours bloqués
    const blockedDays = new Set();
    for (const { startDate, endDate } of occupied) {
      const s = new Date(startDate);
      const e = new Date(endDate);
      const cur = new Date(s);
      while (cur <= e) {
        blockedDays.add(cur.toISOString().split("T")[0]);
        cur.setDate(cur.getDate() + 1);
      }
    }

    res.json({
      vehicleId,
      occupied,
      blockedDays: Array.from(blockedDays).sort(),
    });
  } catch (err) {
    logger.error("getVehicleOccupiedDates:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8c. CRÉNEAUX OCCUPÉS D'UN CHAUFFEUR (pour éviter un double-booking visible côté client)
// ═══════════════════════════════════════════════════════════════════════════════
export const getDriverOccupiedSlots = async (req, res) => {
  try {
    const { driverId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(driverId)) {
      return res.status(400).json({ message: "driverId invalide." });
    }

    const activeStatuses = [
      "pending", "confirmed", "preparing", "ready", "in_progress",
      "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation",
    ];

    const [bookings, driver] = await Promise.all([
      Booking.find({
        driver:  driverId,
        status:  { $in: activeStatuses },
        "chauffeur.date":    { $exists: true },
        "chauffeur.dateFin": { $exists: true },
      }).select("chauffeur.date chauffeur.dateFin status reference -_id"),
      Driver.findById(driverId).select("blackoutDates"),
    ]);

    const occupied = bookings.map((b) => ({
      date:      b.chauffeur.date,
      dateFin:   b.chauffeur.dateFin,
      status:    b.status,
      reference: b.reference || "",
    }));

    // Congés bloqués par le partenaire (voir driverController.addDriverBlackout)
    // — jusqu'ici invisibles côté client, un créneau "congé" apparaissait
    // comme disponible dans le calendrier de réservation.
    const blackout = (driver?.blackoutDates || []).map((b) => ({
      date:      b.start,
      dateFin:   b.end,
      status:    "conge",
      reference: b.reason || "Indisponible",
    }));

    res.json({ driverId, occupied: [...occupied, ...blackout] });
  } catch (err) {
    logger.error("getDriverOccupiedSlots:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8c-bis. CRÉNEAUX OCCUPÉS D'UNE ACTIVITÉ (section OTHERS — participants déjà
// réservés par créneau, pour afficher la capacité restante côté client avant
// soumission ; le serveur reste seul garant, voir createBooking)
// ═══════════════════════════════════════════════════════════════════════════════
export const getActivityOccupiedSlots = async (req, res) => {
  try {
    const { activityId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(activityId)) {
      return res.status(400).json({ message: "activityId invalide." });
    }

    const activeStatuses = [
      "pending", "confirmed", "preparing", "ready", "in_progress",
      "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation",
    ];

    const [bookings, activity] = await Promise.all([
      Booking.find({
        activity: activityId,
        status:   { $in: activeStatuses },
        "activite.date":    { $exists: true },
        "activite.dateFin": { $exists: true },
      }).select("activite.date activite.dateFin activite.participants status reference -_id"),
      Activity.findById(activityId).select("blackoutDates capacity"),
    ]);

    const occupied = bookings.map((b) => ({
      date:         b.activite.date,
      dateFin:      b.activite.dateFin,
      participants: b.activite.participants || 1,
      status:       b.status,
      reference:    b.reference || "",
    }));

    // Congés bloqués par le partenaire (voir activityController
    // .addActivityBlackout) — même principe que getDriverOccupiedSlots :
    // un créneau "congé" doit apparaître comme indisponible côté client,
    // pas seulement en base.
    const blackout = (activity?.blackoutDates || []).map((b) => ({
      date:         b.start,
      dateFin:      b.end,
      participants: activity.capacity || 1,
      status:       "conge",
      reference:    b.reason || "Indisponible",
    }));

    res.json({ activityId, occupied: [...occupied, ...blackout] });
  } catch (err) {
    logger.error("getActivityOccupiedSlots:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8d. CRÉNEAUX OCCUPÉS D'ESSAI (véhicule en vente — évite deux essais sur le même créneau)
// ═══════════════════════════════════════════════════════════════════════════════
export const getEssaiOccupiedSlots = async (req, res) => {
  try {
    const { vehicleId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
      return res.status(400).json({ message: "vehicleId invalide." });
    }

    const activeStatuses = [
      "pending", "confirmed", "preparing", "ready", "in_progress",
      "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation",
    ];

    const bookings = await Booking.find({
      vehicle: vehicleId,
      type:    "essai",
      status:  { $in: activeStatuses },
      "essai.preferredDate": { $exists: true },
      "essai.dateFin":       { $exists: true },
    }).select("essai.preferredDate essai.dateFin status reference -_id");

    const occupied = bookings.map((b) => ({
      date:      b.essai.preferredDate,
      dateFin:   b.essai.dateFin,
      status:    b.status,
      reference: b.reference || "",
    }));

    res.json({ vehicleId, occupied });
  } catch (err) {
    logger.error("getEssaiOccupiedSlots:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8. STATISTIQUES PARTENAIRE (pour dashboard)
// ═══════════════════════════════════════════════════════════════════════════════
// Lot 3b-2 : un montant SAISI (montant final, retenue de caution,
// remboursement…) est lu dans `devise`, que les écrans à jour envoient
// toujours (celle de la réservation). Sans `devise`, c'est l'ancien format
// (applications mobiles installées : saisie convertie en USD), comme pour
// les annonces au lot 2. Une devise différente de celle de la réservation
// est ramenée au taux du jour, arrondie dans la devise de la réservation.
async function montantSaisiResa(montant, devise, booking) {
  if (montant === undefined || montant === null || montant === "") return montant;
  const d = booking.devise || "USD";
  const src = devise ? String(devise).toUpperCase() : "USD";
  if (src === d) return Number(montant);
  return arrondirLocal(Number(montant) * (await facteurEntre(src, d)), d);
}

// Lot 3b-2 (zéro conversion) : les montants d'un partenaire ne sont JAMAIS
// additionnés entre devises. La devise « principale » est celle du plus grand
// nombre de commandes (à défaut, celle du pays du partenaire) ; les totaux
// affichés sont dans cette devise, le détail des autres dans `parDevise`.
// Égalité : la devise du pays du partenaire l'emporte, puis l'ordre
// alphabétique — jamais l'ordre de sortie de la base, sans quoi deux écrans
// (statistiques, analytique) pouvaient retenir deux devises différentes.
async function devisePrincipale(comptes, user) {
  const duPays = await deviseDuPays(user?.country);
  const tri = Object.entries(comptes).sort((a, b) =>
    (b[1] - a[1]) || ((b[0] === duPays) - (a[0] === duPays)) || a[0].localeCompare(b[0]));
  return tri[0]?.[0] || duPays;
}

export const getPartnerStats = async (req, res) => {
  try {
    const { year, month, businessId } = req.query;
    // Toutes les offres du partenaire (29/12) : les réservations de loisirs et
    // les commandes de pièces étaient absentes — un partenaire loisirs ou pièces
    // voyait 0 commande et 0 revenu.
    const filtreOffres = { owner: req.user._id };
    if (businessId && mongoose.Types.ObjectId.isValid(businessId)) filtreOffres.business = businessId;
    const [vehicleIds, driverIds, activityIds, partIds, testIds] = await Promise.all([
      ...[Vehicle, Driver, Activity, SparePart].map((M) => M.find(filtreOffres).limit(0).distinct("_id")),
      idsComptesDeTest(),
    ]);

    // Filtre optionnel par mois/année pour les rapports mensuels
    let dateFilter = {};
    if (year && /^\d{4}$/.test(year)) {
      const y = Number(year);
      const m = month && /^(1[0-2]|[1-9])$/.test(month) ? Number(month) : null;
      dateFilter.createdAt = m
        ? { $gte: new Date(y, m - 1, 1), $lt: new Date(y, m, 1) }
        : { $gte: new Date(y, 0, 1),     $lt: new Date(y + 1, 0, 1) };
    }

    // Une seule agrégation groupée par statut, calculée en base plutôt que de rapatrier
    // tous les bookings du partenaire (potentiellement des milliers) pour les réduire en JS.
    const statsAgg = await Booking.aggregate([
      {
        $match: {
          $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }, { activity: { $in: activityIds } }, { part: { $in: partIds } }],
          "adminValidation.status": "approved",
          // Clients de test écartés, comme partout ailleurs (registre unique, 29/12).
          ...(testIds.length ? { client: { $nin: testIds } } : {}),
          ...dateFilter,
        },
      },
      {
        $group: {
          _id: { statut: STATUT_AVEC_CONTESTATION, devise: { $ifNull: ["$devise", "USD"] } },
          count:      { $sum: 1 },
          revenue:    { $sum: { $ifNull: ["$transaction.finalAmount", { $ifNull: ["$montantTotal", 0] }] } },
          commission: { $sum: { $ifNull: ["$commissionAmount", 0] } },
          payout:     { $sum: { $ifNull: ["$partnerPayout", 0] } },
        },
      },
    ]);

    const byStatus = {};
    for (const g of statsAgg) byStatus[g._id.statut] = (byStatus[g._id.statut] || 0) + g.count;
    const termines = statsAgg.filter((g) => g._id.statut === "completed");
    const comptes = {};
    for (const g of statsAgg) comptes[g._id.devise] = (comptes[g._id.devise] || 0) + g.count;
    const devise = await devisePrincipale(comptes, req.user);
    const parDevise = termines.map((g) => ({
      devise: g._id.devise, count: g.count,
      revenue: arrondirLocal(g.revenue, g._id.devise), commission: arrondirLocal(g.commission, g._id.devise), payout: arrondirLocal(g.payout, g._id.devise),
    }));
    const completedGroup = parDevise.find((g) => g.devise === devise);
    const total = statsAgg.reduce((s, g) => s + g.count, 0);
    const inProgress = ["preparing", "ready", "in_progress", "client_arrived"]
      .reduce((s, st) => s + (byStatus[st] || 0), 0);

    res.json({
      total,
      pending:       byStatus.pending || 0,
      confirmed:     byStatus.confirmed || 0,
      inProgress,
      waitingValidation: byStatus.waiting_client_validation || 0,
      completed:     byStatus.completed || 0,
      cancelled:     byStatus.cancelled || 0,
      disputed:      byStatus.disputed || 0,
      // Totaux dans la devise principale ; les autres devises dans parDevise.
      devise,
      totalRevenue:    completedGroup?.revenue || 0,
      totalCommission: completedGroup?.commission || 0,
      totalPayout:     completedGroup?.payout || 0,
      parDevise,
    });
  } catch (err) {
    logger.error("getPartnerStats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8b2. ANALYTIQUE PARTENAIRE — tendance mensuelle, top véhicules, occupation,
//      clientèle récurrente (GET /partner/analytics)
// ═══════════════════════════════════════════════════════════════════════════════
// getPartnerStats (ci-dessus) ne renvoie que des totaux agrégés — un partenaire
// gérant une flotte n'avait aucun moyen de voir l'évolution dans le temps, ses
// véhicules les plus rentables, ni ses clients réguliers. Manque réel trouvé en audit.
export const getPartnerAnalytics = async (req, res) => {
  try {
    const { businessId } = req.query;
    const vehicleFilter = { owner: req.user._id };
    const driverFilter  = { owner: req.user._id };
    if (businessId && mongoose.Types.ObjectId.isValid(businessId)) {
      vehicleFilter.business = businessId;
      driverFilter.business  = businessId;
    }
    const [myVehicles, myDrivers] = await Promise.all([
      Vehicle.find(vehicleFilter).select("_id title marque modele"),
      Driver.find(driverFilter).limit(0).select("_id"),
    ]);
    const vehicleIds = myVehicles.map((v) => v._id);
    const driverIds  = myDrivers.map((d) => d._id);
    const scopeMatch = { $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }], "adminValidation.status": "approved" };

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    sixMonthsAgo.setDate(1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const [monthlyAgg, topVehiclesAgg, clientsAgg] = await Promise.all([
      // ── Tendance mensuelle (6 derniers mois, commandes terminées) ─────────
      Booking.aggregate([
        { $match: { ...scopeMatch, status: "completed", createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id:     { y: { $year: "$createdAt" }, m: { $month: "$createdAt" }, devise: { $ifNull: ["$devise", "USD"] } },
            revenue: { $sum: { $ifNull: ["$partnerPayout", 0] } },
            count:   { $sum: 1 },
          },
        },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
      // ── Top véhicules par revenu net (commandes terminées, location/vente) ─
      Booking.aggregate([
        { $match: { vehicle: { $in: vehicleIds }, status: "completed" } },
        {
          $group: {
            _id:     { vehicle: "$vehicle", devise: { $ifNull: ["$devise", "USD"] } },
            revenue: { $sum: { $ifNull: ["$partnerPayout", 0] } },
            count:   { $sum: 1 },
          },
        },
        { $sort: { count: -1, revenue: -1 } },
        { $limit: 20 },
      ]),
      // ── Clientèle : regroupée par client connecté, sinon par email (invité) ─
      Booking.aggregate([
        { $match: scopeMatch },
        {
          $group: {
            _id:          { $ifNull: ["$client", "$clientInfo.email"] },
            firstName:    { $last: "$clientInfo.firstName" },
            lastName:     { $last: "$clientInfo.lastName" },
            // Contrôle VIT AUTO : coordonnées tirées des seules réservations
            // confirmées — une demande en attente ou annulée ne les livre pas.
            email:        { $max: { $cond: [{ $in: ["$status", STATUTS_MASQUES] }, null, "$clientInfo.email"] } },
            phone:        { $max: { $cond: [{ $in: ["$status", STATUTS_MASQUES] }, null, "$clientInfo.phone"] } },
            totalBookings:{ $sum: 1 },
            completed:    { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
            // Montants par devise, jamais additionnés entre elles.
            depenses:     { $push: { $cond: [{ $eq: ["$status", "completed"] }, { devise: { $ifNull: ["$devise", "USD"] }, montant: { $ifNull: ["$partnerPayout", 0] } }, null] } },
            lastBookingAt:{ $max: "$createdAt" },
          },
        },
        { $sort: { totalBookings: -1 } },
        { $limit: 30 },
      ]),
    ]);

    // Devise principale (lot 3b-2) : la tendance et les classements sont dans
    // cette devise ; une autre devise apparaît à part (monthlyParDevise).
    const comptes = {};
    for (const g of monthlyAgg) comptes[g._id.devise] = (comptes[g._id.devise] || 0) + g.count;
    for (const g of topVehiclesAgg) comptes[g._id.devise] = (comptes[g._id.devise] || 0) + g.count;
    const devise = await devisePrincipale(comptes, req.user);
    const mois = (g) => `${g._id.y}-${String(g._id.m).padStart(2, "0")}`;
    const monthlyRevenue = monthlyAgg.filter((g) => g._id.devise === devise).map((g) => ({
      month:   mois(g),
      revenue: arrondirLocal(g.revenue, devise),
      count:   g.count,
      devise,
    }));
    const monthlyParDevise = monthlyAgg.filter((g) => g._id.devise !== devise).map((g) => ({
      month: mois(g), revenue: arrondirLocal(g.revenue, g._id.devise), count: g.count, devise: g._id.devise,
    }));

    const vehicleById = new Map(myVehicles.map((v) => [v._id.toString(), v]));
    // Toutes devises, chacune dans la sienne : classement par nombre de
    // commandes (comparable entre devises), puis devise principale d'abord,
    // puis revenu au sein d'une même devise — jamais de revenus comparés
    // d'une devise à l'autre.
    const topVehicles = topVehiclesAgg
      .sort((a, b) => (b.count - a.count)
        || ((b._id.devise === devise) - (a._id.devise === devise))
        || (a._id.devise === b._id.devise ? b.revenue - a.revenue : a._id.devise.localeCompare(b._id.devise)))
      .slice(0, 5)
      .map((g) => {
        const veh = vehicleById.get(g._id.vehicle?.toString());
        return {
          vehicleId: g._id.vehicle,
          title:     veh ? [veh.title, veh.marque, veh.modele].filter(Boolean).join(" ") : "Véhicule",
          revenue:   arrondirLocal(g.revenue, g._id.devise),
          count:     g.count,
          devise:    g._id.devise,
        };
      });

    const topClients = clientsAgg.map((g) => ({
      clientId:      typeof g._id === "object" ? g._id : null,
      firstName:     g.firstName,
      lastName:      g.lastName,
      email:         g.email,
      phone:         g.phone,
      totalBookings: g.totalBookings,
      completed:     g.completed,
      // totalSpent : dans la devise principale ; les autres dans depensesParDevise.
      totalSpent:    arrondirLocal((g.depenses || []).filter((d) => d && d.devise === devise).reduce((t, d) => t + d.montant, 0), devise),
      depensesParDevise: Object.entries((g.depenses || []).filter(Boolean).reduce((acc, d) => ({ ...acc, [d.devise]: (acc[d.devise] || 0) + d.montant }), {}))
        .map(([d, m]) => ({ devise: d, montant: arrondirLocal(m, d) })),
      devise,
      lastBookingAt: g.lastBookingAt,
    }));

    // ── Occupation approximative (30 derniers jours, location uniquement) ───
    const periodStart = new Date();
    periodStart.setDate(periodStart.getDate() - 30);
    const occupancyAgg = await Booking.aggregate([
      {
        $match: {
          vehicle: { $in: vehicleIds },
          type:    "location",
          status:  { $in: ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "waiting_client_validation", "completed"] },
          "location.startDate": { $gte: periodStart },
        },
      },
      { $group: { _id: null, totalDays: { $sum: { $ifNull: ["$location.days", 0] } } } },
    ]);
    const fleetSize = myVehicles.length || 1;
    const occupancyRate = Math.min(100, Math.round(((occupancyAgg[0]?.totalDays || 0) / (fleetSize * 30)) * 100));

    // ── Temps de réponse moyen (30 derniers jours) ──────────────────────────
    // Durée entre la notification du partenaire (partnerNotifiedAt) et sa
    // décision réelle (auditTrail — voir updateBookingStatus, "status_confirmed"/
    // "status_cancelled") — plus fiable que `updatedAt`, qui bouge à chaque
    // écriture ultérieure du document (paiement, avis...) et fausserait la
    // mesure avec le temps. Calculé en JS (pas en agrégation Mongo) : volume
    // borné (un partenaire, 30 jours), plus simple et sûr à lire/maintenir
    // qu'un $reduce sur auditTrail dans un pipeline.
    const decidedBookings = await Booking.find({
      ...scopeMatch,
      status: { $in: ["confirmed", "cancelled"] },
      partnerNotifiedAt: { $ne: null },
      createdAt: { $gte: periodStart },
    }).select("partnerNotifiedAt auditTrail").lean();

    const responseTimesMin = [];
    for (const b of decidedBookings) {
      const decision = (b.auditTrail || []).find((e) => e.action === "status_confirmed" || e.action === "status_cancelled");
      if (!decision?.timestamp) continue;
      const minutes = (new Date(decision.timestamp) - new Date(b.partnerNotifiedAt)) / 60000;
      if (minutes >= 0) responseTimesMin.push(minutes);
    }
    const avgResponseTimeMinutes = responseTimesMin.length
      ? Math.round(responseTimesMin.reduce((a, b) => a + b, 0) / responseTimesMin.length)
      : null;

    res.json({ devise, monthlyRevenue, monthlyParDevise, topVehicles, topClients, occupancyRate, fleetSize, avgResponseTimeMinutes });
  } catch (err) {
    logger.error("getPartnerAnalytics:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8b3. EXPORT COMPTABLE PARTENAIRE (GET /partner/export) — CSV pour tenue de
//      compte, jusqu'ici réservé à l'admin (exportBookings, /admin/export) :
//      un partenaire n'avait strictement aucun moyen de télécharger l'historique
//      de ses commandes pour sa propre comptabilité. Manque réel trouvé en audit.
// ═══════════════════════════════════════════════════════════════════════════════
export const exportPartnerBookings = async (req, res) => {
  try {
    const { dateFrom, dateTo, businessId } = req.query;
    const vehicleFilter  = { owner: req.user._id };
    const driverFilter   = { owner: req.user._id };
    const activityFilter = { owner: req.user._id };
    if (businessId && mongoose.Types.ObjectId.isValid(businessId)) {
      vehicleFilter.business  = businessId;
      driverFilter.business   = businessId;
      activityFilter.business = businessId;
    }
    const [myVehicles, myDrivers, myActivities, myParts] = await Promise.all([
      Vehicle.find(vehicleFilter).limit(0).select("_id"),
      Driver.find(driverFilter).limit(0).select("_id"),
      Activity.find(activityFilter).limit(0).select("_id"),
      SparePart.find(activityFilter).limit(0).select("_id"),
    ]);
    const vehicleIds  = myVehicles.map((v) => v._id);
    const driverIds   = myDrivers.map((d) => d._id);
    const activityIds = myActivities.map((a) => a._id);
    const partIds     = myParts.map((p) => p._id);

    const filter = {
      $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }, { activity: { $in: activityIds } }, { part: { $in: partIds } }],
      "adminValidation.status": "approved",
    };
    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo)   filter.createdAt.$lte = new Date(dateTo);
    }

    const bookings = await Booking.find(filter)
      .sort({ createdAt: -1 })
      .limit(5000)
      .populate("vehicle", "title marque modele")
      .populate("driver",  "firstName lastName")
      .populate("activity", "title activityType")
      .populate("part", "title category")
      .lean();

    const rows = [
      "Reference,Type,Statut,Client,Email,Vehicule/Chauffeur,Montant,Commission,Net Partenaire,Caution retenue,Devise,Date,Paye",
      // Aucun échappement ici jusqu'à l'audit 2026-09 : nom, e-mail et titre
      // d'annonce partaient bruts dans un `join(",")`, permettant à un client de
      // décaler les colonnes financières de sa propre ligne dans la
      // comptabilité du partenaire. Voir utils/csv.js.
      ...bookings.map((b) => [
        b.reference || b._id,
        b.type,
        b.status,
        `${b.clientInfo?.firstName || ""} ${b.clientInfo?.lastName || ""}`.trim(),
        STATUTS_MASQUES.includes(b.status) ? "" : (b.clientInfo?.email || ""),
        b.vehicle?.title || b.activity?.title || b.part?.title || (b.driver ? `${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim() : ""),
        b.montantTotal || 0,
        b.commissionAmount || 0,
        b.partnerPayout || 0,
        b.cautionClaim?.amountClaimed || 0,
        b.devise || "USD",
        b.createdAt?.toISOString().slice(0, 10) || "",
        b.isPaid ? "Oui" : "Non",
      ].map(csvCell).join(",")),
    ].join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="mes-commandes-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send("﻿" + rows); // BOM UTF-8 pour Excel
  } catch (err) {
    logger.error("exportPartnerBookings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8c. VALIDATION COMPLÈTE PARTENAIRE (présence + transaction en une seule action)
//     PATCH /:id/partner-confirm
// ═══════════════════════════════════════════════════════════════════════════════
export const partnerConfirm = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      clientPresent,   // boolean
      paymentMethod,   // string
      comment,         // string optionnel
      financing,       // objet optionnel { type, apportInitial, mensualite, duree, tauxInteret }
    } = req.body;
    let { finalAmount } = req.body; // number, dans body.devise (défaut : devise de la réservation)

    if (typeof clientPresent !== "boolean") {
      return res.status(400).json({ message: "clientPresent (boolean) est requis." });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    const booking = await Booking.findById(id)
      .populate("vehicle", "owner title")
      .populate("driver",  "owner firstName lastName")
      .populate("activity", "owner title")
      .populate("part", "owner title");

    if (!booking) return res.status(404).json({ message: "Commande introuvable." });

    const _vOwnerId = booking.vehicle?.owner?._id?.toString() || booking.vehicle?.owner?.toString();
    const _dOwnerId  = booking.driver?.owner?._id?.toString()  || booking.driver?.owner?.toString();
    const _aOwnerId  = booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString() || booking.part?.owner?._id?.toString() || booking.part?.owner?.toString();
    const _userId    = req.user._id.toString();
    const isOwner = (_vOwnerId && _vOwnerId === _userId) || (_dOwnerId && _dOwnerId === _userId) || (_aOwnerId && _aOwnerId === _userId);

    if (!agitEnAdmin(req, "bookings") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    if (!["confirmed", "preparing", "ready", "in_progress"].includes(booking.status)) {
      return res.status(409).json({
        message: `Impossible de confirmer depuis le statut "${booking.status}".`,
      });
    }

    if (!clientPresent) {
      booking.status = "client_absent";
      await booking.save();
      if (booking.client) {
        await notify(booking.client, "system", "⚠️ Absence signalée",
          `Le partenaire a signalé votre absence au rendez-vous (${booking.reference}).`, "/dashboard");
      }
      return res.json({ booking, message: "Absence du client enregistrée." });
    }

    // Client présent — enregistrement transaction obligatoire
    const allowedMethods = ["cash", "card", "orange_money", "wave", "mtn", "moov", "paypal", "virement"];
    if (!finalAmount || finalAmount <= 0) {
      return res.status(400).json({ message: "Le montant final est requis quand le client est présent." });
    }
    finalAmount = await montantSaisiResa(finalAmount, req.body.devise, booking);
    // Mêmes plafonds anti-fraude que recordTransaction (même opération :
    // enregistrer un montant final) — absents ici jusqu'à ce correctif, un
    // partenaire pouvait imposer un montant final arbitraire sans aucun
    // garde-fou (bug réel trouvé en audit).
    if (finalAmount > 500_000_000) {
      return res.status(400).json({ message: "Montant anormalement élevé — veuillez contacter le support." });
    }
    if (booking.montantTotal && finalAmount > booking.montantTotal * 10) {
      return res.status(400).json({ message: "Montant final incohérent avec le devis initial. Contactez le support." });
    }
    if (!paymentMethod || !allowedMethods.includes(paymentMethod)) {
      return res.status(400).json({ message: `Mode de paiement invalide. Acceptés : ${allowedMethods.join(", ")}` });
    }
    const allowedFinancingTypes = ["comptant", "leasing", "credit"];
    const financingType = financing?.type && allowedFinancingTypes.includes(financing.type) ? financing.type : "comptant";
    if (financingType !== "comptant" && (!financing?.mensualite || financing.mensualite <= 0)) {
      return res.status(400).json({ message: "Mensualité requise pour un financement leasing/crédit." });
    }

    const commissionRate   = await tauxAuReglement(booking, _vOwnerId || _dOwnerId || _aOwnerId);
    const commissionAmount = arrondirLocal(assietteCommission(booking, finalAmount) * commissionRate, booking.devise || "USD");
    // Frais de service client : ligne à la charge du client, jamais retirés au partenaire (Q7, 2026-11-28).
    booking.fraisService = await fraisServiceAuReglement(booking);
    const partnerPayout    = Math.max(finalAmount - commissionAmount, 0);

    booking.status = "waiting_client_validation";
    booking.transaction = {
      finalAmount,
      paymentMethod,
      comment:    comment || null,
      recordedAt: new Date(),
      recordedBy: req.user._id,
      financing: {
        type:          financingType,
        apportInitial: financingType !== "comptant" ? Number(financing?.apportInitial) || 0 : 0,
        mensualite:    financingType !== "comptant" ? Number(financing?.mensualite)    || 0 : 0,
        duree:         financingType !== "comptant" ? Number(financing?.duree)         || 0 : 0,
        tauxInteret:   financingType !== "comptant" ? Number(financing?.tauxInteret)   || 0 : 0,
      },
    };
    booking.commissionRate   = commissionRate;
    booking.commissionAmount = commissionAmount;
    booking.partnerPayout    = partnerPayout;
    booking.montantTotal     = finalAmount;

    if (paymentMethod === "cash") {
      const payment = await Payment.create({
        booking: booking._id,
        amount:  finalAmount,
        devise:  booking.devise || "USD",
        method:  "cash",
        status:  "pending",
        paymentDetails: { provider: "cash" },
      });
      booking.payment = payment._id;
    }

    await booking.save();

    if (booking.client) {
      await notify(
        booking.client,
        "system",
        "✋ Confirmez votre transaction",
        `Le partenaire a enregistré votre transaction de ${formaterMontant(finalAmount, booking.devise || "USD")} (${paymentMethod}). Confirmez dans votre tableau de bord.`,
        "/dashboard"
      );
    }

    // Émettre un événement Socket.io si disponible
    if (global._io) {
      global._io.to(`partner_${req.user._id}`).emit("booking_updated", {
        bookingId: booking._id,
        status:    "waiting_client_validation",
        reference: booking.reference,
      });
      if (booking.client) {
        global._io.to(`user_${booking.client}`).emit("validation_required", {
          bookingId: booking._id,
          reference: booking.reference,
          amount:    finalAmount,
          method:    paymentMethod,
        });
      }
    }

    res.json({
      booking,
      commissionAmount,
      partnerPayout,
      message: "Présence et transaction enregistrées. En attente de validation client.",
    });
  } catch (err) {
    logger.error("partnerConfirm:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 10. DÉTAIL COMPLET D'UNE RÉSERVATION (admin + partenaire)
//     GET /:id/detail
// ═══════════════════════════════════════════════════════════════════════════════
export const getBookingDetail = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    // Vérification d'autorisation AVANT de charger les données sensibles
    const rawBooking = await Booking.findById(id)
      .select("vehicle driver activity part client adminValidation")
      .populate("vehicle", "owner")
      .populate("driver",  "owner")
      .populate("activity", "owner")
      .populate("part", "owner");

    if (!rawBooking) return res.status(404).json({ message: "Commande introuvable." });

    if (!agitEnAdmin(req, "bookings")) {
      const uid      = req.user._id.toString();
      const vOwner   = rawBooking.vehicle?.owner?._id?.toString() || rawBooking.vehicle?.owner?.toString();
      const dOwner   = rawBooking.driver?.owner?._id?.toString()  || rawBooking.driver?.owner?.toString();
      const aOwner   = rawBooking.activity?.owner?._id?.toString() || rawBooking.activity?.owner?.toString() || rawBooking.part?.owner?._id?.toString() || rawBooking.part?.owner?.toString();
      const clientId = rawBooking.client?.toString();
      const hasAccess = (vOwner && vOwner === uid) || (dOwner && dOwner === uid) || (aOwner && aOwner === uid) || (clientId && clientId === uid);
      if (!hasAccess) return res.status(403).json({ message: "Accès refusé." });
    }

    // Charger les données complètes uniquement après autorisation vérifiée
    // Les partenaires ne voient PAS les données OCR biométriques du client
    const isAdmin = agitEnAdmin(req, "bookings");
    const uid = req.user._id.toString();
    const vOwner = rawBooking.vehicle?.owner?._id?.toString() || rawBooking.vehicle?.owner?.toString();
    const dOwner = rawBooking.driver?.owner?._id?.toString()  || rawBooking.driver?.owner?.toString();
    const aOwner = rawBooking.activity?.owner?._id?.toString() || rawBooking.activity?.owner?.toString() || rawBooking.part?.owner?._id?.toString() || rawBooking.part?.owner?.toString();
    const isPartnerOwner = (vOwner && vOwner === uid) || (dOwner && dOwner === uid) || (aOwner && aOwner === uid);

    // Gate admin obligatoire (audit 2026-08) : seule la branche PARTENAIRE est
    // bloquée tant que l'admin n'a pas validé — le client doit toujours
    // pouvoir consulter sa propre demande, même en attente.
    if (!isAdmin && isPartnerOwner && rawBooking.adminValidation?.status !== "approved") {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const clientFields = isAdmin
      ? "firstName lastName email phone kycStatus kycScore kycBadge kycOcrData kycFaceMatchScore driverLicenseOcr emailVerified phoneVerified"
      : isPartnerOwner
        ? "firstName lastName email phone kycStatus emailVerified phoneVerified"  // pas les données biométriques
        : "firstName lastName email phone kycStatus";

    // Documents liés à la réservation (restructuration 2026-09) — transmis au
    // partenaire propriétaire pour qu'il n'ait jamais à les redemander, et à
    // l'admin en cas de litige. Le selfie reste un artefact biométrique
    // KYC-only, jamais exposé au partenaire.
    const docSelect = isAdmin
      ? "+clientKycSnapshot.frontImage +clientKycSnapshot.backImage +clientKycSnapshot.licenseFrontImage +clientKycSnapshot.licenseBackImage +clientKycSnapshot.selfie"
      : isPartnerOwner
        ? "+clientKycSnapshot.frontImage +clientKycSnapshot.backImage +clientKycSnapshot.licenseFrontImage +clientKycSnapshot.licenseBackImage"
        : null;

    let bookingQuery = Booking.findById(id);
    if (docSelect) bookingQuery = bookingQuery.select(docSelect);
    const booking = await bookingQuery
      .populate("client",   clientFields)
      .populate("vehicle",  "title marque modele owner images pricePerDay contactNom contactTel prixDevise")
      .populate("driver",   "firstName lastName phone owner tarif")
      .populate("activity", "title activityType owner images price priceUnit")
      .populate("part", "title category owner images price saleMode")
      .populate("payment",  "method status amount devise createdAt")
      .populate("contract", "reference status createdAt");

    // Les documents d'identité sont désormais déposés en PRIVÉ sur ImageKit
    // (voir config/imagekit.js) : leur URL n'est lisible que signée, et pour un
    // temps limité. La signature se fait ICI, à la lecture, jamais en base —
    // une URL signée expire. Les fichiers déposés AVANT ce changement sont
    // publics et traversent la signature sans dommage.
    const payload = decryptClientInfo(booking);
    if (!isAdmin) masquerContactsReservation(payload, isPartnerOwner ? "partenaire" : "client");
    if (payload.clientKycSnapshot) {
      for (const field of ["frontImage", "backImage", "licenseFrontImage", "licenseBackImage", "selfie"]) {
        if (payload.clientKycSnapshot[field]) {
          payload.clientKycSnapshot[field] = signedDocumentUrl(payload.clientKycSnapshot[field]);
        }
      }
    }
    res.json({ booking: payload });
  } catch (err) {
    logger.error("getBookingDetail:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 11. VÉRIFICATION KYC MANUELLE PAR LE PARTENAIRE — PATCH /:id/partner-kyc-verify
// ═══════════════════════════════════════════════════════════════════════════════
export const partnerVerifyKyc = async (req, res) => {
  try {
    const { id } = req.params;
    const { decision, note } = req.body; // decision: "verifie" | "rejete"

    if (!["verifie", "rejete"].includes(decision)) {
      return res.status(400).json({ message: "decision doit être 'verifie' ou 'rejete'." });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    const booking = await Booking.findById(id)
      .populate("vehicle", "owner")
      .populate("driver",  "owner")
      .populate("activity", "owner")
      .populate("part", "owner");
    if (!booking) return res.status(404).json({ message: "Commande introuvable." });

    const _vOwnerId = booking.vehicle?.owner?._id?.toString() || booking.vehicle?.owner?.toString();
    const _dOwnerId  = booking.driver?.owner?._id?.toString()  || booking.driver?.owner?.toString();
    const _aOwnerId  = booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString() || booking.part?.owner?._id?.toString() || booking.part?.owner?.toString();
    const _userId    = req.user._id.toString();
    const isOwner = (_vOwnerId && _vOwnerId === _userId) || (_dOwnerId && _dOwnerId === _userId) || (_aOwnerId && _aOwnerId === _userId);

    if (!agitEnAdmin(req, "bookings") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    booking.partnerKycVerification = {
      status:     decision,
      verifiedBy: req.user._id,
      verifiedAt: new Date(),
      note:       note || null,
    };
    await booking.save();

    if (booking.client && decision === "rejete") {
      await notify(
        booking.client,
        "system",
        "⚠️ Vérification identité",
        `Le partenaire a signalé un problème avec votre pièce d'identité sur la réservation ${booking.reference}. Contactez le support.`,
        "/dashboard"
      );
    }

    res.json({
      booking,
      message: decision === "verifie"
        ? "Identité client vérifiée en présentiel."
        : "Identité client rejetée — client notifié.",
    });
  } catch (err) {
    logger.error("partnerVerifyKyc:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8d-bis. ALTERNATIVE PARTENAIRE — Booking Engine (2026-09)
// ═══════════════════════════════════════════════════════════════════════════════
// Fins wrappers HTTP autour de bookingActionService.js — jamais de logique de
// transition dupliquée ici (voir la même fonction invoquée par le webhook
// WhatsApp, server/controllers/whatsappController.js).
export const proposeBookingAlternative = async (req, res) => {
  const { proposeAlternative } = await import("../services/bookingActionService.js");
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: "Commande introuvable." });
  // Faille CRITIQUE corrigée (audit sécurité 2026-09) — AFFECTATION EN MASSE.
  // Le `...req.body` était étalé APRÈS `bookingId` et `actorId` : le client
  // pouvait donc réécrire les deux. En envoyant `actorId: null`, il neutralisait
  // le contrôle de propriété (`if (actorId && ownerId && ...)`) ; en envoyant
  // `bookingId`, il visait la réservation de quelqu'un d'autre. Résultat : un
  // compte client quelconque proposait une « alternative » à 1 € avec SON
  // véhicule sur la réservation d'un tiers, notification signée VIT AUTO à
  // l'appui — et si le client acceptait, le montant et le véhicule étaient
  // réellement remplacés. Les paramètres sont désormais nommés un par un.
  const result = await proposeAlternative({
    bookingId: id,
    actorId:   req.user._id,
    source:    "DASHBOARD",
    proposedVehicleId: req.body?.proposedVehicleId,
    proposedStartDate: req.body?.proposedStartDate,
    proposedEndDate:   req.body?.proposedEndDate,
    proposedPrice:     req.body?.proposedPrice,
    note:              req.body?.note,
  });
  res.status(result.statusCode).json(result.body);
};

export const respondBookingAlternative = async (req, res) => {
  const { respondToAlternative } = await import("../services/bookingActionService.js");
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: "Commande introuvable." });
  const result = await respondToAlternative({
    bookingId: id,
    clientId:  req.user._id,
    accept:    !!req.body.accept,
  });
  res.status(result.statusCode).json(result.body);
};

// ── Suivi de livraison (Booking Engine, 2026-09) ──────────────────────────
// Fins wrappers HTTP — voir bookingActionService.js, même fonction appelée
// par le webhook WhatsApp (whatsappController.handleInteractiveButton).
export const markBookingVehicleOnTheWay = async (req, res) => {
  const { markVehicleOnTheWay } = await import("../services/bookingActionService.js");
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: "Commande introuvable." });
  const result = await markVehicleOnTheWay({ bookingId: id, actorId: req.user._id, source: "DASHBOARD" });
  res.status(result.statusCode).json(result.body);
};

export const markBookingVehicleDelivered = async (req, res) => {
  const { markVehicleDelivered } = await import("../services/bookingActionService.js");
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: "Commande introuvable." });
  const result = await markVehicleDelivered({ bookingId: id, actorId: req.user._id, source: "DASHBOARD" });
  res.status(result.statusCode).json(result.body);
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8e. MODIFICATION DES DATES PAR LE CLIENT — PATCH /:id/modify
// ═══════════════════════════════════════════════════════════════════════════════
// Jusqu'ici un client ne pouvait que tout annuler puis recommencer une nouvelle
// réservation — aucun moyen de simplement changer les dates d'une location pas
// encore commencée. Manque réel trouvé en audit.
export const modifyBookingDates = async (req, res) => {
  try {
    const { id } = req.params;
    const { startDate, endDate } = req.body;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }

    const booking = await Booking.findById(id).populate("vehicle");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "location") {
      return res.status(400).json({ message: "Seules les locations peuvent être modifiées." });
    }

    const userId = req.user?.id || req.user?._id;
    const isOwnerById    = booking.client && booking.client.toString() === userId?.toString();
    const isOwnerByEmail = !booking.client && req.user?.emailVerified === true
      && booking.clientInfo?.email?.toLowerCase() === req.user?.email?.toLowerCase();
    // Bug réel corrigé (audit) : réservé au client uniquement, aucune branche
    // admin — depuis que les appels client passent par le service client VIT
    // AUTO centralisé (plus jamais directement chez le partenaire), l'admin
    // doit pouvoir agir à la place d'un client qui appelle pour modifier sa
    // réservation. Même pattern que isOwner||admin déjà utilisé partout
    // ailleurs dans ce fichier (updateBookingStatus, claimCaution...).
    if (!isOwnerById && !isOwnerByEmail && !agitEnAdmin(req, "bookings")) {
      return res.status(403).json({ message: "Accès refusé à cette réservation." });
    }

    if (!["pending", "confirmed"].includes(booking.status)) {
      return res.status(409).json({ message: `Impossible de modifier une réservation avec le statut "${booking.status}".` });
    }

    const newStart = new Date(startDate);
    const newEnd   = new Date(endDate);
    if (isNaN(newStart.getTime()) || isNaN(newEnd.getTime()) || newEnd <= newStart) {
      return res.status(400).json({ message: "Dates invalides (fin après début requis)." });
    }
    if (newStart < new Date()) {
      return res.status(400).json({ message: "La nouvelle date de début ne peut pas être dans le passé." });
    }

    const days = Math.max(1, Math.round((newEnd - newStart) / 86400000));
    const newMontantBase = computeLocationTotal(await annonceDansDevise(booking.vehicle, booking.devise), newStart, days);
    const priceDelta = newMontantBase - (booking.montantBase || 0);
    // La remise fidélité accordée à la réservation reste acquise : sans elle,
    // changer de dates faisait repayer le plein tarif alors que les points
    // restaient dépensés (audit du 2026-10-05). Même formule qu'à la création.
    const newMontantTotal = arrondirLocal(Math.max(newMontantBase + (booking.montantOptions || 0) + (booking.location.deliveryFee || 0) - (booking.loyaltyDiscount || 0), 0), booking.devise || "USD");
    const newCommissionAmount = arrondirLocal(assietteCommission(booking, newMontantTotal) * (booking.commissionRate || 0), booking.devise || "USD");

    // Contrôle de chevauchement + écriture dans une transaction — même pattern
    // que createBooking (bug réel corrigé en audit) : le contrôle précédent
    // (findOne puis booking.save() séparés) laissait une fenêtre où deux
    // requêtes concurrentes (modification + nouvelle réservation sur la
    // période juste après) passaient toutes deux le contrôle avant qu'aucune
    // n'ait écrit, aboutissant à une double occupation du même véhicule.
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const conflict = await Booking.findOne({
          _id:     { $ne: booking._id },
          vehicle: booking.vehicle._id,
          status:  { $in: ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"] },
          "location.startDate": { $lt: newEnd },
          "location.endDate":   { $gt: newStart },
        }).session(session);
        if (conflict) {
          throw Object.assign(new Error("VEHICLE_CONFLICT"), { conflict });
        }
        booking.location.startDate = newStart;
        booking.location.endDate   = newEnd;
        booking.location.days      = days;
        booking.montantBase  = newMontantBase;
        booking.montantTotal = newMontantTotal;
        booking.commissionAmount = newCommissionAmount;
        booking.fraisService = await fraisServiceAuReglement(booking); // à la charge du client (Q7)
        booking.partnerPayout    = Math.max(newMontantTotal - newCommissionAmount, 0);
        await booking.save({ session });
      });
    } catch (txErr) {
      if (txErr.conflict) {
        return res.status(409).json({ message: "Le véhicule est déjà réservé sur ces nouvelles dates." });
      }
      throw txErr;
    } finally {
      await session.endSession();
    }

    emitBookingUpdate(booking);
    await syncVehicleAvailability(booking.vehicle._id);

    const ownerId = booking.vehicle.owner;
    if (ownerId) {
      await notify(ownerId, "system", "📅 Dates de réservation modifiées",
        `Le client a modifié les dates de la réservation ${booking.reference || ""} (${days} jour(s), du ${newStart.toLocaleDateString("fr-FR")} au ${newEnd.toLocaleDateString("fr-FR")}).`,
        "/vendor/dashboard");
    }

    res.json({ booking, priceDelta });
  } catch (err) {
    logger.error("modifyBookingDates:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 8f. PROLONGATION DE LOCATION — PATCH /:id/extend
// ═══════════════════════════════════════════════════════════════════════════════
// Distinct de modifyBookingDates ci-dessus : celle-ci ne permet de changer les
// dates qu'AVANT le début de la location ("pending"/"confirmed"). Un client qui
// a déjà pris possession du véhicule (location en cours) n'avait jusqu'ici
// aucun moyen de simplement ajouter des jours — seule option : contacter le
// partenaire hors plateforme. extendBooking ne touche jamais la date de début,
// uniquement la date de fin, et reste utilisable jusqu'à la remise du véhicule.
const EXTENDABLE_STATUSES = [
  "pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived",
];

export const extendBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { newEndDate } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }

    const booking = await Booking.findById(id).populate("vehicle");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "location") {
      return res.status(400).json({ message: "Seules les locations peuvent être prolongées." });
    }

    const userId = req.user?.id || req.user?._id;
    const isOwnerById    = booking.client && booking.client.toString() === userId?.toString();
    const isOwnerByEmail = !booking.client && req.user?.emailVerified === true
      && booking.clientInfo?.email?.toLowerCase() === req.user?.email?.toLowerCase();
    // Admin peut agir à la place d'un client qui appelle le service client
    // centralisé — voir modifyBookingDates ci-dessus pour le même correctif.
    if (!isOwnerById && !isOwnerByEmail && !agitEnAdmin(req, "bookings")) {
      return res.status(403).json({ message: "Accès refusé à cette réservation." });
    }

    if (!EXTENDABLE_STATUSES.includes(booking.status)) {
      return res.status(409).json({ message: `Impossible de prolonger une réservation avec le statut "${booking.status}".` });
    }

    const currentEnd = new Date(booking.location.endDate);
    const newEnd = new Date(newEndDate);
    if (isNaN(newEnd.getTime()) || newEnd <= currentEnd) {
      return res.status(400).json({ message: "La nouvelle date de fin doit être postérieure à la date de fin actuelle." });
    }

    const totalDays = Math.max(1, Math.round((newEnd - new Date(booking.location.startDate)) / 86400000));
    const addedDays  = totalDays - (booking.location.days || 0);
    const newMontantBase = computeLocationTotal(await annonceDansDevise(booking.vehicle, booking.devise), new Date(booking.location.startDate), totalDays);
    const priceDelta = newMontantBase - (booking.montantBase || 0);
    // Remise fidélité conservée (voir modifyBookingDates).
    const newMontantTotal = arrondirLocal(Math.max(newMontantBase + (booking.montantOptions || 0) + (booking.location.deliveryFee || 0) - (booking.loyaltyDiscount || 0), 0), booking.devise || "USD");
    const newCommissionAmount = arrondirLocal(assietteCommission(booking, newMontantTotal) * (booking.commissionRate || 0), booking.devise || "USD");

    // Contrôle de chevauchement + écriture dans une transaction — même
    // correctif que modifyBookingDates ci-dessus (bug réel corrigé en audit) :
    // un autre client pourrait déjà avoir réservé ce véhicule juste après la
    // fin initiale prévue, la prolongation ne doit jamais l'écraser, y compris
    // sous requêtes concurrentes.
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const conflict = await Booking.findOne({
          _id:     { $ne: booking._id },
          vehicle: booking.vehicle._id,
          status:  { $in: ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"] },
          "location.startDate": { $lt: newEnd },
          "location.endDate":   { $gt: currentEnd },
        }).session(session);
        if (conflict) {
          throw Object.assign(new Error("VEHICLE_CONFLICT"), { conflict });
        }
        booking.location.endDate = newEnd;
        booking.location.days    = totalDays;
        booking.montantBase  = newMontantBase;
        booking.montantTotal = newMontantTotal;
        booking.commissionAmount = newCommissionAmount;
        booking.fraisService = await fraisServiceAuReglement(booking); // à la charge du client (Q7)
        booking.partnerPayout    = Math.max(newMontantTotal - newCommissionAmount, 0);
        // Un solde déjà réglé en ligne ne couvre pas les jours ajoutés — le
        // supplément reste dû (encaissé au retrait/à la restitution, comme le
        // reste de la plateforme le fait déjà pour les paiements en espèces).
        if (booking.isPaid && priceDelta > 0) booking.isPaid = false;
        await booking.save({ session });
      });
    } catch (txErr) {
      if (txErr.conflict) {
        return res.status(409).json({
          message: "Le véhicule est déjà réservé juste après la fin actuelle de votre location — prolongation impossible sur cette période.",
          conflict: { startDate: txErr.conflict.location.startDate, endDate: txErr.conflict.location.endDate },
        });
      }
      throw txErr;
    } finally {
      await session.endSession();
    }

    emitBookingUpdate(booking);
    await syncVehicleAvailability(booking.vehicle._id);

    const ownerId = booking.vehicle.owner;
    if (ownerId) {
      await notify(ownerId, "system", "📅 Location prolongée",
        `Le client a prolongé la réservation ${booking.reference || ""} de ${addedDays} jour(s), nouvelle fin le ${newEnd.toLocaleDateString("fr-FR")}.`,
        "/vendor/dashboard");
    }

    res.json({ booking, addedDays, priceDelta });
  } catch (err) {
    logger.error("extendBooking:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 9. ANNULATION CLIENT — PATCH /:id/cancel
// ═══════════════════════════════════════════════════════════════════════════════
export const cancelBookingByClient = async (req, res) => {
  try {
    const { id } = req.params;
    const { reasonCode, reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }
    // Motif catégorisé obligatoire (le texte libre reste facultatif) — voir
    // constants/bookingCancelReasons.js. Avant ce correctif, "reason" était un
    // texte libre optionnel : aucune trace exploitable des motifs d'annulation.
    if (!CLIENT_CANCEL_REASON_CODES.includes(reasonCode)) {
      return res.status(400).json({
        message: "Veuillez sélectionner un motif d'annulation.",
        allowedReasonCodes: CLIENT_CANCEL_REASON_CODES,
      });
    }

    const booking = await Booking.findById(id)
      .populate("vehicle", "title owner")
      .populate("driver",  "firstName lastName owner")
      .populate("activity", "title owner")
      .populate("part", "title owner");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });

    // Vérifie que c'est bien le client de cette réservation
    // Fallback email si booking.client est null (réservation invité, sans compte) —
    // n'accorde la propriété que si l'email du compte authentifié est VÉRIFIÉ,
    // sinon n'importe qui pourrait créer un compte avec l'email d'un client
    // invité (jamais confirmé) et s'approprier sa réservation. Faille réelle
    // trouvée en audit de sécurité (2026-07).
    const userId = req.user?.id || req.user?._id;
    const isOwnerById    = booking.client && booking.client.toString() === userId?.toString();
    const isOwnerByEmail = !booking.client && req.user?.emailVerified === true
      && booking.clientInfo?.email?.toLowerCase() === req.user?.email?.toLowerCase();
    // Admin peut agir à la place d'un client qui appelle le service client
    // centralisé — voir modifyBookingDates ci-dessus pour le même correctif.
    if (!isOwnerById && !isOwnerByEmail && !agitEnAdmin(req, "bookings")) {
      return res.status(403).json({ message: "Accès refusé à cette réservation." });
    }

    // On ne peut annuler que les réservations non-commencées
    // Pièce (2026-12-13) : annulable tant qu'elle n'est pas expédiée, donc
    // aussi en préparation ; après l'expédition, la politique de retour du
    // vendeur s'applique (fiche pièce).
    // Chauffeur changé par la société (24/12/2026) : le client qui découvre le
    // changement tard peut encore annuler pendant que le chauffeur est en route.
    const chauffeurRemplace = booking.type === "chauffeur" && booking.chauffeur?.intervenant?.annulationGratuite === true;
    const cancellableStatuses = booking.type === "piece" || chauffeurRemplace ? ["pending", "confirmed", "preparing"] : ["pending", "confirmed"];
    if (!cancellableStatuses.includes(booking.status)) {
      return res.status(409).json({
        message: booking.type === "piece" && ["in_progress", "waiting_client_validation", "completed"].includes(booking.status)
          ? "La pièce est déjà expédiée : l'annulation n'est plus possible, la politique de retour du vendeur s'applique."
          : `Impossible d'annuler une réservation avec le statut "${booking.status}".`,
      });
    }

    const statutAvant = booking.status;

    // Transition atomique — le statut source fait partie du filtre de l'update
    // lui-même (bug réel corrigé en audit) : sans ça, un client qui annule au
    // moment exact où le partenaire confirme/modifie la même réservation
    // (deux lectures passant chacune leur contrôle de statut avant qu'aucune
    // n'ait écrit) pouvait produire un état final incohérent avec ce qui a
    // été notifié à l'une des deux parties.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: { $in: cancellableStatuses } },
      {
        $set: {
          status: "cancelled",
          cancelledAt: new Date(),
          cancelReasonCode: reasonCode,
          cancelReason: reason ? String(reason).trim().slice(0, 500) : null,
          cancelledBy: "client",
        },
      },
      { returnDocument: "after" }
    );
    if (!updated) {
      return res.status(409).json({ message: "Cette réservation a déjà changé de statut entre-temps." });
    }
    booking.status = updated.status;
    booking.cancelledAt = updated.cancelledAt;
    await restituerStockPiece(booking).catch(nonBloquant("bookingController"));

    emitBookingUpdate(booking); // ← temps réel partenaire
    await syncVehicleAvailability(booking.vehicle?._id || booking.vehicle);

    const reasonLabel = CLIENT_CANCEL_REASONS_MAP[reasonCode] || reasonCode;

    // Notifier le partenaire (propriétaire véhicule, chauffeur OU activité selon le type de commande)
    const cancelOwnerId = booking.vehicle?.owner || booking.driver?.owner || booking.activity?.owner || booking.part?.owner;
    if (cancelOwnerId) {
      await notify(
        cancelOwnerId,
        "warning",
        `${MotTransaction(booking)} annulée`,
        `Le client a annulé la ${motTransaction(booking)} ${booking.reference || id}. Motif : ${reasonLabel}${reason ? ` — ${reason}` : ""}`,
        "/vendor/dashboard"
      );
    }

    // Lot 8 (décision Q3 du 2026-11-28) : calcul et proposition du
    // remboursement d'après la politique acceptée — jamais d'exécution
    // automatique (voir services/payment/annulation.js).
    await proposerRemboursement(booking, { par: "client", motif: reasonCode, statutAvant });

    res.json({ success: true, message: `${MotTransaction(booking)} annulée.`, status: "cancelled" });
  } catch (err) {
    logger.error("cancelBookingByClient:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// MISSION CHAUFFEUR — confirmation d'arrivée + fin de mission par le CLIENT
// ═══════════════════════════════════════════════════════════════════════════════
// Contrairement au reste du pipeline (préparation/en route/etc., piloté par le
// partenaire via updateBookingStatus), ces deux étapes sont déclenchées par le
// CLIENT ("l'employeur") lui-même : c'est lui qui constate que le chauffeur est
// arrivé, puis lui qui clôt la mission — d'où deux routes dédiées plutôt qu'un
// réemploi de la machine à états générique (VALID_TRANSITIONS), qui ne connaît
// que des transitions pilotées par le partenaire ou le client-via-validation de
// transaction (waiting_client_validation). Réservé au type "chauffeur" : sans
// objet pour une location/vente/essai.

const requireClientOwnership = (booking, req) => {
  if (agitEnAdmin(req, "bookings")) return true; // service client centralisé, voir modifyBookingDates
  const userId = req.user?.id || req.user?._id;
  const isOwnerById    = booking.client && booking.client.toString() === userId?.toString();
  // `emailVerified === true` OBLIGATOIRE (audit sécurité 2026-09) : les trois
  // autres implémentations du même contrôle dans ce fichier (modifyBookingDates,
  // extendBooking, cancelBookingByClient) l'exigent, pas celle-ci. Sans elle,
  // il suffisait de créer un compte avec l'adresse d'une victime — sans jamais
  // la confirmer — pour piloter ses réservations invité, dont completeMission
  // qui positionne `isPaid` et déclenche le versement au partenaire.
  const isOwnerByEmail = !booking.client
    && req.user?.emailVerified === true
    && booking.clientInfo?.email?.toLowerCase() === req.user?.email?.toLowerCase();
  return isOwnerById || isOwnerByEmail;
};

// ── Le client confirme que le chauffeur est arrivé (démarrage de la mission) ──
export const markDriverArrived = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }

    const booking = await Booking.findById(id).populate("driver", "firstName lastName owner");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "chauffeur") {
      return res.status(400).json({ message: "Réservé aux missions chauffeur." });
    }
    if (!requireClientOwnership(booking, req)) {
      return res.status(403).json({ message: "Accès refusé à cette réservation." });
    }
    // Parcours unique (constants/parcoursChauffeur.js, 2026-12-10) : « mon
    // chauffeur est là » = le client est pris en charge = mission en cours,
    // exactement l'étape « Client à bord » du chauffeur. L'ancien statut
    // driver_arrived n'est plus écrit (il reste lu pour les missions passées).
    if (booking.status === "in_progress" || booking.status === "driver_arrived") {
      return res.json({ booking, message: "Mission déjà en cours." });
    }
    if (!["confirmed", "preparing"].includes(booking.status)) {
      return res.status(409).json({ message: `Impossible de confirmer l'arrivée du chauffeur depuis le statut "${booking.status}".` });
    }
    const attente = booking.status === "confirmed" ? tropTot("in_progress", booking.chauffeur?.date) : null;
    if (attente) {
      return res.status(409).json({ code: "TROP_TOT", disponibleA: attente, message: `La mission commence plus tard : vous pourrez confirmer l'arrivée du chauffeur à partir de ${attente.toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" })}.` });
    }

    booking.status = "in_progress";
    // Le trajet vers le client est fini : la position n'a plus à être visible.
    if (booking.suiviLivraison?.position?.lat != null) {
      booking.suiviLivraison.position = undefined;
      booking.suiviLivraison.partageActif = false;
    }
    await booking.save();
    emitBookingUpdate(booking);

    const driverOwnerId = booking.driver?.owner;
    if (driverOwnerId) {
      await notify(driverOwnerId, "system", "📍 Arrivée confirmée par le client",
        `Le client a confirmé votre arrivée : la mission ${booking.reference || ""} est en cours.`, "/vendor/dashboard");
    }
    await Booking.findByIdAndUpdate(booking._id, { $push: { auditTrail: { action: "status_in_progress", actorType: "CLIENT", actorId: req.user._id, source: req.source || "DASHBOARD" } } }).catch(nonBloquant("bookingController"));

    res.json({ booking, message: "Arrivée du chauffeur confirmée : mission en cours." });
  } catch (err) {
    logger.error("markDriverArrived:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Le client clôt la mission une fois terminée ────────────────────────────────
export const completeMission = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }

    const booking = await Booking.findById(id).populate("driver", "firstName lastName owner");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "chauffeur") {
      return res.status(400).json({ message: "Réservé aux missions chauffeur." });
    }
    if (!requireClientOwnership(booking, req)) {
      return res.status(403).json({ message: "Accès refusé à cette réservation." });
    }
    if (!["in_progress", "driver_arrived"].includes(booking.status)) {
      return res.status(409).json({ message: "La mission n'a pas encore commencé : confirmez d'abord l'arrivée du chauffeur." });
    }
    // Lot D (test réel du 2026-12-11) : pas de clôture avant l'heure prévue de
    // la mission — la mission de test avait été close par le client avant même
    // l'heure de prise en charge. Ce chemin est réservé au client ;
    // l'administration clôt par sa propre route.
    const debutPrevu = booking.chauffeur?.date ? new Date(booking.chauffeur.date) : null;
    if (debutPrevu && Date.now() < debutPrevu.getTime()) {
      const quand = debutPrevu.toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" });
      return res.status(409).json({ code: "TROP_TOT", disponibleA: debutPrevu,
        message: `La mission est prévue le ${quand} : vous pourrez la clore une fois qu'elle aura eu lieu.` });
    }

    booking.status = "completed";
    booking.isPaid = true;
    booking.paidAt = booking.paidAt || new Date();
    await booking.save();
    emitBookingUpdate(booking);
    // Trace d'audit : la clôture par le client n'en laissait aucune.
    await Booking.findByIdAndUpdate(booking._id, { $push: { auditTrail: { action: "status_completed", actorType: "CLIENT", actorId: req.user._id, source: req.source || "DASHBOARD" } } }).catch(nonBloquant("bookingController"));

    // Compteur affiché au partenaire (carte "Mes chauffeurs") — resté à 0 en
    // permanence jusqu'ici, jamais incrémenté nulle part (bug réel trouvé en audit).
    if (booking.driver?._id) {
      await Driver.updateOne({ _id: booking.driver._id }, { $inc: { missionsTotal: 1 } });
    }

    const driverOwnerId = booking.driver?.owner;
    if (driverOwnerId) {
      await notify(driverOwnerId, "driver_completed", "🏁 Mission terminée",
        `Le client a marqué la mission ${booking.reference || ""} comme terminée.`, "/vendor/dashboard");
    }
    schedulePostServiceSurvey(booking);
    issueServiceInvoice(booking);
    await recordPartnerPayout(booking);
    await awardLoyaltyPoints(booking);

    res.json({ booking, message: "Mission terminée." });
  } catch (err) {
    logger.error("completeMission:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// WORKFLOW PARTENAIRE : TRAITER LA CAUTION AU RETOUR (PATCH /:id/caution)
// ═══════════════════════════════════════════════════════════════════════════════
// Réservé aux locations, une fois la commande terminée (le véhicule a été
// restitué à ce stade dans le flux existant — voir validateTransaction/
// adminForceComplete). Une seule décision par réservation : pas de correction
// après coup pour éviter toute contestation sur un montant déjà notifié au client.
/**
 * État des lieux photo au départ ou au retour d'une location.
 *
 * Outil du palier Business (`etatDesLieux`). Ce qu'il change : `claimCaution`
 * permettait de retenir sur la caution sans qu'aucune preuve existe — parole
 * contre parole, et une administration qui arbitre à l'aveugle. Deux relevés
 * horodatés rendent la retenue défendable, et la contestation aussi.
 *
 * Idempotent par moment : un relevé déjà fait n'est pas écrasé. Le refaire
 * effacerait précisément ce qu'il sert à prouver — si le partenaire s'est
 * trompé, l'administration corrige, pas lui.
 */
export const enregistrerEtatDesLieux = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }
    const moment = String(req.body?.moment || "").trim();
    if (!["depart", "retour"].includes(moment)) {
      return res.status(400).json({ message: "Moment invalide : « depart » ou « retour »." });
    }

    const booking = await Booking.findById(id).populate("vehicle", "owner title");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "location") {
      return res.status(400).json({ message: "L'état des lieux ne s'applique qu'aux locations." });
    }

    const ownerId = booking.vehicle?.owner?._id?.toString() || booking.vehicle?.owner?.toString();
    if (!agitEnAdmin(req, "bookings") && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    if (booking.etatDesLieux?.[moment]?.faitLe) {
      return res.status(409).json({
        message: moment === "depart"
          ? "L'état des lieux de départ a déjà été enregistré."
          : "L'état des lieux de retour a déjà été enregistré.",
      });
    }
    // Le retour sans le départ ne prouve rien : on ne peut pas comparer un
    // état à un état qui n'a jamais été relevé.
    if (moment === "retour" && !booking.etatDesLieux?.depart?.faitLe) {
      return res.status(409).json({
        message: "Enregistrez d'abord l'état des lieux de départ — sans lui, celui du retour ne prouve rien.",
      });
    }

    const brut = Array.isArray(req.body.photos) ? req.body.photos.filter(Boolean).slice(0, 12) : [];
    if (brut.length === 0) {
      return res.status(400).json({ message: "Au moins une photo est requise : c'est tout l'objet d'un état des lieux." });
    }
    // Dossier PRIVÉ : un état des lieux montre des plaques, parfois les
    // affaires du client, et reste accessible longtemps après la location.
    // Les deux parties sont authentifiées — une URL signée suffit.
    const photos = await uploadBase64Images(brut, FOLDERS.bookingDocs);

    const nombreOuNull = (v, max) => {
      if (v === undefined || v === null || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && (max == null || n <= max) ? n : undefined;
    };
    const kilometrage = nombreOuNull(req.body.kilometrage);
    const carburant   = nombreOuNull(req.body.carburant, 100);
    if (kilometrage === undefined) return res.status(400).json({ message: "Kilométrage invalide." });
    if (carburant === undefined)   return res.status(400).json({ message: "Niveau de carburant invalide (0 à 100 %)." });

    // Écriture conditionnelle : deux enregistrements simultanés ne peuvent pas
    // se superposer, et le premier arrivé fait foi.
    const maj = await Booking.updateOne(
      { _id: id, [`etatDesLieux.${moment}.faitLe`]: null },
      { $set: { [`etatDesLieux.${moment}`]: {
        photos, kilometrage, carburant,
        notes: String(req.body.notes || "").trim().slice(0, 1000) || null,
        faitLe: new Date(), parQui: req.user._id,
      } } }
    );
    if (maj.modifiedCount !== 1) {
      return res.status(409).json({ message: "L'état des lieux vient d'être enregistré par ailleurs." });
    }

    const apres = await Booking.findById(id).select("etatDesLieux").lean();
    res.json({ etatDesLieux: apres.etatDesLieux });
  } catch (err) {
    logger.error("enregistrerEtatDesLieux:", err);
    res.status(500).json({ message: "Erreur lors de l'enregistrement de l'état des lieux." });
  }
};

/**
 * Capacité restante d'une activité sur un créneau, hors une réservation donnée.
 *
 * Extraite pour que le REPORT vérifie exactement ce que vérifie la création :
 * deux calculs de capacité finiraient par diverger, et un report créerait le
 * surbooking que la création interdit.
 */
async function capaciteRestante(activity, debut, fin, exclureBookingId = null) {
  const filtre = {
    activity: activity._id,
    status:   { $in: activeStatusesGeneric },
    "activite.date":    { $lt: fin },
    "activite.dateFin": { $gt: debut },
  };
  if (exclureBookingId) filtre._id = { $ne: exclureBookingId };
  const chevauchantes = await Booking.find(filtre).select("activite.participants");
  const pris = chevauchantes.reduce((sum, b) => sum + (b.activite?.participants || 1), 0);
  return (activity.capacity || 0) - pris;
}

/**
 * Le partenaire propose une nouvelle date pour une séance.
 *
 * Outil du palier Business (`reportSeance`). Une sortie annulée pour météo ne
 * rapporte rien — le client est remboursé, le partenaire a mobilisé matériel
 * et équipe pour rien. Une sortie reportée se facture.
 *
 * Le partenaire PROPOSE, le client dispose : déplacer unilatéralement une
 * séance payée reviendrait à confisquer le paiement.
 */
export const proposerReportSeance = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }
    const booking = await Booking.findById(id).populate("activity", "owner title capacity durationMinutes essaiDurationMinutes blackoutDates");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "activite") {
      return res.status(400).json({ message: "Le report ne s'applique qu'aux activités." });
    }

    const ownerId = booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString();
    if (!agitEnAdmin(req, "bookings") && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    // Une séance déjà conclue ou annulée n'a plus rien à reporter.
    if (!["pending", "confirmed", "preparing", "ready"].includes(booking.status)) {
      return res.status(409).json({ message: "Cette séance ne peut plus être reportée." });
    }
    if (booking.activite?.report?.proposeLe && !booking.activite.report.refuseLe && !booking.activite.report.accepteLe) {
      return res.status(409).json({ message: "Un report est déjà proposé et attend la réponse du client." });
    }

    const nouvelleDate = req.body?.nouvelleDate ? new Date(req.body.nouvelleDate) : null;
    if (!nouvelleDate || isNaN(nouvelleDate.getTime())) {
      return res.status(400).json({ message: "Nouvelle date invalide." });
    }
    if (nouvelleDate <= new Date()) {
      return res.status(400).json({ message: "La nouvelle date doit être dans le futur." });
    }
    const motif = ["meteo", "materiel", "effectif", "autre"].includes(req.body?.motif) ? req.body.motif : "autre";

    const duree = (booking.activite?.essai
      ? (booking.activity.essaiDurationMinutes || 30)
      : (booking.activity.durationMinutes || 60)) * 60000;
    const fin = new Date(nouvelleDate.getTime() + duree);

    // Congés du partenaire : reporter DANS ses propres congés n'aurait aucun sens.
    const enConges = (booking.activity.blackoutDates || []).some(
      (b) => new Date(b.start) < fin && new Date(b.end) > nouvelleDate
    );
    if (enConges) {
      return res.status(409).json({ message: "Cette date tombe sur une période que vous avez bloquée." });
    }

    // Même contrôle de capacité qu'à la création, en s'excluant soi-même :
    // sans lui, un report créerait le surbooking que la création interdit.
    const participants = booking.activite?.participants || 1;
    const restante = await capaciteRestante(booking.activity, nouvelleDate, fin, booking._id);
    if (participants > restante) {
      return res.status(409).json({ message: `Capacité insuffisante à cette date (${Math.max(0, restante)} place(s) restante(s)).` });
    }

    booking.activite.report = {
      nouvelleDate, motif,
      note: String(req.body?.note || "").trim().slice(0, 500) || null,
      proposeLe: new Date(), proposePar: req.user._id,
      accepteLe: null, refuseLe: null,
      dateInitiale: booking.activite.date,
    };
    await booking.save();

    await Notification.create({
      user: booking.client,
      type: "system",
      titre: "📅 Nouvelle date proposée",
      message: `${booking.activity.title} : le partenaire propose de reporter votre séance au ${nouvelleDate.toLocaleString("fr-FR")}. Acceptez ou refusez depuis votre tableau de bord.`,
      lien: "/dashboard",
    }).catch((e) => logger.error("notification report (non bloquant) :", e.message));

    res.json({ report: booking.activite.report });
  } catch (err) {
    logger.error("proposerReportSeance:", err);
    res.status(500).json({ message: "Erreur lors de la proposition de report." });
  }
};

/** Le client accepte ou refuse le report proposé. */
export const repondreReportSeance = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }
    const accepte = req.body?.accepte === true || req.body?.accepte === "true";

    const booking = await Booking.findById(id).populate("activity", "title capacity durationMinutes essaiDurationMinutes");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.client?.toString() !== req.user._id.toString() && !agitEnAdmin(req, "bookings")) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    const report = booking.activite?.report;
    if (!report?.proposeLe || report.accepteLe || report.refuseLe) {
      return res.status(409).json({ message: "Aucun report n'est en attente de réponse." });
    }

    if (!accepte) {
      booking.activite.report.refuseLe = new Date();
      await booking.save();
      return res.json({ report: booking.activite.report, message: "Report refusé. Vous pouvez annuler la réservation si la date d'origine ne vous convient plus." });
    }

    // La capacité est revérifiée à l'ACCEPTATION : d'autres clients ont pu
    // réserver ce créneau entre la proposition et la réponse.
    const duree = (booking.activite.essai
      ? (booking.activity.essaiDurationMinutes || 30)
      : (booking.activity.durationMinutes || 60)) * 60000;
    const fin = new Date(new Date(report.nouvelleDate).getTime() + duree);
    const restante = await capaciteRestante(booking.activity, new Date(report.nouvelleDate), fin, booking._id);
    if ((booking.activite.participants || 1) > restante) {
      return res.status(409).json({ message: "Ce créneau n'est plus disponible — demandez une autre date au partenaire." });
    }

    booking.activite.date = report.nouvelleDate;
    booking.activite.dateFin = fin;
    booking.activite.report.accepteLe = new Date();
    await booking.save();

    res.json({ report: booking.activite.report, date: booking.activite.date });
  } catch (err) {
    logger.error("repondreReportSeance:", err);
    res.status(500).json({ message: "Erreur lors de la réponse au report." });
  }
};

export const claimCaution = async (req, res) => {
  try {
    const { id } = req.params;
    const { amountClaimed, reason } = req.body;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }

    const booking = await Booking.findById(id).populate("vehicle", "owner title");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "location") {
      return res.status(400).json({ message: "La caution ne s'applique qu'aux locations." });
    }

    const ownerId = booking.vehicle?.owner?._id?.toString() || booking.vehicle?.owner?.toString();
    if (!agitEnAdmin(req, "bookings") && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;
    // "cancelled" n'est éligible QUE s'il provient d'une résolution de litige
    // (booking.disputeResolution posé par resolveDispute) : la caution a pu
    // être physiquement encaissée par le partenaire AVANT le litige (prise en
    // charge du véhicule), et sa restitution devait pouvoir être tracée même
    // après une annulation décidée par l'admin (bug réel trouvé en audit). Une
    // annulation client classique (cancelBookingByClient) ne passe jamais par
    // "disputed" — pas de véhicule remis, donc jamais de caution à traiter.
    const cancelledFromDispute = booking.status === "cancelled" && !!booking.disputeResolution;
    if (booking.status !== "completed" && !estContestee(booking) && !cancelledFromDispute) {
      return res.status(409).json({ message: "La caution ne peut être traitée qu'une fois la location terminée." });
    }
    if (booking.cautionClaim?.claimedAt) {
      return res.status(409).json({ message: "La caution a déjà été traitée pour cette réservation." });
    }

    const caution = Number(booking.cautionAmount) || 0;
    const amount  = Number(await montantSaisiResa(amountClaimed, req.body.devise, booking)) || 0;
    if (amount < 0 || amount > caution) {
      return res.status(400).json({ message: `Montant invalide (caution disponible : ${caution}).` });
    }
    if (amount > 0 && !String(reason || "").trim()) {
      return res.status(400).json({ message: "Un motif est requis pour retenir tout ou partie de la caution." });
    }

    // Écriture atomique — "cautionClaim.claimedAt" absent fait partie du
    // filtre lui-même (bug réel corrigé en audit) : sans ça, un partenaire qui
    // double-soumet (double-clic, requête rejouée) pouvait faire passer deux
    // décisions de caution différentes, la seconde écrasant silencieusement
    // la première déjà notifiée au client.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, "cautionClaim.claimedAt": null },
      {
        $set: {
          cautionClaim: {
            amountClaimed: amount,
            reason:        amount > 0 ? String(reason).trim() : null,
            claimedAt:     new Date(),
            claimedBy:     req.user._id,
          },
        },
      },
      { returnDocument: "after" }
    );
    if (!updated) {
      return res.status(409).json({ message: "La caution a déjà été traitée pour cette réservation." });
    }
    booking.cautionClaim = updated.cautionClaim;
    emitBookingUpdate(booking);

    if (booking.client) {
      const devise   = booking.devise || "USD";
      const returned = caution - amount;
      await notify(
        booking.client,
        "system",
        amount > 0 ? "💳 Caution partiellement retenue" : "💳 Caution restituée intégralement",
        amount > 0
          ? `Le partenaire a retenu ${formaterMontant(amount, devise)} sur votre caution pour ${booking.reference} (${reason}). Montant restitué : ${formaterMontant(returned, devise)}.`
          : `Votre caution de ${formaterMontant(caution, devise)} pour ${booking.reference} vous a été intégralement restituée.`,
        "/dashboard"
      );
    }

    res.json({ booking, message: "Caution traitée." });
  } catch (err) {
    logger.error("claimCaution:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN 1 — Résolution de litige (PATCH /:id/resolve-dispute)
// ═══════════════════════════════════════════════════════════════════════════════
export const resolveDispute = async (req, res) => {
  try {
    const { id } = req.params;
    const { resolution, note, refundClient = false, refundAmount } = req.body;
    // resolution: "completed" | "cancelled" | "compensated"
    // refundAmount (Booking Engine — Remboursements, 2026-09) : montant
    // optionnel dans la devise du paiement (= celle de la réservation, ou
    // body.devise), seulement si refundClient — défaut = solde restant total.

    const allowed = ["completed", "cancelled", "compensated"];
    if (!allowed.includes(resolution)) {
      return res.status(400).json({ message: `resolution doit être parmi : ${allowed.join(", ")}` });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    const booking = await Booking.findById(id)
      .populate("client",  "firstName lastName email")
      .populate("vehicle", "title owner")
      .populate("driver",  "firstName lastName owner")
      .populate("activity", "title owner")
      .populate("part", "title owner");

    if (!booking) return res.status(404).json({ message: "Commande introuvable." });
    if (!estContestee(booking)) {
      return res.status(409).json({ message: "Cette commande n'est pas en litige." });
    }

    booking.status           = resolution === "compensated" ? "completed" : resolution;
    booking.disputeResolution = { resolution, note: note || null, resolvedBy: req.user._id, resolvedAt: new Date(), refundClient };

    if (resolution === "completed" || resolution === "compensated") {
      booking.isPaid = true;
      booking.paidAt = booking.paidAt || new Date();
    }

    await booking.save();
    emitBookingUpdate(booking); // ← temps réel client + partenaire
    if (booking.status === "completed") await markVehicleSoldIfApplicable(booking);
    const LIBELLES_RESOLUTION = { completed: "Prestation validée", cancelled: "Réservation annulée", compensated: "Validée avec compensation" };
    await cloturerParDecision("reservation", booking._id, req.user, {
      decision: LIBELLES_RESOLUTION[resolution] + (refundClient ? " — remboursement décidé" : ""), justification: note || LIBELLES_RESOLUTION[resolution],
    }).catch((e) => logger.error("cloturerParDecision (resolveDispute):", e.message));

    // Bug réel corrigé (audit) : une résolution "Compensation" promettait un
    // remboursement partiel au client sans que rien ne le déclenche jamais.
    // Booking Engine — Remboursements (2026-09) : l'admin a déjà pris la
    // décision en cochant refundClient — le geste qui suit peut donc
    // s'automatiser (Stripe) sans nouvelle validation humaine.
    if (refundClient) {
      const { refundPayment } = await import("../services/payment/refundService.js");
      const refundResult = await refundPayment({
        paymentId: booking.payment, amount: await montantSaisiResa(refundAmount, req.body.devise, booking),
        reason: `Litige résolu en "${resolution}".`, actorId: req.user._id, actorType: "ADMIN", preuve: req.body.preuve,
      }).catch((e) => { logger.error("refundPayment (resolveDispute):", e.message); return { ok: false }; });
      if (global._io) {
        global._io.to("admins").emit("refund_needed", {
          bookingId: booking._id.toString(), reference: booking.reference,
          reason: refundResult.ok && refundResult.automatic
            ? `Litige résolu en "${resolution}" — remboursement/compensation traité automatiquement.`
            : `Litige résolu en "${resolution}" — remboursement/compensation à traiter manuellement.`,
        });
      }
    }

    // Notifier les deux parties
    const clientMsg = {
      completed:    "✅ Le litige sur votre commande a été résolu en votre faveur.",
      cancelled:    "❌ Le litige a été clôturé. La commande est annulée.",
      compensated:  "✅ Le litige a été résolu — une compensation vous sera versée.",
    }[resolution];

    const disputeOwnerId = booking.vehicle?.owner || booking.driver?.owner || booking.activity?.owner || booking.part?.owner;
    if (booking.client?._id) await notify(booking.client._id, "system", "Litige résolu", clientMsg, "/dashboard");
    if (disputeOwnerId) await notify(disputeOwnerId, "system", "Litige résolu",
      `Le litige sur la commande ${booking.reference} a été résolu par l'administration.`, "/vendor/dashboard");
    if (booking.status === "completed") { schedulePostServiceSurvey(booking); issueServiceInvoice(booking); await recordPartnerPayout(booking); await awardLoyaltyPoints(booking); }

    res.json({ booking, message: "Litige résolu.", resolution });
  } catch (err) {
    logger.error("resolveDispute:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// PARTENAIRE — Répondre à un litige (POST /:id/dispute-response)
// ═══════════════════════════════════════════════════════════════════════════════
// Bug réel corrigé (audit) : un partenaire notifié d'un litige (voir
// validateTransaction) n'avait strictement aucun moyen d'apporter des
// éléments avant que l'admin ne tranche (resolveDispute) — simple spectateur
// passif, renvoyé vers "contactez le support" hors plateforme. N'affecte
// jamais le statut ni la résolution elle-même (toujours exclusivement admin,
// voir resolveDispute) — juste de la visibilité pour éclairer sa décision.
export const respondToDispute = async (req, res) => {
  try {
    const { id } = req.params;
    const { message } = req.body;
    if (!message?.trim()) {
      return res.status(400).json({ message: "Réponse requise." });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    const booking = await Booking.findById(id)
      .populate("vehicle", "owner")
      .populate("driver",  "owner")
      .populate("activity", "owner")
      .populate("part", "owner");
    if (!booking) return res.status(404).json({ message: "Commande introuvable." });
    if (!estContestee(booking)) {
      return res.status(409).json({ message: "Cette commande n'est pas en litige." });
    }

    const vehicleOwnerId  = booking.vehicle?.owner?.toString();
    const driverOwnerId   = booking.driver?.owner?.toString();
    const activityOwnerId = booking.activity?.owner?.toString();
    const partOwnerId     = booking.part?.owner?.toString();
    const userId          = req.user._id.toString();
    const isOwner = (vehicleOwnerId && vehicleOwnerId === userId) || (driverOwnerId && driverOwnerId === userId) || (activityOwnerId && activityOwnerId === userId) || (partOwnerId && partOwnerId === userId);
    if (!agitEnAdmin(req, "bookings") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    booking.partnerDisputeResponse = { message: message.trim().slice(0, 2000), respondedAt: new Date() };
    await booking.save();
    // Recopiée dans le dossier de réclamation, sans nouvelle notification
    // (l'administration est prévenue juste en dessous).
    const dossier = await litigeOuvertPour(booking._id, "reservation");
    if (dossier) await ajouterMessage(dossier._id, req.user, message, { notifier: false }).catch((e) => logger.error("ajouterMessage (respondToDispute):", e.message));

    await notifyAdmins(
      "system",
      "💬 Réponse du partenaire au litige",
      `Le partenaire a répondu au litige sur la commande ${booking.reference}.`,
      "/admin?tab=litiges"
    ).catch(nonBloquant("bookingController"));

    res.json({ booking, message: "Réponse envoyée à l'administration." });
  } catch (err) {
    logger.error("respondToDispute:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN 2 — Force complétion d'une commande (PATCH /:id/admin-force-complete)
// ═══════════════════════════════════════════════════════════════════════════════
export const adminForceComplete = async (req, res) => {
  try {
    const { id } = req.params;
    const { note, finalAmount } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Commande introuvable." });
    }

    const booking = await Booking.findById(id)
      .populate("client",  "firstName lastName")
      .populate("vehicle", "owner title")
      .populate("driver",  "firstName lastName owner")
      .populate("activity", "owner title")
      .populate("part", "owner title");

    if (!booking) return res.status(404).json({ message: "Commande introuvable." });
    if (["completed", "cancelled"].includes(booking.status)) {
      return res.status(409).json({ message: "Commande déjà terminée ou annulée." });
    }

    // finalAmount est optionnel (défaut = montant déjà estimé), mais s'il est fourni
    // il doit être un nombre fini strictement positif — sinon `Number(finalAmount) || x`
    // laisse passer NaN/valeurs négatives et produirait une commande "completed" avec
    // un montant incohérent.
    // Montant par défaut : celui de la transaction déjà enregistrée par le
    // partenaire s'il existe (28/12/2026). Repartir du devis (montantTotal)
    // calculait la commission sur 650 DH quand le partenaire avait déclaré
    // 600 DH réellement réglés — la facture affichait 600 et facturait 65.
    let amount = booking.transaction?.finalAmount || booking.montantTotal || 0;
    const montantExplicite = finalAmount !== undefined && finalAmount !== null && finalAmount !== "";
    if (montantExplicite) {
      const parsed = Number(await montantSaisiResa(finalAmount, req.body.devise, booking));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return res.status(400).json({ message: "Montant final invalide — doit être un nombre positif." });
      }
      amount = parsed;
    }
    const commRate = await tauxAuReglement(booking, booking.vehicle?.owner || booking.driver?.owner || booking.activity?.owner || booking.part?.owner);

    booking.status           = "completed";
    booking.isPaid           = true;
    booking.paidAt           = new Date();
    booking.montantTotal     = amount;
    booking.commissionRate   = commRate;
    booking.commissionAmount = arrondirLocal(assietteCommission(booking, amount) * commRate, booking.devise || "USD");
    booking.fraisService = await fraisServiceAuReglement(booking); // à la charge du client (Q7)
    booking.partnerPayout    = Math.max(amount - booking.commissionAmount, 0);

    if (!booking.transaction?.finalAmount) {
      booking.transaction = { finalAmount: amount, paymentMethod: "cash", comment: `Force-complete admin: ${note || ""}`, recordedAt: new Date(), recordedBy: req.user._id };
    } else if (montantExplicite && booking.transaction.finalAmount !== amount) {
      // Arbitrage de l'administration : la transaction prend le montant retenu,
      // l'ancien reste tracé — la facture et la commission partent du même chiffre.
      booking.transaction.comment = `${booking.transaction.comment ? booking.transaction.comment + " · " : ""}Montant arbitré par l'administration : ${booking.transaction.finalAmount} → ${amount}${note ? ` (${note})` : ""}`.slice(0, 1000);
      booking.transaction.finalAmount = amount;
    }
    if (note) booking.cancelReason = note;

    await booking.save();
    emitBookingUpdate(booking); // ← temps réel client + partenaire
    await markVehicleSoldIfApplicable(booking);
    syncVehicleAvailability(booking.vehicle?._id);

    const forceCompleteOwnerId = booking.vehicle?.owner || booking.driver?.owner || booking.activity?.owner || booking.part?.owner;
    if (booking.client?._id) await notify(booking.client._id, "system", "✅ Commande finalisée", `Votre commande ${booking.reference} a été finalisée par l'administration.`, "/dashboard");
    if (forceCompleteOwnerId) await notify(forceCompleteOwnerId, "system", "✅ Commande finalisée", `La commande ${booking.reference} a été finalisée.`, "/vendor/dashboard");
    schedulePostServiceSurvey(booking);
    issueServiceInvoice(booking);
    await recordPartnerPayout(booking);
    await awardLoyaltyPoints(booking);

    res.json({ booking, message: "Commande finalisée avec succès." });
  } catch (err) {
    logger.error("adminForceComplete:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN 3 — Suppression commande (DELETE /:id/admin-delete)
// ═══════════════════════════════════════════════════════════════════════════════
export const adminDeleteBooking = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: "Commande introuvable." });

    const booking = await Booking.findById(id);
    if (!booking) return res.status(404).json({ message: "Commande introuvable." });

    // Sécurité : on ne supprime pas des commandes actives avec transaction.
    // "disputed" et toute commande DÉJÀ PAYÉE ajoutées : une suppression en dur
    // détruisait les preuves d'un litige en cours, laissait le Payment et le
    // Contract orphelins, et ne rendait jamais les points de fidélité utilisés.
    if (["completed", "waiting_client_validation", "disputed", "transaction_concluded"].includes(booking.status)) {
      return res.status(409).json({ message: "Impossible de supprimer une commande avec transaction ou litige en cours — annulez-la plutôt." });
    }
    if (booking.isPaid) {
      return res.status(409).json({ message: "Cette commande a été payée : annulez-la (remboursement tracé) au lieu de la supprimer." });
    }

    // Points de fidélité rendus au client avant destruction de la commande —
    // sinon ils disparaissaient avec elle, sans trace.
    if (booking.loyaltyPointsRedeemed > 0 && booking.client && !booking.loyaltyRolledBack) {
      const afterRollback = await User.findByIdAndUpdate(
        booking.client, { $inc: { loyaltyPoints: booking.loyaltyPointsRedeemed } }, { returnDocument: "after" }
      ).catch(() => null);
      await LoyaltyTransaction.create({
        user: booking.client, type: "rollback", points: booking.loyaltyPointsRedeemed,
        reason: "booking_deleted_by_admin", booking: booking._id,
        balanceAfter: afterRollback?.loyaltyPoints ?? null,
      }).catch(nonBloquant("bookingController"));
    }

    await Booking.findByIdAndDelete(id);
    syncVehicleAvailability(booking.vehicle);

    // Journal d'audit : aucune action admin sur les réservations n'était tracée,
    // alors qu'une suppression est irréversible.
    await logAction(req, "booking.delete", "Booking", id, {
      before: { reference: booking.reference, status: booking.status, type: booking.type, montantTotal: booking.montantTotal },
    }).catch(nonBloquant("bookingController"));

    res.json({ success: true, message: "Commande supprimée." });
  } catch (err) {
    logger.error("adminDeleteBooking:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN 4 — Export commandes (GET /admin/export)
// ═══════════════════════════════════════════════════════════════════════════════
export const exportBookings = async (req, res) => {
  try {
    const { status, type, dateFrom, dateTo, format = "json" } = req.query;
    const filter = {};
    // Le KPI "En cours" de l'admin (AdminPanel.jsx) agrège plusieurs statuts
    // et envoie une liste séparée par des virgules (ex: "confirmed,preparing,...")
    // — sans ce split, un export déclenché depuis ce filtre ne retournait
    // jamais aucune ligne (aucune réservation n'a ce statut composé).
    if (status) filter.status = status.includes(",") ? { $in: status.split(",") } : status;
    if (type)   filter.type   = type;
    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo)   filter.createdAt.$lte = new Date(dateTo);
    }

    const bookings = await Booking.find(filter)
      .sort({ createdAt: -1 })
      .limit(5000)
      .populate("client",  "firstName lastName email phone")
      .populate("vehicle", "title marque modele ville")
      .populate("driver",  "firstName lastName")
      .populate("activity", "title activityType")
      .populate("part", "title category")
      .lean();

    if (format === "csv") {
      // Échappement CSV obligatoire : les valeurs étaient concaténées telles
      // quelles. Un véhicule intitulé « Toyota Land Cruiser, 7 places » (virgule)
      // décalait toutes les colonnes financières de sa ligne ; un guillemet ou
      // un retour à la ligne dans une adresse cassait le fichier entier.
      // Échappement délégué à utils/csv.js : le helper local doublait bien les
      // guillemets mais ne neutralisait PAS les préfixes de formule (=, +, -, @)
      // — un nom de client valant `=HYPERLINK(...)` s'exécutait à l'ouverture du
      // fichier dans Excel.
      const csv = csvCell;
      const rows = [
        "Reference,Type,Statut,Client,Email,Téléphone,Passeport,Véhicule/Chauffeur/Activité,Montant,Commission,Net Partenaire,Date,Payé",
        ...bookings.map(b => [
          b.reference || b._id,
          b.type,
          b.status,
          `${b.clientInfo?.firstName || ""} ${b.clientInfo?.lastName || ""}`.trim(),
          b.clientInfo?.email || "",
          b.clientInfo?.phone || "",
          decryptField(b.clientInfo?.passportNumber) || "",
          b.vehicle?.title || b.activity?.title || b.part?.title || (b.driver ? `${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim() : ""),
          b.montantTotal || 0,
          b.commissionAmount || 0,
          b.partnerPayout || 0,
          b.createdAt?.toISOString().slice(0,10) || "",
          b.isPaid ? "Oui" : "Non",
        ].map(csv).join(","))
      ].join("\n");

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="commandes-${new Date().toISOString().slice(0,10)}.csv"`);
      return res.send("﻿" + rows); // BOM UTF-8 pour Excel
    }

    // `total` valait la longueur du tableau DÉJÀ TRONQUÉ à 5 000 : un export
    // partiel se présentait comme complet. On renvoie le vrai total et on
    // signale explicitement la troncature.
    const total = await Booking.countDocuments(filter);
    res.json({
      bookings,
      total,
      exported: bookings.length,
      truncated: total > bookings.length,
      exportedAt: new Date(),
    });
  } catch (err) {
    logger.error("exportBookings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN 5 — Stats complètes commandes (GET /admin/stats-full)
// ═══════════════════════════════════════════════════════════════════════════════
export const getAdminBookingStats = async (req, res) => {
  try {
    const { year = new Date().getFullYear(), month } = req.query;
    const start = month
      ? new Date(year, Number(month) - 1, 1)
      : new Date(year, 0, 1);
    const end = month
      ? new Date(year, Number(month), 1)
      : new Date(Number(year) + 1, 0, 1);

    const [all, byStatus, byType, revenue] = await Promise.all([
      Booking.countDocuments({ createdAt: { $gte: start, $lt: end } }),
      Booking.aggregate([
        { $match: { createdAt: { $gte: start, $lt: end } } },
        { $group: { _id: STATUT_AVEC_CONTESTATION, count: { $sum: 1 } } },
      ]),
      Booking.aggregate([
        { $match: { createdAt: { $gte: start, $lt: end } } },
        // count = toutes réservations créées sur la période (volume, y compris
        // pending/cancelled) ; revenue/commission = "completed" UNIQUEMENT,
        // sinon ces deux chiffres divergeaient de "revenue" ci-dessous (même
        // période, filtré correctement) — bug réel corrigé en audit.
        { $group: {
          _id:        { type: "$type", devise: { $ifNull: ["$devise", "USD"] } },
          count:      { $sum: 1 },
          revenue:    { $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$montantTotal", 0] } },
          commission: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$commissionAmount", 0] } },
        } },
      ]),
      Booking.aggregate([
        { $match: { status: "completed", paidAt: { $gte: start, $lt: end } } },
        // Lot 3b-2 (zéro conversion) : une ligne par devise, jamais additionnées.
        { $group: { _id: { $ifNull: ["$devise", "USD"] }, total: { $sum: "$montantTotal" }, commission: { $sum: "$commissionAmount" }, payout: { $sum: "$partnerPayout" }, count: { $sum: 1 } } },
        { $sort: { count: -1, total: -1 } },
      ]),
    ]);

    const statusMap = Object.fromEntries(byStatus.map(s => [s._id, s.count]));
    // Chiffre d'affaires d'un type : dans la devise principale ; le détail par
    // devise reste dans revenue.parDevise.
    const parDeviseRev = revenue.map((r) => ({
      devise: r._id, total: arrondirLocal(r.total, r._id), commission: arrondirLocal(r.commission, r._id),
      partnerPayout: arrondirLocal(r.payout, r._id), completedCount: r.count,
    }));
    const devise = parDeviseRev[0]?.devise || DEVISE_PAR_DEFAUT;
    const typeMap = {};
    for (const t of byType) {
      const e = typeMap[t._id.type] || (typeMap[t._id.type] = { count: 0, revenue: 0, commission: 0, devise });
      e.count += t.count;
      if (t._id.devise === devise) { e.revenue = arrondirLocal(t.revenue, devise); e.commission = arrondirLocal(t.commission, devise); }
    }
    const rev = parDeviseRev[0] || { total: 0, commission: 0, partnerPayout: 0, completedCount: 0 };

    res.json({
      period: { year: Number(year), month: month ? Number(month) : null, start, end },
      total: all,
      byStatus: statusMap,
      byType:   typeMap,
      devise,
      revenue: { total: rev.total, commission: rev.commission, partnerPayout: rev.partnerPayout, completedCount: rev.completedCount, devise, parDevise: parDeviseRev },
      disputes: statusMap.disputed || 0,
      pending:  statusMap.pending  || 0,
    });
  } catch (err) {
    logger.error("getAdminBookingStats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// FINANCEMENT — demandes de leasing/crédit (Booking type="leasing")
// ═══════════════════════════════════════════════════════════════════════════

// ── GET /api/bookings/admin/financing (admin) ───────────────────────────────
export const getFinancingRequests = async (req, res) => {
  try {
    const { decision } = req.query;
    const filter = { type: "leasing" };
    if (decision) filter["leasing.decision"] = decision;

    const requests = await Booking.find(filter)
      .populate("client",  "firstName lastName email phone")
      .populate("vehicle", "title marque modele priceForSale prixDevise")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.json({ requests });
  } catch (err) {
    logger.error("getFinancingRequests:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/bookings/:id/financing-decision (admin) ──────────────────────
// Décision sur une demande de financement (exploitant, 2026-12-13) : c'est le
// VENDEUR qui statue, après étude avec son organisme financeur ; l'admin
// (périmètre « finance ») garde la vue et peut intervenir. Accepter confirme
// la demande ; refuser l'annule (motif « financement_refuse ») — dans les deux
// cas par updateBookingStatus, pour garder notifications et journal uniques.
export const setFinancingDecision = async (req, res) => {
  try {
    const { decision, note } = req.body;
    if (!["en_etude", "accepte", "refuse"].includes(decision)) {
      return res.status(400).json({ message: "Décision invalide." });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: "Demande introuvable." });
    const booking = await Booking.findById(req.params.id).populate("vehicle", "owner title");
    if (!booking) return res.status(404).json({ message: "Demande introuvable." });
    if (booking.type !== "leasing") {
      return res.status(400).json({ message: "Cette commande n'est pas une demande de financement." });
    }
    const estVendeur = booking.vehicle?.owner && req.user?._id && booking.vehicle.owner.toString() === req.user._id.toString();
    const estAdmin = agitEnAdmin(req, "finance");
    if (!estVendeur && !estAdmin) return res.status(403).json({ message: "Accès refusé à cette demande." });
    // Une fois l'apport initial encaissé, la décision ne doit plus pouvoir être
    // rejouée (ex: "accepté" → "refusé" après paiement, sans aucune procédure
    // de remboursement associée) — même principe que setDecision (service/
    // assurance) ci-dessus.
    if (booking.isPaid) {
      return res.status(409).json({ message: "L'apport initial est déjà réglé — décision de financement non modifiable." });
    }
    if (["cancelled", "completed"].includes(booking.status)) {
      return res.status(409).json({ message: "Cette demande est close — décision non modifiable." });
    }

    booking.leasing.decision     = decision;
    booking.leasing.decisionNote = note ? String(note).trim().slice(0, 500) : null;
    booking.leasing.decisionAt   = new Date();
    booking.leasing.decisionBy   = req.user._id;
    await booking.save();

    // Suite de la commande, par le chemin normal des statuts. Un admin
    // « finance » qui intervient agit avec le périmètre déjà vérifié ici.
    const suiteExtra = !estVendeur && estAdmin ? { adminScopeVerifie: true } : {};
    let suite = null;
    if (decision === "accepte" && booking.status === "pending") {
      suite = await invokeController(updateBookingStatus, { params: { id: booking._id.toString() }, body: { status: "confirmed" }, user: req.user, source: req.source || null, extra: suiteExtra });
    } else if (decision === "refuse") {
      suite = await invokeController(updateBookingStatus, {
        params: { id: booking._id.toString() },
        body: { status: "cancelled", cancelReasonCode: "financement_refuse", cancelReason: booking.leasing.decisionNote || "Financement refusé par l'organisme." },
        user: req.user, source: req.source || null, extra: suiteExtra,
      });
    }
    if (suite && suite.statusCode >= 400) {
      logger.warn("setFinancingDecision : suite de la commande refusée", { bookingId: booking._id.toString(), decision, message: suite.body?.message });
    }

    const labels = { accepte: "Financement accepté", refuse: "Financement refusé", en_etude: "Financement en étude" };
    if (booking.client) {
      await notify(booking.client, "system", labels[decision],
        `Votre demande de financement ${booking.reference} : ${labels[decision].toLowerCase()}.${booking.leasing.decisionNote ? ` Note : ${booking.leasing.decisionNote}` : ""}`,
        "/dashboard");
    }

    const aJour = await Booking.findById(booking._id);
    res.json({ success: true, booking: aJour });
  } catch (err) {
    logger.error("setFinancingDecision:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// GATE ADMIN OBLIGATOIRE (audit 2026-08) — validation manuelle systématique de
// toute réservation/essai/achat AVANT qu'elle n'atteigne le partenaire (voir
// Booking.adminValidation, getPartnerBookings, assertPartnerCanAct).
// ═══════════════════════════════════════════════════════════════════════════

// ── GET /api/bookings/admin/pending-validation (admin) ──────────────────────
export const getPendingValidationBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ "adminValidation.status": "pending" })
      .populate("vehicle",  "title marque modele owner")
      .populate("driver",   "firstName lastName owner")
      .populate("activity", "title owner")
      .populate("part", "title owner")
      .populate("client",   "firstName lastName email phone kycStatus")
      // Les demandes fastTrack (ex-instantConfirm) en tête de file : le
      // partenaire les attend en confirmation immédiate, elles méritent un
      // traitement admin prioritaire.
      .sort({ "adminValidation.fastTrack": -1, createdAt: 1 })
      .limit(300)
      .lean();

    res.json({ bookings: bookings.map(decryptClientInfo) });
  } catch (err) {
    logger.error("getPendingValidationBookings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/bookings/:id/admin-validate (admin) ───────────────────────────
export const adminValidateBooking = async (req, res) => {
  try {
    const { decision, refusalReason } = req.body;
    if (!["approved", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Décision invalide." });
    }
    const booking = await Booking.findById(req.params.id)
      .populate("vehicle",  "owner title")
      .populate("driver",   "owner firstName lastName")
      .populate("activity", "owner title")
      .populate("part", "owner title");
    if (!booking) return res.status(404).json({ message: "Commande introuvable." });
    if (booking.adminValidation.status !== "pending") {
      return res.status(409).json({ message: "Cette demande a déjà été traitée." });
    }

    // Booking Engine (2026-09) : cette fonction est désormais aussi invoquée
    // par bookingActionService.autoApproveBooking (score de fraude faible/
    // moyen), via invokeController — jamais un vrai req.user admin dans ce
    // cas, d'où ce distinguo explicite plutôt que de faire confiance à
    // req.user._id (qui exploserait sur un acteur système).
    const isSystemActor = req.user?.role === "system";
    booking.adminValidation.status          = decision;
    booking.adminValidation.validatedBy     = isSystemActor ? null : req.user._id;
    booking.adminValidation.validatedByType = isSystemActor ? "SYSTEM" : "ADMIN";
    booking.adminValidation.validatedAt     = new Date();

    const ownerId = booking.vehicle?.owner?._id?.toString()  || booking.vehicle?.owner?.toString()
      || booking.driver?.owner?._id?.toString()   || booking.driver?.owner?.toString()
      || booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString() || booking.part?.owner?._id?.toString() || booking.part?.owner?.toString();

    if (decision === "rejected") {
      booking.adminValidation.refusalReason = refusalReason || null;
      booking.status = "cancelled";
      booking.cancelReason = refusalReason || "Demande refusée lors de la validation initiale.";

      // Rollback fidélité (voir createBooking — débit à la réservation) : si
      // des points avaient été débités, ils sont recrédités, jamais perdus.
      if (booking.loyaltyPointsRedeemed > 0 && booking.client && !booking.loyaltyRolledBack) {
        booking.loyaltyRolledBack = true; // jamais deux recrédits (voir updateBookingStatus)
        const afterRollback = await User.findByIdAndUpdate(
          booking.client, { $inc: { loyaltyPoints: booking.loyaltyPointsRedeemed } }, { returnDocument: "after" }
        ).select("loyaltyPoints").catch(() => null);
        await LoyaltyTransaction.create({
          user: booking.client, type: "rollback", points: booking.loyaltyPointsRedeemed,
          reason: "booking_admin_rejected", booking: booking._id, balanceAfter: afterRollback?.loyaltyPoints ?? null,
        }).catch(nonBloquant("bookingController"));
      }
    } else if (booking.adminValidation.fastTrack) {
      // Ex-instantConfirm : approuvé directement en "confirmed" pour préserver
      // la rapidité perçue côté client (voir createBooking).
      booking.status = "confirmed";
    }

    await booking.save();

    // Reçu tripartite : ce chemin passe la réservation en "confirmed" SANS
    // passer par updateBookingStatus, où le reçu était jusqu'ici créé — une
    // réservation instantanée n'en avait donc jamais (« Contrat introuvable »
    // des deux côtés, définitivement). Le propriétaire est chargé pour
    // renseigner le vendeur du reçu.
    if (booking.status === "confirmed" && !booking.contract) {
      const vendorUser = ownerId ? await User.findById(ownerId).select("firstName email").lean().catch(() => null) : null;
      await ensureBookingContract(booking, vendorUser);
    }
    // Rafraîchit en direct la liste du partenaire (voir VendorDashboard.jsx,
    // écoute déjà "booking_updated") dès que la commande devient visible.
    emitBookingUpdate(booking);

    if (decision === "approved" && ownerId) {
      // Lot D3 (22/12/2026) : Accepter / Refuser directement depuis l'e-mail
      // (lien signé → page de confirmation, voir services/reponseParEmail.js).
      const { boutonsReponseEmail } = await import("../services/reponseParEmail.js");
      await notify(ownerId, "booking_admin_approved", "📋 Nouvelle commande transmise",
        `${booking.clientInfo?.firstName || ""} ${booking.clientInfo?.lastName || ""} — Réservation ${booking.reference} validée, à traiter.`.trim(),
        "/vendor/dashboard", { boutonsEmail: boutonsReponseEmail(booking, ownerId) });
      // WhatsApp — voir queue/index.js dispatch.partnerBookingApproved (inerte
      // tant que WHATSAPP_TOKEN/WHATSAPP_PHONE_ID ne sont pas configurés).
      const serviceTitle = booking.vehicle?.title
        || (booking.driver ? `${booking.driver.firstName || ""} ${booking.driver.lastName || ""}`.trim() : null)
        || booking.activity?.title || booking.part?.title
        || null;
      dispatch.partnerBookingApproved(booking, ownerId, serviceTitle)
        .catch((e) => logger.error("dispatch.partnerBookingApproved:", { error: e.message }));
      // Base du délai de réponse partenaire (rappels 1 h / 1 h 45, expiration 2 h, voir
      // server/utils/partnerResponseReminders.js) — écrit ici pour couvrir à
      // la fois l'approbation admin manuelle (risque élevé) et automatique.
      await Booking.findByIdAndUpdate(booking._id, { $set: { partnerNotifiedAt: new Date() } }).catch(nonBloquant("bookingController"));
    }
    if (decision === "rejected" && booking.client) {
      await notify(booking.client, "booking_admin_rejected", "❌ Demande refusée",
        `Votre demande ${booking.reference} n'a pas pu être validée.${refusalReason ? ` Motif : ${refusalReason}` : ""}`,
        "/dashboard");
    }

    // Trace d'audit — voir le même ajout dans updateBookingStatus.
    await Booking.findByIdAndUpdate(booking._id, {
      $push: {
        auditTrail: {
          action:    `admin_validation_${decision}`,
          actorType: isSystemActor ? "SYSTEM" : "ADMIN",
          actorId:   isSystemActor ? null : req.user._id,
          source:    req.source || "DASHBOARD",
          metadata:  req.body?.fraudCheck || null,
        },
      },
    }).catch(nonBloquant("bookingController"));

    res.json({ booking: decryptClientInfo(booking) });
  } catch (err) {
    logger.error("adminValidateBooking:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Amélioration getAllBookings avec filtres avancés
export const getAllBookingsEnhanced = async (req, res) => {
  try {
    const {
      status, type, search,
      dateFrom, dateTo,
      page = 1, limit = 30,
      sortBy = "createdAt", sortDir = "desc",
    } = req.query;

    const filter = {};
    if (status)  filter.status = status;
    if (type)    filter.type   = type;
    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo)   filter.createdAt.$lte = new Date(dateTo);
    }
    if (search) {
      const s = escapeRegex(String(search).slice(0, 100));
      filter.$or = [
        { reference:           { $regex: s, $options: "i" } },
        { "clientInfo.email":  { $regex: s, $options: "i" } },
        { "clientInfo.firstName": { $regex: s, $options: "i" } },
        { "clientInfo.lastName":  { $regex: s, $options: "i" } },
        { "clientInfo.phone":     { $regex: s, $options: "i" } },
      ];
    }

    const sort = { [sortBy]: sortDir === "asc" ? 1 : -1 };
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
    const safePage  = Math.max(Number(page) || 1, 1);
    const [bookings, total] = await Promise.all([
      Booking.find(filter)
        .sort(sort)
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .populate("client",  "firstName lastName email phone kycStatus kycScore")
        .populate("vehicle", "title marque modele owner ville")
        .populate("driver",  "firstName lastName owner")
        .populate("activity", "title activityType owner")
        .populate("part", "title category owner")
        .lean(),
      Booking.countDocuments(filter),
    ]);

    res.json({ bookings: bookings.map(decryptClientInfo), total, pages: Math.ceil(total / safeLimit), page: safePage });
  } catch (err) {
    logger.error("getAllBookingsEnhanced:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Échéancier d'une mise à disposition longue durée ────────────────────────
//
// Le rail de paiement n'est pas touché : une échéance est un dû daté que le
// partenaire marque encaissé, exactement comme il constate aujourd'hui un
// règlement en espèces. Construire ici un prélèvement récurrent aurait
// demandé Stripe, les relances et le traitement des impayés — un chantier à
// part, qui n'était pas ce qui manquait pour vendre du long terme.

/** Le contrat et ses échéances, statuts calculés — partenaire, client ou admin. */
export const consulterEcheancier = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }
    const booking = await Booking.findById(id).populate("driver", "owner firstName lastName");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });

    const ownerId = booking.driver?.owner?._id?.toString() || booking.driver?.owner?.toString();
    const estClient = booking.client?.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "bookings") && !estClient && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!booking.chauffeur?.contrat?.dureeMois) {
      return res.status(404).json({ message: "Cette mission n'est pas un contrat de mise à disposition." });
    }

    res.json({
      contrat: {
        dureeMois: booking.chauffeur.contrat.dureeMois,
        mensualite: booking.chauffeur.contrat.mensualite,
        remisePourcent: booking.chauffeur.contrat.remisePourcent,
      },
      // Devise des montants (mensualite, montant des échéances).
      devise: booking.devise || "USD",
      echeances: echeancierAvecStatuts(booking),
    });
  } catch (err) {
    logger.error("consulterEcheancier:", err);
    res.status(500).json({ message: "Erreur lors de la lecture de l'échéancier." });
  }
};

/**
 * Le partenaire constate le règlement d'une échéance.
 *
 * Volontairement NON verrouillé par le palier, à la différence de la
 * configuration de l'offre : encaisser sur un contrat déjà signé n'est pas un
 * achat. Un partenaire qui redescend d'abonnement doit pouvoir tenir la
 * comptabilité de ses contrats en cours — sinon l'argent rentre sans trace,
 * et c'est la plateforme qui perd la commission.
 */
export const reglerEcheance = async (req, res) => {
  try {
    const { id, numero } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }
    const n = Number(numero);
    const booking = await Booking.findById(id).populate("driver", "owner firstName lastName");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });

    const ownerId = booking.driver?.owner?._id?.toString() || booking.driver?.owner?.toString();
    if (!agitEnAdmin(req, "bookings") && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!assertPartnerCanAct(booking, req, res)) return;

    const echeance = (booking.chauffeur?.contrat?.echeances || []).find((e) => e.numero === n);
    if (!echeance) return res.status(404).json({ message: "Échéance introuvable." });
    if (echeance.regleeLe) {
      return res.status(409).json({ message: `L'échéance ${n} est déjà marquée réglée.` });
    }
    // Une échéance annulée avec le contrat ne se règle plus : la marquer
    // encaissée ferait apparaître une recette qui n'existe pas.
    const statut = statutEcheance(echeance, booking);
    if (statut === "annulee") {
      return res.status(409).json({ message: "Ce contrat est annulé : ses échéances restantes ne sont plus dues." });
    }

    echeance.regleeLe = new Date();
    echeance.regleePar = req.user._id;
    echeance.moyenPaiement = String(req.body?.moyenPaiement || "").trim().slice(0, 40) || null;
    booking.markModified("chauffeur.contrat.echeances");
    await booking.save();

    await Notification.create({
      user: booking.client,
      type: "system",
      titre: "🧾 Échéance réglée",
      message: `Le règlement de l'échéance ${n}/${booking.chauffeur.contrat.dureeMois} de votre mise à disposition a été enregistré.`,
      lien: "/dashboard",
    }).catch((e) => logger.error("notification échéance (non bloquant) :", e.message));

    res.json({ echeances: echeancierAvecStatuts(booking) });
  } catch (err) {
    logger.error("reglerEcheance:", err);
    res.status(500).json({ message: "Erreur lors de l'enregistrement du règlement." });
  }
};

// ── Billet à QR code d'une séance de loisirs ────────────────────────────────
//
// ⚠️ La machine à états n'est PAS touchée. Six services la partagent et
// `confirmed → client_arrived` n'y est pas une transition valide : l'ouvrir
// pour les loisirs changerait le comportement des cinq autres. Le billet
// répond à la seule question qu'on lui pose — qui s'est présenté, et quand.

/**
 * Émet (ou réémet) le billet d'une séance et rend son QR code.
 *
 * Le palier lu est celui du PARTENAIRE, jamais celui du demandeur : sans
 * cela, un client au palier gratuit n'aurait pas de billet chez un partenaire
 * Premium, ce qui n'a aucun sens — c'est le partenaire qui achète l'outil.
 * Même règle que le lien court de vitrine (vitrinePartenaireController).
 */
export const emettreBillet = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Identifiant de réservation invalide." });
    }
    const booking = await Booking.findById(id).populate("activity", "owner title");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.type !== "activite") {
      return res.status(400).json({ message: "Le billet ne s'applique qu'aux séances de loisirs." });
    }

    const ownerId = booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString();
    const estClient = booking.client?.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "bookings") && !estClient && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (["cancelled", "transaction_not_concluded"].includes(booking.status)) {
      return res.status(409).json({ message: "Cette réservation est annulée : aucun billet ne peut être émis." });
    }

    const acces = await outilOuvert({ _id: ownerId, role: "partenaire" }, "billetQrCode");
    if (!acces.ouvert) {
      // Dire ce qui manque plutôt qu'« indisponible » : le client n'y peut
      // rien, mais le partenaire qui regarde la même page, si.
      return res.status(403).json({ message: messageRefus("billetQrCode"), code: "PLAN_REQUIS", feature: "billetQrCode", planRequis: acces.planRequis });
    }

    // Réémettre RÉVOQUE le précédent : c'est le seul moyen de reprendre la
    // main sur un billet transmis par erreur. Un billet déjà scanné, en
    // revanche, ne se réémet pas — ce serait effacer la preuve de présence.
    if (booking.activite?.billet?.scanneLe) {
      return res.status(409).json({ message: "Ce billet a déjà été présenté : il ne peut plus être réémis." });
    }
    if (!booking.activite.billet?.jeton) {
      booking.activite.billet = { jeton: nouveauJeton(), emisLe: new Date(), scanneLe: null, scannePar: null, refus: 0 };
    } else if (req.body?.reemettre === true && (agitEnAdmin(req, "bookings") || estClient)) {
      booking.activite.billet.jeton = nouveauJeton();
      booking.activite.billet.emisLe = new Date();
    }
    await booking.save();

    const origine = (process.env.APP_URL || "https://vit-auto.com").replace(/\/+$/, "");
    const lien = `${origine}/billet/${booking.activite.billet.jeton}`;
    res.json({
      reference: booking.reference,
      activite: booking.activity?.title || null,
      date: booking.activite?.date || null,
      participants: booking.activite?.participants || 1,
      emisLe: booking.activite.billet.emisLe,
      // Un QR code n'a d'intérêt qu'imprimé ou affiché à l'écran du client.
      qr: await QRCode.toDataURL(lien, { margin: 1, width: 512 }),
    });
  } catch (err) {
    logger.error("emettreBillet:", err);
    res.status(500).json({ message: "Erreur lors de l'émission du billet." });
  }
};

/**
 * Le partenaire scanne un billet à l'arrivée.
 *
 * Volontairement NON verrouillé par le palier, comme le règlement d'une
 * échéance : honorer un billet déjà émis n'est pas un achat. Un partenaire
 * redescendu d'abonnement laisserait sinon à la porte des clients munis d'un
 * QR code que lui-même leur a envoyé.
 */
export const scannerBillet = async (req, res) => {
  try {
    const jeton = String(req.body?.jeton || "").trim();
    if (!/^[0-9a-f]{64}$/.test(jeton)) {
      return res.status(400).json({ message: "Billet illisible." });
    }
    const booking = await Booking.findOne({ "activite.billet.jeton": jeton }).populate("activity", "owner title");
    if (!booking) return res.status(404).json({ message: "Billet inconnu." });

    // L'autorisation AVANT le verdict : sans cela, un partenaire pourrait
    // apprendre qu'un billet existe, et s'il a déjà servi, chez un confrère.
    const ownerId = booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString();
    if (!agitEnAdmin(req, "bookings") && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Ce billet ne concerne pas l'une de vos séances." });
    }

    const refus = refusDeScan(booking);
    if (refus) {
      // Une présentation refusée se compte : c'est ce que le partenaire veut
      // voir quand il conteste une entrée — un billet photographié et passé
      // à un ami se repère à ses tentatives.
      if (refus.dejaScanne) {
        await Booking.updateOne({ _id: booking._id }, { $inc: { "activite.billet.refus": 1 } });
      }
      return res.status(refus.statut).json({ message: refus.message, ...(refus.scanneLe ? { scanneLe: refus.scanneLe } : {}) });
    }

    // Écriture conditionnelle sur `scanneLe: null` : deux portiques qui
    // scannent le même billet en même temps ne valident qu'une entrée.
    const pose = await Booking.updateOne(
      { _id: booking._id, "activite.billet.scanneLe": null },
      { $set: { "activite.billet.scanneLe": new Date(), "activite.billet.scannePar": req.user._id } }
    );
    if (pose.modifiedCount !== 1) {
      return res.status(409).json({ message: "Billet déjà présenté." });
    }

    res.json({
      valide: true,
      reference: booking.reference,
      client: `${booking.clientInfo?.firstName || ""} ${booking.clientInfo?.lastName || ""}`.trim(),
      activite: booking.activity?.title || null,
      participants: booking.activite?.participants || 1,
      date: booking.activite?.date || null,
      // Information, jamais refus : un groupe qui embarque la veille au soir
      // ou une sortie de deux jours sont des cas réels. Le partenaire est sur
      // place et voit le client ; il tranche.
      horsCreneau: horsCreneau(booking),
    });
  } catch (err) {
    logger.error("scannerBillet:", err);
    res.status(500).json({ message: "Erreur lors de la lecture du billet." });
  }
};


// ── Suivi de livraison en direct (2026-11-29) — voir services/livraison/suiviLivraison.js
export const lireSuiviLivraison = async (req, res) => {
  const { lireSuivi, SuiviError } = await import("../services/livraison/suiviLivraison.js");
  try { res.json(await lireSuivi({ id: req.params.id, user: req.user })); }
  catch (err) {
    if (err instanceof SuiviError) return res.status(err.status).json({ message: err.message });
    logger.error("lireSuiviLivraison:", err); res.status(500).json({ message: "Erreur serveur." });
  }
};
export const partagerPositionLivraison = async (req, res) => {
  const { majPosition, SuiviError } = await import("../services/livraison/suiviLivraison.js");
  try {
    const b = req.body || {};
    res.json(await majPosition({ id: req.params.id, user: req.user, lat: b.lat, lng: b.lng, precision: b.precision, arret: b.arret === true }));
  } catch (err) {
    if (err instanceof SuiviError) return res.status(err.status).json({ message: err.message });
    logger.error("partagerPositionLivraison:", err); res.status(500).json({ message: "Erreur serveur." });
  }
};


// ── Contrôle VIT AUTO (2026-11-29) — voir services/controle/controleCommercial.js
export const repondreControleClient = async (req, res) => {
  const { repondreClient } = await import("../services/controle/controleCommercial.js");
  try { const r = await repondreClient({ bookingId: req.params.id, user: req.user, aEuLieu: req.body?.aEuLieu === true }); res.status(r.statut).json({ message: r.message }); }
  catch (err) { logger.error("repondreControleClient:", err); res.status(500).json({ message: "Erreur serveur." }); }
};
export const lireCodeRemise = async (req, res) => {
  const { codeRemisePourClient } = await import("../services/controle/controleCommercial.js");
  try { const r = await codeRemisePourClient({ bookingId: req.params.id, user: req.user }); res.status(r.statut).json(r.statut === 200 ? { code: r.code, confirmeLe: r.confirmeLe } : { message: r.message }); }
  catch (err) { logger.error("lireCodeRemise:", err); res.status(500).json({ message: "Erreur serveur." }); }
};
export const saisirCodeRemise = async (req, res) => {
  const { confirmerRemise } = await import("../services/controle/controleCommercial.js");
  try { const r = await confirmerRemise({ bookingId: req.params.id, user: req.user, code: req.body?.code }); res.status(r.statut).json({ message: r.message, confirmeLe: r.confirmeLe || null }); }
  catch (err) { logger.error("saisirCodeRemise:", err); res.status(500).json({ message: "Erreur serveur." }); }
};

// ═══════════════════════════════════════════════════════════════════════════════
// RÉPONSE DEPUIS L'E-MAIL (lot D3, 22/12/2026) — publique, le jeton signé fait
// foi (services/reponseParEmail.js). GET : état seul, aucune écriture.
// ═══════════════════════════════════════════════════════════════════════════════
export const getReponseEmail = async (req, res) => {
  try {
    const { etatReponse } = await import("../services/reponseParEmail.js");
    const etat = await etatReponse(req.query.j);
    res.status(etat.etat === "invalide" ? 400 : 200).json(etat);
  } catch (err) {
    logger.error("getReponseEmail:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const postReponseEmail = async (req, res) => {
  try {
    const { repondreParEmail } = await import("../services/reponseParEmail.js");
    const { j, choix, motif, note, heure, adresse } = req.body || {};
    const { statusCode, body } = await repondreParEmail({ jeton: j, choix, motif, note, heure, adresse });
    res.status(statusCode).json(body);
  } catch (err) {
    logger.error("postReponseEmail:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// INTERVENANTS D'UNE SOCIÉTÉ (lot « Intervenants », 24/12/2026) — voir
// services/chauffeur/intervenants.js. Le lien de mission est public : le jeton
// aléatoire fait foi, il n'ouvre que la mission.
// ═══════════════════════════════════════════════════════════════════════════════
const repondreIntervenant = (nom, fn) => async (req, res) => {
  try { res.json(await fn(req)); }
  catch (err) {
    if (err?.status) return res.status(err.status).json({ message: err.message, ...(err.code ? { code: err.code } : {}) });
    logger.error(`${nom}:`, err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
const intervenants = () => import("../services/chauffeur/intervenants.js");
export const listerIntervenants = repondreIntervenant("listerIntervenants", async (req) =>
  (await intervenants()).intervenantsPossibles({ bookingId: req.params.id, user: req.user }));
export const remplacerIntervenant = repondreIntervenant("remplacerIntervenant", async (req) => {
  const r = await (await intervenants()).remplacerChauffeur({ bookingId: req.params.id, user: req.user, driverId: req.body?.driverId, notifier: notify });
  const maj = await Booking.findById(req.params.id).catch(() => null);
  if (maj) emitBookingUpdate(maj); // client et partenaire voient le nouveau chauffeur sans recharger
  return r;
});
// Loisirs (lot Loisirs, 24/12/2026) : le lien d'une activité couvre la SÉANCE
// (services/loisirs/missionSeance.js) ; même adresse /mission/:jeton.
const seances = () => import("../services/loisirs/missionSeance.js");
// Vente (lot Vendeur, 24/12/2026) : lien du commercial qui reçoit l'essai
// (services/vente/missionCommercial.js) ; même adresse /mission/:jeton.
const essais = () => import("../services/vente/missionCommercial.js");
// Import-export (lot import-export, 25/12/2026) : lien du responsable du
// dossier chez l'exportateur (services/importExport/missionDossier.js).
const dossiersIE = () => import("../services/importExport/missionDossier.js");
export const emettreLienMission = repondreIntervenant("emettreLienMission", async (req) => {
  const estActivite = mongoose.Types.ObjectId.isValid(String(req.params.id))
    && await Booking.exists({ _id: req.params.id, type: "activite" });
  if (estActivite) return (await seances()).emettreLienSeance({ bookingId: req.params.id, user: req.user, intervenant: req.body?.intervenant });
  return (await intervenants()).emettreLienMission({ bookingId: req.params.id, user: req.user, intervenant: req.body?.intervenant });
});
export const lireMissionParLien = repondreIntervenant("lireMissionParLien", async (req) => {
  const s = await seances();
  if (await s.trouverSeance(req.params.jeton)) return s.lireSeance(req.params.jeton);
  const e = await essais();
  if (await e.trouverEssai(req.params.jeton)) return e.lireEssai(req.params.jeton);
  const d = await dossiersIE();
  if (await d.trouverDossier(req.params.jeton)) return d.lireDossier(req.params.jeton);
  return (await intervenants()).lireMission(req.params.jeton);
});
export const rapportEssaiParLien = repondreIntervenant("rapportEssaiParLien", async (req) =>
  (await essais()).rapportEssai(req.params.jeton, { resultat: req.body?.resultat, note: req.body?.note, nouvelleDate: req.body?.nouvelleDate, nouvelleHeure: req.body?.nouvelleHeure }));
export const documentDossierParLien = repondreIntervenant("documentDossierParLien", async (req) =>
  (await dossiersIE()).deposerDocument(req.params.jeton, { document: req.body?.document, fichier: req.body?.fichier }));
export const expeditionDossierParLien = repondreIntervenant("expeditionDossierParLien", async (req) =>
  (await dossiersIE()).declarerExpedition(req.params.jeton, {
    transporteur: req.body?.transporteur, suivi: req.body?.suivi, type: req.body?.type, depart: req.body?.depart, arriveePrevue: req.body?.arriveePrevue,
  }));
export const transportDossierParLien = repondreIntervenant("transportDossierParLien", async (req) =>
  (await dossiersIE()).majTransport(req.params.jeton, { etat: req.body?.etat, arriveePrevue: req.body?.arriveePrevue }));
export const billetSeanceParLien = repondreIntervenant("billetSeanceParLien", async (req) =>
  (await seances()).scannerBilletSeance(req.params.jeton, req.body?.jeton));
export const avancerMissionParLien = repondreIntervenant("avancerMissionParLien", async (req) =>
  (await intervenants()).avancerMission(req.params.jeton, String(req.body?.statut || ""), updateBookingStatus));
export const positionMissionParLien = repondreIntervenant("positionMissionParLien", async (req) =>
  (await intervenants()).positionMission(req.params.jeton, { lat: req.body?.lat, lng: req.body?.lng, precision: req.body?.precision, arret: req.body?.arret === true }));
// Location (lot Loueur, 24/12/2026) : remise contre le code du client, état des lieux de retour.
export const remiseMissionParLien = repondreIntervenant("remiseMissionParLien", async (req) =>
  (await intervenants()).remettreVehicule(req.params.jeton, { code: req.body?.code, etatDesLieux: req.body?.etatDesLieux }, { updateBookingStatus, enregistrerEtatDesLieux }));
export const retourMissionParLien = repondreIntervenant("retourMissionParLien", async (req) =>
  (await intervenants()).retourVehicule(req.params.jeton, { etatDesLieux: req.body?.etatDesLieux }, { enregistrerEtatDesLieux }));
