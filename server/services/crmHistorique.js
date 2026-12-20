import mongoose from "mongoose";
import PartnerCrm from "../models/PartnerCrm.js";
import CommunicationLog from "../models/CommunicationLog.js";
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import Booking from "../models/Booking.js";

// CRM lot 3 (20/12/2026) — fiche contact à 360° : tout ce qui s'est passé avec
// un prospect, au même endroit et dans l'ordre. Rien n'est saisi ici : chaque
// événement vient de sa source (fiche, journal d'envoi, compte partenaire).
//
// Types : creation, statut, echange, email, whatsapp, desinscription, compte.

const escapeRegex = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const MODELES = {
  crm_recrutement_1: "Campagne — présentation",
  crm_recrutement_2: "Campagne — relance",
  crm_prospection_1: "Campagne — présentation",
  crm_prospection_2: "Campagne — relance",
};
const STATUTS = {
  LEAD: "Lead", CONTACTE: "Contacté", INTERESSE: "Intéressé", QUALIFIE: "Qualifié", NEGOCIATION: "Négociation",
  INSCRIT: "Inscrit", ACTIF: "Actif", PREMIERE_TRANSACTION: "1ʳᵉ transaction", PARTENAIRE_FIDELE: "Partenaire fidèle", ABANDONNE: "Abandonné",
};
const ETAT_ENVOI = { queued: "en file", sent: "envoyé", delivered: "remis", bounced: "rejeté", complained: "signalé comme indésirable", failed: "échec", simulated: "simulé" };
const nomDe = (u) => (u ? `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || null : null);

// Numéro tel qu'il peut être écrit dans le journal d'envoi WhatsApp.
function variantesTel(tel) {
  const d = String(tel || "").replace(/\D/g, "");
  if (d.length < 8) return [];
  const local = d.startsWith("212") ? `0${d.slice(3)}` : d;
  return [...new Set([d, `+${d}`, local, tel])];
}

export async function historiqueFiche(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  const crm = await PartnerCrm.findById(id)
    .select("entreprise createdAt createdBy source refExterne statusHistory echanges campagne contactEmail contactTel linkedUserId motifAbandon")
    .lean();
  if (!crm) return null;

  const evts = [];
  evts.push({
    type: "creation", date: crm.createdAt,
    titre: crm.refExterne?.startsWith("google:") ? "Fiche importée (Google Maps)" : "Fiche créée",
    detail: crm.source || null,
  });

  // Auteurs des statuts et des échanges, en une requête.
  const ids = [...new Set([...(crm.statusHistory || []).map((h) => h.changedBy), ...(crm.echanges || []).map((e) => e.par), crm.createdBy]
    .filter(Boolean).map(String))];
  const auteurs = new Map((ids.length ? await User.find({ _id: { $in: ids } }).select("firstName lastName email").lean() : []).map((u) => [String(u._id), nomDe(u)]));

  for (const h of crm.statusHistory || []) {
    evts.push({
      type: "statut", date: h.changedAt, titre: `Statut : ${STATUTS[h.statut] || h.statut}`,
      detail: h.statut === "ABANDONNE" ? crm.motifAbandon || null : null, par: auteurs.get(String(h.changedBy)) || null,
    });
  }
  for (const e of crm.echanges || []) {
    evts.push({ type: "echange", date: e.date, canal: e.canal, titre: e.resume, par: auteurs.get(String(e.par)) || null });
  }
  if (crm.campagne?.desinscritAt) {
    evts.push({ type: "desinscription", date: crm.campagne.desinscritAt, titre: "A demandé à ne plus recevoir nos messages" });
  }

  // E-mails : ceux rattachés à la fiche, et tout envoi à son adresse.
  const ouLogs = [{ "context.crmId": String(crm._id) }];
  if (crm.contactEmail) ouLogs.push({ channel: "email", to: new RegExp(`^${escapeRegex(crm.contactEmail)}$`, "i") });
  const tels = variantesTel(crm.contactTel);
  if (tels.length) ouLogs.push({ channel: "whatsapp", to: { $in: tels } });
  const logs = await CommunicationLog.find({ $or: ouLogs })
    .select("channel template subject status errorMessage createdAt deliveredAt openedAt clickedAt")
    .sort({ createdAt: -1 }).limit(100).lean();
  for (const l of logs) {
    const wa = l.channel === "whatsapp";
    const suivi = [
      l.openedAt && `ouvert le ${new Date(l.openedAt).toLocaleDateString("fr-FR")}`,
      l.clickedAt && "lien cliqué",
    ].filter(Boolean);
    evts.push({
      type: wa ? "whatsapp" : "email", date: l.createdAt,
      titre: `${wa ? "WhatsApp" : "E-mail"} : ${MODELES[l.template] || l.subject || l.template || "message"}`,
      detail: l.subject && MODELES[l.template] ? l.subject : null,
      etat: l.openedAt ? "ouvert" : ETAT_ENVOI[l.status] || l.status,
      suivi: suivi.join(" · ") || null,
      echec: ["bounced", "complained", "failed"].includes(l.status) ? l.errorMessage || null : null,
    });
  }

  // Compte partenaire lié : les étapes réelles, calculées.
  let compte = null;
  if (crm.linkedUserId) {
    const u = await User.findById(crm.linkedUserId).select("firstName lastName email createdAt kycStatus identity.status identity.verifiedAt").lean();
    if (u) {
      compte = { _id: u._id, nom: nomDe(u), email: u.email, kycStatus: u.kycStatus };
      evts.push({ type: "compte", date: u.createdAt, titre: "Compte partenaire créé", detail: u.email });
      if (u.identity?.verifiedAt) evts.push({ type: "compte", date: u.identity.verifiedAt, titre: "Identité vérifiée" });
      const [premiere, nbAnnonces] = await Promise.all([
        Vehicle.findOne({ owner: u._id }).sort({ createdAt: 1 }).select("createdAt title marque modele").lean(),
        Vehicle.countDocuments({ owner: u._id }),
      ]);
      if (premiere) {
        evts.push({ type: "compte", date: premiere.createdAt, titre: "Première annonce publiée", detail: [premiere.marque, premiere.modele].filter(Boolean).join(" ") || premiere.title || null });
        const vehicules = await Vehicle.find({ owner: u._id }).select("_id").lean();
        const resa = await Booking.findOne({ vehicle: { $in: vehicules.map((v) => v._id) } }).sort({ createdAt: 1 }).select("createdAt status").lean();
        if (resa) evts.push({ type: "compte", date: resa.createdAt, titre: "Première demande de réservation reçue" });
      }
      compte.annonces = nbAnnonces;
    }
  }

  // Du plus récent au plus ancien ; à heure égale, la création reste le tout premier événement.
  evts.sort((a, b) => new Date(b.date) - new Date(a.date) || (a.type === "creation") - (b.type === "creation"));
  const compteurs = evts.reduce((c, e) => ((c[e.type] = (c[e.type] || 0) + 1), c), {});
  return { evenements: evts, compteurs, compte };
}

// Recherche d'un compte partenaire à lier (nom, e-mail, téléphone) — remplace
// la saisie à la main d'un identifiant technique.
export async function chercherComptes(q) {
  const t = String(q || "").trim().slice(0, 80);
  if (t.length < 2) return [];
  const re = new RegExp(escapeRegex(t), "i");
  const chiffres = t.replace(/\D/g, "");
  const ou = [{ email: re }, { firstName: re }, { lastName: re }, { "business.companyName": re }];
  if (chiffres.length >= 6) ou.push({ phone: new RegExp(chiffres.slice(-8).split("").join("\\D*")) });
  return User.find({ role: "partenaire", $or: ou })
    .select("firstName lastName email phone createdAt kycStatus")
    .sort({ createdAt: -1 }).limit(10).lean();
}
