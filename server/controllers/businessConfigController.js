import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import logger from "../utils/logger.js";
import PricingConfig from "../models/PricingConfig.js";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";
import DiscountCampaign from "../models/DiscountCampaign.js";
import { logAction } from "../middleware/auditLog.js";
import GrilleTarifaire from "../models/GrilleTarifaire.js";
import { SECTIONS_PAIEMENT, validerSectionPaiement } from "../services/payment/configPaiement.js";
import { SECTIONS_FINANCE, validerSectionFinance } from "../services/finance/configFinance.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { synchroniserTauxDeChange } from "../services/tauxDeChangeAuto.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { etatPrestataires } from "../services/payment/gateway.js";
import { PAYMENTS_ENABLED, encaissementPourTiersOuvert } from "../config/featureFlags.js";
import { SECTIONS_VERSIONNEES, programmerModification, annulerModification, GrilleError, PREAVIS_JOURS } from "../services/grilleTarifaire.js";
import { validerGrillesPays } from "../services/pricingEngine.js";
import { etatOffre, modifierOffre, OffreError } from "../services/offreFondateur.js";

// ═══════════════════════════════════════════════════════════════════════════
// PricingConfig — patch par section (jamais le document entier d'un coup, pour
// éviter qu'un formulaire partiel n'écrase involontairement les autres
// sections — même whitelist-par-section que ImportCostConfig/COST_CONFIG_FIELDS).
// ═══════════════════════════════════════════════════════════════════════════
const SECTIONS = ["commissions", "foundingPartner", "serviceFee", "importEstimateFee", "boostsMAD", "subscriptions", "grillesPays", "services", "ads", "rentalOptionsFournisseur", "salesLead", "modalitesPaiement", "politiquesAnnulation", "activationPaiement", ...SECTIONS_FINANCE];

export const getPricingConfig = async (_req, res) => {
  try {
    const config = await PricingConfig.findOne({ key: "global" }).lean();
    if (!config) return res.status(404).json({ message: "Configuration non initialisée." });
    // Grille gratuit (2026-12-11) : absente d'un document plus ancien, on
    // affiche les valeurs par défaut — celles que pricingEngine applique.
    const d = DEFAULT_PRICING_CONFIG.commissions;
    config.commissions = {
      ...config.commissions,
      gratuit: { ...d.gratuit, ...(config.commissions?.gratuit || {}) },
      gratuitDepuis: config.commissions?.gratuitDepuis ?? d.gratuitDepuis,
      gratuitAnciensDepuis: config.commissions?.gratuitAnciensDepuis ?? d.gratuitAnciensDepuis,
    };
    res.json({ config });
  } catch (err) {
    logger.error("getPricingConfig:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/admin/business-config/prestataires ─────────────────────────────
// État réel des prestataires (clés présentes ou non) et interrupteurs généraux,
// montrés à côté de la table d'activation par pays : sans eux, cocher un
// prestataire non branché semblait « ne pas fonctionner ».
export const getEtatPrestataires = async (_req, res) => {
  res.json({
    prestataires: etatPrestataires(),
    paiementsOuverts: PAYMENTS_ENABLED,
    encaissementTiers: encaissementPourTiersOuvert(),
  });
};

export const updatePricingSection = async (req, res) => {
  try {
    const { section } = req.params;
    if (!SECTIONS.includes(section)) {
      return res.status(400).json({ message: `Section inconnue. Attendu : ${SECTIONS.join(", ")}.` });
    }
    // Commissions et grille fondateur : jamais appliquées à chaud. La
    // modification devient une version programmée, notifiée aux partenaires,
    // avec un préavis de PREAVIS_JOURS pour toute hausse (2026-10-30).
    // Corps accepté : la section seule (écran existant) ou
    // { valeur, dateEffet, motif, immediat }.
    if (SECTIONS_VERSIONNEES.includes(section)) {
      const enveloppe = req.body && typeof req.body === "object" && req.body.valeur && typeof req.body.valeur === "object";
      const { valeur, dateEffet, motif, immediat } = enveloppe ? req.body : { valeur: req.body };
      try {
        const version = await programmerModification({ section, valeur, dateEffet, motif, immediat: immediat === true, par: req.user._id });
        await logAction(req, `business_config.pricing.${section}.programmee`, "GrilleTarifaire", version._id, { version: version.version, dateEffet: version.dateEffet, changements: version.changements });
        const applique = version.statut === "appliquee";
        return res.status(applique ? 200 : 202).json({
          version,
          config: applique ? await PricingConfig.findOne({ key: "global" }).lean() : undefined,
          message: applique
            ? `Version ${version.version} appliquée (baisse immédiate). Partenaires notifiés.`
            : `Version ${version.version} programmée pour le ${new Date(version.dateEffet).toLocaleDateString("fr-FR")}. Partenaires notifiés ; la grille actuelle reste en vigueur jusque-là.`,
        });
      } catch (err) {
        if (err instanceof GrilleError) return res.status(err.status).json({ message: err.message, preavisJours: PREAVIS_JOURS });
        throw err;
      }
    }

    const before = await PricingConfig.findOne({ key: "global" }).select(section).lean();
    // Réglages de paiement (lot 7, 2026-11-28) : cohérence d'ensemble vérifiée
    // et valeurs normalisées avant enregistrement (services/payment/configPaiement.js).
    let valeur = req.body;
    if (SECTIONS_PAIEMENT.includes(section)) {
      const r = await validerSectionPaiement(section, req.body, before);
      if (r.erreurs.length) return res.status(400).json({ message: r.erreurs.join(" "), erreurs: r.erreurs });
      valeur = r.valeur;
    }
    if (section === "grillesPays") {
      const r = validerGrillesPays(req.body);
      if (r.erreurs.length) return res.status(400).json({ message: r.erreurs.join(" "), erreurs: r.erreurs });
      valeur = r.valeur;
    }
    if (SECTIONS_FINANCE.includes(section)) {
      const r = validerSectionFinance(section, req.body);
      if (r.erreurs.length) return res.status(400).json({ message: r.erreurs.join(" "), erreurs: r.erreurs });
      valeur = r.valeur;
    }
    const config = await PricingConfig.findOneAndUpdate(
      { key: "global" },
      { $set: { [section]: valeur, updatedBy: req.user._id } },
      { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await logAction(req, `business_config.pricing.${section}`, "PricingConfig", config._id, {
      before: before?.[section] ?? null, after: config[section],
    });
    // Coordonnées bancaires : changer le RIB est le premier geste qu'un compte
    // administrateur compromis ferait. Tous les administrateurs sont avertis,
    // en plus du journal d'audit.
    if (section === "coordonneesBancaires") {
      notifyAdmins(
        "warning",
        "Coordonnées bancaires de VIT GLOBAL modifiées",
        `${req.user.firstName || "Un administrateur"} ${req.user.lastName || ""} a modifié les coordonnées de virement affichées aux partenaires. Vérifiez-les dans Configuration métier.`.replace(/\s+/g, " "),
        "/admin?tab=business_config"
      ).catch(nonBloquant("businessConfigController"));
    }
    res.json({ config, message: "Configuration enregistrée." });
  } catch (err) {
    if (err?.name === "ValidationError" || err?.name === "CastError") {
      return res.status(400).json({ message: `Valeur refusée : ${Object.values(err.errors || {}).map((e) => e.message).join(" ; ") || err.message}` });
    }
    logger.error("updatePricingSection:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Versions de la grille (préavis, 2026-10-30) ────────────────────────────
export const listerVersionsGrille = async (_req, res) => {
  try {
    const versions = await GrilleTarifaire.find().sort({ version: -1 }).limit(100).populate("creePar", "firstName lastName").lean();
    res.json({ versions, preavisJours: PREAVIS_JOURS });
  } catch (err) {
    logger.error("listerVersionsGrille:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const annulerVersionGrille = async (req, res) => {
  try {
    const doc = await annulerModification(req.params.id, { par: req.user._id, motif: req.body?.motif });
    await logAction(req, "business_config.pricing.grille.annulee", "GrilleTarifaire", doc._id, { version: doc.version });
    res.json({ version: doc });
  } catch (err) {
    if (err instanceof GrilleError) return res.status(err.status).json({ message: err.message });
    logger.error("annulerVersionGrille:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ExchangeRate
// ═══════════════════════════════════════════════════════════════════════════
export const getExchangeRates = async (_req, res) => {
  try {
    const rates = await ExchangeRate.find().sort({ code: 1 }).lean();
    res.json({ rates });
  } catch (err) {
    logger.error("getExchangeRates:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

const RATE_FIELDS = ["code", "name", "symbol", "rateFromUSD", "active", "autoUpdate"];

export const upsertExchangeRate = async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ message: "Code devise requis." });
    const payload = {};
    for (const key of RATE_FIELDS) if (req.body[key] !== undefined) payload[key] = req.body[key];
    payload.updatedBy = req.user._id;

    const before = await ExchangeRate.findOne({ code: code.toUpperCase() }).lean();
    // Taux saisi à la main : la provenance le dit (sinon un taux tapé par
    // l'admin resterait attribué au fournisseur de la dernière synchronisation).
    if (payload.rateFromUSD !== undefined && Number(payload.rateFromUSD) !== before?.rateFromUSD) {
      payload.source = "manuel";
      payload.sourceAt = new Date();
    }
    const rate = await ExchangeRate.findOneAndUpdate(
      { code: code.toUpperCase() },
      payload,
      { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await logAction(req, before ? "business_config.exchange_rate.update" : "business_config.exchange_rate.create", "ExchangeRate", rate._id, { before, after: rate });
    res.json({ rate });
  } catch (err) {
    logger.error("upsertExchangeRate:", err);
    if (err.code === 11000) return res.status(409).json({ message: "Cette devise existe déjà." });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// « Mettre à jour maintenant » : même synchronisation que le planificateur
// quotidien, forcée (ignore le délai entre deux passages).
export const syncExchangeRatesNow = async (req, res) => {
  try {
    const bilan = await synchroniserTauxDeChange({ force: true });
    await logAction(req, "business_config.exchange_rate.sync", "ExchangeRate", null, { before: null, after: bilan });
    res.status(bilan.ok ? 200 : 502).json(bilan);
  } catch (err) {
    logger.error("syncExchangeRatesNow:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const deleteExchangeRate = async (req, res) => {
  try {
    const deleted = await ExchangeRate.findByIdAndDelete(req.params.id);
    await logAction(req, "business_config.exchange_rate.delete", "ExchangeRate", req.params.id, { before: deleted });
    res.json({ message: "Devise supprimée." });
  } catch (err) {
    logger.error("deleteExchangeRate:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// CountryConfig
// ═══════════════════════════════════════════════════════════════════════════
export const getCountryConfigs = async (_req, res) => {
  try {
    const countries = await CountryConfig.find().sort({ name: 1 }).lean();
    res.json({ countries });
  } catch (err) {
    logger.error("getCountryConfigs:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

const COUNTRY_FIELDS = [
  "code", "name", "flag", "defaultCurrency", "locale", "phone", "languages", "paymentMethods",
  "deliveryRatePerKm", "deliveryBaseRate", "deliveryMaxKm", "taxPercent", "active",
];

// Moyens de paiement réels disponibles sur la plateforme (voir paymentController
// .ALLOWED_METHODS) — CountryConfig.paymentMethods n'a pas d'enum au niveau schéma
// (tableau de strings libre), donc rien n'empêchait une faute de frappe admin
// ("Cash", "carte"...) de faire disparaître silencieusement TOUS les moyens de
// paiement du checkout pour ce pays (Checkout.jsx compare en exact/sensible à la
// casse). Faille réelle trouvée en audit de sécurité (2026-07) — normalisée ici,
// à l'écriture, plutôt que dans le schéma pour rester tolérant à la casse en saisie.
const VALID_PAYMENT_METHODS = ["card", "cash", "orange_money", "wave", "mtn", "moov", "paypal"];
function normalizePaymentMethods(list) {
  if (!Array.isArray(list)) return list;
  return [...new Set(list.map((m) => String(m).trim().toLowerCase()).filter((m) => VALID_PAYMENT_METHODS.includes(m)))];
}

export const upsertCountryConfig = async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ message: "Code pays requis." });
    const payload = {};
    for (const key of COUNTRY_FIELDS) if (req.body[key] !== undefined) payload[key] = req.body[key];
    if (payload.paymentMethods !== undefined) payload.paymentMethods = normalizePaymentMethods(payload.paymentMethods);
    payload.updatedBy = req.user._id;

    const before = await CountryConfig.findOne({ code: code.toUpperCase() }).lean();
    const country = await CountryConfig.findOneAndUpdate(
      { code: code.toUpperCase() },
      payload,
      { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await logAction(req, before ? "business_config.country.update" : "business_config.country.create", "CountryConfig", country._id, { before, after: country });
    res.json({ country });
  } catch (err) {
    logger.error("upsertCountryConfig:", err);
    if (err.code === 11000) return res.status(409).json({ message: "Ce pays existe déjà." });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const deleteCountryConfig = async (req, res) => {
  try {
    const deleted = await CountryConfig.findByIdAndDelete(req.params.id);
    await logAction(req, "business_config.country.delete", "CountryConfig", req.params.id, { before: deleted });
    res.json({ message: "Pays supprimé." });
  } catch (err) {
    logger.error("deleteCountryConfig:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// DiscountCampaign — codes promo abonnements/boosts (cahier des charges
// "discount campaigns"), appliqués via subscriptionController.applyDiscountCode.
// ═══════════════════════════════════════════════════════════════════════════
export const getDiscountCampaigns = async (_req, res) => {
  try {
    const campaigns = await DiscountCampaign.find().sort({ createdAt: -1 }).lean();
    res.json({ campaigns });
  } catch (err) {
    logger.error("getDiscountCampaigns:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

const DISCOUNT_FIELDS = ["code", "label", "discountPercent", "appliesTo", "startDate", "endDate", "active", "maxRedemptions"];

export const upsertDiscountCampaign = async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ message: "Code promo requis." });
    const payload = {};
    for (const key of DISCOUNT_FIELDS) if (req.body[key] !== undefined) payload[key] = req.body[key];
    payload.updatedBy = req.user._id;

    const before = await DiscountCampaign.findOne({ code: code.toUpperCase() }).lean();
    const campaign = await DiscountCampaign.findOneAndUpdate(
      { code: code.toUpperCase() },
      payload,
      { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await logAction(req, before ? "business_config.discount_campaign.update" : "business_config.discount_campaign.create", "DiscountCampaign", campaign._id, { before, after: campaign });
    res.json({ campaign });
  } catch (err) {
    logger.error("upsertDiscountCampaign:", err);
    if (err.code === 11000) return res.status(409).json({ message: "Ce code promo existe déjà." });
    res.status(500).json({ message: err.message || "Erreur serveur." });
  }
};

export const deleteDiscountCampaign = async (req, res) => {
  try {
    const deleted = await DiscountCampaign.findByIdAndDelete(req.params.id);
    await logAction(req, "business_config.discount_campaign.delete", "DiscountCampaign", req.params.id, { before: deleted });
    res.json({ message: "Campagne supprimée." });
  } catch (err) {
    logger.error("deleteDiscountCampaign:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Offre Partenaire Fondateur : ouverte / fermée (2026-12-11) ───────────────────────
// GET : état (date de fin, fermeture manuelle). PATCH : l'interrupteur de
// l'admin général — fermer, rouvrir, reconduire avec une nouvelle date.
export const getOffreFondateur = async (_req, res) => {
  try { res.json(await etatOffre()); }
  catch (err) { logger.error("getOffreFondateur:", err); res.status(500).json({ message: "Erreur serveur." }); }
};

export const updateOffreFondateur = async (req, res) => {
  try {
    const avant = await etatOffre();
    const apres = await modifierOffre({ ouverte: req.body?.ouverte, finInscriptions: req.body?.finInscriptions });
    await logAction(req, "business_config.offre_fondateur", "PricingConfig", null, { avant, apres });
    res.json({ ...apres, message: apres.ouverte
      ? `Offre Partenaire Fondateur ouverte jusqu'au ${apres.finInscriptions.toLocaleDateString("fr-FR")}.`
      : "Offre Partenaire Fondateur fermée : elle n'est plus proposée aux partenaires." });
  } catch (err) {
    if (err instanceof OffreError) return res.status(err.status).json({ message: err.message });
    logger.error("updateOffreFondateur:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
