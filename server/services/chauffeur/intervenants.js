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
// ═══════════════════════════════════════════════════════════════════════════
import crypto from "crypto";
import mongoose from "mongoose";
import Booking from "../../models/Booking.js";
import Driver from "../../models/Driver.js";
import { invokeController } from "../../utils/invokeController.js";
import { ETAPES_CHAUFFEUR, RANG_STATUT_CHAUFFEUR, tropTot } from "../../constants/parcoursChauffeur.js";
import { majPosition, lireSuivi } from "../livraison/suiviLivraison.js";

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

async function chargerPourGerant(bookingId, user) {
  if (!mongoose.Types.ObjectId.isValid(String(bookingId))) throw new IntervenantError(404, "Commande introuvable.");
  const b = await Booking.findById(bookingId).populate("driver", "owner firstName lastName vehicule typeVehicule");
  if (!b) throw new IntervenantError(404, "Commande introuvable.");
  if (b.type !== "chauffeur") throw new IntervenantError(409, "Seule une mission chauffeur se confie à un intervenant.");
  const owner = String(b.driver?.owner || "");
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
      "chauffeur.mission.jeton": null,
      "chauffeur.mission.emisLe": null,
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

/** Émet (ou réémet) le lien de mission du chauffeur qui fait la course. */
export async function emettreLienMission({ bookingId, user }) {
  const { b } = await chargerPourGerant(bookingId, user);
  if (!STATUTS_LIEN.includes(b.status)) {
    throw new IntervenantError(409, b.status === "pending" ? "Acceptez d'abord la mission : le lien sert au chauffeur une fois la course acceptée." : "Cette mission est terminée ou annulée : plus de lien de mission.", "STATUT_LIEN");
  }
  const jeton = nouveauJeton();
  await Booking.updateOne({ _id: b._id }, {
    $set: { "chauffeur.mission.jeton": jeton, "chauffeur.mission.emisLe": new Date() },
    $push: { auditTrail: { action: "lien_mission_emis", actorType: user?.role === "admin" ? "ADMIN" : "PARTNER", actorId: user?._id || null, source: "DASHBOARD" } },
  });
  const d = await Driver.findById(b.driver?._id).select("firstName phone").lean();
  const lien = `${origine()}/mission/${jeton}`;
  const quand = b.chauffeur?.date ? new Date(b.chauffeur.date).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "short" }) : "";
  const message = `Bonjour ${d?.firstName || ""}, voici votre mission VIT AUTO ${b.reference || ""}${quand ? ` du ${quand}` : ""}. `
    + `Ouvrez ce lien pour voir le lieu de prise en charge, indiquer chaque étape et partager votre position pendant le trajet : ${lien}`;
  return { lien, message: message.replace(/\s+/g, " ").trim(), telephone: d?.phone || null };
}

async function chargerParJeton(jeton) {
  if (!JETON_RE.test(String(jeton || ""))) throw new IntervenantError(404, "Lien de mission invalide ou expiré.");
  const b = await Booking.findOne({ "chauffeur.mission.jeton": jeton, type: "chauffeur" })
    .populate("driver", "owner firstName lastName vehicule typeVehicule business");
  if (!b) throw new IntervenantError(404, "Lien de mission invalide ou expiré.");
  return b;
}

/** Vue de la mission pour le chauffeur, sans compte. Rien de plus que la course. */
export async function lireMission(jeton, maintenant = Date.now()) {
  const b = await chargerParJeton(jeton);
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
  const attendu = SUIVANT[b.status];
  if (!attendu || statut !== attendu) {
    throw new IntervenantError(409, "Cette étape n'est plus possible : rechargez la page.", "ETAPE_INVALIDE");
  }
  const r = await invokeController(updateBookingStatus, {
    params: { id: String(b._id) },
    body: { status: statut },
    user: { _id: b.driver?.owner, role: "partenaire" },
    source: "MISSION",
  });
  if (r.statusCode >= 400) throw new IntervenantError(r.statusCode, r.body?.message || "Étape refusée.", r.body?.code || null);
  return { ok: true, statut };
}

/** Position du chauffeur pendant le trajet vers le client. */
export async function positionMission(jeton, { lat, lng, precision, arret }) {
  const b = await chargerParJeton(jeton);
  return majPosition({ id: b._id, user: { _id: b.driver?.owner, role: "partenaire" }, lat, lng, precision, arret });
}
