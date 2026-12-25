import mongoose from "mongoose";

// Réponses des prospects aux campagnes de recrutement (23/12/2026). Décision de
// l'exploitant : automatiser les réponses, en DEUX modes — validation en un
// clic dans l'admin, ou envoi automatique des questions courantes (réglage
// `_id: "reponses_prospects"` de CampagneReglage). Les réponses ne reprennent
// QUE les informations officielles (services/reponsesProspects.js). Refus,
// questions inhabituelles et « ne plus me contacter » ne partent jamais seuls.
export const STATUTS_REPONSE = [
  "a_valider",     // brouillon complet, attend un clic de l'admin
  "a_traiter",     // question inhabituelle ou refus : réponse écrite à la main
  "envoyee",       // envoyée par un admin
  "envoyee_auto",  // envoyée automatiquement (mode automatique)
  "ignoree",       // écartée par un admin, ou répondeur automatique
  "desinscrit",    // « STOP » : désinscrit, aucune réponse
  "hors_prospect", // expéditeur inconnu de la prospection
];

const reponseProspectSchema = new mongoose.Schema({
  emailId:   { type: String, required: true, unique: true }, // identifiant Resend de l'e-mail reçu
  messageId: { type: String, default: "" },                  // en-tête Message-ID, pour répondre dans le fil
  de:        { type: String, lowercase: true, trim: true, required: true },
  deNom:     { type: String, trim: true, default: "" },
  sujet:     { type: String, trim: true, default: "" },
  texte:     { type: String, default: "" },                  // corps sans l'historique cité
  recuAt:    { type: Date, default: Date.now },

  prospect:  { type: mongoose.Schema.Types.ObjectId, ref: "PartnerCrm", default: null, index: true },
  secteur:   { type: String, default: null },

  analyse: {
    sujets:      { type: [String], default: [] },
    stop:        { type: Boolean, default: false },
    refus:       { type: Boolean, default: false },
    repondeur:   { type: Boolean, default: false },
    nonCouvertes: { type: [String], default: [] }, // questions sans réponse officielle
    motif:       { type: String, default: "" },    // pourquoi elle n'est pas automatique
  },

  brouillon: {
    sujet: { type: String, default: "" },
    corps: { type: String, default: "" },
  },

  // Contenu illisible à la réception (clé Resend) : relu si l'événement revient.
  contenuManquant: { type: Boolean, default: false },
  statut: { type: String, enum: STATUTS_REPONSE, required: true, index: true },
  envoi: {
    at:    { type: Date, default: null },
    par:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    sujet: { type: String, default: "" },
    corps: { type: String, default: "" },
    // Réponse faite hors de VIT AUTO (e-mail écrit à la main, 25/12/2026).
    horsVitAuto: { type: Boolean, default: false },
  },
}, { timestamps: true });

reponseProspectSchema.index({ statut: 1, recuAt: -1 });
reponseProspectSchema.index({ de: 1, recuAt: -1 });

const ReponseProspect = mongoose.models.ReponseProspect || mongoose.model("ReponseProspect", reponseProspectSchema);
export default ReponseProspect;
