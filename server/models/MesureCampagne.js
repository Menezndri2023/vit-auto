import mongoose from "mongoose";

// Entonnoir des campagnes de recrutement (23/12/2026).
//
// La publicité Meta du 21-23/12 a donné 981 clics et 0 inscription attribuée,
// sans qu'on sache où les visiteurs s'arrêtaient : ni mesure de visites sur le
// site, ni pixel. On compte désormais, par jour, campagne et source, trois
// étapes : visite de la page Partenaires, appui sur « S'inscrire », ouverture
// du formulaire. Des compteurs seulement : aucun cookie, aucune adresse IP,
// aucun identifiant de visiteur. Les inscriptions terminées viennent des
// comptes (User.origineInscription).
export const ETAPES_CAMPAGNE = ["visite", "clic_inscription", "formulaire"];

const mesureCampagneSchema = new mongoose.Schema({
  jour:     { type: String, required: true },   // « AAAA-MM-JJ » (UTC)
  campagne: { type: String, required: true },   // utm_campaign nettoyé
  source:   { type: String, default: "" },      // utm_source nettoyé
  etape:    { type: String, enum: ETAPES_CAMPAGNE, required: true },
  n:        { type: Number, default: 0 },
}, { timestamps: false, versionKey: false });

mesureCampagneSchema.index({ jour: 1, campagne: 1, source: 1, etape: 1 }, { unique: true });

const MesureCampagne = mongoose.models.MesureCampagne || mongoose.model("MesureCampagne", mesureCampagneSchema);

export default MesureCampagne;
