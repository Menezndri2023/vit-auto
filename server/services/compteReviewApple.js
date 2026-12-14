// ── Compte partenaire de revue Apple : retrait après la revue ─────────────
//
// scripts/creerCompteReviewApple.mjs --partenaire rend ce compte visible au
// catalogue le temps d'une revue, puis --retirer archive ses annonces de
// démonstration et le repasse en compte de test. Le retrait n'avait pas été
// lancé après la dernière revue : le compte restait public, avec le badge
// « Identité vérifiée » sans pièce réelle (constat du 14/12/2026). Le
// rétablissement du script réactive les MÊMES annonces avant une soumission.
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";

export const EMAIL_REVIEW_PARTENAIRE = "review-partner@vit-auto.com";

export async function retirerCompteReviewPartenaire() {
  const user = await User.findOne({ email: EMAIL_REVIEW_PARTENAIRE }).select("_id").lean();
  if (!user) return { trouve: false, vehicules: 0, chauffeurs: 0 };
  const v = await Vehicle.updateMany({ owner: user._id, status: { $ne: "archived" } }, { $set: { status: "archived", available: false } });
  const c = await Driver.updateMany({ owner: user._id, status: { $ne: "archived" } }, { $set: { status: "archived" } });
  await User.updateOne({ _id: user._id }, { $set: { isTestAccount: true } });
  return { trouve: true, vehicules: v.modifiedCount, chauffeurs: c.modifiedCount };
}
