// ── Campagne WhatsApp de recrutement (20/12/2026) ───────────────────────────
//
// Décision de l'exploitant : envoi AUTOMATIQUE, depuis un SECOND numéro
// WhatsApp réservé à la prospection (WHATSAPP_PROSPECTION_PHONE_ID). Le numéro
// principal, qui porte les notifications de transactions des partenaires,
// n'est jamais utilisé ici : les prospects n'ont pas accepté nos messages, et
// Meta suspend un numéro trop bloqué ou signalé.
//
// Cible : prospects des métiers de la campagne, jamais contactés, SANS e-mail
// (ceux qui en ont reçoivent la campagne e-mail) et avec un mobile. Un seul
// message par prospect (modèle « marketing » approuvé par Meta, {{1}} =
// entreprise, {{2}} = ville) ; pas de relance WhatsApp automatique — la suite
// est un appel de l'équipe. « STOP » ou le bouton d'arrêt désinscrit la fiche.
// Pause automatique sur les erreurs de qualité de Meta ou à 5 « STOP » en 7 jours.
import PartnerCrm from "../models/PartnerCrm.js";
import CampagneReglage from "../models/CampagneReglage.js";
import CommunicationLog from "../models/CommunicationLog.js";
import { sendViaWhatsApp } from "./communication/CommunicationService.js";
import { SECTEURS_CAMPAGNE, debutJour } from "./campagneRecrutement.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import logger from "../utils/logger.js";
import { horsPlageEnvoi, HEURE_FIN_ENVOI } from "../utils/plageEnvoi.js";

const ID = "whatsapp";
const JOUR = 86400000;
const PAUSE_MS = 1500;
const HEURE_ENVOI = 11; // heure du Maroc = UTC ; après les e-mails de 10 h
export const PAR_JOUR_WHATSAPP = [10, 20, 30];
export const SEUIL_STOP = 5;
export const TEMPLATE_LOG = "crm_whatsapp_1";
const RANG_PRIORITE = { high: 0, medium: 1, low: 2 };
// Erreurs Meta qui signalent un numéro en danger : on s'arrête tout de suite.
// 131048 limite anti-spam, 131049 message non remis pour préserver
// l'écosystème, 368 / 131031 compte bloqué ou restreint, 130472 test marketing.
const CODES_QUALITE = new Set([131048, 131049, 368, 131031]);
// Numéro absent de WhatsApp ou non joignable : on n'y revient pas.
const CODES_INJOIGNABLE = new Set([131026, 1013]);
const ACTION_REPONDRE = "Répondre au message WhatsApp";
export const FENETRE_MS = 24 * 3600 * 1000; // réponse libre permise par Meta après un message du prospect
export const LONGUEUR_REPONSE = 1000;
const MOTS_STOP = /^\s*(stop|arr[eê]t(er)?|arr[eê]ter les messages|d[ée]sinscri(re|ption)|unsubscribe|ne plus recevoir)\b/i;

const erreur = (message, status = 400) => Object.assign(new Error(message), { status });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export const numeroDedie = () => (process.env.WHATSAPP_PROSPECTION_PHONE_ID || "").trim();
const configure = () => Boolean(numeroDedie() && process.env.WHATSAPP_TOKEN);

// Mobile marocain (06/07, +212 6/7) : seul un mobile a WhatsApp.
const chiffres = (t) => String(t || "").replace(/\D/g, "");
export function estMobile(tel, pays = "MA") {
  const c = chiffres(tel);
  if (String(pays || "MA").toUpperCase() !== "MA") return false;
  return /^0[67]\d{8}$/.test(c) || /^(00)?212[67]\d{8}$/.test(c);
}

// ── Réglage ─────────────────────────────────────────────────────────────────
export async function lireReglageWhatsApp() {
  const r = await CampagneReglage.findById(ID).lean();
  return {
    configure: configure(),
    actif: r?.actif ?? false, // désactivée tant que l'exploitant ne l'a pas activée
    parJour: PAR_JOUR_WHATSAPP.includes(r?.parJour) ? r.parJour : 20,
    heure: HEURE_ENVOI,
    heureFin: HEURE_FIN_ENVOI,
    modele: { nom: r?.modele?.nom || "", langue: r?.modele?.langue || "fr", texte: r?.modele?.texte || "" },
    motifPause: r?.motifPause || "",
    dernierPassage: r?.dernierPassage?.date ? r.dernierPassage : null,
  };
}

export async function reglerWhatsApp({ actif, parJour, modele }, adminId = null) {
  const $set = { updatedBy: adminId, updatedAt: new Date() };
  if (modele !== undefined) {
    const nom = String(modele?.nom || "").trim();
    const texte = String(modele?.texte || "").trim();
    if (!/^[a-z0-9_]{1,512}$/.test(nom)) throw erreur("Nom du modèle Meta : lettres minuscules, chiffres et « _ » seulement (tel qu'il apparaît dans Meta).");
    if (!texte || texte.length > 1024) throw erreur("Copiez le texte du modèle approuvé (1024 caractères au plus) : il sert à l'aperçu.");
    if (!/\{\{1\}\}/.test(texte)) throw erreur("Le texte du modèle doit contenir {{1}} (nom de l'entreprise).");
    $set.modele = { nom, langue: modele?.langue === "en" ? "en" : "fr", texte };
  }
  if (parJour !== undefined) {
    if (!PAR_JOUR_WHATSAPP.includes(parJour)) throw erreur(`Messages par jour : ${PAR_JOUR_WHATSAPP.join(", ")}.`);
    $set.parJour = parJour;
  }
  if (actif !== undefined) {
    if (typeof actif !== "boolean") throw erreur("« actif » : oui ou non.");
    if (actif) {
      const r = await lireReglageWhatsApp();
      if (!configure()) throw erreur("Numéro WhatsApp de prospection non configuré (WHATSAPP_PROSPECTION_PHONE_ID).", 409);
      if (!(modele?.nom || r.modele.nom)) throw erreur("Renseignez d'abord le modèle approuvé par Meta.", 409);
    }
    Object.assign($set, { actif, motifPause: "" });
  }
  await CampagneReglage.updateOne({ _id: ID }, { $set, $setOnInsert: actif === undefined ? { actif: false } : {} }, { upsert: true });
  return lireReglageWhatsApp();
}

// ── Destinataires ───────────────────────────────────────────────────────────
const FILTRE = () => ({
  secteur: { $in: SECTEURS_CAMPAGNE },
  statut: "LEAD",
  contactEmail: { $in: [null, ""] },
  contactTel: { $nin: [null, ""] },
  "campagne.envoi1At": null,
  "campagne.whatsappAt": null,
  "campagne.whatsappEchec": null,
  "campagne.desinscritAt": null,
});

export async function destinatairesWhatsApp({ limite = Infinity } = {}) {
  const fiches = await PartnerCrm.find(FILTRE())
    .select("entreprise ville pays secteur contactTel priority avisGoogle")
    .sort({ avisGoogle: -1, createdAt: 1 }).limit(5000).lean();
  return fiches
    .filter((f) => estMobile(f.contactTel, f.pays || "MA"))
    .sort((a, b) => (RANG_PRIORITE[a.priority] ?? 1) - (RANG_PRIORITE[b.priority] ?? 1))
    .slice(0, limite);
}

/** Texte du message tel que le prospect le lira (copie du modèle approuvé). */
export function texteWhatsApp(modele, fiche) {
  return String(modele?.texte || "")
    .replace(/\{\{1\}\}/g, fiche.entreprise)
    .replace(/\{\{2\}\}/g, fiche.ville || "votre ville");
}

async function suspendre(motif) {
  await CampagneReglage.updateOne({ _id: ID }, { $set: { actif: false, motifPause: motif, updatedAt: new Date() } }, { upsert: true });
  logger.warn("[campagneWhatsApp] suspendue", { motif });
}

// ── Envoi ───────────────────────────────────────────────────────────────────
/**
 * Envoie le message à un lot de prospects. Chaque fiche est RÉSERVÉE avant
 * l'envoi (date posée de façon atomique). Erreur de qualité Meta : arrêt
 * immédiat et campagne suspendue ; numéro absent de WhatsApp : fiche notée
 * pour ne pas réessayer et canal conseillé passé à l'appel.
 */
export async function envoyerLotWhatsApp({ taille = 20, adminId = null, pauseMs = PAUSE_MS } = {}) {
  const r = await lireReglageWhatsApp();
  if (!r.configure) throw erreur("Numéro WhatsApp de prospection non configuré (WHATSAPP_PROSPECTION_PHONE_ID).", 409);
  if (!r.modele.nom) throw erreur("Renseignez d'abord le modèle approuvé par Meta.", 409);
  const n = Math.min(Math.max(parseInt(taille, 10) || 20, 1), 30);
  const candidats = await destinatairesWhatsApp({ limite: n });
  const rapport = { demandes: n, envoyes: 0, ecartes: 0, echecs: [], suspendue: false };

  for (const [i, c] of candidats.entries()) {
    const date = new Date();
    const fiche = await PartnerCrm.findOneAndUpdate({ _id: c._id, ...FILTRE() }, { $set: { "campagne.whatsappAt": date } }, { returnDocument: "after" }).lean();
    if (!fiche) { rapport.ecartes += 1; continue; }

    const res = await sendViaWhatsApp({
      to: fiche.contactTel, pays: fiche.pays || "MA", phoneId: numeroDedie(),
      template: r.modele.nom, language: r.modele.langue,
      components: [{ type: "body", parameters: [
        { type: "text", text: fiche.entreprise.slice(0, 60) },
        ...(/\{\{2\}\}/.test(r.modele.texte) ? [{ type: "text", text: (fiche.ville || "votre ville").slice(0, 60) }] : []),
      ] }],
      context: { crmId: String(fiche._id), campagne: "whatsapp", metier: fiche.secteur, etape: 1, modele: TEMPLATE_LOG },
    });

    if (res?.sent) {
      await PartnerCrm.updateOne({ _id: fiche._id }, {
        $set: {
          statut: "CONTACTE", lastContactDate: date, lastContactChannel: "whatsapp",
          nextFollowUpDate: new Date(date.getTime() + 5 * JOUR),
          prochaineAction: "Appeler (pas de réponse au WhatsApp)", updatedAt: date,
        },
        $push: {
          statusHistory: { statut: "CONTACTE", changedAt: date, changedBy: adminId },
          echanges: { date, canal: "whatsapp", resume: "Message WhatsApp de présentation envoyé (campagne de recrutement).", par: adminId, sens: "sortant" },
        },
      });
      rapport.envoyes += 1;
    } else if (CODES_INJOIGNABLE.has(Number(res?.code))) {
      await PartnerCrm.updateOne({ _id: fiche._id }, { $set: { "campagne.whatsappAt": null, "campagne.whatsappEchec": "numéro absent de WhatsApp", canalConseille: "phone" } });
      rapport.echecs.push({ entreprise: fiche.entreprise, raison: "numéro absent de WhatsApp" });
    } else {
      await PartnerCrm.updateOne({ _id: fiche._id }, { $set: { "campagne.whatsappAt": null } });
      rapport.echecs.push({ entreprise: fiche.entreprise, raison: res?.error || "envoi refusé" });
      if (CODES_QUALITE.has(Number(res?.code))) {
        await suspendre(`Meta a limité le numéro de prospection (erreur ${res.code}) : campagne WhatsApp suspendue. Attendez quelques jours avant de reprendre.`);
        rapport.suspendue = true;
        break;
      }
    }
    if (pauseMs && i < candidats.length - 1) await pause(pauseMs);
  }
  logger.info("[campagneWhatsApp] lot envoyé", { envoyes: rapport.envoyes, echecs: rapport.echecs.length });
  return rapport;
}

// ── Réponses des prospects (webhook du numéro dédié) ────────────────────────
const variantes = (tel) => {
  const c = chiffres(tel);
  const fin = c.slice(-9); // 6XXXXXXXX
  return fin.length === 9 ? new RegExp(`${fin.split("").join("\\D*")}$`) : null;
};

/**
 * Message reçu sur le numéro de prospection : jamais de réponse du robot.
 * « STOP » (ou le bouton d'arrêt) désinscrit la fiche ; toute autre réponse
 * devient un échange du CRM et une tâche du jour pour l'équipe.
 */
// Message sans texte (vocal, photo…) : le CRM ne l'affiche pas, on le signale.
const MEDIAS = { audio: "un message vocal", image: "une photo", video: "une vidéo", document: "un document", sticker: "un autocollant", location: "une position", contacts: "un contact" };

// Répondeur de WhatsApp Business (message d'accueil ou d'absence) : un texte
// long parti quelques secondes après notre message — les 3 « réponses » du
// 23-24/12, de 100 à 250 caractères, sont arrivées en 12 à 20 s — ou qui se
// reconnaît à ses formules. Une réponse courte et rapide (« Oui, rappelez-moi »)
// reste une vraie réponse.
export const DELAI_REPONDEUR_MS = 30 * 1000;
const LONGUEUR_REPONDEUR = 60;
const sansAccents = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const FORMULES_REPONDEUR = /bienvenue (chez|sur|a|au|dans)|nous ne sommes pas disponibles|(message|reponse) automatique|nous vous (repondrons|recontacterons|reviendrons)|nous reviendrons vers vous|en dehors (de nos|des) heures|nos horaires d'ouverture|thank you for (contacting|your message|reaching out)|we will (get back|reply|respond)|we are (currently )?(unavailable|closed)|welcome to/;
export function estRepondeurWhatsApp(texte, { envoyeLe = null, recuLe = new Date() } = {}) {
  const delai = envoyeLe ? recuLe - new Date(envoyeLe) : -1;
  if (delai >= 0 && delai < DELAI_REPONDEUR_MS && String(texte || "").trim().length >= LONGUEUR_REPONDEUR) return true;
  return FORMULES_REPONDEUR.test(sansAccents(texte));
}

export async function reponseProspect({ de, texte, bouton, type }) {
  const motif = variantes(de);
  if (!motif) return { traite: false };
  const fiche = await PartnerCrm.findOne({ contactTel: motif, "campagne.whatsappAt": { $ne: null } }).sort({ "campagne.whatsappAt": -1 });
  if (!fiche) return { traite: false };
  const ecrit = String(bouton || texte || "").trim().slice(0, 500);
  const contenu = ecrit || `(${MEDIAS[type] || "un message"}, à écouter ou voir dans WhatsApp : rappelez le prospect)`;
  const date = new Date();

  if (ecrit && MOTS_STOP.test(ecrit)) {
    if (fiche.campagne?.desinscritAt) return { traite: true, stop: true, deja: true };
    const abandon = fiche.statut !== "ABANDONNE";
    await PartnerCrm.updateOne({ _id: fiche._id }, {
      $set: {
        "campagne.desinscritAt": date,
        ...(abandon ? { statut: "ABANDONNE", motifAbandon: "A demandé à ne plus être contacté (STOP sur WhatsApp)." } : {}),
        nextFollowUpDate: null, prochaineAction: "", updatedAt: date,
      },
      $push: {
        ...(abandon ? { statusHistory: { statut: "ABANDONNE", changedAt: date, changedBy: null } } : {}),
        echanges: { date, canal: "whatsapp", resume: "Le prospect a répondu STOP sur WhatsApp : plus aucun message.", par: null, sens: "entrant" },
      },
    });
    await CommunicationLog.create({ to: chiffres(de), channel: "whatsapp", template: "crm_whatsapp_stop", status: "delivered", context: { crmId: String(fiche._id), campagne: "whatsapp" } }).catch(() => {});
    return { traite: true, stop: true };
  }

  // Répondeur automatique : noté dans la fiche, sans tâche ni changement de statut.
  if (ecrit && !bouton && estRepondeurWhatsApp(ecrit, { envoyeLe: fiche.campagne?.whatsappAt, recuLe: date })) {
    await PartnerCrm.updateOne({ _id: fiche._id }, {
      $set: { "campagne.whatsappRepondeurAt": date, updatedAt: date },
      $push: { echanges: { date, canal: "whatsapp", resume: `Répondeur automatique WhatsApp du prospect (aucune réponse à faire) : « ${contenu} »`, par: null, sens: "entrant" } },
    });
    return { traite: true, stop: false, repondeur: true };
  }

  const interesse = /int[ée]ress/i.test(ecrit);
  await PartnerCrm.updateOne({ _id: fiche._id }, {
    $set: {
      ...(interesse && ["LEAD", "CONTACTE"].includes(fiche.statut) ? { statut: "INTERESSE" } : {}),
      "campagne.whatsappReponseAt": date,
      nextFollowUpDate: date, prochaineAction: ACTION_REPONDRE, priority: "high", updatedAt: date,
    },
    $push: {
      ...(interesse && ["LEAD", "CONTACTE"].includes(fiche.statut) ? { statusHistory: { statut: "INTERESSE", changedAt: date, changedBy: null } } : {}),
      echanges: { date, canal: "whatsapp", resume: `Réponse WhatsApp du prospect : « ${contenu} »`, par: null, sens: "entrant" },
    },
  });
  await CommunicationLog.create({ to: chiffres(de), channel: "whatsapp", template: "crm_whatsapp_reponse", status: "delivered", context: { crmId: String(fiche._id), campagne: "whatsapp" } }).catch(() => {});
  return { traite: true, stop: false, interesse };
}

/**
 * Numéro PRINCIPAL (25/12/2026, demande de l'exploitant) : un prospect du CRM
 * peut écrire de lui-même au numéro principal (celui du robot). Sa fiche doit
 * le montrer aussi, pour qu'aucun échange ne manque. Le robot (ou l'équipe,
 * depuis « Robot WhatsApp ») répond sur la conversation ; la fiche reçoit :
 *   · l'échange (message reçu, et ce qu'a fait le robot) ;
 *   · une tâche seulement si le robot a remis la conversation à l'équipe —
 *     elle renvoie vers « Robot WhatsApp », seul endroit pour répondre ;
 *   · « STOP » : désinscription de la prospection, comme sur le numéro dédié.
 * Rien n'est fait pour un numéro inconnu du CRM (client, partenaire).
 */
export const ACTION_ROBOT = "Répondre dans « Robot WhatsApp » (message au numéro principal)";
export async function noterMessageNumeroPrincipal({ de, texte, issue = "repondu" }) {
  const motif = variantes(de);
  if (!motif) return { note: false };
  const fiche = await PartnerCrm.findOne({ contactTel: motif }).sort({ updatedAt: -1 }).select("_id statut campagne");
  if (!fiche) return { note: false };
  const ecrit = String(texte || "").trim().slice(0, 500);
  if (!ecrit) return { note: false };
  const date = new Date();

  if (MOTS_STOP.test(ecrit)) {
    if (fiche.campagne?.desinscritAt) return { note: true, stop: true, deja: true };
    await PartnerCrm.updateOne({ _id: fiche._id }, {
      $set: { "campagne.desinscritAt": date, nextFollowUpDate: null, prochaineAction: "", updatedAt: date },
      $push: { echanges: { date, canal: "whatsapp", resume: "Le prospect a écrit STOP au numéro principal : plus aucun message de prospection.", par: null, sens: "entrant" } },
    });
    return { note: true, stop: true };
  }

  const suite = {
    repondu: "le robot a répondu",
    silence: "aucune réponse nécessaire",
    escalade: "remis à l'équipe dans « Robot WhatsApp »",
    attente: "conversation déjà entre les mains de l'équipe (« Robot WhatsApp »)",
  }[issue] || "le robot a répondu";
  const tache = issue === "escalade" || issue === "attente";
  const interesse = /int[ée]ress/i.test(ecrit) && ["LEAD", "CONTACTE"].includes(fiche.statut);
  await PartnerCrm.updateOne({ _id: fiche._id }, {
    $set: {
      ...(interesse ? { statut: "INTERESSE" } : {}),
      ...(tache ? { nextFollowUpDate: date, prochaineAction: ACTION_ROBOT, priority: "high" } : {}),
      updatedAt: date,
    },
    $push: {
      ...(interesse ? { statusHistory: { statut: "INTERESSE", changedAt: date, changedBy: null } } : {}),
      echanges: { date, canal: "whatsapp", resume: `Message WhatsApp au numéro principal : « ${ecrit} » (${suite}).`, par: null, sens: "entrant" },
    },
  });
  return { note: true, tache, interesse };
}

/** L'équipe a répondu depuis « Robot WhatsApp » : noté dans la fiche, tâche faite. */
export async function noterReponseEquipeNumeroPrincipal({ a, texte, adminId = null }) {
  const motif = variantes(a);
  if (!motif) return { note: false };
  const fiche = await PartnerCrm.findOne({ contactTel: motif }).sort({ updatedAt: -1 }).select("_id prochaineAction");
  if (!fiche) return { note: false };
  const date = new Date();
  await PartnerCrm.updateOne({ _id: fiche._id }, {
    $set: { ...(fiche.prochaineAction === ACTION_ROBOT ? { prochaineAction: "", nextFollowUpDate: null } : {}), updatedAt: date },
    $push: { echanges: { date, canal: "whatsapp", resume: `Réponse de l'équipe au numéro principal : « ${String(texte || "").trim().slice(0, 500)} »`, par: adminId, sens: "sortant" } },
  });
  return { note: true };
}

/**
 * Reprise (25/12/2026) : les tâches « Répondre au message WhatsApp » ouvertes
 * par un répondeur automatique sont closes ; la fiche revient à l'appel prévu
 * 5 jours après le message de présentation. Renvoie le nombre de fiches reprises.
 */
export async function cloreTachesRepondeurs() {
  const fiches = await PartnerCrm.find({ prochaineAction: ACTION_REPONDRE }).select("echanges campagne").lean();
  let n = 0;
  for (const f of fiches) {
    const dernier = [...(f.echanges || [])].reverse().find((e) => e.canal === "whatsapp" && e.sens === "entrant");
    const texte = /« ([\s\S]*) »$/.exec(String(dernier?.resume || ""))?.[1] || "";
    if (!texte || !estRepondeurWhatsApp(texte, { envoyeLe: f.campagne?.whatsappAt, recuLe: f.campagne?.whatsappReponseAt ? new Date(f.campagne.whatsappReponseAt) : new Date() })) continue;
    const envoye = f.campagne?.whatsappAt ? new Date(f.campagne.whatsappAt) : new Date();
    await PartnerCrm.updateOne({ _id: f._id, prochaineAction: ACTION_REPONDRE }, {
      $set: {
        prochaineAction: "Appeler (pas de réponse au WhatsApp)", nextFollowUpDate: new Date(envoye.getTime() + 5 * JOUR), priority: "medium",
        "campagne.whatsappRepondeurAt": f.campagne?.whatsappReponseAt || new Date(), "campagne.whatsappReponseAt": null, updatedAt: new Date(),
      },
      $push: { echanges: { date: new Date(), canal: "whatsapp", resume: "Message reconnu comme un répondeur automatique : tâche « Répondre » close, appel prévu.", par: null, sens: null } },
    });
    n += 1;
  }
  return n;
}

/**
 * Réponse de l'équipe, depuis la fiche, par le numéro dédié (21/12/2026).
 * Meta n'autorise un message libre que dans les 24 h qui suivent le dernier
 * message du prospect ; au-delà, seul un modèle approuvé passe — la fiche
 * propose alors l'appel. Jamais vers un prospect désinscrit.
 */
export async function repondreWhatsApp(id, texte, adminId = null, maintenant = new Date()) {
  if (!configure()) throw erreur("Numéro WhatsApp de prospection non configuré (WHATSAPP_PROSPECTION_PHONE_ID).", 409);
  const message = String(texte || "").trim();
  if (!message) throw erreur("Écrivez votre réponse.");
  if (message.length > LONGUEUR_REPONSE) throw erreur(`Réponse trop longue (${LONGUEUR_REPONSE} caractères au plus).`);
  const fiche = await PartnerCrm.findById(id).select("contactTel pays campagne prochaineAction").lean();
  if (!fiche) throw erreur("Prospect introuvable.", 404);
  if (fiche.campagne?.desinscritAt) throw erreur("Ce prospect a demandé à ne plus être contacté : aucun message.", 409);
  const recu = fiche.campagne?.whatsappReponseAt;
  if (!recu) throw erreur("Le prospect n'a pas encore écrit sur WhatsApp : WhatsApp n'autorise pas de message libre. Appelez-le.", 409);
  if (maintenant - new Date(recu) > FENETRE_MS) throw erreur("Plus de 24 h depuis le dernier message du prospect : WhatsApp n'autorise plus de message libre. Appelez-le.", 409);

  const res = await sendViaWhatsApp({
    to: fiche.contactTel, pays: fiche.pays || "MA", phoneId: numeroDedie(), text: message,
    context: { crmId: String(fiche._id), campagne: "whatsapp", modele: "crm_whatsapp_message" },
  });
  if (!res?.sent) {
    // 131047 : fenêtre de 24 h fermée côté Meta (horloges décalées).
    if (Number(res?.code) === 131047) throw erreur("WhatsApp refuse : plus de 24 h depuis le dernier message du prospect. Appelez-le.", 409);
    throw erreur(`WhatsApp a refusé l'envoi : ${res?.error || res?.reason || "erreur inconnue"}.`, 502);
  }
  const date = new Date();
  await PartnerCrm.updateOne({ _id: fiche._id }, {
    $set: {
      lastContactDate: date, lastContactChannel: "whatsapp", updatedAt: date,
      // La tâche « Répondre » est faite : on attend la suite deux jours.
      ...(fiche.prochaineAction === ACTION_REPONDRE ? { prochaineAction: "Relancer si pas de réponse (appel)", nextFollowUpDate: new Date(date.getTime() + 2 * JOUR) } : {}),
    },
    $push: { echanges: { date, canal: "whatsapp", resume: `Réponse envoyée sur WhatsApp : « ${message} »`, par: adminId, sens: "sortant" } },
  });
  return { envoye: true, fenetreJusqua: new Date(new Date(recu).getTime() + FENETRE_MS) };
}

/**
 * Statuts renvoyés par Meta (webhook) : remis, lu, échec. Met à jour le
 * journal d'envoi par l'identifiant du message — vaut pour tout message
 * WhatsApp, campagne ou notification.
 */
export async function majStatutsWhatsApp(statuts = []) {
  for (const st of statuts) {
    if (!st?.id) continue;
    const quand = st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date();
    const $set = st.status === "delivered" ? { status: "delivered", deliveredAt: quand }
      : st.status === "read" ? { status: "delivered", openedAt: quand }
      : st.status === "failed" ? { status: "failed", errorMessage: String(st.errors?.[0]?.title || st.errors?.[0]?.message || "échec signalé par Meta").slice(0, 300) }
      : null;
    if ($set) await CommunicationLog.updateOne({ messageId: st.id, channel: "whatsapp" }, { $set }).catch(() => {});
  }
}

// ── Envoi automatique quotidien ─────────────────────────────────────────────
export async function stopsRecents(maintenant = new Date()) {
  return CommunicationLog.countDocuments({ template: "crm_whatsapp_stop", createdAt: { $gte: new Date(maintenant.getTime() - 7 * JOUR) } });
}

export async function envoiQuotidienWhatsApp(maintenant = new Date(), { pauseMs } = {}) {
  const r = await lireReglageWhatsApp();
  if (!r.actif || !r.configure || !r.modele.nom) return { fait: false, raison: "inactive" };
  const hors = horsPlageEnvoi(maintenant, HEURE_ENVOI);
  if (hors) return { fait: false, raison: hors };
  const stops = await stopsRecents(maintenant);
  if (stops >= SEUIL_STOP) {
    await suspendre(`${stops} prospects ont répondu STOP en 7 jours : campagne WhatsApp suspendue pour protéger le numéro.`);
    return { fait: false, raison: "stops" };
  }
  // Quota du jour = messages RÉELLEMENT partis aujourd'hui (22/12/2026) : un
  // redémarrage en plein lot ne perd plus le reste de la journée — le passage
  // suivant (30 min, sous verrou) complète. Chaque fiche reste réservée avant
  // son envoi : jamais deux messages au même prospect.
  const deja = await PartnerCrm.countDocuments({ "campagne.whatsappAt": { $gte: debutJour(maintenant) } });
  const reste = r.parJour - deja;
  if (reste <= 0) return { fait: false, raison: "déjà fait aujourd'hui" };
  await CampagneReglage.updateOne({ _id: ID }, { $set: { "dernierPassage.date": maintenant } });
  const rapport = await envoyerLotWhatsApp({ taille: reste, ...(pauseMs !== undefined ? { pauseMs } : {}) });
  const total = await PartnerCrm.countDocuments({ "campagne.whatsappAt": { $gte: debutJour(maintenant) } });
  await CampagneReglage.updateOne({ _id: ID }, { $set: { "dernierPassage.presentations": total, "dernierPassage.echecs": rapport.echecs.length } });
  return { fait: true, envoyes: rapport.envoyes, echecs: rapport.echecs.length, suspendue: rapport.suspendue };
}

let _intervalle = null;
export function startCampagneWhatsAppScheduler() {
  if (_intervalle) return;
  const cycle = () => avecVerrou("campagneWhatsAppAuto", 30 * 60 * 1000, () => envoiQuotidienWhatsApp()).catch(nonBloquant("campagneWhatsAppAuto"));
  setTimeout(cycle, 12 * 60 * 1000);
  _intervalle = setInterval(cycle, 30 * 60 * 1000);
}

// ── État pour l'admin ───────────────────────────────────────────────────────
export async function etatWhatsApp() {
  const [reglage, prets, envoyes, stats] = await Promise.all([
    lireReglageWhatsApp(),
    destinatairesWhatsApp(),
    // Source sûre : la date d'envoi posée sur la fiche (le journal peut manquer un envoi).
    PartnerCrm.countDocuments({ "campagne.whatsappAt": { $ne: null } }),
    CommunicationLog.aggregate([
      { $match: { channel: "whatsapp", "context.campagne": "whatsapp" } },
      { $group: {
        _id: null,
        echecs: { $sum: { $cond: [{ $and: [{ $eq: ["$context.modele", TEMPLATE_LOG] }, { $eq: ["$status", "failed"] }] }, 1, 0] } },
        remis: { $sum: { $cond: [{ $and: [{ $eq: ["$context.modele", TEMPLATE_LOG] }, { $in: ["$status", ["delivered"]] }] }, 1, 0] } },
        lus: { $sum: { $cond: [{ $and: [{ $eq: ["$context.modele", TEMPLATE_LOG] }, { $ne: [{ $ifNull: ["$openedAt", null] }, null] }] }, 1, 0] } },
        reponses: { $sum: { $cond: [{ $eq: ["$template", "crm_whatsapp_reponse"] }, 1, 0] } },
        stops: { $sum: { $cond: [{ $eq: ["$template", "crm_whatsapp_stop"] }, 1, 0] } },
      } },
    ]),
  ]);
  const { _id, ...compte } = stats[0] || { _id: null, echecs: 0, remis: 0, lus: 0, reponses: 0, stops: 0 };
  const s = { envoyes, ...compte };
  return {
    ...reglage,
    parJourChoix: PAR_JOUR_WHATSAPP,
    prets: prets.length,
    pretsParMetier: Object.fromEntries(SECTEURS_CAMPAGNE.map((m) => [m, prets.filter((f) => f.secteur === m).length])),
    exemple: prets[0] ? { entreprise: prets[0].entreprise, ville: prets[0].ville || "" } : null,
    stats: s,
  };
}
