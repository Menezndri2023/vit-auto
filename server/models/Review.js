import mongoose from "mongoose";

/**
 * Avis laissé par un client après une commande complétée.
 * Peut concerner un véhicule ou un chauffeur.
 */
const reviewSchema = new mongoose.Schema({
  // ── Commande associée ─────────────────────────────────────
  // Absente pour un avis « hors site » (voir origine ci-dessous).
  booking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Booking",
    required: function () { return this.origine !== "hors_site"; },
  },

  // ── Origine (exploitant, 2026-12-06) ──────────────────────
  // site      : avis laissé sur une réservation terminée sur VIT AUTO.
  // hors_site : client servi par le loueur hors de VIT AUTO, invité par un
  //   lien personnel à usage unique (voir AvisInvitation). Toujours affiché
  //   avec la mention « Client du loueur, location hors VIT AUTO ».
  origine:    { type: String, enum: ["site", "hors_site"], default: "site" },
  invitation: { type: mongoose.Schema.Types.ObjectId, ref: "AvisInvitation", default: undefined },

  // ── Auteur de l'avis ──────────────────────────────────────
  reviewer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  // ── Cible de l'avis ───────────────────────────────────────
  // vehicle/driver : le client note la ressource louée (historique).
  // partner : le client note l'agence (targetId = owner du véhicule/chauffeur).
  // platform : le client note son expérience VIT AUTO (targetId = booking._id,
  //   pas d'entité dédiée à cibler).
  // client : le partenaire note le client (targetId = booking.client).
  // activity / part (2026-10-27, pôles Experiences et Parts) : le client note
  // l'activité réalisée ou la pièce reçue — même règle que vehicle/driver :
  // une réservation TERMINÉE, un seul avis par cible.
  targetType: {
    type: String,
    enum: ["vehicle", "driver", "activity", "part", "partner", "platform", "client"],
    required: true,
  },
  targetId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    // Référence dynamique selon targetType (Vehicle/Driver/User/Booking)
  },

  // ── Contenu ───────────────────────────────────────────────
  note:       { type: Number, required: true, min: 1, max: 5 },
  commentaire:{ type: String, trim: true, maxlength: 1000 },
  // Uniquement pour targetType "platform" — réponse explicite à "la
  // transaction s'est-elle bien déroulée ?", distincte de la note en étoiles.
  wentWell:   { type: Boolean, default: null },

  // ── Modération ────────────────────────────────────────────
  visible: { type: Boolean, default: true },

  createdAt: { type: Date, default: Date.now },
});

// Un auteur peut laisser un avis par commande ET par cible (véhicule/chauffeur
// + agence + plateforme pour le client ; client pour le partenaire) — mais
// jamais deux fois la même cible sur la même commande.
// Index partiel : un avis hors site n'a pas de réservation. L'ancien index
// (booking_1_reviewer_1_targetType_1, sans filtre) est remplacé par la
// migration « avis-hors-site-index-2026-12-06 » (server.js).
reviewSchema.index(
  { booking: 1, reviewer: 1, targetType: 1 },
  { unique: true, name: "un_avis_par_commande_et_cible", partialFilterExpression: { booking: { $type: "objectId" } } },
);
// Hors site : un client ne note un loueur qu'une fois, et une invitation ne
// sert qu'une fois.
reviewSchema.index(
  { reviewer: 1, targetId: 1 },
  { unique: true, name: "un_avis_hors_site_par_loueur", partialFilterExpression: { origine: "hors_site" } },
);
reviewSchema.index(
  { invitation: 1 },
  { unique: true, name: "une_invitation_un_avis", partialFilterExpression: { invitation: { $type: "objectId" } } },
);
reviewSchema.index({ targetType: 1, targetId: 1 });

// Recalcule noteMoyenne/nombreAvis d'un véhicule ou chauffeur à partir des avis
// visibles — factorisé pour être appelé à la fois à la création d'un avis
// (hook ci-dessous) et lors d'une modération admin (hideReview), qui ne
// déclenche pas ce hook puisqu'elle passe par findByIdAndUpdate.
reviewSchema.statics.recalcTargetStats = async function (targetType, targetId) {
  // "platform" n'a pas d'entité propre à mettre à jour — ses stats se
  // consultent via reviewController.adminListReviews (agrégation à la volée).
  if (targetType === "platform") return;

  const Model =
    targetType === "vehicle"  ? mongoose.model("Vehicle")   :
    targetType === "driver"   ? mongoose.model("Driver")    :
    targetType === "activity" ? mongoose.model("Activity")  :
    targetType === "part"     ? mongoose.model("SparePart") :
    mongoose.model("User"); // "partner" et "client" ciblent tous deux un User

  const aggs = await this.aggregate([
    { $match: { targetType, targetId, visible: true } },
    { $group: { _id: null, avg: { $avg: "$note" }, count: { $sum: 1 } } },
  ]);

  const noteMoyenne = aggs.length ? Math.round(aggs[0].avg * 10) / 10 : 0;
  const nombreAvis  = aggs.length ? aggs[0].count : 0;

  if (targetType === "partner") {
    await Model.findByIdAndUpdate(targetId, { partnerRating: { noteMoyenne, nombreAvis } });
  } else if (targetType === "client") {
    await Model.findByIdAndUpdate(targetId, { clientReliability: { noteMoyenne, nombreAvis } });
  } else {
    await Model.findByIdAndUpdate(targetId, { noteMoyenne, nombreAvis });
  }
};

// Après création d'un avis, mettre à jour noteMoyenne + nombreAvis
reviewSchema.post("save", async function () {
  await this.constructor.recalcTargetStats(this.targetType, this.targetId);
});

const Review = mongoose.models.Review || mongoose.model("Review", reviewSchema);
export default Review;
