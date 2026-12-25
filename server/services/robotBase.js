/**
 * VIT AUTO — Réponses gratuites du robot WhatsApp (25/12/2026)
 *
 * Demande de l'exploitant : l'API Claude est facturée à part (crédits
 * prépayés) ; on la combine avec l'option A. Le robot répond donc D'ABORD avec
 * la base de l'assistant du site (mêmes réponses officielles, 5 langues,
 * aucun coût), et n'appelle Claude que pour ce que la base ne couvre pas.
 *
 * La base est une copie exacte des fichiers du site (voir
 * scripts/copierAssistantServeur.mjs et le test assistantSiteMiroir).
 */
import { INTENTIONS, LIBELLES } from "./assistantSite/connaissances.js";
import { analyser, normaliser, score, texte } from "./assistantSite/moteur.js";

const SITE = "https://vit-auto.com";
const L = (fr, en, ar, es, zh) => ({ fr, en, ar, es, zh });

export const ATTENTE_CONSEILLER = L(
  "Merci pour votre message — un conseiller VIT AUTO va vous répondre dès que possible.",
  "Thank you for your message — a VIT AUTO advisor will reply as soon as possible.",
  "شكراً على رسالتك — سيرد عليك أحد مستشاري VIT AUTO في أقرب وقت.",
  "Gracias por tu mensaje — un asesor de VIT AUTO te responderá lo antes posible.",
  "感谢您的留言，VIT AUTO 顾问会尽快回复您。");

// Réponses figées seulement : les réponses calculées sur un compte (suivi
// d'une réservation, dossier, demandes) supposent une connexion que le robot
// n'a pas. Rôles ignorés : sur ce numéro écrivent clients, partenaires et prospects.
const STATIQUES = INTENTIONS
  .filter((i) => i.action === "humain" || (i.reponse && typeof i.reponse === "object"))
  .map((i) => ({ ...i, roles: undefined, partenaireSeul: i.roles?.length === 1 && i.roles[0] === "partenaire" }));

// « ok », « d'accord », « bien reçu », un émoji seul : rien à répondre.
const ACCUSE = /^(ok+|okay|oki|d ?accord|dac|bien recu|recu|ca marche|entendu|top|parfait|super|merci( beaucoup| bien)?|thanks|thank you|shukran|choukran|chokran|safi|wakha|mzyan)$/;
const SEULEMENT_EMOJIS = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|\s)+$/u;

const PERSONNEL = /\b(ma|mon|mes|notre|nos) (reservation|reservations|commande|commandes|course|location|voiture|vehicule|piece|billet|essai|dossier|compte|annonce)\b|\bj ai (reserve|commande|paye|deja)\b|\btoujours rien\b|\bpas (de|eu de) reponse\b|\bne repond\b|\b(my|our) (booking|order|reservation|car|account)\b/;

// Négociation (remise, tarif spécial) : jamais de réponse toute faite.
const NEGOCIATION = /\bnegoci|\bremise\b|\breduction\b|\brabais\b|\bdiscount\b|\b(tarif|prix) (special|preferentiel)\b/;

const EN = new Set(["the", "what", "how", "is", "are", "do", "does", "can", "i", "you", "my", "your", "price", "rent", "car", "hello", "please", "want", "need"]);
const ES = new Set(["que", "como", "cuanto", "el", "la", "los", "las", "es", "quiero", "precio", "coche", "alquilar", "hola", "gracias", "puedo", "usted"]);

export function langueDuMessage(message) {
  const t = String(message || "");
  if (/\p{Script=Arabic}/u.test(t)) return "ar";
  if (/\p{Script=Han}/u.test(t)) return "zh";
  const mots = normaliser(t).split(" ");
  const en = mots.filter((m) => EN.has(m)).length;
  const es = mots.filter((m) => ES.has(m)).length;
  if (en >= 2 && en > es) return "en";
  if (es >= 2 && es > en) return "es";
  return "fr";
}

/**
 * Réponse de la base pour un message, ou null si elle ne sait pas.
 *  - { type: "silence" } : accusé de réception, aucune réponse à envoyer ;
 *  - { type: "reponse", texte, simple, escalate, motif } : réponse officielle.
 *    simple=false : message à plusieurs questions, Claude répondra mieux s'il
 *    est disponible ; escalate=true : un conseiller doit aussi s'en occuper.
 */
export function reponseDeBase(message) {
  const brut = String(message || "").trim();
  if (!brut) return null;
  const norm = normaliser(brut);
  if (SEULEMENT_EMOJIS.test(brut) || ACCUSE.test(norm)) return { type: "silence" };
  const politesse = analyser(brut);
  if (politesse === "remerciement") return { type: "silence" };
  const lang = langueDuMessage(brut);
  if (politesse === "salutation") {
    return { type: "reponse", intention: "salutation", texte: texte(LIBELLES.salutation, lang), simple: true, escalate: false, motif: null };
  }

  // Question sur SA réservation ou SA commande : la base n'a que des réponses
  // générales, qui sonneraient à côté. Claude (ou un conseiller) s'en charge.
  if (PERSONNEL.test(norm) || NEGOCIATION.test(norm)) return null;

  const notes = STATIQUES
    .map((i) => ({ i, s: score(i, brut, {}) }))
    .filter((x) => x.s >= 1)
    // À score égal, la réponse pour tous (client, prospect) passe avant celle
    // réservée aux partenaires (« Comment payer ? » : paiement, pas encaisser).
    .sort((a, b) => (b.s - a.s) || (a.i.partenaireSeul - b.i.partenaireSeul));
  if (!notes.length) return null;
  const it = notes[0].i;
  // Une seule question nette : sujet dominant (au moins 1 point d'avance), au
  // plus deux sujets effleurés, une question, message court. Sinon Claude,
  // s'il est disponible, répondra à l'ensemble.
  const net = notes.length === 1 || (notes.length === 2 && notes[0].s - notes[1].s >= 1);
  const simple = net && (brut.match(/[?？؟]/g) || []).length <= 1 && norm.split(" ").length <= 40;

  if (it.action === "humain") {
    return { type: "reponse", intention: "humain", texte: texte(ATTENTE_CONSEILLER, lang), simple: true, escalate: true, motif: "demande_conseiller" };
  }
  const liens = (it.liens || []).slice(0, 2).map((l) => `${texte(l.libelle, lang)} : ${SITE}${l.to}`);
  return {
    type: "reponse",
    intention: it.id,
    texte: [texte(it.reponse, lang), ...liens].join("\n"),
    simple,
    escalate: !!it.proposerHumain,
    motif: it.proposerHumain ? "probleme_signale" : null,
  };
}
