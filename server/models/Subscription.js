import mongoose from "mongoose";
import { CIBLES_BOOST, TOUS_PALIERS_BOOST } from "../constants/miseEnAvant.js";

const subscriptionSchema = new mongoose.Schema({
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },

  // "entreprise" est volontairement absent — tarification personnalisée /
  // devis manuel (hors self-service), voir Plans.jsx.
  plan: {
    type: String,
    enum: ["free", "individuel_plus", "business", "exportateur"],
    default: "free",
  },

  // Détails du plan payant actif (un seul à la fois par vendeur) — prix figé
  // au moment de l'activation (voir pricingEngine.getSubscriptionPrice()),
  // pour ne jamais faire varier rétroactivement le montant déjà facturé si
  // l'admin modifie PricingConfig.subscriptions ensuite.
  planDetails: {
    startDate: { type: Date },
    endDate:   { type: Date },
    isActive:  { type: Boolean, default: false },
    // Montant et devise réellement commandés (2026-12-02) ; anciennes
    // commandes en USD reprises telles quelles (lot 5b, 3-0).
    montant:   { type: Number, default: null },
    devise:    { type: String, default: null },
    // Période d'essai accordée par le support. Le plan est ACTIF au sens plein
    // — mêmes avantages, mêmes gardes — mais rien n'a été facturé, et le
    // partenaire doit le savoir : lui laisser croire à un abonnement payé
    // rendrait son expiration incompréhensible.
    isTrial:   { type: Boolean, default: false },
    // Formule suspendue pour facture impayée (01/01/2027) : la facture en
    // cause, sa référence et la date. Effacée au règlement de la facture.
    suspendueImpaye: {
      facture:   { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", default: null },
      reference: { type: String, default: null },
      le:        { type: Date, default: null },
    },
  },

  // ── Essai gratuit ────────────────────────────────────────────────────────
  // Un seul essai par compte, pour toujours. Sans cette trace, un partenaire
  // enchaînerait les essais et n'aurait aucune raison de payer.
  trialUsedAt: { type: Date, default: null },

  // Rappels d'échéance déjà envoyés (01/01/2027, services/rappelsFormules.js) :
  // « j7:<fin> », « j3:<fin> », « fin:<fin> ». La clé porte la date de fin :
  // un renouvellement (nouvelle date) rouvre les rappels de la nouvelle période.
  rappelsEnvoyes: { type: [String], default: [] },

  // Reconduction automatique (01/01/2027) : à sa date de fin, la formule payée
  // repart pour la même durée, facturée sur la facture mensuelle. Vrai à
  // chaque commande passée depuis cette décision ; faux pour les commandes
  // antérieures (conditions de l'époque) tant que le partenaire ne l'active
  // pas. Le partenaire l'arrête ou la réactive dans Mon compte › Ma formule.
  renouvellementAuto: { type: Boolean, default: false },

  // ── Parrainage ───────────────────────────────────────────────────────────
  // Mois gagnés en amenant d'autres partenaires, en attente d'application.
  // Stockés plutôt qu'appliqués immédiatement : un parrain sans abonnement
  // actif au moment où son filleul souscrit perdrait sa récompense si elle
  // n'était qu'une prolongation de date.
  referralCreditMonths: { type: Number, default: 0 },

  // Filleuls déjà récompensés — empêche qu'un même filleul rapporte deux fois
  // (réactivation, second paiement confirmé, double clic de l'administrateur).
  referralRewarded: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],

  // Dernier rapport mensuel de performance envoyé (voir
  // utils/monthlyPartnerReport.js). Sert de verrou d'idempotence : le
  // planificateur passe tous les jours, et sans cette date un redémarrage du
  // serveur le 1ᵉʳ du mois enverrait le rapport deux fois.
  lastMonthlyReportAt: { type: Date, default: null },

  // Crédits « À la une » 7 jours restants, achetés en pack (lot F3a) : sans
  // date limite, consommés après les mises en avant incluses du mois.
  creditsUne: { type: Number, default: 0, min: 0 },

  // Mises en avant (boosts d'annonces) — voir constants/miseEnAvant.js.
  boosts: [
    {
      vehicle:   { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle" },
      // Lot F3a (01/01/2027) : une mise en avant porte sur une annonce de
      // n'importe quel métier. `vehicle` reste rempli pour un véhicule
      // (anciennes lectures) ; `annonce` porte l'identifiant quel que soit le métier.
      cible:     { type: String, enum: [...CIBLES_BOOST, null], default: "vehicule" },
      annonce:   { type: mongoose.Schema.Types.ObjectId, default: null },
      // Pack de 5 « À la une » : crédits ajoutés à l'activation (voir creditsUne).
      creditsAjoutes: { type: Number, default: 0 },
      tier:      { type: String, enum: TOUS_PALIERS_BOOST, default: "30d" },
      startDate: { type: Date },
      endDate:   { type: Date },
      isActive:  { type: Boolean, default: false },
      // Montant et devise réellement commandés (2026-12-03) : devise du pays
      // du partenaire ; anciennes commandes en USD reprises telles quelles.
      montant:   { type: Number, default: null },
      devise:    { type: String, default: null },
      paidAt:    { type: Date },
      promoCode: { type: String, default: null }, // code DiscountCampaign appliqué, le cas échéant
      // Référence de paiement de la commande (libellé du virement) — voir
      // services/finance/reglementsVitAuto.js referenceCommande.
      reference: { type: String, default: null },
      demandeeLe: { type: Date, default: null },
      // « facture_mensuelle » (01/01/2027) : activée tout de suite, réclamée
      // sur la facture mensuelle ; « virement » : ancienne commande prépayée.
      facturation: { type: String, enum: ["virement", "facture_mensuelle"], default: "virement" },
      // Bilan chiffré (lot F3b, 02/01/2027) : compteurs de l'annonce relevés à
      // l'activation, puis à la fin ; envoyé au partenaire une seule fois.
      bilan: {
        vuesDepart:       { type: Number, default: null },
        affichagesDepart: { type: Number, default: null },
        vues:             { type: Number, default: null },
        affichages:       { type: Number, default: null },
        demandes:         { type: Number, default: null },
        demandesAvant:    { type: Number, default: null },
        calculeLe:        { type: Date,   default: null },
        envoyeLe:         { type: Date,   default: null },
      },
    },
  ],

  // Historique des paiements d'abonnement
  paymentHistory: [
    {
      planTier: { type: String, enum: ["individuel_plus", "business", "exportateur"] },
      amount:  { type: Number },
      // Devise de `amount` (2026-12-02) : MAD pour les prix officiels en
      // dirhams ; absente sur les commandes antérieures, toutes en USD.
      devise:  { type: String, default: "USD" },
      method:  { type: String },
      paidAt:  { type: Date, default: Date.now },
      // « facture » (01/01/2027) : formule activée, montant inscrit au registre
      // pour la facture mensuelle — ni payé, ni en attente de virement.
      // « annule » : commande annulée par l'administration avant facturation.
      status:  { type: String, enum: ["pending", "completed", "failed", "facture", "annule"], default: "pending" },
      period:  { type: String }, // ex: "2026-04"
      promoCode: { type: String, default: null }, // code DiscountCampaign appliqué, le cas échéant
      reference: { type: String, default: null }, // référence de paiement de la commande
      // Durée achetée (2026-12-17) : 1 mois, ou 12 mois au tarif annuel
      // (10 mois facturés — décision de l'exploitant, « 2 mois offerts »).
      dureeMois: { type: Number, enum: [1, 6, 12], default: 1 },
      facturation: { type: String, enum: ["virement", "facture_mensuelle"], default: "virement" },
    },
  ],

  // Statistiques cumulées
  stats: {
    totalRevenue:      { type: Number, default: 0 }, // revenus bruts
    totalCommission:   { type: Number, default: 0 }, // commissions versées à VIT AUTO
    totalPayout:       { type: Number, default: 0 }, // net perçu
    totalBookings:     { type: Number, default: 0 },
  },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Vérifie si un plan payant est actif en ce moment (n'importe lequel des 3 —
// remplace l'ancien isProActive spécifique au plan "pro" unique).
subscriptionSchema.virtual("isPlanActive").get(function () {
  if (this.plan === "free") return false;
  if (!this.planDetails?.isActive) return false;
  if (!this.planDetails?.endDate) return false;
  return new Date() < this.planDetails.endDate;
});

subscriptionSchema.set("toJSON", { virtuals: true });

subscriptionSchema.pre("save", function () {
  this.updatedAt = new Date();
});

const Subscription = mongoose.models.Subscription || mongoose.model("Subscription", subscriptionSchema);
export default Subscription;
