// ── Campagne e-mail de recrutement des partenaires (19/12/2026) ─────────────
//
// Deux messages validés par l'exploitant (Desktop/Prospection-VIT-AUTO/
// messages-recrutement-loueurs.md) : une présentation, puis UNE relance cinq
// jours plus tard si le prospect n'a ni répondu ni avancé dans le pipeline.
//
// Rien ne part tout seul : chaque lot est déclenché depuis l'admin (CRM
// Partenaires → Campagne e-mail), par petits paquets espacés, pour ménager la
// réputation du domaine expéditeur. Chaque message porte un lien de
// désinscription (loi 09-08, droit d'opposition) et l'en-tête List-Unsubscribe
// (désinscription en un clic, exigée par Gmail et Yahoo pour les envois groupés).
import crypto from "node:crypto";
import PartnerCrm from "../models/PartnerCrm.js";
import EmailOptOut from "../models/EmailOptOut.js";
import { sendViaEmail } from "./communication/CommunicationService.js";
import { escapeHtml } from "./communication/templates/shared/components.js";
import logger from "../utils/logger.js";
import { adressesSupprimees } from "../utils/suppressionEmail.js";
import CommunicationLog from "../models/CommunicationLog.js";
import CampagneReglage from "../models/CampagneReglage.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";

// Les textes validés parlent aux loueurs : la campagne ne vise qu'eux tant que
// les messages des autres métiers n'ont pas été rédigés et validés.
export const SECTEUR_CAMPAGNE = "Location de voitures";
export const DELAI_RELANCE_JOURS = 5;
export const LOT_MAX = 50;
export const LOT_DEFAUT = 20;
const PAUSE_MS = 700; // Resend accepte 2 envois/s par défaut
const REPONDRE_A = "VIT AUTO <contact@vit-auto.com>";
const JOUR = 86400000;
const RANG_PRIORITE = { high: 0, medium: 1, low: 2 };

const siteUrl = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");
const apiUrl = () => (process.env.API_URL || process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");

// Un lien de désinscription pointant vers localhost dans un vrai e-mail serait
// inutilisable par le destinataire : on refuse d'envoyer plutôt que de le diffuser.
function verifierUrlsPubliques() {
  if (process.env.NODE_ENV !== "production") return;
  if ([siteUrl(), apiUrl()].some((u) => /localhost|127\.0\.0\.1/.test(u))) {
    throw Object.assign(new Error("APP_URL / API_URL pointent vers une adresse locale : envoi refusé."), { status: 500 });
  }
}

// ── Lien de désinscription signé (pas de jeton stocké) ─────────────────────
export function jetonDesinscription(id) {
  const secret = process.env.JWT_SECRET || "vit-auto-dev";
  return crypto.createHmac("sha256", secret).update(`desinscription:${id}`).digest("hex").slice(0, 32);
}

export function jetonValide(id, jeton) {
  const attendu = Buffer.from(jetonDesinscription(id));
  const recu = Buffer.from(String(jeton || ""));
  return recu.length === attendu.length && crypto.timingSafeEqual(recu, attendu);
}

function liensDesinscription(id) {
  const q = `id=${id}&t=${jetonDesinscription(id)}`;
  return {
    page: `${siteUrl()}/desinscription?${q}`,
    unClic: `${apiUrl()}/api/partner-crm/desinscription?${q}`,
  };
}

// ── Messages ────────────────────────────────────────────────────────────────
function paragraphes(lignes) {
  return lignes.map((l) => `<p style="margin:0 0 14px;line-height:1.55">${l}</p>`).join("");
}

function enveloppe(corps, lienDesinscription) {
  // Mise en page volontairement sobre : un message de prospection lisible comme
  // un e-mail personnel passe mieux les filtres qu'une lettre d'information.
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1e293b">
<div style="max-width:580px;margin:0 auto">${corps}
<p style="margin:28px 0 0;font-size:12px;color:#64748b;line-height:1.5">Vous recevez ce message à votre adresse professionnelle publique.
Pour ne plus recevoir nos messages, répondez « STOP » ou <a href="${lienDesinscription}" style="color:#64748b">cliquez ici pour vous désinscrire</a>.
Conformément à la loi 09-08, vous disposez d'un droit d'accès, de rectification et d'opposition.</p>
</div></body></html>`;
}

const OFFRE = "inscription gratuite, Espace Pro offert pendant 12 mois, commission réduite, badge Fondateur et classement prioritaire dans votre ville";

/** Sujet, HTML et texte du message `etape` (1 = présentation, 2 = relance) pour une fiche. */
export function composerMessage(fiche, etape) {
  const agence = fiche.entreprise;
  const ville = fiche.ville || "votre ville";
  const A = escapeHtml(agence);
  const V = escapeHtml(ville);
  const inscription = `${siteUrl()}/partenaires`;
  const { page } = liensDesinscription(String(fiche._id));
  const signature = ["Bien cordialement,<br/>L'équipe VIT AUTO<br/>contact@vit-auto.com · vit-auto.com"];

  if (etape === 1) {
    const sujet = `${agence} : vos voitures visibles par les clients de ${ville} sur VIT AUTO`;
    const html = enveloppe(paragraphes([
      "Bonjour,",
      `Je me permets de vous écrire car ${A} fait partie des agences de location les mieux notées de ${V}.`,
      "VIT AUTO est une plateforme marocaine de mise en relation automobile : location, vente, pièces, chauffeurs et loisirs. Les clients y trouvent une agence près de chez eux et vous envoient leur demande directement.",
      "Ce que vous y gagnez :",
    ]) + `<ul style="margin:0 0 14px;padding-left:20px;line-height:1.55">
<li><strong>Une vitrine à votre nom</strong> (lien à partager sur WhatsApp et Instagram) avec vos véhicules, vos tarifs et vos conditions.</li>
<li><strong>Des demandes de réservation reçues directement</strong>, avec une notification dans l'application, par e-mail et sur WhatsApp. Vous acceptez ou refusez.</li>
<li><strong>Vos prix, votre caution, vos conditions</strong> : c'est vous qui décidez, sans plafond imposé.</li>
<li><strong>Le badge « Identité vérifiée »</strong> une fois vos pièces contrôlées, pour rassurer les clients.</li>
</ul>` + paragraphes([
      `<strong>Offre Partenaire Fondateur, valable jusqu'au 30 juin 2027 :</strong> ${OFFRE}.`,
      `L'inscription prend environ 10 minutes : <a href="${inscription}" style="color:#d97706">${inscription.replace(/^https?:\/\//, "")}</a>`,
      "Si vous préférez, je peux vous appeler ou vous aider sur WhatsApp à mettre vos premiers véhicules en ligne.",
      ...signature,
    ]), page);
    const texte = [
      "Bonjour,", "",
      `Je me permets de vous écrire car ${agence} fait partie des agences de location les mieux notées de ${ville}.`, "",
      "VIT AUTO est une plateforme marocaine de mise en relation automobile : location, vente, pièces, chauffeurs et loisirs. Les clients y trouvent une agence près de chez eux et vous envoient leur demande directement.", "",
      "Ce que vous y gagnez :",
      "- Une vitrine à votre nom (lien à partager sur WhatsApp et Instagram) avec vos véhicules, vos tarifs et vos conditions.",
      "- Des demandes de réservation reçues directement, avec une notification dans l'application, par e-mail et sur WhatsApp. Vous acceptez ou refusez.",
      "- Vos prix, votre caution, vos conditions : c'est vous qui décidez, sans plafond imposé.",
      "- Le badge « Identité vérifiée » une fois vos pièces contrôlées, pour rassurer les clients.", "",
      `Offre Partenaire Fondateur, valable jusqu'au 30 juin 2027 : ${OFFRE}.`, "",
      `L'inscription prend environ 10 minutes : ${inscription}`, "",
      "Si vous préférez, je peux vous appeler ou vous aider sur WhatsApp à mettre vos premiers véhicules en ligne.", "",
      "Bien cordialement,", "L'équipe VIT AUTO", "contact@vit-auto.com · vit-auto.com", "",
      `Pour ne plus recevoir nos messages, répondez « STOP » ou rendez-vous sur : ${page}`,
    ].join("\n");
    return { sujet, html, texte };
  }

  const sujet = `Re : ${agence} sur VIT AUTO`;
  const html = enveloppe(paragraphes([
    "Bonjour,",
    "Je reviens vers vous au sujet de VIT AUTO, au cas où mon premier message serait passé inaperçu.",
    `En bref : une vitrine gratuite pour ${A}, des demandes de location reçues directement, et l'offre Partenaire Fondateur (commission réduite et Espace Pro offert 12 mois) jusqu'au 30 juin 2027.`,
    `Les agences de ${V} qui s'inscrivent maintenant seront les premières visibles dans leur ville.`,
    `👉 <a href="${inscription}" style="color:#d97706">${inscription.replace(/^https?:\/\//, "")}</a>`,
    "Vous pouvez aussi simplement me répondre avec le meilleur moment pour un appel de 5 minutes.",
    ...signature,
  ]), page);
  const texte = [
    "Bonjour,", "",
    "Je reviens vers vous au sujet de VIT AUTO, au cas où mon premier message serait passé inaperçu.", "",
    `En bref : une vitrine gratuite pour ${agence}, des demandes de location reçues directement, et l'offre Partenaire Fondateur (commission réduite et Espace Pro offert 12 mois) jusqu'au 30 juin 2027.`, "",
    `Les agences de ${ville} qui s'inscrivent maintenant seront les premières visibles dans leur ville.`, "",
    `👉 ${inscription}`, "",
    "Vous pouvez aussi simplement me répondre avec le meilleur moment pour un appel de 5 minutes.", "",
    "Bien cordialement,", "L'équipe VIT AUTO", "contact@vit-auto.com · vit-auto.com", "",
    `Pour ne plus recevoir nos messages, répondez « STOP » ou rendez-vous sur : ${page}`,
  ].join("\n");
  return { sujet, html, texte };
}

// ── Sélection des destinataires ─────────────────────────────────────────────
function filtreEtape(etape, maintenant = new Date()) {
  const base = {
    secteur: SECTEUR_CAMPAGNE,
    contactEmail: { $nin: [null, ""] },
    "campagne.desinscritAt": null,
  };
  if (etape === 1) return { ...base, statut: "LEAD", "campagne.envoi1At": null };
  // Relance : seulement si la fiche n'a pas bougé depuis l'e-mail (une réponse
  // ou un appel l'a fait passer « Intéressé », « Abandonné »…).
  return {
    ...base,
    statut: "CONTACTE",
    "campagne.envoi1At": { $ne: null, $lte: new Date(maintenant.getTime() - DELAI_RELANCE_JOURS * JOUR) },
    "campagne.envoi2At": null,
  };
}

// Désinscrits, adresses en rebond répété (liste générale), et toute adresse
// qu'un e-mail de CETTE campagne a vu rebondir une seule fois (20/12/2026 : 1
// rebond définitif sur le premier lot de 20 — la liste générale attend deux
// rebonds, la relance serait donc partie vers une boîte inexistante).
async function adressesExclues() {
  const [lignes, rebonds, rebondsCampagne] = await Promise.all([
    EmailOptOut.find({}).select("email").lean(),
    adressesSupprimees(),
    CommunicationLog.distinct("to", { channel: "email", status: "bounced", template: /^crm_recrutement_/ }),
  ]);
  return new Set([...lignes.map((l) => l.email), ...rebonds, ...rebondsCampagne.map((a) => String(a).toLowerCase())]);
}

/** Fiches à qui envoyer le message `etape`, les plus prometteuses d'abord. */
export async function destinataires(etape, { limite = Infinity, maintenant } = {}) {
  const [fiches, opposes] = await Promise.all([
    PartnerCrm.find(filtreEtape(etape, maintenant))
      .select("entreprise ville contactEmail priority avisGoogle statut campagne")
      .sort({ avisGoogle: -1, createdAt: 1 })
      .limit(5000)
      .lean(),
    adressesExclues(),
  ]);
  return fiches
    .filter((f) => !opposes.has(String(f.contactEmail).toLowerCase()))
    .sort((a, b) => (RANG_PRIORITE[a.priority] ?? 1) - (RANG_PRIORITE[b.priority] ?? 1))
    .slice(0, limite);
}

/** Compteurs affichés en tête du panneau Campagne. */
export async function etatCampagne({ maintenant } = {}) {
  const [prets, relances, envoyes1, envoyes2, desinscrits] = await Promise.all([
    destinataires(1, { maintenant }),
    destinataires(2, { maintenant }),
    PartnerCrm.countDocuments({ "campagne.envoi1At": { $ne: null } }),
    PartnerCrm.countDocuments({ "campagne.envoi2At": { $ne: null } }),
    EmailOptOut.countDocuments({}),
  ]);
  // Prochaine relance attendue : utile quand aucune n'est encore due.
  const enAttente = await PartnerCrm.findOne({
    secteur: SECTEUR_CAMPAGNE, statut: "CONTACTE", "campagne.envoi2At": null,
    "campagne.desinscritAt": null, "campagne.envoi1At": { $ne: null },
  }).sort({ "campagne.envoi1At": 1 }).select("campagne.envoi1At").lean();
  const base = enAttente?.campagne?.envoi1At;
  return {
    secteur: SECTEUR_CAMPAGNE,
    pretsEnvoi1: prets.length,
    relancesDues: relances.length,
    envoyes1, envoyes2, desinscrits,
    prochaineRelance: !relances.length && base ? new Date(new Date(base).getTime() + DELAI_RELANCE_JOURS * JOUR) : null,
    lotMax: LOT_MAX,
    auto: await lireReglage(),
  };
}

/** Aperçu du message `etape` pour le premier destinataire (rien n'est envoyé). */
export async function apercu(etape) {
  const [fiche] = await destinataires(etape, { limite: 1 });
  if (!fiche) return null;
  const { sujet, texte } = composerMessage(fiche, etape);
  return { destinataire: fiche.contactEmail, entreprise: fiche.entreprise, sujet, texte };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Envoie un lot du message `etape`. Chaque fiche est RÉSERVÉE avant l'envoi
 * (date posée de façon atomique) : deux administrateurs qui cliquent en même
 * temps ne peuvent pas écrire deux fois à la même agence. Un envoi refusé par
 * le fournisseur libère la réservation pour un prochain lot.
 */
export async function envoyerLot({ etape, taille = LOT_DEFAUT, adminId = null, pauseMs = PAUSE_MS, maintenant } = {}) {
  if (![1, 2].includes(etape)) throw Object.assign(new Error("Étape inconnue (1 ou 2)."), { status: 400 });
  const n = Math.min(Math.max(parseInt(taille, 10) || LOT_DEFAUT, 1), LOT_MAX);
  verifierUrlsPubliques();

  const champ = etape === 1 ? "campagne.envoi1At" : "campagne.envoi2At";
  const candidats = await destinataires(etape, { limite: n, maintenant });
  const rapport = { etape, demandes: n, envoyes: 0, ecartes: 0, echecs: [] };

  for (const [i, c] of candidats.entries()) {
    const date = new Date();
    const fiche = await PartnerCrm.findOneAndUpdate(
      { _id: c._id, ...filtreEtape(etape, maintenant) },
      { $set: { [champ]: date } },
      { new: true },
    ).lean();
    if (!fiche) { rapport.ecartes += 1; continue; } // déjà prise ou modifiée entre-temps

    const { sujet, html, texte } = composerMessage(fiche, etape);
    const { unClic } = liensDesinscription(String(fiche._id));
    const res = await sendViaEmail({
      to: fiche.contactEmail,
      subject: sujet,
      html,
      text: texte,
      template: `crm_recrutement_${etape}`,
      replyTo: REPONDRE_A,
      headers: {
        "List-Unsubscribe": `<${unClic}>, <mailto:contact@vit-auto.com?subject=STOP>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      context: { crmId: String(fiche._id), campagne: "recrutement", etape },
      tags: ["prospection"],
      priority: "low",
    });

    if (!res?.sent || res.supprime) {
      // Refus du fournisseur ou adresse en rebond : on rend la fiche à l'étape
      // précédente pour ne pas la croire contactée.
      await PartnerCrm.updateOne({ _id: fiche._id }, { $set: { [champ]: null } });
      rapport.echecs.push({ entreprise: fiche.entreprise, raison: res?.supprime ? "adresse en rebond" : (res?.error || "envoi refusé") });
    } else {
      const suivi = etape === 1
        ? {
          $set: {
            statut: "CONTACTE",
            lastContactDate: date, lastContactChannel: "email",
            nextFollowUpDate: new Date(date.getTime() + DELAI_RELANCE_JOURS * JOUR),
            prochaineAction: "Relance e-mail si pas de réponse",
            updatedAt: date,
          },
          $push: {
            statusHistory: { statut: "CONTACTE", changedAt: date, changedBy: adminId },
            echanges: { date, canal: "email", resume: "E-mail de présentation envoyé (campagne de recrutement).", par: adminId },
          },
        }
        : {
          $set: {
            lastContactDate: date, lastContactChannel: "email",
            nextFollowUpDate: new Date(date.getTime() + 3 * JOUR),
            prochaineAction: "Appeler (pas de réponse aux e-mails)",
            updatedAt: date,
          },
          $push: { echanges: { date, canal: "email", resume: "E-mail de relance envoyé (campagne de recrutement).", par: adminId } },
        };
      await PartnerCrm.updateOne({ _id: fiche._id }, suivi);
      rapport.envoyes += 1;
    }
    if (pauseMs && i < candidats.length - 1) await pause(pauseMs);
  }

  logger.info("[campagneRecrutement] lot envoyé", { etape, envoyes: rapport.envoyes, echecs: rapport.echecs.length });
  return rapport;
}

/** Désinscription demandée par le prospect (page du site ou clic dans la messagerie). */
export async function desinscrire(id, jeton) {
  if (!id || !/^[a-f0-9]{24}$/i.test(String(id)) || !jetonValide(id, jeton)) {
    throw Object.assign(new Error("Lien de désinscription invalide."), { status: 400 });
  }
  const fiche = await PartnerCrm.findById(id).select("contactEmail campagne statut").lean();
  if (!fiche) throw Object.assign(new Error("Lien de désinscription invalide."), { status: 400 });
  if (fiche.campagne?.desinscritAt) return { deja: true };

  const date = new Date();
  if (fiche.contactEmail) {
    await EmailOptOut.updateOne(
      { email: fiche.contactEmail.toLowerCase() },
      { $setOnInsert: { email: fiche.contactEmail.toLowerCase(), source: "campagne", createdAt: date } },
      { upsert: true },
    );
  }
  // Opposition à la prospection : la fiche sort du pipeline (plus d'appel ni de
  // message), avec un motif clair pour l'équipe.
  const abandon = fiche.statut !== "ABANDONNE";
  await PartnerCrm.updateOne({ _id: id }, {
    $set: {
      "campagne.desinscritAt": date,
      ...(abandon ? { statut: "ABANDONNE", motifAbandon: "A demandé à ne plus être contacté (désinscription e-mail)." } : {}),
      nextFollowUpDate: null, prochaineAction: "", updatedAt: date,
    },
    $push: {
      ...(abandon ? { statusHistory: { statut: "ABANDONNE", changedAt: date, changedBy: null } } : {}),
      echanges: { date, canal: "email", resume: "Le prospect s'est désinscrit des e-mails de prospection.", par: null },
    },
  });
  return { deja: false };
}

// ── Envoi automatique quotidien (20/12/2026) ────────────────────────────────
// Demande de l'exploitant : « automatise 20 envois par jour ». Chaque jour du
// lundi au samedi, à partir de 10 h (heure du Maroc = UTC), une seule fois :
// d'abord les relances dues, puis des présentations jusqu'au quota. Mêmes
// garde-fous que l'envoi manuel (réservation par fiche, désinscrits et
// rebonds écartés). Pause automatique au 2e signalement « indésirable » sur
// 7 jours : continuer abîmerait la réputation d'envoi de tout le site.
const ID_REGLAGE = "recrutement";
const SEUIL_PLAINTES = 2;

export async function lireReglage() {
  const r = await CampagneReglage.findById(ID_REGLAGE).lean();
  return {
    actif: r?.actif ?? true,
    parJour: r?.parJour ?? 20,
    heure: r?.heure ?? 10,
    motifPause: r?.motifPause || "",
    dernierPassage: r?.dernierPassage?.date ? r.dernierPassage : null,
  };
}

export async function changerEnvoiAuto({ actif, adminId = null }) {
  await CampagneReglage.updateOne(
    { _id: ID_REGLAGE },
    { $set: { actif: !!actif, motifPause: "", updatedBy: adminId, updatedAt: new Date() } },
    { upsert: true },
  );
  return lireReglage();
}

const debutJour = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export async function envoiQuotidien(maintenant = new Date(), { pauseMs } = {}) {
  const reglage = await lireReglage();
  if (!reglage.actif) return { fait: false, raison: "en pause" };
  if (maintenant.getUTCDay() === 0) return { fait: false, raison: "dimanche" };
  if (maintenant.getUTCHours() < reglage.heure) return { fait: false, raison: "trop tôt" };

  const plaintes = await CommunicationLog.countDocuments({
    template: /^crm_recrutement_/, status: "complained",
    createdAt: { $gte: new Date(maintenant.getTime() - 7 * JOUR) },
  });
  if (plaintes >= SEUIL_PLAINTES) {
    const motif = `${plaintes} destinataires ont signalé nos e-mails comme indésirables en 7 jours : envoi automatique suspendu.`;
    await CampagneReglage.updateOne({ _id: ID_REGLAGE }, { $set: { actif: false, motifPause: motif, updatedAt: maintenant } }, { upsert: true });
    logger.warn("[campagneRecrutement] envoi automatique suspendu", { plaintes });
    return { fait: false, raison: "plaintes", plaintes };
  }

  // Une seule fois par jour : la date du passage est posée AVANT l'envoi, de
  // façon atomique. Un redémarrage ou une 2e instance ne renverra rien.
  try {
    const pris = await CampagneReglage.findOneAndUpdate(
      { _id: ID_REGLAGE, $or: [{ "dernierPassage.date": null }, { "dernierPassage.date": { $lt: debutJour(maintenant) } }] },
      { $set: { "dernierPassage.date": maintenant, "dernierPassage.relances": 0, "dernierPassage.presentations": 0, "dernierPassage.echecs": 0 } },
      { upsert: true, new: true },
    );
    if (!pris) return { fait: false, raison: "déjà fait aujourd'hui" };
  } catch (err) {
    if (err?.code === 11000) return { fait: false, raison: "déjà fait aujourd'hui" };
    throw err;
  }

  const options = { maintenant, ...(pauseMs !== undefined ? { pauseMs } : {}) };
  const relance = await envoyerLot({ etape: 2, taille: reglage.parJour, ...options });
  const reste = reglage.parJour - relance.envoyes;
  const presentation = reste > 0 ? await envoyerLot({ etape: 1, taille: reste, ...options }) : { envoyes: 0, echecs: [] };
  const bilan = { relances: relance.envoyes, presentations: presentation.envoyes, echecs: relance.echecs.length + presentation.echecs.length };
  await CampagneReglage.updateOne({ _id: ID_REGLAGE }, { $set: { "dernierPassage.relances": bilan.relances, "dernierPassage.presentations": bilan.presentations, "dernierPassage.echecs": bilan.echecs } });
  logger.info("[campagneRecrutement] envoi automatique du jour", bilan);
  return { fait: true, ...bilan };
}

let _intervalle = null;
export function startCampagneAutoScheduler() {
  if (_intervalle) return;
  const cycle = () => avecVerrou("campagneRecrutementAuto", 30 * 60 * 1000, () => envoiQuotidien()).catch(nonBloquant("campagneRecrutementAuto"));
  setTimeout(cycle, 6 * 60 * 1000);
  _intervalle = setInterval(cycle, 30 * 60 * 1000);
}
