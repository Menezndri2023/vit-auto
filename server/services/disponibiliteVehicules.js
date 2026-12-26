// ═══════════════════════════════════════════════════════════════════════════
// Disponibilité des véhicules en location — tenue à jour dans le temps
// (vérification du 2026-11-29).
//
// `Vehicle.available` n'était recalculé qu'à un changement de statut d'une
// réservation (syncVehicleAvailability) ou par un bouton d'administration.
// Rien ne le remettait à jour quand les DATES arrivaient : un véhicule réservé
// pour la semaine suivante restait « disponible » le jour du départ, et un
// véhicule rendu restait « indisponible » si la réservation n'était pas close.
// Ce planificateur repasse toutes les heures sur les annonces publiées.
//
// Règle unique (la même pour la synchro d'un véhicule et la synchro globale) :
//   disponible = pas en pause manuelle ET aucune réservation active ne couvre
//   aujourd'hui. Un véhicule vendu n'est jamais remis en disponibilité.
// ═══════════════════════════════════════════════════════════════════════════
import Vehicle from "../models/Vehicle.js";
import Booking from "../models/Booking.js";
import logger from "../utils/logger.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { avecVerrou } from "../utils/schedulerLock.js";

// Statuts d'une réservation qui occupe le véhicule sur ses dates.
export const STATUTS_OCCUPANTS = [
  "pending", "confirmed", "preparing", "ready", "in_progress",
  "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation",
];

const bornesDuJour = (now = new Date()) => {
  const debut = new Date(now); debut.setHours(0, 0, 0, 0);
  return { debut, fin: new Date(debut.getTime() + 86400000) };
};

/** Filtre des réservations qui occupent un véhicule aujourd'hui. */
export const filtreOccupationDuJour = (now = new Date()) => {
  const { debut, fin } = bornesDuJour(now);
  return { status: { $in: STATUTS_OCCUPANTS }, "location.startDate": { $lt: fin }, "location.endDate": { $gt: debut } };
};

/** Recalcule `available` de toutes les annonces de location publiées. */
export async function synchroniserDisponibilites(now = new Date()) {
  const vehicles = await Vehicle.find({ type: "location", status: "approved" }).select("_id available manuallyPaused").limit(0).lean();
  const occupees = await Booking.find(filtreOccupationDuJour(now)).select("vehicle -_id").lean();
  const occupiedIds = new Set(occupees.map((b) => b.vehicle?.toString()).filter(Boolean));
  const ops = [];
  for (const v of vehicles) {
    const attendu = !v.manuallyPaused && !occupiedIds.has(v._id.toString());
    if (v.available !== attendu) ops.push({ updateOne: { filter: { _id: v._id, status: "approved" }, update: { $set: { available: attendu } } } });
  }
  if (ops.length) await Vehicle.bulkWrite(ops);
  return { total: vehicles.length, occupied: occupiedIds.size, updated: ops.length };
}

let _interval = null;
export function startAvailabilityScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("disponibiliteVehicules", 20 * 60 * 1000, () => synchroniserDisponibilites())
    .then((r) => { if (r?.result?.updated) logger.info(`[disponibilite] ${r.result.updated} annonce(s) mise(s) à jour`); })
    .catch(nonBloquant("disponibiliteVehicules"));
  setTimeout(cycle, 3 * 60 * 1000);
  _interval = setInterval(cycle, 60 * 60 * 1000);
}
