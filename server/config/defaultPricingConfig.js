import { PRIX_DEPART_MISE_EN_AVANT } from "../constants/miseEnAvant.js";

// Valeurs de départ de PricingConfig — source unique partagée entre le script
// de seed (scripts/migrate-currency-config.mjs) et le repli utilisé par
// pricingEngine.getConfig() quand aucun document n'existe encore en base
// (environnement fraîchement déployé sans migration, ou test qui ne seed pas
// explicitement — voir server/tests/setup.js, base réinitialisée après chaque
// test). Un repli en mémoire est préférable à un crash : les vraies valeurs,
// éditables sans redéploiement, restent dans la collection PricingConfig dès
// que la migration a tourné une fois.
// Grilles de départ (exploitant, 2026-12-03) — modifiables en admin.
export const GRILLES_PAYS_DEPART = {
  MA: { devise: "MAD", abonnements: { individuel_plus: 99, business: 199, exportateur: 499 }, boosts: { "24h": 20, "7d": 50, "30d": 120, international: 200, ...PRIX_DEPART_MISE_EN_AVANT.MA },
    options: { gps: 167, babySeat: 117, insurance: 250, driver: 833, additionalDriver: 0, unlimitedMileage: 0, airportDelivery: 0 }, fidelite: { uniteParPoint: 10 },
    importAssist: { Silver: 3900, Gold: 8900, Platinum: 17900, standard: 900, premium: 2200, expertise: 4900, creditMin: 1100, creditMax: 22000 },
    publicites: { banner: 100, homepage_feature: 200, category_promo: 150, seo: 250 },
    fraisService: { min: 10, max: 250 }, fraisEstimationImport: { min: 3300, max: 16500 } },
  FR: { devise: "EUR", abonnements: { individuel_plus: 9, business: 19, exportateur: 49 }, boosts: { "24h": 2, "7d": 5, "30d": 11, international: 19, ...PRIX_DEPART_MISE_EN_AVANT.FR },
    options: { gps: 15, babySeat: 10.5, insurance: 22.5, driver: 75, additionalDriver: 0, unlimitedMileage: 0, airportDelivery: 0 }, fidelite: { uniteParPoint: 1 },
    publicites: { banner: 9, homepage_feature: 19, category_promo: 14, seo: 23 },
    fraisService: { min: 1, max: 23 }, fraisEstimationImport: { min: 300, max: 1500 } },
  // Côte d'Ivoire : les anciens prix PRIX_OPTIONS en FCFA, retrouvés exacts.
  CI: { devise: "XOF", abonnements: { individuel_plus: 6000, business: 12000, exportateur: 30000 }, boosts: { "24h": 1200, "7d": 3000, "30d": 7000, international: 12000, ...PRIX_DEPART_MISE_EN_AVANT.CI },
    options: { gps: 10000, babySeat: 7000, insurance: 15000, driver: 50000, additionalDriver: 0, unlimitedMileage: 0, airportDelivery: 0 }, fidelite: { uniteParPoint: 600 },
    importAssist: { Silver: 230000, Gold: 530000, Platinum: 1070000, standard: 55000, premium: 130000, expertise: 290000, creditMin: 65000, creditMax: 1300000 },
    publicites: { banner: 6000, homepage_feature: 12000, category_promo: 9000, seo: 15000 },
    fraisService: { min: 600, max: 15000 }, fraisEstimationImport: { min: 200000, max: 1000000 } },
};

export const DEFAULT_PRICING_CONFIG = {
  key: "global",
  // GRILLE OFFICIELLE (exploitant, 2026-10-30) — remplace celle du 27/10 :
  //   location 10 % · vente de véhicules 2 % (y compris importé ou exporté —
  //   Vehicle Trade) · pièces détachées 5 % (locale ou export — Parts Trade) ·
  //   chauffeur 10 % · loisirs 10 % · logistique 0 % au lancement.
  // `import_export` (3 %, « transactions générales éligibles ») reste
  // configuré mais ne s'applique à AUCUNE transaction actuelle : il ne
  // s'ajoute jamais aux catégories — une vente de véhicule importé paie 2 %,
  // pas 2 % + 3 % ni 3 %. `piece_import` est conservé comme clé, au taux des
  // pièces (5 %). Une seule clé par transaction. `leasing` hors grille : 5 %.
  //
  // `premium` (abonnés) est identique à `standard` (grille des fondateurs et
  // des abonnés, 2026-12-11) ; seule la grille `gratuit` est plus haute.
  commissions: {
    standard: { vente: 0.02, location: 0.10, chauffeur: 0.10, import_export: 0.03, leasing: 0.05, activite: 0.10, piece: 0.05, piece_import: 0.05 },
    premium:  { vente: 0.02, location: 0.10, chauffeur: 0.10, import_export: 0.03, leasing: 0.05, activite: 0.10, piece: 0.05, piece_import: 0.05 },
    // Grille GRATUIT (exploitant, 2026-12-11) : partenaire sans Offre
    // Partenaire en cours ni abonnement actif. Plus haute, pour inciter à
    // l'offre ou à l'Espace Pro. Les transactions conclues gardent leur taux
    // (commissionFigee). Import-export général : 5 % (exploitant, 2026-12-11).
    //
    // En vigueur DÈS MAINTENANT (exploitant, 23/12/2026, remplace le
    // 01/07/2027) : `gratuitDepuis` pour les comptes créés à partir de cette
    // date ; `gratuitAnciensDepuis` pour les comptes créés avant : fin de l'Offre
    // Partenaire Fondateur (30/06/2027), préavis envoyé une fois 30 jours avant
    // (exploitant, 25/12/2026 — services/preavisGrilleGratuite.js).
    gratuit:  { vente: 0.03, location: 0.15, chauffeur: 0.15, import_export: 0.05, leasing: 0.07, activite: 0.15, piece: 0.07, piece_import: 0.07 },
    gratuitDepuis: "2026-12-26T00:00:00Z",
    gratuitAnciensDepuis: "2027-07-01T00:00:00Z",
  },
  // Grille FONDATEUR — depuis le 2026-10-27, IDENTIQUE au standard : la
  // nouvelle grille est égale ou inférieure à l'ancienne grille fondateur sur
  // chaque ligne, donc aucun fondateur ne paie plus qu'avant. L'avantage
  // fondateur n'est plus tarifaire (accompagnement, badge, mise en avant).
  // Le mécanisme (douze mois à compter de PartnerOnboarding.commissions.lockedAt)
  // est conservé : un tarif fondateur futur, s'il est décidé, reste
  // configurable, limité dans le temps et traçable sans toucher au code.
  foundingPartner: {
    durationMonths: 12,
    // Grille officielle du 2026-10-30 : identique pour tous, fondateurs compris
    // (pièces 5 %, export compris).
    entreprise:  { location: 0.10, vente: 0.02, import_export: 0.03, chauffeur: 0.10, activite: 0.10, piece: 0.05, piece_import: 0.05 },
    particulier: { location: 0.10, vente: 0.02, import_export: 0.03, chauffeur: 0.10, activite: 0.10, piece: 0.05, piece_import: 0.05 },
  },
  // Offre Partenaire Fondateur (2026-12-11) : fermeture automatique à cette date ;
  // l'admin général la ferme plus tôt ou la reconduit (services/offreFondateur.js).
  offreFondateur: { ouverte: true, finInscriptions: "2027-06-30T23:59:59Z" },
  // Frais de service SUSPENDUS (2026-10-30) — barèmes conservés, inactifs.
  // Ils se cumulaient avec la commission (achat direct export : 3 % de frais
  // acheteur + 3 % de commission exportateur) et leur payeur n'était pas
  // tranché (location : retirés au partenaire, affichés au client).
  serviceFee: { actif: false, percent: 0.005 },
  importEstimateFee: { actif: false, percent: 0.03 },
  // Prix officiels en dirhams (2026-12-03), convertis pour les autres pays.
  boostsMAD: { "24h": 20, "7d": 50, "30d": 120, international: 200 },
  // Fournisseur de chaque option (2026-10-27) : seules les options "vitauto"
  // entrent dans l'assiette de la commission. Toutes sont fournies par le
  // partenaire aujourd'hui (voir models/PricingConfig.js).
  // Logistique : mise en relation gratuite, verrouillée (models/PricingConfig.js).
  logistique: { modeEconomique: "FREE_REFERRAL", commissionActive: false, taux: null, fraisMiseEnRelation: null },
  rentalOptionsFournisseur: { gps: "partenaire", babySeat: "partenaire", insurance: "partenaire", driver: "partenaire", additionalDriver: "partenaire", unlimitedMileage: "partenaire", airportDelivery: "partenaire" },
  // Grilles fixes par pays (2026-12-03) : abonnements et mises en avant dans
  // la devise du pays, sans conversion. Repli : pays de même devise, sinon Maroc.
  grillesPays: GRILLES_PAYS_DEPART,
  subscriptions: {
    // Prix officiels en dirhams (2026-12-02) : 99 / 199 / 499 DH par mois.
    individuel_plus: { priceMAD: 99 },
    business:         { priceMAD: 199 },
    exportateur:      { priceMAD: 499 },
  },
  services: {
    inspection:      { enabled: true, commissionRate: 0 },
    assurance:        { enabled: true, commissionRate: 0 },
    transport:        { enabled: true, commissionRate: 0 },
    transit:          { enabled: true, commissionRate: 0 },
    douanes:          { enabled: true, commissionRate: 0 },
    immatriculation:  { enabled: true, commissionRate: 0 },
    garantie:         { enabled: true, commissionRate: 0 },
    financement:      { enabled: true, commissionRate: 0 },
    sequestre:        { enabled: true, commissionRate: 0 },
    change_devises:   { enabled: true, commissionRate: 0 },
  },
  // Vente par demande d'essai — commission = ligne `vente` de la grille
  // (2 %) ; ici seulement attribution 90 jours et délais
  // (voir docs/vente-demande-essai.md).
  salesLead: {
    attributionDays: 90,
    responseSlaMinutes: 120,
    escalationMinutes: 360,
    adminInterventionMinutes: 1440,
    directTransmission: true,
    level2AutoSendMinutes: 240,
    staleAfterDays: 14,
    contactDisclosureStage: "PARTNER_ACCEPTED",
  },
  ads: {
    banner:            { durationDays: 7 },
    homepage_feature:  { durationDays: 7 },
    category_promo:    { durationDays: 7 },
    seo:               { durationDays: 30 },
  },
};
