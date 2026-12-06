import mongoose from "mongoose";

// Invitation à noter un loueur (exploitant, 2026-12-06).
//
// Aucune réservation n'est encore passée par le site : les seuls clients qui
// peuvent noter un loueur sont ceux qu'il a servis hors de VIT AUTO. Le loueur
// leur envoie un lien personnel à usage unique. L'avis porte la mention
// « Client du loueur, location hors VIT AUTO » (Review.origine = "hors_site")
// pour ne jamais être confondu avec un avis sur une réservation du site.
//
// Le loueur ne peut ni modifier ni masquer l'avis reçu : seule la modération
// admin le peut, comme pour tout avis.
const avisInvitationSchema = new mongoose.Schema({
  partenaire:   { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // Jeton aléatoire (24 octets, base64url) : c'est lui qui donne le droit de
  // noter. Il n'identifie ni le loueur ni le client.
  jeton:        { type: String, required: true, unique: true },
  // Repère facultatif pour le loueur (« Karim, Clio du 12/11 ») — jamais publié.
  repere:       { type: String, trim: true, maxlength: 80, default: "" },
  expireLe:     { type: Date, required: true },
  utiliseeLe:   { type: Date, default: null },
  avis:         { type: mongoose.Schema.Types.ObjectId, ref: "Review", default: null },
  createdAt:    { type: Date, default: Date.now },
});

const AvisInvitation = mongoose.models.AvisInvitation || mongoose.model("AvisInvitation", avisInvitationSchema);
export default AvisInvitation;
