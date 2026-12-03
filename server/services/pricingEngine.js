import PricingConfig from "../models/PricingConfig.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import Subscription from "../models/Subscription.js";
import DiscountCampaign from "../models/DiscountCampaign.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { appliquerModificationsEchues } from "./grilleTarifaire.js";
import { getRateDetails } from "./currencyEngine.js";
import { arrondirLocal } from "../utils/montantLocal.js";

// Moteur central de tarification — remplace les constantes en dur dispersées
// dans bookingController.js (COMMISSION_RATES), ieTransactionController.js et
// server/utils/foundingPartnerRates.js. Toute règle commerciale vit désormais
// dans PricingConfig (un seul document "global", éditable admin sans
// redéploiement — voir routes/businessConfig.js).

// Repli sur DEFAULT_PRICING_CONFIG si aucun document n'existe encore (avant la
// première exécution de scripts/migrate-currency-config.mjs, ou base de test
// qui ne le seed pas explicitement) — cohérent avec le reste du code (jamais
// de crash pour une fonctionnalité non encore configurée, voir
// smsConfigured.js/emailVerificationRequired.js).
export async function getConfig() {
  // Une version de grille arrivée à sa date d'effet entre en vigueur ici
  // (au plus une vérification par minute — services/grilleTarifaire.js).
  await appliquerModificationsEchues().catch(() => 0);
  const config = await PricingConfig.findOne({ key: "global" }).lean();
  return config || DEFAULT_PRICING_CONFIG;
}

// "essai" (type de Booking pour une vente/essai véhicule) porte la commission
// de vente — convention héritée de l'ancien système, conservée à l'identique
// (voir Article 3 de l'Agreement Founding Partner, generateAgreement()).
const BOOKING_TYPE_TO_PRICING_TYPE = {
  location:  "location",
  essai:     "vente",
  chauffeur: "chauffeur",
  leasing:   "leasing",
  // Activités et loisirs : sans cette entrée, le type retombait sur un taux
  // absent de la grille → 5 % par défaut, au lieu du taux loisirs.
  activite:  "activite",
  // Pièces détachées : le contrôleur passe directement "piece" ou
  // "piece_import" selon le mode de vente de l'annonce.
  piece:        "piece",
  piece_import: "piece_import",
};

async function isFoundingPartnerActive(userId) {
  if (!userId) return null;
  const fp = await PartnerOnboarding.findOne({ userId, isFoundingPartner: true })
    .select("commissions.lockedAt legalEntityType")
    .lean();
  if (!fp) return null;
  return fp;
}

// `.lean()` ne calcule pas le virtual Subscription.isPlanActive — on
// réplique ici la même règle (plan payant + planDetails.isActive + endDate
// non dépassée), sinon un abonnement expiré continue indéfiniment à
// bénéficier du taux de commission premium.
async function hasPremiumSubscription(userId) {
  if (!userId) return false;
  const sub = await Subscription.findOne({ vendor: userId }).lean();
  if (!sub || !sub.plan || sub.plan === "free") return false;
  if (!sub.planDetails?.isActive || !sub.planDetails?.endDate) return false;
  return new Date() < new Date(sub.planDetails.endDate);
}

// `type` : "location" | "essai" | "chauffeur" | "leasing" (types de Booking)
// OU directement "location"/"vente"/"import_export" pour les autres appelants
// (ieTransactionController). `ownerId` : propriétaire du véhicule/de l'annonce
// (celui dont dépend un éventuel statut Founding Partner), pas le client.
export async function resolveCommissionRate(type, ownerId) {
  const pricingType = BOOKING_TYPE_TO_PRICING_TYPE[type] || type;
  const config = await getConfig();

  // Founding Partner couvre location, essai/vente, export ET chauffeur — le
  // barème commercial arrêté porte les quatre. Le leasing en reste exclu,
  // faute de taux fondateur défini.
  if (["location", "vente", "import_export", "chauffeur", "activite", "piece", "piece_import"].includes(pricingType)) {
    const fp = await isFoundingPartnerActive(ownerId);
    if (fp) {
      const durationMs = config.foundingPartner.durationMonths * 30.4375 * 24 * 60 * 60 * 1000;
      const lockedAt = fp.commissions?.lockedAt;
      // Une date de verrouillage ABSENTE ne vaut plus « réduction éternelle ».
      // C'est ce que faisait `!lockedAt` : un dossier fondateur sans date —
      // brouillon jamais signé, donnée d'amorçage — accordait le tarif réduit
      // indéfiniment, sans qu'aucun accord n'ait été conclu. La fenêtre de
      // douze mois court à partir d'une signature ; sans elle, il n'y a pas de
      // fenêtre, donc pas de réduction.
      //
      // Les deux vont toujours de pair dans le parcours réel : le contrôleur
      // pose `isFoundingPartner` et `commissions.lockedAt` au même instant, à
      // la signature de l'accord (partnerOnboardingController).
      const stillActive = !!lockedAt && (Date.now() - new Date(lockedAt).getTime()) < durationMs;
      if (stillActive) {
        const tier = fp.legalEntityType === "particulier" ? "particulier" : "entreprise";
        const rate = config.foundingPartner[tier]?.[pricingType];
        if (rate != null) return rate;
      }
      // Fenêtre expirée : retombe au tarif standard/premium ci-dessous (pas de
      // palier intermédiaire — "retour automatique aux commissions standard").
    }
  }

  if (await hasPremiumSubscription(ownerId)) {
    return config.commissions.premium[pricingType] ?? config.commissions.standard[pricingType] ?? 0.05;
  }
  return config.commissions.standard[pricingType] ?? 0.05;
}

// Frais de service : suspendus tant que `serviceFee.actif` n'est pas
// explicitement vrai (décision de l'exploitant, 2026-10-30) — un document
// sans le champ, ou une valeur perdue, laisse les frais à ZÉRO.
export const fraisServiceActifs = (config) => config?.serviceFee?.actif === true;

// Version de la grille en vigueur, recopiée sur chaque réservation.
export async function versionGrilleCourante() {
  return (await getConfig()).versionGrille ?? 1;
}

export async function computeServiceFee(amountUSD) {
  const config = await getConfig();
  if (!fraisServiceActifs(config)) return 0;
  const { minUSD, percent, maxUSD } = config.serviceFee;
  return Math.min(Math.max(minUSD, amountUSD * percent), maxUSD);
}

// Frais de l'estimateur de coût d'import (server/services/importCostEngine.js)
// — formule identique à computeServiceFee mais barème distinct et éditable
// séparément (config.importEstimateFee), car facturé à l'acheteur pour un
// service différent de la commission import_export prélevée au partenaire.
export async function computeImportEstimateFee(vehiclePriceUSD) {
  const config = await getConfig();
  if (config?.importEstimateFee?.actif !== true) return 0;   // suspendu (2026-10-30)
  const { minUSD, percent, maxUSD } = config.importEstimateFee;
  return Math.min(Math.max(vehiclePriceUSD * percent, minUSD), maxUSD);
}

// Frais retenus au RÈGLEMENT d'une réservation : celui figé à sa création
// tant que les frais sont actifs, zéro pendant la suspension — une réservation
// créée avant le 2026-10-30 (1 $US figé) ne se le voit plus retirer.
export async function fraisServiceAuReglement(booking) {
  return fraisServiceActifs(await getConfig()) ? (booking?.serviceFeeFCFA ?? 0) : 0;
}

export async function getBoostPrice(tier) {
  const config = await getConfig();
  return config.boosts[tier] ?? null;
}

// ── Prix dans la devise du partenaire (exploitant, 2026-12-03) ──────────────
// Abonnements et mises en avant ont un prix OFFICIEL en dirhams ; un
// partenaire d'un autre pays les commande dans la devise de son pays, au
// taux du jour, arrondis à l'unité (« toujours converti du DH », pas de
// grille par devise). Sans taux pour sa devise, la commande reste en DH.
export async function prixDepuisDirhams(montantMAD, devise = "MAD") {
  const cible = String(devise || "MAD").toUpperCase();
  if (montantMAD == null) return null;
  if (cible === "MAD") return { montant: montantMAD, devise: "MAD" };
  const [mad, dest] = await Promise.all([getRateDetails("MAD").catch(() => null), getRateDetails(cible).catch(() => null)]);
  if (!mad?.taux || !dest?.taux) return { montant: montantMAD, devise: "MAD" };
  return { montant: Math.round(montantMAD / mad.taux * dest.taux), devise: cible };
}

/** Prix d'une mise en avant tel qu'il est COMMANDÉ : { montant, devise }. */
export async function getBoostOffer(tier, devise = "MAD") {
  const config = await getConfig();
  const mad = config.boostsMAD?.[tier];
  if (mad != null) return prixDepuisDirhams(mad, devise);
  // Repli (avant la migration des prix en DH) : prix historique en USD.
  const usd = config.boosts?.[tier];
  if (usd == null) return null;
  const madTaux = await getRateDetails("MAD").catch(() => null);
  return madTaux?.taux ? prixDepuisDirhams(Math.round(usd * madTaux.taux), devise) : { montant: usd, devise: "USD" };
}

export async function getSubscriptionPrice(tier) {
  const config = await getConfig();
  return config.subscriptions[tier]?.priceUSD ?? null;
}

/**
 * Prix d'un palier tel qu'il est COMMANDÉ : { montant, devise }. Le prix
 * officiel en dirhams l'emporte quand il est renseigné (2026-12-02) — la
 * commande, le virement attendu et le rapprochement sont alors en MAD.
 */
export async function getSubscriptionOffer(tier, devise = "MAD") {
  const config = await getConfig();
  const t = config.subscriptions?.[tier];
  if (!t) return null;
  if (t.priceMAD != null && t.priceMAD > 0) return prixDepuisDirhams(t.priceMAD, devise);
  return t.priceUSD != null ? { montant: t.priceUSD, devise: "USD" } : null;
}

export async function getServiceConfig(serviceKey) {
  const config = await getConfig();
  return config.services[serviceKey] ?? null;
}

export async function getAdConfig(adKey) {
  const config = await getConfig();
  return config.ads[adKey] ?? null;
}

// Options de location véhicule (gps/babySeat/insurance/driver) — remplace
// PRIX_OPTIONS en dur dans bookingController.js. `option` : une des 4 clés
// ci-dessus, prix fixe par jour de location en USD.
// "vitauto" | "partenaire" — voir PricingConfig.rentalOptionsFournisseur.
export async function getRentalOptionFournisseur(option) {
  const config = await getConfig();
  return config.rentalOptionsFournisseur?.[option] === "vitauto" ? "vitauto" : "partenaire";
}

export async function getRentalOptionPrice(option) {
  const config = await getConfig();
  return config.rentalOptions?.[option] ?? 0;
}

// ── Campagnes de réduction (DiscountCampaign) ───────────────────────────────
// `productType` : "subscriptions" | "boosts" — doit figurer dans
// campaign.appliesTo. Renvoie { priceUSD (remisé), campaign } ou lève une
// Error avec un message destiné à l'utilisateur si le code est invalide —
// jamais de remise silencieuse appliquée à tort.
export async function applyDiscountCode(code, productType, baseUSD, devise = null) {
  if (!code) return { priceUSD: baseUSD, campaign: null };

  const campaign = await DiscountCampaign.findOne({ code: code.trim().toUpperCase() });
  if (!campaign || !campaign.active) throw new Error("Code promo invalide ou expiré.");
  if (!campaign.appliesTo.includes(productType)) throw new Error("Ce code promo ne s'applique pas à ce produit.");

  const now = new Date();
  if (campaign.startDate && now < campaign.startDate) throw new Error("Ce code promo n'est pas encore actif.");
  if (campaign.endDate && now > campaign.endDate) throw new Error("Ce code promo a expiré.");
  if (campaign.maxRedemptions != null && campaign.redemptionCount >= campaign.maxRedemptions) {
    throw new Error("Ce code promo a atteint sa limite d'utilisation.");
  }

  // Montant remisé dans la devise de la commande (le nom priceUSD est
  // historique) : à l'unité pour le dirham et le FCFA, au centime sinon.
  const brut = baseUSD * (1 - campaign.discountPercent / 100);
  const priceUSD = devise ? arrondirLocal(brut, devise) : Math.round(brut * 100) / 100;
  return { priceUSD, campaign };
}

// Incrémente le compteur d'utilisation — appelé UNIQUEMENT au moment de la
// confirmation admin d'un paiement réellement reçu (adminApprovePlanPayment/
// adminApproveBoost), jamais à la simple soumission "pending" d'une demande.
// Bug réel corrigé en audit : appelé auparavant dès activatePlan/purchaseBoost
// (avant toute vérification de paiement, aucun des deux endpoints ne débitant
// réellement une carte) — un utilisateur pouvait épuiser `maxRedemptions`
// d'une campagne limitée avec des demandes jamais payées/jamais confirmées,
// privant les vrais clients de la promotion.
export async function redeemDiscountCode(campaignId) {
  await DiscountCampaign.findByIdAndUpdate(campaignId, { $inc: { redemptionCount: 1 } });
}

// Variante par code — utilisée à la confirmation admin, quand on ne dispose
// que du code stocké sur la demande (paymentHistory.promoCode/boost.promoCode),
// pas de l'ObjectId de la campagne.
export async function redeemDiscountCodeByCode(code) {
  if (!code) return;
  await DiscountCampaign.findOneAndUpdate({ code: code.trim().toUpperCase() }, { $inc: { redemptionCount: 1 } });
}
