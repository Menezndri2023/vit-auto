import mongoose from "mongoose";

// Contacts clients (CRM lot 5, 20/12/2026) — décision de l'exploitant : tous
// les clients inscrits peuvent recevoir nos e-mails commerciaux, sauf s'ils
// ont décoché « e-mails promotionnels » ou se sont désinscrits.

// Campagne ponctuelle vers un segment de clients : brouillon, puis activée une
// fois, l'envoi quotidien se fait seul. Un seul e-mail par client et par campagne.
export const SEGMENTS_CLIENTS = ["tous", "avec_reservation", "sans_reservation", "inactifs"];
const campagneClientSchema = new mongoose.Schema({
  nom:    { type: String, required: true, trim: true, maxlength: 80 },
  statut: { type: String, enum: ["brouillon", "active", "pause", "terminee"], default: "brouillon", index: true },
  cible: {
    pays:         { type: [String], default: [] },          // vide = tous les pays
    segment:      { type: String, enum: SEGMENTS_CLIENTS, default: "tous" },
    services:     { type: [String], default: [] },          // avec_reservation : types de réservation
    inactifJours: { type: Number, default: 60, min: 15, max: 365 },
  },
  // {prenom}, {lien} ; **gras** ; lignes « - » en liste.
  textes: {
    sujet: { type: String, default: "", maxlength: 200 },
    corps: { type: String, default: "", maxlength: 6000 },
  },
  parJour:    { type: Number, default: 50, min: 1, max: 200 },
  motifPause: { type: String, default: "" },
  dernierPassage: {
    date:     { type: Date, default: null },
    envoyes:  { type: Number, default: 0 },
    echecs:   { type: Number, default: 0 },
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

// Message déclenché par un événement (bienvenue, pas encore de réservation,
// client inactif). Un document par message, `_id` = sa clé. Désactivé tant
// que l'exploitant n'a pas validé le texte et activé le message.
const automatisationClientSchema = new mongoose.Schema({
  _id:         { type: String },
  actif:       { type: Boolean, default: false },
  // Date d'activation : bienvenue et « pas encore de réservation » ne visent
  // que les comptes créés depuis, pour ne pas écrire d'un coup aux anciens.
  activeDepuis: { type: Date, default: null },
  textes: {
    sujet: { type: String, default: "", maxlength: 200 },
    corps: { type: String, default: "", maxlength: 6000 },
  },
  delaiJours: { type: Number, default: null },
  updatedBy:  { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  updatedAt:  { type: Date, default: Date.now },
});

// Trace de chaque e-mail commercial envoyé à un client : empêche d'écrire deux
// fois le même message (index unique client + clé) et limite la pression à un
// e-mail commercial par client et par semaine.
const contactClientEnvoiSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  cle:  { type: String, required: true },   // id de campagne, ou « auto:bienvenue »…
  at:   { type: Date, default: Date.now, index: true },
});
contactClientEnvoiSchema.index({ user: 1, cle: 1 }, { unique: true });
contactClientEnvoiSchema.index({ cle: 1 });

export const CampagneClient = mongoose.models.CampagneClient || mongoose.model("CampagneClient", campagneClientSchema);
export const AutomatisationClient = mongoose.models.AutomatisationClient || mongoose.model("AutomatisationClient", automatisationClientSchema);
export const ContactClientEnvoi = mongoose.models.ContactClientEnvoi || mongoose.model("ContactClientEnvoi", contactClientEnvoiSchema);
