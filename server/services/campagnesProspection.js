// ── Campagnes e-mail créées dans l'admin (CRM lot 4, 20/12/2026) ────────────
//
// Demande de l'exploitant : « campagnes multiples » — créer une campagne pour
// un métier, un pays, des villes, avec ses propres textes, son volume par jour
// et son suivi. Même moteur et mêmes garde-fous que la campagne de recrutement
// (services/campagneRecrutement.js) : réservation de chaque fiche avant
// l'envoi, désinscrits et rebonds écartés, lien de désinscription obligatoire,
// une seule relance, pause générale au 2e signalement « indésirable ».
// Une campagne naît en brouillon ; rien ne part avant son activation.
import mongoose from "mongoose";
import CampagneProspection from "../models/CampagneProspection.js";
import PartnerCrm from "../models/PartnerCrm.js";
import User from "../models/User.js";
import CommunicationLog from "../models/CommunicationLog.js";
import { sendViaEmail } from "./communication/CommunicationService.js";
import {
  composerPersonnalise, variablesInconnues, destinataires, envoyerLot, lireReglage,
  plaintesRecentes, debutJour, modeleTextes, SECTEURS_CAMPAGNE, PAR_JOUR_CHOIX,
  SEUIL_PLAINTES, TEMPLATES_PROSPECTION, ID_RECRUTEMENT, LOT_MAX, LOT_DEFAUT,
} from "./campagneRecrutement.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import logger from "../utils/logger.js";
import { horsPlageEnvoi } from "../utils/plageEnvoi.js";

// Plafond de tous les envois automatiques de prospection, recrutement compris :
// au-delà, la réputation d'envoi du domaine (et donc les e-mails des clients et
// des partenaires) est en jeu.
export const PLAFOND_JOUR = 100;
const HEURE_ENVOI = 10; // heure du Maroc = UTC
const LIMITES = { nom: 80, sujet: 200, corps: 6000, critere: 30, valeur: 60 };

const erreur = (message, status = 400) => Object.assign(new Error(message), { status });
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const propre = (v) => (typeof v === "string" ? v.trim() : "");

function filtreCible(cible = {}) {
  const f = {};
  if (cible.secteurs?.length) f.secteur = { $in: cible.secteurs };
  if (cible.pays?.length) f.pays = { $in: cible.pays };
  if (cible.villes?.length) f.ville = { $in: cible.villes.map((v) => new RegExp(`^${escapeRegex(v)}$`, "i")) };
  return f;
}

const avecRelance = (textes = {}) => Boolean(propre(textes.sujet2) && propre(textes.corps2));

/** Campagne enregistrée → descripteur attendu par le moteur d'envoi. */
export function descripteur(doc) {
  return {
    id: String(doc._id),
    nom: doc.nom,
    cible: () => filtreCible(doc.cible),
    composer: (fiche, etape) => composerPersonnalise(doc.textes, fiche, etape),
    delaiJours: doc.delaiRelanceJours || 5,
    avecRelance: avecRelance(doc.textes),
    template: (etape) => `crm_prospection_${etape}`,
  };
}

// ── Validation ──────────────────────────────────────────────────────────────
function liste(v, transformer = (x) => x) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) throw erreur("Cible : une liste de valeurs est attendue.");
  const valeurs = [...new Set(v.map(propre).filter(Boolean).map(transformer))];
  if (valeurs.length > LIMITES.critere) throw erreur(`Cible : ${LIMITES.critere} valeurs au plus par critère.`);
  if (valeurs.some((x) => x.length > LIMITES.valeur)) throw erreur("Cible : valeur trop longue.");
  return valeurs;
}

/** Contrôle un corps de requête (création ou modification) ; renvoie les champs à enregistrer. */
export function validerCampagne(corps = {}, { partiel = false } = {}) {
  const d = {};
  if (corps.nom !== undefined || !partiel) {
    const nom = propre(corps.nom);
    if (nom.length < 2 || nom.length > LIMITES.nom) throw erreur(`Nom de campagne : 2 à ${LIMITES.nom} caractères.`);
    d.nom = nom;
  }
  if (corps.cible !== undefined || !partiel) {
    const c = corps.cible || {};
    const cible = {
      secteurs: liste(c.secteurs ?? []),
      pays: liste(c.pays ?? [], (p) => p.toUpperCase()),
      villes: liste(c.villes ?? []),
    };
    if (!cible.secteurs.length && !cible.pays.length && !cible.villes.length) {
      throw erreur("Choisissez au moins un métier, un pays ou une ville : une campagne vers tout le CRM n'est pas permise.");
    }
    d.cible = cible;
  }
  if (corps.textes !== undefined || !partiel) {
    const t = corps.textes || {};
    const textes = { sujet1: propre(t.sujet1), corps1: propre(t.corps1), sujet2: propre(t.sujet2), corps2: propre(t.corps2) };
    if (!textes.sujet1 || !textes.corps1) throw erreur("L'e-mail de présentation exige un objet et un texte.");
    if (Boolean(textes.sujet2) !== Boolean(textes.corps2)) throw erreur("Relance : remplissez l'objet ET le texte, ou laissez les deux vides (pas de relance).");
    for (const [k, v] of Object.entries(textes)) {
      if (v.length > (k.startsWith("sujet") ? LIMITES.sujet : LIMITES.corps)) throw erreur("Texte trop long.");
      const inconnues = variablesInconnues(v);
      if (inconnues.length) throw erreur(`Variable inconnue : {${inconnues[0]}}. Variables possibles : {entreprise}, {ville}, {lien}.`);
    }
    d.textes = textes;
  }
  if (corps.delaiRelanceJours !== undefined) {
    const n = Number(corps.delaiRelanceJours);
    if (!Number.isInteger(n) || n < 2 || n > 30) throw erreur("Délai de relance : de 2 à 30 jours.");
    d.delaiRelanceJours = n;
  }
  if (corps.parJour !== undefined) {
    const n = Number(corps.parJour);
    if (!PAR_JOUR_CHOIX.includes(n)) throw erreur(`E-mails par jour : ${PAR_JOUR_CHOIX.join(", ")}.`);
    d.parJour = n;
  }
  return d;
}

const idValide = (id) => mongoose.isValidObjectId(id);
async function trouver(id) {
  if (!idValide(id)) throw erreur("Campagne introuvable.", 404);
  const doc = await CampagneProspection.findById(id).lean();
  if (!doc) throw erreur("Campagne introuvable.", 404);
  return doc;
}

// ── Création, modification, statut ──────────────────────────────────────────
export async function creerCampagne(corps, adminId = null) {
  const d = validerCampagne(corps);
  const doc = await CampagneProspection.create({ ...d, statut: "brouillon", createdBy: adminId, updatedBy: adminId });
  logger.info("[campagnesProspection] campagne créée", { id: String(doc._id), admin: String(adminId) });
  return doc.toObject();
}

export async function modifierCampagne(id, corps, adminId = null) {
  const doc = await trouver(id);
  if (doc.statut === "terminee") throw erreur("Campagne terminée : elle ne peut plus être modifiée.", 409);
  const d = validerCampagne(corps, { partiel: true });
  if (d.parJour && doc.statut === "active") await verifierPlafond({ sauf: doc._id, ajout: d.parJour });
  return CampagneProspection.findByIdAndUpdate(id, { $set: { ...d, updatedBy: adminId } }, { returnDocument: "after" }).lean();
}

/** Total quotidien de prospection automatique (recrutement actif + campagnes actives). */
export async function volumeQuotidien({ sauf = null } = {}) {
  const [reglage, actives] = await Promise.all([
    lireReglage(),
    CampagneProspection.find({ statut: "active", ...(sauf ? { _id: { $ne: sauf } } : {}) }).select("parJour").lean(),
  ]);
  return (reglage.actif ? reglage.parJour : 0) + actives.reduce((s, c) => s + (c.parJour || 0), 0);
}

async function verifierPlafond({ sauf, ajout }) {
  const total = (await volumeQuotidien({ sauf })) + ajout;
  if (total > PLAFOND_JOUR) {
    throw erreur(`Plafond de ${PLAFOND_JOUR} e-mails de prospection par jour dépassé (${total}). Réduisez le volume d'une campagne ou mettez-en une en pause.`, 409);
  }
}

export async function changerStatut(id, statut, adminId = null) {
  if (!["active", "pause", "terminee"].includes(statut)) throw erreur("Statut attendu : active, pause ou terminee.");
  const doc = await trouver(id);
  if (doc.statut === "terminee") throw erreur("Campagne terminée : elle ne peut plus être relancée.", 409);
  if (statut === "active") {
    validerCampagne(doc); // textes et cible toujours complets
    await verifierPlafond({ sauf: doc._id, ajout: doc.parJour });
  }
  return CampagneProspection.findByIdAndUpdate(id, { $set: { statut, motifPause: "", updatedBy: adminId } }, { returnDocument: "after" }).lean();
}

// ── Suivi ───────────────────────────────────────────────────────────────────
const VIERGE = { envoyes1: 0, envoyes2: 0, desinscrits: 0, reponses: 0, abandons: 0, remis: 0, ouverts: 0, rejetes: 0 };

/** Chiffres par campagne : fiches touchées, réponses, désinscriptions ; e-mails remis, ouverts, rejetés. */
export async function statsCampagnes() {
  const [fiches, logs] = await Promise.all([
    PartnerCrm.aggregate([
      { $match: { "campagne.envoi1At": { $ne: null } } },
      { $group: {
        _id: { $ifNull: ["$campagne.code", ID_RECRUTEMENT] },
        envoyes1: { $sum: 1 },
        envoyes2: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$campagne.envoi2At", null] }, null] }, 1, 0] } },
        desinscrits: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$campagne.desinscritAt", null] }, null] }, 1, 0] } },
        // A avancé dans le pipeline après l'e-mail (réponse, appel, inscription…).
        reponses: { $sum: { $cond: [{ $in: ["$statut", ["LEAD", "CONTACTE", "ABANDONNE"]] }, 0, 1] } },
        abandons: { $sum: { $cond: [{ $and: [
          { $eq: ["$statut", "ABANDONNE"] },
          { $eq: [{ $ifNull: ["$campagne.desinscritAt", null] }, null] },
        ] }, 1, 0] } },
      } },
    ]),
    CommunicationLog.aggregate([
      { $match: { channel: "email", template: TEMPLATES_PROSPECTION } },
      { $group: {
        _id: { $ifNull: ["$context.campagne", ID_RECRUTEMENT] },
        remis: { $sum: { $cond: [{ $or: [{ $eq: ["$status", "delivered"] }, { $ne: [{ $ifNull: ["$openedAt", null] }, null] }] }, 1, 0] } },
        ouverts: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$openedAt", null] }, null] }, 1, 0] } },
        rejetes: { $sum: { $cond: [{ $in: ["$status", ["bounced", "complained", "failed"]] }, 1, 0] } },
      } },
    ]),
  ]);
  const parId = {};
  for (const l of [...fiches, ...logs]) {
    const { _id, ...chiffres } = l;
    parId[_id] = { ...(parId[_id] || VIERGE), ...chiffres };
  }
  return parId;
}

const versClient = (doc, stats, disponibles) => ({
  _id: String(doc._id),
  nom: doc.nom,
  statut: doc.statut,
  cible: doc.cible,
  textes: doc.textes,
  avecRelance: avecRelance(doc.textes),
  delaiRelanceJours: doc.delaiRelanceJours,
  parJour: doc.parJour,
  motifPause: doc.motifPause || "",
  dernierPassage: doc.dernierPassage?.date ? doc.dernierPassage : null,
  createdAt: doc.createdAt,
  stats: stats || VIERGE,
  ...disponibles,
});

async function disponibles(doc) {
  if (doc.statut === "terminee") return { pretsEnvoi1: 0, relancesDues: 0 };
  const d = descripteur(doc);
  const [prets, relances] = await Promise.all([
    destinataires(1, { campagne: d }),
    d.avecRelance ? destinataires(2, { campagne: d }) : [],
  ]);
  return { pretsEnvoi1: prets.length, relancesDues: relances.length };
}

/** Liste des campagnes de l'admin, avec la campagne de recrutement en tête (suivi seul). */
export async function listerCampagnes() {
  const [docs, stats, reglage, volume] = await Promise.all([
    CampagneProspection.find({}).sort({ createdAt: -1 }).limit(100).lean(),
    statsCampagnes(),
    lireReglage(),
    volumeQuotidien(),
  ]);
  const campagnes = await Promise.all(docs.map(async (doc) => versClient(doc, stats[String(doc._id)], await disponibles(doc))));
  return {
    recrutement: { nom: "Recrutement partenaires (textes validés)", actif: reglage.actif, parJour: reglage.parJour, stats: stats[ID_RECRUTEMENT] || VIERGE },
    campagnes,
    volumeQuotidien: volume,
    plafondJour: PLAFOND_JOUR,
    parJourChoix: PAR_JOUR_CHOIX,
    lotMax: LOT_MAX,
  };
}

/** Valeurs proposées pour la cible : métiers, pays et villes des prospects encore jamais contactés, avec leur nombre. */
export async function optionsCible() {
  const match = { statut: "LEAD", contactEmail: { $nin: [null, ""] }, "campagne.envoi1At": null, "campagne.desinscritAt": null };
  const compter = (champ, limite) => PartnerCrm.aggregate([
    { $match: { ...match, [champ]: { $nin: [null, ""] } } },
    { $group: { _id: champ === "ville" ? { $toLower: `$${champ}` } : `$${champ}`, libelle: { $first: `$${champ}` }, n: { $sum: 1 } } },
    { $sort: { n: -1 } },
    { $limit: limite },
  ]);
  const [secteurs, pays, villes] = await Promise.all([compter("secteur", 40), compter("pays", 30), compter("ville", 80)]);
  const forme = (l) => l.map((x) => ({ valeur: x.libelle, n: x.n }));
  return {
    secteurs: forme(secteurs), pays: forme(pays), villes: forme(villes),
    // Métiers qui ont un texte validé, à reprendre comme point de départ.
    modeles: SECTEURS_CAMPAGNE,
  };
}

export function modele(secteur) {
  const m = modeleTextes(secteur);
  if (!m) throw erreur("Aucun texte validé pour ce métier.", 404);
  return m;
}

// ── Aperçu, test, envoi manuel ──────────────────────────────────────────────
const FICHE_EXEMPLE = { _id: "000000000000000000000000", entreprise: "Exemple Auto", ville: "Casablanca" };

/**
 * Aperçu d'un brouillon (textes et cible pas encore enregistrés) : le message
 * tel qu'il partira vers le premier destinataire, et le nombre de prospects
 * concernés. Rien n'est envoyé.
 */
export async function apercuBrouillon({ cible, textes, etape = 1 }) {
  const d = validerCampagne({ nom: "Aperçu", cible, textes });
  if (etape === 2 && !avecRelance(d.textes)) throw erreur("Cette campagne n'a pas de relance.");
  const desc = descripteur({ _id: "apercu", nom: "Aperçu", ...d, delaiRelanceJours: 5 });
  const prets = await destinataires(1, { campagne: desc });
  const fiche = prets[0] || FICHE_EXEMPLE;
  const { sujet, texte } = desc.composer(fiche, etape);
  return { destinataire: prets[0]?.contactEmail || null, entreprise: fiche.entreprise, sujet, texte, disponibles: prets.length };
}

/** Envoie le message à l'administrateur lui-même, pour le lire dans une vraie messagerie. */
export async function envoyerTest({ cible, textes, etape = 1 }, adminId) {
  const d = validerCampagne({ nom: "Test", cible, textes });
  if (etape === 2 && !avecRelance(d.textes)) throw erreur("Cette campagne n'a pas de relance.");
  const admin = await User.findById(adminId).select("email").lean();
  if (!admin?.email) throw erreur("Votre compte n'a pas d'adresse e-mail.");
  const desc = descripteur({ _id: "test", nom: "Test", ...d, delaiRelanceJours: 5 });
  const [premier] = await destinataires(1, { campagne: desc, limite: 1 });
  // Lien de désinscription neutre : un clic sur l'e-mail de test ne doit pas
  // désinscrire le prospect qui a servi d'exemple.
  const { sujet, html, texte } = desc.composer({ ...FICHE_EXEMPLE, ...(premier ? { entreprise: premier.entreprise, ville: premier.ville } : {}) }, etape);
  const res = await sendViaEmail({
    to: admin.email, subject: `[TEST] ${sujet}`, html, text: texte,
    template: "crm_prospection_test", context: { campagne: "test", etape }, tags: ["prospection-test"], priority: "low",
  });
  if (!res?.sent) throw erreur(`Envoi du test refusé : ${res?.error || "fournisseur indisponible"}.`, 502);
  return { envoyeA: admin.email };
}

export async function envoyerLotCampagne(id, { etape, taille = LOT_DEFAUT, adminId = null, pauseMs } = {}) {
  const doc = await trouver(id);
  if (!["active", "pause"].includes(doc.statut)) throw erreur("Activez d'abord la campagne (aperçu vérifié) avant tout envoi.", 409);
  return envoyerLot({ etape, taille, adminId, campagne: descripteur(doc), ...(pauseMs !== undefined ? { pauseMs } : {}) });
}

// ── Envoi automatique quotidien ─────────────────────────────────────────────
// Même rythme que le recrutement : du lundi au samedi, à partir de 10 h, une
// seule fois par jour et par campagne, relances dues d'abord.
// E-mails de la campagne `id` partis depuis minuit (UTC = Maroc).
async function envoisDuJourCampagne(id, maintenant) {
  const depuis = debutJour(maintenant);
  const code = { "campagne.code": String(id) };
  const [presentations, relances] = await Promise.all([
    PartnerCrm.countDocuments({ ...code, "campagne.envoi1At": { $gte: depuis } }),
    PartnerCrm.countDocuments({ ...code, "campagne.envoi2At": { $gte: depuis } }),
  ]);
  return { presentations, relances };
}

export async function passageQuotidien(maintenant = new Date(), { pauseMs } = {}) {
  if (horsPlageEnvoi(maintenant, HEURE_ENVOI)) return [];
  const actives = await CampagneProspection.find({ statut: "active" }).lean();
  if (!actives.length) return [];

  const plaintes = await plaintesRecentes(maintenant);
  if (plaintes >= SEUIL_PLAINTES) {
    const motif = `${plaintes} destinataires ont signalé nos e-mails comme indésirables en 7 jours : campagne suspendue.`;
    await CampagneProspection.updateMany({ statut: "active" }, { $set: { statut: "pause", motifPause: motif } });
    logger.warn("[campagnesProspection] campagnes suspendues", { plaintes });
    return actives.map((c) => ({ id: String(c._id), fait: false, raison: "plaintes" }));
  }

  const bilans = [];
  for (const c of actives) {
    // Quota du jour = e-mails RÉELLEMENT partis aujourd'hui pour cette campagne
    // (22/12/2026) : un redémarrage en plein lot ne perd plus le reste de la
    // journée, le passage suivant (30 min, sous verrou) complète. Une fiche
    // reste réservée avant son envoi : jamais deux fois la même étape.
    const pris = c;
    const deja = await envoisDuJourCampagne(pris._id, maintenant);
    const quota = pris.parJour - deja.relances - deja.presentations;
    if (quota <= 0) { bilans.push({ id: String(c._id), fait: false, raison: "déjà fait aujourd'hui" }); continue; }
    await CampagneProspection.updateOne({ _id: c._id }, { $set: { "dernierPassage.date": maintenant } });

    const desc = descripteur(pris);
    const options = { maintenant, campagne: desc, ...(pauseMs !== undefined ? { pauseMs } : {}) };
    const relance = desc.avecRelance ? await envoyerLot({ etape: 2, taille: quota, ...options }) : { envoyes: 0, echecs: [] };
    const reste = quota - relance.envoyes;
    const presentation = reste > 0 ? await envoyerLot({ etape: 1, taille: reste, ...options }) : { envoyes: 0, echecs: [] };
    const bilan = { relances: relance.envoyes, presentations: presentation.envoyes, echecs: relance.echecs.length + presentation.echecs.length };
    const total = await envoisDuJourCampagne(pris._id, maintenant);
    await CampagneProspection.updateOne({ _id: c._id }, { $set: {
      "dernierPassage.relances": total.relances, "dernierPassage.presentations": total.presentations, "dernierPassage.echecs": bilan.echecs,
    } });
    bilans.push({ id: String(c._id), fait: true, ...bilan });
  }
  logger.info("[campagnesProspection] passage du jour", { campagnes: bilans.length });
  return bilans;
}

let _intervalle = null;
export function startCampagnesProspectionScheduler() {
  if (_intervalle) return;
  const cycle = () => avecVerrou("campagnesProspectionAuto", 30 * 60 * 1000, () => passageQuotidien()).catch(nonBloquant("campagnesProspectionAuto"));
  setTimeout(cycle, 8 * 60 * 1000);
  _intervalle = setInterval(cycle, 30 * 60 * 1000);
}
