import mongoose from "mongoose";

// Réglage de l'envoi automatique de la campagne de recrutement (20/12/2026,
// demande de l'exploitant : « automatise 20 envois par jour »). Un seul
// document, `_id: "recrutement"`. Absent = valeurs par défaut (actif).
const campagneReglageSchema = new mongoose.Schema({
  _id:        { type: String },
  actif:      { type: Boolean, default: true },
  parJour:    { type: Number, default: 40, min: 1, max: 50 },
  // Heure du Maroc (GMT toute l'année depuis tzdata 2026c = heure UTC du serveur).
  heure:      { type: Number, default: 10, min: 0, max: 23 },
  // Pause posée par le système (plaintes « indésirable »), avec son motif.
  motifPause: { type: String, default: "" },
  dernierPassage: {
    date:        { type: Date, default: null },
    relances:    { type: Number, default: 0 },
    presentations: { type: Number, default: 0 },
    echecs:      { type: Number, default: 0 },
  },
  // Campagne WhatsApp (`_id: "whatsapp"`, 20/12/2026) : modèle approuvé par
  // Meta (nom, langue) et copie de son texte pour l'aperçu ({{1}} = entreprise,
  // {{2}} = ville). Inutilisés par la campagne e-mail.
  modele: {
    nom:    { type: String, default: "" },
    langue: { type: String, default: "fr" },
    texte:  { type: String, default: "" },
  },
  // Réponses aux prospects (`_id: "reponses_prospects"`, 23/12/2026) :
  // « validation » (un clic dans l'admin) ou « automatique » (questions courantes).
  modeReponses: { type: String, enum: ["validation", "automatique"], default: "validation" },
  updatedBy:  { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  updatedAt:  { type: Date, default: Date.now },
});

const CampagneReglage = mongoose.models.CampagneReglage || mongoose.model("CampagneReglage", campagneReglageSchema);

export default CampagneReglage;
