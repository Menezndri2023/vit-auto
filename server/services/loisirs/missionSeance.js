// ═══════════════════════════════════════════════════════════════════════════
// LIEN DE SÉANCE DU GUIDE / MONITEUR (lot Loisirs, 24/12/2026)
//
// Décisions validées par l'exploitant :
//   · le lien couvre une SÉANCE (activité + date et heure exactes), pas une
//     seule réservation : le guide accueille un groupe ;
//   · le gérant le crée depuis « Gérer » sur n'importe quelle réservation de
//     la séance, avec le prénom du guide (facultatif) ;
//   · le guide, sans compte, voit l'activité, l'heure, le point de rendez-vous,
//     la durée et la liste des participants (« Prénom I. », nombre de
//     personnes, billet présenté ou non) — ni téléphone, ni e-mail, ni montant ;
//   · il valide les billets à QR code : l'appareil photo ouvre /billet/:jeton,
//     et la page présente le billet AVEC le jeton de séance gardé sur le
//     téléphone. Seuls les billets de CETTE séance sont acceptés ;
//   · recréer le lien désactive le précédent.
//
// Le scan reprend exactement les règles du scan du partenaire
// (services/billetActivite.js) : billet annulé ou déjà présenté refusé,
// tentatives refusées comptées, écriture conditionnelle (un seul passage),
// « pas pour aujourd'hui » signalé sans refuser.
// ═══════════════════════════════════════════════════════════════════════════
import crypto from "crypto";
import mongoose from "mongoose";
import Booking from "../../models/Booking.js";
import MissionSeance from "../../models/MissionSeance.js";
import { refusDeScan, horsCreneau } from "../billetActivite.js";
import { IntervenantError } from "../chauffeur/intervenants.js";

const JETON_RE = /^[A-Za-z0-9_-]{32,64}$/;
const BILLET_RE = /^[0-9a-f]{64}$/;
// Une réservation compte dans la séance une fois acceptée, et tant qu'elle n'est pas annulée.
const STATUTS_EXCLUS = ["pending", "cancelled", "transaction_not_concluded"];
// Le lien reste ouvert jusqu'au lendemain de la fin de la séance.
const DELAI_APRES_FIN_MS = 24 * 3600 * 1000;

const nouveauJeton = () => crypto.randomBytes(32).toString("base64url");
const origine = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/+$/, "");
const fmt = (d) => (d ? new Date(d).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" }) : "");
const prenomInitiale = (ci = {}) => {
  const initiale = (ci.lastName || "").slice(0, 1);
  return [ci.firstName || "", initiale ? `${initiale}.` : ""].filter(Boolean).join(" ") || null;
};
const ownerDe = (activity) => String(activity?.owner?._id || activity?.owner || "");
const finSeance = (date, activity) => new Date(new Date(date).getTime() + (activity?.durationMinutes || 60) * 60000);

/** Le gérant crée (ou recrée) le lien de la séance de cette réservation. */
export async function emettreLienSeance({ bookingId, user, intervenant }) {
  if (!mongoose.Types.ObjectId.isValid(String(bookingId))) throw new IntervenantError(404, "Commande introuvable.");
  const b = await Booking.findById(bookingId).populate("activity", "owner title durationMinutes");
  if (!b) throw new IntervenantError(404, "Commande introuvable.");
  if (b.type !== "activite") throw new IntervenantError(409, "Pas de lien de séance pour ce service.");
  const owner = ownerDe(b.activity);
  const estAdmin = user?.role === "admin";
  if (!estAdmin && owner !== String(user?._id || "")) throw new IntervenantError(403, "Accès refusé.");
  if (STATUTS_EXCLUS.includes(b.status) || b.status === "completed") {
    throw new IntervenantError(409, b.status === "pending"
      ? "Acceptez d'abord la réservation : le lien sert au guide une fois la séance confirmée."
      : "Cette réservation est terminée ou annulée : plus de lien de séance.", "STATUT_LIEN");
  }
  const date = b.activite?.date;
  if (!date) throw new IntervenantError(409, "Cette réservation n'a pas de date de séance.", "SANS_DATE");
  if (Date.now() > finSeance(date, b.activity).getTime() + DELAI_APRES_FIN_MS) {
    throw new IntervenantError(409, "Cette séance est passée : plus de lien de séance.", "STATUT_LIEN");
  }

  const jeton = nouveauJeton();
  const prenom = String(intervenant || "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  // Une fiche par séance : la recréer remplace le jeton, l'ancien lien ne marche plus.
  await MissionSeance.findOneAndUpdate(
    { activity: b.activity._id, date },
    { $set: { owner, jeton, intervenant: prenom, emisLe: new Date(), emisPar: user?._id || null } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  await Booking.updateOne({ _id: b._id }, {
    $push: { auditTrail: { action: "lien_seance_emis", actorType: estAdmin ? "ADMIN" : "PARTNER", actorId: user?._id || null, source: "DASHBOARD", ...(prenom ? { metadata: { intervenant: prenom } } : {}) } },
  });

  const lien = `${origine()}/mission/${jeton}`;
  const message = `Bonjour${prenom ? ` ${prenom}` : ""}, voici la séance « ${b.activity?.title || ""} » du ${fmt(date)} (VIT AUTO). `
    + "Ouvrez ce lien pour voir le point de rendez-vous et la liste des participants. "
    + `Gardez-le ouvert sur votre téléphone : en scannant le QR code d'un participant avec l'appareil photo, son billet est validé. ${lien}`;
  return { lien, message: message.replace(/\s+/g, " ").trim(), telephone: null };
}

/** La séance de ce jeton, ou null si le jeton n'est pas un lien de séance. */
export async function trouverSeance(jeton) {
  if (!JETON_RE.test(String(jeton || ""))) return null;
  return MissionSeance.findOne({ jeton }).populate("activity", "owner title durationMinutes pointRendezVous adresse ville");
}

async function seanceOuverte(jeton) {
  const s = await trouverSeance(jeton);
  if (!s || !s.activity) throw new IntervenantError(404, "Lien de séance invalide ou expiré.");
  if (Date.now() > finSeance(s.date, s.activity).getTime() + DELAI_APRES_FIN_MS) {
    throw new IntervenantError(404, "Cette séance est passée : le lien n'est plus actif.");
  }
  return s;
}

const filtreSeance = (s) => ({ activity: s.activity._id, type: "activite", "activite.date": s.date, status: { $nin: STATUTS_EXCLUS } });

/** Vue du guide : la séance et ses participants, rien de plus. */
export async function lireSeance(jeton) {
  const s = await seanceOuverte(jeton);
  const resas = await Booking.find(filtreSeance(s))
    .select("reference clientInfo.firstName clientInfo.lastName activite.participants activite.billet.scanneLe activite.billet.jeton")
    .sort({ createdAt: 1 }).lean();
  const participants = resas.map((r) => ({
    reference: r.reference || null,
    client: prenomInitiale(r.clientInfo),
    personnes: r.activite?.participants || 1,
    billet: Boolean(r.activite?.billet?.jeton),
    present: Boolean(r.activite?.billet?.scanneLe),
    presenteLe: r.activite?.billet?.scanneLe || null,
  }));
  const a = s.activity;
  return {
    type: "seance",
    intervenant: s.intervenant || null,
    activite: a.title || null,
    date: s.date,
    dateFin: finSeance(s.date, a),
    dureeMinutes: a.durationMinutes || null,
    rendezVous: a.pointRendezVous || [a.adresse, a.ville].filter(Boolean).join(", ") || null,
    participants,
    totalPersonnes: participants.reduce((n, p) => n + p.personnes, 0),
    personnesPresentes: participants.filter((p) => p.present).reduce((n, p) => n + p.personnes, 0),
  };
}

/** Le guide valide un billet de SA séance. */
export async function scannerBilletSeance(jeton, jetonBillet) {
  const s = await seanceOuverte(jeton);
  const billet = String(jetonBillet || "").trim();
  if (!BILLET_RE.test(billet)) throw new IntervenantError(400, "Billet illisible.");
  const b = await Booking.findOne({ "activite.billet.jeton": billet });
  if (!b) throw new IntervenantError(404, "Billet inconnu.");
  // L'appartenance AVANT le verdict : le lien n'apprend rien d'un billet d'une autre séance.
  const memeSeance = String(b.activity) === String(s.activity._id)
    && b.activite?.date && new Date(b.activite.date).getTime() === new Date(s.date).getTime();
  if (!memeSeance) throw new IntervenantError(403, "Ce billet n'est pas pour cette séance.", "AUTRE_SEANCE");

  const refus = refusDeScan(b);
  if (refus) {
    if (refus.dejaScanne) await Booking.updateOne({ _id: b._id }, { $inc: { "activite.billet.refus": 1 } });
    throw new IntervenantError(refus.statut, refus.message, refus.dejaScanne ? "DEJA_PRESENTE" : null);
  }
  const owner = ownerDe(s.activity);
  const pose = await Booking.updateOne(
    { _id: b._id, "activite.billet.scanneLe": null },
    {
      $set: { "activite.billet.scanneLe": new Date(), "activite.billet.scannePar": owner || null },
      $push: { auditTrail: { action: "billet_scanne", actorType: "PARTNER", actorId: owner || null, source: "MISSION", ...(s.intervenant ? { metadata: { intervenant: s.intervenant } } : {}) } },
    },
  );
  if (pose.modifiedCount !== 1) throw new IntervenantError(409, "Billet déjà présenté.", "DEJA_PRESENTE");
  return {
    valide: true,
    reference: b.reference,
    client: prenomInitiale(b.clientInfo),
    activite: s.activity.title || null,
    participants: b.activite?.participants || 1,
    date: b.activite?.date || null,
    horsCreneau: horsCreneau(b),
  };
}
