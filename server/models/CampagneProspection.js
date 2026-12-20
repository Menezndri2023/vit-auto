import mongoose from "mongoose";

// Campagne e-mail créée dans l'admin (CRM lot 4, 20/12/2026). Cible prise
// dans le CRM Partenaires (métiers, pays, villes), textes modifiables, volume
// quotidien propre, suivi par campagne. La campagne historique
// « recrutement » n'est pas ici : ses textes validés restent dans le code
// (services/campagneRecrutement.js) et son réglage dans CampagneReglage.
// Une campagne naît en brouillon : rien ne part avant qu'un administrateur
// l'active après avoir vu l'aperçu.
export const STATUTS_CAMPAGNE = ["brouillon", "active", "pause", "terminee"];

const campagneProspectionSchema = new mongoose.Schema({
  nom:     { type: String, required: true, trim: true, maxlength: 80 },
  // « prospects » = fiches du CRM Partenaires ; « clients » viendra avec le lot 5.
  public:  { type: String, enum: ["prospects"], default: "prospects" },
  statut:  { type: String, enum: STATUTS_CAMPAGNE, default: "brouillon", index: true },
  // Listes vides = pas de restriction sur ce critère (au moins un critère exigé).
  cible: {
    secteurs: { type: [String], default: [] },
    pays:     { type: [String], default: [] },
    villes:   { type: [String], default: [] },
  },
  // {entreprise}, {ville}, {lien} ; **gras** ; lignes « - » en liste.
  // Relance facultative : sans sujet2/corps2, la présentation est le seul e-mail.
  textes: {
    sujet1: { type: String, default: "", maxlength: 200 },
    corps1: { type: String, default: "", maxlength: 6000 },
    sujet2: { type: String, default: "", maxlength: 200 },
    corps2: { type: String, default: "", maxlength: 6000 },
  },
  delaiRelanceJours: { type: Number, default: 5, min: 2, max: 30 },
  parJour:           { type: Number, default: 20, min: 1, max: 50 },
  motifPause:        { type: String, default: "" },
  dernierPassage: {
    date:          { type: Date, default: null },
    relances:      { type: Number, default: 0 },
    presentations: { type: Number, default: 0 },
    echecs:        { type: Number, default: 0 },
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

const CampagneProspection = mongoose.models.CampagneProspection
  || mongoose.model("CampagneProspection", campagneProspectionSchema);

export default CampagneProspection;
