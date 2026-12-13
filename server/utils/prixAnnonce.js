// Montants d'une annonce de véhicule dans la DEVISE DE L'ANNONCE (devise du
// pays, décision de l'exploitant du 2026-12-03 : « le USD ne devrait être
// stocké nulle part » — lot 2 : annonces et prix).
//
// - `Vehicle.prixDevise` dit dans quelle devise sont enregistrés pricePerDay,
//   priceForSale, caution, pricePerMonth, pricePerWeek, les tarifs
//   saisonniers, l'apport et la mensualité LOA / crédit et les remises à
//   montant fixe. Vide = annonce d'avant la conversion : montants en USD.
// - Le dollar n'est plus qu'un PIVOT DE CALCUL (les taux VIT AUTO sont
//   exprimés pour 1 USD) : `annonceEnUSD` sert aux calculs encore tenus en USD
//   (réservations, paiements, commissions — lot 3), sans rien enregistrer.
// - Saisie (création / modification) : le montant TAPÉ (`<champ>Entered` +
//   `priceEntryCurrency`) fait foi. Un montant envoyé seul est lu dans
//   `body.prixDevise` si la requête la précise, sinon en USD (ancien format
//   des formulaires et des applications mobiles déjà installées) — jamais
//   deviné.
import { getRateDetails } from "../services/currencyEngine.js";
import { deviseDuPays, arrondirLocal } from "./montantLocal.js";
import Vehicle from "../models/Vehicle.js";

// Fiche location complète (2026-12-12) : km supplémentaire, franchise et
// livraison sont des montants de l'annonce, dans la même devise.
export const CHAMPS_PRIX = ["pricePerDay", "priceForSale", "caution", "pricePerMonth", "pricePerWeek",
  "prixKmSup", "franchise", "livraisonForfait", "livraisonPrixKm"];
// Fiche leasing/crédit (2026-12-13) : frais de dossier, option d'achat et km
// supplémentaire sont des montants de l'offre, dans la devise de l'annonce.
const CHAMPS_FINANCEMENT = ["apportInitial", "mensualite", "fraisDossier", "optionAchat", "prixKmSup"];

const majuscule = (d) => (d ? String(d).toUpperCase() : null);
const vide = (v) => v === undefined || v === null || v === "";

/** Devise dans laquelle les montants de l'annonce sont enregistrés. */
export const deviseDesPrix = (v) => majuscule(v?.prixDevise) || "USD";

/** Devise d'une annonce : celle de son pays (règle du 2026-12-03), à défaut sa devise figée, à défaut le dirham. */
export async function deviseDeLAnnonce(v) {
  if (v?.country) return deviseDuPays(v.country);
  return majuscule(v?.currency) || majuscule(v?.priceEntryCurrency) || "MAD";
}

export class TauxIndisponible extends Error {
  constructor(devise) { super(`Aucun taux de change actif pour ${devise}.`); this.code = "TAUX_INDISPONIBLE"; this.devise = devise; }
}

/** Unités de `devise` pour 1 USD (taux VIT AUTO du jour). */
export async function tauxUSD(devise) {
  const d = majuscule(devise) || "USD";
  if (d === "USD") return 1;
  const r = await getRateDetails(d).catch(() => null);
  if (!r?.taux) throw new TauxIndisponible(d);
  return r.taux;
}

/** Facteur pour passer d'un montant en `de` à un montant en `vers`. */
export async function facteurEntre(de, vers) {
  const a = majuscule(de) || "USD";
  const b = majuscule(vers) || "USD";
  if (a === b) return 1;
  const [ta, tb] = await Promise.all([tauxUSD(a), tauxUSD(b)]);
  return tb / ta;
}

/** Applique `f` à chaque montant de l'annonce (copie : l'annonce reçue n'est jamais modifiée). */
export function transformerMontants(v, f) {
  if (!v) return v;
  const o = typeof v.toObject === "function" ? v.toObject() : { ...v };
  const g = (m) => (vide(m) || !Number.isFinite(Number(m)) ? m : f(Number(m)));
  for (const c of CHAMPS_PRIX) if (c in o) o[c] = g(o[c]);
  for (const k of ["leasing", "credit"]) {
    if (o[k] && typeof o[k] === "object") {
      o[k] = { ...o[k] };
      for (const c of CHAMPS_FINANCEMENT) if (c in o[k]) o[k][c] = g(o[k][c]);
    }
  }
  if (Array.isArray(o.seasonalRates)) o.seasonalRates = o.seasonalRates.map((r) => ({ ...r, pricePerDay: g(r.pricePerDay) }));
  if (Array.isArray(o.promotions)) o.promotions = o.promotions.map((p) => (p?.type === "fixed" ? { ...p, value: g(p.value) } : p));
  return o;
}

/**
 * Copie de l'annonce avec ses montants en USD, au taux du jour — pour les
 * calculs encore tenus en USD (montant d'une réservation, caution, commission).
 * Rien n'est enregistré. Une annonce déjà en USD est rendue telle quelle.
 */
export async function annonceEnUSD(v) {
  const devise = deviseDesPrix(v);
  if (devise === "USD") return v;
  const t = await tauxUSD(devise);
  return transformerMontants(v, (m) => Math.round((m / t) * 1e6) / 1e6);
}

/**
 * L'annonce exprimée dans `devise` (celle d'une réservation, lot 3b-2) :
 * telle quelle si c'est déjà sa devise, sinon copie convertie au taux du
 * jour (réservation d'avant le lot en USD, annonce changée de devise depuis).
 * Rien n'est enregistré.
 */
export async function annonceDansDevise(v, devise) {
  const d = String(devise || "USD").toUpperCase();
  if (!v || deviseDesPrix(v) === d) return v;
  if (d === "USD") return annonceEnUSD(v);
  const f = await facteurEntre(deviseDesPrix(v), d);
  return transformerMontants(v, (m) => m * f);
}

/** Un montant de l'annonce (champ ou valeur déjà lue) en USD, au taux du jour. */
export async function montantAnnonceEnUSD(v, montant) {
  if (vide(montant)) return montant;
  const devise = deviseDesPrix(v);
  if (devise === "USD") return Number(montant);
  return Math.round((Number(montant) / (await tauxUSD(devise))) * 1e6) / 1e6;
}

/**
 * Tarif/jour d'une annonce (document ou annonce peuplée) en USD — relit
 * l'annonce si la population n'a pas chargé sa devise : sans elle, un tarif
 * en DH serait lu comme des dollars.
 */
export async function tarifJourEnUSD(veh) {
  if (!veh) return undefined;
  const v = veh.prixDevise === undefined || veh.pricePerDay === undefined
    ? await Vehicle.findById(veh._id || veh).select("pricePerDay prixDevise").lean()
    : veh;
  return v ? montantAnnonceEnUSD(v, v.pricePerDay) : undefined;
}

/**
 * Tarif/jour de l'annonce dans la devise d'une réservation : tel quel quand
 * c'est la sienne (lot 3b-2), en USD pour une ancienne réservation en USD.
 */
export async function tarifJourDansDevise(veh, devise) {
  const d = majuscule(devise) || "USD";
  if (d === "USD") return tarifJourEnUSD(veh);
  if (!veh) return undefined;
  const v = veh.prixDevise === undefined || veh.pricePerDay === undefined
    ? await Vehicle.findById(veh._id || veh).select("pricePerDay prixDevise").lean()
    : veh;
  return v && deviseDesPrix(v) === d ? v.pricePerDay : undefined;
}

/** Un montant de l'annonce dans sa devise : { montant, devise }. */
export const montantAnnonce = (v, champ) => ({ montant: v?.[champ] ?? null, devise: deviseDesPrix(v) });

/**
 * Montants reçus d'un formulaire → montants dans la devise de l'annonce
 * (`devise`). Renvoie seulement les champs présents dans `body`, plus
 * `prixDevise`, `priceEntryCurrency` et les `<champ>Entered` alignés (le
 * montant enregistré EST le montant saisi, à la conversion près si la saisie
 * était dans une autre devise).
 */
export async function normaliserSaisiePrix(body, devise) {
  const cible = majuscule(devise);
  const entree = majuscule(body?.priceEntryCurrency);
  const brute = majuscule(body?.prixDevise) || "USD";
  const fEntree = entree ? await facteurEntre(entree, cible) : 1;
  const fBrut = await facteurEntre(brute, cible);
  const conv = (m, f) => arrondirLocal(Number(m) * f, cible);
  const sortie = {};
  let touche = false;

  for (const c of CHAMPS_PRIX) {
    const tape = body?.[`${c}Entered`];
    if (entree && !vide(tape) && Number.isFinite(Number(tape))) {
      sortie[c] = conv(tape, fEntree);
    } else if (body?.[c] !== undefined) {
      sortie[c] = vide(body[c]) || !Number.isFinite(Number(body[c])) ? null : conv(body[c], fBrut);
    } else continue;
    sortie[`${c}Entered`] = sortie[c];
    touche = true;
  }
  for (const k of ["leasing", "credit"]) {
    if (body?.[k] && typeof body[k] === "object") {
      sortie[k] = { ...body[k] };
      for (const c of CHAMPS_FINANCEMENT) {
        if (!vide(sortie[k][c]) && Number.isFinite(Number(sortie[k][c]))) sortie[k][c] = conv(sortie[k][c], fBrut);
      }
      touche = true;
    }
  }
  if (touche) {
    sortie.prixDevise = cible;
    sortie.priceEntryCurrency = cible;
  }
  return sortie;
}

/**
 * Convertit une annonce enregistrée dans une autre devise (USD d'avant le
 * 2026-12-03, ou devise d'un autre pays après un changement de pays) vers
 * `devise`. Reprend le montant exact saisi quand il est déjà dans `devise`
 * (aucune perte à l'aller-retour). Renvoie le $set à appliquer, ou null si
 * l'annonce est déjà dans cette devise.
 */
export async function conversionVersDevise(v, devise) {
  const cible = majuscule(devise);
  const source = deviseDesPrix(v);
  if (source === cible && majuscule(v.priceEntryCurrency) === cible) return null;
  const f = source === cible ? 1 : await facteurEntre(source, cible);
  const saisieExacte = majuscule(v.priceEntryCurrency) === cible;
  const conv = (m) => arrondirLocal(Number(m) * f, cible);
  const set = { prixDevise: cible, priceEntryCurrency: cible, currency: cible };

  for (const c of CHAMPS_PRIX) {
    if (vide(v[c])) continue;
    const tape = v[`${c}Entered`];
    set[c] = saisieExacte && !vide(tape) && Number(tape) > 0 ? Number(tape) : conv(v[c]);
    set[`${c}Entered`] = set[c];
  }
  for (const k of ["leasing", "credit"]) {
    if (!v[k]) continue;
    for (const c of CHAMPS_FINANCEMENT) if (!vide(v[k][c])) set[`${k}.${c}`] = conv(v[k][c]);
  }
  if (Array.isArray(v.seasonalRates) && v.seasonalRates.length) {
    set.seasonalRates = v.seasonalRates.map((r) => {
      const exact = majuscule(r.priceEntryCurrency) === cible && !vide(r.pricePerDayEntered) && Number(r.pricePerDayEntered) > 0;
      const p = exact ? Number(r.pricePerDayEntered) : conv(r.pricePerDay);
      return { ...r, pricePerDay: p, pricePerDayEntered: p, priceEntryCurrency: cible };
    });
  }
  if (Array.isArray(v.promotions) && v.promotions.some((p) => p?.type === "fixed")) {
    set.promotions = v.promotions.map((p) => (p?.type === "fixed" ? { ...p, value: conv(p.value) } : p));
  }
  return set;
}
