/**
 * VIT AUTO — Délai de réponse partenaire (Booking Engine, 2026-09)
 *
 * Depuis la suppression du gate admin manuel, une réservation approuvée
 * (système ou admin) attend une action du partenaire (accepter/refuser/
 * proposer une alternative) — jusqu'ici rien ne relançait ce dernier ni ne
 * faisait avancer la réservation en cas de silence. Même pattern que
 * bookingReminders.js/partnerReminders.js : volontairement PAS un job BullMQ
 * (quota Redis Upstash déjà sous tension) — un setInterval en mémoire, scan
 * toutes les 5 min (un scan horaire serait trop grossier).
 *
 * Délai de réponse : 2 h, jour et nuit (décision de l'exploitant du
 * 2026-12-08, programme de consolidation — étape 3). Il était de 30 min :
 * une demande reçue à 23 h était annulée à 23 h 30, avant que le loueur ait pu
 * la voir. Rappels à 1 h puis à 1 h 45 (« expire dans 15 minutes »).
 * Les champs `reminder15SentAt` / `reminder25SentAt` gardent leur nom
 * historique (aucune migration) : ce sont le 1er et le 2e rappel.
 */
import logger from "./logger.js";
import { avecVerrou } from "./schedulerLock.js";
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import { dispatch } from "../queue/index.js";
import { notify } from "../controllers/bookingController.js";
import { nonBloquant } from "./nonBloquant.js";

const MINUTE = 60 * 1000;
export const DELAI_REPONSE_MS  = 120 * MINUTE;
export const PREMIER_RAPPEL_MS = 60 * MINUTE;
export const DERNIER_RAPPEL_MS = 105 * MINUTE;
const MINUTES_RESTANTES = Math.round((DELAI_REPONSE_MS - DERNIER_RAPPEL_MS) / MINUTE);

function resolveOwnerId(booking) {
  return booking.vehicle?.owner?._id?.toString()  || booking.vehicle?.owner?.toString()
    || booking.driver?.owner?._id?.toString()   || booking.driver?.owner?.toString()
    || booking.activity?.owner?._id?.toString() || booking.activity?.owner?.toString() || booking.part?.owner?.toString()
    || null;
}

function serviceTitleOf(booking) {
  return booking.vehicle?.title
    || (booking.driver ? `${booking.driver.firstName || ""} ${booking.driver.lastName || ""}`.trim() : null)
    || booking.activity?.title
    || booking.part?.title
    || "votre annonce";
}

async function findAwaitingPartnerAction(olderThanMs, notOlderThanMs) {
  const now = new Date();
  const query = {
    status: "pending",
    "adminValidation.status": "approved",
    partnerNotifiedAt: { $ne: null, $lte: new Date(now.getTime() - olderThanMs) },
  };
  if (notOlderThanMs != null) {
    query.partnerNotifiedAt.$gt = new Date(now.getTime() - notOlderThanMs);
  }
  return Booking.find(query)
    .populate("vehicle",  "owner title")
    .populate("driver",   "owner firstName lastName")
    .populate("activity", "owner title").populate("part", "owner title");
}

export async function checkPartnerResponseTimeouts() {
  let reminded15 = 0, reminded25 = 0, expired = 0;
  try {
    // ── Premier rappel (1 h) ─────────────────────────────────────────────────
    const due15 = (await findAwaitingPartnerAction(PREMIER_RAPPEL_MS)).filter((b) => !b.reminder15SentAt);
    for (const booking of due15) {
      const ownerId = resolveOwnerId(booking);
      if (ownerId) {
        await notify(ownerId, "system", "⏰ Rappel — réservation en attente",
          `Réservation ${booking.reference} toujours en attente de votre réponse.`, "/vendor/dashboard");
        dispatch.partnerBookingApproved(booking, ownerId, serviceTitleOf(booking)).catch(nonBloquant("partnerResponseReminders"));
      }
      await Booking.updateOne({ _id: booking._id, reminder15SentAt: null }, { $set: { reminder15SentAt: new Date() } });
      reminded15 += 1;
    }

    // ── Dernier rappel (1 h 45) ──────────────────────────────────────────────
    const due25 = (await findAwaitingPartnerAction(DERNIER_RAPPEL_MS)).filter((b) => !b.reminder25SentAt);
    for (const booking of due25) {
      const ownerId = resolveOwnerId(booking);
      if (ownerId) {
        await notify(ownerId, "system", "⏰ Dernier rappel — réservation en attente",
          `Réservation ${booking.reference} expire dans ${MINUTES_RESTANTES} minutes sans réponse de votre part.`, "/vendor/dashboard");
        dispatch.partnerBookingApproved(booking, ownerId, serviceTitleOf(booking)).catch(nonBloquant("partnerResponseReminders"));
      }
      await Booking.updateOne({ _id: booking._id, reminder25SentAt: null }, { $set: { reminder25SentAt: new Date() } });
      reminded25 += 1;
    }

    // ── Expiration (2 h) ─────────────────────────────────────────────────────
    const dueExpire = await findAwaitingPartnerAction(DELAI_REPONSE_MS);
    for (const booking of dueExpire) {
      const updated = await Booking.findOneAndUpdate(
        { _id: booking._id, status: "pending" },
        {
          $set: {
            status: "cancelled",
            cancelledAt: new Date(),
            cancelledBy: "system",
            cancelReasonCode: "partner_no_response",
            cancelReason: "Le partenaire n'a pas répondu dans le délai imparti (2 heures).",
          },
          $push: { auditTrail: { action: "partner_response_expired", actorType: "SYSTEM", source: "SYSTEM" } },
        },
        { returnDocument: "after" },
      );
      if (!updated) continue; // déjà traité entre-temps (idempotence)

      if (booking.client) {
        await notify(booking.client, "booking_cancelled", "❌ Réservation expirée",
          `Votre réservation ${booking.reference} a expiré faute de réponse du partenaire. Nous vous invitons à réserver un autre véhicule.`,
          `/suivi/${booking._id}`).catch(nonBloquant("partnerResponseReminders"));
      }
      const ownerId = resolveOwnerId(booking);
      if (ownerId) {
        await User.find({ role: "admin", isActive: true }).limit(0).select("_id").lean().then((admins) =>
          Promise.all(admins.map((a) => notify(a._id, "system", "⚠️ Expiration partenaire",
            `Réservation ${booking.reference} auto-annulée — le partenaire n'a jamais répondu.`, "/admin?tab=bookings")))
        ).catch(nonBloquant("partnerResponseReminders"));
      }
      expired += 1;
    }

    if (reminded15 || reminded25 || expired) {
      logger.info("[PartnerResponseReminders] Cycle terminé", { reminded15, reminded25, expired });
    }
    return { reminded15, reminded25, expired };
  } catch (err) {
    logger.error("checkPartnerResponseTimeouts:", err);
    return { reminded15, reminded25, expired };
  }
}

// Chaque cycle passe par le verrou partagé entre instances (voir
// utils/schedulerLock.js) : jamais deux exécutions simultanées du même cycle.
let _interval = null;
export function startPartnerResponseScheduler() {
  if (_interval) return;
  setTimeout(() => avecVerrou("partnerResponseReminders", 4 * 60 * 1000, () => checkPartnerResponseTimeouts()).catch(nonBloquant("partnerResponseReminders")), 2 * 60 * 1000); // 2 min après le démarrage
  _interval = setInterval(() => avecVerrou("partnerResponseReminders", 4 * 60 * 1000, () => checkPartnerResponseTimeouts()).catch(nonBloquant("partnerResponseReminders")), 5 * 60 * 1000); // toutes les 5 min
}
