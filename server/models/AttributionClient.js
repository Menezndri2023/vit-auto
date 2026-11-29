import mongoose from "mongoose";

// Client amené par VIT AUTO à un partenaire (contrôle anti-contournement,
// 2026-11-29). Créée à la première demande du client chez ce partenaire,
// prolongée à chaque demande : le client reste rattaché 12 mois. Sert de
// preuve (date, première réservation) si une transaction a lieu hors de la
// plateforme, et au tableau « Santé commerciale ».
const attributionSchema = new mongoose.Schema({
  client:               { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  partenaire:           { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  premiereReservation:  { type: mongoose.Schema.Types.ObjectId, ref: "Booking", default: null },
  depuis:               { type: Date, default: Date.now },
  derniereDemande:      { type: Date, default: Date.now },
  expireLe:             { type: Date, required: true, index: true },
  demandes:             { type: Number, default: 1 },
}, { timestamps: true });

attributionSchema.index({ client: 1, partenaire: 1 }, { unique: true });

export default mongoose.models.AttributionClient || mongoose.model("AttributionClient", attributionSchema);
