import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  // ── Lien avec la commande — exactement UN des trois (voir pre-validate
  // ci-dessous). ServiceRequest/InsuranceRequest couvrent le paiement d'un
  // devis approuvé (assurance, transport, garantie...), qui n'avait jusqu'ici
  // aucun moyen de règlement depuis l'interface client.
  booking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Booking",
    default: null,
  },
  serviceRequest: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "ServiceRequest",
    default: null,
  },
  insuranceRequest: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "InsuranceRequest",
    default: null,
  },

  // ── Montant (USD) ──────────────────────────────────────────
  amount:   { type: Number, required: true },
  devise:   { type: String, default: "USD" },

  // ── Méthode de paiement ───────────────────────────────────
  method: {
    type: String,
    enum: ["card", "orange_money", "wave", "mtn", "moov", "paypal", "applepay", "cash", "virement", "test"],
    required: true,
  },

  // ── Statut ────────────────────────────────────────────────
  // "partially_refunded" ajouté (Booking Engine — Remboursements, 2026-09) —
  // voir refundedAmount ci-dessous et server/services/payment/refundService.js.
  status: {
    type: String,
    // "expired" (2026-11-28) : tentative abandonnée par le client (autre moyen
    // de paiement, montant modifié, page restée ouverte trop longtemps) —
    // remplacée par une nouvelle tentative, voir paymentController.initiatePayment.
    enum: ["pending", "completed", "failed", "refunded", "partially_refunded", "expired"],
    default: "pending",
  },
  expireLe: { type: Date, default: null },
  // Règlement reçu APRÈS l'abandon de la tentative alors qu'une autre était
  // déjà active : argent réellement reçu, doublon possible — l'équipe est
  // alertée et décide (remboursement avec preuve, refundService.js).
  encaissementTardif: {
    recuLe:    { type: Date, default: null },
    reference: { type: String, default: null },
  },

  // ── Référence externe (ID transaction/session opérateur) ──
  transactionId: { type: String, default: null },
  // Fournisseur réellement utilisé (« paydunya » pour l'agrégateur, qui
  // encaisse carte et mobile money sur une seule page) et montant envoyé dans
  // SA devise (XOF) — comparé au montant confirmé avant de valider.
  fournisseur:         { type: String, default: null },
  montantFournisseur:  { type: Number, default: null },

  // ── Détails selon méthode (données masquées) ──────────────
  paymentDetails: {
    // Carte bancaire
    cardLast4:   { type: String },
    cardHolder:  { type: String },
    // Mobile Money
    mobileNumber:{ type: String },
    // Commun
    provider:    { type: String },
  },

  // ── Passerelle réelle (Stripe/Orange Money/Wave) ──────────
  // URL de paiement à laquelle rediriger le client (checkout hébergé par le
  // fournisseur) — null tant que le paiement n'est pas initié.
  checkoutUrl: { type: String, default: null },
  // true si aucun identifiant fournisseur n'était configuré au moment du
  // paiement (voir server/services/payment/) : le paiement a été traité par
  // le mode sandbox interne, pas par un vrai fournisseur — jamais à confondre
  // avec un paiement réellement encaissé, distinction utile pour l'admin.
  simulated: { type: Boolean, default: false },
  // Horodatage de la dernière notification webhook reçue (audit).
  webhookReceivedAt: { type: Date, default: null },
  // Jeton secret à haute entropie généré côté serveur à la création du checkout
  // (Orange Money uniquement — ne signe pas ses callbacks avec un HMAC standard,
  // voir orangeMoneyProvider.js). Embarqué dans notif_url, jamais renvoyé au
  // client : sans lui, n'importe qui connaissant/devinant un order_id pourrait
  // simuler un paiement réussi en appelant directement le webhook.
  webhookToken: { type: String, default: null, select: false },

  // ── Remboursement (Booking Engine — Remboursements, 2026-09) ──────────────
  // Ces champs existaient déjà mais n'étaient jamais écrits nulle part avant
  // cette phase (voir server/services/payment/refundService.js, seul point
  // d'écriture désormais). `refundedAmount` cumule plusieurs remboursements
  // partiels jusqu'à `amount` — au-delà, status passe à "refunded".
  refundedAmount: { type: Number, default: 0 },
  refundedAt:      { type: Date, default: null },
  refundReason:    { type: String, default: null },
  // Trace de CHAQUE remboursement (2026-11-01) : un remboursement manuel n'est
  // enregistré qu'avec la référence de l'opération réelle (virement, reçu
  // mobile money…) ; un automatique, avec l'identifiant rendu par le prestataire.
  // Jamais « remboursé » sur la seule parole d'un bouton.
  remboursements: {
    type: [{
      montant:        { type: Number, required: true },
      mode:           { type: String, enum: ["automatique", "manuel"], required: true },
      reference:      { type: String, required: true, trim: true, maxlength: 120 },
      preuve:         { nom: { type: String, default: null }, url: { type: String, default: null }, type: { type: String, default: null } },
      effectueLe:     { type: Date, required: true },
      enregistrePar:  { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      enregistreLe:   { type: Date, default: Date.now },
      motif:          { type: String, default: null, maxlength: 500 },
      // Statut chez le prestataire (2026-11-28) : un remboursement Stripe peut
      // rester « en_attente » puis échouer. Le montant en attente est déjà
      // compté dans refundedAmount (aucun second remboursement possible) et en
      // est retiré si le prestataire annonce l'échec.
      statut:         { type: String, enum: ["effectue", "en_attente", "echoue"], default: "effectue" },
    }],
    default: [],
  },

  createdAt: { type: Date, default: Date.now },
});

paymentSchema.index({ booking: 1 });
paymentSchema.index({ serviceRequest: 1 });
paymentSchema.index({ insuranceRequest: 1 });
paymentSchema.index({ status: 1 });
// Un seul paiement actif (pending/completed) par cible — empêche les doublons
// en cas de double-clic/retry concurrent, contrainte appliquée au niveau base.
paymentSchema.index(
  { booking: 1 },
  { unique: true, partialFilterExpression: { booking: { $type: "objectId" }, status: { $in: ["pending", "completed"] } }, name: "unique_active_payment_per_booking" }
);
paymentSchema.index(
  { serviceRequest: 1 },
  { unique: true, partialFilterExpression: { serviceRequest: { $type: "objectId" }, status: { $in: ["pending", "completed"] } }, name: "unique_active_payment_per_service_request" }
);
paymentSchema.index(
  { insuranceRequest: 1 },
  { unique: true, partialFilterExpression: { insuranceRequest: { $type: "objectId" }, status: { $in: ["pending", "completed"] } }, name: "unique_active_payment_per_insurance_request" }
);

// Exactement une cible (booking XOR serviceRequest XOR insuranceRequest).
paymentSchema.pre("validate", function (next) {
  const targets = [this.booking, this.serviceRequest, this.insuranceRequest].filter(Boolean);
  if (targets.length !== 1) {
    return next(new Error("Un paiement doit référencer exactement une cible (booking, serviceRequest ou insuranceRequest)."));
  }
  next();
});

const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
export default Payment;
