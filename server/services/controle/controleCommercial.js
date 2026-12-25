// ═══════════════════════════════════════════════════════════════════════════
// Contrôle VIT AUTO — commissions, preuves de service, anti-contournement
// (décision de l'exploitant, 2026-11-29 : « un système robuste pour contrôler
// tout ça, éviter les contournements, garder une trace des services rendus et
// des clients que VIT AUTO ramène au partenaire »).
//
// Aucun paiement ne transite par VIT AUTO : la commission naît d'une trace.
//   1. Clôture forcée — fin prévue dépassée de 24 h sans clôture : on demande
//      au partenaire de clôturer, et au client si le service a eu lieu. Client
//      « oui » + partenaire muet 72 h → clôture sur le montant réservé
//      (commission due), finance alertée.
//   2. Validation automatique — montant déclaré par le partenaire, client muet
//      72 h et sans contestation → validé d'office (commission due).
//   3. Messagerie — coordonnées masquées avant confirmation (chatController).
//   4. Attribution — client rattaché 12 mois au partenaire qu'il a connu par
//      VIT AUTO (AttributionClient).
//   5. Code de remise — preuve datée de la prise en charge.
//   6. Impayés — hors vitrines après 15 jours de retard ; suspension des
//      nouvelles réservations sur décision de l'administration seulement.
//   7. Santé commerciale — tableau par partenaire (sante()).
// ═══════════════════════════════════════════════════════════════════════════
import crypto from "crypto";
import Booking from "../../models/Booking.js";
import Invoice from "../../models/Invoice.js";
import User from "../../models/User.js";
import Chat from "../../models/Chat.js";
import AttributionClient from "../../models/AttributionClient.js";
import Notification from "../../models/Notification.js";
import logger from "../../utils/logger.js";
import { formaterMontant } from "../../utils/montantLocal.js";
import { nonBloquant } from "../../utils/nonBloquant.js";
import { avecVerrou } from "../../utils/schedulerLock.js";
import { invokeController } from "../../utils/invokeController.js";
import { notifyAdmins } from "../../utils/notifyAdmins.js";

const H = 3600 * 1000;
export const DELAI_DEMANDE_CLOTURE = 24 * H;   // après la fin prévue
export const DELAI_CLOTURE_DEFAUT = 72 * H;    // après la demande, client « oui »
export const DELAI_VALIDATION_AUTO = 72 * H;   // après la déclaration du partenaire
export const DUREE_ATTRIBUTION_MOIS = 12;
export const JOURS_RETARD_HORS_VITRINE = 15;

// Statuts d'un service commencé ou attendu, pas encore clos.
const STATUTS_OUVERTS = ["confirmed", "preparing", "ready", "in_progress", "client_arrived", "driver_arrived", "transaction_concluded"];
const TYPES_CONTROLES = ["location", "chauffeur", "activite"];

/** Fin prévue du service (location, mission chauffeur, séance). */
export function finPrevue(b) {
  if (b.type === "location") return b.location?.endDate || null;
  if (b.type === "chauffeur") return b.chauffeur?.dateFin || b.chauffeur?.date || null;
  if (b.type === "activite") return b.activite?.dateFin || b.activite?.date || null;
  return null;
}

const proprietaire = (b) => b.vehicle?.owner || b.driver?.owner || b.activity?.owner || b.part?.owner || null;

async function notifier(user, titre, message, lien) {
  if (!user) return;
  const n = await Notification.create({ user, type: "system", titre, message, lien }).catch(() => null);
  if (n && global._io) global._io.to(`user_${user}`).emit("notification_new", { _id: n._id, type: "system", titre, message, lien, lu: false, createdAt: n.createdAt });
}

// ── 1 et 2 : clôtures ───────────────────────────────────────────────────────
export async function traiterClotures(now = new Date()) {
  const bilan = { demandes: 0, cloturesDefaut: 0, validationsAuto: 0 };

  // 1a. Demandes de clôture.
  const limite = new Date(now.getTime() - DELAI_DEMANDE_CLOTURE);
  const ouvertes = await Booking.find({
    type: { $in: TYPES_CONTROLES }, status: { $in: STATUTS_OUVERTS }, demo: { $ne: true },
    "controle.clotureDemandeeLe": null,
    $or: [{ "location.endDate": { $lt: limite } }, { "chauffeur.dateFin": { $lt: limite } }, { "activite.dateFin": { $lt: limite } }, { "activite.date": { $lt: limite } }],
  }).populate("vehicle", "owner").populate("driver", "owner").populate("activity", "owner").limit(500);
  for (const b of ouvertes) {
    const fin = finPrevue(b);
    if (!fin || new Date(fin) > limite) continue;
    const r = await Booking.updateOne({ _id: b._id, "controle.clotureDemandeeLe": null }, { $set: { "controle.clotureDemandeeLe": now } });
    if (!r.modifiedCount) continue;
    bilan.demandes += 1;
    await notifier(proprietaire(b), "Clôturez la réservation " + (b.reference || ""),
      "La date de fin est passée : enregistrez la transaction (montant réel), ou indiquez que le service n'a pas eu lieu. Sans réponse 72 h après la confirmation du client, la commission est calculée sur le montant réservé.",
      "/vendor/dashboard");
    await notifier(b.client, "Votre service s'est-il bien passé ?",
      `Réservation ${b.reference || ""} : dites-nous si le service a bien eu lieu, en un clic depuis votre tableau de bord.`,
      "/dashboard");
  }

  // 1b. Clôture par défaut : client « oui », partenaire muet depuis 72 h.
  const limiteDefaut = new Date(now.getTime() - DELAI_CLOTURE_DEFAUT);
  const aClore = await Booking.find({
    status: { $in: STATUTS_OUVERTS }, "controle.clientReponse": "oui",
    "controle.clotureDemandeeLe": { $lt: limiteDefaut }, "controle.clotureParDefautLe": null,
  }).select("_id reference montantTotal devise").limit(200);
  for (const b of aClore) {
    const { adminForceComplete } = await import("../../controllers/bookingController.js");
    const r = await invokeController(adminForceComplete, {
      params: { id: String(b._id) },
      body: { note: "Clôture par défaut (contrôle VIT AUTO) : service confirmé par le client, transaction non déclarée par le partenaire dans les 72 h." },
      user: { _id: null, role: "admin" }, source: "SYSTEM",
    });
    if (r.statusCode < 400) {
      await Booking.updateOne({ _id: b._id }, { $set: { "controle.clotureParDefautLe": now } });
      bilan.cloturesDefaut += 1;
      notifyAdmins("warning", "Clôture par défaut", `${b.reference || b._id} : confirmée par le client, non déclarée par le partenaire. Commission calculée sur ${formaterMontant(b.montantTotal, b.devise || "USD")}.`, "/admin?tab=direction").catch(nonBloquant("controle"));
    }
  }

  // 2. Validation automatique : client muet 72 h, sans contestation.
  const limiteValid = new Date(now.getTime() - DELAI_VALIDATION_AUTO);
  const aValider = await Booking.find({
    status: "waiting_client_validation", "clientValidation.disputedAt": null, "clientValidation.validatedAt": null,
    "transaction.recordedAt": { $lt: limiteValid },
  }).select("_id client reference").limit(200);
  for (const b of aValider) {
    const { validateTransaction } = await import("../../controllers/bookingController.js");
    const r = await invokeController(validateTransaction, {
      params: { id: String(b._id) }, body: { action: "validate" },
      user: { _id: b.client, role: "client", firstName: "", lastName: "" }, source: "SYSTEM",
    });
    if (r.statusCode < 400) {
      await Booking.updateOne({ _id: b._id }, { $set: { "controle.validationAutoLe": now } });
      bilan.validationsAuto += 1;
      await notifier(b.client, "Transaction validée automatiquement",
        `Sans réponse de votre part sous 72 h, le montant déclaré pour ${b.reference || "votre réservation"} a été validé. Un problème ? Contactez le support.`, "/dashboard");
    }
  }
  return bilan;
}

/** Réponse du client : le service a-t-il eu lieu ? */
export async function repondreClient({ bookingId, user, aEuLieu }) {
  const b = await Booking.findById(bookingId).select("client reference controle status");
  if (!b) return { statut: 404, message: "Réservation introuvable." };
  if (String(b.client) !== String(user._id)) return { statut: 403, message: "Accès refusé." };
  if (!b.controle?.clotureDemandeeLe) return { statut: 409, message: "Aucune confirmation n'est attendue pour cette réservation." };
  if (b.controle.clientReponse) return { statut: 409, message: "Vous avez déjà répondu, merci." };
  const reponse = aEuLieu ? "oui" : "non";
  await Booking.updateOne({ _id: b._id, "controle.clientReponse": null }, { $set: { "controle.clientReponse": reponse, "controle.clientReponduLe": new Date() } });
  if (!aEuLieu) {
    notifyAdmins("warning", "Service non rendu selon le client", `${b.reference || b._id} : le client indique que le service n'a pas eu lieu. À vérifier avec le partenaire.`, "/admin?tab=direction").catch(nonBloquant("controle"));
  }
  return { statut: 200, message: aEuLieu ? "Merci ! Le partenaire va clôturer la réservation." : "Merci, l'équipe VIT AUTO vérifie avec le partenaire." };
}

// ── 4 : attribution des clients ─────────────────────────────────────────────
export async function attribuerClient(booking) {
  const partenaire = proprietaire(booking);
  if (!booking?.client || !partenaire) return;
  const now = new Date();
  const expire = new Date(now); expire.setMonth(expire.getMonth() + DUREE_ATTRIBUTION_MOIS);
  await AttributionClient.updateOne(
    { client: booking.client, partenaire },
    { $setOnInsert: { depuis: now, premiereReservation: booking._id }, $set: { derniereDemande: now, expireLe: expire }, $inc: { demandes: 1 } },
    { upsert: true },
  );
}

// ── 5 : code de remise ──────────────────────────────────────────────────────
export const genererCodeRemise = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

export async function codeRemisePourClient({ bookingId, user }) {
  const b = await Booking.findById(bookingId).select("+controle.codeRemise client type status reference controle.remiseConfirmeeLe piece.international piece.saleMode");
  if (!b) return { statut: 404, message: "Réservation introuvable." };
  if (String(b.client) !== String(user._id)) return { statut: 403, message: "Accès refusé." };
  // Pièces (25/12/2026) : code donné au livreur à la réception, pour une
  // commande livrée localement — une commande internationale ou en import part
  // par transporteur.
  const pieceLocale = b.type === "piece" && !b.piece?.international && b.piece?.saleMode !== "import";
  if (!["location", "chauffeur"].includes(b.type) && !pieceLocale) return { statut: 409, message: "Pas de code de remise pour ce service." };
  if (!["confirmed", "preparing", "ready", "in_progress"].includes(b.status)) return { statut: 409, message: "Le code de remise est disponible une fois la réservation confirmée." };
  let code = b.controle?.codeRemise;
  if (!code) {
    code = genererCodeRemise();
    await Booking.updateOne({ _id: b._id, "controle.codeRemise": null }, { $set: { "controle.codeRemise": code } });
    code = (await Booking.findById(b._id).select("+controle.codeRemise").lean()).controle.codeRemise;
  }
  return { statut: 200, code, confirmeLe: b.controle?.remiseConfirmeeLe || null };
}

export async function confirmerRemise({ bookingId, user, code }) {
  const b = await Booking.findById(bookingId).select("+controle.codeRemise vehicle driver part type status reference controle.remiseConfirmeeLe controle.essaisCodeRemise")
    .populate("vehicle", "owner").populate("driver", "owner").populate("part", "owner");
  if (!b) return { statut: 404, message: "Réservation introuvable." };
  if (String(proprietaire(b)) !== String(user._id) && user.role !== "admin") return { statut: 403, message: "Seul le partenaire de la réservation saisit le code." };
  if (b.controle?.remiseConfirmeeLe) return { statut: 200, message: "Remise déjà confirmée.", confirmeLe: b.controle.remiseConfirmeeLe };
  if ((b.controle?.essaisCodeRemise || 0) >= 5) return { statut: 429, message: "Trop d'essais : demandez au client de vérifier son code, ou contactez le support." };
  if (!b.controle?.codeRemise || String(code || "").trim() !== b.controle.codeRemise) {
    await Booking.updateOne({ _id: b._id }, { $inc: { "controle.essaisCodeRemise": 1 } });
    return { statut: 400, message: "Code incorrect. Le client le trouve dans sa réservation, sur VIT AUTO." };
  }
  const le = new Date();
  await Booking.updateOne({ _id: b._id }, { $set: { "controle.remiseConfirmeeLe": le } });
  return { statut: 200, message: "Prise en charge confirmée : elle est enregistrée comme preuve du service.", confirmeLe: le };
}

// ── 6 : impayés ─────────────────────────────────────────────────────────────
/** Partenaires dont une facture est en retard de plus de 15 jours. */
export async function partenairesEnRetard(now = new Date()) {
  const limite = new Date(now.getTime() - JOURS_RETARD_HORS_VITRINE * 24 * H);
  return Invoice.distinct("partner", { status: { $in: ["overdue", "pending", "partially_paid"] }, dueDate: { $lt: limite } });
}

/** Clause Mongo : annonces des partenaires en retard exclues des vitrines. */
export async function clauseHorsImpayes(champ = "owner") {
  const ids = await partenairesEnRetard();
  return ids.length ? { [champ]: { $nin: ids } } : null;
}

/** Refus d'une nouvelle réservation chez un partenaire suspendu. */
export async function refusSiSuspendu(ownerId) {
  if (!ownerId) return null;
  const u = await User.findById(ownerId).select("suspensionReservations").lean();
  if (!u?.suspensionReservations?.active) return null;
  return { code: "PARTENAIRE_SUSPENDU", message: "Ce partenaire n'accepte pas de nouvelles réservations pour le moment. Choisissez une autre offre, ou contactez le support VIT AUTO." };
}

export async function suspendre({ partenaireId, admin, active, motif }) {
  const m = String(motif || "").trim();
  if (active && m.length < 5) return { statut: 400, message: "Indiquez le motif de la suspension (5 caractères au moins)." };
  const u = await User.findOneAndUpdate({ _id: partenaireId, role: "partenaire" },
    { $set: { suspensionReservations: active ? { active: true, motif: m.slice(0, 300), le: new Date(), par: admin?._id ?? null } : { active: false, motif: null, le: new Date(), par: admin?._id ?? null } } },
    { returnDocument: "after" }).select("firstName lastName suspensionReservations");
  if (!u) return { statut: 404, message: "Partenaire introuvable." };
  await notifier(u._id, active ? "Nouvelles réservations suspendues" : "Réservations rétablies",
    active ? `Vos annonces restent visibles, mais les nouvelles réservations sont suspendues : ${m}. Contactez l'équipe VIT AUTO pour régulariser.` : "Vos annonces acceptent de nouveau les réservations.",
    "/vendor/dashboard?tab=finances");
  return { statut: 200, partenaire: u };
}

// ── 7 : santé commerciale ───────────────────────────────────────────────────
export async function sante(now = new Date()) {
  const [nonCloturees, enValidation, defauts, auto, annulApresEchange, masquees, attributions, factures, suspendus, preuves] = await Promise.all([
    Booking.aggregate([{ $match: { "controle.clotureDemandeeLe": { $ne: null }, status: { $in: STATUTS_OUVERTS } } }, ...parPartenaire()]),
    Booking.aggregate([{ $match: { status: "waiting_client_validation" } }, ...parPartenaire()]),
    Booking.aggregate([{ $match: { "controle.clotureParDefautLe": { $ne: null } } }, ...parPartenaire()]),
    Booking.aggregate([{ $match: { "controle.validationAutoLe": { $ne: null } } }, ...parPartenaire()]),
    annulationsApresEchange(),
    Booking.aggregate([{ $match: { "controle.coordonneesMasquees": { $gt: 0 } } }, ...parPartenaire("$controle.coordonneesMasquees")]),
    AttributionClient.aggregate([{ $match: { expireLe: { $gt: now } } }, { $group: { _id: "$partenaire", n: { $sum: 1 } } }]),
    Invoice.aggregate([{ $match: { status: { $in: ["overdue"] } } }, { $group: { _id: "$partner", n: { $sum: 1 }, montant: { $sum: { $subtract: ["$totalCommission", { $ifNull: ["$montantRegle", 0] }] } } } }]),
    User.find({ "suspensionReservations.active": true }).select("_id suspensionReservations").lean(),
    Booking.aggregate([{ $match: { type: { $in: ["location", "chauffeur"] }, status: "completed" } }, { $lookup: { from: "vehicles", localField: "vehicle", foreignField: "_id", as: "v" } }, { $lookup: { from: "drivers", localField: "driver", foreignField: "_id", as: "d" } },
      { $group: { _id: { $ifNull: [{ $first: "$v.owner" }, { $first: "$d.owner" }] }, total: { $sum: 1 }, prouves: { $sum: { $cond: [{ $ifNull: ["$controle.remiseConfirmeeLe", false] }, 1, 0] } } } }]),
  ]);
  const lignes = new Map();
  const ligne = (id) => { const k = String(id); if (!lignes.has(k)) lignes.set(k, { partenaire: k, nonCloturees: 0, enValidation: 0, cloturesDefaut: 0, validationsAuto: 0, annulationsApresEchange: 0, coordonneesMasquees: 0, clientsAttribues: 0, facturesEnRetard: 0, montantEnRetard: 0, suspendu: false, servicesProuves: 0, servicesTermines: 0 }); return lignes.get(k); };
  for (const r of nonCloturees) if (r._id) ligne(r._id).nonCloturees = r.n;
  for (const r of enValidation) if (r._id) ligne(r._id).enValidation = r.n;
  for (const r of defauts) if (r._id) ligne(r._id).cloturesDefaut = r.n;
  for (const r of auto) if (r._id) ligne(r._id).validationsAuto = r.n;
  for (const r of annulApresEchange) if (r._id) ligne(r._id).annulationsApresEchange = r.n;
  for (const r of masquees) if (r._id) ligne(r._id).coordonneesMasquees = r.n;
  for (const r of attributions) ligne(r._id).clientsAttribues = r.n;
  for (const r of factures) { const l = ligne(r._id); l.facturesEnRetard = r.n; l.montantEnRetard = Math.round(r.montant * 100) / 100; }
  for (const u of suspendus) { const l = ligne(u._id); l.suspendu = true; l.motifSuspension = u.suspensionReservations?.motif || null; }
  for (const r of preuves) if (r._id) { const l = ligne(r._id); l.servicesTermines = r.total; l.servicesProuves = r.prouves; }
  const ids = [...lignes.keys()];
  const users = await User.find({ _id: { $in: ids } }).select("firstName lastName email").lean();
  const noms = new Map(users.map((u) => [String(u._id), `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email]));
  const risque = (l) => l.nonCloturees * 3 + l.cloturesDefaut * 4 + l.annulationsApresEchange * 3 + l.coordonneesMasquees + l.facturesEnRetard * 5 + (l.suspendu ? 10 : 0);
  return [...lignes.values()].map((l) => ({ ...l, nom: noms.get(l.partenaire) || l.partenaire, risque: risque(l) })).sort((a, b) => b.risque - a.risque);
}

function parPartenaire(somme = 1) {
  return [
    { $lookup: { from: "vehicles", localField: "vehicle", foreignField: "_id", as: "v" } },
    { $lookup: { from: "drivers", localField: "driver", foreignField: "_id", as: "d" } },
    { $lookup: { from: "activities", localField: "activity", foreignField: "_id", as: "a" } },
    { $lookup: { from: "spareparts", localField: "part", foreignField: "_id", as: "p" } },
    { $group: { _id: { $ifNull: [{ $first: "$v.owner" }, { $ifNull: [{ $first: "$d.owner" }, { $ifNull: [{ $first: "$a.owner" }, { $first: "$p.owner" }] }] }] }, n: { $sum: somme } } },
  ];
}

// Annulations survenues APRÈS un échange dans la messagerie : signal de
// contournement (on se met d'accord en privé, puis on annule sur la plateforme).
async function annulationsApresEchange() {
  const chats = await Chat.find({ type: "client_partner", booking: { $ne: null }, "messages.1": { $exists: true } }).select("booking").lean();
  const ids = chats.map((c) => c.booking);
  if (!ids.length) return [];
  return Booking.aggregate([{ $match: { _id: { $in: ids }, status: "cancelled" } }, ...parPartenaire()]);
}

// ── Planificateur ───────────────────────────────────────────────────────────
let _interval = null;
export function startControleScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("controleCommercial", 30 * 60 * 1000, () => traiterClotures())
    .then((r) => { const x = r?.result; if (x && (x.demandes || x.cloturesDefaut || x.validationsAuto)) logger.info(`[controle] ${x.demandes} demande(s) de clôture, ${x.cloturesDefaut} clôture(s) par défaut, ${x.validationsAuto} validation(s) automatique(s)`); })
    .catch(nonBloquant("controleCommercial"));
  setTimeout(cycle, 9 * 60 * 1000);
  _interval = setInterval(cycle, 60 * 60 * 1000);
}
