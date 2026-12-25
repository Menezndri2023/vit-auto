import mongoose from "mongoose";

// Pipeline de prospection commerciale des partenaires (concessionnaires,
// loueurs, assureurs, banques...) — distinct de server/models/Lead.js qui
// suit les clients acheteurs/loueurs DES partenaires, pas les partenaires
// eux-mêmes. Couvre le prospect pur (aucun compte VIT AUTO) jusqu'au
// partenaire fidèle, avec liaison optionnelle vers User/PartnerBusiness/
// PartnerOnboarding une fois le prospect réellement inscrit.
export const STATUT_PIPELINE = [
  "LEAD",
  "CONTACTE",
  "INTERESSE",
  "QUALIFIE",
  "NEGOCIATION",
  "INSCRIT",
  "ACTIF",
  "PREMIERE_TRANSACTION",
  "PARTENAIRE_FIDELE",
];

// Abandon (2026-10-28) : hors de la progression, atteignable depuis n'importe
// quelle étape, toujours avec un motif. Gardé à part pour que les comparaisons
// d'ordre du pipeline (adminLink) ne le prennent pas pour une étape « après ».
export const STATUT_ABANDON = "ABANDONNE";
export const STATUTS_CRM = [...STATUT_PIPELINE, STATUT_ABANDON];

export const CONTACT_CHANNELS = ["whatsapp", "wechat", "email", "phone", "meeting", "other", ""];
export const PRIORITY_LEVELS = ["high", "medium", "low"];

const statusHistoryEntrySchema = new mongoose.Schema({
  statut:    { type: String, enum: STATUTS_CRM, required: true },
  changedAt: { type: Date, default: Date.now },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { _id: false });

const partnerCrmSchema = new mongoose.Schema({
  referenceNumber: { type: String, unique: true, sparse: true },

  // ── Identité du prospect/partenaire ───────────────────────────────────────
  entreprise: { type: String, required: true, trim: true },
  pays:       { type: String, uppercase: true, trim: true, default: null },
  ville:      { type: String, trim: true, default: null },
  secteur:    { type: String, trim: true, default: null }, // texte libre : concessionnaire auto, assurance, banque...

  contactNom:   { type: String, trim: true, default: null },
  contactTel:   { type: String, trim: true, default: null },
  contactEmail: { type: String, trim: true, lowercase: true, default: null },
  website:      { type: String, trim: true, default: null },
  adresse:      { type: String, trim: true, default: null },

  // Prospection importée (19/12/2026) : fiche publique d'origine (Google Maps)
  // et canaux trouvés. `refExterne` (« google:<place_id> ») évite de réimporter
  // deux fois la même agence.
  refExterne: { type: String, trim: true, default: null },
  liens: {
    facebook:    { type: String, trim: true, default: null },
    instagram:   { type: String, trim: true, default: null },
    ficheGoogle: { type: String, trim: true, default: null },
  },
  noteGoogle:  { type: Number, default: null },
  avisGoogle:  { type: Number, default: null },
  // Canal à privilégier pour le premier contact : un e-mail trouvé, sinon un
  // mobile (WhatsApp probable), sinon le téléphone.
  canalConseille: { type: String, enum: ["email", "whatsapp", "phone", ""], default: "" },

  // Campagne e-mail de recrutement (19/12/2026, services/campagneRecrutement.js) :
  // présentation, puis relance unique. `desinscritAt` : le prospect a demandé à
  // ne plus recevoir nos messages — plus aucun envoi, quel que soit le statut.
  campagne: {
    envoi1At:     { type: Date, default: null },
    envoi2At:     { type: Date, default: null },
    desinscritAt: { type: Date, default: null },
    // Campagne qui a écrit la présentation (CRM lot 4, 20/12/2026) : « recrutement »
    // ou l'identifiant d'une campagne créée dans l'admin. Absent = recrutement.
    code:         { type: String, default: null },
    // Prospection WhatsApp (20/12/2026, numéro dédié) : message envoyé, ou
    // motif d'échec définitif (numéro absent de WhatsApp) pour ne pas réessayer.
    whatsappAt:    { type: Date, default: null },
    whatsappEchec: { type: String, default: null },
    // Dernier message reçu du prospect sur le numéro dédié (21/12/2026) : ouvre
    // la fenêtre de 24 h pendant laquelle Meta autorise une réponse libre.
    whatsappReponseAt: { type: Date, default: null },
    // Répondeur automatique du prospect (message d'accueil ou d'absence de
    // WhatsApp Business, 25/12/2026) : noté, sans tâche pour l'équipe.
    whatsappRepondeurAt: { type: Date, default: null },
    // Dernière réponse du prospect par e-mail (23/12/2026) : bloque la relance.
    emailReponseAt: { type: Date, default: null },
  },

  // ── Pipeline ───────────────────────────────────────────────────────────────
  statut:        { type: String, enum: STATUTS_CRM, default: "LEAD", index: true },
  motifAbandon:  { type: String, trim: true, default: null },
  statusHistory: [statusHistoryEntrySchema],

  // ── Documents & contrat ────────────────────────────────────────────────────
  documents: [{
    nom:        { type: String, trim: true },
    url:        { type: String, trim: true },
    uploadedAt: { type: Date, default: Date.now },
  }],
  contrat: {
    reference:      { type: String, trim: true, default: null },
    dateSignature:  { type: Date, default: null },
    dateExpiration: { type: Date, default: null },
    url:            { type: String, trim: true, default: null },
  },

  services: { type: [String], default: [] }, // ex: location, vente, import_export, assurance

  commission: {
    taux:  { type: Number, default: null }, // %
    notes: { type: String, trim: true, default: null },
  },

  // Renseigné automatiquement à l'entrée dans le statut INSCRIT.
  dateInscription: { type: Date, default: null },

  // ── Suivi commercial — mêmes champs que PartnerOnboarding.adminCRM pour
  // rester cohérent avec la vue Founding Partners existante ──────────────────
  lastContactDate:    { type: Date, default: null },
  lastContactChannel: { type: String, enum: CONTACT_CHANNELS, default: "" },
  nextFollowUpDate:   { type: Date, default: null },   // échéance de la prochaine action
  prochaineAction:    { type: String, trim: true, default: "" },
  priority:           { type: String, enum: PRIORITY_LEVELS, default: "medium" },
  internalNotes:      { type: String, trim: true, default: "" },
  source:             { type: String, trim: true, default: null }, // salon, recommandation, prospection directe...

  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // responsable commercial

  // Journal des échanges, en ajout seul : chaque appel, message ou rendez-vous
  // réellement eu lieu. `internalNotes` reste la note libre, réécrite à volonté.
  echanges: [{
    date:   { type: Date, default: Date.now },
    canal:  { type: String, enum: CONTACT_CHANNELS, default: "other" },
    resume: { type: String, trim: true, required: true },
    par:    { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Conversation WhatsApp du numéro dédié (21/12/2026) : « entrant » = écrit
    // par le prospect, « sortant » = envoyé par VIT AUTO. Absent ailleurs.
    sens:   { type: String, enum: ["entrant", "sortant", null], default: null },
  }],

  // ── Liaison vers le vrai compte une fois le prospect inscrit ─────────────────
  linkedUserId:       { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  linkedBusinessId:   { type: mongoose.Schema.Types.ObjectId, ref: "PartnerBusiness", default: null },
  linkedOnboardingId: { type: mongoose.Schema.Types.ObjectId, ref: "PartnerOnboarding", default: null },

  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Même pattern que PartnerOnboarding.js : dernier numéro de l'année courante
// plutôt qu'un countDocuments() non-atomique, unicité garantie par l'index.
// Plus grand numéro de l'année, lu NUMÉRIQUEMENT (19/12/2026) : le tri sur la
// chaîne plaçait « …-999 » après « …-1000 », d'où une référence en double dès
// la millième fiche (atteinte par un import de prospection).
export async function dernierNumeroCrm(prefix) {
  const [r] = await mongoose.model("PartnerCrm").aggregate([
    { $match: { referenceNumber: { $regex: `^${prefix}\\d+$` } } },
    { $group: { _id: null, max: { $max: { $toInt: { $substrCP: ["$referenceNumber", prefix.length, 12] } } } } },
  ]);
  return r?.max || 0;
}

partnerCrmSchema.pre("save", async function () {
  if (!this.referenceNumber) {
    const prefix = `VA-CRM-${new Date().getFullYear()}-`;
    const seq = (await dernierNumeroCrm(prefix)) + 1;
    this.referenceNumber = `${prefix}${String(seq).padStart(3, "0")}`;
  }
  this.updatedAt = new Date();
});

partnerCrmSchema.index({ pays: 1, statut: 1 });
partnerCrmSchema.index({ assignedTo: 1 });
partnerCrmSchema.index({ contactEmail: 1 });
partnerCrmSchema.index({ refExterne: 1 }, { unique: true, partialFilterExpression: { refExterne: { $type: "string" } } });
partnerCrmSchema.index({ createdAt: -1 });
partnerCrmSchema.index({ nextFollowUpDate: 1 });

const PartnerCrm =
  mongoose.models.PartnerCrm || mongoose.model("PartnerCrm", partnerCrmSchema);

export default PartnerCrm;
