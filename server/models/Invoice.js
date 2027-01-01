import mongoose from "mongoose";

const invoiceLineSchema = new mongoose.Schema({
  booking:            { type: mongoose.Schema.Types.ObjectId, ref: "Booking" },
  // Ligne du registre (vente de véhicule, import-export) — 13/12/2026.
  ledger:             { type: mongoose.Schema.Types.ObjectId, ref: "CommissionLedger" },
  bookingRef:         { type: String },
  serviceType:        { type: String },  // location | essai | chauffeur | leasing | … | vente | import-export | abonnement | mise_en_avant
  // Libellé d'une ligne de formule ou de mise en avant (« Abonnement Pro — 6 mois »).
  libelle:            { type: String, default: null },
  montantTransaction: { type: Number, default: 0 },
  commissionRate:     { type: Number, default: 0 },
  commissionAmount:   { type: Number, default: 0 },
  devise:             { type: String, default: "USD" },
  completedAt:        { type: Date },
}, { _id: false });

const invoiceSchema = new mongoose.Schema({
  reference:       { type: String, unique: true },
  partner:         { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

  // Entreprise (PartnerBusiness) facturée — null = facture "historique"
  // regroupant tous les véhicules/chauffeurs SANS entité assignée (voir
  // Vehicle.business/Driver.business), ce qui reproduit exactement l'ancien
  // comportement (une facture par partenaire/mois) pour tout partenaire
  // n'utilisant pas le multi-entité. Un partenaire à plusieurs entités reçoit
  // une facture PAR ENTITÉ et par mois (voir invoiceController — le champ
  // null compte comme une valeur à part entière dans l'index unique
  // ci-dessous, donc un seul "bucket sans entité" par mois, et un par entité).
  businessId:      { type: mongoose.Schema.Types.ObjectId, ref: "PartnerBusiness", default: null },

  month:           { type: Number, required: true, min: 1, max: 12 },
  year:            { type: Number, required: true },
  lines:           [invoiceLineSchema],
  totalCommission: { type: Number, default: 0 },
  devise:          { type: String, default: "USD" },
  // Cycle de vie (référentiel financier v1.0, §5.1), adapté aux statuts
  // existants plutôt que dupliqué :
  //   pending        = émise (et envoyée : voir envoyeeLe)
  //   partially_paid = règlements CONFIRMÉS inférieurs au montant dû
  //   paid           = règlements confirmés ≥ montant dû
  //   overdue        = échéance passée, pas entièrement réglée
  //   disputed       = contestée (motif) — gelée jusqu'à décision
  //   cancelled      = annulée (motif) — la somme n'est plus exigée
  // « Paiement déclaré / en vérification » n'est pas un statut stocké : il se
  // lit dans les ReglementVitAuto « declare » de la facture, qui ne comptent
  // jamais dans le payé. Le statut se recalcule par
  // services/finance/reglementsVitAuto.js (statutFacture).
  status: {
    type: String,
    enum: ["pending", "partially_paid", "paid", "overdue", "disputed", "cancelled"],
    default: "pending",
  },
  dueDate:       { type: Date },
  paidAt:        { type: Date, default: null },
  paymentMethod: { type: String, default: null },
  notes:         { type: String, default: null },
  // Total des règlements CONFIRMÉS imputés sur la facture (devise de la facture).
  montantRegle:  { type: Number, default: 0 },
  envoyeeLe:     { type: Date, default: null },
  // Historique des relances (§5.2) — une ligne par envoi, jamais réécrite.
  relances: [{
    _id: false,
    type:       { type: String, enum: ["emission", "avant_echeance", "retard", "paiement_confirme"] },
    numero:     { type: Number, default: 1 },
    envoyeeLe:  { type: Date, default: Date.now },
    canal:      { type: String, default: "notification+email" },
  }],
  // Contestation ou annulation : qui, quand, pourquoi.
  decisionStatut: {
    statut: { type: String, default: null },
    motif:  { type: String, default: null },
    par:    { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    le:     { type: Date, default: null },
  },
  createdAt:     { type: Date, default: Date.now },
  updatedAt:     { type: Date, default: Date.now },
});

// Remplace l'ancien index unique { partner, year, month } (voir
// scripts/migrateInvoiceBusinessIndex.js — à lancer manuellement en
// production après déploiement de ce schéma pour supprimer l'ancien index,
// qui sinon continuerait à bloquer la création d'une 2e facture pour le même
// partenaire/mois dès qu'une entité distincte est facturée séparément).
// Une facture par devise (exploitant, 13/12/2026) : un partenaire ayant des
// transactions en DH et en euros le même mois reçoit deux factures, jamais une
// conversion. L'ancien index sans devise est retiré au démarrage par la
// migration « invoice-index-par-devise-2026-12-13 » (syncIndexes).
invoiceSchema.index({ partner: 1, businessId: 1, year: 1, month: 1, devise: 1 }, { unique: true });
invoiceSchema.index({ status: 1 });

invoiceSchema.pre("save", function () {
  this.updatedAt = new Date();
});

const Invoice = mongoose.models.Invoice || mongoose.model("Invoice", invoiceSchema);
export default Invoice;
