import mongoose from "mongoose";
import crypto from "crypto";

// Alerte de recherche (lot 4, exploitant 2026-12-17) : un acheteur enregistre
// une recherche du catalogue ; il est prévenu (application + e-mail, au plus
// une fois par jour) quand une annonce correspondante est publiée.
// Étape 2 (2026-12-17) : prix max dans la devise du pays (jamais converti :
// une annonce dans une autre devise n'est pas comparée), et alertes sur les
// pièces, les loisirs et les chauffeurs. `mode` reprend les valeurs du
// catalogue (Louer, Acheter, Pieces, Autres = loisirs, Chauffeur).
export const MODES_ALERTE = ["Louer", "Acheter", "Pieces", "Autres", "Chauffeur"];
export const MAX_ALERTES_PAR_COMPTE = 10;

const alerteSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  criteres: {
    mode:        { type: String, enum: MODES_ALERTE, required: true },
    country:     { type: String, uppercase: true, trim: true, default: null },
    lieu:        { type: String, trim: true, maxlength: 80, default: null },
    vehicleType: { type: String, trim: true, default: null },
    etat:        { type: String, enum: ["Neuf", "Occasion", null], default: null },
    // Catégorie de pièce (Pieces) ou type d'activité (Autres).
    categorie:   { type: String, trim: true, default: null },
    // Prix max (Louer : par jour ; Acheter : prix de vente) dans `devise`.
    prixMax:     { type: Number, min: 0, default: null },
    devise:      { type: String, uppercase: true, trim: true, default: null },
  },
  libelle: { type: String, trim: true, maxlength: 160, required: true },
  actif:   { type: Boolean, default: true },
  // Désabonnement en un clic depuis l'e-mail, sans connexion.
  jeton:   { type: String, unique: true, default: () => crypto.randomBytes(24).toString("hex") },
  // Annonces publiées APRÈS ce moment = nouvelles pour cette alerte.
  derniereVerification: { type: Date, default: Date.now },
  dernierEnvoi:         { type: Date, default: null },
  createdAt:            { type: Date, default: Date.now },
});

alerteSchema.index({ actif: 1, dernierEnvoi: 1 });

const AlerteRecherche = mongoose.models.AlerteRecherche || mongoose.model("AlerteRecherche", alerteSchema);
export default AlerteRecherche;
