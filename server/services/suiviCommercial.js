// ═══════════════════════════════════════════════════════════════════════════
// SUIVI COMMERCIAL (audit commercial du 2026-12-06, phase 0.4)
// ═══════════════════════════════════════════════════════════════════════════
// Lecture hebdomadaire de l'entonnoir, ville par ville, pour le lancement au
// Maroc : offre de location réelle et sa complétude (caution, réservation
// instantanée), loueurs réellement actifs, demandes reçues, inscriptions et
// avis par semaine. Complète le tableau de Direction (directionController),
// qui reste la référence des montants et des conversions.
//
// Hors comptes de test et hors annonces de démonstration, comme partout.
// Une ville est celle de l'annonce (`Vehicle.ville`), regroupée sans tenir
// compte des majuscules ni des accents.
import Vehicle from "../models/Vehicle.js";
import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import Review from "../models/Review.js";
import User from "../models/User.js";
import { idsComptesDeTest } from "../utils/comptesDeTest.js";
import { partenairesReels } from "./activationPartenaire.js";
import { libelleOrigine } from "../utils/origineInscription.js";
import { entonnoirCampagnes } from "./mesureCampagne.js";

const JOUR = 864e5;
export const SEMAINES = 8;

/** Clé de regroupement d'une ville : « Tanger », « tanger », « TANGER » → « tanger ». */
export const cleVille = (v) => String(v || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Lundi 00:00 (UTC) de la semaine de `d`. */
export function debutSemaine(d) {
  const x = new Date(d);
  const decalage = (x.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() - decalage));
}

export async function calculerSuiviCommercial({ maintenant = new Date() } = {}) {
  const test = await idsComptesDeTest();
  const sansTest = (champ) => (test.length ? { [champ]: { $nin: test } } : {});
  const il7 = new Date(maintenant - 7 * JOUR);
  const il30 = new Date(maintenant - 30 * JOUR);
  const premiereSemaine = new Date(debutSemaine(maintenant) - (SEMAINES - 1) * 7 * JOUR);

  const [annonces, partenaires, reservations, essais, avis, inscrits] = await Promise.all([
    Vehicle.find({ ...sansTest("owner"), demo: { $ne: true }, status: "approved", type: "location" })
      .select("owner ville country caution instantBook available manuallyPaused").limit(0).lean(),
    partenairesReels(),
    Booking.find({ ...sansTest("client"), createdAt: { $gte: premiereSemaine } }).select("type status createdAt vehicle").lean(),
    SalesLead.countDocuments({ ...sansTest("client"), createdAt: { $gte: il30 } }),
    Review.find({ visible: true, createdAt: { $gte: premiereSemaine } }).select("createdAt").lean(),
    User.find({ ...(test.length ? { _id: { $nin: test } } : {}), role: { $in: ["client", "partenaire"] }, createdAt: { $gte: premiereSemaine } })
      .select("role createdAt origineInscription").lean(),
  ]);

  // Connexions : lues à part (CHAMPS_PARTENAIRE ne contient pas lastLogin).
  const connexions = await User.find({ _id: { $in: partenaires.map((p) => p._id) } }).select("lastLogin").lean();
  const derniere = new Map(connexions.map((u) => [String(u._id), u.lastLogin ? new Date(u.lastLogin) : null]));

  // ── Ville par ville ──────────────────────────────────────────────────────
  const villeDeAnnonce = new Map();
  const villes = new Map();
  for (const a of annonces) {
    const cle = cleVille(a.ville) || "(sans ville)";
    villeDeAnnonce.set(String(a._id), cle);
    const v = villes.get(cle) || { ville: a.ville || "(sans ville)", pays: a.country || null, annonces: 0, disponibles: 0, avecCaution: 0, reservationInstantanee: 0, loueurs: new Set(), loueursActifs7j: new Set(), demandes7j: 0, demandes30j: 0 };
    v.annonces += 1;
    if (a.available !== false && !a.manuallyPaused) v.disponibles += 1;
    if (Number(a.caution) > 0) v.avecCaution += 1;
    if (a.instantBook) v.reservationInstantanee += 1;
    v.loueurs.add(String(a.owner));
    const vu = derniere.get(String(a.owner));
    if (vu && vu >= il7) v.loueursActifs7j.add(String(a.owner));
    villes.set(cle, v);
  }
  for (const b of reservations) {
    const cle = b.vehicle ? villeDeAnnonce.get(String(b.vehicle)) : null;
    const v = cle && villes.get(cle);
    if (!v) continue;
    const t = new Date(b.createdAt);
    if (t >= il30) v.demandes30j += 1;
    if (t >= il7) v.demandes7j += 1;
  }
  const parVille = [...villes.values()]
    .map((v) => ({ ...v, loueurs: v.loueurs.size, loueursActifs7j: v.loueursActifs7j.size }))
    .sort((a, b) => b.annonces - a.annonces);

  // ── Semaine par semaine ──────────────────────────────────────────────────
  const semaines = [];
  for (let i = 0; i < SEMAINES; i++) {
    semaines.push({ semaine: new Date(premiereSemaine.getTime() + i * 7 * JOUR).toISOString().slice(0, 10), inscriptionsClients: 0, inscriptionsPartenaires: 0, reservations: 0, avis: 0 });
  }
  const ligne = (d) => semaines[Math.floor((debutSemaine(d) - premiereSemaine) / (7 * JOUR))];
  for (const u of inscrits) {
    const l = ligne(u.createdAt);
    if (l) l[u.role === "partenaire" ? "inscriptionsPartenaires" : "inscriptionsClients"] += 1;
  }
  for (const b of reservations) { const l = ligne(b.createdAt); if (l) l.reservations += 1; }

  // ── Nouveaux partenaires par origine (2026-12-16) ───────────────────────
  // Sur les 8 semaines : « partenaires » = venus de la page Devenir
  // partenaire, suivi de la source utm le cas échéant ; « direct » = sans origine.
  const parOrigine = new Map();
  for (const u of inscrits) {
    if (u.role !== "partenaire") continue;
    const cle = libelleOrigine(u.origineInscription);
    parOrigine.set(cle, (parOrigine.get(cle) || 0) + 1);
  }
  const partenairesParOrigine = [...parOrigine].map(([origine, inscriptions]) => ({ origine, inscriptions }))
    .sort((a, b) => b.inscriptions - a.inscriptions || a.origine.localeCompare(b.origine));
  for (const r of avis) { const l = ligne(r.createdAt); if (l) l.avis += 1; }
  // Entonnoir des campagnes (23/12/2026) : visites → « S'inscrire » → formulaire → comptes.
  const campagnes = await entonnoirCampagnes({ depuis: premiereSemaine });

  // ── Loueurs et complétude ────────────────────────────────────────────────
  const actifsDepuis = (date) => partenaires.filter((p) => { const d = derniere.get(String(p._id)); return d && d >= date; }).length;
  const total = annonces.length;
  const avecCaution = annonces.filter((a) => Number(a.caution) > 0).length;

  return {
    partenaires: { reels: partenaires.length, actifs7j: actifsDepuis(il7), actifs30j: actifsDepuis(il30) },
    annoncesLocation: {
      total,
      avecCaution,
      sansCaution: total - avecCaution,
      reservationInstantanee: annonces.filter((a) => a.instantBook).length,
      partCompletePct: total ? Math.round((avecCaution / total) * 1000) / 10 : null,
    },
    demandes: {
      reservations7j: reservations.filter((b) => new Date(b.createdAt) >= il7).length,
      reservations30j: reservations.filter((b) => new Date(b.createdAt) >= il30).length,
      demandesEssai30j: essais,
    },
    parVille,
    semaines,
    partenairesParOrigine,
    campagnes,
  };
}
