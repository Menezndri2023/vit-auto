import PartnerCrm, { STATUT_ABANDON } from "../models/PartnerCrm.js";
import { ACTION_RELANCE_AUTO } from "./campagneRecrutement.js";

// CRM lot 2 (20/12/2026) — tâches et relances.
//
// Une fiche porte UNE prochaine action (prochaineAction + nextFollowUpDate) :
// c'est la tâche. Ce module en fait la journée de l'équipe commerciale —
// en retard, aujourd'hui, 7 jours à venir — et la file des prospects à joindre
// par téléphone ou WhatsApp (sans e-mail, jamais contactés).
//
// La relance e-mail automatique de la campagne n'est pas une tâche humaine :
// tant qu'elle n'est pas partie, la fiche n'apparaît pas dans la journée.

const JOUR = 86400000;
const CHAMPS = "referenceNumber entreprise ville secteur statut contactNom contactTel contactEmail prochaineAction nextFollowUpDate assignedTo priority canalConseille lastContactDate lastContactChannel avisGoogle noteGoogle liens.ficheGoogle";
const RANG_PRIORITE = { high: 0, medium: 1, low: 2 };

const debutJourUtc = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// Fiches dont l'échéance attend une action humaine.
function filtreTaches({ jusqua, adminId, responsable }) {
  const f = {
    statut: { $ne: STATUT_ABANDON },
    nextFollowUpDate: { $ne: null, $lt: jusqua },
    // Relance automatique pas encore partie : la campagne s'en charge.
    $nor: [{ prochaineAction: ACTION_RELANCE_AUTO, "campagne.envoi2At": null, "campagne.desinscritAt": null }],
  };
  if (responsable === "moi" && adminId) f.assignedTo = adminId;
  return f;
}

export async function journee({ adminId = null, responsable = "tous", maintenant = new Date() } = {}) {
  const aujourdhui = debutJourUtc(maintenant);
  const demain = new Date(aujourdhui.getTime() + JOUR);
  const dans8j = new Date(aujourdhui.getTime() + 8 * JOUR);
  const fiches = await PartnerCrm.find(filtreTaches({ jusqua: dans8j, adminId, responsable }))
    .select(CHAMPS)
    .slice("echanges", -1) // dernier échange : le contexte de la tâche (29/12/2026)
    .populate("assignedTo", "firstName lastName")
    .sort({ nextFollowUpDate: 1 })
    .limit(600)
    .lean();
  const enRetard = [], duJour = [], aVenir = [];
  for (const f of fiches) {
    const d = new Date(f.nextFollowUpDate);
    (d < aujourdhui ? enRetard : d < demain ? duJour : aVenir).push(f);
  }
  // Dans une même journée : priorité haute d'abord.
  const parPriorite = (a, b) => (RANG_PRIORITE[a.priority] ?? 1) - (RANG_PRIORITE[b.priority] ?? 1);
  duJour.sort(parPriorite);
  return {
    enRetard, aujourdhui: duJour, aVenir,
    compteurs: { enRetard: enRetard.length, aujourdhui: duJour.length, aVenir: aVenir.length },
  };
}

// Pastille du menu : ce qui est à faire aujourd'hui, retards compris.
export async function compteurTaches({ maintenant = new Date() } = {}) {
  const demain = new Date(debutJourUtc(maintenant).getTime() + JOUR);
  return PartnerCrm.countDocuments(filtreTaches({ jusqua: demain }));
}

// Prospects jamais contactés qu'on ne peut joindre que par téléphone : pas
// d'e-mail (la campagne ne les touchera jamais), un numéro connu, aucune tâche prévue.
export async function aContacter({ metier = "", ville = "", page = 1, parPage = 30 } = {}) {
  const base = {
    statut: "LEAD",
    contactEmail: null,
    contactTel: { $nin: [null, ""] },
    "campagne.envoi1At": null,
    "campagne.desinscritAt": null,
    lastContactDate: null,
    // Une tâche déjà prévue la place dans « Ma journée », pas ici.
    nextFollowUpDate: null,
  };
  if (ville) base.ville = new RegExp(`^${ville.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  const f = metier ? { ...base, secteur: metier } : base;
  const p = Math.max(1, Number(page) || 1);
  const projection = Object.fromEntries(CHAMPS.split(" ").map((c) => [c, 1]));
  const [fiches, total, parMetier] = await Promise.all([
    PartnerCrm.aggregate([
      { $match: f },
      // Mobile (WhatsApp probable) d'abord, puis priorité, puis notoriété (avis Google).
      { $addFields: {
        _mobile: { $cond: [{ $eq: ["$canalConseille", "whatsapp"] }, 0, 1] },
        _rang: { $switch: { branches: [{ case: { $eq: ["$priority", "high"] }, then: 0 }, { case: { $eq: ["$priority", "low"] }, then: 2 }], default: 1 } },
      } },
      { $sort: { _mobile: 1, _rang: 1, avisGoogle: -1, _id: 1 } },
      { $skip: (p - 1) * parPage },
      { $limit: parPage },
      { $project: projection },
    ]),
    PartnerCrm.countDocuments(f),
    PartnerCrm.aggregate([{ $match: base }, { $group: { _id: "$secteur", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
  ]);
  return {
    fiches, total, page: p, pages: Math.max(1, Math.ceil(total / parPage)),
    parMetier: parMetier.map((g) => ({ metier: g._id || "Non renseigné", n: g.n })),
  };
}
