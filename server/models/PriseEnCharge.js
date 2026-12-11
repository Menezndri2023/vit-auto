import mongoose from "mongoose";

// ══════════════════════════════════════════════════════════════════════════════
// PRISE EN CHARGE D'UN DOSSIER ADMIN — délégation (lot 3, 2026-12-10)
//
// Un dossier d'une file « Mon poste » (services/monPoste.js, FILES_ADMIN) est
// pris en charge par un administrateur, ou confié à lui par la Direction.
// Une seule prise en charge par dossier (index unique file + ref). La ligne
// disparaît d'elle-même quand le dossier quitte sa file (traité) — voir
// nettoyerPrises dans services/delegationAdmin.js. Ne modifie jamais le
// dossier lui-même.
// ══════════════════════════════════════════════════════════════════════════════
const priseEnChargeSchema = new mongoose.Schema({
  file:      { type: String, required: true },                                   // clé de FILES_ADMIN
  ref:       { type: mongoose.Schema.Types.ObjectId, required: true },           // dossier concerné
  admin:     { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  confiePar: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // null = pris par l'admin lui-même
  note:      { type: String, default: null, maxlength: 300 },
}, { timestamps: true });

priseEnChargeSchema.index({ file: 1, ref: 1 }, { unique: true });

export default mongoose.models.PriseEnCharge || mongoose.model("PriseEnCharge", priseEnChargeSchema);
