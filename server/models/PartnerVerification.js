import mongoose from "mongoose";

// ── Critère individuel de vérification ────────────────────────────────────────
const criterionSchema = new mongoose.Schema({
  verified:   { type: Boolean, default: false },
  verifiedAt: { type: Date,   default: null },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  note:       { type: String, default: "" },
  docUrl:     { type: String, default: null },
}, { _id: false });

// ── Dossier de vérification partenaire ────────────────────────────────────────
const partnerVerificationSchema = new mongoose.Schema({
  // Lien vers le compte utilisateur du partenaire
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },

  // Lien optionnel vers la certification (8 niveaux)
  certificationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PartnerCertification",
    default: null,
  },

  // ── Informations entreprise ───────────────────────────────────────────────
  companyName:    { type: String, required: true, trim: true },
  companyType:    {
    type: String,
    enum: ["importateur", "exportateur", "import_export", "transitaire", "concessionnaire", "loueur", "assureur", "banque", "autre"],
    default: "importateur",
  },
  country:        { type: String, trim: true, default: "" },
  city:           { type: String, trim: true, default: "" },
  website:        { type: String, trim: true, default: "" },
  phone:          { type: String, trim: true, default: "" },
  email:          { type: String, trim: true, default: "" },
  description:    { type: String, trim: true, default: "" },
  logoUrl:        { type: String, default: null },

  // ── Critères de vérification (7 critères) ─────────────────────────────────
  criteria: {
    businessLicense:  { ...criterionSchema.obj },  // Licence commerciale vérifiée
    websiteVerified:  { ...criterionSchema.obj },  // Site web vérifié
    addressVerified:  { ...criterionSchema.obj },  // Adresse vérifiée
    repIdentified:    { ...criterionSchema.obj },  // Représentant identifié
    exportCapacity:   { ...criterionSchema.obj },  // Capacité d'export confirmée
    documentsReceived:{ ...criterionSchema.obj },  // Documents reçus
    verificationDone: { ...criterionSchema.obj },  // Vérification terminée
  },

  // ── Trust Score (0-100) calculé automatiquement ───────────────────────────
  trustScore: { type: Number, default: 0, min: 0, max: 100 },

  // ── Statut global du dossier ──────────────────────────────────────────────
  status: {
    type: String,
    enum: ["en_cours", "en_attente", "verifie", "suspendu", "rejete"],
    default: "en_cours",
  },

  // ── Niveau de confiance calculé depuis trustScore ─────────────────────────
  trustLevel: {
    type: String,
    enum: ["non_verifie", "bronze", "argent", "or", "platine"],
    default: "non_verifie",
  },

  // ── Spécificités import/export ────────────────────────────────────────────
  exportCountries:    { type: [String], default: [] },
  importCountries:    { type: [String], default: [] },
  vehicleCategories:  { type: [String], default: [] },
  portsUsed:          { type: [String], default: [] },
  annualVolume:       { type: String, default: "" },
  yearsExperience:    { type: Number, default: 0 },
  paymentMethods:     { type: [String], default: [] },

  // ── Documents attachés (URLs ou base64) ──────────────────────────────────
  documents: {
    businessLicenseDoc: { type: String, default: null },
    rccmDoc:            { type: String, default: null },
    taxIdDoc:           { type: String, default: null },
    bankStatementDoc:   { type: String, default: null },
    repIdDoc:           { type: String, default: null },
    otherDoc:           { type: String, default: null },
  },

  // ── Registre de commerce : vérification automatique (lot C2, 22/12/2026) ──
  // Le partenaire saisit son numéro au dépôt ; services/verificationRegistre.js
  // contrôle (format, doublon, lecture du document, traces de retouche, et en
  // France le registre officiel : existence, activité, dénomination, dirigeant
  // = identité vérifiée). Tout vert ET registre officiel → critère « licence
  // commerciale » coché automatiquement (badge) ; sinon file de l'admin.
  registre: {
    siren:        { type: String, default: null },   // France (9 chiffres)
    rc:           { type: String, default: null },   // Maroc et autres pays
    ice:          { type: String, default: null },   // Maroc (15 chiffres)
    tribunal:     { type: String, default: null },
    denomination: { type: String, default: null },   // déclarée par le partenaire
    texteLu:      { type: String, default: null },   // lecture du document (navigateur), 5 000 caractères max
    pdf:          { type: mongoose.Schema.Types.Mixed, default: null }, // métadonnées du PDF (logiciel, dates)
    deposeLe:     { type: Date, default: null },
    verification: {
      statut:   { type: String, enum: ["en_cours", "auto_valide", "a_controler", "valide_admin", "refuse", "nouveau_document", null], default: null },
      controles: { type: [mongoose.Schema.Types.Mixed], default: undefined },
      officiel:  { type: mongoose.Schema.Types.Mixed, default: null }, // ce que dit le registre officiel
      le:        { type: Date, default: null },
      motif:     { type: String, default: null },     // refus / nouveau document demandé
      // Badge automatique retiré par l'équipe : plus jamais réattribué
      // automatiquement pour ce compte (décision humaine prioritaire).
      revoqueParAdmin: { type: Boolean, default: false },
    },
  },

  // ── Notes admin / dossier ────────────────────────────────────────────────
  adminNote:      { type: String, default: "" },
  internalRating: { type: Number, default: 0, min: 0, max: 5 },

  // ── Admin responsable du dossier ──────────────────────────────────────────
  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },

  // Dernière relance envoyée pour compléter les documents manquants — voir
  // utils/partnerReminders.js (relance manuelle admin + job automatique).
  lastReminderSentAt: { type: Date, default: null },
  // Nombre de relances DÉJÀ envoyées. Sans compteur, le délai de 7 jours
  // relançait indéfiniment un dossier jamais complété : 5 messages par
  // personne en un mois, relevés en production le 2026-09-24.
  reminderCount: { type: Number, default: 0 },

  // ── Audit log ─────────────────────────────────────────────────────────────
  auditLog: [{
    action:      { type: String, required: true },
    criterion:   { type: String, default: null },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    note:        { type: String, default: "" },
    timestamp:   { type: Date, default: Date.now },
  }],

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// ── Calcul automatique du trust score ────────────────────────────────────────
const CRITERIA_WEIGHTS = {
  businessLicense:   20,
  repIdentified:     18,
  exportCapacity:    18,
  documentsReceived: 15,
  addressVerified:   12,
  websiteVerified:   10,
  verificationDone:   7,
};

function computeTrustScore(criteria) {
  let score = 0;
  for (const [key, weight] of Object.entries(CRITERIA_WEIGHTS)) {
    if (criteria?.[key]?.verified) score += weight;
  }
  return Math.min(score, 100);
}

function computeTrustLevel(score) {
  if (score >= 95) return "platine";
  if (score >= 75) return "or";
  if (score >= 50) return "argent";
  if (score >= 25) return "bronze";
  return "non_verifie";
}

partnerVerificationSchema.pre("save", function () {
  this.updatedAt  = new Date();
  this.trustScore = computeTrustScore(this.criteria);
  this.trustLevel = computeTrustLevel(this.trustScore);

  // Statut automatique
  if (this.trustScore === 100 && this.status === "en_cours") this.status = "verifie";
});

// Registre contrôlé (critère « licence commerciale ») ou statut changé par
// l'admin : réévaluation immédiate du partenaire — badge « Entreprise
// vérifiée », suspension (21/12/2026). Import dynamique : le service importe ce modèle.
partnerVerificationSchema.post("save", (doc) => {
  if (!doc?.userId) return;
  import("../services/validationPartenaire.js").then((m) => m.reevaluerPartenaire(doc.userId)).catch(() => {});
});

partnerVerificationSchema.index({ status: 1 });
partnerVerificationSchema.index({ trustScore: -1 });
partnerVerificationSchema.index({ companyType: 1 });
// Doublons de numéro de registre entre comptes, file « à contrôler ».
partnerVerificationSchema.index({ "registre.siren": 1 }, { sparse: true });
partnerVerificationSchema.index({ "registre.ice": 1 }, { sparse: true });
partnerVerificationSchema.index({ "registre.verification.statut": 1 });


// Validation du partenaire (2026-10-09) : une pièce déposée ou un statut
// changé ici peut rendre le partenaire « validé » — réévaluation sans attendre
// le passage quotidien. Import dynamique : le service importe ce modèle.
const reevaluer = (userId) => {
  if (!userId) return;
  import("../services/validationPartenaire.js").then((m) => m.reevaluerPartenaire(userId)).catch(() => {});
};
partnerVerificationSchema.post("save", (doc) => reevaluer(doc.userId));
partnerVerificationSchema.post("findOneAndUpdate", (doc) => reevaluer(doc?.userId));
partnerVerificationSchema.post("updateOne", { document: false, query: true }, async function () {
  const filtre = this.getFilter?.() || {};
  if (filtre.userId) reevaluer(filtre.userId);
});

const PartnerVerification =
  mongoose.models.PartnerVerification ||
  mongoose.model("PartnerVerification", partnerVerificationSchema);

export { computeTrustScore, computeTrustLevel, CRITERIA_WEIGHTS };
export default PartnerVerification;
