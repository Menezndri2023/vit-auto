// ═══════════════════════════════════════════════════════════════════════════
// Double validation des actions sensibles (gouvernance admin, 2026-11-30)
// ═══════════════════════════════════════════════════════════════════════════
// Un administrateur DÉLÉGUÉ PROPOSE, un administrateur général VALIDE (l'admin
// général, lui, agit directement — règle du 2026-12-10). La
// demande garde tout ce qu'il faut pour rejouer l'action à l'identique
// (paramètres, corps, requête) au nom du demandeur, une fois approuvée.
// Voir services/doubleValidation.js.
import mongoose from "mongoose";

export const ACTIONS_DOUBLE_VALIDATION = {
  "grille.commissions": "Modifier la grille de commissions",
  "reversement.paiement": "Marquer payé un reversement important",
  "compte.suppression": "Supprimer un compte",
  "admin.direction": "Nommer un administrateur Direction",
};

const demandeValidationSchema = new mongoose.Schema(
  {
    action:     { type: String, enum: Object.keys(ACTIONS_DOUBLE_VALIDATION), required: true, index: true },
    resume:     { type: String, required: true, maxlength: 500 },
    cible:      { type: String, default: null },     // identifiant de l'objet visé (lisible)
    demandeur:  { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    statut:     { type: String, enum: ["en_attente", "approuvee", "refusee", "annulee", "expiree", "echec"], default: "en_attente", index: true },
    // Ce qui sera rejoué à l'approbation.
    requete: {
      params: { type: mongoose.Schema.Types.Mixed, default: {} },
      body:   { type: mongoose.Schema.Types.Mixed, default: {} },
      query:  { type: mongoose.Schema.Types.Mixed, default: {} },
      chemin: { type: String, default: null },
      methode:{ type: String, default: null },
    },
    valideur:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    motif:      { type: String, default: null, maxlength: 500 },
    decideLe:   { type: Date, default: null },
    resultat:   {
      statusCode: { type: Number, default: null },
      message:    { type: String, default: null },
    },
    expireLe:   { type: Date, required: true },
  },
  { timestamps: true }
);

export default mongoose.model("DemandeValidation", demandeValidationSchema);
