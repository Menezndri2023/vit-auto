// Tarifs des CHAUFFEURS et des ACTIVITÉS dans la devise de leur pays
// (exploitant, 2026-12-03 : « zéro conversion » — lot 3b-1). Même principe
// que server/utils/prixAnnonce.js pour les véhicules (lot 2).
//
// - `prixDevise` (Driver, Activity) dit dans quelle devise sont enregistrés
//   leurs montants (liste SPEC ci-dessous). Vide = fiche d'avant la
//   conversion : montants en USD, lus comme tels.
// - `zonesTarifaires[].supplement` et `forfaitTransfert.prix` sont dans
//   `prixDevise` (ex-supplementUSD / prixUSD, renommés au lot 5b étape 3c ;
//   les anciens noms restent compris en entrée, voir `nomsActuelsTarifs`).
// - Saisie : le montant TAPÉ (`<champ>Entered` + `priceEntryCurrency`) fait
//   foi. Un montant envoyé seul est lu dans `body.prixDevise` si la requête la
//   précise, sinon en USD (ancien format, applications mobiles installées).
// - `tarifsEnUSD` : copie en USD pour les calculs de réservation encore tenus
//   en USD jusqu'au lot 3b-2 — rien n'est enregistré, comme `annonceEnUSD`.
import { arrondirLocal } from "./montantLocal.js";
import { facteurEntre, tauxUSD } from "./prixAnnonce.js";

const majuscule = (d) => (d ? String(d).toUpperCase() : null);
const vide = (v) => v === undefined || v === null || v === "";
const nombre = (v) => !vide(v) && Number.isFinite(Number(v));

// simples : [champ, champ du montant tapé | null]
// listes  : [tableau, champ du montant, champ du montant tapé | null]
// objets  : [objet, champ du montant, champ du montant tapé | null]
export const SPEC = {
  chauffeur: {
    simples: [["tarif", "tarifEntered"], ["tarifDemiJournee", "tarifDemiJourneeEntered"], ["tarifHeure", "tarifHeureEntered"], ["tarifMois", "tarifMoisEntered"], ["tarifHeureSup", "tarifHeureSupEntered"]],
    listes: [["zonesTarifaires", "supplement", "supplementEntered"]],
    objets: [["forfaitTransfert", "prix", "prixEntered"], ["attente", "prixHeure", null]],
  },
  activite: {
    simples: [["price", "priceEntered"], ["essaiPrice", null]],
    listes: [["tarifsGroupe", "prixParPersonne", null]],
    objets: [],
  },
};

/**
 * Anciens noms reçus d'une page restée ouverte ou d'une application installée
 * (supplementUSD, prixUSD) → noms actuels. Modifie `body` sur place ; un nom
 * actuel déjà présent prime.
 */
export function nomsActuelsTarifs(body) {
  if (!body || typeof body !== "object") return body;
  if (Array.isArray(body.zonesTarifaires)) {
    body.zonesTarifaires = body.zonesTarifaires.map((z) => {
      if (!z || typeof z !== "object" || !("supplementUSD" in z)) return z;
      const { supplementUSD, ...reste } = z;
      return reste.supplement === undefined ? { ...reste, supplement: supplementUSD } : reste;
    });
  }
  const ft = body.forfaitTransfert;
  if (ft && typeof ft === "object" && "prixUSD" in ft) {
    const { prixUSD, ...reste } = ft;
    body.forfaitTransfert = reste.prix === undefined ? { ...reste, prix: prixUSD } : reste;
  }
  return body;
}

/** Devise dans laquelle les tarifs de la fiche sont enregistrés. */
export const deviseDesTarifs = (doc) => majuscule(doc?.prixDevise) || "USD";

const enObjet = (doc) => (typeof doc?.toObject === "function" ? doc.toObject() : { ...doc });

/** Copie de la fiche dont chaque montant passe par `f` (la fiche reçue n'est jamais modifiée). */
export function transformerTarifs(doc, sorte, f) {
  if (!doc) return doc;
  const spec = SPEC[sorte];
  const o = enObjet(doc);
  const g = (m) => (nombre(m) ? f(Number(m)) : m);
  for (const [c] of spec.simples) if (c in o) o[c] = g(o[c]);
  for (const [t, c] of spec.listes) if (Array.isArray(o[t])) o[t] = o[t].map((x) => ({ ...x, [c]: g(x?.[c]) }));
  for (const [ob, c] of spec.objets) if (o[ob] && typeof o[ob] === "object") o[ob] = { ...o[ob], [c]: g(o[ob][c]) };
  return o;
}

/**
 * Copie de la fiche avec ses montants en USD, au taux du jour — pour le calcul
 * d'une réservation, encore tenu en USD jusqu'au lot 3b-2. Rien n'est
 * enregistré. Une fiche déjà en USD est rendue telle quelle.
 */
export async function tarifsEnUSD(doc, sorte) {
  const devise = deviseDesTarifs(doc);
  if (!doc || devise === "USD") return doc;
  const t = await tauxUSD(devise);
  return transformerTarifs(doc, sorte, (m) => Math.round((m / t) * 1e6) / 1e6);
}

/**
 * Montants reçus d'un formulaire → montants dans `devise` (celle du pays de la
 * fiche). Ne renvoie que les champs présents dans `body`, plus `prixDevise`,
 * `priceEntryCurrency` et les montants tapés alignés.
 */
export async function normaliserSaisieTarifs(body, sorte, devise) {
  const cible = majuscule(devise);
  const spec = SPEC[sorte];
  const entree = majuscule(body?.priceEntryCurrency);
  const brute = majuscule(body?.prixDevise) || "USD";
  // Aucun prix envoyé (ex. seule la description change) : rien à convertir,
  // donc aucun taux de change à exiger (2026-12-12).
  const aDesPrix = spec.simples.some(([c, ce]) => body?.[c] !== undefined || (ce && body?.[ce] !== undefined))
    || spec.listes.some(([t]) => Array.isArray(body?.[t]))
    || spec.objets.some(([ob]) => body?.[ob] && typeof body[ob] === "object");
  if (!aDesPrix) return {};
  const fEntree = entree ? await facteurEntre(entree, cible) : 1;
  const fBrut = await facteurEntre(brute, cible);
  const conv = (m, f) => arrondirLocal(Number(m) * f, cible);
  // Montant tapé (devise de saisie) prioritaire, sinon montant brut.
  const lire = (src, c, ce) => {
    if (entree && ce && nombre(src?.[ce])) return conv(src[ce], fEntree);
    if (src?.[c] === undefined) return undefined;
    return nombre(src[c]) ? conv(src[c], fBrut) : null;
  };
  const sortie = {};
  let touche = false;

  for (const [c, ce] of spec.simples) {
    const v = lire(body, c, ce);
    if (v === undefined) continue;
    sortie[c] = v;
    if (ce) sortie[ce] = v;
    touche = true;
  }
  for (const [t, c, ce] of spec.listes) {
    if (!Array.isArray(body?.[t])) continue;
    sortie[t] = body[t].map((x) => {
      const v = lire(x, c, ce);
      const ligne = { ...x, [c]: v === undefined ? x?.[c] : v };
      if (ce) delete ligne[ce];
      return ligne;
    });
    touche = true;
  }
  for (const [ob, c, ce] of spec.objets) {
    if (!body?.[ob] || typeof body[ob] !== "object") continue;
    const v = lire(body[ob], c, ce);
    sortie[ob] = { ...body[ob], ...(v !== undefined ? { [c]: v } : {}), ...(ce && v !== undefined ? { [ce]: v } : {}) };
    touche = true;
  }
  if (touche) {
    sortie.prixDevise = cible;
    sortie.priceEntryCurrency = cible;
  }
  return sortie;
}

/**
 * Convertit une fiche enregistrée dans une autre devise (USD d'avant le
 * 2026-12-03) vers `devise`. Reprend le montant exact saisi quand il est déjà
 * dans `devise`. Renvoie le $set à appliquer, ou null si rien ne change.
 */
export async function conversionTarifsVersDevise(doc, sorte, devise) {
  const cible = majuscule(devise);
  const source = deviseDesTarifs(doc);
  if (source === cible) return null;
  const spec = SPEC[sorte];
  const f = await facteurEntre(source, cible);
  const saisieExacte = majuscule(doc.priceEntryCurrency) === cible;
  const conv = (m) => arrondirLocal(Number(m) * f, cible);
  const set = { prixDevise: cible, priceEntryCurrency: cible, currency: cible };

  for (const [c, ce] of spec.simples) {
    if (!nombre(doc[c])) continue;
    const tape = ce ? doc[ce] : null;
    set[c] = saisieExacte && nombre(tape) && Number(tape) > 0 ? Number(tape) : conv(doc[c]);
    if (ce) set[ce] = set[c];
  }
  for (const [t, c] of spec.listes) {
    if (!Array.isArray(doc[t]) || !doc[t].length) continue;
    set[t] = doc[t].map((x) => ({ ...x, [c]: nombre(x?.[c]) ? conv(x[c]) : x?.[c] }));
  }
  for (const [ob, c, ce] of spec.objets) {
    const o = doc[ob];
    if (!o || !nombre(o[c])) continue;
    const tape = ce ? o[ce] : null;
    const v = saisieExacte && nombre(tape) && Number(tape) > 0 ? Number(tape) : conv(o[c]);
    set[`${ob}.${c}`] = v;
    if (ce) set[`${ob}.${ce}`] = v;
  }
  return set;
}
