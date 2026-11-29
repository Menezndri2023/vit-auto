import mongoose from "mongoose";

// ═══════════════════════════════════════════════════════════════════════════
// Règlement d'une somme due À VIT GLOBAL (circuit A du référentiel financier,
// v1.0 du 2026-11-28) : facture de commissions, commande d'abonnement ou
// commande de mise en avant.
//
// Un document = un mouvement d'argent annoncé ou constaté vers le compte de
// VIT GLOBAL :
//   - « declare » : le partenaire dit avoir fait un virement. Ce n'est PAS une
//     preuve de réception : rien n'est payé, rien n'est activé ;
//   - « confirme » : un administrateur finance a constaté le crédit sur le
//     compte (relevé, avis de la banque) — seul ce statut compte dans le payé ;
//   - « rejete » : déclaration écartée, avec un motif.
//
// Distinct de Payment (paiements des CLIENTS pour une réservation, circuit B,
// prestataires en ligne) et de CommissionLedger (ce que chaque transaction
// fait naître comme commission) : ici on suit l'argent effectivement reçu par
// VIT GLOBAL pour éteindre une créance, et rien d'autre.
// ═══════════════════════════════════════════════════════════════════════════

// « frais_import » : frais d'accompagnement d'un dossier d'importation
// (DossierImport.pack), revenu propre de VIT GLOBAL payé par le CLIENT
// importateur — `partenaire` désigne alors ce client (le payeur).
export const TYPES_CIBLE = ["facture_commission", "abonnement", "boost", "frais_import"];
export const STATUTS_REGLEMENT = ["declare", "confirme", "rejete"];
export const SOURCES_RAPPROCHEMENT = ["releve_bancaire", "avis_banque", "confirmation_admin", "autre"];
// « reprise_historique » : règlement confirmé AVANT ce circuit (bouton
// « Confirmer » de l'abonnement ou de la mise en avant, facture marquée payée),
// reconstitué une fois pour que l'historique et la Direction soient complets.
export const ORIGINES_REGLEMENT = ["declaration_partenaire", "saisie_admin", "reprise_historique"];

const pieceSchema = new mongoose.Schema({
  nom:  { type: String, default: null },
  url:  { type: String, default: null },
  type: { type: String, default: null },
}, { _id: false });

const reglementSchema = new mongoose.Schema({
  // ── Ce qui est réglé ─────────────────────────────────────────────────────
  cible: {
    type:         { type: String, enum: TYPES_CIBLE, required: true },
    invoice:      { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", default: null },
    subscription: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription", default: null },
    // _id de la ligne Subscription.paymentHistory (abonnement) ou Subscription.boosts (boost)
    entree:       { type: mongoose.Schema.Types.ObjectId, default: null },
    dossier:      { type: mongoose.Schema.Types.ObjectId, ref: "DossierImport", default: null },
  },
  partenaire: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  // Référence de paiement de la cible, à porter dans le libellé du virement.
  reference:  { type: String, required: true },
  // Instantané de la cible au moment du règlement (affichage des listes ;
  // la créance elle-même reste la source de vérité).
  libelle:    { type: String, default: null },
  montantDu:  { type: Number, default: null },
  deviseDu:   { type: String, default: "USD" },

  moyen:   { type: String, enum: ["virement"], default: "virement" },
  origine: { type: String, enum: ORIGINES_REGLEMENT, required: true },

  // ── Ce que le partenaire déclare ─────────────────────────────────────────
  montantDeclare:    { type: Number, default: null },
  deviseDeclaree:    { type: String, default: null },
  dateOperation:     { type: Date, default: null },   // date du virement selon le partenaire
  referenceVirement: { type: String, default: null }, // libellé / référence donnés par le partenaire
  justificatif:      { type: pieceSchema, default: null },

  statut: { type: String, enum: STATUTS_REGLEMENT, default: "declare", index: true },

  // ── Ce que l'administrateur constate (rapprochement) ─────────────────────
  montantConfirme:  { type: Number, default: null },  // reçu sur le compte, dans deviseConfirmee
  deviseConfirmee:  { type: String, default: null },
  // Montant imputé sur la créance, dans SA devise (USD pour les factures et
  // commandes actuelles). Égal à montantConfirme quand les devises concordent ;
  // sinon saisi par l'administrateur avec le taux et sa source — jamais
  // converti en silence.
  montantImpute:    { type: Number, default: null },
  tauxConversion:   { type: Number, default: null },
  sourceTaux:       { type: String, default: null },
  referenceBancaire:   { type: String, default: null },
  sourceRapprochement: { type: String, enum: [...SOURCES_RAPPROCHEMENT, null], default: null },
  preuve:           { type: pieceSchema, default: null },
  // Écart constaté entre déclaré et reçu (même devise seulement), et son explication.
  ecart:            { type: Number, default: null },
  noteEcart:        { type: String, default: null },
  verifiePar:       { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  verifieLe:        { type: Date, default: null },
  motifRejet:       { type: String, default: null },

  // ── Remboursements (virement retour fait À LA MAIN par VIT GLOBAL) ────────
  // Rien n'est jamais remboursé automatiquement : l'administrateur exécute le
  // virement depuis la banque, puis l'enregistre ici avec sa référence et son
  // motif. Deux montants distincts :
  //   - montant (devise reçue) : ce qui repart du compte de VIT GLOBAL ;
  //   - montantDesimpute (devise de la créance) : ce qui est retiré du payé de
  //     la créance — 0 pour un trop-perçu rendu (la créance reste soldée).
  remboursements: [{
    montant:           { type: Number, required: true },
    devise:            { type: String, required: true },
    montantDesimpute:  { type: Number, default: 0 },
    referenceBancaire: { type: String, required: true },
    motif:             { type: String, required: true },
    dateOperation:     { type: Date, default: null },
    par:               { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    le:                { type: Date, default: Date.now },
  }],
  // Totaux tenus à jour avec la liste (agrégations, garde de concurrence).
  montantRembourse:  { type: Number, default: 0 },
  montantDesimpute:  { type: Number, default: 0 },
}, { timestamps: true });

reglementSchema.index({ "cible.invoice": 1, statut: 1 });
reglementSchema.index({ "cible.subscription": 1, "cible.entree": 1, statut: 1 });
reglementSchema.index({ "cible.dossier": 1, statut: 1 });
reglementSchema.index({ partenaire: 1, createdAt: -1 });
reglementSchema.index({ statut: 1, createdAt: -1 });

const ReglementVitAuto = mongoose.models.ReglementVitAuto || mongoose.model("ReglementVitAuto", reglementSchema);
export default ReglementVitAuto;
