import logger from "../utils/logger.js";
import { PAYMENTS_ENABLED, SEQUESTRE_IE_ACTIF, encaissementPourTiersOuvert } from "../config/featureFlags.js";
import { getActiveRates, getActiveCountries } from "../services/currencyEngine.js";
import { getConfig } from "../services/pricingEngine.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { methodesEnLigneParPays } from "../services/payment/gateway.js";

// ── GET /api/pricing/currencies (public) ────────────────────────────────────
export const getCurrencies = async (_req, res) => {
  try {
    const rates = await getActiveRates();
    res.json({ currencies: rates.map((r) => ({ code: r.code, name: r.name, symbol: r.symbol, rateFromUSD: r.rateFromUSD })) });
  } catch (err) {
    logger.error("getCurrencies:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/pricing/countries (public) ─────────────────────────────────────
export const getCountries = async (_req, res) => {
  try {
    const countries = await getActiveCountries();
    // Moyens EN LIGNE autorisés dans chaque pays (Configuration métier →
    // Paiement, « Prestataires autorisés par pays ») ; null = aucune
    // restriction. L'interface ne propose que ceux-là (CurrencyContext,
    // methodePermise) — le serveur refuse de toute façon les autres.
    const enLigne = methodesEnLigneParPays(await getConfig());
    res.json({
      countries: countries.map((c) => ({
        code: c.code, name: c.name, flag: c.flag, currency: c.defaultCurrency,
        locale: c.locale, phone: c.phone, languages: c.languages, paymentMethods: c.paymentMethods,
        methodesEnLigne: enLigne[c.code] ?? null,
      })),
    });
  } catch (err) {
    logger.error("getCountries:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/pricing/config (public — sous-ensemble visiteur) ───────────────
// Expose uniquement ce qui sert à afficher des tarifs au public (Plans.jsx,
// VendorDashboard.jsx) — pas de champ interne (updatedBy, timestamps Mongoose).
export const getPublicConfig = async (_req, res) => {
  try {
    const config = await getConfig();
    res.json({
      // Grille gratuit (2026-12-11) : valeurs par défaut si le document n'en a pas.
      commissions:     {
        ...config.commissions,
        gratuit: { ...DEFAULT_PRICING_CONFIG.commissions.gratuit, ...(config.commissions?.gratuit || {}) },
        gratuitDepuis: config.commissions?.gratuitDepuis ?? DEFAULT_PRICING_CONFIG.commissions.gratuitDepuis,
        gratuitAnciensDepuis: config.commissions?.gratuitAnciensDepuis ?? DEFAULT_PRICING_CONFIG.commissions.gratuitAnciensDepuis,
      },
      foundingPartner: config.foundingPartner,
      serviceFee:      config.serviceFee,
      subscriptions:   config.subscriptions,
      // Grilles fixes par pays (abonnements, mises en avant), devise du pays.
      grillesPays:     config.grillesPays || {},
      services:        config.services,
      ads:             config.ads,
      // Lecture seule : la logistique est une mise en relation gratuite,
      // verrouillée (models/PricingConfig.js).
      logistique:      config.logistique || { modeEconomique: "FREE_REFERRAL", commissionActive: false, taux: null, fraisMiseEnRelation: null },
      // Interrupteur unique des paiements (server/config/featureFlags.js) :
      // l'interface le lit ici plutôt que de le redéclarer, sinon les deux
      // finissent par diverger et un bouton payant redevient cliquable alors
      // que le serveur refuse toujours.
      paymentsEnabled: PAYMENTS_ENABLED,
      // Séquestre Import/Export (désactivé) : l'interface affiche le règlement direct.
      sequestreIeActif: SEQUESTRE_IE_ACTIF,
      // Encaissement pour compte de tiers (fermé) : sans lui, aucun paiement en
      // ligne d'une réservation, d'un service ou d'une assurance n'aboutit.
      encaissementTiers: encaissementPourTiersOuvert(),
    });
  } catch (err) {
    logger.error("getPublicConfig:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
