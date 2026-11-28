import mongoose from "mongoose";

// Journal des notifications reçues des prestataires de paiement (webhooks) —
// paiement, phase 2, lot 0 (2026-11-28). Modèle prévu au §7 de
// docs/import-export-paiement-securise.md.
//
// Une ligne par événement du prestataire, unique par (prestataire,
// evenementId) : un webhook rejoué n'est traité qu'une fois, et chaque
// notification laisse une trace consultable (reçue quand, pour quel paiement,
// avec quel résultat). Seules les notifications dont la signature (ou le jeton)
// a été vérifiée sont journalisées : un appel forgé est refusé avant.
//
// Une notification dont le traitement a échoué (`erreur`) ou qui annonçait un
// état encore en cours (`en_attente`) n'est pas marquée traitée : le renvoi
// suivant du prestataire est alors traité normalement.
const evenementPrestataireSchema = new mongoose.Schema({
  prestataire:     { type: String, required: true, enum: ["stripe", "wave", "orange_money", "paydunya", "charipay"] },
  evenementId:     { type: String, required: true, maxlength: 200 },
  type:            { type: String, default: null, maxlength: 100 },
  payment:         { type: mongoose.Schema.Types.ObjectId, ref: "Payment", default: null },
  recuLe:          { type: Date, default: Date.now },
  signatureValide: { type: Boolean, default: true },
  tentatives:      { type: Number, default: 1 },
  traite:          { type: Boolean, default: false },
  traiteLe:        { type: Date, default: null },
  // complete | echec | montant_incorrect | rembourse | remboursement_echoue |
  // en_attente | ignore | erreur
  resultat:        { type: String, default: null, maxlength: 40 },
  detail:          { type: String, default: null, maxlength: 500 },
});

evenementPrestataireSchema.index({ prestataire: 1, evenementId: 1 }, { unique: true });
evenementPrestataireSchema.index({ payment: 1, recuLe: -1 });

const EvenementPrestataire = mongoose.models.EvenementPrestataire
  || mongoose.model("EvenementPrestataire", evenementPrestataireSchema);
export default EvenementPrestataire;
