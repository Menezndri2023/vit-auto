/**
 * VIT AUTO — Robot WhatsApp du numéro principal (base gratuite + Claude)
 *
 * Répond automatiquement aux prospects/partenaires qui écrivent sur le numéro
 * WhatsApp Business (Meta Cloud API, déjà utilisé en sortie — voir
 * WhatsAppChannel.js). Bascule vers un humain (status="escalated") dès que
 * Claude juge la demande hors de son périmètre : négociation commerciale,
 * plainte, litige, ou question dont il n'est pas sûr de la réponse.
 */
import Anthropic from "@anthropic-ai/sdk";
import logger from "../utils/logger.js";
import { captureException } from "../config/sentry.js";
import { reponseDeBase, ATTENTE_CONSEILLER, langueDuMessage } from "./robotBase.js";

// Modèle réglable sans redéploiement (variable Render WHATSAPP_BOT_MODEL) :
// Claude Opus 5.5 par défaut (25/12/2026) : le modèle Opus actuel, moins cher
// que Claude Opus 5 ; claude-haiku-5-5 coûte encore bien moins.
const modele = () => (process.env.WHATSAPP_BOT_MODEL || "claude-opus-5-5").trim();
const MAX_HISTORY_MESSAGES = 10; // fenêtre de contexte envoyée à Claude (les plus récents)
const MAX_CARACTERES_MESSAGE = 1500; // un pavé collé ne doit pas coûter un roman

// Plafonds de dépense : au-delà, réponse d'attente sans appel à Claude et
// conversation remise à un conseiller (le bot ne reprend plus la main).
const plafond = (nom, defaut) => {
  const n = parseInt(process.env[nom], 10);
  return Number.isFinite(n) && n >= 0 ? n : defaut;
};
const PLAFOND_PAR_NUMERO_24H = () => plafond("WHATSAPP_BOT_MAX_PAR_NUMERO_24H", 15);
const PLAFOND_GLOBAL_JOUR    = () => plafond("WHATSAPP_BOT_MAX_PAR_JOUR", 200);
// Compteur global en mémoire (un seul serveur Render) ; remis à zéro chaque jour.
const appelsDuJour = { jour: "", n: 0 };
export function _reinitialiserCompteurBot() { appelsDuJour.jour = ""; appelsDuJour.n = 0; }

// Consignes du robot (réécrites le 25/12/2026, option B validée par
// l'exploitant : réponses automatiques par Claude). Ce numéro porte les
// notifications des réservations : y écrivent des clients, des partenaires et
// des prospects. Les chiffres ne sont JAMAIS écrits ici : ils viennent des
// informations officielles lues à chaque message (faitsPourRobot), les mêmes
// que les réponses aux e-mails des prospects.
const CONSIGNES = `Tu es l'assistant WhatsApp de VIT AUTO (vit-auto.com), plateforme de mise en relation automobile : location de voitures, vente de véhicules, chauffeurs privés, activités de loisirs, pièces détachées et import-export entre partenaires. Active d'abord au Maroc, ouverte à l'international. Sur ce numéro écrivent des clients, des partenaires (loueurs, vendeurs, chauffeurs, agences de loisirs, vendeurs de pièces) et des prospects.

Style : réponses courtes adaptées à WhatsApp (2 à 5 phrases, pas de pavé, pas de titres markdown), ton chaleureux et professionnel. Réponds dans la langue du message (français, arabe, darija en lettres latines ou arabes, anglais, espagnol…).

Ce que tu sais avec certitude :
- Tout se fait sur vit-auto.com ou l'application VIT AUTO, avec un compte (connexion obligatoire pour réserver ou commander).
- VIT AUTO met en relation : le client règle le partenaire directement, par les moyens que le partenaire accepte. VIT AUTO ne reçoit ni ne bloque l'argent des clients.
- Chaque demande est transmise directement au partenaire, qui l'accepte ou la refuse ; le client suit tout depuis son espace (« Mes réservations »).
- Les conditions d'annulation de chaque offre sont affichées avant de réserver. Un désaccord se signale depuis la réservation (réclamation), l'équipe VIT AUTO intervient ensuite.
- Contact de l'équipe : contact@vit-auto.com.
- Informations officielles du programme partenaire (seuls chiffres autorisés, à reprendre tels quels) :
{{FAITS}}

Règles fermes :
- N'invente jamais un chiffre, un prix, un délai, une règle ou une fonctionnalité absents d'ici. Si tu ne sais pas, dis qu'un conseiller va répondre et mets escalate=true.
- Tu n'as accès à aucune réservation, commande ou dossier : pour une question sur une réservation précise (statut, annulation, remboursement, retard, problème avec un partenaire), oriente vers l'espace client et mets escalate=true.
- Aucun engagement au nom de VIT AUTO, aucune exception commerciale, aucune remise.
- Ne demande jamais de mot de passe, de code, de numéro de carte ou de pièce d'identité.
- Hors sujet (création de site web, services sans rapport avec l'automobile) : dis poliment que VIT AUTO ne propose pas ce service, sans escalade.
- Un message qui n'appelle pas de réponse (« ok », « merci », un émoji, un accusé de lecture) : reply vide "" et escalate=false.

Mets escalate=true si la personne : se plaint, décrit un litige ou un problème sur une réservation, négocie des conditions, demande à parler à une personne, ou pose une question à laquelle les informations ci-dessus ne répondent pas avec certitude.`;

// Les informations officielles changent rarement : relues au plus toutes les 10 min.
let faitsCache = { texte: "", lu: 0 };
async function consignes() {
  if (Date.now() - faitsCache.lu > 10 * 60 * 1000) {
    try {
      const { faitsPourRobot } = await import("./reponsesProspects.js");
      faitsCache = { texte: await faitsPourRobot(), lu: Date.now() };
    } catch (err) {
      logger.error("[WhatsAppBot] informations officielles illisibles :", err.message);
      if (!faitsCache.texte) faitsCache = { texte: "- (indisponibles : pour tout chiffre, un conseiller répondra)", lu: Date.now() };
    }
  }
  return CONSIGNES.replace("{{FAITS}}", faitsCache.texte);
}
export function _reinitialiserFaitsBot() { faitsCache = { texte: "", lu: 0 }; }

function getClient() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  return new Anthropic({ apiKey });
}

/**
 * Génère la réponse du bot pour un message entrant, à partir de l'historique
 * de conversation déjà persisté (messages passés + le nouveau message inclus).
 *
 * Ordre (25/12/2026, API Claude facturée à part → combinée avec l'option A) :
 *  1. accusé de réception (« ok », « merci », émoji) : aucune réponse, gratuit ;
 *  2. question simple couverte par la base de l'assistant du site : réponse
 *     officielle, gratuite ;
 *  3. le reste : Claude si la clé est configurée, sinon la base si elle a une
 *     piste, sinon un conseiller.
 * @param {{role: "user"|"assistant"|"admin", content: string}[]} messages
 * @returns {Promise<{reply: string, escalate: boolean, escalationReason: string|null, source: "base"|"claude"|"attente"}>}
 */
export async function generateBotReply(messages) {
  const dernier = [...messages].reverse().find((m) => m.role === "user")?.content || "";
  const lang = langueDuMessage(dernier);
  const attente = (escalationReason) => ({ reply: ATTENTE_CONSEILLER[lang] || ATTENTE_CONSEILLER.fr, escalate: true, escalationReason, source: "attente" });

  // Anti-boucle (deux robots qui se répondent) : vaut aussi pour les réponses gratuites.
  const depuis = Date.now() - 24 * 3600 * 1000;
  const reponsesBot24h = messages.filter((m) => m.role === "assistant" && new Date(m.timestamp || 0).getTime() >= depuis).length;
  if (reponsesBot24h >= PLAFOND_PAR_NUMERO_24H()) {
    logger.warn("[WhatsAppBot] Plafond par numéro atteint — conversation remise à un conseiller");
    return attente("plafond_par_numero");
  }

  const client = getClient();
  const base = reponseDeBase(dernier);
  if (base?.type === "silence") return { reply: "", escalate: false, escalationReason: null, source: "base" };
  if (base && (base.simple || !client)) {
    logger.info(`[WhatsAppBot] réponse de la base (gratuite) : ${base.intention}`);
    return { reply: base.texte, escalate: base.escalate, escalationReason: base.motif, source: "base" };
  }
  if (!client) {
    logger.warn("[WhatsAppBot] ANTHROPIC_API_KEY absente et question hors de la base — conseiller");
    return attente("bot_non_configure");
  }
  const jour = new Date().toISOString().slice(0, 10);
  if (appelsDuJour.jour !== jour) { appelsDuJour.jour = jour; appelsDuJour.n = 0; }
  if (appelsDuJour.n >= PLAFOND_GLOBAL_JOUR()) {
    logger.warn("[WhatsAppBot] Plafond quotidien global atteint — conversation remise à un conseiller");
    return attente("plafond_quotidien");
  }
  appelsDuJour.n += 1;

  // admin -> assistant pour l'API (Claude ne connaît que user/assistant) ;
  // le rôle "admin" n'existe que côté stockage pour distinguer une réponse
  // humaine d'une réponse du bot dans l'historique affiché en admin.
  const apiMessages = messages
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: String(m.content).slice(0, MAX_CARACTERES_MESSAGE) }));
  // La fenêtre peut commencer par une réponse : l'API exige un premier message « user ».
  while (apiMessages.length && apiMessages[0].role !== "user") apiMessages.shift();
  const model = modele();
  // Niveau d'effort : modèles actuels (Claude Haiku 4.5 ne le connaît pas).
  // Repli serveur sur refus : Opus 5 / 5.5, Fable 5.x et Sonnet 5.5 seulement.
  const famillePremium = /^claude-(opus|fable|sonnet|haiku-5)-/.test(model);
  const avecRepli = /^claude-(opus-5|fable-5|sonnet-5-5)/.test(model);

  try {
    // Réflexion active par défaut sur ce modèle : effort bas (réponse de chat
    // courte) et marge de jetons pour que le JSON ne soit jamais tronqué.
    // En cas de refus, l'API rejoue la requête sur un modèle de repli.
    const response = await client.beta.messages.create({
      model,
      max_tokens: 4096,
      ...(avecRepli ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
      system: await consignes(),
      messages: apiMessages,
      output_config: {
        ...(famillePremium ? { effort: "low" } : {}),
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: {
              reply: {
                type: "string",
                description: "Réponse à envoyer telle quelle sur WhatsApp ; chaîne vide si le message n'appelle pas de réponse.",
              },
              escalate: {
                type: "boolean",
                description: "true si un humain doit reprendre la conversation.",
              },
              escalationReason: {
                type: ["string", "null"],
                description: "Motif court de l'escalade (null si escalate=false).",
              },
            },
            required: ["reply", "escalate", "escalationReason"],
            additionalProperties: false,
          },
        },
      },
    });

    if (response.stop_reason === "refusal") {
      logger.warn("[WhatsAppBot] Réponse refusée par les classifieurs de sécurité");
      return attente("refus_securite");
    }

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock) throw new Error("Réponse Claude sans bloc texte");

    const parsed = JSON.parse(textBlock.text);
    return {
      reply: String(parsed.reply || "").trim(),
      escalate: !!parsed.escalate,
      escalationReason: parsed.escalationReason || null,
      source: "claude",
    };
  } catch (err) {
    logger.error("[WhatsAppBot] Erreur génération réponse:", err.message);
    captureException(err, { context: "whatsappBotService.generateBotReply" });
    return attente("erreur_technique");
  }
}
