// ══════════════════════════════════════════════════════════════════════════════
// RÉPONSES AUX PROSPECTS DES CAMPAGNES DE RECRUTEMENT (23/12/2026)
//
// Décision de l'exploitant : automatiser les réponses, « pour les deux modes ».
//   • validation (défaut) : chaque e-mail reçu d'un prospect arrive dans l'admin
//     avec un brouillon prêt ; un clic l'envoie ;
//   • automatique : les questions COURANTES partent seules.
// Règles fermes, quel que soit le mode :
//   • la réponse ne reprend QUE des informations officielles, lues au moment
//     de répondre (grille des commissions, offre Fondateur, prix de l'Espace
//     Pro, délais) — rien n'est inventé ni deviné ;
//   • refus, question inhabituelle, demande d'appel → jamais automatique ;
//   • « STOP », « ne plus me contacter » → désinscription, AUCUNE réponse ;
//   • répondeur automatique → écarté, jamais de réponse (pas de boucle).
// Réception : webhook Resend `email.received` (commWebhookController.js).
// ══════════════════════════════════════════════════════════════════════════════
import { Resend } from "resend";
import ReponseProspect from "../models/ReponseProspect.js";
import PartnerCrm from "../models/PartnerCrm.js";
import CampagneReglage from "../models/CampagneReglage.js";
import { getConfig, getSubscriptionOffer } from "./pricingEngine.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { etatOffre } from "./offreFondateur.js";
import { DELAI_REPONSE_MS } from "../utils/partnerResponseReminders.js";
import { DELAI_REPONSE_LITIGE_H } from "./litigeService.js";
import { appliquerDesinscription, lienInscription } from "./campagneRecrutement.js";
import { sendViaEmail } from "./communication/CommunicationService.js";
import logger from "../utils/logger.js";

export const ID_REGLAGE_REPONSES = "reponses_prospects";
export const MODES_REPONSE = ["validation", "automatique"];
export const AUTO_PAR_JOUR = 30;              // plafond d'envois automatiques par jour
export const AUTO_INTERVALLE_MS = 24 * 3600 * 1000; // une réponse auto par adresse et par 24 h
const REPONDRE_A = "VIT AUTO <contact@vit-auto.com>";
const JOUR = 24 * 3600 * 1000;

const erreur = (message, status = 400) => Object.assign(new Error(message), { status });

// ── Lecture du texte ────────────────────────────────────────────────────────
// Minuscules, sans accents : les motifs ci-dessous restent simples.
export const normaliser = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const versTexte = (html) => String(html || "")
  .replace(/<(br|\/p|\/div|\/li|\/tr)[^>]*>/gi, "\n")
  .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, "")
  .replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');

// L'historique cité (notre e-mail de présentation) fausserait l'analyse : on
// s'arrête à la première marque de citation.
const DEBUTS_CITATION = [
  /^\s*>/m,
  /^.{0,200}\b(a ecrit|wrote)\s*:?\s*$/im,
  /^-{2,}\s*(original message|message d'origine|message transfere|forwarded message)/im,
  /^\s*(de|from)\s*:.+$/im,
  /^\s*envoye (depuis|de) mon /im,
  /^\s*sent from my /im,
];
export function sansCitation(texte) {
  const brut = String(texte || "").replace(/\r\n/g, "\n");
  const norm = normaliser(brut);
  let fin = brut.length;
  for (const m of DEBUTS_CITATION) {
    const r = m.exec(norm);
    if (r && r.index < fin) fin = r.index;
  }
  return brut.slice(0, fin).replace(/\n{3,}/g, "\n\n").trim();
}

// ── Sujets reconnus (réponse officielle disponible) ─────────────────────────
// L'ordre est celui de la réponse composée.
export const SUJETS = {
  commission:  /commission|pourcentage|\d+\s?%|combien (ca|cela|ça) (coute|me coute)|frais|cout\b|couts\b|percentage|\bfees?\b|how much/,
  paiement:    /paiement|payer|paye\b|payes\b|encaiss|reglement|regle(nt)?\b|virement|especes|acompte|\bpay(ment|ments|ed)?\b|cash/,
  delai:       /delai|combien de temps|notification|comment (je )?(recois|recevoir|serai)|demandes? (arrive|recu)|alerte|how (do|will) i (get|receive)|response time/,
  annulation:  /annul|litige|reclamation|rembours|plainte|probleme avec|conflit|dispute|cancel|refund|complain/,
  fondateur:   /fondateur|founder|founding|visibilit|avantage|mise en avant|classement|badge|benefit|en echange|ce que (je|j'y) gagne/,
  apres12mois: /12 mois|douze mois|apres (la |l'|un )?(an|annee|offre|periode)|fin de l'offre|apres l'offre|abonnement|subscription|after (the )?(12|twelve) months|renouvel/,
  // Société avec flotte (25/12/2026) : pourquoi CV, pièce d'identité, permis ?
  societe:     /flotte|nos (propres )?chauffeurs|plusieurs chauffeurs|chauffeurs (professionnels|salaries)|\bcv\b|curriculum|permis de conduire|documents personnels|entreprises? de transport|societes? de transport|pas un chauffeur independant|non un chauffeur independant/,
  inscription: /inscri|comment (commencer|rejoindre|proceder|faire)|document|pieces? (a fournir|demandee|necessaire)|sign ?up|register|join|how (to|do i) start|etapes/,
};

// Demande à ne plus être contacté : désinscription, aucune réponse.
const STOP = /(^|\W)(stop|unsubscribe|desinscri\w*|desabonn\w*)(\W|$)|ne (plus|pas) me (contacter|recontacter|relancer|solliciter|envoyer|ecrire)|ne plus (recevoir|etre contacte)|retirez[- ](moi|mon adresse)|supprimez (moi|mon adresse|mes coordonnees)|remove me|do not (contact|email) me|stop (sending|emailing)/;
// Refus poli : jamais de réponse automatique, l'équipe décide.
const REFUS = /pas interesse|ne suis pas interesse|ne sommes pas interesse|non merci|pas pour (nous|moi)|not interested|no thanks|no thank you|deja (sur|inscrit|une) (une )?(autre )?plateforme|pas le moment/;
// Demande un échange humain : l'équipe rappelle.
const CONTACT_HUMAIN = /appel(ez|er)?[- ]moi|rappel|telephon|rendez[- ]vous|\brdv\b|rencontr|whatsapp|call me|meeting|discuter de vive voix|mon numero|joignable/;
// Répondeur automatique (absence, accusé de réception) : jamais de réponse.
const REPONDEUR_SUJET = /^(re\s*:\s*)?(reponse automatique|absence|absent|out of office|automatic reply|auto(matic)?[- ]?reply|autoreply|accuse de reception|delivery status|undeliverable|non distribue)/;
const EXPEDITEUR_ROBOT = /^(mailer-daemon|postmaster|no-?reply|ne-pas-repondre|donotreply|bounce)/;

// Coordonnées et offres de contact du prospect (« vous pouvez nous joindre au
// … », signature « mobile & WhatsApp ») ne sont PAS des demandes d'appel
// (25/12/2026 : deux e-mails partis en « à traiter » pour cette seule raison).
// Lignes d'étiquettes de signature (« Mobile : … », « Tél/Fax : … ») ; une
// phrase comme « appelez-moi au 06… » reste lue.
const LIGNE_COORDONNEES = /^\s*[-•*]?\s*(tel|telephone|mobil|mobile|portable|gsm|fax|whatsapp|e-?mail|site|web|adresse|iata)\b[^:\n]{0,40}:/;
const OFFRE_CONTACT = /(vous pouvez|n'hesitez pas a)( egalement| aussi)? nous (contacter|joindre|appeler|ecrire)[^.\n]*/g;
export const sansCoordonnees = (norm) => norm.split("\n").filter((l) => !LIGNE_COORDONNEES.test(l)).join("\n").replace(OFFRE_CONTACT, " ");

export function estRepondeur({ de, sujet, entetes = {} }) {
  const h = Object.fromEntries(Object.entries(entetes || {}).map(([k, v]) => [k.toLowerCase(), String(v || "").toLowerCase()]));
  if (h["auto-submitted"] && h["auto-submitted"] !== "no") return true;
  if (h["x-autoreply"] || h["x-autorespond"] || /auto_reply|bulk|junk/.test(h["precedence"] || "")) return true;
  if (EXPEDITEUR_ROBOT.test(String(de || "").toLowerCase())) return true;
  return REPONDEUR_SUJET.test(normaliser(sujet));
}

/** Analyse d'un message (déjà débarrassé de l'historique cité). */
export function analyserMessage({ texte, sujet = "", de = "", entetes = {} }) {
  const norm = normaliser(texte);
  const repondeur = estRepondeur({ de, sujet, entetes });
  // « non-stop » (« disponible non-stop ») n'est pas une demande d'arrêt.
  const sansNonStop = norm.replace(/non[- ]?stop/g, " ");
  const stop = STOP.test(sansNonStop) || /^(re\s*:\s*)?stop\b/.test(normaliser(sujet));
  const refus = !stop && REFUS.test(norm);
  const contactHumain = CONTACT_HUMAIN.test(sansCoordonnees(norm));
  const sujets = Object.keys(SUJETS).filter((k) => SUJETS[k].test(norm));
  // Chaque question doit trouver une réponse officielle, sinon : à la main.
  const questions = String(texte || "").split(/(?<=[?!.\n])/).map((q) => q.trim()).filter((q) => q.includes("?"));
  const nonCouvertes = questions.filter((q) => !Object.values(SUJETS).some((m) => m.test(normaliser(q)))).map((q) => q.slice(0, 200));
  let motif = "";
  if (repondeur) motif = "Répondeur automatique : aucune réponse.";
  else if (stop) motif = "Demande à ne plus être contacté : désinscrit, aucune réponse.";
  else if (refus) motif = "Refus : à traiter par l'équipe.";
  else if (contactHumain) motif = "Demande un appel ou un rendez-vous : à traiter par l'équipe.";
  else if (nonCouvertes.length) motif = "Question sans réponse officielle : à compléter à la main.";
  else if (!sujets.length) motif = "Aucune question courante reconnue : à lire.";
  return { sujets, stop, refus, repondeur, contactHumain, nonCouvertes, motif };
}

// ── Informations officielles, lues au moment de répondre ────────────────────
// Métier de la campagne → clé de la grille des commissions.
const CLE_METIER = {
  "Location de voitures": { cle: "location", objet: "location" },
  "Pièces détachées":     { cle: "piece", objet: "vente de pièce" },
  "Chauffeur privé":      { cle: "chauffeur", objet: "course" },
  "Loisirs":              { cle: "activite", objet: "réservation d'activité" },
  "Vente de véhicules":   { cle: "vente", objet: "vente de véhicule" },
};
const pct = (x) => `${Math.round(Number(x) * 1000) / 10} %`.replace(".", ",");
const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function faitsOfficiels(secteur, maintenant = new Date()) {
  const [config, offre, pro] = await Promise.all([getConfig(), etatOffre(maintenant), getSubscriptionOffer("business", "MA")]);
  const defaut = DEFAULT_PRICING_CONFIG.commissions;
  const standard = { ...defaut.standard, ...(config?.commissions?.standard || {}) };
  const gratuit = { ...defaut.gratuit, ...(config?.commissions?.gratuit || {}) };
  const gratuitDepuis = new Date(config?.commissions?.gratuitDepuis ?? defaut.gratuitDepuis);
  const metier = CLE_METIER[secteur] || null;
  return {
    metier,
    tauxStandard: metier ? standard[metier.cle] : null,
    tauxGratuit: metier ? gratuit[metier.cle] : null,
    standard, gratuit, gratuitDepuis,
    offreOuverte: offre.ouverte, finOffre: offre.finInscriptions,
    prixPro: pro ? `${pro.montant} ${pro.devise === "MAD" ? "DH" : pro.devise}` : null,
    delaiReponseH: Math.round(DELAI_REPONSE_MS / 3600000),
    delaiLitigeH: DELAI_REPONSE_LITIGE_H,
  };
}

// Paragraphe officiel par sujet. Aucun chiffre écrit en dur : tout vient de `f`.
function paragraphe(sujet, f, lien) {
  const m = f.metier;
  const toutesCommissions = () => Object.entries(CLE_METIER)
    .map(([nom, x]) => `${nom.toLowerCase()} ${pct(f.standard[x.cle])}`).join(", ");
  switch (sujet) {
    case "commission":
      return m
        ? `Commission : ${pct(f.tauxStandard)} sur chaque ${m.objet} réalisée via VIT AUTO, pour les Partenaires Fondateurs et les abonnés de l'Espace Pro. L'inscription est gratuite, sans frais fixes.`
        : `Commissions (Partenaires Fondateurs et abonnés de l'Espace Pro) : ${toutesCommissions()}. L'inscription est gratuite, sans frais fixes.`;
    case "paiement":
      return "Paiement : vos clients vous règlent directement, par les moyens que vous acceptez. VIT AUTO ne retient ni ne bloque aucun fonds ; sa commission vous est facturée à part.";
    case "delai":
      return `Demandes : chaque demande vous est transmise directement, par l'application, par e-mail et par WhatsApp. Vous disposez de ${f.delaiReponseH} heures pour l'accepter ou la refuser.`;
    case "annulation":
      return `Annulations et litiges : les conditions d'annulation sont affichées au client avant qu'il réserve. En cas de désaccord, une réclamation s'ouvre depuis la réservation ; l'autre partie a ${f.delaiLitigeH} heures pour répondre, puis l'équipe VIT AUTO intervient.`;
    case "fondateur":
      return f.offreOuverte
        ? `Offre Partenaire Fondateur (ouverte jusqu'au ${dateFr(f.finOffre)}) : l'Espace Pro offert pendant 12 mois${f.prixPro ? ` (valeur ${f.prixPro} par mois)` : ""}, la commission réduite, le badge « Partenaire Fondateur », un classement prioritaire dans les résultats et un accompagnement au lancement.`
        : "L'Offre Partenaire Fondateur est terminée. Vous pouvez continuer gratuitement ou vous abonner à l'Espace Pro.";
    case "apres12mois":
      return m
        ? `Après les 12 mois, vous choisissez : garder l'Espace Pro${f.prixPro ? ` à ${f.prixPro} par mois` : ""} (commission ${pct(f.tauxStandard)}), ou passer à la formule gratuite (commission ${pct(f.tauxGratuit)} à partir du ${dateFr(f.gratuitDepuis)}).`
        : `Après les 12 mois, vous choisissez : garder l'Espace Pro${f.prixPro ? ` à ${f.prixPro} par mois` : ""} avec la commission réduite, ou passer à la formule gratuite (commission plus élevée à partir du ${dateFr(f.gratuitDepuis)}).`;
    case "societe":
      return "Société avec plusieurs chauffeurs ou une flotte : le compte appartient à la société et c'est le gérant qui le gère. Seul le gérant fait vérifier son identité, une seule fois (pièce d'identité et selfie) : cela prouve qu'une personne réelle répond de la société. Chaque chauffeur a ensuite sa fiche, avec son véhicule et son permis de conduire ; son CV n'est demandé que s'il est proposé au mois ou à l'embauche. Le registre de commerce est facultatif et donne le badge « Entreprise vérifiée ». Lors de l'inscription, choisissez « Entreprise » comme type de compte.";
    case "inscription":
      return `Inscription : gratuite, en ligne, en quelques minutes : ${lien}. On vous demandera une pièce d'identité et un selfie${m?.cle === "chauffeur" ? ", ainsi que le permis de conduire de chaque chauffeur" : ""}. Vous publiez dès que vos pièces sont complètes.`;
    default:
      return "";
  }
}

/**
 * Informations officielles pour le robot WhatsApp (25/12/2026) : les mêmes
 * paragraphes que les réponses e-mail, lus au moment de répondre.
 */
export async function faitsPourRobot(maintenant = new Date()) {
  const f = await faitsOfficiels(null, maintenant);
  return Object.keys(SUJETS).map((s) => `- ${paragraphe(s, f, "https://vit-auto.com/partenaires")}`).filter((l) => l.length > 2).join("\n");
}

/** Brouillon de réponse : uniquement des paragraphes officiels. */
export function composerReponse({ fiche, analyse, faits, sujetRecu }) {
  const lien = fiche ? lienInscription(fiche, "reponse") : "https://vit-auto.com/partenaires";
  const sujets = analyse.sujets.length ? analyse.sujets : [];
  const blocs = sujets.map((s) => paragraphe(s, faits, lien)).filter(Boolean);
  if (!sujets.includes("inscription")) blocs.push(`Pour vous inscrire (gratuit) : ${lien}`);
  const corps = [
    "Bonjour,",
    "Merci pour votre message. Voici les réponses à vos questions :",
    ...blocs,
    "Nous restons à votre disposition pour toute autre question.",
    "Bien cordialement,\nL'équipe VIT AUTO\ncontact@vit-auto.com",
  ].join("\n\n");
  const base = String(sujetRecu || "").trim() || "Votre message à VIT AUTO";
  return { sujet: /^re\s*:/i.test(base) ? base : `Re: ${base}`, corps };
}

// ── Réglage : mode de réponse ───────────────────────────────────────────────
export async function lireModeReponses() {
  const r = await CampagneReglage.findById(ID_REGLAGE_REPONSES).select("modeReponses").lean();
  return MODES_REPONSE.includes(r?.modeReponses) ? r.modeReponses : "validation";
}
export async function changerModeReponses(mode, adminId = null) {
  if (!MODES_REPONSE.includes(mode)) throw erreur("Mode inconnu : « validation » ou « automatique ».");
  await CampagneReglage.updateOne({ _id: ID_REGLAGE_REPONSES }, { $set: { modeReponses: mode, updatedBy: adminId, updatedAt: new Date() } }, { upsert: true });
  return mode;
}

// ── Réception d'un e-mail ───────────────────────────────────────────────────
let clientResend = null;
// Lire un e-mail reçu exige une clé « Full access » : la clé d'envoi du site
// (« Sending access ») est refusée par Resend. Clé dédiée, à part (23/12/2026).
const resend = () => (clientResend ||= new Resend(process.env.RESEND_RECEIVING_API_KEY || process.env.RESEND_API_KEY));
export const MOTIF_CONTENU_MANQUANT = "Contenu illisible : la clé de lecture Resend (RESEND_RECEIVING_API_KEY) manque ou est refusée. Lisez le message dans la boîte contact@ ; il sera relu automatiquement si Resend le renvoie (bouton Replay).";
/** Pour les tests : remplace la lecture des e-mails reçus. */
export function _definirLecteur(fn) { lecteur = fn; }
let lecteur = async (emailId) => {
  const { data, error } = await resend().emails.receiving.get(emailId);
  if (error) throw new Error(error.message || "lecture Resend impossible");
  return data;
};

const adresse = (from) => {
  const m = /<([^>]+)>/.exec(String(from || ""));
  return (m ? m[1] : String(from || "")).trim().toLowerCase();
};
const nom = (from) => String(from || "").replace(/<[^>]+>/, "").replace(/"/g, "").trim();

/**
 * E-mail reçu (webhook `email.received`) : lu, analysé, rangé, et — en mode
 * automatique, pour une question courante d'un prospect connu — répondu.
 * Idempotent : Resend peut rejouer le même événement.
 */
export async function recevoirEmail(emailId, maintenant = new Date(), secours = {}) {
  if (!emailId) return { traite: false };
  const existant = await ReponseProspect.findOne({ emailId }).select("contenuManquant").lean();
  if (existant && !existant.contenuManquant) return { traite: false, deja: true };
  let e;
  try {
    e = await lecteur(emailId);
  } catch (err) {
    logger.error("[reponsesProspects] lecture de l'e-mail reçu impossible :", err.message);
    if (existant) return { traite: false, deja: true };
    return rangerSansContenu(emailId, secours, maintenant);
  }
  // Relu après un échec (Replay) : la fiche incomplète est remplacée.
  if (existant) await ReponseProspect.deleteOne({ _id: existant._id });
  const de = adresse(e.from);
  if (!de) return { traite: false };
  // Nos propres envois (copie, boucle) ne sont jamais traités.
  if (/@vit-auto\.com$/.test(de)) return { traite: false, interne: true };

  const texte = sansCitation(e.text || versTexte(e.html)).slice(0, 20000);
  const fiche = await PartnerCrm.findOne({ contactEmail: de }).sort({ "campagne.envoi1At": -1 })
    .select("entreprise ville secteur contactEmail statut campagne").lean();
  const analyse = analyserMessage({ texte, sujet: e.subject, de, entetes: e.headers || {} });
  const base = {
    emailId, messageId: e.message_id || "", de, deNom: nom(e.from), sujet: String(e.subject || "").slice(0, 300),
    texte, recuAt: e.created_at ? new Date(e.created_at) : maintenant,
    prospect: fiche?._id || null, secteur: fiche?.secteur || null,
  };

  let statut;
  if (analyse.repondeur) statut = "ignoree";
  else if (!fiche) statut = "hors_prospect";
  else if (analyse.stop) statut = "desinscrit";
  else if (analyse.motif) statut = "a_traiter";
  else statut = "a_valider";

  const brouillon = (fiche && !analyse.repondeur && !analyse.stop)
    ? composerReponse({ fiche, analyse, faits: await faitsOfficiels(fiche.secteur, maintenant), sujetRecu: e.subject })
    : { sujet: "", corps: "" };

  let doc;
  try {
    doc = await ReponseProspect.create({ ...base, analyse, brouillon, statut });
  } catch (err) {
    if (err?.code === 11000) return { traite: false, deja: true }; // événement rejoué en parallèle
    throw err;
  }

  if (fiche && !analyse.repondeur) await noterReception(fiche, { analyse, texte, date: maintenant });

  if (statut === "a_valider" && (await lireModeReponses()) === "automatique" && (await autoPermis(de, maintenant))) {
    try {
      await envoyerReponse(doc._id, brouillon, null, { auto: true });
      return { traite: true, statut: "envoyee_auto", id: doc._id };
    } catch (err) {
      logger.error("[reponsesProspects] envoi automatique impossible :", err.message);
    }
  }
  return { traite: true, statut, id: doc._id };
}

// Contenu illisible : le message est tout de même rangé (expéditeur et objet
// du webhook) pour qu'aucune réponse de prospect ne se perde sans bruit, et
// la relance de la campagne est bloquée. Jamais de réponse automatique.
async function rangerSansContenu(emailId, secours, maintenant) {
  const de = adresse(secours.from);
  if (!de || /@vit-auto\.com$/.test(de)) return { traite: false };
  const fiche = await PartnerCrm.findOne({ contactEmail: de }).sort({ "campagne.envoi1At": -1 }).select("secteur").lean();
  const doc = await ReponseProspect.create({
    emailId, de, deNom: nom(secours.from), sujet: String(secours.subject || "").slice(0, 300), texte: "",
    recuAt: secours.created_at ? new Date(secours.created_at) : maintenant,
    prospect: fiche?._id || null, secteur: fiche?.secteur || null,
    analyse: { motif: MOTIF_CONTENU_MANQUANT }, contenuManquant: true,
    statut: fiche ? "a_traiter" : "hors_prospect",
  });
  if (fiche) await PartnerCrm.updateOne({ _id: fiche._id }, { $set: { "campagne.emailReponseAt": maintenant } });
  return { traite: true, statut: doc.statut, id: doc._id, contenuManquant: true };
}

// Une réponse automatique par adresse et par 24 h, et au plus AUTO_PAR_JOUR par jour.
async function autoPermis(de, maintenant) {
  const [recente, duJour] = await Promise.all([
    ReponseProspect.exists({ de, statut: "envoyee_auto", "envoi.at": { $gte: new Date(maintenant.getTime() - AUTO_INTERVALLE_MS) } }),
    ReponseProspect.countDocuments({ statut: "envoyee_auto", "envoi.at": { $gte: new Date(maintenant.getTime() - JOUR) } }),
  ]);
  return !recente && duJour < AUTO_PAR_JOUR;
}

// Fiche CRM : l'échange est noté, la relance bloquée ; STOP = désinscription.
async function noterReception(fiche, { analyse, texte, date }) {
  const extrait = texte.replace(/\s+/g, " ").slice(0, 300) || "(message vide)";
  if (analyse.stop) {
    if (fiche.campagne?.desinscritAt) return;
    await appliquerDesinscription(fiche, {
      motif: "A demandé à ne plus être contacté (réponse à l'e-mail de prospection).",
      resume: `Le prospect a répondu qu'il ne veut plus être contacté : « ${extrait} ». Désinscrit, plus aucun message.`,
    });
    await PartnerCrm.updateOne({ _id: fiche._id }, { $set: { "campagne.emailReponseAt": date } });
    return;
  }
  const passeInteresse = !analyse.refus && ["LEAD", "CONTACTE"].includes(fiche.statut);
  await PartnerCrm.updateOne({ _id: fiche._id }, {
    $set: {
      "campagne.emailReponseAt": date,
      ...(passeInteresse ? { statut: "INTERESSE" } : {}),
      nextFollowUpDate: date, prochaineAction: "Répondre à l'e-mail du prospect", priority: "high", updatedAt: date,
    },
    $push: {
      ...(passeInteresse ? { statusHistory: { statut: "INTERESSE", changedAt: date, changedBy: null } } : {}),
      echanges: { date, canal: "email", resume: `Réponse e-mail du prospect : « ${extrait} »`, par: null, sens: "entrant" },
    },
  });
}

// ── Envoi (un clic de l'admin, ou automatique) ──────────────────────────────
export async function envoyerReponse(id, { sujet, corps } = {}, adminId = null, { auto = false } = {}) {
  const r = await ReponseProspect.findById(id).lean();
  if (!r) throw erreur("Message introuvable.", 404);
  if (["envoyee", "envoyee_auto"].includes(r.statut)) throw erreur("Une réponse a déjà été envoyée à ce message.", 409);
  if (["desinscrit", "ignoree"].includes(r.statut) && !adminId) throw erreur("Ce message ne reçoit pas de réponse.", 409);
  if (r.statut === "desinscrit") throw erreur("Ce prospect a demandé à ne plus être contacté : aucune réponse.", 409);
  const s = String(sujet ?? r.brouillon.sujet).trim().slice(0, 300);
  const c = String(corps ?? r.brouillon.corps).trim().slice(0, 8000);
  if (!s || !c) throw erreur("Le sujet et le message sont obligatoires.");
  if (r.prospect) {
    const fiche = await PartnerCrm.findById(r.prospect).select("campagne").lean();
    if (fiche?.campagne?.desinscritAt) throw erreur("Ce prospect a demandé à ne plus être contacté : aucune réponse.", 409);
  }
  // Réservation : deux clics (ou un clic et l'automatique) n'envoient qu'une fois.
  const verrou = await ReponseProspect.updateOne(
    { _id: id, statut: r.statut, "envoi.at": null },
    { $set: { "envoi.at": new Date() } },
  );
  if (!verrou.modifiedCount) throw erreur("Une réponse est déjà en cours d'envoi.", 409);

  const html = c.split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${echapper(p).replace(/\n/g, "<br>")}</p>`).join("");
  const res = await sendViaEmail({
    to: r.de, subject: s, text: c, html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f1b3f;line-height:1.5">${html}</div>`,
    template: auto ? "crm_reponse_prospect_auto" : "crm_reponse_prospect",
    replyTo: REPONDRE_A,
    headers: r.messageId ? { "In-Reply-To": r.messageId, References: r.messageId } : undefined,
    context: { crmId: r.prospect ? String(r.prospect) : null, reponseProspect: String(r._id) },
  });
  if (!res?.sent) {
    await ReponseProspect.updateOne({ _id: id }, { $set: { "envoi.at": null } });
    throw erreur(`Envoi refusé : ${res.error || "erreur inconnue"}.`, 502);
  }
  const date = new Date();
  await ReponseProspect.updateOne({ _id: id }, {
    $set: { statut: auto ? "envoyee_auto" : "envoyee", "envoi.at": date, "envoi.par": adminId, "envoi.sujet": s, "envoi.corps": c },
  });
  if (r.prospect) {
    await PartnerCrm.updateOne({ _id: r.prospect }, {
      $set: { lastContactDate: date, lastContactChannel: "email", prochaineAction: "Relancer si pas de réponse (appel)", nextFollowUpDate: new Date(date.getTime() + 3 * JOUR), updatedAt: date },
      $push: { echanges: { date, canal: "email", resume: `Réponse e-mail envoyée${auto ? " automatiquement" : ""} : « ${c.replace(/\s+/g, " ").slice(0, 300)} »`, par: adminId, sens: "sortant" } },
    });
  }
  return { envoye: true };
}

const echapper = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function ignorerReponse(id, adminId = null) {
  const r = await ReponseProspect.findOneAndUpdate(
    { _id: id, statut: { $in: ["a_valider", "a_traiter", "hors_prospect"] } },
    { $set: { statut: "ignoree", "envoi.par": adminId } },
    { returnDocument: "after" },
  ).lean();
  if (!r) throw erreur("Ce message ne peut plus être écarté.", 409);
  return r;
}

/**
 * Réponse déjà faite hors de VIT AUTO (e-mail écrit à la main depuis la boîte
 * contact@, 25/12/2026) : le message sort de la file et la fiche du prospect
 * passe à la relance, comme après un envoi depuis l'admin.
 */
export async function marquerRepondue(id, adminId = null) {
  const date = new Date();
  const r = await ReponseProspect.findOneAndUpdate(
    { _id: id, statut: { $in: ["a_valider", "a_traiter"] } },
    { $set: { statut: "envoyee", "envoi.at": date, "envoi.par": adminId, "envoi.horsVitAuto": true } },
    { returnDocument: "after" },
  ).lean();
  if (!r) throw erreur("Ce message n'est plus à traiter.", 409);
  if (r.prospect) {
    await PartnerCrm.updateOne({ _id: r.prospect }, {
      $set: { lastContactDate: date, lastContactChannel: "email", prochaineAction: "Relancer si pas de réponse (appel)", nextFollowUpDate: new Date(date.getTime() + 3 * JOUR), updatedAt: date },
      $push: { echanges: { date, canal: "email", resume: "Réponse envoyée par e-mail, hors VIT AUTO (notée par l'équipe).", par: adminId, sens: "sortant" } },
    });
  }
  return r;
}

/**
 * Réexamen des messages encore « à traiter » avec l'analyse en vigueur
 * (25/12/2026 : coordonnées prises pour une demande d'appel, réponse
 * « société avec flotte » ajoutée). Un message désormais couvert reçoit son
 * brouillon et passe « brouillon prêt » ; rien n'est envoyé.
 */
export async function reexaminerATraiter(maintenant = new Date()) {
  const liste = await ReponseProspect.find({ statut: "a_traiter", contenuManquant: { $ne: true }, prospect: { $ne: null } }).lean();
  let prets = 0;
  for (const r of liste) {
    const fiche = await PartnerCrm.findById(r.prospect).select("entreprise ville secteur contactEmail statut campagne").lean();
    if (!fiche || fiche.campagne?.desinscritAt) continue;
    const analyse = analyserMessage({ texte: r.texte, sujet: r.sujet, de: r.de });
    const brouillon = composerReponse({ fiche, analyse, faits: await faitsOfficiels(fiche.secteur, maintenant), sujetRecu: r.sujet });
    const statut = analyse.motif || analyse.stop || analyse.repondeur ? "a_traiter" : "a_valider";
    await ReponseProspect.updateOne({ _id: r._id, statut: "a_traiter" }, { $set: { analyse, brouillon, statut } });
    if (statut === "a_valider") prets += 1;
  }
  return { examines: liste.length, prets };
}

// ── Lecture pour l'admin ────────────────────────────────────────────────────
export const FILTRES = {
  a_faire: ["a_valider", "a_traiter"],
  envoyees: ["envoyee", "envoyee_auto"],
  autres: ["ignoree", "desinscrit", "hors_prospect"],
};
export async function listeReponses(filtre = "a_faire") {
  const statuts = FILTRES[filtre] || FILTRES.a_faire;
  const [reponses, compteurs, mode] = await Promise.all([
    ReponseProspect.find({ statut: { $in: statuts } }).sort({ recuAt: -1 }).limit(100)
      .populate("prospect", "entreprise ville secteur statut").lean(),
    ReponseProspect.aggregate([{ $group: { _id: "$statut", n: { $sum: 1 } } }]),
    lireModeReponses(),
  ]);
  const par = Object.fromEntries(compteurs.map((c) => [c._id, c.n]));
  const total = (liste) => liste.reduce((s, k) => s + (par[k] || 0), 0);
  return {
    mode, reponses,
    compteurs: { a_faire: total(FILTRES.a_faire), envoyees: total(FILTRES.envoyees), autres: total(FILTRES.autres) },
  };
}
