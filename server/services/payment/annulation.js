// Annulation et remboursement (paiement, lot 8 — décision Q3 de l'exploitant,
// 2026-11-28).
//
// Trois étapes distinctes :
//   1. l'annulation (bookingController) : la réservation passe « cancelled » ;
//   2. le CALCUL (ici) : montant remboursable d'après la politique figée sur la
//      réservation — celle que le client a acceptée — et le cas d'annulation ;
//   3. l'EXÉCUTION (refundService.rembourserReservation) : seulement après
//      décision de l'équipe, avec preuve pour un remboursement manuel.
//
// Aucune politique n'est inventée : sans modèle choisi par le partenaire, ou si
// le modèle ne prévoit pas le cas, le remboursement est « à décider ».
import { etatReglement } from "./reglement.js";
import { formaterMontant } from "../../utils/montantLocal.js";

export const CAS_ANNULATION = ["client", "partenaire", "vitauto", "indisponibilite", "prestation_commencee", "solde_impaye"];
const LIBELLES = {
  client: "annulation par le client",
  partenaire: "annulation par le partenaire",
  vitauto: "annulation par VIT AUTO",
  indisponibilite: "service devenu indisponible",
  prestation_commencee: "prestation déjà commencée ou réalisée",
  solde_impaye: "défaut de règlement du solde",
};
const CHAMP_POLITIQUE = { partenaire: "partenaire", vitauto: "vitauto", indisponibilite: "indisponibilite", prestation_commencee: "prestationCommencee", solde_impaye: "soldeImpaye" };
const STATUTS_COMMENCES = ["in_progress", "client_arrived", "driver_arrived", "waiting_client_validation", "transaction_concluded", "completed"];

/** Début de la prestation, selon le service. */
export function debutPrestation(b) {
  return b?.location?.startDate || b?.chauffeur?.date || b?.activite?.date || null;
}

/**
 * Cas d'annulation, déduit de qui annule, du motif et de l'état de la
 * prestation au moment de l'annulation.
 */
export function casAnnulation({ booking, par, motif, statutAvant, maintenant = new Date() }) {
  const debut = debutPrestation(booking);
  const commencee = STATUTS_COMMENCES.includes(statutAvant) || (debut && new Date(debut) <= maintenant);
  if (motif === "solde_non_regle") return "solde_impaye";
  if (par === "admin") return "vitauto";
  if (par === "partenaire" || par === "system") return motif === "vehicule_indisponible" ? "indisponibilite" : "partenaire";
  // Chauffeur changé par la société (24/12/2026) : le client annule sans frais,
  // comme si le partenaire avait annulé — la politique « partenaire » s'applique.
  if (par === "client" && booking?.chauffeur?.intervenant?.annulationGratuite && !STATUTS_COMMENCES.includes(statutAvant)) return "partenaire";
  return commencee ? "prestation_commencee" : "client";
}

const arrondi = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * Calcule le remboursement proposé (n'écrit rien).
 * @returns {{ montant: number|null, regle: number, pct: number|null, cas: string, explication: string, aDecider: boolean }}
 */
export async function calculerRemboursement({ booking, cas, statutAvant = null, maintenant = new Date() }) {
  const etat = await etatReglement(booking);
  const regle = etat.regle;
  const base = { regle, cas, calculeLe: maintenant };
  if (regle <= 0) return { ...base, montant: 0, pct: null, aDecider: false, explication: "Aucun montant réglé en ligne : rien à rembourser." };

  const pol = booking.modalitesPaiement?.politiqueAnnulation;
  if (!pol) return { ...base, montant: null, pct: null, aDecider: true, explication: `Aucune politique d'annulation acceptée par le client (${LIBELLES[cas]}) : remboursement à décider par l'équipe.` };

  let pct = null;
  let detail = "";
  let retenue = 0;
  if (cas === "client" && booking.type === "piece") {
    // Pièce (2026-12-13) : pas de date de début, la règle suit l'expédition —
    // une annulation client n'est possible qu'avant (cancelBookingByClient).
    // Un modèle de l'admin sans ces champs : la règle commune s'en déduit par
    // son code, tout autre modèle laisse la décision à l'équipe.
    const commune = pol.code === "commune_piece";
    pct = pol.avantExpedition ?? (commune ? 100 : null);
    if (pct != null) detail = " (avant l'expédition)";
    const conserve = pol.acompteImportConserve ?? commune;
    const acompte = Number(booking.modalitesPaiement?.acompteMontant) || 0;
    if (pct != null && conserve && booking.piece?.saleMode === "import" && statutAvant === "preparing" && booking.modalitesPaiement?.mode === "acompte" && acompte > 0) {
      retenue = Math.min(acompte, regle);
      detail = " (pièce importée déjà commandée chez le fournisseur : l'acompte reste au vendeur)";
    }
  } else if (cas === "client") {
    const debut = debutPrestation(booking);
    const heures = debut ? (new Date(debut) - maintenant) / 3_600_000 : null;
    const paliers = [...(pol.client || [])].sort((a, b) => b.heuresAvantDebutMin - a.heuresAvantDebutMin);
    const palier = heures == null ? null : paliers.find((p) => heures >= p.heuresAvantDebutMin);
    if (palier) { pct = palier.remboursementPct; detail = ` (au moins ${palier.heuresAvantDebutMin} h avant le début)`; }
  } else {
    pct = pol[CHAMP_POLITIQUE[cas]] ?? null;
  }
  if (pct == null) {
    return { ...base, montant: null, pct: null, aDecider: true, explication: `La politique « ${pol.libelle} » ne prévoit pas ce cas (${LIBELLES[cas]}) : remboursement à décider par l'équipe.` };
  }

  // Frais de service client : rendus seulement si la politique le dit (Q7).
  // Les paiements couvrent prestation et frais au prorata (paymentController.preparerPaiement).
  const fraisTotal = Math.max(etat.totalDu - Number(booking.montantTotal || 0), 0);
  const fraisRegles = etat.totalDu > 0 ? arrondi(etat.encaisse * fraisTotal / etat.totalDu) : 0;
  if (fraisRegles > 0 && pol.fraisServiceRemboursables == null) {
    return { ...base, montant: null, pct, aDecider: true, explication: `La politique « ${pol.libelle} » ne dit pas si les frais de service sont remboursables : à décider par l'équipe.` };
  }
  const assiette = Math.max((pol.fraisServiceRemboursables === false ? Math.max(regle - fraisRegles, 0) : regle) - retenue, 0);
  const montant = Math.min(arrondi(assiette * pct / 100), regle);
  return { ...base, montant, pct, aDecider: false, explication: `Politique « ${pol.libelle} », ${LIBELLES[cas]}${detail} : ${pct} % de ${formaterMontant(assiette, booking.devise || "USD")} réglés.` };
}

/**
 * Étape 2 à l'annulation : calcule et ENREGISTRE la proposition de
 * remboursement sur la réservation, puis alerte l'équipe. Ne rembourse rien.
 * Jamais bloquant pour l'annulation elle-même.
 */
export async function proposerRemboursement(booking, { par, motif, statutAvant }) {
  try {
    const cas = casAnnulation({ booking, par, motif, statutAvant });
    const p = await calculerRemboursement({ booking, cas, statutAvant });
    if (!(p.regle > 0)) return p;
    const { default: Booking } = await import("../../models/Booking.js");
    await Booking.updateOne({ _id: booking._id }, { $set: { remboursementPropose: { ...p, executeLe: null } } });
    if (global._io) {
      global._io.to("admins").emit("refund_needed", {
        bookingId: booking._id.toString(), reference: booking.reference,
        montantPropose: p.montant, aDecider: p.aDecider,
        reason: p.aDecider ? `Annulation d'une commande réglée — ${p.explication}` : `Annulation d'une commande réglée — remboursement proposé : ${formaterMontant(p.montant, booking.devise || "USD")} (${p.explication}). À valider.`,
      });
    }
    return p;
  } catch (err) {
    const { default: logger } = await import("../../utils/logger.js");
    logger.error("[annulation] proposition de remboursement impossible", { bookingId: booking?._id?.toString?.(), error: err.message });
    return null;
  }
}
