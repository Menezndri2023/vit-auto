import mongoose from "mongoose";
import { getRateDetails } from "../services/currencyEngine.js";
import { ZERO_DECIMAL_CURRENCIES } from "../services/payment/montants.js";
import Vehicle from "../models/Vehicle.js";
import CountryConfig from "../models/CountryConfig.js";

// Contrat dans la DEVISE DU PAYS de l'annonce (décision de l'exploitant,
// 2026-12-03 : « la devise doit être celle du pays : Maroc dirham, Côte
// d'Ivoire CFA, France euro »). Les montants d'une réservation sont stockés en
// USD ; le contrat, document remis au client, les fige dans la devise locale au
// taux du jour de sa création, et garde le taux et sa source (décision Q4 du
// 2026-11-28 : jamais de conversion sans taux tracé). Les montants du contrat
// ne servent qu'à l'affichage (page, PDF, liste admin) : commissions et
// reversements se calculent sur la réservation, jamais sur le contrat.
//
// Devise retenue : devise figée de l'annonce, sinon devise du pays de
// l'annonce (CountryConfig), sinon dirham (le Maroc d'abord). Sans taux actif
// pour cette devise, rien n'est converti : le contrat reste en USD et le dit.
export const MONTANTS_CONTRAT = [
  "dailyRateXOF", "cautionXOF", "serviceFeeXOF", "optionsXOF", "baseXOF", "totalXOF",
  "commissionXOF", "partnerPayoutXOF", "apportInitial", "mensualite", "totalLeasing",
];

export const DEVISE_PAR_DEFAUT = "MAD";

// Au dirham près pour le dirham et les devises sans décimale (FCFA…),
// au centime pour les autres (euro…).
const arrondir = (n, devise) =>
  (devise === "MAD" || ZERO_DECIMAL_CURRENCIES.has(devise)) ? Math.round(n) : Math.round(n * 100) / 100;

/** Devise locale d'une annonce (document ou identifiant). */
export async function deviseLocaleAnnonce(vehicule) {
  let v = vehicule;
  // Identifiant, ou annonce chargée sans son pays (les populate de la
  // réservation ne demandent pas tous `country`) : on relit l'annonce.
  const id = v instanceof mongoose.Types.ObjectId || typeof v === "string" ? v
    : (v?._id && v.country === undefined && !v.currency ? v._id : null);
  if (id) v = await Vehicle.findById(id).select("currency country").lean().catch(() => null);
  if (v?.currency) return String(v.currency).toUpperCase();
  if (v?.country) {
    const pays = await CountryConfig.findOne({ code: String(v.country).toUpperCase() }).select("defaultCurrency").lean().catch(() => null);
    if (pays?.defaultCurrency) return pays.defaultCurrency.toUpperCase();
  }
  return DEVISE_PAR_DEFAUT;
}

export async function termesEnDeviseLocale(termesUSD, { deviseCible = DEVISE_PAR_DEFAUT, deviseSource = "USD" } = {}) {
  const cible = String(deviseCible || DEVISE_PAR_DEFAUT).toUpperCase();
  if (deviseSource !== "USD" || cible === "USD") return { terms: termesUSD, currency: deviseSource, tauxChange: null };
  const taux = await getRateDetails(cible).catch(() => null);
  if (!taux?.taux) return { terms: termesUSD, currency: "USD", tauxChange: null };
  const terms = { ...termesUSD };
  for (const k of MONTANTS_CONTRAT) {
    if (terms[k] != null && Number.isFinite(Number(terms[k]))) terms[k] = arrondir(Number(terms[k]) * taux.taux, cible);
  }
  return {
    terms,
    currency: cible,
    tauxChange: { de: "USD", vers: cible, taux: taux.taux, source: taux.source, tauxDu: taux.tauxDu || null },
  };
}
