// ── Données encore ouvertes, reprises dans la devise du pays (lot 5b-2) ─────
// Exploitant, 2026-12-04 (« zéro conversion », migration unique autorisée) :
//  - les enregistrements CLOS (payés, réglés, facturés, annulés, terminés)
//    restent tels quels, en dollars : ils disent ce qui a réellement été
//    facturé ;
//  - seuls les enregistrements encore OUVERTS en USD sont repris une fois dans
//    la devise du pays : réservations pas encore commencées ni réglées,
//    demandes d'assurance non payées.

/** Statuts d'une réservation qui n'a encore donné lieu à rien. */
export const STATUTS_RESERVATION_OUVERTE = ["pending", "confirmed"];

/** Montants d'une réservation, tous exprimés dans `booking.devise`. Noms
 * d'AVANT le renommage de l'étape 3b (utils/renommageReservations.js) : cette
 * migration passe avant lui et lit les documents bruts. */
export const MONTANTS_RESERVATION = [
  "alternative.proposedPrice",
  "location.deliveryFee",
  "chauffeur.supplementZoneUSD",
  "chauffeur.contrat.mensualiteUSD",
  "piece.unitPriceUSD", "piece.importFeesUSD", "piece.depositUSD", "piece.delivery.feeUSD",
  "montantBase", "montantOptions", "montantOptionsVitAuto", "montantTotal",
  "loyaltyDiscount", "commissionAmount", "serviceFeeFCFA", "cautionAmount", "partnerPayout",
  "modalitesPaiement.acompteMontant",
  "leasing.apportInitial", "leasing.mensualite", "leasing.totalLeasing",
];

const lire = (doc, chemin) => chemin.split(".").reduce((o, k) => (o == null ? undefined : o[k]), doc);
const usd = (d) => String(d || "USD").toUpperCase() === "USD";

/** Réservation encore ouverte en USD ? (ni réglée, ni acompte, ni commencée). */
export function reservationOuverteEnUSD(b) {
  return usd(b?.devise) && STATUTS_RESERVATION_OUVERTE.includes(b?.status)
    && !b?.isPaid && !b?.acompteRegleLe;
}

/**
 * → { $set } : montants d'une réservation ouverte convertis (facteur `f`
 *   USD → `devise`), arrondis dans la devise ; null si elle n'est pas
 *   concernée. La pièce garde son prix saisi (`unitPriceEntered`, déjà dans
 *   la devise de l'annonce).
 */
export function conversionReservationOuverte(b, devise, f, arrondir) {
  if (!reservationOuverteEnUSD(b) || usd(devise)) return null;
  const c = (v) => arrondir(Number(v) * f, devise);
  const $set = { devise };
  for (const chemin of MONTANTS_RESERVATION) {
    const v = lire(b, chemin);
    if (v != null && Number.isFinite(Number(v)) && Number(v) !== 0) $set[chemin] = c(v);
  }
  const echeances = b?.chauffeur?.contrat?.echeances;
  if (Array.isArray(echeances) && echeances.length) {
    $set["chauffeur.contrat.echeances"] = echeances.map((e) => ({ ...e, montantUSD: e.montantUSD != null ? c(e.montantUSD) : e.montantUSD }));
  }
  if (b?.piece && b.piece.currency == null) $set["piece.currency"] = devise;
  return { $set };
}

/**
 * Demande d'assurance non payée encore en USD → devise du client.
 * Prime et commission converties si l'admin en avait déjà proposé une.
 */
export function conversionAssuranceOuverte(r, devise, f, arrondir) {
  if (!usd(r?.devise) || r?.isPaid || r?.status === "rejected" || usd(devise)) return null;
  const c = (v) => arrondir(Number(v) * f, devise);
  const $set = { devise };
  if (r.premium != null) $set.premium = c(r.premium);
  if (r.commission?.amount != null) $set["commission.amount"] = c(r.commission.amount);
  return { $set };
}
