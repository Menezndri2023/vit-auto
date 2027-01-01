// Mises en avant de tous les métiers (lot F3a, 01/01/2027).
//
// Une mise en avant porte sur UNE annonce d'un métier (véhicule, chauffeur,
// activité, pièce, annonce import-export). Elle prend effet par trois champs
// recopiés sur l'annonce (sponsoredUntil, boostLevel, boostNiveau), lus à la
// volée par les catalogues : un boost échu cesse de peser sans tâche planifiée.
//
// Classement de chaque catalogue : mise en avant en cours d'abord, puis rang
// de la formule du propriétaire (Premium 3, Pro et Fondateur 2), puis l'ordre
// habituel du catalogue (note, date). Même règle que le catalogue des véhicules.

import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { POIDS_BOOST, niveauDuPalier } from "../constants/miseEnAvant.js";

const CIBLES = {
  vehicule:   { Model: Vehicle,             proprietaire: "owner" },
  chauffeur:  { Model: Driver,              proprietaire: "owner" },
  activite:   { Model: Activity,            proprietaire: "owner" },
  piece:      { Model: SparePart,           proprietaire: "owner" },
  annonce_ie: { Model: ImportExportListing, proprietaire: "partner" },
};

export const modeleDeCible = (cible) => CIBLES[cible] || null;

/** Cible et identifiant d'une commande de mise en avant (anciennes : véhicule). */
export function cibleDe(boost) {
  const id = boost?.annonce || boost?.vehicle || null;
  return { cible: boost?.cible || (id ? "vehicule" : null), id };
}

/** Annonce du partenaire, ou null si elle n'existe pas ou ne lui appartient pas. */
export async function annonceDuPartenaire(cible, id, partnerId) {
  const m = modeleDeCible(cible);
  if (!m || !id) return null;
  return m.Model.findOne({ _id: id, [m.proprietaire]: partnerId })
    .select(`_id ${m.proprietaire} sponsoredUntil boostLevel boostNiveau`).lean();
}

/** Recopie la mise en avant sur l'annonce : c'est ce qui la rend réelle. */
export async function appliquerSurAnnonce(boost) {
  const { cible, id } = cibleDe(boost);
  const m = modeleDeCible(cible);
  if (!m || !id || !boost.endDate) return;
  await m.Model.updateOne({ _id: id }, {
    $set: { sponsoredUntil: boost.endDate, boostLevel: POIDS_BOOST[boost.tier] ?? 1, boostNiveau: niveauDuPalier(boost.tier) },
  });
}

/** Retire une mise en avant encore en cours (annulation). */
export async function retirerDeAnnonce(boost, maintenant = new Date()) {
  const { cible, id } = cibleDe(boost);
  const m = modeleDeCible(cible);
  if (!m || !id) return;
  await m.Model.updateOne({ _id: id, sponsoredUntil: { $gt: maintenant } },
    { $set: { sponsoredUntil: null, boostLevel: 0, boostNiveau: null } });
}

export const estSponsorise = (doc, maintenant = new Date()) =>
  !!doc?.sponsoredUntil && new Date(doc.sponsoredUntil) > maintenant;

/**
 * Tri stable d'une liste déjà ordonnée (note, date…) : mise en avant d'abord,
 * puis rang de formule du propriétaire. `rangs` : Map id → rang (voir
 * spotlightEngine.rangsParProprietaire).
 */
export function classerCatalogue(liste, rangs, { proprietaire = "owner", maintenant = new Date() } = {}) {
  const idDe = (d) => {
    const p = d?.[proprietaire];
    return String(p?._id || p || "");
  };
  return liste
    .map((d, i) => ({ d, i, s: estSponsorise(d, maintenant) ? (d.boostLevel || 1) : 0, r: rangs.get(idDe(d)) ?? 0 }))
    .sort((a, b) => b.s - a.s || b.r - a.r || a.i - b.i)
    .map((x) => x.d);
}

/** Étapes d'agrégation équivalentes, pour un catalogue paginé en base. */
export function etapesClassement(rangs, { proprietaire = "partner", maintenant = new Date() } = {}) {
  const parRang = new Map();
  for (const [id, r] of rangs) {
    if (!r) continue;
    if (!parRang.has(r)) parRang.set(r, []);
    parRang.get(r).push(id);
  }
  const branches = [...parRang.entries()].map(([r, ids]) => ({
    case: { $in: [{ $toString: `$${proprietaire}` }, ids] }, then: r,
  }));
  return {
    _sponsorise: { $cond: [{ $gt: ["$sponsoredUntil", maintenant] }, { $max: [{ $ifNull: ["$boostLevel", 1] }, 1] }, 0] },
    _rang: branches.length ? { $switch: { branches, default: 0 } } : { $literal: 0 },
  };
}
