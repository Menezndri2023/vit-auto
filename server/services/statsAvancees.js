// ══════════════════════════════════════════════════════════════════════════════
// STATISTIQUES AVANCÉES DE LA DIRECTION (lot 4, 2026-12-10)
//
// Complète le tableau de Direction (controllers/directionController.js) par
// ce qu'il ne montrait pas :
//   1. la conversion PAR PAYS ET PAR SECTEUR (demandes → acceptées →
//      finalisées, annulations, délai médian de réponse du partenaire) ;
//   2. les délais de traitement de l'ADMINISTRATION (réservations à valider,
//      KYC, et — depuis ce lot — fiches chauffeur, annonces, activités,
//      pièces, dont la décision est désormais journalisée) ;
//   3. l'activité de chaque administrateur (actions journalisées).
// Comptes de test exclus. Aucune donnée non mesurée n'est inventée : un
// délai sans mesure vaut null (« indisponible »), jamais 0.
// ══════════════════════════════════════════════════════════════════════════════
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import User from "../models/User.js";
import AuditLog from "../models/AuditLog.js";
import { idsComptesDeTest } from "../utils/comptesDeTest.js";

const MIN = 60 * 1000;
const H = 60 * MIN;

export const mediane = (v) => {
  const t = v.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!t.length) return null;
  const m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
};
const arrondi = (x, d = 1) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const ratio = (n, d) => (d ? arrondi((n / d) * 100) : null);

const STATUTS_NON_ACCEPTES = new Set(["pending", "cancelled"]);

// ── 1. Conversion par pays × secteur ────────────────────────────────────────
async function conversionParPaysSecteur(periode, test) {
  const bookings = await Booking.find({ ...(test.length ? { client: { $nin: test } } : {}), createdAt: periode })
    .select("type status vehicle driver activity part createdAt partnerNotifiedAt partnerRespondedAt").lean();

  // Pays de l'offre réservée (le pays où le service est rendu).
  const ids = { vehicle: new Set(), driver: new Set(), activity: new Set(), part: new Set() };
  for (const b of bookings) for (const k of Object.keys(ids)) if (b[k]) ids[k].add(String(b[k]));
  const lire = async (Modele, set) => (set.size ? Modele.find({ _id: { $in: [...set] } }).select("country").lean() : []);
  const [veh, drv, act, prt] = await Promise.all([
    lire(Vehicle, ids.vehicle), lire(Driver, ids.driver), lire(Activity, ids.activity), lire(SparePart, ids.part),
  ]);
  const pays = new Map([...veh, ...drv, ...act, ...prt].map((d) => [String(d._id), d.country || null]));
  const paysDe = (b) => pays.get(String(b.vehicle || b.driver || b.activity || b.part || "")) || "—";

  const lignes = new Map();
  for (const b of bookings) {
    const cle = `${paysDe(b)}|${b.type || "—"}`;
    const l = lignes.get(cle) || { pays: paysDe(b), secteur: b.type || "—", demandes: 0, acceptees: 0, finalisees: 0, annulees: 0, delais: [] };
    l.demandes += 1;
    if (!STATUTS_NON_ACCEPTES.has(b.status)) l.acceptees += 1;
    if (b.status === "completed") l.finalisees += 1;
    if (b.status === "cancelled") l.annulees += 1;
    if (b.partnerRespondedAt) {
      const d = new Date(b.partnerRespondedAt) - new Date(b.partnerNotifiedAt || b.createdAt);
      if (d >= 0) l.delais.push(d / MIN);
    }
    lignes.set(cle, l);
  }
  return [...lignes.values()]
    .map(({ delais, ...l }) => ({
      ...l,
      tauxAcceptation: ratio(l.acceptees, l.demandes),
      tauxFinalisation: ratio(l.finalisees, l.demandes),
      delaiReponseMedianMin: arrondi(mediane(delais), 0),
    }))
    .sort((a, b) => b.demandes - a.demandes || String(a.pays).localeCompare(String(b.pays)));
}

// ── 2. Délais de traitement de l'administration ────────────────────────────
const resume = (delaisMs) => {
  const h = delaisMs.filter((x) => x >= 0).map((x) => x / H);
  return { n: h.length, medianeH: arrondi(mediane(h)), maxH: h.length ? arrondi(Math.max(...h)) : null };
};

async function delaisAdministration(periode) {
  // Réservations soumises à validation : date de décision enregistrée.
  const resas = await Booking.find({ "adminValidation.validatedAt": periode })
    .select("createdAt adminValidation.validatedAt").lean();

  // KYC : décision journalisée (kyc.verifie / kyc.refuse) ; attente depuis la soumission.
  const kycLogs = await AuditLog.find({ action: { $in: ["kyc.verifie", "kyc.refuse"] }, createdAt: periode })
    .select("resourceId createdAt").lean();
  const kycUsers = kycLogs.length
    ? await User.find({ _id: { $in: kycLogs.map((l) => l.resourceId).filter(Boolean) } }).select("kycSubmittedAt").lean() : [];
  const soumis = new Map(kycUsers.map((u) => [String(u._id), u.kycSubmittedAt]));

  // Modération (journalisée depuis le 2026-12-10, middleware journaliserModeration).
  const modLogs = await AuditLog.find({ action: "moderation.decision", createdAt: periode }).select("resource resourceId createdAt").lean();
  const MODELES = { Driver, Vehicle, Activity, SparePart };
  const parRessource = {};
  for (const l of modLogs) (parRessource[l.resource] ||= []).push(l);
  const delaisMod = {};
  for (const [res, logs] of Object.entries(parRessource)) {
    const M = MODELES[res];
    if (!M) continue;
    const docs = await M.find({ _id: { $in: logs.map((l) => l.resourceId).filter(Boolean) } }).select("createdAt").lean();
    const crees = new Map(docs.map((d) => [String(d._id), d.createdAt]));
    delaisMod[res] = logs.map((l) => (crees.get(String(l.resourceId)) ? new Date(l.createdAt) - new Date(crees.get(String(l.resourceId))) : NaN));
  }

  return [
    { cle: "reservations", libelle: "Réservations à valider", ...resume(resas.map((b) => new Date(b.adminValidation.validatedAt) - new Date(b.createdAt))) },
    { cle: "kyc", libelle: "Identités (KYC)", ...resume(kycLogs.map((l) => (soumis.get(String(l.resourceId)) ? new Date(l.createdAt) - new Date(soumis.get(String(l.resourceId))) : NaN))) },
    { cle: "chauffeurs", libelle: "Profils chauffeur", ...resume(delaisMod.Driver || []) },
    { cle: "annonces", libelle: "Annonces véhicule", ...resume(delaisMod.Vehicle || []) },
    { cle: "activites", libelle: "Activités de loisirs", ...resume(delaisMod.Activity || []) },
    { cle: "pieces", libelle: "Pièces détachées", ...resume(delaisMod.SparePart || []) },
  ];
}

// ── 3. Activité de chaque administrateur ────────────────────────────────────
async function activiteAdmins(periode) {
  const lignes = await AuditLog.aggregate([
    { $match: { userRole: "admin", createdAt: periode, userId: { $ne: null } } },
    { $group: { _id: { u: "$userId", a: "$action" }, n: { $sum: 1 }, dernier: { $max: "$createdAt" } } },
  ]);
  const parAdmin = new Map();
  for (const l of lignes) {
    const k = String(l._id.u);
    const e = parAdmin.get(k) || { _id: k, actions: 0, dernier: null, detail: [] };
    e.actions += l.n;
    e.detail.push({ action: l._id.a, n: l.n });
    if (!e.dernier || l.dernier > e.dernier) e.dernier = l.dernier;
    parAdmin.set(k, e);
  }
  const admins = await User.find({ _id: { $in: [...parAdmin.keys()] } }).select("firstName lastName email").lean();
  const nom = new Map(admins.map((a) => [String(a._id), `${a.firstName || ""} ${a.lastName || ""}`.trim() || a.email || "Administrateur"]));
  return [...parAdmin.values()]
    .map((e) => ({ admin: nom.get(e._id) || "Compte supprimé", actions: e.actions, dernier: e.dernier,
      principales: e.detail.sort((a, b) => b.n - a.n).slice(0, 3) }))
    .sort((a, b) => b.actions - a.actions);
}

export async function calculerStatsAvancees({ depuis = null, jusqua = null } = {}) {
  const fin = jusqua || new Date();
  const debut = depuis || new Date(fin.getFullYear(), fin.getMonth() - 11, 1);
  const periode = { $gte: debut, $lte: fin };
  const test = await idsComptesDeTest();
  const [conversion, delaisAdmin, admins] = await Promise.all([
    conversionParPaysSecteur(periode, test), delaisAdministration(periode), activiteAdmins(periode),
  ]);
  return { periode: { debut, fin }, conversion, delaisAdmin, admins };
}
