import mongoose from "mongoose";
import { CHAMPS_MISE_EN_AVANT } from "../constants/miseEnAvant.js";
import { cacheClear } from "../utils/catalogCache.js";
import { ACTIVITY_TYPES, ACTIVITY_PRICE_UNITS } from "../constants/activityTypes.js";

/**
 * Activité culturelle/loisir (section "OTHERS" du catalogue) — Quad, Surf,
 * Montgolfière, Jetski, Jet privé, Bateau, etc. Modèle indépendant plutôt
 * qu'une extension de Vehicle (qui est saturé de champs voiture sans
 * équivalent ici) — même principe que Driver.js pour le chauffeur.
 */
const activitySchema = new mongoose.Schema({
  // ── Propriétaire de l'annonce (partenaire) ────────────────
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  // ── Entreprise du partenaire (facultatif) — même principe que Vehicle.business ──
  business: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PartnerBusiness",
    default: null,
  },

  activityType: {
    type: String,
    enum: ACTIVITY_TYPES,
    required: true,
  },

  title:       { type: String, required: true, trim: true },
  // Annonce de DÉMONSTRATION (exploitant, 2026-11-29) : illustre un service
  // dans un pays qui n'a pas encore d'annonce réelle. Badge « Démonstration »,
  // jamais réservable, jamais comptée (statistiques, pays couverts, vitrines),
  // et masquée dès qu'une annonce réelle du même service existe dans ce pays.
  // Voir services/demo/annoncesDemo.js.
  demo:        { type: Boolean, default: false, index: true },
  description: { type: String, trim: true },

  // ── Tarification (dans `prixDevise` depuis le 2026-12-03, USD avant — voir Vehicle.pricePerDay
  // pour le même principe) ───────────────────────────────────────────────
  price: { type: Number, required: true, min: 0 },
  // "per_person" = price × participants ; "per_session" = prix forfaitaire
  // pour la sortie entière quel que soit le nombre de participants (jusqu'à
  // capacity) — voir ACTIVITY_PRICE_UNITS.
  priceUnit: {
    type: String,
    enum: ACTIVITY_PRICE_UNITS,
    default: "per_person",
  },
  // Devise d'affichage figée (voir Vehicle.currency) + montant exact tel que
  // saisi par le partenaire (voir Vehicle.pricePerDayEntered) — même principe
  // pour ne jamais perdre de précision à l'aller-retour de conversion.
  currency:      { type: String, default: null },
  // Devise dans laquelle les tarifs sont ENREGISTRÉS (2026-12-03, lot 3b-1 —
  // « zéro conversion ») : celle du pays de la fiche (DH, €, FCFA…). Vide =
  // fiche d'avant la conversion, montants en USD. Voir utils/prixTarifs.js.
  prixDevise: { type: String, uppercase: true, trim: true, default: null },
  priceEntered:  { type: Number, default: null },

  // ── Tarifs de groupe dégressifs (outil de palier, 2026-09-26) ────────────
  //
  // Les groupes font le gros du chiffre en loisirs — un club, une famille
  // élargie, une sortie d'entreprise — et c'est précisément là que le
  // partenaire n'avait aucun levier : un prix par personne, identique pour
  // deux plongeurs comme pour quinze.
  //
  // Chaque palier dit « à partir de N participants, le prix par personne
  // devient X ». Le palier retenu est le PLUS ÉLEVÉ qui reste atteint. Sans
  // palier atteint, le prix normal s'applique : le comportement d'avant.
  //
  // N'a de sens que pour `priceUnit: "per_person"` — un forfait de séance ne
  // dépend déjà pas du nombre de participants.
  tarifsGroupe: {
    type: [{
      _id:              false,
      aPartirDe:        { type: Number, min: 2, required: true },
      prixParPersonne:  { type: Number, min: 0, required: true },
    }],
    default: [],
  },
  priceEntryCurrency: { type: String, default: null },

  // Durée d'une session complète (minutes) — sert à calculer le créneau
  // occupé (voir bookingController.createBooking, branche "activite").
  durationMinutes: { type: Number, default: 60, min: 1 },

  // Nombre maximum de participants simultanés sur un même créneau (ex: flotte
  // de 5 quads, bateau 8 places) — les réservations concurrentes sur un même
  // créneau sont additionnées et plafonnées à cette capacité (voir
  // bookingController.createBooking).
  capacity: { type: Number, default: 1, min: 1 },

  // ── Essai (découverte courte avant réservation complète) — "certaines"
  // activités seulement (ex: leçon d'essai surf/quad avant de réserver une
  // session complète), au choix du partenaire par annonce plutôt que codé en
  // dur par type d'activité — même principe que Vehicle.instantBook.
  essaiDisponible:      { type: Boolean, default: false },
  essaiDurationMinutes: { type: Number, default: 30, min: 1 },
  // null = même prix que la session complète (price) ; sinon tarif dédié,
  // généralement inférieur (découverte).
  essaiPrice: { type: Number, default: null, min: 0 },

  // Sortie soumise aux conditions météo (plongée, mer, air) : la réservation
  // affiche la condition et exige son acceptation ; null = décidé par le type
  // (voir constants/activityTypes.js WEATHER_DEPENDENT_TYPES).
  weatherDependent: { type: Boolean, default: null },

  // ── Fiche complète (exploitant, 2026-12-12 — voir utils/ficheActivite.js) ──
  // Obligatoire dans le formulaire actuel (ficheActivite: 2) et affichée au
  // client. null = annonce d'avant la fiche, rien n'est affiché ni contrôlé.
  ageMin: { type: Number, min: 0, max: 99, default: null }, // 0 = tout âge
  inclus: {
    type: new mongoose.Schema({
      equipement:  { type: Boolean, default: null },
      encadrement: { type: Boolean, default: null },
      assurance:   { type: Boolean, default: null },
      transport:   { type: Boolean, default: null },
    }, { _id: false }),
    default: null,
  },
  pointRendezVous: { type: String, trim: true, maxlength: 200, default: null },
  debutantAccepte: { type: Boolean, default: null },
  restrictions:    { type: String, trim: true, maxlength: 300, default: null },
  // Langues parlées pendant l'activité (optionnel, 22/12/2026) — codes de
  // LANGUES_ACTIVITE (utils/ficheActivite.js).
  langues:         { type: [String], enum: ["fr", "ar", "zgh", "en", "es", "de", "it"], default: undefined },
  // Horaires du partenaire (heure locale du pays) : le client ne réserve
  // qu'un départ dont la sortie tient dans la plage, un jour ouvert.
  horaires: {
    type: new mongoose.Schema({
      jours: { type: [String], enum: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"], default: [] },
      debut: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
      fin:   { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    }, { _id: false }),
    default: null,
  },

  // ── Médias ────────────────────────────────────────────────
  images:    { type: [String], default: [] },
  thumbnail: { type: String, default: null },

  // ── Localisation (même schéma que Vehicle — voir son pre("save") pour la
  // synchronisation GeoJSON) ─────────────────────────────────
  country: { type: String, uppercase: true, trim: true, default: null },
  ville:   { type: String, trim: true },
  adresse: { type: String, trim: true },
  coordonnees: {
    lat: { type: Number },
    lng: { type: Number },
  },
  location: {
    type: { type: String, enum: ["Point"], default: "Point" },
    coordinates: { type: [Number], default: undefined }, // [lng, lat]
  },

  // ── Disponibilité ─────────────────────────────────────────
  available:      { type: Boolean, default: true },

  // Épinglage administrateur en vitrine d'accueil — FACULTATIF. Le moteur de
  // mise en avant (services/spotlightEngine.js) compose la vitrine tout seul :
  // ce drapeau ne sert qu'à imposer une activité précise, jamais à autoriser
  // les autres. Déclaré ici parce que Mongoose, en mode strict, ignore
  // SILENCIEUSEMENT toute écriture sur un chemin absent du schéma — le piège
  // qui avait déjà coûté `Vehicle.featured`.
  featured: { type: Boolean, default: false },
  manuallyPaused: { type: Boolean, default: false },

  // ── Statistiques ──────────────────────────────────────────
  vues:        { type: Number, default: 0 },
  noteMoyenne: { type: Number, default: 0, min: 0, max: 5 },
  nombreAvis:  { type: Number, default: 0 },

  // ── Congés / indisponibilité bloquée manuellement (voir Driver.blackoutDates
  // pour le même principe) — un partenaire n'a sinon aucun moyen de bloquer
  // proactivement des dates précises (maintenance matériel, indisponibilité).
  blackoutDates: {
    type: [{
      start:  { type: Date, required: true },
      end:    { type: Date, required: true },
      reason: { type: String, default: "" },
    }],
    default: [],
  },

  // ── Modération — publication directe (exploitant, 2026-12-16) : une
  // activité d'un partenaire vérifié (refusDePublication) paraît dès l'envoi ;
  // l'administrateur est prévenu et la retire après coup si besoin. ─────────
  status: {
    type: String,
    enum: ["pending", "approved", "rejected", "archived"],
    default: "pending",
  },
  rejectionReason: { type: String, default: null },
  // Date de la publication directe : les nouvelles publications sont montrées
  // en tête de l'onglet Activités de l'admin.
  publieAutoLe:    { type: Date, default: null },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Mise en avant (lot F3a, 01/01/2027) — voir constants/miseEnAvant.js.
activitySchema.add(CHAMPS_MISE_EN_AVANT);

activitySchema.index({ owner: 1 });
activitySchema.index({ status: 1 });
activitySchema.index({ status: 1, available: 1, featured: 1 });
activitySchema.index({ activityType: 1 });
activitySchema.index({ country: 1 });
// Couvre le filtre + tri du catalogue public (status:"approved", pays précis,
// type d'activité, trié par récence) — même logique que Vehicle/Driver.
activitySchema.index({ status: 1, available: 1, country: 1, createdAt: -1 });
activitySchema.index({ location: "2dsphere" });

activitySchema.pre("save", function () {
  this.updatedAt = new Date();
  const lat = this.coordonnees?.lat;
  const lng = this.coordonnees?.lng;
  if (typeof lat === "number" && typeof lng === "number" && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    this.location = { type: "Point", coordinates: [lng, lat] };
  } else {
    // Sans ce reset, le défaut de schéma location.type ("Point") fuite tel
    // quel (coordinates resterait absent) — GeoJSON invalide pour l'index
    // 2dsphere, l'insertion échoue (voir Vehicle.js, même correctif).
    this.location = undefined;
  }
});

// Le cache catalogue (utils/catalogCache.js, 30 s, par processus) n'était
// jamais invalidé : une annonce vendue ou archivée restait listée jusqu'à
// trente secondes, et son ouverture répondait « introuvable » (constaté par
// le parcours visiteur, 2026-09-15). Toute écriture sur ce modèle — quel que
// soit le chemin, y compris findByIdAndUpdate depuis les transactions — vide
// le cache ; il se reconstruit à la lecture suivante.
activitySchema.post(["save", "findOneAndUpdate", "updateOne", "updateMany", "deleteOne", "deleteMany", "findOneAndDelete", "insertMany"], function () { cacheClear(); });

const Activity = mongoose.models.Activity || mongoose.model("Activity", activitySchema);
export default Activity;
