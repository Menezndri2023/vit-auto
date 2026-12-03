import { getRateDetails } from "../services/currencyEngine.js";
import { ZERO_DECIMAL_CURRENCIES } from "../services/payment/montants.js";
import CountryConfig from "../models/CountryConfig.js";

// Montants écrits dans les messages envoyés aux clients et aux partenaires
// (notifications, SMS) : dans la DEVISE DU PAYS (décision de l'exploitant,
// 2026-12-03 : « Maroc dirham, Côte d'Ivoire CFA, France euro »). Affichage
// seulement : les montants stockés restent en USD, rien n'est réécrit.
// Sans taux actif pour la devise, le montant reste affiché en USD.

export const DEVISE_PAR_DEFAUT = "MAD"; // le Maroc d'abord

const SYMBOLES = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€" };

export const symboleDevise = (devise) => {
  const code = String(devise || "").toUpperCase();
  return SYMBOLES[code] || code;
};

// Au dirham près pour le dirham et les devises sans décimale (FCFA…),
// au centime pour les autres (euro…).
export const arrondirLocal = (n, devise) => {
  const code = String(devise || "").toUpperCase();
  return (code === "MAD" || ZERO_DECIMAL_CURRENCIES.has(code)) ? Math.round(n) : Math.round(n * 100) / 100;
};

/** « 1 250 DH », « 12,50 € », « 50 000 FCFA ». */
export function formaterMontant(montant, devise) {
  const n = arrondirLocal(Number(montant) || 0, devise);
  const texte = n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/[\u202F\u00A0]/g, " ");
  return `${texte} ${symboleDevise(devise)}`;
}

/** Devise d'un pays (CountryConfig), dirham à défaut. */
export async function deviseDuPays(pays) {
  if (!pays) return DEVISE_PAR_DEFAUT;
  const conf = await CountryConfig.findOne({ code: String(pays).toUpperCase() }).select("defaultCurrency").lean().catch(() => null);
  return conf?.defaultCurrency ? conf.defaultCurrency.toUpperCase() : DEVISE_PAR_DEFAUT;
}

/** Montant interne (USD) écrit dans la devise donnée, au taux du jour. */
export async function usdEnDevise(montantUSD, devise) {
  const cible = String(devise || DEVISE_PAR_DEFAUT).toUpperCase();
  if (cible === "USD") return formaterMontant(montantUSD, "USD");
  const taux = await getRateDetails(cible).catch(() => null);
  if (!taux?.taux) return formaterMontant(montantUSD, "USD");
  return formaterMontant(Number(montantUSD) * taux.taux, cible);
}
