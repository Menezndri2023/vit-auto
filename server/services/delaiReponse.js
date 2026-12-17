// ── Délai de réponse des chauffeurs (2026-11-30) ────────────────────────────
//
// Le client d'un chauffeur réserve souvent pour le jour même ou le lendemain
// (transfert aéroport) : savoir qu'on aura une réponse vite compte autant que
// le prix. On mesure, sur les 180 derniers jours, le temps entre la demande
// (ou la notification du partenaire, si elle est plus tardive) et sa première
// décision (Booking.partnerRespondedAt), et on publie la MÉDIANE — une
// moyenne serait écrasée par une seule demande oubliée un week-end.
//
// Rien n'est affiché sous MIN_REPONSES : trois réponses ne disent pas grand-
// chose, une seule rien du tout, et un badge faux ruine la confiance.
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";

export const MIN_REPONSES = 3;
export const SEUIL_REPOND_VITE_MIN = 60;
const FENETRE_MS = 180 * 864e5;

const mediane = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Map<idChauffeur, { medianeMinutes, reponses, repondVite }> (seulement ceux qui ont assez de réponses). */
export async function delaisReponseChauffeurs(ids, maintenant = new Date()) {
  const res = new Map();
  if (!ids?.length) return res;
  const lignes = await Booking.find({
    type: "chauffeur", driver: { $in: ids }, partnerRespondedAt: { $ne: null },
    createdAt: { $gte: new Date(maintenant.getTime() - FENETRE_MS) },
  }).select("driver createdAt partnerNotifiedAt partnerRespondedAt").lean();

  const parChauffeur = new Map();
  for (const b of lignes) {
    const depart = new Date(b.partnerNotifiedAt && b.partnerNotifiedAt > b.createdAt ? b.partnerNotifiedAt : b.createdAt).getTime();
    const minutes = Math.max(0, (new Date(b.partnerRespondedAt).getTime() - depart) / 60000);
    const cle = String(b.driver);
    if (!parChauffeur.has(cle)) parChauffeur.set(cle, []);
    parChauffeur.get(cle).push(minutes);
  }
  for (const [cle, xs] of parChauffeur) {
    if (xs.length < MIN_REPONSES) continue;
    const med = Math.round(mediane(xs));
    res.set(cle, { medianeMinutes: med, reponses: xs.length, repondVite: med <= SEUIL_REPOND_VITE_MIN });
  }
  return res;
}

// ── Délai de réponse d'un PARTENAIRE, tous métiers (2026-12-17) ──────────
// Même mesure, mêmes garde-fous, sur toutes ses réservations : véhicules
// (location), fiches chauffeur, activités et pièces. Le partenaire n'est pas
// porté par la réservation — c'est le propriétaire de l'annonce réservée.
const depuisDemande = (b) => {
  const depart = new Date(b.partnerNotifiedAt && b.partnerNotifiedAt > b.createdAt ? b.partnerNotifiedAt : b.createdAt).getTime();
  return Math.max(0, (new Date(b.partnerRespondedAt).getTime() - depart) / 60000);
};

/** { medianeMinutes, reponses, repondVite, libelle } ou null (pas assez de réponses). */
export async function delaiReponsePartenaire(ownerId, maintenant = new Date()) {
  if (!ownerId) return null;
  const [vehicules, chauffeurs, activites, pieces] = await Promise.all([
    Vehicle.find({ owner: ownerId }).distinct("_id"),
    Driver.find({ owner: ownerId }).distinct("_id"),
    Activity.find({ owner: ownerId }).distinct("_id"),
    SparePart.find({ owner: ownerId }).distinct("_id"),
  ]);
  const ou = [
    vehicules.length && { vehicle: { $in: vehicules } },
    chauffeurs.length && { driver: { $in: chauffeurs } },
    activites.length && { activity: { $in: activites } },
    pieces.length && { part: { $in: pieces } },
  ].filter(Boolean);
  if (!ou.length) return null;
  const lignes = await Booking.find({
    $or: ou, partnerRespondedAt: { $ne: null },
    createdAt: { $gte: new Date(maintenant.getTime() - FENETRE_MS) },
  }).select("createdAt partnerNotifiedAt partnerRespondedAt").lean();
  if (lignes.length < MIN_REPONSES) return null;
  const med = Math.round(mediane(lignes.map(depuisDemande)));
  return { medianeMinutes: med, reponses: lignes.length, repondVite: med <= SEUIL_REPOND_VITE_MIN, libelle: libelleDelai(med) };
}

/** « en moins d'une heure », « en 3 h environ », « sous 24 h »… */
export function libelleDelai(minutes) {
  if (minutes == null) return null;
  if (minutes <= 15) return "en moins de 15 min";
  if (minutes <= 60) return "en moins d'une heure";
  if (minutes <= 24 * 60) return `en ${Math.round(minutes / 60)} h environ`;
  return "sous quelques jours";
}
