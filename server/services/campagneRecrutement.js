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
import { buildTrackedUrl } from "./communication/channels/EmailChannel.js";
import { escapeHtml } from "./communication/templates/shared/components.js";
import logger from "../utils/logger.js";
import { adressesSupprimees } from "../utils/suppressionEmail.js";
import CommunicationLog from "../models/CommunicationLog.js";
import CampagneReglage from "../models/CampagneReglage.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { runOnceMigration } from "../utils/runOnceMigration.js";
import { horsPlageEnvoi, HEURE_FIN_ENVOI } from "../utils/plageEnvoi.js";

// Prochaine action posée après la présentation : la relance part seule à J+5,
// ce n'est pas une tâche pour l'équipe (voir services/crmTaches.js).
export const ACTION_RELANCE_AUTO = "Relance e-mail si pas de réponse";

export const DELAI_RELANCE_JOURS = 5;
export const LOT_MAX = 50;
export const LOT_DEFAUT = 20;
const PAUSE_MS = 700; // Resend accepte 2 envois/s par défaut
const REPONDRE_A = "VIT AUTO <contact@vit-auto.com>";
const JOUR = 86400000;
const RANG_PRIORITE = { high: 0, medium: 1, low: 2 };

export const siteUrl = () => (process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");
export const apiUrl = () => (process.env.API_URL || process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");

// Un lien de désinscription pointant vers localhost dans un vrai e-mail serait
// inutilisable par le destinataire : on refuse d'envoyer plutôt que de le diffuser.
export function verifierUrlsPubliques() {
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

const MENTION_PROSPECT = "Vous recevez ce message à votre adresse professionnelle publique.";
export function enveloppe(corps, lienDesinscription, mention = MENTION_PROSPECT) {
  // Mise en page volontairement sobre : un message de prospection lisible comme
  // un e-mail personnel passe mieux les filtres qu'une lettre d'information.
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1e293b">
<div style="max-width:580px;margin:0 auto">${corps}
<p style="margin:28px 0 0;font-size:12px;color:#64748b;line-height:1.5">${mention}
Pour ne plus recevoir nos messages, répondez « STOP » ou <a href="${lienDesinscription}" style="color:#64748b">cliquez ici pour vous désinscrire</a>.
Conformément à la loi 09-08, vous disposez d'un droit d'accès, de rectification et d'opposition.</p>
</div></body></html>`;
}

const OFFRE = "inscription gratuite, Espace Pro offert pendant 12 mois, commission réduite, badge Fondateur et classement prioritaire dans votre ville";

// Textes validés par l'exploitant, par métier (secteur de la fiche CRM) :
// loueurs le 19/12/2026, pièces, chauffeurs, loisirs et vendeurs le 20/12/2026
// (Desktop/Prospection-VIT-AUTO/messages-recrutement-*.md). Un métier absent
// d'ici ne reçoit RIEN : un nouveau métier exige un texte validé.
// `n` = nom de l'entreprise, `v` = ville (déjà échappés pour le HTML).
export const MESSAGES_METIERS = {
  "Location de voitures": {
    sujet: (n, v) => `${n} : vos voitures visibles par les clients de ${v} sur VIT AUTO`,
    qui: (n, v) => `${n} fait partie des agences de location les mieux notées de ${v}`,
    plateforme: "VIT AUTO est une plateforme marocaine de mise en relation automobile : location, vente, pièces, chauffeurs et loisirs. Les clients y trouvent une agence près de chez eux et vous envoient leur demande directement.",
    avantages: [
      ["Une vitrine à votre nom", " (lien à partager sur WhatsApp et Instagram) avec vos véhicules, vos tarifs et vos conditions."],
      ["Des demandes de réservation reçues directement", ", avec une notification dans l'application, par e-mail et sur WhatsApp. Vous acceptez ou refusez."],
      ["Vos prix, votre caution, vos conditions", " : c'est vous qui décidez, sans plafond imposé."],
      ["Le badge « Identité vérifiée »", " une fois vos pièces contrôlées, pour rassurer les clients."],
    ],
    aide: "Si vous préférez, je peux vous appeler ou vous aider sur WhatsApp à mettre vos premiers véhicules en ligne.",
    ouvertureRelance: "Je reviens vers vous au sujet de VIT AUTO, au cas où mon premier message serait passé inaperçu.",
    bref: (n) => `En bref : une vitrine gratuite pour ${n}, des demandes de location reçues directement, et l'offre Partenaire Fondateur (commission réduite et Espace Pro offert 12 mois) jusqu'au 30 juin 2027.`,
    appui: (n, v) => `Les agences de ${v} qui s'inscrivent maintenant seront les premières visibles dans leur ville.`,
  },
  "Pièces détachées": {
    sujet: (n, v) => `${n} : vendez vos pièces aux automobilistes de ${v} sur VIT AUTO`,
    qui: (n, v) => `${n} fait partie des vendeurs de pièces auto les mieux notés de ${v}`,
    plateforme: "VIT AUTO est une plateforme marocaine qui réunit tout l'automobile : location, vente, chauffeurs, loisirs et pièces détachées. Les particuliers et les garages y cherchent une pièce précise et contactent directement le vendeur.",
    avantages: [
      ["Votre catalogue en ligne", ", pièce par pièce : référence, véhicules compatibles, état (neuf ou occasion), garantie et conditions de retour."],
      ["Des commandes et des demandes reçues directement", ", avec une notification dans l'application, par e-mail et sur WhatsApp."],
      ["Vos prix et vos conditions", " : c'est vous qui décidez."],
      ["Une commission uniquement sur les ventes conclues", ", calculée sur le prix des pièces seul, jamais sur la livraison."],
    ],
    aide: "Si vous préférez, je peux vous appeler ou vous aider sur WhatsApp à mettre vos premières pièces en ligne.",
    ouvertureRelance: "Je reviens vers vous au sujet de VIT AUTO, au cas où mon premier message serait passé inaperçu.",
    bref: (n, v) => `En bref : votre catalogue de pièces visible par les automobilistes et les garages de ${v}, des demandes reçues directement, et l'offre Partenaire Fondateur (commission réduite et Espace Pro offert 12 mois) jusqu'au 30 juin 2027.`,
    appui: null,
  },
  "Chauffeur privé": {
    sujet: (n, v) => `${n} : recevez des réservations de chauffeur à ${v} avec VIT AUTO`,
    qui: (n, v) => `${n} fait partie des services de chauffeur les mieux notés de ${v}`,
    plateforme: "VIT AUTO est une plateforme marocaine de mise en relation automobile. Les voyageurs et les particuliers y réservent un chauffeur pour un transfert, une journée ou un circuit.",
    avantages: [
      ["Un profil à votre nom", " avec vos véhicules, vos zones, vos tarifs et vos disponibilités."],
      ["Des demandes de réservation reçues directement", ", avec une notification dans l'application, par e-mail et sur WhatsApp. Vous acceptez ou refusez."],
      ["Le suivi du trajet", " pour rassurer le client, et le badge « Identité vérifiée » une fois votre dossier contrôlé (pièce d'identité, permis, CV)."],
      ["Une commission uniquement sur les courses réservées par la plateforme", "."],
    ],
    aide: "Si vous préférez, je peux vous appeler ou vous aider sur WhatsApp à compléter votre profil.",
    ouvertureRelance: "Je reviens vers vous au sujet de VIT AUTO.",
    bref: (n, v) => `En bref : un profil de chauffeur à votre nom à ${v}, des réservations reçues directement, et l'offre Partenaire Fondateur (commission réduite et Espace Pro offert 12 mois) jusqu'au 30 juin 2027.`,
    appui: null,
  },
  "Loisirs": {
    sujet: (n, v) => `${n} : faites réserver vos activités à ${v} sur VIT AUTO`,
    qui: (n, v) => `${n} fait partie des activités les mieux notées de ${v}`,
    plateforme: "VIT AUTO est une plateforme marocaine qui réunit location, vente, chauffeurs et loisirs motorisés. Les visiteurs y choisissent une activité et réservent un créneau directement auprès du prestataire.",
    avantages: [
      ["Une page à votre nom", " avec vos activités, vos photos, vos tarifs, ce qui est inclus et le niveau requis."],
      ["Vos horaires et vos créneaux", " : les clients réservent dans vos disponibilités, vous acceptez ou refusez."],
      ["Des réservations reçues directement", ", avec une notification dans l'application, par e-mail et sur WhatsApp."],
      ["Une commission uniquement sur les réservations conclues", " par la plateforme."],
    ],
    aide: "Si vous préférez, je peux vous appeler ou vous aider sur WhatsApp à mettre vos premières activités en ligne.",
    ouvertureRelance: "Je reviens vers vous au sujet de VIT AUTO.",
    bref: (n, v) => `En bref : vos activités réservables en ligne par les visiteurs de ${v}, dans vos horaires, et l'offre Partenaire Fondateur (commission réduite et Espace Pro offert 12 mois) jusqu'au 30 juin 2027.`,
    appui: null,
  },
  "Vente de véhicules": {
    sujet: (n, v) => `${n} : des acheteurs qualifiés pour vos véhicules à ${v}`,
    qui: (n, v) => `${n} fait partie des vendeurs automobiles les mieux notés de ${v}`,
    plateforme: "VIT AUTO est une plateforme marocaine de mise en relation automobile. Les acheteurs y comparent les véhicules et demandent un essai directement au vendeur.",
    avantages: [
      ["Vos véhicules en vitrine", " avec photos, historique, état technique et kilométrage, sur une page à votre nom."],
      ["Des demandes d'essai qualifiées", ", sur les créneaux que vous proposez, avec une notification dans l'application, par e-mail et sur WhatsApp."],
      ["Vous restez maître", " du véhicule, du prix et de la négociation : VIT AUTO n'encaisse rien à votre place."],
      ["Une commission uniquement si la vente est conclue", " avec un acheteur apporté par la plateforme."],
    ],
    aide: "Si vous préférez, je peux vous appeler ou vous aider sur WhatsApp à mettre vos premiers véhicules en ligne.",
    ouvertureRelance: "Je reviens vers vous au sujet de VIT AUTO.",
    bref: (n, v) => `En bref : vos véhicules vus par les acheteurs de ${v}, des demandes d'essai sur vos créneaux, une commission seulement si la vente est conclue, et l'offre Partenaire Fondateur jusqu'au 30 juin 2027.`,
    appui: null,
  },
};
export const SECTEURS_CAMPAGNE = Object.keys(MESSAGES_METIERS);

// ── Plusieurs campagnes (CRM lot 4, 20/12/2026) ─────────────────────────────
// La campagne « recrutement » garde ses textes validés ci-dessus, à l'octet
// près. Les campagnes créées dans l'admin (services/campagnesProspection.js)
// passent par le même moteur avec leur propre cible et leurs propres textes.
// Une fiche n'appartient qu'à UNE campagne : celle qui lui a écrit en premier
// (`campagne.code`) ; la relance ne part que de cette campagne-là.
export const ID_RECRUTEMENT = "recrutement";
export const RECRUTEMENT = {
  id: ID_RECRUTEMENT,
  nom: "campagne de recrutement",
  cible: () => ({ secteur: { $in: SECTEURS_CAMPAGNE } }),
  composer: (fiche, etape, options) => composerMessage(fiche, etape, options),
  delaiJours: DELAI_RELANCE_JOURS,
  avecRelance: true,
  template: (etape) => `crm_recrutement_${etape}`,
};
// Tous les e-mails de prospection, quelle que soit la campagne : rebonds et
// signalements « indésirable » valent pour toutes.
export const TEMPLATES_PROSPECTION = /^crm_(recrutement|prospection)_[12]$/; // pas les e-mails de test envoyés à l'admin
// Fiches de la campagne historique : posée avant le lot 4, `campagne.code` est absent.
export const DE_LA_CAMPAGNE = (id) => (id === ID_RECRUTEMENT ? { $in: [null, ID_RECRUTEMENT] } : id);

/**
 * Textes d'un métier au format modifiable de l'admin ({entreprise}, {ville},
 * {lien} ; **gras** ; lignes « - » en liste) : point de départ d'une nouvelle
 * campagne, sans retaper un texte déjà validé.
 */
export function modeleTextes(secteur) {
  const m = MESSAGES_METIERS[secteur];
  if (!m) return null;
  const E = "{entreprise}", V = "{ville}";
  const signature = "Bien cordialement,\nL'équipe VIT AUTO\ncontact@vit-auto.com · vit-auto.com";
  const corps1 = [
    "Bonjour,",
    `Je me permets de vous écrire car ${m.qui(E, V)}.`,
    m.plateforme,
    ["Ce que vous y gagnez :", ...m.avantages.map(([g, suite]) => `- **${g}**${suite}`)].join("\n"),
    `**Offre Partenaire Fondateur, valable jusqu'au 30 juin 2027 :** ${OFFRE}.`,
    "L'inscription prend environ 10 minutes : {lien}",
    m.aide,
    signature,
  ].join("\n\n");
  const corps2 = [
    "Bonjour,",
    m.ouvertureRelance,
    m.bref(E, V),
    ...(m.appui ? [m.appui(E, V)] : []),
    "👉 {lien}",
    "Vous pouvez aussi simplement me répondre avec le meilleur moment pour un appel de 5 minutes.",
    signature,
  ].join("\n\n");
  return { sujet1: m.sujet(E, V), corps1, sujet2: "Re : {entreprise} sur VIT AUTO", corps2 };
}

// Mesure des clics (21/12/2026) : aucun clic n'avait jamais été enregistré —
// le lien n'était ni balisé (UTM) ni redirigé. Le lien d'inscription porte
// désormais la campagne, le métier et l'étape ; dans le HTML il passe par la
// redirection de suivi (/api/comm/track/click, domaines VIT AUTO seulement),
// qui note le clic sur la ligne du journal d'envoi. Le texte affiché et la
// version texte ne changent pas.
const slug = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export function lienInscription(fiche, etape) {
  const q = new URLSearchParams({
    utm_source: "email",
    utm_medium: "prospection",
    utm_campaign: `recrutement-${slug(fiche.secteur) || "partenaires"}`,
    utm_content: `etape${etape}`,
  });
  return `${siteUrl()}/partenaires?${q}`;
}

/**
 * Sujet, HTML et texte du message `etape` (1 = présentation, 2 = relance) pour
 * une fiche, selon son métier. `trackingId` (celui du journal d'envoi) fait
 * passer le lien du HTML par la redirection de suivi des clics.
 */
export function composerMessage(fiche, etape, { trackingId } = {}) {
  const m = MESSAGES_METIERS[fiche.secteur] || MESSAGES_METIERS["Location de voitures"];
  const nom = fiche.entreprise;
  const ville = fiche.ville || "votre ville";
  const N = escapeHtml(nom);
  const V = escapeHtml(ville);
  // Version texte : lien simple (identique au modèle modifiable de l'admin) ;
  // le suivi (UTM + redirection) ne porte que sur le lien cliquable du HTML.
  const inscription = `${siteUrl()}/partenaires`;
  const balise = lienInscription(fiche, etape);
  const href = escapeHtml(trackingId ? buildTrackedUrl(balise, trackingId) : balise);
  const lien = `<a href="${href}" style="color:#d97706">${inscription.replace(/^https?:\/\//, "")}</a>`;
  const { page } = liensDesinscription(String(fiche._id));
  const signatureHtml = "Bien cordialement,<br/>L'équipe VIT AUTO<br/>contact@vit-auto.com · vit-auto.com";
  const signatureTexte = ["Bien cordialement,", "L'équipe VIT AUTO", "contact@vit-auto.com · vit-auto.com", ""];
  const pied = `Pour ne plus recevoir nos messages, répondez « STOP » ou rendez-vous sur : ${page}`;

  if (etape === 1) {
    const html = enveloppe(paragraphes([
      "Bonjour,",
      `Je me permets de vous écrire car ${m.qui(N, V)}.`,
      m.plateforme,
      "Ce que vous y gagnez :",
    ]) + `<ul style="margin:0 0 14px;padding-left:20px;line-height:1.55">
${m.avantages.map(([g, suite]) => `<li><strong>${g}</strong>${suite}</li>`).join("\n")}
</ul>` + paragraphes([
      `<strong>Offre Partenaire Fondateur, valable jusqu'au 30 juin 2027 :</strong> ${OFFRE}.`,
      `L'inscription prend environ 10 minutes : ${lien}`,
      m.aide,
      signatureHtml,
    ]), page);
    const texte = [
      "Bonjour,", "",
      `Je me permets de vous écrire car ${m.qui(nom, ville)}.`, "",
      m.plateforme, "",
      "Ce que vous y gagnez :",
      ...m.avantages.map(([g, suite]) => `- ${g}${suite}`), "",
      `Offre Partenaire Fondateur, valable jusqu'au 30 juin 2027 : ${OFFRE}.`, "",
      `L'inscription prend environ 10 minutes : ${inscription}`, "",
      m.aide, "",
      ...signatureTexte,
      pied,
    ].join("\n");
    return { sujet: m.sujet(nom, ville), html, texte };
  }

  const fermeture = "Vous pouvez aussi simplement me répondre avec le meilleur moment pour un appel de 5 minutes.";
  const html = enveloppe(paragraphes([
    "Bonjour,",
    m.ouvertureRelance,
    m.bref(N, V),
    ...(m.appui ? [m.appui(N, V)] : []),
    `👉 ${lien}`,
    fermeture,
    signatureHtml,
  ]), page);
  const texte = [
    "Bonjour,", "",
    m.ouvertureRelance, "",
    m.bref(nom, ville), "",
    ...(m.appui ? [m.appui(nom, ville), ""] : []),
    `👉 ${inscription}`, "",
    fermeture, "",
    ...signatureTexte,
    pied,
  ].join("\n");
  return { sujet: `Re : ${nom} sur VIT AUTO`, html, texte };
}

// ── Textes modifiables dans l'admin (campagnes du lot 4) ────────────────────
// Format volontairement simple pour un non-technicien : paragraphes séparés
// par une ligne vide, lignes commençant par « - » en liste, **gras**, et trois
// variables. Le pied de désinscription (loi 09-08) est toujours ajouté : il
// ne fait pas partie du texte modifiable.
export const VARIABLES_TEXTE = ["entreprise", "ville", "lien"];

/** Variables entre accolades que le moteur ne connaît pas (faute de frappe : {nom}, {Ville}…). */
export function variablesInconnues(texte, permises = VARIABLES_TEXTE) {
  const trouvees = [...String(texte || "").matchAll(/\{([^{}\n]{1,40})\}/g)].map((m) => m[1]);
  return [...new Set(trouvees.filter((v) => !permises.includes(v)))];
}

const STYLE_P = "margin:0 0 14px;line-height:1.55";
function blocsVersHtml(corps, enLigne) {
  return String(corps || "").replace(/\r\n?/g, "\n").trim().split(/\n[ \t]*\n/).map((bloc) => {
    const groupes = [];
    for (const ligne of bloc.split("\n")) {
      const puce = /^\s*-\s+/.test(ligne);
      const contenu = enLigne(puce ? ligne.replace(/^\s*-\s+/, "") : ligne.trim());
      const dernier = groupes.at(-1);
      if (dernier && dernier.puce === puce) dernier.lignes.push(contenu);
      else groupes.push({ puce, lignes: [contenu] });
    }
    return groupes.map((g) => (g.puce
      ? `<ul style="margin:0 0 14px;padding-left:20px;line-height:1.55">\n${g.lignes.map((l) => `<li>${l}</li>`).join("\n")}\n</ul>`
      : `<p style="${STYLE_P}">${g.lignes.join("<br/>")}</p>`)).join("");
  }).join("");
}

/**
 * Rend un texte écrit dans l'admin : `valeurs` remplace les variables
 * ({lien} devient un lien cliquable vers `lien`), le pied de désinscription
 * est ajouté. Sert aux campagnes partenaires et clients.
 */
export function rendreTexteLibre({ sujet, corps, valeurs, lien, pageDesinscription, mention }) {
  const lienHtml = `<a href="${lien}" style="color:#d97706">${lien.replace(/^https?:\/\//, "")}</a>`;
  const motif = new RegExp(`\\{(${[...Object.keys(valeurs), "lien"].join("|")})\\}`, "g");
  const remplir = (t, vals) => t.replace(motif, (_, v) => vals[v]);
  const html = enveloppe(blocsVersHtml(corps, (l) =>
    remplir(escapeHtml(l), { ...Object.fromEntries(Object.entries(valeurs).map(([k, v]) => [k, escapeHtml(v)])), lien: lienHtml })
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")), pageDesinscription, mention);
  const brut = (t) => remplir(String(t || ""), { ...valeurs, lien }).replace(/\*\*(.+?)\*\*/g, "$1");
  const texte = `${brut(corps).replace(/\r\n?/g, "\n").trim()}\n\nPour ne plus recevoir nos messages, répondez « STOP » ou rendez-vous sur : ${pageDesinscription}`;
  return { sujet: brut(sujet).replace(/\s+/g, " ").trim().slice(0, 200), html, texte };
}

/** Sujet, HTML et texte d'un message écrit dans l'admin, pour une fiche. */
export function composerPersonnalise(textes, fiche, etape) {
  return rendreTexteLibre({
    sujet: etape === 1 ? textes.sujet1 : textes.sujet2,
    corps: etape === 1 ? textes.corps1 : textes.corps2,
    valeurs: { entreprise: fiche.entreprise, ville: fiche.ville || "votre ville" },
    lien: `${siteUrl()}/partenaires`,
    pageDesinscription: liensDesinscription(String(fiche._id)).page,
  });
}

// ── Sélection des destinataires ─────────────────────────────────────────────
function filtreEtape(etape, maintenant = new Date(), camp = RECRUTEMENT) {
  const base = {
    contactEmail: { $nin: [null, ""] },
    "campagne.desinscritAt": null,
  };
  if (etape === 1) return { ...camp.cible(), ...base, statut: "LEAD", "campagne.envoi1At": null };
  // Relance : seulement si la fiche n'a pas bougé depuis l'e-mail (une réponse
  // ou un appel l'a fait passer « Intéressé », « Abandonné »…), et seulement
  // par la campagne qui a écrit la présentation. Une campagne créée dans
  // l'admin relance ses fiches même si sa cible a changé depuis.
  return {
    ...(camp.id === ID_RECRUTEMENT ? camp.cible() : {}),
    ...base,
    "campagne.code": DE_LA_CAMPAGNE(camp.id),
    statut: "CONTACTE",
    "campagne.envoi1At": { $ne: null, $lte: new Date(maintenant.getTime() - camp.delaiJours * JOUR) },
    "campagne.envoi2At": null,
    // A répondu par e-mail (23/12/2026), même par un refus : pas de relance.
    "campagne.emailReponseAt": null,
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
    CommunicationLog.distinct("to", { channel: "email", status: "bounced", template: TEMPLATES_PROSPECTION }),
  ]);
  return new Set([...lignes.map((l) => l.email), ...rebonds, ...rebondsCampagne.map((a) => String(a).toLowerCase())]);
}

/** Fiches à qui envoyer le message `etape`, les plus prometteuses d'abord. */
export async function destinataires(etape, { limite = Infinity, maintenant, campagne = RECRUTEMENT } = {}) {
  const [fiches, opposes] = await Promise.all([
    PartnerCrm.find(filtreEtape(etape, maintenant, campagne))
      .select("entreprise ville secteur contactEmail priority avisGoogle statut campagne")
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
    PartnerCrm.countDocuments({ "campagne.envoi1At": { $ne: null }, "campagne.code": DE_LA_CAMPAGNE(ID_RECRUTEMENT) }),
    PartnerCrm.countDocuments({ "campagne.envoi2At": { $ne: null }, "campagne.code": DE_LA_CAMPAGNE(ID_RECRUTEMENT) }),
    EmailOptOut.countDocuments({}),
  ]);
  // Prochaine relance attendue : utile quand aucune n'est encore due.
  const enAttente = await PartnerCrm.findOne({
    secteur: { $in: SECTEURS_CAMPAGNE }, statut: "CONTACTE", "campagne.envoi2At": null,
    "campagne.desinscritAt": null, "campagne.emailReponseAt": null, "campagne.envoi1At": { $ne: null }, "campagne.code": DE_LA_CAMPAGNE(ID_RECRUTEMENT),
  }).sort({ "campagne.envoi1At": 1 }).select("campagne.envoi1At").lean();
  const base = enAttente?.campagne?.envoi1At;
  const parMetier = Object.fromEntries(SECTEURS_CAMPAGNE.map((m) => [m, prets.filter((f) => f.secteur === m).length]));
  return {
    secteurs: SECTEURS_CAMPAGNE,
    pretsParMetier: parMetier,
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
export async function envoyerLot({ etape, taille = LOT_DEFAUT, adminId = null, pauseMs = PAUSE_MS, maintenant, campagne = RECRUTEMENT } = {}) {
  if (![1, 2].includes(etape)) throw Object.assign(new Error("Étape inconnue (1 ou 2)."), { status: 400 });
  if (etape === 2 && !campagne.avecRelance) throw Object.assign(new Error("Cette campagne n'a pas de relance."), { status: 400 });
  const n = Math.min(Math.max(parseInt(taille, 10) || LOT_DEFAUT, 1), LOT_MAX);
  verifierUrlsPubliques();

  const champ = etape === 1 ? "campagne.envoi1At" : "campagne.envoi2At";
  const candidats = await destinataires(etape, { limite: n, maintenant, campagne });
  const recrutement = campagne.id === ID_RECRUTEMENT;
  // La présentation marque la fiche du code de sa campagne (les fiches
  // contactées avant le lot 4 n'en ont pas : elles restent au recrutement).
  const marque = etape === 1 ? { "campagne.code": campagne.id } : {};
  const rapport = { etape, demandes: n, envoyes: 0, ecartes: 0, echecs: [] };

  for (const [i, c] of candidats.entries()) {
    const date = new Date();
    const fiche = await PartnerCrm.findOneAndUpdate(
      { _id: c._id, ...filtreEtape(etape, maintenant, campagne) },
      { $set: { [champ]: date, ...marque } },
      { returnDocument: "after" },
    ).lean();
    if (!fiche) { rapport.ecartes += 1; continue; } // déjà prise ou modifiée entre-temps

    // Identifiant du journal d'envoi fixé AVANT de composer : le lien suivi le porte.
    const trackingId = crypto.randomUUID();
    const { sujet, html, texte } = campagne.composer(fiche, etape, { trackingId });
    const { unClic } = liensDesinscription(String(fiche._id));
    const res = await sendViaEmail({
      to: fiche.contactEmail,
      subject: sujet,
      html,
      text: texte,
      template: campagne.template(etape),
      trackingId,
      replyTo: REPONDRE_A,
      headers: {
        "List-Unsubscribe": `<${unClic}>, <mailto:contact@vit-auto.com?subject=STOP>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      context: { crmId: String(fiche._id), campagne: campagne.id, metier: fiche.secteur, etape },
      tags: ["prospection"],
      priority: "low",
    });

    if (!res?.sent || res.supprime) {
      // Refus du fournisseur ou adresse en rebond : on rend la fiche à l'étape
      // précédente pour ne pas la croire contactée.
      await PartnerCrm.updateOne({ _id: fiche._id }, { $set: { [champ]: null, ...(marque["campagne.code"] ? { "campagne.code": null } : {}) } });
      rapport.echecs.push({ entreprise: fiche.entreprise, raison: res?.supprime ? "adresse en rebond" : (res?.error || "envoi refusé") });
    } else {
      const nom = recrutement ? campagne.nom : `campagne « ${campagne.nom} »`;
      const suivi = etape === 1
        ? {
          $set: {
            statut: "CONTACTE",
            lastContactDate: date, lastContactChannel: "email",
            nextFollowUpDate: new Date(date.getTime() + campagne.delaiJours * JOUR),
            // Sans relance prévue, la suite revient à l'équipe : un appel.
            prochaineAction: campagne.avecRelance ? ACTION_RELANCE_AUTO : "Appeler (pas de réponse à l'e-mail)",
            updatedAt: date,
          },
          $push: {
            statusHistory: { statut: "CONTACTE", changedAt: date, changedBy: adminId },
            echanges: { date, canal: "email", resume: `E-mail de présentation envoyé (${nom}).`, par: adminId },
          },
        }
        : {
          $set: {
            lastContactDate: date, lastContactChannel: "email",
            nextFollowUpDate: new Date(date.getTime() + 3 * JOUR),
            prochaineAction: "Appeler (pas de réponse aux e-mails)",
            updatedAt: date,
          },
          $push: { echanges: { date, canal: "email", resume: `E-mail de relance envoyé (${nom}).`, par: adminId } },
        };
      await PartnerCrm.updateOne({ _id: fiche._id }, suivi);
      rapport.envoyes += 1;
    }
    if (pauseMs && i < candidats.length - 1) await pause(pauseMs);
  }

  logger.info("[campagneRecrutement] lot envoyé", { campagne: campagne.id, etape, envoyes: rapport.envoyes, echecs: rapport.echecs.length });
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

  await appliquerDesinscription(fiche, {
    motif: "A demandé à ne plus être contacté (désinscription e-mail).",
    resume: "Le prospect s'est désinscrit des e-mails de prospection.",
  });
  return { deja: false };
}

/**
 * Désinscription d'une fiche : adresse ajoutée à la liste d'opposition, fiche
 * sortie du pipeline (plus d'appel ni de message), motif clair pour l'équipe.
 * Partagée par le lien de désinscription et le « STOP » écrit en réponse
 * (services/reponsesProspects.js, 23/12/2026).
 */
export async function appliquerDesinscription(fiche, { motif, resume }) {
  const date = new Date();
  if (fiche.contactEmail) {
    await EmailOptOut.updateOne(
      { email: fiche.contactEmail.toLowerCase() },
      { $setOnInsert: { email: fiche.contactEmail.toLowerCase(), source: "campagne", createdAt: date } },
      { upsert: true },
    );
  }
  const abandon = fiche.statut !== "ABANDONNE";
  await PartnerCrm.updateOne({ _id: fiche._id }, {
    $set: {
      "campagne.desinscritAt": date,
      ...(abandon ? { statut: "ABANDONNE", motifAbandon: motif } : {}),
      nextFollowUpDate: null, prochaineAction: "", updatedAt: date,
    },
    $push: {
      ...(abandon ? { statusHistory: { statut: "ABANDONNE", changedAt: date, changedBy: null } } : {}),
      echanges: { date, canal: "email", resume, par: null },
    },
  });
}

// ── Envoi automatique quotidien (20/12/2026) ────────────────────────────────
// Demande de l'exploitant : « automatise 20 envois par jour ». Chaque jour du
// lundi au samedi, à partir de 10 h (heure du Maroc = UTC), une seule fois :
// d'abord les relances dues, puis des présentations jusqu'au quota. Mêmes
// garde-fous que l'envoi manuel (réservation par fiche, désinscrits et
// rebonds écartés). Pause automatique au 2e signalement « indésirable » sur
// 7 jours : continuer abîmerait la réputation d'envoi de tout le site.
const ID_REGLAGE = ID_RECRUTEMENT;
export const SEUIL_PLAINTES = 2;
// Volume quotidien : 40 depuis le 20/12/2026 (décision de l'exploitant),
// réglable de 10 à 50 dans le panneau Campagne.
export const PAR_JOUR_DEFAUT = 40;
export const PAR_JOUR_CHOIX = [10, 20, 30, 40, 50];

export async function lireReglage() {
  const r = await CampagneReglage.findById(ID_REGLAGE).lean();
  return {
    actif: r?.actif ?? true,
    parJour: r?.parJour ?? PAR_JOUR_DEFAUT,
    heure: r?.heure ?? 10,
    heureFin: HEURE_FIN_ENVOI,
    motifPause: r?.motifPause || "",
    dernierPassage: r?.dernierPassage?.date ? r.dernierPassage : null,
  };
}

export async function changerEnvoiAuto({ actif, parJour, adminId = null }) {
  const $set = { updatedBy: adminId, updatedAt: new Date() };
  if (typeof actif === "boolean") Object.assign($set, { actif, motifPause: "" });
  if (PAR_JOUR_CHOIX.includes(parJour)) $set.parJour = parJour;
  await CampagneReglage.updateOne({ _id: ID_REGLAGE }, { $set }, { upsert: true });
  return lireReglage();
}

/** Signalements « indésirable » sur 7 jours, toutes campagnes de prospection confondues. */
export function plaintesRecentes(maintenant = new Date()) {
  return CommunicationLog.countDocuments({
    template: TEMPLATES_PROSPECTION, status: "complained",
    createdAt: { $gte: new Date(maintenant.getTime() - 7 * JOUR) },
  });
}

export const debutJour = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// E-mails de la campagne de recrutement partis depuis minuit (UTC = Maroc).
// Les fiches contactées avant le lot 4 n'ont pas de code : recrutement.
async function envoisDuJour(maintenant) {
  const depuis = debutJour(maintenant);
  const code = { $or: [{ "campagne.code": ID_RECRUTEMENT }, { "campagne.code": null }] };
  const [presentations, relances] = await Promise.all([
    PartnerCrm.countDocuments({ ...code, "campagne.envoi1At": { $gte: depuis } }),
    PartnerCrm.countDocuments({ ...code, "campagne.envoi2At": { $gte: depuis } }),
  ]);
  return { presentations, relances };
}

export async function envoiQuotidien(maintenant = new Date(), { pauseMs } = {}) {
  const reglage = await lireReglage();
  if (!reglage.actif) return { fait: false, raison: "en pause" };
  const hors = horsPlageEnvoi(maintenant, reglage.heure);
  if (hors) return { fait: false, raison: hors };

  const plaintes = await plaintesRecentes(maintenant);
  if (plaintes >= SEUIL_PLAINTES) {
    const motif = `${plaintes} destinataires ont signalé nos e-mails comme indésirables en 7 jours : envoi automatique suspendu.`;
    await CampagneReglage.updateOne({ _id: ID_REGLAGE }, { $set: { actif: false, motifPause: motif, updatedAt: maintenant } }, { upsert: true });
    logger.warn("[campagneRecrutement] envoi automatique suspendu", { plaintes });
    return { fait: false, raison: "plaintes", plaintes };
  }

  // Quota du jour = e-mails RÉELLEMENT partis aujourd'hui (22/12/2026). Avant,
  // le passage était marqué « fait » avant d'envoyer : un redémarrage du
  // serveur en plein lot (14 envois sur 40 le 22/12) perdait le reste de la
  // journée. Désormais chaque passage (toutes les 30 min, sous verrou)
  // complète jusqu'au quota ; une fiche reste réservée avant son envoi, donc
  // jamais contactée deux fois pour la même étape.
  const deja = await envoisDuJour(maintenant);
  const reste = reglage.parJour - deja.relances - deja.presentations;
  if (reste <= 0) return { fait: false, raison: "déjà fait aujourd'hui" };
  await CampagneReglage.updateOne({ _id: ID_REGLAGE }, { $set: { "dernierPassage.date": maintenant } }, { upsert: true });

  const options = { maintenant, ...(pauseMs !== undefined ? { pauseMs } : {}) };
  const relance = await envoyerLot({ etape: 2, taille: reste, ...options });
  const resteP = reste - relance.envoyes;
  const presentation = resteP > 0 ? await envoyerLot({ etape: 1, taille: resteP, ...options }) : { envoyes: 0, echecs: [] };
  const total = await envoisDuJour(maintenant);
  const bilan = { relances: relance.envoyes, presentations: presentation.envoyes, echecs: relance.echecs.length + presentation.echecs.length };
  await CampagneReglage.updateOne({ _id: ID_REGLAGE }, { $set: { "dernierPassage.relances": total.relances, "dernierPassage.presentations": total.presentations, "dernierPassage.echecs": bilan.echecs } });
  logger.info("[campagneRecrutement] envoi automatique du jour", bilan);
  return { fait: true, ...bilan };
}

let _intervalle = null;
export function startCampagneAutoScheduler() {
  if (_intervalle) return;
  // Passage de 20 à 40 envois par jour (20/12/2026) : un réglage déjà
  // enregistré à 20 suit la décision ; un autre choix fait depuis l'admin est gardé.
  runOnceMigration("campagne-recrutement-40-par-jour-2026-12-20", () =>
    CampagneReglage.updateOne({ _id: ID_REGLAGE, parJour: 20 }, { $set: { parJour: PAR_JOUR_DEFAUT } }),
  ).catch(nonBloquant("campagneRecrutement40"));
  const cycle = () => avecVerrou("campagneRecrutementAuto", 30 * 60 * 1000, () => envoiQuotidien()).catch(nonBloquant("campagneRecrutementAuto"));
  setTimeout(cycle, 6 * 60 * 1000);
  _intervalle = setInterval(cycle, 30 * 60 * 1000);
}
