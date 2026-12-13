// Montants d'une annonce de véhicule dans la DEVISE DE L'ANNONCE (exploitant,
// 2026-12-03 : plus aucun prix stocké en USD — lot 2). Miroir de
// server/utils/prixAnnonce.js.
//
// `vehicle.prixDevise` dit dans quelle devise sont enregistrés pricePerDay,
// priceForSale, caution, pricePerMonth, pricePerWeek, tarifs saisonniers,
// apport/mensualité LOA et crédit, remises à montant fixe. Vide = annonce pas
// encore convertie : montants en USD.
//
// Le dollar n'est plus qu'un pivot de calcul (`rateFromUSD` du
// CurrencyContext) : `annonceEnUSD` sert aux calculs et affichages encore
// tenus en USD (estimation d'une réservation, réservations en USD jusqu'au
// lot 3). Rien n'est renvoyé au serveur en USD sans `prixDevise`.

// Fiche location complète (2026-12-12) : km supplémentaire, franchise et
// livraison sont des montants de l'annonce, dans la même devise.
export const CHAMPS_PRIX = ["pricePerDay", "priceForSale", "caution", "pricePerMonth", "pricePerWeek",
  "prixKmSup", "franchise", "livraisonForfait", "livraisonPrixKm"];
// Fiche leasing/crédit (2026-12-13) : frais de dossier, option d'achat et km
// supplémentaire sont des montants de l'offre, dans la devise de l'annonce.
const CHAMPS_FINANCEMENT = ["apportInitial", "mensualite", "fraisDossier", "optionAchat", "prixKmSup"];
const vide = (m) => m === undefined || m === null || m === "";

/** Devise dans laquelle les montants de l'annonce sont enregistrés. */
export const deviseDesPrix = (v) => (v?.prixDevise ? String(v.prixDevise).toUpperCase() : "USD");

/** Applique `f` à chaque montant de l'annonce (copie). */
export function transformerMontants(v, f) {
  if (!v) return v;
  const o = { ...v };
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
 * Copie de l'annonce avec ses montants en USD (pivot de calcul), au taux du
 * jour. `rateFromUSD(code)` : CurrencyContext. Annonce déjà en USD (ou taux
 * inconnu) : rendue telle quelle.
 */
export function annonceEnUSD(v, rateFromUSD) {
  const devise = deviseDesPrix(v);
  if (devise === "USD") return v;
  const t = rateFromUSD?.(devise);
  if (!t) return v;
  return transformerMontants(v, (m) => Math.round((m / t) * 1e6) / 1e6);
}

/** Un montant de l'annonce (dans sa devise) en USD, au taux du jour. */
export function montantEnUSD(v, montant, rateFromUSD) {
  if (vide(montant)) return montant;
  const devise = deviseDesPrix(v);
  if (devise === "USD") return Number(montant);
  const t = rateFromUSD?.(devise);
  return t ? Math.round((Number(montant) / t) * 1e6) / 1e6 : Number(montant);
}

/** Un montant exprimé en USD ramené dans la devise de l'annonce. */
export function usdVersDeviseAnnonce(v, montantUSD, rateFromUSD) {
  if (vide(montantUSD)) return montantUSD;
  const devise = deviseDesPrix(v);
  if (devise === "USD") return Number(montantUSD);
  const t = rateFromUSD?.(devise);
  return t ? Number(montantUSD) * t : Number(montantUSD);
}
