// État de règlement d'une réservation (paiement, lot 1, 2026-11-28).
//
// Le reste à payer n'est JAMAIS saisi : il est calculé à partir des paiements
// réellement confirmés par un prestataire, moins ce qui a été remboursé.
// Montants dans la devise de la réservation (Booking.devise, = Payment.devise) ;
// USD pour les réservations d'avant le lot 3b-2 (2026-12-03).
import Payment from "../../models/Payment.js";
import { fraisServiceAuReglement } from "../pricingEngine.js";

const arrondi = (n) => Math.round(Number(n || 0) * 100) / 100;

// Statuts dont le montant (moins les remboursements) est acquis.
export const STATUTS_ENCAISSES = ["completed", "partially_refunded", "refunded"];

/**
 * Total dû par le client : prix de la prestation (montantTotal) + frais de
 * service client, ligne distincte à sa charge (décision Q7). Les frais sont
 * nuls tant qu'ils sont suspendus (PricingConfig.serviceFee.actif = false).
 * La caution n'en fait jamais partie (cautionAmount, hors total).
 */
export async function totalDuClient(booking) {
  return arrondi(Number(booking.montantTotal || 0) + Number(await fraisServiceAuReglement(booking) || 0));
}

/**
 * @returns {{ totalDu, regle, rembourse, reste, mode, acompteDu, acompteRegle, natureSuivante, paiements }}
 *  natureSuivante : « integral » | « acompte » | « solde » | null (rien à payer)
 */
export async function etatReglement(booking) {
  const paiements = await Payment.find({ booking: booking._id, status: { $in: STATUTS_ENCAISSES } })
    .select("amount refundedAmount nature status createdAt").lean();
  const totalDu = await totalDuClient(booking);
  const encaisse = arrondi(paiements.reduce((s, p) => s + Number(p.amount || 0), 0));
  const rembourse = arrondi(paiements.reduce((s, p) => s + Number(p.refundedAmount || 0), 0));
  const regle = arrondi(encaisse - rembourse);
  const reste = Math.max(arrondi(totalDu - encaisse), 0);

  const m = booking.modalitesPaiement || {};
  const mode = m.mode === "acompte" && Number(m.acompteMontant) > 0 ? "acompte" : "integral";
  const acompteDu = mode === "acompte" ? Math.min(arrondi(m.acompteMontant), totalDu) : 0;
  const acompteRegle = mode === "acompte" && encaisse >= acompteDu;

  let natureSuivante = null;
  if (reste > 0) {
    if (mode === "acompte") natureSuivante = acompteRegle ? "solde" : "acompte";
    else natureSuivante = "integral";
  }
  return { totalDu, regle, encaisse, rembourse, reste, mode, acompteDu, acompteRegle, natureSuivante, paiements };
}

/**
 * Montant à demander pour une nature donnée, ou une erreur explicite.
 * Avant l'acompte, le client peut aussi tout régler d'un coup (« integral »).
 */
export function montantPourNature(etat, nature) {
  if (etat.reste <= 0) return { erreur: "Cette commande est déjà intégralement réglée." };
  if (nature === "integral") {
    if (etat.encaisse > 0) return { erreur: "Un acompte a déjà été réglé : seul le solde reste à payer." };
    return { montant: etat.reste };
  }
  if (nature === "acompte") {
    if (etat.mode !== "acompte") return { erreur: "Cette commande ne prévoit pas d'acompte." };
    if (etat.acompteRegle) return { erreur: "L'acompte est déjà réglé : seul le solde reste à payer." };
    return { montant: etat.acompteDu };
  }
  if (nature === "solde") {
    if (etat.mode !== "acompte" || !etat.acompteRegle) return { erreur: "Le solde se règle après l'acompte." };
    return { montant: etat.reste };
  }
  return { erreur: "Nature de paiement inconnue." };
}
