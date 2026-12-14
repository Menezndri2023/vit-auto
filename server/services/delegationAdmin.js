// ══════════════════════════════════════════════════════════════════════════════
// DÉLÉGATION — « je prends en charge » / « confier à… » (lot 3, 2026-12-10)
//
// Règles de l'exploitant : chacun agit dans ses domaines ; seul l'admin
// général garde le plein contrôle — lui seul confie un dossier à quelqu'un,
// reprend un dossier pris par un autre, ou libère celui d'un autre.
//   • prendre  : un admin dont le poste couvre la file ; refusé si un autre
//                l'a déjà (409), sauf pour l'admin général qui le reprend ;
//   • confier  : admin général seulement, vers un admin actif qui couvre le
//                domaine — prévenu dans l'application ;
//   • libérer  : le titulaire, ou l'admin général.
// ══════════════════════════════════════════════════════════════════════════════
import mongoose from "mongoose";
import PriseEnCharge from "../models/PriseEnCharge.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { FILES_ADMIN, domainesDe } from "./monPoste.js";
import { isGeneralAdmin } from "../constants/adminScopes.js";
import logger from "../utils/logger.js";

export class DelegationError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

const H = 60 * 60 * 1000;
const nomDe = (u) => (u ? `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || "Administrateur" : null);
const fileDe = (cle) => FILES_ADMIN.find((f) => f.cle === cle) || null;
const couvre = (user, f) => { const d = domainesDe(user); return d === null || d.includes(f.domaine); };

function fileAutorisee(user, cle) {
  const f = fileDe(cle);
  if (!f) throw new DelegationError(404, "File inconnue.", "FILE_INCONNUE");
  if (!couvre(user, f)) throw new DelegationError(403, "Ce dossier ne relève pas de votre poste.", "HORS_POSTE");
  return f;
}

function idValide(ref) {
  if (!mongoose.isValidObjectId(ref)) throw new DelegationError(400, "Dossier invalide.", "REF_INVALIDE");
  return new mongoose.Types.ObjectId(String(ref));
}

// Le dossier est-il toujours dans sa file (donc encore à traiter) ?
async function encoreEnFile(f, ref, now = new Date()) {
  return !!(await f.modele.exists({ $and: [f.filtre(now), { _id: ref }] }));
}

// Libellé court et neutre d'un dossier (pas de coordonnées).
const CHAMPS_LIBELLE = "reference title titre companyName raisonSociale firstName lastName subject sujet nom marque modele";
export function libelleDossier(d) {
  if (!d) return "Dossier";
  const nom = [d.firstName, d.lastName].filter(Boolean).join(" ");
  // Le nom d'abord (chauffeur, KYC) ; une annonce n'en a pas et prend son titre.
  return d.reference || nom || d.title || d.titre || d.companyName || d.raisonSociale || d.subject || d.sujet
    || [d.marque, d.modele].filter(Boolean).join(" ") || d.nom || `Dossier #${String(d._id).slice(-6).toUpperCase()}`;
}

/** Les dossiers les plus anciens d'une file, avec leur prise en charge. */
export async function dossiersDeFile(user, cle, { limite = 10, now = new Date() } = {}) {
  const f = fileAutorisee(user, cle);
  const docs = await f.modele.find(f.filtre(now)).sort({ [f.date]: 1 }).limit(Math.min(Math.max(Number(limite) || 10, 1), 50))
    .select(`${CHAMPS_LIBELLE} ${f.date}`).lean();
  const prises = await PriseEnCharge.find({ file: cle, ref: { $in: docs.map((d) => d._id) } })
    .populate("admin", "firstName lastName email").populate("confiePar", "firstName lastName email").lean();
  const parRef = new Map(prises.map((p) => [String(p.ref), p]));
  const limiteRetard = now.getTime() - f.delaiH * H;
  return {
    file: { cle: f.cle, libelle: f.libelle, tab: f.tab, delaiH: f.delaiH },
    dossiers: docs.map((d) => {
      const p = parRef.get(String(d._id));
      const depuis = d[f.date] || null;
      return {
        _id: String(d._id), libelle: libelleDossier(d), depuis,
        enRetard: !!depuis && new Date(depuis).getTime() < limiteRetard,
        priseEnCharge: p ? { _id: String(p._id), admin: { _id: String(p.admin?._id), nom: nomDe(p.admin) },
          confiePar: p.confiePar ? nomDe(p.confiePar) : null, moi: String(p.admin?._id) === String(user._id), at: p.updatedAt } : null,
      };
    }),
  };
}

/** « Je prends en charge » */
export async function prendre(user, cle, refBrut, now = new Date()) {
  const f = fileAutorisee(user, cle);
  const ref = idValide(refBrut);
  if (!(await encoreEnFile(f, ref, now))) throw new DelegationError(409, "Ce dossier a déjà été traité.", "DEJA_TRAITE");
  const existante = await PriseEnCharge.findOne({ file: cle, ref }).populate("admin", "firstName lastName email").lean();
  if (existante && String(existante.admin?._id) !== String(user._id) && !isGeneralAdmin(user)) {
    throw new DelegationError(409, `Déjà pris en charge par ${nomDe(existante.admin)}.`, "DEJA_PRIS");
  }
  return PriseEnCharge.findOneAndUpdate({ file: cle, ref }, { $set: { admin: user._id, confiePar: null } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }).lean();
}

/** « Confier à… » — Direction seulement. */
export async function confier(user, cle, refBrut, adminId, note = null, now = new Date()) {
  if (!isGeneralAdmin(user)) throw new DelegationError(403, "Seule la Direction confie un dossier.", "DIRECTION_SEULEMENT");
  const f = fileAutorisee(user, cle);
  const ref = idValide(refBrut);
  if (!mongoose.isValidObjectId(adminId)) throw new DelegationError(400, "Administrateur invalide.", "ADMIN_INVALIDE");
  const cible = await User.findOne({ _id: adminId, role: "admin", isActive: { $ne: false } }).select("firstName lastName email role adminScope").lean();
  if (!cible) throw new DelegationError(404, "Administrateur introuvable ou inactif.", "ADMIN_INTROUVABLE");
  if (!couvre(cible, f)) throw new DelegationError(409, `${nomDe(cible)} n'a pas ce domaine dans son poste.`, "HORS_POSTE_CIBLE");
  if (!(await encoreEnFile(f, ref, now))) throw new DelegationError(409, "Ce dossier a déjà été traité.", "DEJA_TRAITE");
  const prise = await PriseEnCharge.findOneAndUpdate({ file: cle, ref },
    { $set: { admin: cible._id, confiePar: user._id, note: note ? String(note).slice(0, 300) : null } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }).lean();
  // Prévenir l'admin désigné, dans l'application seulement (type « info » :
  // aucun e-mail — règle du 2026-12-10, e-mails admin = alertes nécessaires).
  if (String(cible._id) !== String(user._id)) {
    const titre = "📌 Dossier qui vous est confié";
    const message = `${nomDe(user)} vous confie : ${f.libelle.toLowerCase()}${note ? ` — « ${String(note).slice(0, 120)} »` : ""}.`;
    const lien = `/admin?tab=mon_poste`;
    Notification.create({ user: cible._id, type: "info", titre, message, lien })
      .then((n) => global._io?.to(`user_${cible._id}`).emit("notification_new", { _id: n._id, type: "info", titre, message, lien, lu: false, createdAt: n.createdAt }))
      .catch((err) => logger.error("confier (notification, non bloquant) :", err.message));
  }
  return prise;
}

/** Libérer une prise en charge — son titulaire ou la Direction. */
export async function liberer(user, id) {
  if (!mongoose.isValidObjectId(id)) throw new DelegationError(400, "Prise en charge invalide.", "ID_INVALIDE");
  const p = await PriseEnCharge.findById(id).lean();
  if (!p) throw new DelegationError(404, "Prise en charge introuvable.", "INTROUVABLE");
  if (String(p.admin) !== String(user._id) && !isGeneralAdmin(user)) throw new DelegationError(403, "Seule la Direction libère le dossier d'un autre.", "DIRECTION_SEULEMENT");
  await PriseEnCharge.deleteOne({ _id: p._id });
  return { ok: true };
}

/**
 * Les dossiers pris en charge par `user` (et, pour la Direction, la
 * répartition par administrateur). Les dossiers sortis de leur file (traités)
 * sont libérés au passage.
 */
export async function mesDossiers(user, now = new Date()) {
  const general = isGeneralAdmin(user);
  const prises = await PriseEnCharge.find(general ? {} : { admin: user._id })
    .populate("admin", "firstName lastName email").populate("confiePar", "firstName lastName email").lean();
  const garder = [];
  const aLiberer = [];
  for (const p of prises) {
    const f = fileDe(p.file);
    const doc = f ? await f.modele.findOne({ $and: [f.filtre(now), { _id: p.ref }] }).select(`${CHAMPS_LIBELLE} ${f.date}`).lean() : null;
    if (!doc) { aLiberer.push(p._id); continue; }
    garder.push({
      _id: String(p._id), file: f.cle, fileLibelle: f.libelle, tab: f.tab, ref: String(p.ref), libelle: libelleDossier(doc),
      depuis: doc[f.date] || null, enRetard: !!doc[f.date] && new Date(doc[f.date]).getTime() < now.getTime() - f.delaiH * H,
      admin: { _id: String(p.admin?._id), nom: nomDe(p.admin) }, confiePar: p.confiePar ? nomDe(p.confiePar) : null,
      moi: String(p.admin?._id) === String(user._id),
    });
  }
  if (aLiberer.length) await PriseEnCharge.deleteMany({ _id: { $in: aLiberer } }).catch(() => {});
  const miens = garder.filter((g) => g.moi);
  if (!general) return { miens };
  // Répartition : qui a combien de dossiers en main.
  const parAdmin = new Map();
  for (const g of garder) {
    const e = parAdmin.get(g.admin._id) || { admin: g.admin, n: 0, enRetard: 0 };
    e.n += 1; if (g.enRetard) e.enRetard += 1;
    parAdmin.set(g.admin._id, e);
  }
  return { miens, repartition: [...parAdmin.values()].sort((a, b) => b.n - a.n), tous: garder.filter((g) => !g.moi) };
}

/** Administrateurs à qui la Direction peut confier une file. */
export async function adminsPourFile(cle) {
  const f = fileDe(cle);
  if (!f) return [];
  const admins = await User.find({ role: "admin", isActive: { $ne: false } }).select("firstName lastName email role adminScope").lean();
  return admins.filter((a) => couvre(a, f)).map((a) => ({ _id: String(a._id), nom: nomDe(a), general: isGeneralAdmin(a) }));
}
