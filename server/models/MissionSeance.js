// ═══════════════════════════════════════════════════════════════════════════
// LIEN DE SÉANCE DU GUIDE / MONITEUR (lot Loisirs, 24/12/2026)
//
// Une séance de loisirs regroupe plusieurs réservations (une activité, une
// date et une heure). Le guide salarié n'a pas de compte : le gérant lui
// envoie UN lien pour la séance, qui montre la liste des participants et
// permet de valider leurs billets à QR code.
//
// Une fiche par (activité, date) : réémettre le lien REMPLACE le jeton, ce
// qui désactive le précédent. Le jeton n'est jamais renvoyé par défaut.
// ═══════════════════════════════════════════════════════════════════════════
import mongoose from "mongoose";

const missionSeanceSchema = new mongoose.Schema({
  activity:    { type: mongoose.Schema.Types.ObjectId, ref: "Activity", required: true },
  owner:       { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  date:        { type: Date, required: true },
  jeton:       { type: String, required: true, select: false },
  intervenant: { type: String, trim: true, maxlength: 60, default: null },
  emisLe:      { type: Date, default: Date.now },
  emisPar:     { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

missionSeanceSchema.index({ activity: 1, date: 1 }, { unique: true });
missionSeanceSchema.index({ jeton: 1 }, { unique: true });

export default mongoose.models.MissionSeance || mongoose.model("MissionSeance", missionSeanceSchema);
