// Devise de la transaction et montant de règlement (paiement, lot 3 —
// décision Q4 de l'exploitant, 2026-11-28).
//
// - La devise de l'ANNONCE est la devise de référence de la transaction.
// - Un prestataire ne reçoit jamais une devise qu'il ne déclare pas prendre en
//   charge (capacites.devises).
// - S'il faut convertir, le montant converti, la devise de règlement, le taux
//   et sa source sont calculés ici, affichés au client et acceptés par lui
//   avant toute redirection : jamais de conversion silencieuse.
import Vehicle from "../../models/Vehicle.js";
import Driver from "../../models/Driver.js";
import Activity from "../../models/Activity.js";
import SparePart from "../../models/SparePart.js";
import CountryConfig from "../../models/CountryConfig.js";
import { getRateDetails } from "../currencyEngine.js";
import { arrondiDevise } from "./montants.js";

const SOURCES = { location: [Vehicle, "vehicle"], chauffeur: [Driver, "driver"], activite: [Activity, "activity"], piece: [SparePart, "part"] };

/** Devise et pays de l'annonce réservée : devise figée de l'annonce, sinon celle de son pays, sinon USD. */
export async function deviseAnnonce(booking) {
  const [Model, champ] = SOURCES[booking?.type] || [];
  const annonce = Model && booking[champ] ? await Model.findById(booking[champ]._id || booking[champ]).select("currency country").lean() : null;
  const pays = annonce?.country || null;
  let devise = (booking?.type === "piece" && booking.piece?.currency) || annonce?.currency || null;
  if (!devise && pays) devise = (await CountryConfig.findOne({ code: pays }).select("defaultCurrency").lean())?.defaultCurrency || null;
  return { devise: String(devise || "USD").toUpperCase(), pays };
}

export class DevisError extends Error {
  constructor(message, code = "DEVISE_INDISPONIBLE") { super(message); this.code = code; }
}

// Taux pour passer de `de` à `vers` (unités de `vers` pour 1 unité de `de`),
// par le pivot USD des taux VIT AUTO.
async function tauxEntre(de, vers) {
  if (de === vers) return { taux: 1, source: "même devise (aucune conversion)", tauxDu: null };
  const [a, b] = await Promise.all([getRateDetails(de), getRateDetails(vers)]);
  const manquante = !a ? de : (!b ? vers : null);
  if (manquante) throw new DevisError(`Aucun taux de change actif pour ${manquante} : paiement impossible tant qu'il n'est pas renseigné.`);
  return { taux: b.taux / a.taux, source: vers === "USD" ? a.source : b.source, tauxDu: b.tauxDu || a.tauxDu || null };
}

/**
 * Calcule le montant à régler chez le prestataire.
 * @param {{ montant: number, deviseMontant?: string, deviseTransaction: string, capacites?: object }} p
 *   montant : dans l'unité interne de la commande (deviseMontant, USD en règle générale)
 * @returns {{ transaction: {montant, devise}, reglement: {montant, devise, taux, source, tauxDu, conversion, fraisConversion} }}
 *   reglement.taux : unités de la devise de règlement pour 1 unité de deviseMontant
 */
export async function calculerReglement({ montant, montantUSD, deviseMontant = "USD", deviseTransaction, capacites }) {
  const m = Number(montant ?? montantUSD);
  const dm = String(deviseMontant || "USD").toUpperCase();
  const dt = String(deviseTransaction || dm).toUpperCase();
  const tauxTransaction = await tauxEntre(dm, dt);
  const transaction = { montant: arrondiDevise(m * tauxTransaction.taux, dt), devise: dt };

  const devisesPrestataire = capacites?.devises;
  if (!devisesPrestataire || devisesPrestataire.includes(dt)) {
    return { transaction, reglement: { ...transaction, taux: tauxTransaction.taux, source: tauxTransaction.source, tauxDu: tauxTransaction.tauxDu, conversion: false, fraisConversion: null } };
  }
  const dr = devisesPrestataire[0];
  const tauxReglement = await tauxEntre(dm, dr);
  return {
    transaction,
    reglement: {
      montant: arrondiDevise(m * tauxReglement.taux, dr), devise: dr,
      taux: tauxReglement.taux, source: tauxReglement.source, tauxDu: tauxReglement.tauxDu,
      conversion: true,
      // Aucun prestataire ne nous a communiqué ses frais de conversion : on le dit.
      fraisConversion: "Frais éventuels de conversion non communiqués par le prestataire : ils peuvent s'ajouter selon votre banque ou votre opérateur.",
    },
  };
}
