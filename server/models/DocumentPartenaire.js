import mongoose from "mongoose";

// Documents pro (2026-11-30) : contrat de location et facture émis PAR le
// partenaire À son client, depuis une réservation VIT AUTO. Tout est figé à
// l'émission (identités, montants, clauses) : un document envoyé ne bouge
// plus, même si l'annonce ou le profil changent ensuite. Une correction se
// fait en annulant puis en émettant un nouveau document (numéro suivant).
const ligneSchema = new mongoose.Schema({
  libelle:      { type: String, required: true, maxlength: 200 },
  quantite:     { type: Number, required: true, min: 0 },
  prixUnitaire: { type: Number, required: true, min: 0 },   // HT, dans `devise`
  montant:      { type: Number, required: true, min: 0 },
}, { _id: false });

const partieSchema = new mongoose.Schema({
  nom: String, raisonSociale: String, formeJuridique: String, adresse: String, ville: String,
  telephone: String, email: String, ice: String, identifiantFiscal: String, rc: String, patente: String,
  pieceType: String, pieceNumero: String, permisNumero: String, logo: String,
}, { _id: false });

// Lots 2 et 3 (2026-11-30) : un document naît d'UNE source — une réservation
// (location, chauffeur, loisirs, pièce), une demande d'achat (vente) ou un
// dossier d'import — voir services/documentsPro/catalogue.js.
export const TYPES_DOCUMENT = [
  "contrat_location", "etat_des_lieux", "facture", "avoir", "devis", "bon_livraison",
  "ordre_mission", "decharge", "bon_commande", "recu_acompte",
  "proforma", "mandat_import", "liste_colisage",
];

const documentPartenaireSchema = new mongoose.Schema({
  type:       { type: String, enum: TYPES_DOCUMENT, required: true },
  booking:       { type: mongoose.Schema.Types.ObjectId, ref: "Booking", default: null, index: true },
  salesLead:     { type: mongoose.Schema.Types.ObjectId, ref: "SalesLead", default: null, index: true },
  ieTransaction: { type: mongoose.Schema.Types.ObjectId, ref: "IETransaction", default: null, index: true },
  metier:     { type: String, default: null },   // location, chauffeur, activite, piece, vente, import
  referenceSource: { type: String, default: null },
  // Avoir : facture d'origine. Toujours dans le même registre du partenaire.
  factureOrigine: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentPartenaire", default: null, index: true },
  partenaire: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  client:     { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  numero:     { type: String, required: true },
  emetteur:     { type: partieSchema, default: () => ({}) },
  destinataire: { type: partieSchema, default: () => ({}) },
  objet: {
    designation: String, immatriculation: String, couleur: String,
    kilometrageDepart: Number, carburantDepart: String,
    debut: Date, fin: Date, jours: Number, lieuDepart: String, lieuRetour: String,
    phase: String,                 // état des lieux : depart | retour
    // Rubriques figées « libellé : valeur » propres à chaque type (lots 2-3).
    details: { type: [{ _id: false, rubrique: String, libelle: String, valeur: String }], default: [] },
    photos:  { type: [String], default: [] },   // état des lieux (URL privées)
  },
  // Contrat téléversé par le partenaire (Business) : URL figée à l'émission,
  // le modèle ultérieur ne change pas un contrat déjà émis.
  modeleUrl: { type: String, default: null },
  lignes:   { type: [ligneSchema], default: [] },
  totalHT:  { type: Number, default: 0 },
  tauxTva:  { type: Number, default: 0 },
  montantTva: { type: Number, default: 0 },
  totalTTC: { type: Number, default: 0 },
  caution:  { type: Number, default: 0 },      // hors total, réglée au partenaire
  devise:   { type: String, default: "MAD" },
  // Conversion depuis l'USD de la réservation, tracée (null si aucune).
  tauxChange: { type: Number, default: null },
  clauses:  { type: [String], default: [] },
  mentions: { type: String, default: null },
  statut:   { type: String, enum: ["brouillon", "envoye", "consulte", "signe", "annule"], default: "envoye" },
  envoyeLe:   { type: Date, default: Date.now },
  consulteLe: { type: Date, default: null },
  signeLe:    { type: Date, default: null },
  signature: {
    image:     { type: String, default: null, select: false },
    ip:        { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  annuleLe:   { type: Date, default: null },
  motifAnnulation: { type: String, default: null, maxlength: 300 },
}, { timestamps: true });

// Un numéro par partenaire (numérotation continue, sans trou).
documentPartenaireSchema.index({ partenaire: 1, numero: 1 }, { unique: true });
// Au plus un document ACTIF de chaque type par réservation.
documentPartenaireSchema.index({ booking: 1, type: 1, statut: 1 });

export default mongoose.models.DocumentPartenaire || mongoose.model("DocumentPartenaire", documentPartenaireSchema);
