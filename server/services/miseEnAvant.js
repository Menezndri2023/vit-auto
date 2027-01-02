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
import Booking from "../models/Booking.js";
import Subscription from "../models/Subscription.js";
import SalesLead from "../models/SalesLead.js";
import IETransaction from "../models/IETransaction.js";
import Notification from "../models/Notification.js";
import { POIDS_BOOST, niveauDuPalier, placesDe, PERIODE_ROTATION_MS, LIBELLES_PALIER, PACK_UNE } from "../constants/miseEnAvant.js";
import { cacheClear } from "../utils/catalogCache.js";
import logger from "../utils/logger.js";

// `vues` : compteur de visites de la fiche ; `pays` : champ pays de l'annonce
// (places comptées par pays) ; `demandes` : ce que l'annonce a reçu entre deux
// dates (réservations, commandes, demandes d'achat) — pour le bilan.
const entre = (debut, fin) => ({ $gte: debut, $lt: fin });
const CIBLES = {
  vehicule:   { Model: Vehicle, proprietaire: "owner", vues: "vues", pays: "country",
    demandes: async (id, d, f) => (await Promise.all([
      Booking.countDocuments({ vehicle: id, createdAt: entre(d, f) }),
      SalesLead.countDocuments({ vehicle: id, createdAt: entre(d, f) }),
    ])).reduce((a, b) => a + b, 0) },
  chauffeur:  { Model: Driver, proprietaire: "owner", vues: "vues", pays: "country",
    demandes: (id, d, f) => Booking.countDocuments({ driver: id, createdAt: entre(d, f) }) },
  activite:   { Model: Activity, proprietaire: "owner", vues: "vues", pays: "country",
    demandes: (id, d, f) => Booking.countDocuments({ activity: id, createdAt: entre(d, f) }) },
  piece:      { Model: SparePart, proprietaire: "owner", vues: "vues", pays: "country",
    demandes: (id, d, f) => Booking.countDocuments({ part: id, createdAt: entre(d, f) }) },
  annonce_ie: { Model: ImportExportListing, proprietaire: "partner", vues: "views", pays: "sourceCountry",
    demandes: (id, d, f) => IETransaction.countDocuments({ listing: id, createdAt: entre(d, f) }) },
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
    .select(`_id ${m.proprietaire} ${m.pays} sponsoredUntil boostLevel boostNiveau`).lean();
}

/** Pays d'une annonce (places comptées par pays). */
export const paysDeAnnonce = (cible, doc) => doc?.[modeleDeCible(cible)?.pays] || null;

/** Recopie la mise en avant sur l'annonce : c'est ce qui la rend réelle. */
// Lot F3b : relève au passage les compteurs de départ du bilan (visites,
// affichages sponsorisés) sur la commande, et vide le cache des catalogues —
// sans quoi la mise en avant n'apparaissait qu'au bout de 10 minutes.
export async function appliquerSurAnnonce(boost) {
  const { cible, id } = cibleDe(boost);
  const m = modeleDeCible(cible);
  if (!m || !id || !boost.endDate) return;
  const avant = await m.Model.findOneAndUpdate({ _id: id }, {
    $set: { sponsoredUntil: boost.endDate, boostLevel: POIDS_BOOST[boost.tier] ?? 1, boostNiveau: niveauDuPalier(boost.tier) },
  }, { new: false, projection: { [m.vues]: 1, affichagesSponsorises: 1 } }).lean();
  cacheClear();
  if (avant && boost._id) {
    await Subscription.updateOne({ "boosts._id": boost._id }, {
      $set: { "boosts.$.bilan.vuesDepart": avant[m.vues] || 0, "boosts.$.bilan.affichagesDepart": avant.affichagesSponsorises || 0 },
    }).catch((err) => logger.warn("relevé de départ du bilan (non bloquant) :", err.message));
  }
}

/** Retire une mise en avant encore en cours (annulation). */
export async function retirerDeAnnonce(boost, maintenant = new Date()) {
  const { cible, id } = cibleDe(boost);
  const m = modeleDeCible(cible);
  if (!m || !id) return;
  await m.Model.updateOne({ _id: id, sponsoredUntil: { $gt: maintenant } },
    { $set: { sponsoredUntil: null, boostLevel: 0, boostNiveau: null } });
  cacheClear();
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
  // Entre annonces mises en avant de même niveau : rotation horaire (lot F3b)
  // au lieu de l'ordre du catalogue, pour qu'aucune ne garde la tête.
  return liste
    .map((d, i) => {
      const s = estSponsorise(d, maintenant) ? (d.boostLevel || 1) : 0;
      return { d, i, s, r: rangs.get(idDe(d)) ?? 0, t: s ? cleRotation(d._id, maintenant) : 0 };
    })
    .sort((a, b) => b.s - a.s || (a.s ? a.t - b.t : 0) || b.r - a.r || a.i - b.i)
    .map((x) => x.d);
}

/**
 * Clé de rotation d'une annonce pour l'heure en cours : mélange stable pendant
 * une heure (même ordre pour tous les visiteurs, cache compris), différent à
 * l'heure suivante. Hachage FNV-1a de l'identifiant et du numéro d'heure.
 */
export function cleRotation(id, maintenant = new Date()) {
  const texte = `${String(id)}:${Math.floor(new Date(maintenant).getTime() / PERIODE_ROTATION_MS)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Brassage final (fmix32 de MurmurHash3) : sans lui, le numéro d'heure placé
  // en fin de texte ne touche presque que les bits faibles et l'ordre ne
  // tournait quasiment pas d'une heure à l'autre.
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Rotation dans une page déjà triée en base (véhicules, import-export) : chaque
 * bloc consécutif d'annonces mises en avant de même niveau (et même pays) est
 * réordonné par la clé de l'heure. Le reste de la page ne bouge pas.
 */
export function tournerSponsorises(liste, maintenant = new Date()) {
  if (!Array.isArray(liste) || liste.length < 2) return liste;
  const sponso = (d) => d?.sponsorise ?? estSponsorise(d, maintenant);
  const groupe = (d) => `${d.boostLevel || 1}|${d.country || d.sourceCountry || ""}`;
  const res = [];
  let i = 0;
  while (i < liste.length) {
    if (!sponso(liste[i])) { res.push(liste[i]); i += 1; continue; }
    let j = i + 1;
    while (j < liste.length && sponso(liste[j]) && groupe(liste[j]) === groupe(liste[i])) j += 1;
    res.push(...liste.slice(i, j).sort((a, b) => cleRotation(a._id, maintenant) - cleRotation(b._id, maintenant)));
    i = j;
  }
  return res;
}

// ── Places limitées (lot F3b) ────────────────────────────────────────────────

/**
 * Occupation d'un emplacement (niveau × métier × pays) : places, occupées, et
 * date de la prochaine place libre quand c'est complet. Les anciens paliers
 * (boostNiveau null) occupent l'accueil, où ils apparaissent encore.
 */
export async function disponibilite({ cible, niveau, pays, maintenant = new Date(), sauf = null }) {
  const m = modeleDeCible(cible);
  const places = placesDe(niveau, cible);
  if (!m || !places) return { niveau, places: 0, occupees: 0, libre: false, prochaineDateLibre: null };
  const filtre = {
    sponsoredUntil: { $gt: maintenant },
    boostNiveau: niveau === "accueil" ? { $in: ["accueil", null] } : "une",
    ...(pays ? { [m.pays]: pays } : {}),
    ...(sauf ? { _id: { $ne: sauf } } : {}),
  };
  const occupants = await m.Model.find(filtre).select("sponsoredUntil").sort({ sponsoredUntil: 1 }).lean();
  const occupees = occupants.length;
  const libre = occupees < places;
  // Prochaine date libre : la (occupees − places + 1)-ième fin la plus proche.
  const prochaineDateLibre = libre ? null : occupants[occupees - places]?.sponsoredUntil || null;
  return { niveau, places, occupees, libre, prochaineDateLibre };
}

// ── Affichages en place sponsorisée (lot F3b) ───────────────────────────────

/**
 * Compte un affichage pour chaque annonce mise en avant d'une liste servie au
 * public. Jamais bloquant, jamais attendu : la réponse ne dépend pas du compteur.
 */
export function compterAffichages(cible, liste, maintenant = new Date()) {
  const m = modeleDeCible(cible);
  if (!m || !Array.isArray(liste)) return;
  // `sponsorise` : drapeau déjà posé par les catalogues (réponses en cache comprises).
  const ids = liste.filter((d) => d?.sponsorise ?? estSponsorise(d, maintenant)).map((d) => d._id).filter(Boolean);
  if (!ids.length) return;
  m.Model.updateMany({ _id: { $in: ids } }, { $inc: { affichagesSponsorises: 1 } })
    .catch((err) => logger.warn("compteur d'affichages sponsorisés (non bloquant) :", err.message));
}

/** Même compteur pour une liste d'identifiants déjà retenus (vitrine d'accueil). */
export function compterAffichagesIds(cible, ids) {
  const m = modeleDeCible(cible);
  if (!m || !ids?.length) return;
  m.Model.updateMany({ _id: { $in: ids } }, { $inc: { affichagesSponsorises: 1 } })
    .catch((err) => logger.warn("compteur d'affichages sponsorisés (non bloquant) :", err.message));
}

// ── Bilan chiffré (lot F3b) ─────────────────────────────────────────────────

/**
 * Chiffres d'une mise en avant : visites et affichages gagnés depuis son
 * début (compteurs relevés à l'activation), demandes reçues pendant, et
 * demandes reçues sur une durée égale juste avant (point de comparaison).
 * En cours : chiffres à date. Annonce supprimée : null.
 */
export async function calculerBilan(boost, maintenant = new Date()) {
  const { cible, id } = cibleDe(boost);
  const m = modeleDeCible(cible);
  if (!m || !id || !boost.startDate || !boost.endDate) return null;
  const doc = await m.Model.findById(id).select(`${m.vues} affichagesSponsorises`).lean();
  if (!doc) return null;
  const debut = new Date(boost.startDate);
  const fin = new Date(Math.min(new Date(boost.endDate).getTime(), new Date(maintenant).getTime()));
  const duree = Math.max(0, new Date(boost.endDate).getTime() - debut.getTime());
  const [demandes, demandesAvant] = await Promise.all([
    m.demandes(id, debut, fin),
    m.demandes(id, new Date(debut.getTime() - duree), debut),
  ]);
  const b = boost.bilan || {};
  return {
    vues: Math.max(0, (doc[m.vues] || 0) - (b.vuesDepart ?? doc[m.vues] ?? 0)),
    affichages: Math.max(0, (doc.affichagesSponsorises || 0) - (b.affichagesDepart ?? doc.affichagesSponsorises ?? 0)),
    demandes,
    demandesAvant,
  };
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

// Délai après la fin pendant lequel le bilan part encore : au-delà, il reste
// consultable dans Statistiques mais n'est plus envoyé (pas de message tardif).
const FENETRE_ENVOI_BILAN_MS = 3 * 24 * 3600 * 1000;
const lienStatistiques = "/vendor/dashboard?tab=statistiques";

/** Texte du bilan de fin (exporté pour les tests et le dictionnaire de traduction). */
export function texteBilan({ libelle, titre, vues, affichages, demandes, demandesAvant }) {
  return {
    titre: "Bilan de votre mise en avant",
    message: `Votre mise en avant ${libelle} de « ${titre} » est terminée. Visites de l'annonce : ${vues} ; affichages en place sponsorisée : ${affichages} ; demandes reçues : ${demandes} (${demandesAvant} sur la même durée juste avant). Détail dans Mon espace › Statistiques.`,
  };
}

/**
 * Envoie, une seule fois, le bilan des mises en avant terminées depuis moins de
 * 3 jours (application + e-mail par le filet des notifications). Seules celles
 * dont les compteurs de départ ont été relevés (à partir du lot F3b) : un
 * bilan sans point de départ serait faux.
 */
export async function envoyerBilansMisesEnAvant(maintenant = new Date()) {
  const depuis = new Date(maintenant.getTime() - FENETRE_ENVOI_BILAN_MS);
  const subs = await Subscription.find({
    boosts: { $elemMatch: { endDate: { $gt: depuis, $lte: maintenant }, isActive: true, "bilan.vuesDepart": { $ne: null }, "bilan.envoyeLe": null } },
  }).select("vendor boosts").lean();
  let envoyes = 0;
  for (const sub of subs) {
    for (const boost of sub.boosts || []) {
      if (boost.tier === PACK_UNE || !boost.isActive || boost.bilan?.vuesDepart == null || boost.bilan?.envoyeLe) continue;
      const fin = boost.endDate ? new Date(boost.endDate) : null;
      if (!fin || fin <= depuis || fin > maintenant) continue;
      const chiffres = await calculerBilan(boost, maintenant).catch(() => null);
      // Réservation AVANT l'envoi : deux passages simultanés n'envoient jamais deux fois.
      const pris = await Subscription.updateOne(
        { _id: sub._id, boosts: { $elemMatch: { _id: boost._id, "bilan.envoyeLe": null } } },
        { $set: {
          "boosts.$.bilan.envoyeLe": maintenant, "boosts.$.bilan.calculeLe": maintenant,
          ...(chiffres ? { "boosts.$.bilan.vues": chiffres.vues, "boosts.$.bilan.affichages": chiffres.affichages, "boosts.$.bilan.demandes": chiffres.demandes, "boosts.$.bilan.demandesAvant": chiffres.demandesAvant } : {}),
        } }
      );
      if (!pris.modifiedCount || !chiffres) continue; // annonce supprimée : rien à raconter
      const { cible, id } = cibleDe(boost);
      const annonce = await modeleDeCible(cible).Model.findById(id).select("title").lean();
      const t = texteBilan({ libelle: LIBELLES_PALIER[boost.tier] || boost.tier, titre: annonce?.title || "votre annonce", ...chiffres });
      const doc = await Notification.create({ user: sub.vendor, type: "system", titre: t.titre, message: t.message, lien: lienStatistiques })
        .catch((err) => { logger.error("bilan de mise en avant (non bloquant) :", err.message); return null; });
      if (doc) {
        envoyes += 1;
        global._io?.to(`user_${sub.vendor}`).emit("notification_new", { _id: doc._id, type: doc.type, titre: t.titre, message: t.message, lien: lienStatistiques, lu: false, createdAt: doc.createdAt });
      }
    }
  }
  return { bilansMisesEnAvant: envoyes };
}

/**
 * Historique des mises en avant d'un partenaire (6 derniers mois, 30 au plus),
 * avec leurs chiffres : figés à la fin, à date pour celles en cours ; « null »
 * pour celles d'avant le relevé des compteurs (lot F3b).
 */
export async function bilansDuPartenaire(partnerId, maintenant = new Date()) {
  const sub = await Subscription.findOne({ vendor: partnerId }).select("boosts").lean();
  const depuis = new Date(maintenant.getTime() - 183 * 24 * 3600 * 1000);
  const boosts = (sub?.boosts || [])
    .filter((b) => b.tier !== PACK_UNE && b.isActive && b.startDate && new Date(b.startDate) >= depuis)
    .sort((a, b) => new Date(b.startDate) - new Date(a.startDate))
    .slice(0, 30);
  return Promise.all(boosts.map(async (b) => {
    const { cible, id } = cibleDe(b);
    const m = modeleDeCible(cible);
    const annonce = m && id ? await m.Model.findById(id).select("title").lean() : null;
    const enCours = new Date(b.endDate) > maintenant;
    const mesure = b.bilan?.vuesDepart != null;
    let chiffres = null;
    if (mesure) {
      chiffres = b.bilan?.calculeLe
        ? { vues: b.bilan.vues, affichages: b.bilan.affichages, demandes: b.bilan.demandes, demandesAvant: b.bilan.demandesAvant }
        : await calculerBilan(b, maintenant).catch(() => null);
    }
    return {
      id: String(b._id), cible, annonce: id ? String(id) : null, titre: annonce?.title || null,
      palier: b.tier, niveau: niveauDuPalier(b.tier), libelle: LIBELLES_PALIER[b.tier] || b.tier,
      debut: b.startDate, fin: b.endDate, enCours, chiffres,
    };
  }));
}
