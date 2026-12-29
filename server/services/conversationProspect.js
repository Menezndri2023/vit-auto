// ── Conversation WhatsApp d'un prospect, dans sa tâche (29/12/2026) ─────────
//
// Constat de l'exploitant : depuis une tâche, le bouton « WhatsApp » ouvrait
// son WhatsApp personnel (lien wa.me) sur une conversation vide — normal : le
// message de prospection part du numéro DÉDIÉ, par l'API de Meta, et n'existe
// dans aucune application de téléphone. Ce module rassemble, pour une fiche,
// tout ce qui s'est dit sur WhatsApp, quel que soit le numéro :
//   · numéro de prospection : message de présentation (texte du modèle
//     approuvé, état remis / lu / échec), réponses du prospect, réponses de
//     l'équipe (échanges de la fiche) ;
//   · numéro principal : la conversation du robot, si le prospect y a écrit.
// Il dit aussi sur quel numéro une réponse libre est encore permise (règle de
// Meta : 24 h après le dernier message du prospect). Lecture seule.
import mongoose from "mongoose";
import PartnerCrm from "../models/PartnerCrm.js";
import WhatsAppConversation from "../models/WhatsAppConversation.js";
import CommunicationLog from "../models/CommunicationLog.js";
import { lireReglageWhatsApp, FENETRE_MS, TEMPLATE_LOG } from "./campagneWhatsApp.js";
import { cleTel } from "./categorieConversations.js";

const citation = (t) => /« ([\s\S]*) »/.exec(String(t || ""))?.[1] ?? null;
const PRINCIPAL = /^(Message WhatsApp au numéro principal|Réponse de l'équipe au numéro principal)/;
const ETAT = { delivered: "remis", sent: "envoyé", failed: "échec", queued: "en attente" };

const fenetre = (dernier, maintenant) => {
  if (!dernier) return { ouverte: false, jusqua: null };
  const jusqua = new Date(new Date(dernier).getTime() + FENETRE_MS);
  return { ouverte: jusqua > maintenant, jusqua };
};

function messageDeLEchange(e, { modele, fiche, logPresentation }) {
  const base = { date: e.date, numero: "prospection" };
  const r = String(e.resume || "");
  if (/^Message WhatsApp de présentation envoyé/.test(r)) {
    const texte = modele?.texte
      ? modele.texte.replace(/\{\{1\}\}/g, fiche.entreprise || "").replace(/\{\{2\}\}/g, fiche.ville || "votre ville")
      : "Message de présentation (modèle approuvé par Meta).";
    const etat = logPresentation ? (logPresentation.openedAt ? "lu" : ETAT[logPresentation.status] || logPresentation.status) : null;
    return { ...base, de: "equipe", auto: true, texte, etat };
  }
  if (/^Réponse WhatsApp du prospect/.test(r)) return { ...base, de: "prospect", texte: citation(r) ?? r };
  if (/^Répondeur automatique/.test(r)) return { ...base, de: "prospect", repondeur: true, texte: citation(r) ?? r };
  if (/^Réponse envoyée sur WhatsApp/.test(r)) return { ...base, de: "equipe", texte: citation(r) ?? r };
  if (/^Message WhatsApp au numéro principal/.test(r)) return { ...base, numero: "principal", de: "prospect", texte: citation(r) ?? r };
  if (/^Réponse de l'équipe au numéro principal/.test(r)) return { ...base, numero: "principal", de: "equipe", texte: citation(r) ?? r };
  // STOP, reprise d'un répondeur, compte rendu noté à la main : information.
  return { ...base, numero: null, de: "note", texte: r };
}

export async function conversationProspect(id, maintenant = new Date()) {
  if (!mongoose.isValidObjectId(id)) return null;
  const fiche = await PartnerCrm.findById(id)
    .select("entreprise ville secteur contactTel statut campagne echanges").lean();
  if (!fiche) return null;

  const k = cleTel(fiche.contactTel);
  const [reglage, conv, logPresentation] = await Promise.all([
    lireReglageWhatsApp(),
    k ? WhatsAppConversation.findOne({ phone: new RegExp(`${k.split("").join("\\D*")}$`) }).sort({ lastMessageAt: -1 }).lean() : null,
    CommunicationLog.findOne({ "context.crmId": String(fiche._id), "context.modele": TEMPLATE_LOG }).sort({ createdAt: -1 }).select("status openedAt").lean(),
  ]);

  const messages = [];
  for (const e of fiche.echanges || []) {
    if (e.canal !== "whatsapp") continue;
    // La conversation du numéro principal est lue telle quelle plus bas.
    if (conv && PRINCIPAL.test(String(e.resume || ""))) continue;
    messages.push(messageDeLEchange(e, { modele: reglage.modele, fiche, logPresentation }));
  }
  if (conv) {
    for (const m of conv.messages || []) {
      messages.push({ date: m.timestamp, numero: "principal", de: m.role === "user" ? "prospect" : m.role === "admin" ? "equipe" : "robot", texte: m.content });
    }
  }
  messages.sort((a, b) => new Date(a.date) - new Date(b.date));

  const dernierPrincipal = conv ? [...(conv.messages || [])].reverse().find((m) => m.role === "user")?.timestamp : null;
  const desinscrit = Boolean(fiche.campagne?.desinscritAt);
  return {
    fiche: { _id: fiche._id, entreprise: fiche.entreprise, ville: fiche.ville, secteur: fiche.secteur, contactTel: fiche.contactTel, statut: fiche.statut },
    desinscrit,
    messages,
    prospection: desinscrit ? { ouverte: false, jusqua: null } : fenetre(fiche.campagne?.whatsappReponseAt, maintenant),
    principal: conv ? { conversationId: conv._id, status: conv.status, ...(desinscrit ? { ouverte: false, jusqua: null } : fenetre(dernierPrincipal, maintenant)) } : null,
  };
}
