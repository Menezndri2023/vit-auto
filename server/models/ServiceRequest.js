import mongoose from "mongoose";

// Demandes pour les catégories de la "plateforme de services" qui n'ont pas
// encore de flux dédié (contrairement à l'assurance — voir InsuranceRequest.js).
// Inspection/séquestre existent aussi comme mécanismes de workflow propres à
// Import/Export (statuts inspection_requested/in_escrow), mais aucune
// commission n'y était appliquée — ils sont donc également exposés ici en
// service à la demande, indépendant d'une transaction IE, pour que
// PricingConfig.services.inspection/sequestre soit réellement facturable.
// Même gabarit que InsuranceRequest (décision manuelle admin, pas de
// prestataire tiers intégré), généralisé par `category` pour éviter de
// dupliquer des modèles/controllers/routes quasi identiques.
// Services SUSPENDUS (exploitant, 2026-10-28) : le séquestre (VIT AUTO qui
// détiendrait des fonds pour compte de tiers) et le change de devises sont des
// activités soumises à agrément. Ils ne sont plus proposés tant qu'aucun
// prestataire agréé n'est branché : aucune nouvelle demande, aucune
// approbation. Les demandes existantes sont conservées et peuvent être refusées.
export const SERVICES_SUSPENDUS = ["sequestre", "change_devises"];

export const SERVICE_REQUEST_CATEGORIES = [
  "inspection", "transport", "transit", "douanes", "immatriculation", "garantie", "financement", "change_devises", "sequestre",
];

const serviceRequestSchema = new mongoose.Schema({
  client:   { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  category: { type: String, enum: SERVICE_REQUEST_CATEGORIES, required: true },

  vehicle:     { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },
  vehicleInfo: { type: String, trim: true, default: "" }, // saisie libre si pas de véhicule référencé

  // Champs propres à chaque catégorie (ex. pays/mode pour transport, devises
  // pour change_devises) — volontairement libre plutôt que 7 schémas dédiés.
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  notes:   { type: String, trim: true, maxlength: 1000, default: "" },

  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },

  // Devis proposé par l'admin à l'approbation, dans la devise du pays du
  // client (lot 5a, exploitant 2026-12-04 « zéro conversion »).
  quotedAmount:   { type: Number, default: null },
  quotedCurrency: { type: String, uppercase: true, trim: true, default: null },
  // Ancien devis en USD (avant le lot 5a), gardé pour l'historique jusqu'au lot 5b.
  quotedAmountUSD: { type: Number, default: null },
  commission: {
    rate:   { type: Number, default: null }, // depuis PricingConfig.services.<category>
    amount: { type: Number, default: null }, // dans `devise` (celle du devis)
    devise: { type: String, uppercase: true, trim: true, default: null },
  },

  decisionNote: { type: String, default: null },
  decisionAt:   { type: Date, default: null },
  decisionBy:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

  // Paiement du devis — voir paymentController.js (Payment.serviceRequest),
  // même passerelle (Stripe/Orange Money/Wave) que les réservations.
  isPaid: { type: Boolean, default: false },
  paidAt: { type: Date, default: null },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

serviceRequestSchema.pre("save", function (next) {
  this.updatedAt = new Date();
  next();
});

serviceRequestSchema.index({ status: 1 });
serviceRequestSchema.index({ client: 1 });
serviceRequestSchema.index({ category: 1 });

const ServiceRequest =
  mongoose.models.ServiceRequest || mongoose.model("ServiceRequest", serviceRequestSchema);

export default ServiceRequest;
