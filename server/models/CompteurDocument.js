import mongoose from "mongoose";

// Compteur atomique des numéros de documents pro, par partenaire, type et
// année : « FA-2026-0001 », « CL-2026-0001 ». `$inc` en une seule opération
// — deux émissions simultanées ne reçoivent jamais le même numéro.
const compteurSchema = new mongoose.Schema({
  _id: { type: String },            // `${partenaire}:${type}:${annee}`
  seq: { type: Number, default: 0 },
}, { versionKey: false });

export default mongoose.models.CompteurDocument || mongoose.model("CompteurDocument", compteurSchema);
