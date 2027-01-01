import mongoose from "mongoose";
import { ACTIVITIES, ACTIVITY_TO_PARTNER_TYPE } from "../constants/partnerTaxonomy.js";

const auditEntrySchema = new mongoose.Schema({
  action:      { type: String, required: true },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  note:        { type: String, default: "" },
  timestamp:   { type: Date, default: Date.now },
}, { _id: false });

const partnerOnboardingSchema = new mongoose.Schema({
  // ── Référence unique VA-FP-YYYY-NNN ──────────────────────────────────────
  referenceNumber: { type: String, unique: true, sparse: true },

  // ── Lien utilisateur ──────────────────────────────────────────────────────
  // Plus unique seul depuis l'introduction du Founding Partner Program PAR
  // ENTITÉ (voir businessId ci-dessous) : un partenaire possédant plusieurs
  // entités (PartnerBusiness) a un dossier séparé par entité, chacune avec son
  // propre statut/documents/LOI/Accord. L'unicité réelle est désormais portée
  // par l'index composé (userId, businessId) plus bas.
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  // Entité (PartnerBusiness) à laquelle ce dossier de l'Offre Partenaire Fondateur est
  // rattaché — jamais null en pratique après création (voir applyToProgram/
  // ensureDefaultPartnerBusiness.js, qui crée une entité minimale même pour un
  // partenaire "particulier" n'en ayant jamais explicitement créé une).
  businessId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PartnerBusiness",
    default: null,
  },

  // Activité de l'entité pour ce dossier (loueur/vendeur/exportateur/chauffeur —
  // voir server/constants/partnerTaxonomy.js), distincte de `partnerType`
  // (ancien enum plus détaillé, conservé pour les LOI/Agreement déjà générés).
  activity: { type: String, enum: [...ACTIVITIES, null], default: null },

  // Pays dénormalisé depuis User.country au moment de la candidature (voir
  // applyToProgram) — utilisé pour le filtrage CRM admin par pays (l'ancien
  // plafond des 20 Founding Partners par pays a été retiré, voir
  // checkFoundingCapacity).
  country: { type: String, uppercase: true, default: null },

  // ── Statut du flux d'onboarding ───────────────────────────────────────────
  status: {
    type: String,
    enum: [
      "brouillon",     // En cours de remplissage
      "soumis",        // Soumis pour review admin
      "en_review",     // Admin en train d'examiner
      "loi_envoyee",   // LOI générée et envoyée au partenaire
      "loi_signee",    // LOI signée par le partenaire
      "accord_envoye", // Founding Partner Agreement envoyé
      "accord_signe",  // Agreement signé → activation
      "actif",         // Partenaire Fondateur actif (adhésion signée en ligne depuis le 23/12/2026)
      "rejete",        // Dossier rejeté (ancien circuit)
      "info_demandee", // Informations complémentaires requises (ancien circuit)
      "retire",        // Offre retirée après coup par l'équipe (motif dans `retrait`)
    ],
    default: "brouillon",
  },

  // ── Type de partenaire ────────────────────────────────────────────────────
  partnerType: {
    type: String,
    enum: [
      "agence_location",
      "concessionnaire",
      "importateur_exportateur",
      "chauffeur_professionnel",
      "expert_auto",
      // Partenaire vendant une expérience et non un véhicule (plongée, quad,
      // jetski…) — cible de ACTIVITY_TO_PARTNER_TYPE.loisirs. Sans cette
      // valeur, un dossier d'onboarding loisirs échouait à la validation.
      "activites_loisirs",
      // Vente de pièces détachées — cible de ACTIVITY_TO_PARTNER_TYPE.pieces.
      "pieces_detachees",
      "transitaire_logistique",
      "financement",
      "assurance",
      "inspecteur_vehicles",
    ],
    default: "concessionnaire",
  },

  // ── Statut légal du partenaire ────────────────────────────────────────────
  // Détermine l'exigence documentaire à la soumission (ancien circuit de candidature, retiré le 23/12/2026) :
  // "particulier" → une seule pièce justificative au choix suffit (CNI,
  // passeport, autre), jamais l'ensemble des documents d'entreprise ;
  // "professionnel"/"entreprise" → documents légaux d'entreprise (legalDocs).
  legalEntityType: {
    type: String,
    enum: ["particulier", "professionnel", "entreprise"],
    default: "entreprise",
  },

  // ── Pièce justificative — uniquement pour legalEntityType "particulier" ───
  individualDoc: {
    type: { type: String, enum: ["cni", "passeport", "autre", null], default: null },
    file: { type: String, default: null },
  },

  // Vrai uniquement une fois l'Accord signé (adhésion en ligne, voir adhererOffre) — pas dès la création
  // du dossier, sinon le badge "🌟 FP" affiché dans l'admin (AdminPanel.jsx) apparaît
  // même sur des brouillons jamais soumis ni examinés.
  isFoundingPartner: { type: Boolean, default: false },
  // Rappel « fin de l'Offre Partenaire Fondateur dans 30 jours » déjà envoyé
  // (01/01/2027, services/rappelsFormules.js) : « f30:<fin> ».
  rappelsEnvoyes: { type: [String], default: [] },

  // Retrait de l'offre par l'équipe (adminRetirerOffre) : date, auteur, motif.
  retrait: {
    le:    { type: Date, default: null },
    par:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    motif: { type: String, default: "" },
  },

  // ── Acceptation électronique des documents légaux (LOI, Agreement, Verification Policy) ──
  legalAcceptance: {
    accepted:   { type: Boolean, default: false },
    acceptedAt: { type: Date, default: null },
    ip:         { type: String, default: null },
  },

  // ── Commissions fondateur (verrouillées à la signature) ───────────────────
  // Taux affichés dans la LOI et l'Accord, en POURCENTAGES entiers (10 = 10 %),
  // contrairement à PricingConfig qui stocke des fractions.
  //
  // ⚠️ Ces valeurs sont DÉCLARATIVES : le taux réellement facturé est calculé
  // par pricingEngine.resolveCommissionRate depuis PricingConfig.foundingPartner
  // et la date `lockedAt`. Elles doivent donc rester alignées sur cette
  // configuration — un écart signifierait qu'un partenaire signe un taux et en
  // paie un autre, ce qui s'est produit : un accord affichait 5 % de commission
  // sur la location quand le moteur en facturait 10 %.
  //
  // Le commentaire précédent décrivait deux paliers dans le temps (5 %/1 % la
  // première année, 7 %/2 % ensuite) et renvoyait à `foundingPartnerRates.js`
  // comme « seule source de vérité » : ni ce fichier ni la fonction
  // `foundingRateFor` n'ont jamais existé dans le dépôt. Grille réelle depuis
  // le 2026-10-27 (grille unique, fondateur = standard) : location 10 %,
  // essai et vente 2 %, chauffeur 10 %.
  commissions: {
    location:  { type: Number, default: 10 },
    vente:     { type: Number, default: 2 },
    chauffeur: { type: Number, default: 10 },
    lockedAt:  { type: Date, default: null },
  },

  // ── SECTION 1 : Informations entreprise (VA-FP-001) ──────────────────────
  companyInfo: {
    legalName:           { type: String, trim: true, default: "" },
    registrationNumber:  { type: String, trim: true, default: "" },
    incorporationDate:   { type: Date, default: null },
    registrationCountry: { type: String, trim: true, default: "" },
    address:             { type: String, trim: true, default: "" },
    website:             { type: String, trim: true, default: "" },
    email:               { type: String, trim: true, default: "" },
    phone:               { type: String, trim: true, default: "" },
    whatsapp:            { type: String, trim: true, default: "" },
    wechat:              { type: String, trim: true, default: "" },
    mainContact:         { type: String, trim: true, default: "" },
    mainContactPosition: { type: String, trim: true, default: "" },
  },

  // ── SECTION 2 : Documents légaux (base64 ou URL) ──────────────────────────
  legalDocs: {
    businessRegistration: { type: String, default: null },
    businessLicense:      { type: String, default: null },
    exportLicense:        { type: String, default: null },
    taxCertificate:       { type: String, default: null },
    proofOfAddress:       { type: String, default: null },
  },

  // ── SECTION 3 : Vérification commerciale ──────────────────────────────────
  businessVerification: {
    companyPresentation:  { type: String, default: null },
    brands:               { type: [String], default: [] },
    mainActivities:       { type: [String], default: [] },
    exportMarkets:        { type: [String], default: [] },
    annualExportCapacity: { type: String, default: "" },
    yearsExperience:      { type: Number, default: 0 },
    oemAuthorization:     { type: String, default: null },
    // Types d'entité (peuvent en cumuler plusieurs : usine + exportateur, etc.)
    entityTypes:          { type: [String], enum: ["factory", "dealer", "exporter", "importer", "agent"], default: [] },
  },

  // ── SECTION 4 : Médias pour intégration plateforme ────────────────────────
  platformMedia: {
    logo:             { type: String, default: null },
    companyPhotos:    { type: [String], default: [] },
    officePhotos:     { type: [String], default: [] },
    showroomPhotos:   { type: [String], default: [] },
    warehousePhotos:  { type: [String], default: [] },
    teamPhotos:       { type: [String], default: [] },
    promotionalVideo: { type: String, default: null },
  },

  // ── SECTION 5 : Inventaire véhicules ──────────────────────────────────────
  vehicleInventory: {
    newVehicles:        { type: Boolean, default: false },
    usedVehicles:       { type: Boolean, default: false },
    electricVehicles:   { type: Boolean, default: false },
    hybridVehicles:     { type: Boolean, default: false },
    luxuryVehicles:     { type: Boolean, default: false },
    commercialVehicles: { type: Boolean, default: false },
  },

  // ── SECTION 6 : Capacités d'export ────────────────────────────────────────
  exportCapabilities: {
    shippingPorts:    { type: [String], default: [] },
    shippingMethods:  { type: [String], default: [] },
    shippingPartners: { type: [String], default: [] },
    incoterms: {
      exw: { type: Boolean, default: false },
      fob: { type: Boolean, default: false },
      cif: { type: Boolean, default: false },
      dap: { type: Boolean, default: false },
      ddp: { type: Boolean, default: false },
    },
  },

  // ── SECTION 7 : Informations de paiement ──────────────────────────────────
  paymentInfo: {
    acceptedMethods:   { type: [String], default: [] },
    bankName:          { type: String, default: "" },
    preferredCurrency: { type: String, default: "" },
  },

  // ── SECTION 8 : Conditions commerciales (structurées) ─────────────────────
  commercialTerms: {
    minimumOrderQuantity: { type: String, default: "" },
    // Acompte
    depositPercentage:    { type: Number, default: null },   // 10 / 20 / 30 / 40 / 50
    depositTiming:        { type: String, default: "" },     // before_shipment / after_inspection / at_boarding / at_reception
    // Délai de livraison
    deliveryDays:         { type: Number, default: null },   // 15 / 30 / 45 / 60
    // Garantie
    warrantyAvailable:    { type: Boolean, default: null },
    warrantyMonths:       { type: Number, default: null },
    // Inspection
    inspectionType:       { type: String, default: "" },     // mandatory / optional / none
    inspectionAgency:     { type: String, default: "" },     // sgs / bureau_veritas / tuv / other
    // Paiement (multi-sélection)
    paymentModes:         { type: [String], default: [] },   // wire_transfer / lc / tt / cash / escrow
  },

  // ── CRM Admin (Founding Partners Directory) ───────────────────────────────
  adminCRM: {
    crmStatus:          { type: String, enum: ["interested", "reserved", "verified", "active", "inactive"], default: "interested" },
    lastContactDate:    { type: Date, default: null },
    lastContactChannel: { type: String, enum: ["whatsapp", "wechat", "email", "phone", "meeting", "other", ""], default: "" },
    nextFollowUpDate:   { type: Date, default: null },
    internalNotes:      { type: String, default: "" },
    priority:           { type: String, enum: ["high", "medium", "low"], default: "medium" },
    assignedTo:         { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },

  // ── LOI (Letter of Intent) ────────────────────────────────────────────────
  loi: {
    content:            { type: String, default: null },
    sentAt:             { type: Date, default: null },
    signedAt:           { type: Date, default: null },
    signerName:         { type: String, default: "" },
    signerPosition:     { type: String, default: "" },
    signatureIp:        { type: String, default: null },
    signatureUserAgent: { type: String, default: null },
    documentHash:       { type: String, default: null }, // SHA-256 du contenu au moment de la signature
    signingToken:       { type: String, default: null }, // token URL sécurisé (64 hex)
    signingTokenExpires:{ type: Date,   default: null },
  },

  // ── Founding Partner Agreement ────────────────────────────────────────────
  agreement: {
    content:            { type: String, default: null },
    sentAt:             { type: Date, default: null },
    signedAt:           { type: Date, default: null },
    signerName:         { type: String, default: "" },
    signerPosition:     { type: String, default: "" },
    signatureIp:        { type: String, default: null },
    signatureUserAgent: { type: String, default: null },
    documentHash:       { type: String, default: null }, // SHA-256 du contenu au moment de la signature
    signingToken:       { type: String, default: null }, // token URL sécurisé (64 hex)
    signingTokenExpires:{ type: Date,   default: null },
  },

  // ── Revue admin ───────────────────────────────────────────────────────────
  adminReview: {
    reviewedBy:    { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt:    { type: Date, default: null },
    decision:      { type: String, enum: ["approved", "rejected", "info_requested", null], default: null },
    note:          { type: String, default: "" },
    infoRequested: { type: String, default: "" },
  },

  // Dernière relance (manuelle ou automatique) envoyée au partenaire pour un
  // dossier resté incomplet — évite de spammer le même partenaire à chaque
  // passage du job de relance automatique (voir utils/partnerReminders.js).
  lastReminderSentAt: { type: Date, default: null },
  // Relances de signature envoyées (3 au plus — utils/partnerReminders.js).
  reminderCount:      { type: Number, default: 0 },

  // ── Audit log ──────────────────────────────────────────────────────────────
  auditLog: [auditEntrySchema],

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// ── Auto-génération numéro de référence ───────────────────────────────────────
// Utilise le dernier numéro existant pour l'année courante (tri lexicographique
// sur le suffix zéro-padé), plus robuste qu'un countDocuments() non-atomique.
// L'unicité est de toute façon garantie par l'index unique sur referenceNumber.
// Type de partenaire aligné sur le métier (01/01/2027) : la carte « Type de
// partenaire » de l'assistant n'est pas obligatoire, et un partenaire qui ne
// la touchait pas gardait la valeur par défaut « concessionnaire » — un
// chauffeur (Taxi Confort Maroc) enregistré comme concessionnaire, faussant le
// filtre par type de l'administration. Seule la valeur par défaut est
// corrigée : un type spécialisé choisi exprès (assurance, expert…) reste.
export function typePartenaireDuMetier(activity, partnerType) {
  const attendu = activity && ACTIVITY_TO_PARTNER_TYPE[activity];
  return attendu && partnerType === "concessionnaire" && attendu !== "concessionnaire" ? attendu : partnerType;
}
partnerOnboardingSchema.pre("validate", function () {
  this.partnerType = typePartenaireDuMetier(this.activity, this.partnerType);
});

partnerOnboardingSchema.pre("save", async function () {
  if (!this.referenceNumber) {
    const year = new Date().getFullYear();
    const prefix = `VA-FP-${year}-`;
    const last = await mongoose.model("PartnerOnboarding")
      .findOne({ referenceNumber: { $regex: `^${prefix}` } })
      .sort({ referenceNumber: -1 })
      .select("referenceNumber")
      .lean();
    let seq = 1;
    if (last?.referenceNumber) {
      const n = parseInt(last.referenceNumber.slice(prefix.length), 10);
      if (!isNaN(n)) seq = n + 1;
    }
    this.referenceNumber = `${prefix}${String(seq).padStart(3, "0")}`;
  }
  this.updatedAt = new Date();
});

// ── Calcul % de complétion (virtual) ─────────────────────────────────────────
partnerOnboardingSchema.virtual("completionPercent").get(function () {
  const checks = [
    !!(this.companyInfo?.legalName && this.companyInfo?.registrationNumber),
    // Documents légaux retirés (2026-12-15) : ils relèvent de la vérification
    // partenaire (« Mon dossier »), plus de la candidature Fondateur.
    !!(this.businessVerification?.brands?.length > 0),
    !!(this.platformMedia?.logo),
    !!(Object.values(this.vehicleInventory?.toObject?.() || {}).some(Boolean)),
    !!(this.exportCapabilities?.shippingPorts?.length > 0),
    !!(this.commercialTerms?.paymentModes?.length > 0),
    !!(this.commercialTerms?.deliveryDays),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
});

partnerOnboardingSchema.set("toJSON", {
  virtuals: true,
  transform: (_doc, ret) => {
    // Ne jamais exposer les tokens de signature dans les réponses API
    if (ret.loi) {
      delete ret.loi.signingToken;
      delete ret.loi.signingTokenExpires;
    }
    if (ret.agreement) {
      delete ret.agreement.signingToken;
      delete ret.agreement.signingTokenExpires;
    }
    return ret;
  },
});
// toObject doit avoir le même transform que toJSON (ils sont indépendants)
partnerOnboardingSchema.set("toObject", {
  virtuals: true,
  transform: (_doc, ret) => {
    if (ret.loi) {
      delete ret.loi.signingToken;
      delete ret.loi.signingTokenExpires;
    }
    if (ret.agreement) {
      delete ret.agreement.signingToken;
      delete ret.agreement.signingTokenExpires;
    }
    return ret;
  },
});

// Un utilisateur ne peut avoir qu'un seul dossier de l'Offre Partenaire Fondateur par entité
// (remplace l'ancien `unique: true` sur userId seul, voir commentaire businessId
// plus haut). Le script de migration (server/scripts/migratePartnerOnboardingToBusinessId.js)
// doit avoir rattaché tous les dossiers existants à une entité AVANT que cet
// index ne soit actif en production, sans quoi deux dossiers historiques
// partageant temporairement businessId=null entreraient en collision.
partnerOnboardingSchema.index({ userId: 1, businessId: 1 }, { unique: true });
partnerOnboardingSchema.index({ status: 1 });
partnerOnboardingSchema.index({ isFoundingPartner: 1 });
partnerOnboardingSchema.index({ createdAt: -1 });
// Comptage rapide de la limite des 20 Founding Partners PAR PAYS (voir
// checkFoundingCapacity dans partnerOnboardingController.js).
partnerOnboardingSchema.index({ country: 1, status: 1 });
// Index pour recherche rapide par token de signature (sparse = ignore les null)
partnerOnboardingSchema.index({ "loi.signingToken": 1 },       { sparse: true });
partnerOnboardingSchema.index({ "agreement.signingToken": 1 }, { sparse: true });

const PartnerOnboarding =
  mongoose.models.PartnerOnboarding ||
  mongoose.model("PartnerOnboarding", partnerOnboardingSchema);

export default PartnerOnboarding;
