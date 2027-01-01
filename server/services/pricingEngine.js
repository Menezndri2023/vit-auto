import PricingConfig from "../models/PricingConfig.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import Subscription from "../models/Subscription.js";
import DiscountCampaign from "../models/DiscountCampaign.js";
import User from "../models/User.js";
import { DEFAULT_PRICING_CONFIG, GRILLES_PAYS_DEPART } from "../config/defaultPricingConfig.js";
import { appliquerModificationsEchues } from "./grilleTarifaire.js";
import { arrondirLocal, deviseDuPays } from "../utils/montantLocal.js";
import { TOUS_PALIERS_BOOST } from "../constants/miseEnAvant.js";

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
// (celui dont dépend un éventuel statut Partenaire Fondateur), pas le client.
export async function resolveCommissionRate(type, ownerId, now = new Date()) {
  const pricingType = BOOKING_TYPE_TO_PRICING_TYPE[type] || type;
  const config = await getConfig();

  // Founding Partner couvre location, essai/vente, export ET chauffeur — le
  // barème commercial arrêté porte les quatre. Le leasing en reste exclu,
  // faute de taux fondateur défini.
  // Fondateur en cours sur un métier hors barème fondateur (leasing) : grille
  // actuelle (standard), jamais la grille gratuit — « fondateurs et abonnés =
  // grille actuelle » (exploitant, 2026-12-11).
  let fondateurEnCours = false;
  {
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
        fondateurEnCours = true;
        const tier = fp.legalEntityType === "particulier" ? "particulier" : "entreprise";
        const couvert = ["location", "vente", "import_export", "chauffeur", "activite", "piece", "piece_import"].includes(pricingType);
        const rate = couvert ? config.foundingPartner[tier]?.[pricingType] : null;
        if (rate != null) return rate;
      }
      // Fenêtre expirée : retombe au tarif standard/premium ci-dessous (pas de
      // palier intermédiaire — "retour automatique aux commissions standard").
    }
  }

  if (await hasPremiumSubscription(ownerId)) {
    return config.commissions.premium[pricingType] ?? config.commissions.standard[pricingType] ?? 0.05;
  }
  if (fondateurEnCours) return config.commissions.standard[pricingType] ?? 0.05;
  // Ni fondateur en cours ni abonné : grille GRATUIT à partir de SA date
  // d'effet (dès l'inscription, ou fin du préavis pour un compte plus ancien —
  // exploitant 23/12/2026). Un document de configuration sans cette grille
  // retombe sur les valeurs par défaut.
  const gratuit = grilleGratuit(config, now, await inscritLe(ownerId));
  if (gratuit && gratuit[pricingType] != null) return gratuit[pricingType];
  return config.commissions.standard[pricingType] ?? 0.05;
}

// Date de création du compte du partenaire (null s'il est inconnu).
async function inscritLe(ownerId) {
  if (!ownerId) return null;
  const u = await User.findById(ownerId).select("createdAt").lean().catch(() => null);
  return u?.createdAt || null;
}

// Dates de la grille gratuit : comptes créés depuis `nouveaux` la paient dès
// l'inscription ; comptes plus anciens à partir de `anciens` (préavis).
export function datesGrilleGratuit(config) {
  const defaut = DEFAULT_PRICING_CONFIG.commissions;
  const nouveaux = new Date(config?.commissions?.gratuitDepuis ?? defaut.gratuitDepuis);
  const a = new Date(config?.commissions?.gratuitAnciensDepuis ?? defaut.gratuitAnciensDepuis);
  // Jamais avant la date des nouveaux inscrits (un préavis ne raccourcit rien).
  const anciens = Number.isNaN(a.getTime()) || a < nouveaux ? nouveaux : a;
  return { nouveaux, anciens };
}

// Date à laquelle la grille gratuit s'applique à un compte créé le `inscrit`
// (inconnu → date des comptes anciens, la plus favorable au partenaire).
export function dateEffetGratuit(config, inscrit) {
  const { nouveaux, anciens } = datesGrilleGratuit(config);
  const d = inscrit ? new Date(inscrit) : null;
  return d && !Number.isNaN(d.getTime()) && d >= nouveaux ? nouveaux : anciens;
}

// Taux de CE partenaire par métier, pour la carte « Ma formule » (lot C,
// 2026-12-11) : calculés par resolveCommissionRate, donc identiques à ceux
// facturés. `future` n'apparaît que si la grille gratuit changera ses taux à
// SA date d'effet (partenaire ni fondateur en cours ni abonné, compte créé
// avant le passage à la grille gratuit et encore en préavis).
export const METIERS_COMMISSION = ["location", "chauffeur", "activite", "essai", "piece", "leasing", "import_export"];

export async function commissionsDuPartenaire(ownerId, now = new Date()) {
  const config = await getConfig();
  const depuis = dateEffetGratuit(config, await inscritLe(ownerId));
  const actuelle = {};
  for (const t of METIERS_COMMISSION) actuelle[t] = await resolveCommissionRate(t, ownerId, now);
  if (Number.isNaN(depuis.getTime()) || depuis <= now) {
    // Partenaire qui paie déjà la grille gratuit : taux qu'il aurait avec
    // l'Espace Pro (grille des abonnés), pour « le Pro se rembourse dès… ».
    const avecPro = {};
    let ecart = false;
    for (const t of METIERS_COMMISSION) {
      const pt = BOOKING_TYPE_TO_PRICING_TYPE[t] || t;
      avecPro[t] = config.commissions?.premium?.[pt] ?? config.commissions?.standard?.[pt] ?? DEFAULT_PRICING_CONFIG.commissions.premium[pt] ?? actuelle[t];
      if (avecPro[t] < actuelle[t]) ecart = true;
    }
    return ecart ? { actuelle, avecPro } : { actuelle };
  }
  const future = {};
  let change = false;
  for (const t of METIERS_COMMISSION) {
    future[t] = await resolveCommissionRate(t, ownerId, depuis);
    if (future[t] !== actuelle[t]) change = true;
  }
  return change ? { actuelle, future, aPartirDu: depuis } : { actuelle };
}

// Grille gratuit en vigueur à `now` pour un compte créé le `inscrit`, ou null
// avant sa date d'effet.
export function grilleGratuit(config, now = new Date(), inscrit = null) {
  const defaut = DEFAULT_PRICING_CONFIG.commissions;
  const depuis = dateEffetGratuit(config, inscrit);
  if (Number.isNaN(depuis.getTime()) || now.getTime() < depuis.getTime()) return null;
  return { ...defaut.gratuit, ...(config?.commissions?.gratuit || {}) };
}

// Frais de service : suspendus tant que `serviceFee.actif` n'est pas
// explicitement vrai (décision de l'exploitant, 2026-10-30) — un document
// sans le champ, ou une valeur perdue, laisse les frais à ZÉRO.
export const fraisServiceActifs = (config) => config?.serviceFee?.actif === true;

// Version de la grille en vigueur, recopiée sur chaque réservation.
export async function versionGrilleCourante() {
  return (await getConfig()).versionGrille ?? 1;
}

// Bornes (min / max) d'un frais dans la grille du pays dont la devise est
// celle du montant (lot 5b-1, zéro conversion) : MAD → Maroc, EUR → France,
// XOF → Côte d'Ivoire… Aucune grille dans cette devise → pas de borne.
const grillesObjet = (g) => (g instanceof Map ? Object.fromEntries(g) : (g || {}));
export function bornesFrais(config, section, devise) {
  const d = String(devise || "").toUpperCase();
  const grilles = { ...GRILLES_PAYS_DEPART, ...grillesObjet(config?.grillesPays) };
  const ordre = ["MA", ...Object.keys(grilles).filter((p) => p !== "MA")];
  for (const p of ordre) {
    const g = grilles[p];
    if (String(g?.devise || "").toUpperCase() !== d) continue;
    const saisie = g?.[section];
    const b = saisie && (saisie.min != null || saisie.max != null) ? saisie : GRILLES_PAYS_DEPART[p]?.[section];
    if (b && (b.min != null || b.max != null)) return { min: b.min ?? null, max: b.max ?? null };
  }
  return null;
}

function appliquerBornes(montant, percent, bornes, devise) {
  let v = Number(montant) * (Number(percent) || 0);
  if (bornes?.min != null) v = Math.max(v, bornes.min);
  if (bornes?.max != null) v = Math.min(v, bornes.max);
  return arrondirLocal(v, devise);
}

export async function computeServiceFee(montant, devise = "MAD") {
  const config = await getConfig();
  if (!fraisServiceActifs(config)) return 0;
  // Pourcentage global ; minimum et plafond de la grille du pays, dans la
  // devise de la réservation (lot 5b-1) — jamais de bornes en dollars.
  return appliquerBornes(montant, config.serviceFee.percent, bornesFrais(config, "fraisService", devise), devise);
}

// Frais de l'estimateur de coût d'import (server/services/importCostEngine.js)
// — formule identique à computeServiceFee mais barème distinct et éditable
// séparément (config.importEstimateFee), car facturé à l'acheteur pour un
// service différent de la commission import_export prélevée au partenaire.
export async function computeImportEstimateFee(montant, devise = "MAD") {
  const config = await getConfig();
  if (config?.importEstimateFee?.actif !== true) return 0;   // suspendu (2026-10-30)
  // Devis dans la devise du client (lot 4c) ; bornes de la grille du pays
  // dans cette devise (lot 5b-1), comme computeServiceFee.
  return appliquerBornes(montant, config.importEstimateFee.percent, bornesFrais(config, "fraisEstimationImport", devise), devise);
}

// Frais retenus au RÈGLEMENT d'une réservation : celui figé à sa création
// tant que les frais sont actifs, zéro pendant la suspension — une réservation
// créée avant le 2026-10-30 (1 $US figé) ne se le voit plus retirer.
export async function fraisServiceAuReglement(booking) {
  return fraisServiceActifs(await getConfig()) ? (booking?.fraisService ?? 0) : 0;
}


// ── Grilles fixes par pays (exploitant, 2026-12-03 : « zéro conversion ») ──
// Abonnements et mises en avant ont un prix FIXÉ par VIT AUTO dans chaque
// pays, dans sa devise (PricingConfig.grillesPays) — jamais déduit d'un autre
// prix au taux du jour. Pays sans grille : celle d'un pays de même devise
// (Belgique → France, Sénégal → Côte d'Ivoire), sinon celle du Maroc.

/** Grilles enregistrées, en objet simple { MA: {...}, FR: {...} }. */
function grillesDe(config) {
  const g = config?.grillesPays;
  if (!g) return {};
  return g instanceof Map ? Object.fromEntries(g) : g;
}

/**
 * Grille applicable à un pays (code ISO à 2 lettres). Accepte aussi un code
 * devise à 3 lettres (anciens appelants) : grille d'un pays de cette devise.
 * → { pays, devise, abonnements, boosts } ou null si aucune grille n'existe.
 */
export async function grilleDuPays(paysOuDevise, config = null) {
  const grilles = grillesDe(config || await getConfig());
  const code = String(paysOuDevise || "").toUpperCase();
  if (code.length === 2 && grilles[code]) return { pays: code, ...grilles[code] };
  const devise = code.length === 3 ? code : await deviseDuPays(code || null);
  const memeDevise = Object.entries(grilles).find(([, g]) => String(g?.devise || "").toUpperCase() === devise);
  if (memeDevise) return { pays: memeDevise[0], ...memeDevise[1] };
  return grilles.MA ? { pays: "MA", ...grilles.MA } : null;
}

/**
 * Prix d'une mise en avant tel qu'il est COMMANDÉ dans le pays du partenaire :
 * { montant, devise }, lu dans la grille du pays — aucune conversion.
 * Avant la création des grilles : prix officiel en DH (boostsMAD).
 */
export async function getBoostOffer(tier, pays = "MA") {
  const config = await getConfig();
  const grille = await grilleDuPays(pays, config);
  if (grille) {
    const montant = grille.boosts?.[tier];
    return montant != null ? { montant, devise: grille.devise } : null;
  }
  const mad = config.boostsMAD?.[tier];
  return mad != null ? { montant: mad, devise: "MAD" } : null;
}


/**
 * Prix d'un palier d'abonnement tel qu'il est COMMANDÉ dans le pays du
 * partenaire : { montant, devise }, lu dans la grille du pays — aucune
 * conversion. Avant la création des grilles : prix officiel en DH (priceMAD).
 */
export async function getSubscriptionOffer(tier, pays = "MA") {
  const config = await getConfig();
  const grille = await grilleDuPays(pays, config);
  if (grille) {
    const montant = grille.abonnements?.[tier];
    return montant != null && montant > 0 ? { montant, devise: grille.devise } : null;
  }
  const t = config.subscriptions?.[tier];
  return t?.priceMAD != null && t.priceMAD > 0 ? { montant: t.priceMAD, devise: "MAD" } : null;
}

export async function getServiceConfig(serviceKey) {
  const config = await getConfig();
  return config.services[serviceKey] ?? null;
}

// Publicité : durée de PricingConfig.ads, prix FIXE du pays dans sa devise
// (grillesPays.X.publicites, lot 5a) — jamais l'ancien prix en dollars.
export async function getAdConfig(adKey, pays = "MA") {
  const config = await getConfig();
  const ad = config.ads?.[adKey];
  if (!ad) return null;
  const grille = await grilleDuPays(pays, config);
  const prix = grille?.publicites?.[adKey];
  return { durationDays: ad.durationDays, montant: prix ?? null, devise: prix != null ? grille.devise : null };
}

// Options de location véhicule (gps/babySeat/insurance/driver) — remplace
// PRIX_OPTIONS en dur dans bookingController.js. `option` : une des 4 clés
// ci-dessus, prix fixe par jour de location en USD.
// "vitauto" | "partenaire" — voir PricingConfig.rentalOptionsFournisseur.
export async function getRentalOptionFournisseur(option) {
  const config = await getConfig();
  return config.rentalOptionsFournisseur?.[option] === "vitauto" ? "vitauto" : "partenaire";
}


// ── Campagnes de réduction (DiscountCampaign) ───────────────────────────────
// `productType` : "subscriptions" | "boosts" — doit figurer dans
// campaign.appliesTo. Renvoie { montant (remisé), campaign } ou lève une
// Error avec un message destiné à l'utilisateur si le code est invalide —
// jamais de remise silencieuse appliquée à tort.
export async function applyDiscountCode(code, productType, base, devise = null) {
  if (!code) return { montant: base, campaign: null };

  const campaign = await DiscountCampaign.findOne({ code: code.trim().toUpperCase() });
  if (!campaign || !campaign.active) throw new Error("Code promo invalide ou expiré.");
  if (!campaign.appliesTo.includes(productType)) throw new Error("Ce code promo ne s'applique pas à ce produit.");

  const now = new Date();
  if (campaign.startDate && now < campaign.startDate) throw new Error("Ce code promo n'est pas encore actif.");
  if (campaign.endDate && now > campaign.endDate) throw new Error("Ce code promo a expiré.");
  if (campaign.maxRedemptions != null && campaign.redemptionCount >= campaign.maxRedemptions) {
    throw new Error("Ce code promo a atteint sa limite d'utilisation.");
  }

  // Montant remisé dans la devise de la commande : à l'unité pour le dirham
  // et le FCFA, au centime sinon.
  const brut = base * (1 - campaign.discountPercent / 100);
  const montant = devise ? arrondirLocal(brut, devise) : Math.round(brut * 100) / 100;
  return { montant, campaign };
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

// ── Validation de la section admin « grillesPays » ─────────────────────────
const PALIERS_ABONNEMENT = ["individuel_plus", "business", "exportateur"];
const PALIERS_BOOST = TOUS_PALIERS_BOOST;
const OPTIONS_LOCATION = ["gps", "babySeat", "insurance", "driver", "additionalDriver", "unlimitedMileage", "airportDelivery"];
const IMPORT_ASSIST = ["Silver", "Gold", "Platinum", "standard", "premium", "expertise", "creditMin", "creditMax"];
const PUBLICITES = ["banner", "homepage_feature", "category_promo", "seo"];
const BORNES = ["min", "max"];

/**
 * Normalise les grilles saisies par l'admin : { MA: { devise, abonnements, boosts }, … }.
 * → { valeur, erreurs }. Le Maroc est obligatoire (grille par défaut).
 */
export function validerGrillesPays(corps) {
  const erreurs = [];
  const valeur = {};
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { valeur, erreurs: ["Grilles attendues par pays."] };
  const lireMontant = (v, ou) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) { erreurs.push(`${ou} : montant positif attendu.`); return null; }
    return n;
  };
  for (const [brut, g] of Object.entries(corps)) {
    const pays = String(brut).toUpperCase();
    if (!/^[A-Z]{2}$/.test(pays)) { erreurs.push(`Code pays invalide : ${brut}.`); continue; }
    const devise = String(g?.devise || "").toUpperCase();
    if (!/^[A-Z]{3}$/.test(devise)) { erreurs.push(`${pays} : devise invalide.`); continue; }
    valeur[pays] = {
      devise,
      abonnements: Object.fromEntries(PALIERS_ABONNEMENT.map((k) => [k, lireMontant(g?.abonnements?.[k], `${pays} — abonnement ${k}`)])),
      boosts: Object.fromEntries(PALIERS_BOOST.map((k) => [k, lireMontant(g?.boosts?.[k], `${pays} — mise en avant ${k}`)])),
      options: Object.fromEntries(OPTIONS_LOCATION.map((k) => [k, lireMontant(g?.options?.[k], `${pays} — option ${k}`)])),
      fidelite: { uniteParPoint: lireMontant(g?.fidelite?.uniteParPoint, `${pays} — fidélité`) },
      importAssist: Object.fromEntries(IMPORT_ASSIST.map((k) => [k, lireMontant(g?.importAssist?.[k], `${pays} — accompagnement import ${k}`)])),
      publicites: Object.fromEntries(PUBLICITES.map((k) => [k, lireMontant(g?.publicites?.[k], `${pays} — publicité ${k}`)])),
      fraisService: Object.fromEntries(BORNES.map((k) => [k, lireMontant(g?.fraisService?.[k], `${pays} — frais de service ${k}`)])),
      fraisEstimationImport: Object.fromEntries(BORNES.map((k) => [k, lireMontant(g?.fraisEstimationImport?.[k], `${pays} — frais d'estimation import ${k}`)])),
    };
  }
  if (!valeur.MA) erreurs.push("La grille du Maroc est obligatoire : elle sert par défaut.");
  return { valeur, erreurs };
}
