// ═══════════════════════════════════════════════════════════════════════════
// INTERVENANTS D'UNE SOCIÉTÉ — missions chauffeur (lot « Intervenants »,
// 2026-12-24)
//
// Exploitant : « si c'est le gérant qui gère le compte des chauffeurs, comment
// se fera le parcours client ? ». Deux décisions validées :
//   1. Le gérant peut confier la mission à un autre de SES chauffeurs avant le
//      départ. Le client est prévenu (application, e-mail, WhatsApp) du nom du
//      nouveau chauffeur et de son véhicule, et peut annuler sans frais.
//   2. Le chauffeur salarié n'a pas de compte : il reçoit un LIEN DE MISSION
//      (jeton aléatoire) pour suivre les étapes et partager sa position. Chaque
//      étape passe par la MÊME machine à états que le tableau de bord
//      (updateBookingStatus via invokeController) : mêmes gardes horaires, mêmes
//      notifications au client, même effacement de la position.
//
// Le lien n'ouvre QUE la mission : ni téléphone du client, ni montant, ni
// autre commande. Il cesse de marcher quand la mission est terminée ou
// annulée, quand le chauffeur est remplacé, ou quand le gérant le réémet.
//
// Lot Loueur (24/12/2026) : le MÊME lien sert à l'agent qui remet un véhicule
// de location (à l'agence ou livré). Il voit le véhicule, le lieu et l'heure ;
// il indique « véhicule prêt » / « je pars livrer » (GPS pendant le trajet),
// puis remet le véhicule contre le CODE DE REMISE du client (preuve), avec
// l'état des lieux photo si l'outil est inclus dans la formule du loueur ; au
// retour, il fait l'état des lieux de retour. Chaque action passe par les
// fonctions du tableau de bord (updateBookingStatus, confirmerRemise,
// enregistrerEtatDesLieux) : mêmes règles, mêmes notifications.
//
// Lot Pièces (25/12/2026) : le même lien sert au préparateur ou au livreur
// d'une commande de pièces livrée localement. Il voit la pièce, la quantité,
// l'adresse (itinéraire, instructions) et le client en « Prénom I. » ; il
// indique « je prépare » puis « je pars livrer » (GPS pendant le trajet) et
// remet la commande contre le code de remise du client. Une commande
// internationale ou en import (transporteur, numéro de suivi) reste suivie
// depuis le tableau de bord : pas de lien.
// ═══════════════════════════════════════════════════════════════════════════
import crypto from "crypto";
import mongoose from "mongoose";
import Booking from "../../models/Booking.js";
import Driver from "../../models/Driver.js";
import User from "../../models/User.js";
import { invokeController } from "../../utils/invokeController.js";
import { ETAPES_CHAUFFEUR, RANG_STATUT_CHAUFFEUR, tropTot } from "../../constants/parcoursChauffeur.js";
import { majPosition, lireSuivi } from "../livraison/suiviLivraison.js";
import { confirmerRemise } from "../controle/controleCommercial.js";
import { outilOuvert } from "../planAccess.js";

export class IntervenantError extends Error {
  constructor(status, message, code = null) { super(message); this.status = status; this.code = code; }
}

// Remplacement possible tant que le chauffeur n'est pas parti chercher le client.
export const STATUTS_REMPLACABLES = ["pending", "confirmed"];
// Le lien sert de l'acceptation jusqu'à la destination.
const STATUTS_LIEN = ["confirmed", "preparing", "in_progress", "client_arrived", "driver_arrived", "waiting_client_validation"];
// Statuts occupant le planning d'un chauffeur (même liste que createBooking).
const STATUTS_OCCUPES = ["pending", "confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded", "waiting_client_validation"];
// Étape suivante pilotable par le lien — l'arrivée/fin côté client reste au client.
const SUIVANT = { confirmed: "preparing", preparing: "in_progress", in_progress: "client_arrived" };
const LIBELLE_ACTION = { preparing: "Je pars chercher le client", in_progress: "Le client est à bord", client_arrived: "Destination atteinte" };

const JETON_RE = /^[A-Za-z0-9_-]{32,64}$/;
const nouveauJeton = () => crypto.randomBytes(32).toString("base64url");
const origine = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/+$/, "");
const nomDe = (d) => [d?.firstName, d?.lastName].filter(Boolean).join(" ").trim();
const vehiculeDe = (d) => {
  const v = d?.vehicule || {};
  const modele = [v.marque, v.modele].filter(Boolean).join(" ");
  return modele || d?.typeVehicule || null;
};
const permisDepose = (d) => Boolean(d?.licenseDocument?.frontImage);

// ── Location : statuts et étapes de l'agent ─────────────────────────────────
const STATUTS_LIEN_LOCATION = ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "transaction_concluded", "waiting_client_validation"];
const STATUTS_APRES_REMISE = ["client_arrived", "transaction_concluded", "waiting_client_validation"];
const estLivree = (b) => b.location?.pickupMethod === "livraison";
// Étape préalable à la remise, la même que le bouton du tableau de bord.
const SUIVANT_LOCATION = {
  livraison: { confirmed: "in_progress", preparing: "in_progress" },
  agence:    { confirmed: "ready", preparing: "ready" },
};
const LIBELLE_LOCATION = { in_progress: "Je pars livrer le véhicule", ready: "Le véhicule est prêt à l'agence" };
const ETAPES_LOCATION = {
  livraison: [["confirmed", "Réservation acceptée"], ["in_progress", "En route vers le client"], ["client_arrived", "Véhicule remis"], ["retour", "Véhicule rendu"]],
  agence:    [["confirmed", "Réservation acceptée"], ["ready", "Véhicule prêt à l'agence"], ["client_arrived", "Véhicule remis"], ["retour", "Véhicule rendu"]],
};
const statutRemise = (b) => (estLivree(b) ? "in_progress" : "ready");

// ── Pièces : statuts et étapes du préparateur / livreur ─────────────────────
const STATUTS_LIEN_PIECE = ["confirmed", "preparing", "in_progress"];
const SUIVANT_PIECE = { confirmed: "preparing", preparing: "in_progress" };
const LIBELLE_PIECE = { preparing: "Je prépare la commande", in_progress: "Je pars livrer" };
const ETAPES_PIECE = [["confirmed", "Commande acceptée"], ["preparing", "En préparation"], ["in_progress", "En route vers le client"], ["waiting_client_validation", "Commande remise"]];
const RANG_PIECE = { confirmed: 0, preparing: 1, ready: 1, in_progress: 2, waiting_client_validation: 3, completed: 3 };
/** Commande livrée par un transporteur (internationale ou en import) : pas de lien. */
export const pieceParTransporteur = (b) => Boolean(b.piece?.international || b.piece?.saleMode === "import");

const proprietaireDe = (b) => String(b.driver?.owner || b.vehicle?.owner || b.part?.owner || "");
const TYPES_LIEN = ["chauffeur", "location", "piece"];

async function chargerPourGerant(bookingId, user, { types = ["chauffeur"] } = {}) {
  if (!mongoose.Types.ObjectId.isValid(String(bookingId))) throw new IntervenantError(404, "Commande introuvable.");
  const b = await Booking.findById(bookingId).populate("driver", "owner firstName lastName vehicule typeVehicule").populate("vehicle", "owner title").populate("part", "owner title");
  if (!b) throw new IntervenantError(404, "Commande introuvable.");
  if (!types.includes(b.type)) {
    throw new IntervenantError(409, types.length === 1 ? "Seule une mission chauffeur se confie à un autre chauffeur." : "Pas de lien de mission pour ce service.");
  }
  const owner = proprietaireDe(b);
  const estAdmin = user?.role === "admin";
  if (!estAdmin && owner !== String(user?._id || "")) throw new IntervenantError(403, "Accès refusé.");
  if (!estAdmin && b.adminValidation?.status && b.adminValidation.status !== "approved") {
    throw new IntervenantError(409, "Cette demande est encore en attente de validation par notre équipe.");
  }
  return { b, owner };
}

async function libre(driverId, b) {
  const debut = b.chauffeur?.date; const fin = b.chauffeur?.dateFin;
  if (!debut || !fin) return true;
  const conflit = await Booking.exists({
    _id: { $ne: b._id }, driver: driverId, status: { $in: STATUTS_OCCUPES },
    "chauffeur.date": { $lt: fin }, "chauffeur.dateFin": { $gt: debut },
  });
  return !conflit;
}

function enConge(d, b) {
  const debut = b.chauffeur?.date; const fin = b.chauffeur?.dateFin;
  if (!debut || !fin) return false;
  return (d.blackoutDates || []).some((x) => new Date(x.start) < new Date(fin) && new Date(x.end) > new Date(debut));
}

/** Chauffeurs de la société à qui la mission peut être confiée. */
export async function intervenantsPossibles({ bookingId, user }) {
  const { b, owner } = await chargerPourGerant(bookingId, user);
  const fiches = await Driver.find({ owner, _id: { $ne: b.driver?._id } })
    .select("firstName lastName status vehicule typeVehicule licenseDocument.frontImage blackoutDates").lean();
  const liste = [];
  for (const d of fiches) {
    let raison = null;
    if (d.status !== "approved") raison = "Fiche non publiée";
    else if (!permisDepose(d)) raison = "Permis non déposé";
    else if (enConge(d, b)) raison = "Indisponible (congé)";
    else if (!(await libre(d._id, b))) raison = "Déjà en mission sur ce créneau";
    liste.push({ id: String(d._id), nom: nomDe(d), vehicule: vehiculeDe(d), disponible: !raison, raison });
  }
  return {
    actuel: { id: String(b.driver?._id || ""), nom: nomDe(b.driver), vehicule: vehiculeDe(b.driver) },
    remplacable: STATUTS_REMPLACABLES.includes(b.status),
    intervenants: liste,
  };
}

/** Le gérant confie la mission à un autre de ses chauffeurs. */
export async function remplacerChauffeur({ bookingId, user, driverId, notifier }) {
  const { b, owner } = await chargerPourGerant(bookingId, user);
  if (!STATUTS_REMPLACABLES.includes(b.status)) {
    throw new IntervenantError(409, "Le chauffeur est déjà parti : la mission ne peut plus changer de chauffeur.", "DEJA_PARTI");
  }
  if (!mongoose.Types.ObjectId.isValid(String(driverId))) throw new IntervenantError(400, "Chauffeur invalide.");
  if (String(driverId) === String(b.driver?._id)) throw new IntervenantError(400, "Ce chauffeur fait déjà la mission.");
  const d = await Driver.findById(driverId).select("owner firstName lastName status vehicule typeVehicule licenseDocument.frontImage blackoutDates");
  if (!d || String(d.owner) !== owner) throw new IntervenantError(403, "Ce chauffeur n'appartient pas à votre société.");
  if (d.status !== "approved") throw new IntervenantError(409, "La fiche de ce chauffeur n'est pas publiée.", "FICHE_NON_PUBLIEE");
  if (!permisDepose(d)) throw new IntervenantError(409, "Le permis de ce chauffeur n'est pas déposé sur sa fiche.", "PERMIS_MANQUANT");
  if (enConge(d, b) || !(await libre(d._id, b))) throw new IntervenantError(409, "Ce chauffeur n'est pas libre sur ce créneau.", "INDISPONIBLE");

  const ancien = nomDe(b.driver);
  const update = {
    $set: {
      driver: d._id,
      "chauffeur.intervenant.initial": b.chauffeur?.intervenant?.initial || b.driver?._id || null,
      "chauffeur.intervenant.remplaceLe": new Date(),
      "chauffeur.intervenant.remplacePar": user?._id || null,
      "chauffeur.intervenant.annulationGratuite": true,
      // L'ancien lien ne doit plus rien ouvrir : un nouveau sera émis pour le nouveau chauffeur.
      "mission.jeton": null,
      "mission.emisLe": null,
    },
    $push: { auditTrail: { action: "chauffeur_remplace", actorType: user?.role === "admin" ? "ADMIN" : "PARTNER", actorId: user?._id || null, source: "DASHBOARD", metadata: { de: String(b.driver?._id || ""), vers: String(d._id) } } },
  };
  // Atomique sur le statut : si le chauffeur part au même moment, rien ne change.
  const maj = await Booking.findOneAndUpdate({ _id: b._id, status: { $in: STATUTS_REMPLACABLES } }, update, { returnDocument: "after" });
  if (!maj) throw new IntervenantError(409, "La mission a changé d'étape entre-temps.", "DEJA_PARTI");

  const nouveau = nomDe(d); const vehicule = vehiculeDe(d);
  const ref = b.reference || "";
  if (b.client && notifier) {
    await notifier(b.client, "system", "🔄 Changement de chauffeur",
      `Pour votre mission ${ref}, la société a confié la course à ${nouveau}${vehicule ? ` (véhicule : ${vehicule})` : ""}${ancien ? ` à la place de ${ancien}` : ""}. `
      + "Si ce changement ne vous convient pas, vous pouvez annuler sans frais depuis votre espace.", "/dashboard");
  }
  return { ok: true, chauffeur: { id: String(d._id), nom: nouveau, vehicule } };
}

/** Émet (ou réémet) le lien de mission de l'intervenant (chauffeur, agent du loueur). */
export async function emettreLienMission({ bookingId, user, intervenant }) {
  const { b } = await chargerPourGerant(bookingId, user, { types: TYPES_LIEN });
  if (b.type === "piece") return emettreLienPiece(b, user, intervenant);
  const location = b.type === "location";
  const statuts = location ? STATUTS_LIEN_LOCATION : STATUTS_LIEN;
  if (!statuts.includes(b.status)) {
    throw new IntervenantError(409, b.status === "pending"
      ? (location ? "Acceptez d'abord la réservation : le lien sert à l'agent une fois la location acceptée." : "Acceptez d'abord la mission : le lien sert au chauffeur une fois la course acceptée.")
      : (location ? "Cette location est terminée ou annulée : plus de lien de mission." : "Cette mission est terminée ou annulée : plus de lien de mission."), "STATUT_LIEN");
  }
  const jeton = nouveauJeton();
  const prenomAgent = location ? String(intervenant || "").replace(/\s+/g, " ").trim().slice(0, 60) || null : null;
  await Booking.updateOne({ _id: b._id }, {
    $set: { "mission.jeton": jeton, "mission.emisLe": new Date(), ...(location ? { "mission.intervenant": prenomAgent } : {}) },
    $push: { auditTrail: { action: "lien_mission_emis", actorType: user?.role === "admin" ? "ADMIN" : "PARTNER", actorId: user?._id || null, source: "DASHBOARD", ...(prenomAgent ? { metadata: { intervenant: prenomAgent } } : {}) } },
  });
  const lien = `${origine()}/mission/${jeton}`;
  const fmt = (d) => (d ? new Date(d).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" }) : "");
  if (location) {
    const quand = fmt(b.location?.startDate);
    const message = `Bonjour${prenomAgent ? ` ${prenomAgent}` : ""}, voici la remise du véhicule ${b.vehicle?.title || ""} (réservation VIT AUTO ${b.reference || ""}${quand ? `, le ${quand}` : ""}). `
      + `Ouvrez ce lien pour voir le lieu, indiquer chaque étape${estLivree(b) ? ", partager votre position pendant la livraison" : ""} et saisir le code de remise que le client vous donnera : ${lien}`;
    return { lien, message: message.replace(/\s+/g, " ").trim(), telephone: null };
  }
  const d = await Driver.findById(b.driver?._id).select("firstName phone").lean();
  const quand = fmt(b.chauffeur?.date);
  const message = `Bonjour ${d?.firstName || ""}, voici votre mission VIT AUTO ${b.reference || ""}${quand ? ` du ${quand}` : ""}. `
    + `Ouvrez ce lien pour voir le lieu de prise en charge, indiquer chaque étape et partager votre position pendant le trajet : ${lien}`;
  return { lien, message: message.replace(/\s+/g, " ").trim(), telephone: d?.phone || null };
}

async function emettreLienPiece(b, user, intervenant) {
  if (pieceParTransporteur(b)) {
    throw new IntervenantError(409, "Commande internationale ou en import : elle part par transporteur, suivez-la depuis votre tableau de bord (numéro de suivi).", "TRANSPORTEUR");
  }
  if (!STATUTS_LIEN_PIECE.includes(b.status)) {
    throw new IntervenantError(409, b.status === "pending"
      ? "Acceptez d'abord la commande : le lien sert au préparateur ou au livreur une fois la commande acceptée."
      : "Cette commande est déjà remise, terminée ou annulée : plus de lien de mission.", "STATUT_LIEN");
  }
  const jeton = nouveauJeton();
  const prenom = String(intervenant || "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  await Booking.updateOne({ _id: b._id }, {
    $set: { "mission.jeton": jeton, "mission.emisLe": new Date(), "mission.intervenant": prenom },
    $push: { auditTrail: { action: "lien_mission_emis", actorType: user?.role === "admin" ? "ADMIN" : "PARTNER", actorId: user?._id || null, source: "DASHBOARD", ...(prenom ? { metadata: { intervenant: prenom } } : {}) } },
  });
  const lien = `${origine()}/mission/${jeton}`;
  const d = b.piece?.delivery || {};
  const message = `Bonjour${prenom ? ` ${prenom}` : ""}, voici la commande VIT AUTO ${b.reference || ""} à livrer (${b.part?.title || "pièce"}${d.ville ? `, ${d.ville}` : ""}). `
    + `Ouvrez ce lien pour voir l'adresse, indiquer chaque étape, partager votre position pendant la livraison et saisir le code de remise que le client vous donnera : ${lien}`;
  return { lien, message: message.replace(/\s+/g, " ").trim(), telephone: null };
}

async function chargerParJeton(jeton) {
  if (!JETON_RE.test(String(jeton || ""))) throw new IntervenantError(404, "Lien de mission invalide ou expiré.");
  const b = await Booking.findOne({ "mission.jeton": jeton, type: { $in: TYPES_LIEN } })
    .populate("driver", "owner firstName lastName vehicule typeVehicule business")
    .populate("vehicle", "owner title marque modele annee immatriculation")
    .populate("part", "owner title brand reference");
  if (!b) throw new IntervenantError(404, "Lien de mission invalide ou expiré.");
  return b;
}

/** Vue de la mission pour le chauffeur, sans compte. Rien de plus que la course. */
export async function lireMission(jeton, maintenant = Date.now()) {
  const b = await chargerParJeton(jeton);
  if (b.type === "location") return lireMissionLocation(b);
  if (b.type === "piece") return lireMissionPiece(b);
  const termine = ["completed", "cancelled"].includes(b.status);
  const rang = b.status === "cancelled" ? -1 : (RANG_STATUT_CHAUFFEUR[b.status] ?? 0);
  const c = b.chauffeur || {};
  const cible = termine ? null : SUIVANT[b.status] || null;
  const attente = cible ? tropTot(cible, c.date, maintenant) : null;
  const prenom = b.clientInfo?.firstName || "";
  const initiale = (b.clientInfo?.lastName || "").slice(0, 1);
  let suivi = null;
  if (!termine) suivi = await lireSuivi({ id: b._id, user: { _id: b.driver?.owner, role: "partenaire" } }).catch(() => null);
  return {
    reference: b.reference || null,
    statut: b.status,
    annulee: b.status === "cancelled",
    terminee: b.status === "completed",
    etapes: ETAPES_CHAUFFEUR.map((e, i) => ({ cle: e.cle, libelle: e.chauffeur, faite: i < rang, courante: i === rang })),
    type: "chauffeur",
    chauffeur: nomDe(b.driver),
    vehicule: vehiculeDe(b.driver),
    client: [prenom, initiale ? `${initiale}.` : ""].filter(Boolean).join(" ") || null,
    date: c.date || null,
    duree: { unite: c.unite || null, quantite: c.quantite ?? null, heures: c.heures ?? null },
    lieuDepart: c.lieuDepart || null,
    lieuDepartPosition: c.lieuDepartPosition?.lat != null ? { lat: c.lieuDepartPosition.lat, lng: c.lieuDepartPosition.lng } : null,
    destination: c.destination || null,
    passagers: c.passagers ?? null,
    bagages: c.bagages ?? null,
    numeroVol: c.numeroVol || null,
    notes: c.notes || null,
    action: cible ? { statut: cible, libelle: LIBELLE_ACTION[cible], disponibleA: attente } : null,
    enRoute: Boolean(suivi?.enRoute),
    partageActif: Boolean(suivi?.partageActif),
  };
}

/** Le chauffeur passe à l'étape suivante : même machine à états que le tableau de bord. */
export async function avancerMission(jeton, statut, updateBookingStatus) {
  const b = await chargerParJeton(jeton);
  const attendu = b.type === "location" ? SUIVANT_LOCATION[estLivree(b) ? "livraison" : "agence"][b.status]
    : b.type === "piece" ? (pieceParTransporteur(b) ? null : SUIVANT_PIECE[b.status]) : SUIVANT[b.status];
  if (!attendu || statut !== attendu) {
    throw new IntervenantError(409, "Cette étape n'est plus possible : rechargez la page.", "ETAPE_INVALIDE");
  }
  const r = await invokeController(updateBookingStatus, {
    params: { id: String(b._id) },
    body: { status: statut },
    user: { _id: proprietaireDe(b), role: "partenaire" },
    source: "MISSION",
  });
  if (r.statusCode >= 400) throw new IntervenantError(r.statusCode, r.body?.message || "Étape refusée.", r.body?.code || null);
  return { ok: true, statut };
}

/** Position du chauffeur pendant le trajet vers le client. */
export async function positionMission(jeton, { lat, lng, precision, arret }) {
  const b = await chargerParJeton(jeton);
  return majPosition({ id: b._id, user: { _id: proprietaireDe(b), role: "partenaire" }, lat, lng, precision, arret });
}

// ── Location : vue, remise et retour par l'agent ────────────────────────────
async function edlOuvert(b) {
  const owner = await User.findById(proprietaireDe(b)).select("_id role teamOf").lean();
  if (!owner) return false;
  return Boolean((await outilOuvert(owner, "etatDesLieux").catch(() => ({ ouvert: false }))).ouvert);
}

async function lireMissionLocation(b) {
  const mode = estLivree(b) ? "livraison" : "agence";
  const termine = ["completed", "cancelled"].includes(b.status);
  const l = b.location || {};
  const departFait = Boolean(b.etatDesLieux?.depart?.faitLe);
  const retourFait = Boolean(b.etatDesLieux?.retour?.faitLe);
  const remis = STATUTS_APRES_REMISE.includes(b.status) || b.status === "completed";
  const rang = b.status === "cancelled" ? -1 : retourFait || b.status === "completed" ? 3 : remis ? 2 : b.status === statutRemise(b) ? 1 : 0;
  const cible = termine ? null : SUIVANT_LOCATION[mode][b.status] || null;
  const outil = termine ? false : await edlOuvert(b);
  const prenom = b.clientInfo?.firstName || "";
  const initiale = (b.clientInfo?.lastName || "").slice(0, 1);
  let suivi = null;
  if (!termine && mode === "livraison") suivi = await lireSuivi({ id: b._id, user: { _id: proprietaireDe(b), role: "partenaire" } }).catch(() => null);
  const v = b.vehicle || {};
  const pos = mode === "livraison" ? l.pickupPosition : null;
  return {
    type: "location",
    mode,
    reference: b.reference || null,
    statut: b.status,
    annulee: b.status === "cancelled",
    terminee: b.status === "completed",
    intervenant: b.mission?.intervenant || null,
    etapes: ETAPES_LOCATION[mode].map(([cle, libelle], i) => ({ cle, libelle, faite: i < rang || (i === 3 && rang === 3), courante: i === rang && i !== 3 })),
    vehicule: v.title || [v.marque, v.modele].filter(Boolean).join(" ") || null,
    client: [prenom, initiale ? `${initiale}.` : ""].filter(Boolean).join(" ") || null,
    date: l.startDate || null,
    dateFin: l.endDate || null,
    lieu: (mode === "livraison" ? pos?.address : null) || l.pickupLocation || null,
    lieuPosition: pos?.lat != null ? { lat: pos.lat, lng: pos.lng } : null,
    lieuRetour: l.returnLocation || null,
    action: cible ? { statut: cible, libelle: LIBELLE_LOCATION[cible], disponibleA: null } : null,
    remise: !termine && b.status === statutRemise(b) ? { codeExige: true, etatDesLieux: outil && !departFait } : null,
    retour: !termine && remis && outil && departFait && !retourFait ? { etatDesLieux: true } : null,
    remiseConfirmee: Boolean(b.controle?.remiseConfirmeeLe),
    etatDesLieux: { depart: departFait, retour: retourFait, outil },
    enRoute: Boolean(suivi?.enRoute),
    partageActif: Boolean(suivi?.partageActif),
  };
}

const edlDepuis = (moment, e = {}) => ({ moment, photos: Array.isArray(e.photos) ? e.photos.filter((x) => typeof x === "string").slice(0, 12) : [], kilometrage: e.kilometrage, carburant: e.carburant, notes: e.notes });

async function enregistrerEdl(b, moment, e, enregistrerEtatDesLieux) {
  const r = await invokeController(enregistrerEtatDesLieux, {
    params: { id: String(b._id) }, body: edlDepuis(moment, e), user: { _id: proprietaireDe(b), role: "partenaire" }, source: "MISSION",
  });
  if (r.statusCode >= 400) throw new IntervenantError(r.statusCode, r.body?.message || "État des lieux refusé.", "ETAT_DES_LIEUX");
}

/**
 * L'agent remet le véhicule : code de remise du client (obligatoire), état
 * des lieux de départ si l'outil est inclus, puis « véhicule remis ».
 */
export async function remettreVehicule(jeton, { code, etatDesLieux } = {}, { updateBookingStatus, enregistrerEtatDesLieux }) {
  const b = await chargerParJeton(jeton);
  if (b.type === "piece") return remettrePiece(b, code, updateBookingStatus);
  if (b.type !== "location") throw new IntervenantError(409, "Cette action concerne une location.", "ETAPE_INVALIDE");
  if (b.status !== statutRemise(b)) {
    throw new IntervenantError(409, estLivree(b) ? "Indiquez d'abord que vous partez livrer le véhicule." : "Indiquez d'abord que le véhicule est prêt à l'agence.", "ETAPE_INVALIDE");
  }
  const owner = proprietaireDe(b);
  const outil = await edlOuvert(b);
  const departFait = Boolean(b.etatDesLieux?.depart?.faitLe);
  if (outil && !departFait && !(Array.isArray(etatDesLieux?.photos) && etatDesLieux.photos.length)) {
    throw new IntervenantError(400, "Prenez au moins une photo du véhicule : l'état des lieux de départ protège le loueur et le client.", "ETAT_DES_LIEUX");
  }
  const rc = await confirmerRemise({ bookingId: b._id, user: { _id: owner, role: "partenaire" }, code });
  if (rc.statut !== 200) throw new IntervenantError(rc.statut, rc.message, rc.statut === 429 ? "TROP_ESSAIS" : "CODE_REMISE");
  await Booking.updateOne({ _id: b._id }, { $push: { auditTrail: { action: "remise_code_confirme", actorType: "PARTNER", actorId: owner || null, source: "MISSION" } } });
  if (outil && !departFait) await enregistrerEdl(b, "depart", etatDesLieux, enregistrerEtatDesLieux);
  const r = await invokeController(updateBookingStatus, {
    params: { id: String(b._id) }, body: { status: "client_arrived" }, user: { _id: owner, role: "partenaire" }, source: "MISSION",
  });
  if (r.statusCode >= 400) throw new IntervenantError(r.statusCode, r.body?.message || "Remise refusée.", r.body?.code || null);
  return { ok: true, statut: "client_arrived" };
}

// ── Pièces : vue et remise par le livreur ───────────────────────────────────
async function lireMissionPiece(b) {
  const termine = ["completed", "cancelled"].includes(b.status);
  const remise = ["waiting_client_validation", "completed"].includes(b.status);
  const rang = b.status === "cancelled" ? -1 : (RANG_PIECE[b.status] ?? 0);
  const cible = termine || pieceParTransporteur(b) ? null : SUIVANT_PIECE[b.status] || null;
  const prenom = b.clientInfo?.firstName || "";
  const initiale = (b.clientInfo?.lastName || "").slice(0, 1);
  const p = b.part || {};
  const d = b.piece?.delivery || {};
  let suivi = null;
  if (!termine && !remise) suivi = await lireSuivi({ id: b._id, user: { _id: proprietaireDe(b), role: "partenaire" } }).catch(() => null);
  return {
    type: "piece",
    reference: b.reference || null,
    statut: b.status,
    annulee: b.status === "cancelled",
    terminee: b.status === "completed",
    remise,
    intervenant: b.mission?.intervenant || null,
    etapes: ETAPES_PIECE.map(([cle, libelle], i) => ({ cle, libelle, faite: i < rang || (i === 3 && rang === 3), courante: i === rang && i !== 3 })),
    piece: p.title || null,
    marque: p.brand || null,
    referencePiece: p.reference || null,
    quantite: b.piece?.quantity ?? 1,
    client: [prenom, initiale ? `${initiale}.` : ""].filter(Boolean).join(" ") || null,
    adresse: [d.address, d.ville].filter(Boolean).join(", ") || null,
    adressePosition: d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null,
    instructions: d.instructions || null,
    action: cible ? { statut: cible, libelle: LIBELLE_PIECE[cible], disponibleA: null } : null,
    remiseAttendue: !termine && b.status === "in_progress" && !pieceParTransporteur(b),
    enRoute: Boolean(suivi?.enRoute),
    partageActif: Boolean(suivi?.partageActif),
  };
}

/** Le livreur remet la commande contre le code de remise du client. */
async function remettrePiece(b, code, updateBookingStatus) {
  if (pieceParTransporteur(b)) throw new IntervenantError(409, "Commande livrée par transporteur : la remise se suit depuis le tableau de bord.", "TRANSPORTEUR");
  if (b.status !== "in_progress") throw new IntervenantError(409, "Indiquez d'abord que vous partez livrer la commande.", "ETAPE_INVALIDE");
  const owner = proprietaireDe(b);
  const rc = await confirmerRemise({ bookingId: b._id, user: { _id: owner, role: "partenaire" }, code });
  if (rc.statut !== 200) throw new IntervenantError(rc.statut, rc.message, rc.statut === 429 ? "TROP_ESSAIS" : "CODE_REMISE");
  await Booking.updateOne({ _id: b._id }, { $push: { auditTrail: { action: "remise_code_confirme", actorType: "PARTNER", actorId: owner || null, source: "MISSION" } } });
  const r = await invokeController(updateBookingStatus, {
    params: { id: String(b._id) }, body: { status: "waiting_client_validation" }, user: { _id: owner, role: "partenaire" }, source: "MISSION",
  });
  if (r.statusCode >= 400) throw new IntervenantError(r.statusCode, r.body?.message || "Remise refusée.", r.body?.code || null);
  return { ok: true, statut: "waiting_client_validation" };
}

/** Au retour du véhicule : état des lieux de retour (outil inclus, départ fait). */
export async function retourVehicule(jeton, { etatDesLieux } = {}, { enregistrerEtatDesLieux }) {
  const b = await chargerParJeton(jeton);
  if (b.type !== "location" || !STATUTS_APRES_REMISE.includes(b.status)) throw new IntervenantError(409, "Le véhicule n'a pas encore été remis au client.", "ETAPE_INVALIDE");
  if (!(await edlOuvert(b))) throw new IntervenantError(403, "L'état des lieux photo n'est pas inclus dans la formule du loueur.", "PLAN_REQUIS");
  await enregistrerEdl(b, "retour", etatDesLieux, enregistrerEtatDesLieux);
  return { ok: true };
}

/**
 * Migration (24/12/2026) : les liens émis pour des chauffeurs avant le lot
 * Loueur (chauffeur.mission) passent à l'emplacement commun `mission`, sans
 * être révoqués ; l'ancien index est retiré. Renvoie le nombre repris.
 */
export async function migrerLienMissionCommun() {
  const r = await Booking.collection.updateMany(
    { "chauffeur.mission": { $exists: true } },
    [{ $set: { "mission.jeton": { $ifNull: ["$chauffeur.mission.jeton", null] }, "mission.emisLe": { $ifNull: ["$chauffeur.mission.emisLe", null] } } }, { $unset: "chauffeur.mission" }],
  );
  await Booking.collection.dropIndex("chauffeur.mission.jeton_1").catch(() => {});
  return r.modifiedCount;
}
