import mongoose from "mongoose";

// Adresses qui ont demandé à ne plus recevoir nos messages de prospection
// (19/12/2026, loi 09-08 : droit d'opposition). Tenue à part de la fiche CRM :
// une fiche supprimée puis réimportée ne doit pas rendre l'adresse à nouveau
// sollicitable. Ne concerne que la prospection — les e-mails transactionnels
// d'un compte (vérification, mot de passe) n'en dépendent pas.
const emailOptOutSchema = new mongoose.Schema({
  email:     { type: String, required: true, trim: true, lowercase: true, unique: true },
  source:    { type: String, trim: true, default: "campagne" },
  createdAt: { type: Date, default: Date.now },
});

const EmailOptOut = mongoose.models.EmailOptOut || mongoose.model("EmailOptOut", emailOptOutSchema);

export default EmailOptOut;
