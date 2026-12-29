// ── Robot WhatsApp : à qui appartient chaque conversation (29/12/2026) ──────
//
// Demande de l'exploitant : l'écran « Robot WhatsApp » ne doit montrer que les
// prospects de la campagne en cours, pas tous les contacts qui écrivent au
// numéro principal. Chaque conversation reçoit une catégorie :
//   · « prospect »    — numéro d'une fiche du CRM ciblée par une campagne
//                       (métiers de la campagne de recrutement, ou fiche déjà
//                       contactée par une campagne créée dans l'admin) ;
//   · « utilisateur » — numéro d'un compte VIT AUTO (client, partenaire) ;
//   · « autre »       — tout le reste (contacts sans lien avec VIT AUTO).
// Rapprochement sur les 9 derniers chiffres (6XXXXXXXX), quel que soit le
// format saisi (06…, +212…, espaces). Aucune écriture.
import PartnerCrm from "../models/PartnerCrm.js";
import User from "../models/User.js";
import { SECTEURS_CAMPAGNE } from "./campagneRecrutement.js";

export const CATEGORIES_CONVERSATION = ["prospect", "utilisateur", "autre"];
export const cleTel = (t) => {
  const c = String(t || "").replace(/\D/g, "");
  return c.length >= 9 ? c.slice(-9) : null;
};

export async function categoriserConversations(conversations = []) {
  const cles = [...new Set(conversations.map((c) => cleTel(c.phone)).filter(Boolean))];
  if (!cles.length) return conversations.map((c) => ({ ...c, categorie: "autre", prospect: null }));
  const motif = new RegExp(`(${cles.map((k) => k.split("").join("\\D*")).join("|")})$`);

  const [fiches, comptes] = await Promise.all([
    PartnerCrm.find({
      contactTel: motif,
      $or: [
        { secteur: { $in: SECTEURS_CAMPAGNE } },
        { "campagne.code": { $nin: [null, ""] } },
        { "campagne.envoi1At": { $ne: null } },
        { "campagne.whatsappAt": { $ne: null } },
      ],
    }).select("_id entreprise secteur ville statut contactTel").lean(),
    User.find({ $or: [{ phone: motif }, { telephone: motif }] }).select("_id role phone telephone").lean(),
  ]);
  const parFiche = new Map(fiches.map((f) => [cleTel(f.contactTel), f]));
  const parCompte = new Map();
  for (const u of comptes) for (const t of [u.phone, u.telephone]) if (cleTel(t)) parCompte.set(cleTel(t), u);

  return conversations.map((c) => {
    const k = cleTel(c.phone);
    const f = k && parFiche.get(k);
    if (f) return { ...c, categorie: "prospect", prospect: { _id: f._id, entreprise: f.entreprise, secteur: f.secteur, ville: f.ville, statut: f.statut } };
    if (k && parCompte.has(k)) return { ...c, categorie: "utilisateur", prospect: null, role: parCompte.get(k).role };
    return { ...c, categorie: "autre", prospect: null };
  });
}

export function compterCategories(conversations = []) {
  const n = Object.fromEntries(CATEGORIES_CONVERSATION.map((c) => [c, 0]));
  for (const c of conversations) n[c.categorie] = (n[c.categorie] || 0) + 1;
  return n;
}
