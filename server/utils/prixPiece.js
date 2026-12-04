// Montants d'une pièce détachée dans la DEVISE DE SON PAYS (exploitant,
// 2026-12-03 : « zéro conversion » — lot 4a).
//
// - `SparePart.prixDevise` dit dans quelle devise sont enregistrés le prix,
//   les frais d'importation (`importInfo.feesUSD`) et les conditions de
//   livraison (`shipping.forfaitUSD`, `shipping.freeAboveUSD` et ceux de
//   chaque zone). Les noms en …USD sont historiques (renommés au lot 5).
//   Vide = pièce d'avant la conversion : montants en USD.
// - Saisie : les montants envoyés sont lus dans `body.prixDevise` si la requête
//   la précise, sinon en USD (ancien format des formulaires et des applications
//   déjà installées) — jamais devinée. Ils sont enregistrés dans la devise du
//   pays de la pièce ; une conversion n'a lieu que si la saisie arrive dans une
//   autre devise (ancien format), au taux du jour, arrondie à l'unité locale.
import { arrondirLocal } from "./montantLocal.js";
import { facteurEntre } from "./prixAnnonce.js";

const majuscule = (d) => (d ? String(d).toUpperCase() : null);
const vide = (v) => v === undefined || v === null || v === "";

/** Devise dans laquelle les montants de la pièce sont enregistrés. */
export const devisePiece = (p) => majuscule(p?.prixDevise) || "USD";

/**
 * Applique `f` à chaque montant présent dans `o` (objet de champs d'une pièce,
 * complet ou partiel). Copie : l'objet reçu n'est jamais modifié.
 */
export function transformerMontantsPiece(o, f) {
  if (!o) return o;
  const src = typeof o.toObject === "function" ? o.toObject() : o;
  const c = { ...src };
  const g = (m) => (vide(m) || !Number.isFinite(Number(m)) ? m : f(Number(m)));
  if ("price" in c) c.price = g(c.price);
  if ("priceEntered" in c) c.priceEntered = g(c.priceEntered);
  if (c.importInfo && typeof c.importInfo === "object") c.importInfo = { ...c.importInfo, feesUSD: g(c.importInfo.feesUSD) };
  if (c.shipping && typeof c.shipping === "object") {
    c.shipping = { ...c.shipping, forfaitUSD: g(c.shipping.forfaitUSD), freeAboveUSD: g(c.shipping.freeAboveUSD) };
    if (Array.isArray(c.shipping.zones)) c.shipping.zones = c.shipping.zones.map((z) => ({ ...z, forfaitUSD: g(z.forfaitUSD), freeAboveUSD: g(z.freeAboveUSD) }));
  }
  return c;
}

/** Montants de `o` passés de `de` à `vers`, arrondis à l'unité de `vers`. Lève TAUX_INDISPONIBLE. */
export async function montantsPieceVers(o, de, vers) {
  const a = majuscule(de) || "USD";
  const b = majuscule(vers) || "USD";
  if (a === b) return transformerMontantsPiece(o, (m) => arrondirLocal(m, b));
  const f = await facteurEntre(a, b);
  return transformerMontantsPiece(o, (m) => arrondirLocal(m * f, b));
}

/**
 * Champs normalisés d'une saisie (création / modification) → devise `cible`.
 * `data` : champs déjà validés (normaliserChamps) ; `body` : requête brute.
 * Renvoie les champs à enregistrer, `prixDevise` compris.
 */
export async function normaliserSaisiePiece(data, body, cible) {
  const d = majuscule(cible);
  const source = majuscule(body?.prixDevise) || "USD";
  const sortie = await montantsPieceVers(data, source, d);
  // Le montant exact tapé (ancien formulaire : `priceEntered` dans
  // `priceEntryCurrency`) fait foi quand il est déjà dans la devise cible.
  if (!body?.prixDevise && majuscule(body?.priceEntryCurrency) === d && Number(body?.priceEntered) > 0) {
    sortie.price = arrondirLocal(Number(body.priceEntered), d);
  }
  if ("price" in sortie) {
    sortie.priceEntered = sortie.price;
    sortie.priceEntryCurrency = d;
  } else {
    delete sortie.priceEntered;
    delete sortie.priceEntryCurrency;
  }
  sortie.prixDevise = d;
  sortie.currency = d;
  return sortie;
}

/**
 * `$set` qui convertit une pièce enregistrée dans une autre devise que `cible`
 * (migration, ou modification d'une ancienne pièce). null si déjà à jour.
 */
export async function conversionPiece(p, cible) {
  const d = majuscule(cible);
  if (majuscule(p?.prixDevise) === d) return null;
  const exact = majuscule(p?.priceEntryCurrency) === d && Number(p?.priceEntered) > 0;
  const champs = { price: p.price, importInfo: p.importInfo || undefined, shipping: p.shipping || undefined };
  const conv = await montantsPieceVers(champs, devisePiece(p), d);
  const set = { prixDevise: d, currency: d, priceEntryCurrency: d, price: exact ? arrondirLocal(Number(p.priceEntered), d) : conv.price };
  set.priceEntered = set.price;
  if (p.importInfo) set["importInfo.feesUSD"] = conv.importInfo.feesUSD;
  if (p.shipping) {
    set["shipping.forfaitUSD"] = conv.shipping.forfaitUSD;
    set["shipping.freeAboveUSD"] = conv.shipping.freeAboveUSD;
    if (Array.isArray(p.shipping.zones)) set["shipping.zones"] = conv.shipping.zones;
  }
  return set;
}
