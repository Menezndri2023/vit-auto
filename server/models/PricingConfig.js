import mongoose from "mongoose";

// Document singleton (key: "global", toujours récupéré/mis à jour via upsert)
// portant TOUTES les règles commerciales éditables depuis l'admin sans
// redéploiement — remplace les constantes en dur dispersées dans
// bookingController.js, ieTransactionController.js, subscriptionController.js
// et server/utils/foundingPartnerRates.js. Tous les montants sont en USD.
// Taux exprimés en fraction (0.03 = 3 %) — bornés [0, 1] pour empêcher une
// saisie admin erronée (ex: "3" au lieu de "0.03") de produire une commission
// négative ou supérieure au montant de la transaction.
const rateByType = {
  vente:         { type: Number, required: true, min: 0, max: 1 },
  location:      { type: Number, required: true, min: 0, max: 1 },
  chauffeur:     { type: Number, required: true, min: 0, max: 1 },
  import_export: { type: Number, required: true, min: 0, max: 1 },
  leasing:       { type: Number, required: true, min: 0, max: 1 },
  // Activités et loisirs (Quad, plongée…) — 10 % (grille unique, 2026-10-27).
  activite:      { type: Number, default: 0.10, min: 0, max: 1 },
  // Pièces détachées — sur le prix de la pièce seul, jamais sur la livraison
  // ni les frais d'importation : 5 % en vente locale, 7 % à l'export (importée
  // à la commande ou livrée hors du pays du vendeur) — grille unique du
  // 2026-10-27 ; auparavant 10 % / 7 %.
  piece:         { type: Number, default: 0.05, min: 0, max: 1 },
  piece_import:  { type: Number, default: 0.07, min: 0, max: 1 },
};

const foundingRateByType = {
  location:      { type: Number, required: true, min: 0, max: 1 },
  vente:         { type: Number, required: true, min: 0, max: 1 },
  import_export: { type: Number, default: null, min: 0, max: 1 },
  // `chauffeur` manquait : en mode strict, Mongoose supprime SILENCIEUSEMENT
  // toute écriture sur un chemin non déclaré. Le taux fondateur chauffeur était
  // donc enregistré sans erreur et n'existait nulle part — même classe de bug
  // que Vehicle.featured, qui rendait le bouton « mettre en vedette » inopérant
  // malgré une réponse 200.
  chauffeur:     { type: Number, default: null, min: 0, max: 1 },
  activite:      { type: Number, default: null, min: 0, max: 1 },
  piece:         { type: Number, default: null, min: 0, max: 1 },
  piece_import:  { type: Number, default: null, min: 0, max: 1 },
};

const serviceEntry = {
  enabled:        { type: Boolean, default: true },
  commissionRate: { type: Number, default: 0, min: 0, max: 1 },   // % prélevé sur le montant du service
  fixedFeeUSD:    { type: Number, default: 0, min: 0 },    // frais fixe alternatif/additionnel
};

const adEntry = {
  priceUSD:     { type: Number, default: 0, min: 0 },
  durationDays: { type: Number, default: 7, min: 1 },
};

// Bornes des modalités de paiement qu'un partenaire peut choisir, par service
// (décision Q2 du 2026-11-28). null = borne non fixée par l'exploitant.
export const ECHEANCES_SOLDE = ["avant_debut", "au_debut", "a_la_fin"];
const borneModalites = {
  acompteMinPct:     { type: Number, min: 1, max: 100, default: null },
  acompteMaxPct:     { type: Number, min: 1, max: 100, default: null },
  // Montant minimum exigible à la réservation (USD), si un acompte est demandé.
  acompteMinUSD:     { type: Number, min: 0, default: null },
  // Moments autorisés pour le règlement du solde.
  echeancesSolde:    { type: [{ type: String, enum: ECHEANCES_SOLDE }], default: undefined },
  // « avant_debut » : au plus N jours avant le début.
  joursAvantDebutMax:{ type: Number, min: 0, default: null },
};

// Modèle de politique d'annulation (décision Q3 du 2026-11-28). Chaque cas
// donne le pourcentage du montant RÉGLÉ rendu au client ; null = aucun barème,
// le remboursement est « à décider par l'équipe ».
const pourcentage = { type: Number, min: 0, max: 100, default: null };
const politiqueAnnulationSchema = new mongoose.Schema({
  code:        { type: String, required: true, trim: true, maxlength: 40 },
  libelle:     { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 1000, default: null },
  // Annulation par le client : paliers « au moins N heures avant le début →
  // X % remboursés » ; le palier le plus exigeant atteint s'applique.
  client:      { type: [{ heuresAvantDebutMin: { type: Number, min: 0, required: true }, remboursementPct: { ...pourcentage, required: true } }], default: [] },
  partenaire:          pourcentage,   // annulation par le partenaire
  vitauto:             pourcentage,   // annulation par VIT AUTO
  indisponibilite:     pourcentage,   // service devenu indisponible
  prestationCommencee: pourcentage,   // prestation déjà commencée ou réalisée
  soldeImpaye:         pourcentage,   // annulation pour défaut de règlement du solde
  // Frais de service client rendus avec le reste ? null = à décider (Q7).
  fraisServiceRemboursables: { type: Boolean, default: null },
  actif:       { type: Boolean, default: true },
}, { _id: false });

// Grille FIXE d'un pays, dans SA devise (exploitant, 2026-12-03 : « zéro
// conversion » — DH au Maroc, € en France, FCFA en Côte d'Ivoire). Aucun prix
// n'est déduit d'un autre par un taux de change : chaque montant est fixé par
// VIT AUTO. null = pas de prix dans ce pays pour ce palier.
const montantGrille = { type: Number, min: 0, default: null };
const grillePaysSchema = new mongoose.Schema({
  devise: { type: String, required: true, uppercase: true, trim: true, match: /^[A-Z]{3}$/ },
  abonnements: {
    individuel_plus: montantGrille,
    business:        montantGrille,
    exportateur:     montantGrille,
  },
  boosts: {
    "24h":         montantGrille,
    "7d":          montantGrille,
    "30d":         montantGrille,
    international: montantGrille,
  },
  // Options de location au tarif VIT AUTO (par jour, sauf forfait), dans la
  // devise du pays (lot 3b-2) : appliquées quand le partenaire n'a pas fixé
  // son prix. 0 / vide = option non proposée par défaut dans ce pays.
  options: {
    gps: montantGrille, babySeat: montantGrille, insurance: montantGrille, driver: montantGrille,
    additionalDriver: montantGrille, unlimitedMileage: montantGrille, airportDelivery: montantGrille,
  },
  // Fidélité (lot 3b-2) : 1 point gagné par `uniteParPoint` dépensés dans la
  // devise du pays, et 100 points valent `uniteParPoint` (1 % rendu).
  fidelite: {
    uniteParPoint: { type: Number, min: 0, default: null },
  },
  // Accompagnement import (lot 4c-2, exploitant 2026-12-04) : prix VIT AUTO
  // des packs et des inspections dans la devise du pays de destination.
  // Executive reste sur devis (pas de prix fixe).
  importAssist: {
    Silver: montantGrille, Gold: montantGrille, Platinum: montantGrille,
    standard: montantGrille, premium: montantGrille, expertise: montantGrille,
    // Frais de dossier du crédit auto (fourchette affichée), lot 5a.
    creditMin: montantGrille, creditMax: montantGrille,
  },
  // Publicités (lot 5a, exploitant 2026-12-04) : prix fixe par pays, dans sa
  // devise ; la durée reste celle de PricingConfig.ads.<clé>.durationDays.
  publicites: {
    banner: montantGrille, homepage_feature: montantGrille, category_promo: montantGrille, seo: montantGrille,
  },
  // Bornes des frais de service et des frais de l'estimateur d'import (lot
  // 5b-1, exploitant 2026-12-04) : minimum et plafond dans la devise du pays ;
  // le pourcentage reste global (serviceFee.percent / importEstimateFee.percent).
  fraisService:          { min: montantGrille, max: montantGrille },
  fraisEstimationImport: { min: montantGrille, max: montantGrille },
}, { _id: false });

const pricingConfigSchema = new mongoose.Schema({
  key: { type: String, default: "global", unique: true },

  commissions: {
    standard: rateByType,
    premium:  rateByType,
  },

  foundingPartner: {
    durationMonths: { type: Number, default: 12, min: 1 },
    entreprise:     foundingRateByType,
    particulier:    foundingRateByType,
  },

  // max(minUSD, montant × percent), plafonné à maxUSD.
  // Version de la grille en vigueur (models/GrilleTarifaire.js) — recopiée
  // sur chaque réservation à sa création (Booking.grilleVersion).
  versionGrille: { type: Number, default: 1 },

  // Frais de service SUSPENDUS (exploitant, 2026-10-30) tant que leur nature,
  // leur payeur, leur montant et leurs conditions ne sont pas validés. Absent
  // du document = suspendu : réactiver est une décision explicite (actif: true).
  serviceFee: {
    actif:   { type: Boolean, default: false },
    minUSD:  { type: Number, default: 1, min: 0 },
    percent: { type: Number, default: 0.005, min: 0, max: 1 },
    maxUSD:  { type: Number, default: 25, min: 0 },
  },

  // Frais de service de l'estimateur de coût d'import (distinct de la
  // commission import_export ci-dessus, prélevée elle à la libération des
  // fonds — voir server/services/importCostEngine.js) : même formule
  // plancher/plafond, appliquée au prix du véhicule estimé.
  importEstimateFee: {
    actif:   { type: Boolean, default: false },   // suspendu, comme serviceFee
    percent: { type: Number, default: 0.03, min: 0, max: 1 },
    minUSD:  { type: Number, default: 333, min: 0 },
    maxUSD:  { type: Number, default: 1666, min: 0 },
  },

  // ── Paiement (lots 2, 3 et 8 — décisions de l'exploitant du 2026-11-28) ──
  // Bornes NON FIXÉES par défaut (null) : tant que l'exploitant ne les a pas
  // saisies, aucun partenaire ne peut proposer d'acompte (paiement intégral),
  // et aucune politique d'annulation n'est calculée automatiquement
  // (remboursement « à décider par l'équipe »). Aucune valeur n'est inventée.
  modalitesPaiement: {
    acomptesAutorises: { type: Boolean, default: false },
    parService: {
      location:  borneModalites,
      chauffeur: borneModalites,
      activite:  borneModalites,
      piece:     borneModalites,
    },
  },
  // Modèles de politique d'annulation définis par VIT AUTO, parmi lesquels le
  // partenaire choisit (services/payment/annulation.js). Vide = aucun calcul.
  politiquesAnnulation: {
    modeles: { type: [politiqueAnnulationSchema], default: [] },
  },
  // Prestataires autorisés par pays (gateway.fournisseurActivePourPays).
  activationPaiement: {
    parPays: { type: Map, of: [String], default: undefined },
  },

  // ── Règlement par virement des sommes dues À VIT GLOBAL (référentiel
  // financier v1.0, §4) : abonnements, mises en avant, factures de
  // commissions. Jamais les sommes dues aux partenaires. Vide par défaut :
  // tant que l'exploitant n'a pas saisi ces coordonnées, aucune déclaration de
  // virement n'est possible (services/finance/configFinance.js).
  coordonneesBancaires: {
    beneficiaire: { type: String, default: null },
    banque:       { type: String, default: null },
    rib:          { type: String, default: null },
    iban:         { type: String, default: null },
    bic:          { type: String, default: null },
    devises:      { type: [String], default: [] },
    instructions: { type: String, default: null },
    contact:      { type: String, default: null },
  },
  // Calendrier des relances des factures (§5.2). Rien n'est envoyé tant que
  // `actif` est faux ; chaque délai vide = cette relance n'existe pas. Aucune
  // pénalité ni résiliation : seulement des rappels.
  relancesFactures: {
    actif:                     { type: Boolean, default: false },
    joursAvantEcheance:        { type: Number, default: null, min: 0 },
    premiereRelanceJoursApres: { type: Number, default: null, min: 0 },
    frequenceJours:            { type: Number, default: null, min: 1 },
    maxRelances:               { type: Number, default: null, min: 1 },
  },

  boosts: {
    "24h":         { type: Number, required: true, min: 0 },
    "7d":          { type: Number, required: true, min: 0 },
    "30d":         { type: Number, required: true, min: 0 },
    international: { type: Number, required: true, min: 0 },
  },
  // Prix OFFICIELS des mises en avant en dirhams (exploitant, 2026-12-03) :
  // un partenaire les commande dans la devise de son pays, convertis depuis
  // ces prix au taux du jour (pricingEngine.getBoostOffer). `boosts` (USD)
  // ne sert plus qu'en leur absence.
  boostsMAD: {
    "24h":         { type: Number, min: 0, default: null },
    "7d":          { type: Number, min: 0, default: null },
    "30d":         { type: Number, min: 0, default: null },
    international: { type: Number, min: 0, default: null },
  },

  // Grilles fixes PAR PAYS (code ISO à 2 lettres → grille dans la devise du
  // pays) — abonnements et mises en avant (2026-12-03). Un pays sans grille
  // prend celle d'un pays de même devise, sinon celle du Maroc (pricingEngine.grilleDuPays).
  // Remplace subscriptions.*.priceMAD / boostsMAD et toute conversion au taux du jour.
  grillesPays: { type: Map, of: grillePaysSchema, default: undefined },

  // Options de location véhicule (GPS, siège bébé, assurance, chauffeur en
  // sus) — remplace PRIX_OPTIONS en dur dans bookingController.js. Prix fixe
  // par jour de location, en USD.
  rentalOptions: {
    gps:       { type: Number, default: 0, min: 0 },
    babySeat:  { type: Number, default: 0, min: 0 },
    insurance: { type: Number, default: 0, min: 0 },
    driver:    { type: Number, default: 0, min: 0 },
    // Suppléments sans tarif plateforme (0) : proposés seulement par les
    // partenaires qui les tarifent — voir services/rentalOptions.js.
    additionalDriver: { type: Number, default: 0, min: 0 },
    unlimitedMileage: { type: Number, default: 0, min: 0 },
    airportDelivery:  { type: Number, default: 0, min: 0 },
  },

  // QUI fournit chaque option de location (exploitant, 2026-10-27) : seules
  // les options fournies par VIT AUTO entrent dans l'assiette de la
  // commission ; celles que le partenaire fournit (son assurance, son GPS…)
  // en sont exclues, comme la livraison. Aujourd'hui, toutes sont fournies
  // par le partenaire. Basculer une option sur "vitauto" quand VIT AUTO la
  // fournit réellement (ex. assurance via l'assureur partenaire de VIT AUTO).
  rentalOptionsFournisseur: {
    gps:              { type: String, enum: ["partenaire", "vitauto"], default: "partenaire" },
    babySeat:         { type: String, enum: ["partenaire", "vitauto"], default: "partenaire" },
    insurance:        { type: String, enum: ["partenaire", "vitauto"], default: "partenaire" },
    driver:           { type: String, enum: ["partenaire", "vitauto"], default: "partenaire" },
    additionalDriver: { type: String, enum: ["partenaire", "vitauto"], default: "partenaire" },
    unlimitedMileage: { type: String, enum: ["partenaire", "vitauto"], default: "partenaire" },
    airportDelivery:  { type: String, enum: ["partenaire", "vitauto"], default: "partenaire" },
  },

  // VIT AUTO Logistique (exploitant, 2026-10-27) — modèle A, mise en relation
  // GRATUITE. Section volontairement VERROUILLÉE : les validateurs refusent
  // toute valeur autre que « gratuit, aucun taux, aucun frais », et elle
  // n'est pas éditable depuis l'admin (businessConfigController.SECTIONS).
  // Une monétisation future exigera une décision, une validation juridique et
  // un changement de code explicite — jamais un simple réglage.
  logistique: {
    modeEconomique:         { type: String, enum: ["FREE_REFERRAL"], default: "FREE_REFERRAL" },
    commissionActive:       { type: Boolean, default: false, validate: { validator: (v) => v === false, message: "Commission logistique non autorisée." } },
    taux:                   { type: Number, default: null, validate: { validator: (v) => v == null, message: "Aucun taux logistique n'est autorisé." } },
    fraisMiseEnRelationUSD: { type: Number, default: null, validate: { validator: (v) => v == null, message: "Aucun frais de mise en relation n'est autorisé." } },
  },

  subscriptions: {
    // priceMAD (2026-12-02, décision de l'exploitant : 99 / 199 / 499 DH) :
    // prix OFFICIEL en dirhams. Quand il est renseigné, la commande est passée
    // et réglée en MAD ; priceUSD ne sert plus qu'en son absence.
    individuel_plus: { priceUSD: { type: Number, required: true, min: 0 }, priceMAD: { type: Number, min: 0, default: null } },
    business:         { priceUSD: { type: Number, required: true, min: 0 }, priceMAD: { type: Number, min: 0, default: null } },
    exportateur:       { priceUSD: { type: Number, required: true, min: 0 }, priceMAD: { type: Number, min: 0, default: null } },
    // "entreprise" = devis manuel, volontairement absent d'ici (pas de self-service).
  },

  services: {
    inspection:      serviceEntry,
    assurance:        serviceEntry,
    transport:        serviceEntry,
    transit:          serviceEntry,
    douanes:          serviceEntry,
    immatriculation:  serviceEntry,
    garantie:         serviceEntry,
    financement:      serviceEntry,
    sequestre:        serviceEntry,
    change_devises:   serviceEntry,
  },

  ads: {
    banner:           adEntry,
    homepage_feature:  adEntry,
    category_promo:    adEntry,
    seo:               adEntry,
  },

  // ── Vente par demande d'essai (docs/vente-demande-essai.md) ──────────────
  // Distinct de commissions.*.vente (qui reste le taux des anciens Booking
  // « essai » conclus sur place) : la vente est ici conclue HORS plateforme,
  // entre partenaire et client, et la commission n'est due que si un prospect
  // apporté par VIT AUTO achète pendant la fenêtre d'attribution.
  // Le taux de commission n'est PAS ici : la vente par demande d'essai suit
  // la grille commissions.*.vente / foundingPartner.*.vente (5 % standard,
  // 3 % fondateur), résolue par pricingEngine.resolveCommissionRate.
  salesLead: {
    attributionDays:         { type: Number, default: 90, min: 1 },
    // Délai de réponse partenaire (§7) — en minutes.
    responseSlaMinutes:      { type: Number, default: 120, min: 5 },
    escalationMinutes:       { type: Number, default: 360, min: 5 },
    adminInterventionMinutes:{ type: Number, default: 1440, min: 5 },
    // Anciens seuils de qualification par prix (USD) : plus utilisés depuis
    // le 2026-12-04 (exploitant : aucun seuil de vente). Retirés au lot 5.
    mediumValueUSD:          { type: Number, default: 15000, min: 0 },
    highValueUSD:            { type: Number, default: 40000, min: 0 },
    // Transmission directe au vendeur quel que soit le niveau (décision de
    // l'exploitant, 2026-09-14 : aucun service n'attend une validation admin).
    // Les niveaux restent calculés pour l'information et la priorité admin.
    // À false : les niveaux 2 et 3 passent d'abord par la qualification admin.
    directTransmission:      { type: Boolean, default: true },
    // Niveau 2 sans action admin (seulement si directTransmission = false) :
    // transmis automatiquement après ce délai.
    level2AutoSendMinutes:   { type: Number, default: 240, min: 0 },
    // Demande sans réponse du vendeur (transmise ou autre créneau proposé) ni
    // action depuis ce nombre de jours : clôturée « sans réponse », client et
    // admins prévenus — sinon le pipeline s'encombre de dossiers morts.
    staleAfterDays:          { type: Number, default: 14, min: 1 },
    // Stade à partir duquel le partenaire voit les coordonnées du client (§19).
    contactDisclosureStage:  { type: String, enum: ["SENT_TO_PARTNER", "PARTNER_ACCEPTED"], default: "PARTNER_ACCEPTED" },
  },

  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

const PricingConfig = mongoose.models.PricingConfig || mongoose.model("PricingConfig", pricingConfigSchema);
export default PricingConfig;
