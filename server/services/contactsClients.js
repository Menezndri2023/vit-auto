// ── Contacts clients : segments, campagnes, messages automatiques ───────────
// CRM lot 5 (20/12/2026). Décisions de l'exploitant :
//  - destinataires : tous les clients inscrits, sauf ceux qui ont décoché
//    « e-mails promotionnels » (profil) ou se sont désinscrits ;
//  - « automatique » = les deux : campagnes ponctuelles activées une fois,
//    et messages déclenchés seuls (bienvenue, pas encore de réservation,
//    client inactif). La demande d'avis existe déjà dans l'e-mail de fin de
//    réservation (transaction_completed) : pas de doublon ici.
// Garde-fous : lien de désinscription dans chaque e-mail (loi 09-08), un seul
// e-mail par client et par message, au plus un e-mail commercial par client
// et par semaine, comptes de test et adresses en rebond écartés, pause au 2e
// signalement « indésirable » en 7 jours.
import crypto from "node:crypto";
import mongoose from "mongoose";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import EmailOptOut from "../models/EmailOptOut.js";
import CommunicationLog from "../models/CommunicationLog.js";
import { CampagneClient, AutomatisationClient, ContactClientEnvoi, SEGMENTS_CLIENTS } from "../models/ContactClient.js";
import { sendViaEmail } from "./communication/CommunicationService.js";
import { rendreTexteLibre, variablesInconnues, siteUrl, apiUrl, verifierUrlsPubliques, debutJour, SEUIL_PLAINTES } from "./campagneRecrutement.js";
import { adressesSupprimees } from "../utils/suppressionEmail.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { runOnceMigration } from "../utils/runOnceMigration.js";
import logger from "../utils/logger.js";
import { horsPlageEnvoi } from "../utils/plageEnvoi.js";

const JOUR = 86400000;
const PAUSE_MS = 700;
const HEURE_ENVOI = 10; // heure du Maroc = UTC
const REPONDRE_A = "VIT AUTO <contact@vit-auto.com>";
export const VARIABLES_CLIENT = ["prenom", "lien"];
export const SERVICES = ["location", "essai", "chauffeur", "leasing", "activite", "piece"];
export const PAR_JOUR_CLIENTS = [20, 50, 100, 200];
export const PRESSION_JOURS = 7;      // au plus un e-mail commercial par client et par semaine
export const MAX_AUTO_PAR_JOUR = 50;  // par message automatique
const TEMPLATE_CAMPAGNE = "client_campagne";
const TEMPLATES_CLIENTS = /^client_(campagne|auto_[a-z_]+)$/;
const MENTION_CLIENT = "Vous recevez ce message parce que vous avez un compte VIT AUTO. Vous pouvez aussi désactiver les e-mails promotionnels dans votre profil.";

const erreur = (message, status = 400) => Object.assign(new Error(message), { status });
const propre = (v) => (typeof v === "string" ? v.trim() : "");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Messages automatiques : textes proposés, à valider par l'exploitant ─────
export const AUTOMATISATIONS = {
  bienvenue: {
    titre: "Bienvenue",
    quand: "1 jour après l'inscription (comptes créés après l'activation)",
    delaiJours: 1,
    textes: {
      sujet: "Bienvenue sur VIT AUTO, {prenom}",
      corps: [
        "Bonjour {prenom},",
        "Merci d'avoir créé votre compte VIT AUTO. Vous pouvez dès maintenant :",
        "- **louer une voiture** auprès d'agences de votre ville\n- **réserver un chauffeur** ou une activité de loisirs\n- **trouver une pièce détachée** ou un véhicule à acheter",
        "Tout se passe ici : {lien}",
        "Une question ? Répondez simplement à cet e-mail, notre équipe vous répond 7 jours sur 7.",
        "Bien cordialement,\nL'équipe VIT AUTO",
      ].join("\n\n"),
    },
  },
  sans_reservation: {
    titre: "Pas encore de réservation",
    quand: "7 jours après l'inscription, si aucune réservation (comptes créés après l'activation)",
    delaiJours: 7,
    textes: {
      sujet: "{prenom}, besoin d'aide pour votre première réservation ?",
      corps: [
        "Bonjour {prenom},",
        "Vous avez créé votre compte VIT AUTO il y a une semaine. Si vous cherchez une voiture de location, un chauffeur, une activité ou une pièce, les offres des partenaires de votre ville sont ici : {lien}",
        "Vous ne trouvez pas ce qu'il vous faut ? Répondez à cet e-mail en nous disant ce que vous cherchez : nous vous orientons.",
        "Bien cordialement,\nL'équipe VIT AUTO",
      ].join("\n\n"),
    },
  },
  inactif: {
    titre: "Client inactif",
    quand: "Après 60 jours sans connexion (une seule fois par client)",
    delaiJours: 60,
    textes: {
      sujet: "{prenom}, de nouvelles offres vous attendent sur VIT AUTO",
      corps: [
        "Bonjour {prenom},",
        "Cela fait un moment que nous ne vous avons pas vu sur VIT AUTO. De nouveaux partenaires ont rejoint la plateforme : location, chauffeurs, loisirs, pièces et véhicules.",
        "Découvrez-les ici : {lien}",
        "Bien cordialement,\nL'équipe VIT AUTO",
      ].join("\n\n"),
    },
  },
};
export const CLES_AUTO = Object.keys(AUTOMATISATIONS);

// ── Désinscription (lien signé, pas de jeton stocké) ────────────────────────
export function jetonClient(id) {
  const secret = process.env.JWT_SECRET || "vit-auto-dev";
  return crypto.createHmac("sha256", secret).update(`desinscription-client:${id}`).digest("hex").slice(0, 32);
}
function jetonClientValide(id, jeton) {
  const attendu = Buffer.from(jetonClient(id));
  const recu = Buffer.from(String(jeton || ""));
  return recu.length === attendu.length && crypto.timingSafeEqual(recu, attendu);
}
function liensClient(id) {
  const q = `type=client&id=${id}&t=${jetonClient(id)}`;
  return { page: `${siteUrl()}/desinscription?${q}`, unClic: `${apiUrl()}/api/contacts-clients/desinscription?${q}` };
}

/** Le client ne reçoit plus d'e-mails commerciaux (profil mis à jour + liste d'opposition). */
export async function desinscrireClient(id, jeton) {
  if (!id || !/^[a-f0-9]{24}$/i.test(String(id)) || !jetonClientValide(id, jeton)) throw erreur("Lien de désinscription invalide.");
  const user = await User.findById(id).select("email notif_promotionalEmails").lean();
  if (!user) throw erreur("Lien de désinscription invalide.");
  const deja = user.notif_promotionalEmails === false;
  await User.updateOne({ _id: id }, { $set: { notif_promotionalEmails: false } });
  if (user.email) {
    const email = user.email.toLowerCase();
    await EmailOptOut.updateOne({ email }, { $setOnInsert: { email, source: "clients", createdAt: new Date() } }, { upsert: true });
  }
  return { deja };
}

// ── Rendu ───────────────────────────────────────────────────────────────────
export function composerClient(textes, user) {
  return rendreTexteLibre({
    sujet: textes.sujet,
    corps: textes.corps,
    valeurs: { prenom: propre(user.firstName) || "cher client" },
    lien: siteUrl(),
    pageDesinscription: liensClient(String(user._id)).page,
    mention: MENTION_CLIENT,
  });
}

function validerTextes(t = {}) {
  const textes = { sujet: propre(t.sujet), corps: propre(t.corps) };
  if (!textes.sujet || !textes.corps) throw erreur("L'e-mail exige un objet et un texte.");
  if (textes.sujet.length > 200 || textes.corps.length > 6000) throw erreur("Texte trop long.");
  for (const v of Object.values(textes)) {
    const inconnues = variablesInconnues(v, VARIABLES_CLIENT);
    if (inconnues.length) throw erreur(`Variable inconnue : {${inconnues[0]}}. Variables possibles : {prenom}, {lien}.`);
  }
  return textes;
}

// ── Destinataires ───────────────────────────────────────────────────────────
const BASE_CLIENTS = {
  role: "client",
  email: { $nin: [null, ""] },
  isTestAccount: { $ne: true },
  deletedAt: null,
  isActive: { $ne: false },
  notif_promotionalEmails: { $ne: false },
};

async function clientsAyantReserve(services = []) {
  return Booking.distinct("client", { status: { $ne: "cancelled" }, ...(services.length ? { type: { $in: services } } : {}) });
}

function filtreInactif(jours, maintenant) {
  const limite = new Date(maintenant.getTime() - jours * JOUR);
  return { $or: [{ lastLogin: { $lte: limite } }, { lastLogin: null, createdAt: { $lte: limite } }] };
}

/** Filtre MongoDB d'un segment (sans les exclusions par adresse, appliquées ensuite). */
async function filtreSegment(cible = {}, maintenant = new Date()) {
  const f = { ...BASE_CLIENTS };
  if (cible.pays?.length) f.country = { $in: cible.pays };
  if (cible.segment === "avec_reservation") f._id = { $in: await clientsAyantReserve(cible.services) };
  if (cible.segment === "sans_reservation") f._id = { $nin: await clientsAyantReserve() };
  if (cible.segment === "inactifs") Object.assign(f, filtreInactif(cible.inactifJours || 60, maintenant));
  return f;
}

async function exclusions(cle, maintenant) {
  const [opposes, rebonds, recents, deja] = await Promise.all([
    EmailOptOut.find({}).select("email").lean(),
    adressesSupprimees(),
    ContactClientEnvoi.distinct("user", { at: { $gte: new Date(maintenant.getTime() - PRESSION_JOURS * JOUR) } }),
    cle ? ContactClientEnvoi.distinct("user", { cle }) : [],
  ]);
  return {
    adresses: new Set([...opposes.map((o) => o.email), ...rebonds].map((a) => String(a).toLowerCase())),
    users: new Set([...recents, ...deja].map(String)),
  };
}

async function selectionner(filtre, { cle, limite = Infinity, maintenant = new Date() }) {
  const [users, ex] = await Promise.all([
    User.find(filtre).select("firstName email country").sort({ createdAt: 1 }).limit(20000).lean(),
    exclusions(cle, maintenant),
  ]);
  return users.filter((u) => !ex.adresses.has(String(u.email).toLowerCase()) && !ex.users.has(String(u._id))).slice(0, limite);
}

export async function destinatairesCampagne(cible, { cle = null, limite, maintenant = new Date() } = {}) {
  return selectionner(await filtreSegment(cible, maintenant), { cle, limite, maintenant });
}

async function filtreAutomatisation(cle, auto, maintenant) {
  const def = AUTOMATISATIONS[cle];
  const delai = new Date(maintenant.getTime() - def.delaiJours * JOUR);
  const depuis = auto.activeDepuis ? new Date(new Date(auto.activeDepuis).getTime() - def.delaiJours * JOUR) : maintenant;
  if (cle === "bienvenue") return { ...BASE_CLIENTS, createdAt: { $lte: delai, $gte: depuis } };
  if (cle === "sans_reservation") return { ...BASE_CLIENTS, createdAt: { $lte: delai, $gte: depuis }, _id: { $nin: await clientsAyantReserve() } };
  return { ...BASE_CLIENTS, ...filtreInactif(def.delaiJours, maintenant) };
}

// ── Envoi ───────────────────────────────────────────────────────────────────
/**
 * Envoie un e-mail commercial à une liste de clients. Chaque envoi est
 * RÉSERVÉ avant de partir (index unique client + clé) : deux passages
 * simultanés n'écrivent pas deux fois au même client. Un envoi refusé libère
 * la réservation.
 */
async function envoyerA(users, { textes, cle, template, context, pauseMs = PAUSE_MS }) {
  verifierUrlsPubliques();
  const rapport = { envoyes: 0, ecartes: 0, echecs: [] };
  for (const [i, u] of users.entries()) {
    try {
      await ContactClientEnvoi.create({ user: u._id, cle, at: new Date() });
    } catch (err) {
      if (err?.code === 11000) { rapport.ecartes += 1; continue; }
      throw err;
    }
    const { sujet, html, texte } = composerClient(textes, u);
    const res = await sendViaEmail({
      to: u.email, userId: u._id, subject: sujet, html, text: texte, template, replyTo: REPONDRE_A,
      headers: {
        "List-Unsubscribe": `<${liensClient(String(u._id)).unClic}>, <mailto:contact@vit-auto.com?subject=STOP>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      context, tags: ["marketing-clients"], priority: "low",
    });
    if (!res?.sent || res.supprime) {
      await ContactClientEnvoi.deleteOne({ user: u._id, cle });
      rapport.echecs.push({ email: u.email, raison: res?.supprime ? "adresse en rebond" : (res?.error || "envoi refusé") });
    } else {
      rapport.envoyes += 1;
    }
    if (pauseMs && i < users.length - 1) await pause(pauseMs);
  }
  return rapport;
}

// ── Campagnes clients ───────────────────────────────────────────────────────
export function validerCampagneClient(corps = {}, { partiel = false } = {}) {
  const d = {};
  if (corps.nom !== undefined || !partiel) {
    const nom = propre(corps.nom);
    if (nom.length < 2 || nom.length > 80) throw erreur("Nom de campagne : 2 à 80 caractères.");
    d.nom = nom;
  }
  if (corps.cible !== undefined || !partiel) {
    const c = corps.cible || {};
    if (c.pays !== undefined && !Array.isArray(c.pays)) throw erreur("Pays : une liste est attendue.");
    if (c.services !== undefined && !Array.isArray(c.services)) throw erreur("Services : une liste est attendue.");
    const segment = c.segment || "tous";
    if (!SEGMENTS_CLIENTS.includes(segment)) throw erreur("Segment inconnu.");
    const services = [...new Set((c.services || []).map(propre))];
    if (services.some((s) => !SERVICES.includes(s))) throw erreur("Service inconnu.");
    const jours = c.inactifJours === undefined ? 60 : Number(c.inactifJours);
    if (!Number.isInteger(jours) || jours < 15 || jours > 365) throw erreur("Inactifs depuis : de 15 à 365 jours.");
    d.cible = {
      pays: [...new Set((c.pays || []).map(propre).filter(Boolean).map((p) => p.toUpperCase()))].slice(0, 30),
      segment, services: segment === "avec_reservation" ? services : [], inactifJours: jours,
    };
  }
  if (corps.textes !== undefined || !partiel) d.textes = validerTextes(corps.textes);
  if (corps.parJour !== undefined) {
    const n = Number(corps.parJour);
    if (!PAR_JOUR_CLIENTS.includes(n)) throw erreur(`E-mails par jour : ${PAR_JOUR_CLIENTS.join(", ")}.`);
    d.parJour = n;
  }
  return d;
}

async function trouverCampagne(id) {
  if (!mongoose.isValidObjectId(id)) throw erreur("Campagne introuvable.", 404);
  const doc = await CampagneClient.findById(id).lean();
  if (!doc) throw erreur("Campagne introuvable.", 404);
  return doc;
}

export async function creerCampagneClient(corps, adminId = null) {
  const d = validerCampagneClient(corps);
  return (await CampagneClient.create({ ...d, statut: "brouillon", createdBy: adminId, updatedBy: adminId })).toObject();
}

export async function modifierCampagneClient(id, corps, adminId = null) {
  const doc = await trouverCampagne(id);
  if (doc.statut === "terminee") throw erreur("Campagne terminée : elle ne peut plus être modifiée.", 409);
  const d = validerCampagneClient(corps, { partiel: true });
  return CampagneClient.findByIdAndUpdate(id, { $set: { ...d, updatedBy: adminId } }, { returnDocument: "after" }).lean();
}

export async function statutCampagneClient(id, statut, adminId = null) {
  if (!["active", "pause", "terminee"].includes(statut)) throw erreur("Statut attendu : active, pause ou terminee.");
  const doc = await trouverCampagne(id);
  if (doc.statut === "terminee") throw erreur("Campagne terminée : elle ne peut plus être relancée.", 409);
  if (statut === "active") validerCampagneClient(doc);
  return CampagneClient.findByIdAndUpdate(id, { $set: { statut, motifPause: "", updatedBy: adminId } }, { returnDocument: "after" }).lean();
}

export async function envoyerLotClient(id, { taille = 20, adminId = null, pauseMs, maintenant = new Date() } = {}) {
  const doc = await trouverCampagne(id);
  if (!["active", "pause"].includes(doc.statut)) throw erreur("Activez d'abord la campagne (aperçu vérifié) avant tout envoi.", 409);
  const n = Math.min(Math.max(parseInt(taille, 10) || 20, 1), 200);
  const cle = String(doc._id);
  const users = await destinatairesCampagne(doc.cible, { cle, limite: n, maintenant });
  const rapport = await envoyerA(users, { textes: doc.textes, cle, template: TEMPLATE_CAMPAGNE, context: { campagne: cle }, ...(pauseMs !== undefined ? { pauseMs } : {}) });
  logger.info("[contactsClients] lot envoyé", { campagne: cle, admin: String(adminId), envoyes: rapport.envoyes });
  return rapport;
}

/** Aperçu d'un brouillon : message pour le premier client concerné et nombre de clients. */
export async function apercuClient({ cible, textes }) {
  const d = validerCampagneClient({ nom: "Aperçu", cible, textes });
  const users = await destinatairesCampagne(d.cible);
  const u = users[0] || { _id: "000000000000000000000000", firstName: "Karim", email: null };
  const { sujet, texte } = composerClient(d.textes, u);
  return { destinataire: users[0]?.email || null, prenom: u.firstName, sujet, texte, disponibles: users.length };
}

/** E-mail de test à l'administrateur, avec un lien de désinscription neutre. */
export async function testClient({ textes }, adminId) {
  const t = validerTextes(textes);
  const admin = await User.findById(adminId).select("email firstName").lean();
  if (!admin?.email) throw erreur("Votre compte n'a pas d'adresse e-mail.");
  const { sujet, html, texte } = composerClient(t, { _id: "000000000000000000000000", firstName: admin.firstName || "Karim" });
  const res = await sendViaEmail({ to: admin.email, subject: `[TEST] ${sujet}`, html, text: texte, template: "client_test", context: { campagne: "test" }, tags: ["marketing-clients-test"], priority: "low" });
  if (!res?.sent) throw erreur(`Envoi du test refusé : ${res?.error || "fournisseur indisponible"}.`, 502);
  return { envoyeA: admin.email };
}

// ── Messages automatiques ───────────────────────────────────────────────────
async function lireAutomatisations() {
  const docs = await AutomatisationClient.find({ _id: { $in: CLES_AUTO } }).lean();
  const parId = Object.fromEntries(docs.map((d) => [d._id, d]));
  return CLES_AUTO.map((cle) => {
    const d = parId[cle] || {};
    const def = AUTOMATISATIONS[cle];
    return {
      cle, titre: def.titre, quand: def.quand,
      actif: Boolean(d.actif), activeDepuis: d.activeDepuis || null,
      textes: d.textes?.sujet ? d.textes : def.textes,
      textesModifies: Boolean(d.textes?.sujet),
    };
  });
}

export async function reglerAutomatisation(cle, { actif, textes }, adminId = null) {
  if (!CLES_AUTO.includes(cle)) throw erreur("Message automatique inconnu.", 404);
  const $set = { updatedBy: adminId, updatedAt: new Date() };
  if (textes !== undefined) $set.textes = validerTextes(textes);
  if (actif !== undefined) {
    if (typeof actif !== "boolean") throw erreur("« actif » : oui ou non.");
    $set.actif = actif;
    const actuel = await AutomatisationClient.findById(cle).lean();
    if (actif && !actuel?.actif) $set.activeDepuis = new Date();
  }
  // Sans texte enregistré, le texte proposé (AUTOMATISATIONS) s'applique.
  await AutomatisationClient.updateOne({ _id: cle }, { $set }, { upsert: true });
  return (await lireAutomatisations()).find((a) => a.cle === cle);
}

async function plaintesClients(maintenant) {
  return CommunicationLog.countDocuments({ template: TEMPLATES_CLIENTS, status: "complained", createdAt: { $gte: new Date(maintenant.getTime() - 7 * JOUR) } });
}

/**
 * Passage quotidien (du lundi au samedi, de 10 h à 18 h) : messages
 * automatiques d'abord, puis les campagnes actives, chacune une fois par jour.
 */
export async function passageClients(maintenant = new Date(), { pauseMs } = {}) {
  if (horsPlageEnvoi(maintenant, HEURE_ENVOI)) return { fait: false };
  const options = pauseMs !== undefined ? { pauseMs } : {};
  const plaintes = await plaintesClients(maintenant);
  if (plaintes >= SEUIL_PLAINTES) {
    const motif = `${plaintes} clients ont signalé nos e-mails comme indésirables en 7 jours : envoi suspendu.`;
    await Promise.all([
      CampagneClient.updateMany({ statut: "active" }, { $set: { statut: "pause", motifPause: motif } }),
      AutomatisationClient.updateMany({ actif: true }, { $set: { actif: false } }),
    ]);
    logger.warn("[contactsClients] envois suspendus", { plaintes });
    return { fait: false, raison: "plaintes" };
  }

  const bilan = { automatiques: {}, campagnes: {} };
  const autos = (await AutomatisationClient.find({ _id: { $in: CLES_AUTO }, actif: true }).lean());
  for (const a of autos) {
    const cle = `auto:${a._id}`;
    const users = await selectionner(await filtreAutomatisation(a._id, a, maintenant), { cle, limite: MAX_AUTO_PAR_JOUR, maintenant });
    const r = await envoyerA(users, { textes: a.textes?.sujet ? a.textes : AUTOMATISATIONS[a._id].textes, cle, template: `client_auto_${a._id}`, context: { campagne: cle }, ...options });
    bilan.automatiques[a._id] = r.envoyes;
  }

  for (const c of await CampagneClient.find({ statut: "active" }).lean()) {
    // Quota du jour = e-mails RÉELLEMENT partis aujourd'hui (22/12/2026) : un
    // redémarrage en plein lot ne perd plus le reste, le passage suivant
    // complète. Un client déjà servi pour cette campagne est exclu d'office.
    const pris = c;
    const cle = String(pris._id);
    const depuis = debutJour(maintenant);
    const deja = await ContactClientEnvoi.countDocuments({ cle, at: { $gte: depuis } });
    const quota = pris.parJour - deja;
    if (quota <= 0) continue;
    await CampagneClient.updateOne({ _id: pris._id }, { $set: { "dernierPassage.date": maintenant } });
    const users = await destinatairesCampagne(pris.cible, { cle, limite: quota, maintenant });
    const r = await envoyerA(users, { textes: pris.textes, cle, template: TEMPLATE_CAMPAGNE, context: { campagne: cle }, ...options });
    const total = await ContactClientEnvoi.countDocuments({ cle, at: { $gte: depuis } });
    await CampagneClient.updateOne({ _id: pris._id }, { $set: { "dernierPassage.envoyes": total, "dernierPassage.echecs": r.echecs.length } });
    bilan.campagnes[cle] = r.envoyes;
  }
  logger.info("[contactsClients] passage du jour", bilan);
  return { fait: true, ...bilan };
}

/**
 * Activation des trois messages automatiques demandée par l'exploitant le
 * 20/12/2026 (« active les trois messages automatiques une fois en prod »),
 * textes proposés validés. Passe une seule fois (runOnceMigration) : un
 * message désactivé ensuite depuis l'admin le reste.
 */
export async function activationInitiale(maintenant = new Date()) {
  for (const cle of CLES_AUTO) {
    await AutomatisationClient.updateOne(
      { _id: cle, actif: { $ne: true } },
      { $set: { actif: true, activeDepuis: maintenant, updatedAt: maintenant } },
      { upsert: true },
    ).catch((err) => { if (err?.code !== 11000) throw err; }); // déjà actif : rien à faire
  }
}

let _intervalle = null;
export function startContactsClientsScheduler() {
  if (_intervalle) return;
  runOnceMigration("contacts-clients-activation-auto-2026-12-20", () => activationInitiale())
    .catch(nonBloquant("contactsClientsActivation"));
  const cycle = () => avecVerrou("contactsClientsAuto", 30 * 60 * 1000, () => passageClients()).catch(nonBloquant("contactsClientsAuto"));
  setTimeout(cycle, 10 * 60 * 1000);
  _intervalle = setInterval(cycle, 30 * 60 * 1000);
}

// ── Vue d'ensemble pour l'admin ─────────────────────────────────────────────
async function statsParCle() {
  const [envois, logs] = await Promise.all([
    ContactClientEnvoi.aggregate([{ $group: { _id: "$cle", envoyes: { $sum: 1 } } }]),
    CommunicationLog.aggregate([
      { $match: { channel: "email", template: TEMPLATES_CLIENTS } },
      { $group: {
        _id: "$context.campagne",
        remis: { $sum: { $cond: [{ $or: [{ $eq: ["$status", "delivered"] }, { $ne: [{ $ifNull: ["$openedAt", null] }, null] }] }, 1, 0] } },
        ouverts: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$openedAt", null] }, null] }, 1, 0] } },
        clics: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$clickedAt", null] }, null] }, 1, 0] } },
        rejetes: { $sum: { $cond: [{ $in: ["$status", ["bounced", "complained", "failed"]] }, 1, 0] } },
      } },
    ]),
  ]);
  const vierge = { envoyes: 0, remis: 0, ouverts: 0, clics: 0, rejetes: 0 };
  const parCle = {};
  for (const l of [...envois, ...logs]) { const { _id, ...c } = l; parCle[_id] = { ...(parCle[_id] || vierge), ...c }; }
  return (cle) => parCle[cle] || vierge;
}

/** Compteurs des segments : clients joignables aujourd'hui (exclusions appliquées). */
export async function segmentsClients(maintenant = new Date()) {
  const compter = async (cible) => (await destinatairesCampagne(cible, { maintenant })).length;
  const [tous, avec, sans, inactifs, desinscrits, pays] = await Promise.all([
    compter({ segment: "tous" }),
    compter({ segment: "avec_reservation" }),
    compter({ segment: "sans_reservation" }),
    compter({ segment: "inactifs", inactifJours: 60 }),
    User.countDocuments({ role: "client", notif_promotionalEmails: false, deletedAt: null }),
    User.aggregate([
      { $match: { ...BASE_CLIENTS, country: { $nin: [null, ""] } } },
      { $group: { _id: "$country", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 30 },
    ]),
  ]);
  return { joignables: tous, avecReservation: avec, sansReservation: sans, inactifs60: inactifs, desinscrits, pays: pays.map((p) => ({ valeur: p._id, n: p.n })) };
}

export async function vueClients() {
  const [segments, autos, campagnes, stats] = await Promise.all([
    segmentsClients(),
    lireAutomatisations(),
    CampagneClient.find({}).sort({ createdAt: -1 }).limit(100).lean(),
    statsParCle(),
  ]);
  return {
    segments,
    automatiques: autos.map((a) => ({ ...a, stats: stats(`auto:${a.cle}`) })),
    campagnes: await Promise.all(campagnes.map(async (c) => ({
      _id: String(c._id), nom: c.nom, statut: c.statut, cible: c.cible, textes: c.textes, parJour: c.parJour,
      motifPause: c.motifPause || "", dernierPassage: c.dernierPassage?.date ? c.dernierPassage : null,
      stats: stats(String(c._id)),
      disponibles: c.statut === "terminee" ? 0 : (await destinatairesCampagne(c.cible, { cle: String(c._id) })).length,
    }))),
    parJourChoix: PAR_JOUR_CLIENTS,
    services: SERVICES,
    pressionJours: PRESSION_JOURS,
  };
}
