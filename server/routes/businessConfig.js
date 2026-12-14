import express from "express";
import { avecDoubleValidation } from "../services/doubleValidation.js";
import * as bc from "../controllers/businessConfigController.js";
import { authenticate, authorizeAdmin, requireAdminScope, requireAnyAdminScope, requireGeneralAdmin } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";

const router = express.Router();
const vid = validateObjectId();
const financeOnly = [authenticate, authorizeAdmin, requireAdminScope("finance")];

// ── PricingConfig (commissions, abonnements, boosts, frais de service, services, pubs) ──
// Lecture de la grille aussi pour le poste Partenaires : le message
// d'invitation de l'Offre Partenaire cite les taux EN VIGUEUR ; sans cette
// lecture il affichait des taux par défaut écrits en dur (simulation par
// poste, 14/12/2026). La modification reste réservée à la Finance.
router.get   ("/pricing",           authenticate, authorizeAdmin, requireAnyAdminScope("finance", "partners"), bc.getPricingConfig);
router.get   ("/prestataires",      ...financeOnly, bc.getEtatPrestataires);
router.get   ("/pricing/grilles",              ...financeOnly, bc.listerVersionsGrille);
router.patch ("/pricing/grilles/:id/annuler", vid, ...financeOnly, bc.annulerVersionGrille);
// Double validation (gouvernance 2026-11-30) : la grille de commissions et
// celle des partenaires fondateurs ne changent que si un second administrateur
// Direction approuve ; les autres sections restent immédiates.
router.patch ("/pricing/:section",  ...financeOnly, avecDoubleValidation("grille.commissions", bc.updatePricingSection, {
  condition: (req) => ["commissions", "foundingPartner"].includes(req.params.section),
  cible: (req) => `pricing.${req.params.section}`,
  resume: (req) => `Modifier la grille « ${req.params.section === "commissions" ? "commissions" : "partenaires fondateurs"} »${req.body?.motif ? ` — motif : ${String(req.body.motif).slice(0, 200)}` : ""}`,
}));

// ── Offre Partenaire : interrupteur et date de fin (admin général seul) ──
router.get   ("/offre-fondateur", ...financeOnly, bc.getOffreFondateur);
router.patch ("/offre-fondateur", authenticate, requireGeneralAdmin, bc.updateOffreFondateur);

// ── ExchangeRate ──────────────────────────────────────────────────────────
router.get   ("/exchange-rates",     ...financeOnly, bc.getExchangeRates);
router.post  ("/exchange-rates",     ...financeOnly, bc.upsertExchangeRate);
router.post  ("/exchange-rates/sync", ...financeOnly, bc.syncExchangeRatesNow);
router.delete("/exchange-rates/:id", vid, ...financeOnly, bc.deleteExchangeRate);

// ── CountryConfig ─────────────────────────────────────────────────────────
router.get   ("/countries",     ...financeOnly, bc.getCountryConfigs);
router.post  ("/countries",     ...financeOnly, bc.upsertCountryConfig);
router.delete("/countries/:id", vid, ...financeOnly, bc.deleteCountryConfig);

// ── DiscountCampaign (codes promo abonnements/boosts) ────────────────────
router.get   ("/discount-campaigns",     ...financeOnly, bc.getDiscountCampaigns);
router.post  ("/discount-campaigns",     ...financeOnly, bc.upsertDiscountCampaign);
router.delete("/discount-campaigns/:id", vid, ...financeOnly, bc.deleteDiscountCampaign);

export default router;
