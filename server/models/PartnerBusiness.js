import mongoose from "mongoose";

// Un partenaire peut opérer plusieurs entreprises domiciliées à des endroits
// différents (parfois dans des pays différents) — chacune avec sa propre
// identité de contact et localisation, choisie au moment de publier un
// véhicule (voir vehicleController.createVehicle) pour que l'annonce hérite
// automatiquement du bon pays/ville/adresse au lieu du User.country unique.
const partnerBusinessSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },

  companyName: { type: String, trim: true, required: true },

  // Code ISO-2 (cf CountryConfig) — sert à préremplir Vehicle.country.
  country: { type: String, uppercase: true, trim: true, required: true },
  ville:   { type: String, trim: true, required: true },
  adresse: { type: String, trim: true, default: null },
  coordonnees: {
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
  },

  contactNom: { type: String, trim: true, default: null },
  contactTel: { type: String, trim: true, default: null },

  // Une seule entreprise par défaut par partenaire — préremplit le formulaire
  // de publication quand aucune n'est explicitement choisie.
  isDefault: { type: Boolean, default: false },

  // ── Modalités de paiement choisies par le partenaire (lot 2, 2026-11-28) ──
  // Par service, dans les bornes fixées par VIT AUTO
  // (PricingConfig.modalitesPaiement) — validées à l'enregistrement
  // (services/payment/modalites.js) et RECOPIÉES sur chaque réservation à sa
  // création. Absent = paiement intégral, aucune politique d'annulation.
  modalitesPaiement: {
    location:  { type: mongoose.Schema.Types.Mixed, default: null },
    chauffeur: { type: mongoose.Schema.Types.Mixed, default: null },
    activite:  { type: mongoose.Schema.Types.Mixed, default: null },
    piece:     { type: mongoose.Schema.Types.Mixed, default: null },
  },

  // Marque cette entité comme concessionnaire (vs entreprise/local générique) —
  // indépendant par entité : un même partenaire peut avoir plusieurs entreprises,
  // certaines concessionnaires, d'autres non. Purement déclaratif (auto-toggle
  // par le partenaire), affiché comme badge sur les annonces rattachées
  // (Vehicle.business) — voir VehicleDetails.jsx.
  isConcessionnaire: { type: Boolean, default: false },

  // ── Politique de location (Booking Engine — Éligibilité, 2026-09) ────────
  // Règles par défaut de cette entité, utilisées par
  // server/services/eligibilityEngine.js en complément (jamais en remplacement)
  // des champs déjà existants au niveau véhicule (Vehicle.ageMin/permisRequis/
  // requiredVerificationLevel). Tout champ à `null`/valeur par défaut = aucune
  // règle partenaire, l'éligibilité retombe alors uniquement sur le véhicule —
  // comportement Phase 1 strictement inchangé tant qu'aucun partenaire ne
  // configure cette section.
  rentalPolicy: {
    minimumAge:                   { type: Number, default: null },
    // Ancienneté minimale du permis exigée, en années (comparée à
    // User.driverLicenseOcr.deliveredDate).
    minimumLicenseYears:          { type: Number, default: null },
    // Tri-état volontaire (jamais true/false par défaut) : `null` = aucune
    // règle partenaire pour ce critère, on retombe entièrement sur le
    // véhicule (Vehicle.permisRequis, requiredVerificationLevel...) — un
    // défaut à `true` aurait activé silencieusement une exigence partenaire
    // dès qu'une seule entrée de rentalPolicy est enregistrée (ex. un
    // partenaire qui fixe juste un âge minimum), y compris pour des véhicules
    // qui n'en demandaient pas. Voir eligibilityEngine.js (`=== true` strict).
    identityDocumentRequired:     { type: Boolean, default: null },
    drivingLicenseRequired:       { type: Boolean, default: null },
    internationalLicenseRequired: { type: Boolean, default: null },
    depositRequired:              { type: Boolean, default: null },
    // Réutilise le calcul Haversine déjà construit pour les frais de
    // livraison (server/services/deliveryFee.js) — null = pas de limite.
    maxDeliveryRadiusKm:          { type: Number, default: null },
    // ── Frais de livraison "même ville" (restructuration 2026-09) ───────────
    // Tarif fixe (devise du partenaire) appliqué quand la distance client↔véhicule
    // reste sous deliverySameCityRadiusKm — remplace le calcul au km pour les
    // livraisons courtes, où un barème linéaire donne un montant peu lisible.
    // null = pas de tarif fixe, on retombe entièrement sur le barème pays
    // (CountryConfig.deliveryBaseRate/deliveryRatePerKm) — jamais bloquant,
    // comportement actuel strictement inchangé tant que le partenaire ne
    // configure rien. Au-delà du rayon, le barème au km s'applique tel quel
    // (déjà "plus cher si plus loin", pas de second montant à définir).
    deliveryFeeSameCity:          { type: Number, default: null },
    deliverySameCityRadiusKm:     { type: Number, default: 15 },
    additionalRequirements:       { type: String, trim: true, default: null },

    // ── Options supplémentaires proposées par CE partenaire ──────────────────
    // Les options de location (chauffeur privé, siège bébé, GPS, assurance)
    // étaient une liste FIGÉE, identique pour tout le monde, au tarif global
    // de PricingConfig.rentalOptions. Deux conséquences fâcheuses :
    //
    //   • un client pouvait cocher « chauffeur privé » chez un partenaire qui
    //     n'en propose pas — la réservation partait, et le désaccord se
    //     découvrait à la remise des clés ;
    //   • un partenaire dont le chauffeur coûte réellement plus cher n'avait
    //     aucun moyen de le dire, et devait l'absorber ou renégocier hors
    //     plateforme.
    //
    // `offered` suit le tri-état de ce bloc (voir plus haut) : `null` = aucune
    // règle partenaire, on retombe sur le catalogue global ; `false` = le
    // partenaire ne propose pas cette option (elle disparaît du parcours et
    // toute réservation la demandant est refusée) ; `true` = proposée, au tarif
    // `pricePerDay` s'il est renseigné, sinon au tarif global.
    //
    // `pricePerDay` est exprimé dans `prixDevise` (devise du pays de l'entité,
    // 2026-12-03, lot 3b-2 — « zéro conversion ») ; vide = ancien USD.
    //
    // `unit` (2026-09-16) : « day » = prix × durée, « rental » = forfait compté
    // une fois ; null = unité par défaut de l'option (voir
    // services/rentalOptions.js RENTAL_OPTION_DEFAULT_UNIT). Les trois
    // suppléments additionalDriver/unlimitedMileage/airportDelivery n'ont pas
    // de tarif plateforme : ils n'existent que chez le partenaire qui les tarife.
    prixDevise: { type: String, uppercase: true, trim: true, default: null },
    rentalOptions: {
      driver:           { offered: { type: Boolean, default: null }, pricePerDay: { type: Number, default: null }, unit: { type: String, enum: ["day", "rental", null], default: null } },
      babySeat:         { offered: { type: Boolean, default: null }, pricePerDay: { type: Number, default: null }, unit: { type: String, enum: ["day", "rental", null], default: null } },
      gps:              { offered: { type: Boolean, default: null }, pricePerDay: { type: Number, default: null }, unit: { type: String, enum: ["day", "rental", null], default: null } },
      insurance:        { offered: { type: Boolean, default: null }, pricePerDay: { type: Number, default: null }, unit: { type: String, enum: ["day", "rental", null], default: null } },
      additionalDriver: { offered: { type: Boolean, default: null }, pricePerDay: { type: Number, default: null }, unit: { type: String, enum: ["day", "rental", null], default: null } },
      unlimitedMileage: { offered: { type: Boolean, default: null }, pricePerDay: { type: Number, default: null }, unit: { type: String, enum: ["day", "rental", null], default: null } },
      airportDelivery:  { offered: { type: Boolean, default: null }, pricePerDay: { type: Number, default: null }, unit: { type: String, enum: ["day", "rental", null], default: null } },
    },
  },

  // Dernière relance envoyée pour "aucune candidature Founding Partner Program
  // démarrée pour cette entité" — voir utils/partnerReminders.js
  // checkPartnerBusinessesWithoutOnboarding. Le programme étant devenu
  // obligatoire pour tout partenaire, une entité sans dossier du tout (jamais
  // "Commencer ma candidature") est un cas à relancer au même titre qu'un
  // dossier brouillon jamais soumis.
  lastReminderSentAt: { type: Date, default: null },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

partnerBusinessSchema.index({ owner: 1, createdAt: 1 });

partnerBusinessSchema.pre("save", function (next) {
  this.updatedAt = new Date();
  next();
});

const PartnerBusiness =
  mongoose.models.PartnerBusiness ||
  mongoose.model("PartnerBusiness", partnerBusinessSchema);

export default PartnerBusiness;
