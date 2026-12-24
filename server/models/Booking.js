import { conditionsIncotermSchema } from "./schemas/conditionsIncoterm.js";
import mongoose from "mongoose";
// Enregistre le modèle SparePart dès que Booking est chargé : `populate("part")`
// est appelé depuis des modules (chat, WhatsApp, rappels, workers) qui
// n'importent jamais SparePart directement — sans cet import, Mongoose lève
// MissingSchemaError hors du serveur complet (tests, workers isolés).
import "./SparePart.js";

/**
 * Booking couvre 5 types de commandes :
 *  - "location"  : réservation véhicule avec dates
 *  - "essai"     : demande de rendez-vous pour essai (vente)
 *  - "chauffeur" : réservation d'un chauffeur
 *  - "leasing"   : demande de financement (leasing/crédit)
 *  - "activite"  : réservation d'une activité culturelle/loisir (section
 *    OTHERS — Quad, Surf, Montgolfière, Jetski, Jet privé, Bateau...), avec
 *    un mode "essai" facultatif porté par activite.essai (voir Activity.js
 *    essaiDisponible) plutôt qu'un type Booking dédié.
 */
const bookingSchema = new mongoose.Schema({
  // ── Type de commande ──────────────────────────────────────
  type: {
    type: String,
    // "piece" : commande d'une pièce détachée, livrée (secteur « pièces »,
    // 2026-09-14 — voir SparePart.js et Booking.piece ci-dessous).
    enum: ["location", "essai", "chauffeur", "leasing", "activite", "piece"],
    required: true,
  },

  // ── Référence unique générée à la création ────────────────
  // Ex: VIT-LOC-2026-000001
  reference: { type: String, unique: true, sparse: true },

  // ── Statut de la commande ─────────────────────────────────
  // pending → confirmed → preparing → ready → in_progress
  //   → client_arrived | client_absent
  //   → transaction_concluded | transaction_not_concluded
  //   → waiting_client_validation → completed | disputed
  //
  // "driver_arrived" est distinct de "client_arrived" : réservé aux missions
  // chauffeur (type "chauffeur"), c'est le CLIENT ("l'employeur") qui confirme
  // que le chauffeur est arrivé pour démarrer la mission — alors que
  // "client_arrived" est déclenché par le PARTENAIRE et signifie autre chose
  // selon le type (destination atteinte pour un chauffeur, présence du client
  // pour une location). Voir bookingController.markDriverArrived/completeMission.
  status: {
    type: String,
    enum: [
      "pending", "confirmed", "preparing", "ready", "in_progress",
      "client_arrived", "client_absent", "driver_arrived",
      "transaction_concluded", "transaction_not_concluded",
      "waiting_client_validation",
      "completed", "cancelled", "disputed",
    ],
    default: "pending",
  },

  // ── Validation admin obligatoire (audit 2026-08) ──────────
  // Champ ORTHOGONAL à `status` ci-dessus, volontairement pas une valeur
  // supplémentaire de cet enum : `status` est référencé dans la machine à
  // états (VALID_TRANSITIONS), les filtres admin/partenaire et l'affichage
  // (badges colorés) à plus de 15 endroits — y ajouter un statut intermédiaire
  // aurait cassé tout ça. Ici : aucune demande (réservation, essai, achat)
  // n'est visible/actionnable par un partenaire tant qu'un admin ne l'a pas
  // explicitement approuvée (voir getPartnerBookings, assertPartnerCanAct).
  // Les commandes déjà en base avant ce correctif sont backfillées à
  // "approved" par migration (voir server.js — runOnceMigration).
  adminValidation: {
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    validatedBy:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    validatedAt:   { type: Date, default: null },
    refusalReason: { type: String, default: null },
    // Ex-"instantConfirm" : le partenaire a activé Vehicle.instantBook, mais
    // passe désormais quand même par la validation admin (jamais de bypass
    // total) — seulement priorisé dans la file, et confirmé automatiquement
    // (status → "confirmed") dès l'approbation admin pour préserver la
    // rapidité perçue côté client.
    fastTrack: { type: Boolean, default: false },
    // Booking Engine (2026-09) : le gate n'exige plus un ADMIN humain — la
    // décision d'approbation vient désormais par défaut du score de fraude
    // (voir queue/workers/ai.worker.js fraud_detection + bookingActionService
    // autoApproveBooking). `validatedBy` reste `null` quand c'est le système
    // qui approuve ; seul un risque "high" laisse encore `status:"pending"`
    // pour la revue humaine d'exception (queue admin existante, inchangée).
    validatedByType: { type: String, enum: ["SYSTEM", "ADMIN"], default: null },
  },

  // ── Score de fraude (Booking Engine, 2026-09) ─────────────
  // Persiste enfin le résultat de fraud_detection (ai.worker.js), calculé à
  // chaque réservation depuis l'ajout du job mais jusqu'ici jamais écrit nulle
  // part (seulement loggé + alerte admin si risque élevé) — c'est maintenant
  // la donnée qui décide de l'auto-approbation.
  fraudCheck: {
    riskLevel: { type: String, enum: ["low", "medium", "high", null], default: null },
    flags:     { type: [String], default: [] },
    checkedAt: { type: Date, default: null },
  },

  // Horodatage de la notification partenaire (WhatsApp/interne) au moment de
  // l'approbation — base de calcul du délai de réponse partenaire (rappels 1 h et 1 h 45, expiration 2 h
  // — voir server/utils/partnerResponseReminders.js). `null` tant que la
  // réservation n'a jamais été approuvée (risque élevé toujours en attente).
  partnerNotifiedAt: { type: Date, default: null },
  // Première décision du partenaire (acceptée ou refusée) sur une demande en
  // attente — mesure du délai de réponse (2026-11-30, bookingController
  // .updateBookingStatus ; services/delaiReponse.js).
  partnerRespondedAt: { type: Date, default: null },
  reminder15SentAt:  { type: Date, default: null },
  reminder25SentAt:  { type: Date, default: null },

  // ── Trace d'audit (Booking Engine, 2026-09) ───────────────
  // Append-only — n'existait pas du tout jusqu'ici (seuls des champs ponctuels
  // type cancelledBy/disputeResolution.resolvedBy capturaient un acteur unique
  // pour une action terminale précise). Alimenté par bookingActionService.js à
  // chaque action, quel que soit le canal d'origine (dashboard, WhatsApp...).
  // Lien de mission sans compte (lots « Intervenants », 24/12/2026) : le
  // chauffeur salarié, l'agent du loueur… suit les étapes de CETTE commande
  // par ce lien. Jeton ALÉATOIRE stocké (comme le billet d'activité), jamais
  // renvoyé au client ; réémettre révoque le précédent. Un seul emplacement
  // pour tous les métiers (avant le 24/12 au soir : chauffeur.mission).
  mission: {
    jeton:       { type: String, default: null, select: false },
    emisLe:      { type: Date, default: null },
    intervenant: { type: String, default: null, trim: true, maxlength: 60 }, // prénom de l'agent (location…)
  },

  auditTrail: [{
    action:    { type: String, required: true },
    actorType: { type: String, enum: ["CLIENT", "PARTNER", "ADMIN", "SYSTEM"], required: true },
    actorId:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    source:    { type: String, enum: ["DASHBOARD", "WHATSAPP", "EMAIL", "PUSH", "API", "SYSTEM", "MISSION"], default: "API" },
    timestamp: { type: Date, default: Date.now },
    metadata:  { type: mongoose.Schema.Types.Mixed, default: null },
  }],

  // ── Alternative proposée par le partenaire (Booking Engine, 2026-09) ──
  // Le partenaire ne peut aujourd'hui que confirmer ou annuler — aucun moyen
  // de proposer un autre véhicule/créneau sans faire recommencer le client
  // depuis zéro. `clientResponse` reste "pending" tant que le client n'a pas
  // tranché (voir bookingActionService.respondToAlternative).
  alternative: {
    proposedVehicle:    { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },
    proposedStartDate:  { type: Date, default: null },
    proposedEndDate:    { type: Date, default: null },
    proposedPrice:      { type: Number, default: null },
    note:               { type: String, default: null },
    proposedAt:         { type: Date, default: null },
    clientResponse:     { type: String, enum: ["pending", "accepted", "declined"], default: "pending" },
    respondedAt:         { type: Date, default: null },
  },

  // ── Parties impliquées ────────────────────────────────────
  client: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null, // null si non connecté
  },

  // Infos client (remplies même si non connecté)
  clientInfo: {
    firstName:  { type: String, required: true },
    lastName:   { type: String, required: true },
    email:      { type: String, required: true },
    phone:      { type: String },
    // Numéro de pièce (passeport/CNI), optionnel — le vrai justificatif de la
    // réservation est désormais l'image jointe dans clientKycSnapshot (voir
    // ce champ plus bas), pas un numéro en texte libre. Conservé pour
    // référence si le client le renseigne — voir bookingController.createBooking.
    passportNumber: { type: String, default: null },
    kycStatus:  { type: String, default: null },   // statut KYC au moment de la réservation
    kycScore:   { type: Number, default: null },
    kycVerified:{ type: Boolean, default: false },
  },

  // Véhicule réservé (location ou essai)
  vehicle: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Vehicle",
    default: null,
  },

  // Chauffeur réservé
  driver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Driver",
    default: null,
  },

  // Activité réservée (section OTHERS — voir Activity.js)
  activity: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Activity",
    default: null,
  },
  // Pièce détachée commandée (type "piece") — même rôle que vehicle/driver/
  // activity : porte le propriétaire (partenaire vendeur).
  part: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "SparePart",
    default: null,
  },

  // ── Champs spécifiques : LOCATION ─────────────────────────
  location: {
    startDate:      { type: Date },
    endDate:        { type: Date },
    days:           { type: Number, default: 0 },

    // Mode de prise en charge : "retrait" (agence) | "livraison" (domicile)
    pickupMethod:   { type: String, enum: ["retrait", "livraison"], default: "retrait" },

    // Prise en charge (texte + coordonnées GPS)
    pickupLocation: { type: String },
    pickupPosition: {
      lat:     { type: Number, default: null },
      lng:     { type: Number, default: null },
      address: { type: String, default: null },
      // Champs structurés (Booking Engine — livraison, 2026-09) — additifs,
      // remplissables via le sélecteur de carte ou la saisie manuelle
      // (voir src/components/DeliveryMapPicker), jamais requis pour ne pas
      // casser une réservation créée avant leur ajout.
      city:         { type: String, default: null },
      postalCode:   { type: String, default: null },
      instructions: { type: String, default: null },
    },

    // Frais de livraison — calculé côté serveur (Haversine), jamais fourni par le client
    deliveryFee:    { type: Number, default: 0 },

    // Point de retour / relais (texte + coordonnées GPS)
    returnLocation: { type: String },
    returnPosition: {
      lat:     { type: Number, default: null },
      lng:     { type: Number, default: null },
      address: { type: String, default: null },
    },

    options: {
      gps:       { type: Boolean, default: false },
      babySeat:  { type: Boolean, default: false },
      insurance: { type: Boolean, default: false },
      driver:    { type: Boolean, default: false },
      // Suppléments d'agence (2026-09-16), au tarif du partenaire uniquement.
      additionalDriver: { type: Boolean, default: false },
      unlimitedMileage: { type: Boolean, default: false },
      airportDelivery:  { type: Boolean, default: false },
    },
  },

  // ── Suivi de livraison (Booking Engine, 2026-09) ──────────────────────────
  // Champ ORTHOGONAL à `status` ci-dessus — même principe que
  // `adminValidation` (voir son commentaire) : `pickupMethod:"livraison"` ne
  // faisait jusqu'ici que déclencher le calcul de deliveryFee, sans aucun
  // suivi (le partenaire n'avait aucun moyen de confirmer/refuser/signaler
  // "en route"/"livré"). Reste à "none" pour toute réservation en retrait
  // agence. Voir server/services/bookingActionService.js pour les
  // transitions (acceptBooking confirme automatiquement à l'acceptation,
  // markVehicleOnTheWay/markVehicleDelivered pour le suivi).
  delivery: {
    status: {
      type: String,
      enum: ["none", "requested", "confirmed", "rejected", "rescheduled", "on_the_way", "delivered"],
      default: "none",
    },
    // = location.startDate au moment de la demande — conservé séparément
    // car une ALTERNATIVE (voir bookingActionService.proposeAlternative)
    // peut faire évoluer location.startDate sans que ceci ne soit rejoué.
    requestedDateTime: { type: Date, default: null },
    confirmedBy:        { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    confirmedAt:         { type: Date, default: null },
    rejectionReason:     { type: String, default: null },
    onTheWaySentAt:      { type: Date, default: null },
    deliveredAt:         { type: Date, default: null },
  },

  // ── Contrôle VIT AUTO (2026-11-29) ───────────────────────────────────────
  // Aucun paiement ne transite par VIT AUTO : ces traces prouvent le service
  // rendu et font naître la commission même quand le partenaire ne clôture
  // pas. Voir services/controle/controleCommercial.js.
  controle: {
    // Fin prévue dépassée : on demande au partenaire de clôturer et au client
    // si le service a eu lieu.
    clotureDemandeeLe:    { type: Date, default: null },
    clientReponse:        { type: String, enum: ["oui", "non", null], default: null },
    clientReponduLe:      { type: Date, default: null },
    // Client « oui », partenaire muet 72 h : clôture sur le montant réservé.
    clotureParDefautLe:   { type: Date, default: null },
    // Client muet 72 h après la déclaration du partenaire : validé d'office.
    validationAutoLe:     { type: Date, default: null },
    // Code de remise : le client le donne au partenaire à la prise en charge
    // (preuve datée que le service a commencé via VIT AUTO).
    codeRemise:           { type: String, default: null, select: false },
    remiseConfirmeeLe:    { type: Date, default: null },
    essaisCodeRemise:     { type: Number, default: 0 },
    // Coordonnées masquées dans la messagerie avant confirmation.
    coordonneesMasquees:  { type: Number, default: 0 },
  },

  // ── Suivi GPS en direct d'une livraison (2026-11-29) ──────────────────────
  // Location livrée à domicile et pièce détachée : le partenaire (ou son
  // livreur) partage sa position PENDANT le trajet ; le client voit la carte,
  // la distance et l'heure d'arrivée estimée. Effacée à la remise.
  // Voir services/livraison/suiviLivraison.js.
  suiviLivraison: {
    partageActif: { type: Boolean, default: false },
    position: {
      lat:       { type: Number, default: null },
      lng:       { type: Number, default: null },
      precision: { type: Number, default: null }, // mètres
      majLe:     { type: Date, default: null },
    },
  },

  // ── Champs spécifiques : ESSAI (rendez-vous d'essai avant achat) ──────────
  essai: {
    preferredDate: { type: Date },
    preferredTime: { type: String },
    // Calculée côté serveur (preferredDate + preferredTime + durée fixe),
    // jamais depuis le client — même principe que chauffeur.dateFin : permet
    // de détecter qu'un véhicule en vente est déjà réservé pour un essai sur
    // le même créneau (aucun contrôle n'existait auparavant).
    dateFin:       { type: Date },
    notes:         { type: String },
  },

  // ── Champs spécifiques : CHAUFFEUR ────────────────────────
  chauffeur: {
    date:        { type: Date },
    // Calculé côté serveur (date + heures), jamais depuis le client — permet
    // une détection de conflit de planning efficace au niveau requête Mongo,
    // sur le même principe que location.startDate/endDate pour les véhicules.
    dateFin:     { type: Date },
    // Durée totale en heures (facturation + détection de conflit).
    heures:      { type: Number },
    // Unité de facturation choisie par le client (2026-09-14) : jusqu'ici seul
    // le tarif horaire était réservable en ligne — un chauffeur à la journée
    // ou demi-journée (le cas le plus courant) ne l'était pas du tout.
    // "transfert" (2026-11-30) : trajet à prix fixe (Driver.forfaitTransfert),
    // quantité 1 = aller simple, 2 = aller-retour.
    unite:       { type: String, enum: ["heure", "demi_journee", "journee", "mois", "transfert", null], default: null },
    quantite:    { type: Number, default: null },
    // Zone tarifaire retenue et son supplément, figés au moment de la
    // réservation (2026-09-26). Conservés sur la commande et non relus depuis
    // le chauffeur : un supplément modifié après coup changerait le montant
    // d'une mission déjà payée — même principe que Vehicle.currency figée.
    zone:              { type: String, default: null },
    supplementZone: { type: Number, default: 0 },
    lieuDepart:  { type: String },
    // Coordonnées du point de prise en charge, si le client a partagé sa
    // position : destination du suivi GPS du chauffeur en route (2026-11-30).
    lieuDepartPosition: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
    },
    destination: { type: String },
    notes:       { type: String },
    // Précisions structurées (pôle Chauffeur, 2026-12-12) : elles étaient
    // tapées dans « notes », illisibles pour préparer la mission.
    passagers:   { type: Number, min: 1, max: 60, default: null },
    bagages:     { type: Number, min: 0, max: 60, default: null },
    numeroVol:   { type: String, trim: true, maxlength: 12, default: null },

    // ── Intervenant d'une société (lot « Intervenants », 2026-12-24) ──────
    // Le gérant d'une société peut confier la mission à un autre de ses
    // chauffeurs (fiche publiée, permis déposé) avant le départ. `driver`
    // pointe alors sur le chauffeur qui fait réellement la mission (avis,
    // planning) ; `initial` garde celui que le client avait choisi. Le client
    // est prévenu et peut annuler sans frais (services/payment/annulation.js).
    intervenant: {
      initial:            { type: mongoose.Schema.Types.ObjectId, ref: "Driver", default: null },
      remplaceLe:         { type: Date, default: null },
      remplacePar:        { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      annulationGratuite: { type: Boolean, default: false },
    },

    // ── Contrat de mise à disposition (outil de palier, 2026-09-27) ───────
    //
    // Rempli seulement quand la mission est prise au mois, pour une durée qui
    // atteint l'engagement minimum du chauffeur. Le montant total de la
    // commande ne change pas de nature : l'échéancier le DÉCOUPE, il ne s'y
    // ajoute pas — la somme des échéances vaut exactement `montantBase`.
    //
    // Mensualité et remise sont FIGÉES ici, jamais relues depuis le chauffeur :
    // une remise retirée six mois plus tard ne doit pas renchérir un contrat
    // déjà signé (même principe que zone/supplementZone ci-dessus).
    contrat: {
      dureeMois:      { type: Number, default: null },
      mensualite:  { type: Number, default: 0 },
      remisePourcent: { type: Number, default: 0 },
      echeances: {
        type: [{
          _id:           false,
          numero:        { type: Number, required: true },
          dateEcheance:  { type: Date, required: true },
          montant:       { type: Number, required: true, min: 0 },
          // Le statut n'est PAS stocké : il se calcule (voir
          // services/miseADisposition.statutEcheance). Seul le fait du
          // règlement l'est, parce que lui seul est un événement.
          regleeLe:      { type: Date, default: null },
          regleePar:     { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
          moyenPaiement: { type: String, default: null },
        }],
        default: [],
      },
    },
  },

  // ── Champs spécifiques : ACTIVITE (Quad, Surf, Montgolfière, Jetski, Jet
  // privé, Bateau...) ────────────────────────────────────────
  activite: {
    date:         { type: Date },
    // Calculé côté serveur (date + Activity.durationMinutes ou
    // essaiDurationMinutes selon `essai`), jamais depuis le client — même
    // principe que chauffeur.dateFin pour la détection de conflit.
    dateFin:      { type: Date },
    participants: { type: Number, default: 1 },
    // true = créneau d'essai/découverte (voir Activity.essaiDisponible),
    // false = session complète — distingue le tarif et la durée appliqués.
    essai:        { type: Boolean, default: false },
    notes:        { type: String },
    // Le client a accepté que la sortie soit soumise à la météo (activités
    // Activity.weatherDependent / WEATHER_DEPENDENT_TYPES) — exigé à la création.
    weatherAcknowledged: { type: Boolean, default: false },
    // Le client a confirmé que chaque participant a l'âge minimum de
    // l'activité (Activity.ageMin > 0) — exigé à la création (2026-12-12).
    ageConfirme: { type: Boolean, default: false },

    // ── Report de séance (outil de palier, 2026-09-26) ────────────────────
    //
    // Une sortie annulée pour météo ne rapporte rien : le client est
    // remboursé, le partenaire a mobilisé son matériel et son équipe pour
    // rien. Une sortie REPORTÉE se facture. C'est le partenaire qui propose
    // une nouvelle date, le client qui accepte ou refuse — jamais un
    // déplacement unilatéral, qui reviendrait à confisquer le paiement.
    //
    // Pas de source météo automatique : aucune n'existe dans le produit, et
    // en inventer une déciderait à la place du partenaire, qui est sur place.
    // Le motif est déclaratif.
    report: {
      nouvelleDate: { type: Date, default: null },
      motif:        { type: String, enum: ["meteo", "materiel", "effectif", "autre", null], default: null },
      note:         { type: String, trim: true, maxlength: 500, default: null },
      proposeLe:    { type: Date, default: null },
      proposePar:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      accepteLe:    { type: Date, default: null },
      refuseLe:     { type: Date, default: null },
      // Date d'origine, conservée après acceptation : sans elle, plus personne
      // ne sait qu'il y a eu report, ni depuis quand.
      dateInitiale: { type: Date, default: null },
    },

    // ── Billet à QR code (outil de palier, 2026-09-27) ───────────────────
    //
    // Fin des listes papier. Un litige de présence — « j'étais là », « non » —
    // se tranche aujourd'hui parole contre parole, et le partenaire perd des
    // deux côtés : il rembourse une place qu'il a tenue libre, ou il garde un
    // client mécontent.
    //
    // Le jeton est ALÉATOIRE et stocké, pas une signature de la référence :
    // une référence signée reste valable pour toujours, un jeton se remplace.
    // Réémettre un billet révoque le précédent.
    billet: {
      jeton:     { type: String, default: null },
      emisLe:    { type: Date, default: null },
      // Le scan est unique par construction : c'est lui qui attrape la photo
      // d'un QR code passée à un ami.
      scanneLe:  { type: Date, default: null },
      scannePar: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      // Présentations refusées après le premier scan — ce que le partenaire
      // veut voir quand il conteste une entrée.
      refus:     { type: Number, default: 0 },
    },
  },

  // ── Commande de pièce détachée (type "piece") ─────────────
  // Montants recalculés côté serveur (jamais depuis le client) : prix unitaire
  // figé à la commande, frais d'importation de l'annonce, livraison calculée
  // par services/partShipping.js. Étapes : pending (vendeur à confirmer) →
  // confirmed → preparing (préparation / commande fournisseur) → in_progress
  // (expédiée) → waiting_client_validation (livrée) → completed (réception
  // confirmée par le client, voir validateTransaction).
  piece: {
    quantity:       { type: Number, min: 1, default: 1 },
    unitPrice:   { type: Number, default: 0 },
    // Prix saisi par le vendeur et sa devise (380 DH) — pour afficher au client
    // le montant exact de l'annonce, pas une conversion arrondie.
    unitPriceEntered: { type: Number, default: null },
    currency:       { type: String, default: null },
    saleMode:       { type: String, enum: ["direct", "import", null], default: null },
    // Vente transfrontalière (exploitant, 2026-10-27) : pièce importée à la
    // commande OU livrée hors du pays du vendeur. Figé à la création — il fixe
    // la clé de commission `piece_import` (7 %) au lieu de `piece` (5 %), y
    // compris aux recalculs du règlement.
    international:  { type: Boolean, default: false },
    importFees:  { type: Number, default: 0 },
    depositPercent: { type: Number, default: 0 },
    deposit:     { type: Number, default: 0 },
    depositReceivedAt: { type: Date, default: null },
    delivery: {
      address:      { type: String, default: null },
      ville:        { type: String, default: null },
      country:      { type: String, default: null },
      lat:          { type: Number, default: null },
      lng:          { type: Number, default: null },
      instructions: { type: String, default: null },
      fee:       { type: Number, default: 0 },
      distanceKm:   { type: Number, default: null },
      daysMin:      { type: Number, default: null },
      daysMax:      { type: Number, default: null },
    },
    tracking: {
      carrier:        { type: String, default: null },
      trackingNumber: { type: String, default: null },
      shippedAt:      { type: Date, default: null },
      deliveredAt:    { type: Date, default: null },
    },
    // Stock réservé à la création (voir services/partStock.js) ; les deux
    // drapeaux suivants rendent restitution et comptage de vente idempotents.
    stockReserved: { type: Boolean, default: false },
    stockRestored: { type: Boolean, default: false },
    saleCounted:   { type: Boolean, default: false },
  },

  // ── Financier (USD — voir server/scripts/migrate-vehicle-booking-to-usd.mjs
  // pour la migration des réservations créées avant ce changement de pivot,
  // toutes implicitement en FCFA/XOF) ───────────────────────
  montantBase:    { type: Number, default: 0 },
  montantOptions: { type: Number, default: 0 },
  // Conditions Incoterms® 2020 convenues — commandes Parts transfrontalières
  // (2026-10-28) ; même schéma que IETransaction.conditionsIncoterm.
  conditionsIncoterm: { type: conditionsIncotermSchema, default: null },
  // Part de montantOptions fournie par VIT AUTO (PricingConfig.
  // rentalOptionsFournisseur) — la seule soumise à commission.
  montantOptionsVitAuto: { type: Number, default: 0 },
  // Règle d'assiette figée à la création. null = réservation antérieure au
  // 2026-10-27 : commission sur le montant total, jamais recalculée
  // autrement. "prestation-2026-10-27" : prestation + options VIT AUTO −
  // remise fidélité, hors livraison et options du partenaire.
  assietteRegle:  { type: String, default: null },
  montantTotal:   { type: Number, default: 0 },
  devise:         { type: String, default: "USD" },
  // Fidélité (voir bookingController.js — createBooking/awardLoyaltyPoints) —
  // déjà déduit de montantTotal au moment de la création, conservé ici pour
  // traçabilité (reçu, historique client) plutôt que recalculé après coup.
  loyaltyPointsRedeemed: { type: Number, default: 0 },
  loyaltyDiscount:       { type: Number, default: 0 }, // USD
  // Garantit que les points utilisés ne sont recrédités qu'UNE fois, quel que
  // soit le chemin (rejet à la validation admin, annulation admin/partenaire) —
  // voir updateBookingStatus/adminValidateBooking.
  loyaltyRolledBack:     { type: Boolean, default: false },

  // ── Commission & Frais plateforme ─────────────────────────
  // Taux résolus dynamiquement par pricingEngine.resolveCommissionRate() (voir
  // server/services/pricingEngine.js) — PricingConfig est la source de vérité,
  // pas ces defaults (utilisés seulement si jamais recalculés).
  commissionRate:   { type: Number, default: 0 },      // ex: 0.15
  // Taux CONSERVÉ (2026-10-30) : fixé à la création, réutilisé au règlement —
  // une nouvelle grille ne touche jamais une réservation déjà créée. Absent sur
  // les réservations antérieures, qui gardent l'ancien recalcul.
  commissionFigee:  { type: Boolean, default: false },
  grilleVersion:    { type: Number, default: null },  // version de la grille à la création
  commissionAmount: { type: Number, default: 0 },      // montantBase * commissionRate
  fraisService:     { type: Number, default: 0 },      // frais de service client, dans la devise de la réservation (ex-serviceFeeFCFA, renommé le 05/12) — pricingEngine.computeServiceFee()
  cautionAmount:    { type: Number, default: 0 },      // caution / dépôt de garantie
  partnerPayout:    { type: Number, default: 0 },      // net versé au partenaire

  // ── Vérification client ───────────────────────────────────
  clientVerification: {
    idType:     { type: String, enum: ["cni", "passport", "permis", null], default: null },
    idNumber:   { type: String, default: null },
    isVerified: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
  },

  // ── Instantané KYC complet (copié au moment de la réservation) ────────────
  // ── Fuite corrigée (Booking Engine — Éligibilité, 2026-09) ────────────────
  // Bug réel trouvé en audit : ce snapshot est un champ RACINE de Booking (pas
  // du User populé) — la restriction déjà appliquée à `client` (populate avec
  // projection limitée selon le rôle, voir getBookingDetail/getPartnerBookings)
  // ne le couvrait donc jamais. `select:false` sur les champs images/OCR bruts
  // ci-dessous les exclut désormais de TOUTE requête (y compris .lean(), y
  // compris pour l'admin — son écran de revue KYC lit toujours les données
  // fraîches depuis User.identity/kycOcrData via kycController.js, jamais ce
  // snapshot figé). Les champs texte non biométriques (idType/idNumber/
  // licenceNumber/expiry/catégories/kycStatus/kycScore) restent nécessaires
  // au partenaire pour l'exécution de la location (contrat, vérification à la
  // remise) et ne sont pas concernés.
  clientKycSnapshot: {
    idType:            { type: String, default: null },
    idNumber:          { type: String, default: null },
    frontImage:        { type: String, default: null, select: false },
    backImage:         { type: String, default: null, select: false },
    selfie:            { type: String, default: null, select: false },
    licenseFrontImage: { type: String, default: null, select: false },
    licenseBackImage:  { type: String, default: null, select: false },
    licenseNumber:     { type: String, default: null },
    licenseExpiry:     { type: Date,   default: null },
    licenseCategories: { type: String, default: null },
    ocrData:           { type: mongoose.Schema.Types.Mixed, default: null, select: false },
    faceMatchScore:    { type: Number, default: null, select: false },
    kycStatus:         { type: String, default: null },
    kycScore:          { type: Number, default: null },
    snapshotAt:        { type: Date,   default: null },
  },

  // ── Vérification KYC manuelle par le partenaire (en présentiel) ──────────
  partnerKycVerification: {
    status:     { type: String, enum: ["non_verifie", "verifie", "rejete"], default: "non_verifie" },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    verifiedAt: { type: Date,   default: null },
    note:       { type: String, default: null },
  },

  // ── Contrat digital ───────────────────────────────────────
  contract: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Contract",
    default: null,
  },

  // ── Paiement ──────────────────────────────────────────────
  payment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Payment",
    default: null,
  },
  // isPaid = INTÉGRALEMENT réglé (reste à payer nul). Un acompte réglé seul
  // ne le passe pas à true : voir acompteRegleLe et services/payment/reglement.js,
  // qui calcule le reste à payer depuis les paiements confirmés (jamais saisi).
  isPaid: { type: Boolean, default: false },
  paidAt: { type: Date, default: null },
  acompteRegleLe: { type: Date, default: null },

  // ── Modalités de paiement figées (paiement, lots 1–2, 2026-11-28) ─────────
  // Choisies par le partenaire dans les bornes fixées par VIT AUTO
  // (PricingConfig.modalitesPaiement), recopiées ici à la création et jamais
  // recalculées : ce sont les conditions présentées au client et acceptées par
  // lui. Absentes (réservations antérieures) = paiement intégral.
  modalitesPaiement: {
    mode:             { type: String, enum: ["integral", "acompte", null], default: null },
    acomptePct:       { type: Number, default: null },
    acompteMontant:   { type: Number, default: null },     // USD, comme montantTotal
    echeanceSolde:    { type: String, enum: ["avant_debut", "au_debut", "a_la_fin", null], default: null },
    joursAvantDebut:  { type: Number, default: null },
    conditionsParticulieres: { type: String, default: null, maxlength: 500 },
    source:           { type: String, enum: ["defaut", "partenaire", "annonce", null], default: null },
    figeLe:           { type: Date, default: null },
    // Politique d'annulation (lot 8) : modèle choisi par le partenaire parmi
    // ceux définis par VIT AUTO (PricingConfig.politiquesAnnulation), copié en
    // entier — une modification ultérieure du modèle ne touche pas cette réservation.
    politiqueAnnulation: { type: mongoose.Schema.Types.Mixed, default: null },
  },

  // ── Remboursement proposé à l'annulation (lot 8, 2026-11-28) ─────────────
  // L'annulation CALCULE un montant remboursable depuis les conditions figées
  // ci-dessus ; elle ne rembourse jamais d'elle-même. L'exécution passe par
  // refundService après décision (aDecider = aucune règle applicable).
  remboursementPropose: {
    montant:      { type: Number, default: null },  // USD
    regle:        { type: Number, default: null },  // montant réglé à l'annulation (USD)
    pct:          { type: Number, default: null },
    cas:          { type: String, default: null },  // client | partenaire | vitauto | indisponibilite | prestation_commencee | solde_impaye
    explication:  { type: String, default: null, maxlength: 500 },
    aDecider:     { type: Boolean, default: false },
    calculeLe:    { type: Date, default: null },
    executeLe:    { type: Date, default: null },
    // Décision de l'équipe (lot 7, 2026-11-28) : remboursement exécuté, ou
    // classement sans remboursement avec motif. Qui, quoi, combien.
    // montantExecute cumule aussi une exécution interrompue (échec chez le
    // prestataire sur un des paiements) pour ne jamais rembourser deux fois.
    decision:       { type: String, enum: ["rembourse", "aucun", null], default: null },
    montantExecute: { type: Number, default: null },  // USD
    motifDecision:  { type: String, default: null, maxlength: 500 },
    decidePar:      { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },

  // ── Leasing ───────────────────────────────────────────────
  leasing: {
    // Le type "leasing" de Booking couvre à la fois une demande de Leasing
    // (LOA) et de Crédit classique (Vehicle.leasing / Vehicle.credit) — même
    // machine à états et mêmes champs financiers, seul le produit choisi par
    // le client diffère (voir Vehicle.credit, ajouté en parallèle du leasing).
    financingType: { type: String, enum: ["leasing", "credit"], default: "leasing" },
    apportInitial: { type: Number, default: 0 },
    mensualite:    { type: Number, default: 0 },
    duree:         { type: Number, default: 36 },
    tauxInteret:   { type: Number, default: 8 },
    totalLeasing:  { type: Number, default: 0 },
    // Fiche complète (2026-12-13) : conditions de l'offre figées à la demande
    // (TOUJOURS celles de l'annonce, jamais celles envoyées par le client).
    organisme:     { type: String, default: null },
    fraisDossier:  { type: Number, default: null },
    optionAchat:   { type: Number, default: null },
    kmAnnuel:      { type: Number, default: null },
    prixKmSup:     { type: Number, default: null },
    // Situation DÉCLARÉE par le client — aucun document stocké chez VIT AUTO,
    // l'organisme financeur demande les pièces.
    situation: {
      profession:      { type: String, default: null },
      revenusMensuels: { type: Number, default: null },   // devise de la demande
      anciennete:      { type: String, enum: ["moins_1_an", "1_3_ans", "plus_3_ans", null], default: null },
    },

    // ── Décision sur le financement (2026-12-13 : le VENDEUR statue, avec son
    // organisme ; l'admin garde la vue et peut intervenir — voir
    // bookingController.setFinancingDecision) ─────────────────────────────
    decision:     { type: String, enum: ["en_etude", "accepte", "refuse"], default: "en_etude" },
    decisionNote: { type: String, default: null },
    decisionAt:   { type: Date,   default: null },
    decisionBy:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },

  // ── Transaction finale (saisie partenaire) ───────────────
  transaction: {
    finalAmount:    { type: Number, default: null },
    paymentMethod:  { type: String, default: null },   // cash | card | orange_money | wave | mtn | moov
    comment:        { type: String, default: null },
    recordedAt:     { type: Date,   default: null },
    recordedBy:     { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // ── Mode de financement réellement conclu (essai/vente uniquement) ──────
    // Distinct de paymentMethod (le rail de paiement de l'apport initial) :
    // décrit COMMENT l'achat a été financé, négocié sur place lors de la
    // conclusion de la transaction — peut différer des conditions leasing/
    // crédit publiées sur l'annonce (voir Vehicle.leasing / Vehicle.credit).
    financing: {
      type:          { type: String, enum: ["comptant", "leasing", "credit"], default: "comptant" },
      apportInitial: { type: Number, default: 0 },
      mensualite:    { type: Number, default: 0 },
      duree:         { type: Number, default: 0 },
      tauxInteret:   { type: Number, default: 0 },
    },
  },

  // ── Validation client ──────────────────────────────────────
  clientValidation: {
    validatedAt:   { type: Date,   default: null },
    disputedAt:    { type: Date,   default: null },
    disputeReason: { type: String, default: null },
  },

  // ── Commission calculée sur transaction ───────────────────
  // (commissionRate et commissionAmount déjà présents, mise à jour au moment du completed)
  invoiced:   { type: Boolean, default: false },   // inclus dans une facture mensuelle
  invoice:    { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", default: null },

  // ── Avis post-commande ────────────────────────────────────
  // review : avis du client sur le véhicule/chauffeur (historique, inchangé —
  // reste la source de `hasReview` côté frontend).
  review: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Review",
    default: null,
  },
  // Avis bidirectionnels (Booking Engine Phase 5) — orthogonaux à `review`,
  // permettent de savoir en O(1) ce qui a déjà été soumis pour cette
  // réservation sans requêter la collection Review.
  partnerReviewByClient: { type: mongoose.Schema.Types.ObjectId, ref: "Review", default: null },
  platformReviewByClient:{ type: mongoose.Schema.Types.ObjectId, ref: "Review", default: null },
  clientReviewByPartner: { type: mongoose.Schema.Types.ObjectId, ref: "Review", default: null },

  // ── Annulation ────────────────────────────────────────────
  cancelledAt:  { type: Date, default: null },
  cancelReason: { type: String, default: null }, // motif libre, facultatif
  // Motif catégorisé obligatoire (voir constants/bookingCancelReasons.js) —
  // liste différente selon qui annule (CLIENT_CANCEL_REASONS / PARTNER_CANCEL_REASONS),
  // validée par le contrôleur (pas d'enum Mongoose unique ici, les deux listes
  // se chevauchent partiellement mais restent sémantiquement distinctes).
  cancelReasonCode: { type: String, default: null },
  cancelledBy: { type: String, enum: ["client", "partenaire", "admin", "system", null], default: null },

  // ── État des lieux photo, au départ et au retour (2026-09-26) ─────────
  //
  // `cautionClaim` ci-dessous permet au partenaire de retenir sur la caution,
  // mais SANS AUCUNE PREUVE attachée : le client n'a rien à opposer, le
  // partenaire rien à produire, et l'administration arbitre un litige sur
  // parole contre parole. La caution est le premier motif de friction du
  // secteur location.
  //
  // Deux relevés horodatés, chacun avec ses photos, son kilométrage et son
  // niveau de carburant. Ils ne bloquent rien — une location peut se dérouler
  // sans — mais ils rendent une retenue défendable, et une contestation aussi.
  //
  // Outil du palier Business (`etatDesLieux`).
  etatDesLieux: {
    depart: {
      photos:      { type: [String], default: [] },
      kilometrage: { type: Number, min: 0, default: null },
      carburant:   { type: Number, min: 0, max: 100, default: null }, // en %
      notes:       { type: String, trim: true, maxlength: 1000, default: null },
      faitLe:      { type: Date, default: null },
      parQui:      { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    },
    retour: {
      photos:      { type: [String], default: [] },
      kilometrage: { type: Number, min: 0, default: null },
      carburant:   { type: Number, min: 0, max: 100, default: null },
      notes:       { type: String, trim: true, maxlength: 1000, default: null },
      faitLe:      { type: Date, default: null },
      parQui:      { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    },
  },

  // ── Caution (dépôt de garantie) : traitement au retour ────────────────
  // cautionAmount (ci-dessus) n'était qu'un montant à percevoir, affiché mais
  // jamais réellement traité : le contrat promet "tout dommage sera prélevé
  // sur la caution" mais rien ne permettait au partenaire de retenir/restituer
  // quoi que ce soit après la location. Bug réel trouvé en audit.
  cautionClaim: {
    amountClaimed: { type: Number, default: null }, // 0 = caution intégralement restituée
    reason:        { type: String, default: null }, // obligatoire si amountClaimed > 0
    claimedAt:     { type: Date,   default: null },
    claimedBy:     { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },

  // ── Résolution de litige (Admin) ──────────────────────────
  disputeResolution: {
    resolution:   { type: String, enum: ["completed", "cancelled", "compensated", null], default: null },
    note:         { type: String, default: null },
    resolvedBy:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt:   { type: Date,   default: null },
    refundClient: { type: Boolean, default: false },
  },

  // ── Réponse du partenaire à un litige (Bug réel corrigé, audit) ───────────
  // Un partenaire notifié d'un litige (voir validateTransaction) n'avait
  // strictement aucun moyen d'apporter des éléments avant que l'admin ne
  // tranche (resolveDispute) — simple spectateur passif, renvoyé vers
  // "contactez le support" hors plateforme.
  partnerDisputeResponse: {
    message:     { type: String, default: null },
    respondedAt: { type: Date,   default: null },
  },

  // Rappel automatique avant prise en charge (voir server/utils/bookingReminders.js)
  // — n'existait pas du tout jusqu'ici, aucun rappel envoyé au client avant le
  // début de sa location. `null` tant qu'aucun rappel n'a été envoyé ; posé une
  // fois envoyé pour ne jamais relancer deux fois la même réservation.
  pickupReminderSentAt: { type: Date, default: null },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

bookingSchema.index({ client: 1 });
bookingSchema.index({ vehicle: 1 });
bookingSchema.index({ driver: 1 });
bookingSchema.index({ activity: 1 });
bookingSchema.index({ part: 1 });
bookingSchema.index({ status: 1 });
bookingSchema.index({ type: 1 });
bookingSchema.index({ createdAt: -1 });
// Index pour la vérification de chevauchement de dates
// Le scan d'un billet cherche par jeton et rien d'autre : sans index, chaque
// entrée de groupe balaierait la collection entière.
bookingSchema.index({ "activite.billet.jeton": 1 }, { sparse: true });
bookingSchema.index({ "mission.jeton": 1 }, { sparse: true });
bookingSchema.index({ vehicle: 1, status: 1, "location.startDate": 1, "location.endDate": 1 });
bookingSchema.index({ driver: 1, status: 1, "chauffeur.date": 1, "chauffeur.dateFin": 1 });
bookingSchema.index({ vehicle: 1, status: 1, "essai.preferredDate": 1, "essai.dateFin": 1 });
bookingSchema.index({ activity: 1, status: 1, "activite.date": 1, "activite.dateFin": 1 });

bookingSchema.pre("save", function () {
  this.updatedAt = new Date();
});

const Booking = mongoose.models.Booking || mongoose.model("Booking", bookingSchema);
export default Booking;
