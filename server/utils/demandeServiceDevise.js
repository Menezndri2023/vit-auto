// ── Demandes de service dans la devise du client (lot 5a, 2026-12-04) ───────
// Exploitant, 03/12 : « zéro conversion ». Le devis d'une demande de service
// est saisi dans la devise du pays du client (quotedAmount / quotedCurrency).
// Les demandes déjà en base (devis en USD, montants saisis en …USD dans
// `details`) sont reprises UNE fois dans cette devise — c'est la migration
// unique autorisée.

const CLES_DETAILS = ["amount", "vehicleValue"];

/**
 * → { $set, $unset } pour une demande encore en USD, ou null s'il n'y a rien
 *   à reprendre. `f` = facteur USD → `devise`, `arrondir(v, devise)`.
 */
export function conversionDemandeService(r, devise, f, arrondir) {
  const $set = {};
  const $unset = {};
  const c = (v) => arrondir(Number(v) * f, devise);

  if (r?.quotedAmountUSD != null && r.quotedAmount == null && Number.isFinite(Number(r.quotedAmountUSD))) {
    $set.quotedAmount = c(r.quotedAmountUSD);
    $set.quotedCurrency = devise;
    $set.quotedAmountUSD = null;
    if (r.commission?.amount != null && !r.commission.devise) {
      $set["commission.amount"] = c(r.commission.amount);
      $set["commission.devise"] = devise;
    }
  }

  const d = r?.details || {};
  let detailsRepris = false;
  for (const k of CLES_DETAILS) {
    const ancien = d[`${k}USD`];
    if (ancien === undefined) continue;
    if (ancien !== "" && ancien != null && Number.isFinite(Number(ancien)) && d[k] == null) {
      $set[`details.${k}`] = c(ancien);
      detailsRepris = true;
    }
    $unset[`details.${k}USD`] = "";
  }
  if (detailsRepris && !d.devise) $set["details.devise"] = devise;

  if (!Object.keys($set).length && !Object.keys($unset).length) return null;
  return { $set, $unset };
}
