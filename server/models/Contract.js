import mongoose from "mongoose";

const contractSchema = new mongoose.Schema({
  booking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Booking",
    required: true,
    unique: true,
  },

  contractNumber: {
    type: String,
    unique: true,
  },

  // Devise des montants ci-dessous (terms.*XOF — noms conservés, voir
  // server/scripts/migrate-vehicle-booking-to-usd.mjs) : "USD" pour tout
  // contrat généré après la refonte du modèle économique, "XOF" pour les
  // contrats historiques migrés (valeurs converties, jamais réinterprétées).
  currency: { type: String, default: "USD" },
  // Taux appliqué quand les montants USD de la réservation ont été figés en
  // devise du pays de l'annonce à la création (utils/contratEnDeviseLocale.js, 2026-12-03).
  tauxChange: {
    de:     { type: String },
    vers:   { type: String },
    taux:   { type: Number },
    source: { type: String },
    tauxDu: { type: Date },
  },

  type: {
    type: String,
    enum: ["location", "essai", "chauffeur", "leasing"],
    required: true,
  },

  // Informations client
  client: {
    firstName:  { type: String },
    lastName:   { type: String },
    email:      { type: String },
    phone:      { type: String },
    idType:     { type: String, enum: ["cni", "passport", "permis"] },
    idNumber:   { type: String },
    address:    { type: String },
  },

  // Informations vendeur / partenaire
  vendor: {
    name:   { type: String },
    email:  { type: String },
    phone:  { type: String },
  },

  // Informations véhicule
  vehicle: {
    name:         { type: String },
    brand:        { type: String },
    year:         { type: Number },
    licensePlate: { type: String },
    color:        { type: String },
    mileage:      { type: Number },
  },

  // Conditions financières
  terms: {
    startDate:        { type: Date },
    endDate:          { type: Date },
    days:             { type: Number },
    pickupLocation:   { type: String },
    returnLocation:   { type: String },
    dailyRateXOF:     { type: Number },
    cautionXOF:       { type: Number, default: 0 },  // en USD (voir champ `currency` ci-dessus)
    serviceFeeXOF:    { type: Number, default: 0 },   // en USD, plancher pricingEngine.computeServiceFee()
    optionsXOF:       { type: Number, default: 0 },
    baseXOF:          { type: Number },
    totalXOF:         { type: Number },
    commissionRate:   { type: Number },   // 0.15 ou 0.03
    commissionXOF:    { type: Number },
    partnerPayoutXOF: { type: Number },
    // Leasing
    apportInitial: { type: Number, default: 0 },
    mensualite:    { type: Number, default: 0 },
    dureeLeasing:  { type: Number, default: 0 },
    tauxInteret:   { type: Number, default: 0 },
    totalLeasing:  { type: Number, default: 0 },
  },

  // Signature IP + User-Agent pour valeur légale
  signatureMetadata: {
    ip:        { type: String },
    userAgent: { type: String },
    timestamp: { type: Date },
  },

  // Conditions générales du contrat
  conditions: {
    type: String,
    default: [
      "0. Ce document est un reçu de réservation établi par VIT AUTO entre le client, VIT AUTO et le partenaire — il est à présenter au partenaire lors de la récupération du véhicule et ne constitue pas un contrat de location définitif. Le partenaire peut, s'il le souhaite, délivrer son propre contrat au client.",
      "1. Le locataire s'engage à restituer le véhicule dans l'état décrit au moment de la prise en charge.",
      "2. Tout dommage constaté sera imputé sur la caution versée.",
      "3. Le véhicule doit être restitué avec le même niveau d'essence.",
      "4. L'utilisation du véhicule hors du territoire national est interdite sauf accord écrit.",
      "5. En cas d'accident ou de panne, le locataire doit immédiatement contacter VIT AUTO.",
      "6. Le non-respect des présentes conditions entraîne la perte totale ou partielle de la caution.",
      "7. La vitesse maximale autorisée est celle indiquée par le code de la route local.",
      "8. Il est interdit de sous-louer le véhicule à un tiers.",
    ].join("\n"),
  },

  // Statut du contrat
  status: {
    type: String,
    enum: ["draft", "sent", "signed", "completed", "cancelled"],
    default: "draft",
  },

  // Signature électronique
  isSigned:        { type: Boolean, default: false },
  signedAt:        { type: Date },
  clientSignature: { type: String }, // base64 ou hash de confirmation

  createdAt: { type: Date, default: Date.now },
});

// Génération automatique du numéro de contrat
contractSchema.pre("save", async function (next) {
  if (!this.contractNumber) {
    const count = await mongoose.model("Contract").countDocuments();
    const year = new Date().getFullYear();
    this.contractNumber = `VIT-${year}-${String(count + 1).padStart(5, "0")}`;
  }
  next();
});

const Contract = mongoose.models.Contract || mongoose.model("Contract", contractSchema);
export default Contract;
