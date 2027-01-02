import mongoose from "mongoose";
import { CHAMPS_MISE_EN_AVANT } from "../constants/miseEnAvant.js";
import { cacheClear } from "../utils/catalogCache.js";
import { LICENSE_CATEGORIES } from "../constants/licenseCategories.js";

const driverSchema = new mongoose.Schema({
  // ── Propriétaire du profil (partenaire) ───────────────────
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  // ── Identité du chauffeur ─────────────────────────────────
  firstName:   { type: String, required: true, trim: true },
  lastName:    { type: String, required: true, trim: true },
  phone:       { type: String, trim: true },
  profilePhoto:{ type: String, default: null },
  // CV (PDF ou image, voir driverController.js) — obligatoire seulement pour un
  // chauffeur proposé au mois ou à l'embauche (24/12/2026, voir cvRequis) —
  // consultable par l'employeur potentiel avant une proposition d'embauche
  // CDD/CDI (voir DriverEmployment.js), distinct des documents KYC (identité/
  // permis) qui restent, eux, privés côté User.
  cv:          { type: String, default: null },
  // Chauffeur proposé aussi à l'embauche (CDD/CDI) — exploitant, 24/12/2026.
  // Avec un tarif au mois ou une mise à disposition, c'est ce qui rend le CV
  // obligatoire (constants/documentsPartenaire.js cvRequis) et ce qui ouvre
  // la demande d'embauche sur la fiche publique.
  proposeEmploi: { type: Boolean, default: false },

  // ── Titre de l'annonce ────────────────────────────────────
  title:       { type: String, required: true, trim: true },
  // Annonce de DÉMONSTRATION (exploitant, 2026-11-29) : illustre un service
  // dans un pays qui n'a pas encore d'annonce réelle. Badge « Démonstration »,
  // jamais réservable, jamais comptée (statistiques, pays couverts, vitrines),
  // et masquée dès qu'une annonce réelle du même service existe dans ce pays.
  // Voir services/demo/annoncesDemo.js.
  demo:        { type: Boolean, default: false, index: true },
  description: { type: String, trim: true },

  // ── Tarification (dans `prixDevise` depuis le 2026-12-03, USD avant — voir
  // server/scripts/migrate-vehicle-booking-to-usd.mjs pour la migration des
  // profils créés avant ce champ, implicitement en FCFA/XOF) ────────────────
  // Le chauffeur fixe librement SES tarifs, mais au moins un est exigé à la
  // publication depuis le 2026-11-30 (un profil sans prix n'était réservable
  // sous aucune formule) — voir driverController.tarifManquant.
  //
  // Devise D'AFFICHAGE choisie par le partenaire/admin pour CE profil — même
  // principe que Vehicle.currency (voir son commentaire pour l'explication
  // complète) : `null` = pas de préférence, chaque visiteur voit le tarif
  // converti dans SA PROPRE devise détectée ; une valeur explicite fige
  // l'affichage dans cette devise pour tous les visiteurs. Bug réel corrigé
  // (audit) : ce champ existait déjà mais restait à "USD" par défaut sans
  // jamais être lu nulle part — aucun moyen pour un chauffeur de choisir sa
  // devise d'affichage, contrairement aux véhicules. Voir migration
  // "driver-currency-reset-2026-08-04" (server.js) pour la remise à null des
  // profils déjà en base (l'ancien défaut "USD" n'était jamais un choix réel).
  currency: { type: String, default: null },
  // Devise dans laquelle les tarifs sont ENREGISTRÉS (2026-12-03, lot 3b-1 —
  // « zéro conversion ») : celle du pays de la fiche (DH, €, FCFA…). Vide =
  // fiche d'avant la conversion, montants en USD. Voir utils/prixTarifs.js.
  prixDevise: { type: String, uppercase: true, trim: true, default: null },

  tarif:            { type: Number }, // par jour
  tarifDemiJournee: { type: Number }, // demi-journée
  tarifHeure:       { type: Number }, // à l'heure — pertinent surtout avec véhicule (vehiculePersonnel)
  tarifMois:        { type: Number }, // au mois (facultatif, 2026-09-16) — chauffeur à disposition 30 jours

  // Montant EXACT tel que tapé par le partenaire (dans `priceEntryCurrency`),
  // conservé à côté de tarif/tarifDemiJournee/tarifHeure (toujours en USD) —
  // même principe que Vehicle.pricePerDayEntered : sans ça, l'aller-retour de
  // conversion (saisie → USD arrondi → reconversion pour l'affichage) perd de
  // la précision (ex: 350 MAD saisis deviennent 349,99 MAD ré-affichés).
  tarifEntered:            { type: Number, default: null },
  tarifDemiJourneeEntered: { type: Number, default: null },
  tarifHeureEntered:       { type: Number, default: null },
  tarifMoisEntered:        { type: Number, default: null },
  priceEntryCurrency:      { type: String, default: null },

  // ── Disponibilité & zone ──────────────────────────────────
  disponibilite: {
    type: String,
    enum: ["Temps plein", "Weekends", "Soirées", "Sur demande", "En semaine"],
    required: true,
  },
  zone:        { type: String, required: true, trim: true },

  // ── Zones tarifaires (outil de palier, 2026-09-26) ───────────────────────
  //
  // Le chauffeur avait QUATRE tarifs (heure, demi-journée, journée, mois) et
  // UNE zone, en texte libre. Un transfert aéroport était donc facturé comme
  // une course intra-ville : il refusait les longues distances ou les perdait.
  //
  // Un SUPPLÉMENT par zone, et non une grille de tarifs complète : quatre
  // unités de facturation multipliées par N zones donneraient 4N champs que
  // personne ne remplirait. Le supplément s'ajoute UNE fois par mission,
  // quelle que soit la durée — c'est le déplacement qui coûte, pas sa durée.
  zonesTarifaires: {
    type: [{
      _id:           false,
      nom:           { type: String, required: true, trim: true, maxlength: 60 },
      supplement: { type: Number, required: true, min: 0 }, // dans prixDevise (ex-…USD, renommé au lot 5b étape 3c)
    }],
    default: [],
  },
  // ── Transfert à prix fixe (2026-11-30) ───────────────────────────────────
  //
  // Aéroport ↔ centre-ville, gare, hôtel : le client veut un PRIX, pas un
  // tarif horaire dont il ne connaît pas la durée. Un forfait par trajet,
  // facturé une fois (2 pour un aller-retour), dans `prixDevise` comme les
  // autres tarifs, avec le montant tapé conservé à côté (prixEntered, dans
  // priceEntryCurrency). Ouvert à tous les paliers : c'est le produit d'appel.
  forfaitTransfert: {
    actif:       { type: Boolean, default: false },
    libelle:     { type: String, trim: true, maxlength: 80, default: null }, // « Aéroport Marrakech-Ménara ↔ Médina »
    prix:     { type: Number, min: 0, default: null }, // dans prixDevise (ex-…USD, renommé au lot 5b étape 3c)
    prixEntered: { type: Number, min: 0, default: null },
    dureeHeures: { type: Number, min: 0.5, max: 12, default: 2 },           // temps bloqué sur le planning
  },

  // ── Mise à disposition longue durée (outil de palier, 2026-09-27) ────────
  //
  // Le tarif au mois existait depuis le 2026-09-16, mais s'engager douze mois
  // coûtait exactement douze fois un mois et se payait d'un bloc : aucune
  // entreprise ne signe à ces conditions, et le chauffeur n'avait aucun moyen
  // de transformer des missions ponctuelles en revenu récurrent.
  //
  // L'offre ne peut être ACTIVÉE qu'avec le palier qui l'ouvre
  // (`miseADisposition`) ; une fois posée, elle vit sa vie, et les contrats
  // déjà signés restent gérables quoi qu'il arrive ensuite à l'abonnement.
  miseADisposition: {
    active:       { type: Boolean, default: false },
    // Durée minimale d'engagement, en mois. En dessous, le client réserve au
    // mois comme avant, sans contrat ni échéancier.
    dureeMinMois: { type: Number, min: 1, max: 24, default: 3 },
    dureeMaxMois: { type: Number, min: 1, max: 36, default: 12 },
    // Remise par palier d'engagement — « à partir de 6 mois, −10 % ». Le plus
    // long palier atteint l'emporte (voir services/miseADisposition.js).
    paliers: {
      type: [{
        _id:            false,
        aPartirDeMois:  { type: Number, required: true, min: 1 },
        remisePourcent: { type: Number, required: true, min: 0, max: 100 },
      }],
      default: [],
    },
    // Ce que le chauffeur s'engage à fournir — affiché sur l'annonce, sans
    // effet sur le calcul : c'est l'argument commercial du contrat.
    conditions:   { type: String, trim: true, maxlength: 600, default: null },
  },

  // ── Fiche chauffeur complète (pôle Chauffeur, exploitant 2026-12-12) ─────
  //
  // Une « journée » sans nombre d'heures ne dit rien au client : chaque
  // chauffeur fixe le sien, 8 h par défaut, et le prix de l'heure au-delà.
  heuresParJournee:     { type: Number, min: 1, max: 24, default: 8 },
  tarifHeureSup:        { type: Number, min: 0, default: null },       // dans prixDevise
  tarifHeureSupEntered: { type: Number, min: 0, default: null },
  experienceAnnees:     { type: Number, min: 0, max: 60, default: null },
  permisExpiration:     { type: Date, default: null },
  // Fiche publiée depuis l'ancienne application (2026-12-16) : informations
  // à demander au partenaire avant validation — voir utils/ficheChauffeur.js.
  ficheACompleter: { type: [{ type: String, enum: ["horaires", "inclus"] }], default: [] },
  // Horaires réels (le libellé `disponibilite` reste pour la recherche).
  horaires: {
    jours: { type: [{ type: String, enum: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"] }], default: [] },
    debut: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: null },
    fin:   { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: null },
    nuit:  { type: Boolean, default: false },
  },
  // Villes couvertes, choisies dans la liste du pays (même orthographe que la
  // recherche du client) ; `zone` reste le résumé lisible.
  villesCouvertes: { type: [{ type: String, trim: true, maxlength: 60 }], default: [] },
  longueDistance:  { type: Boolean, default: false },
  // Véhicule du chauffeur (profil « avec véhicule ») — `typeVehicule` reste
  // la catégorie (Berline, SUV…).
  vehicule: {
    marque:       { type: String, trim: true, maxlength: 40, default: null },
    modele:       { type: String, trim: true, maxlength: 40, default: null },
    annee:        { type: Number, min: 1980, max: 2100, default: null },
    places:       { type: Number, min: 1, max: 60, default: null },  // passagers, chauffeur non compris
    bagages:      { type: Number, min: 0, max: 60, default: null },
    climatisation:{ type: Boolean, default: null },
  },
  // Pièces du véhicule et autorisation de transport : PRIVÉES (dossier
  // driverDocs, URL signée), visibles de l'administration seulement.
  vehiculeDocuments: {
    carteGrise:      { type: String, default: null },
    assurance:       { type: String, default: null },
    visiteTechnique: { type: String, default: null },
  },
  autorisationTransport: { type: String, default: null }, // agrément / licence de transport (professionnel)
  // Ce que comprend le prix — OBLIGATOIRE à préciser (exploitant 2026-12-12) :
  // null = non renseigné (fiches d'avant), true = inclus, false = en plus.
  inclus: {
    carburant: { type: Boolean, default: null },
    peage:     { type: Boolean, default: null },
    parking:   { type: Boolean, default: null },
  },
  attente: {
    gratuiteMinutes: { type: Number, min: 0, max: 240, default: null },
    prixHeure:       { type: Number, min: 0, default: null },           // dans prixDevise
  },
  options: { type: [{ type: String, enum: ["siege_enfant", "pancarte_accueil", "wifi", "eau", "accessibilite_pmr"] }], default: [] },

  // Visites de la fiche publique (lot F3b, 02/01/2027) — même règle que
  // Vehicle.vues : ni le propriétaire ni l'administrateur ne comptent.
  vues:        { type: Number, default: 0 },

  ville:       { type: String, trim: true },
  // Hérité du pays du partenaire propriétaire (jamais depuis le body) — même
  // usage que Vehicle.country pour le filtrage international du catalogue.
  country:     { type: String, uppercase: true, trim: true, default: null },

  // ── Entreprise du partenaire (facultatif) — même principe que Vehicle.business :
  // simple étiquette d'organisation, jamais source de vérité de ville/pays.
  business: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PartnerBusiness",
    default: null,
  },

  // ── Expérience & compétences ──────────────────────────────
  experience:     { type: String, required: true }, // ex: "5 ans"
  langues:        { type: [String], default: ["Français"] },
  // Un chauffeur détient couramment plusieurs catégories à la fois (ex: B+D
  // pour VTC ET transport en commun) — tableau plutôt qu'une seule valeur.
  // Bug réel corrigé (audit) : le sélecteur ne proposait avant que 5 valeurs
  // ("B","C","D","E","B+C", "E" seul n'étant même pas une catégorie réelle),
  // ne couvrant ni la gamme complète (AM/A1/A2/A/B1/BE/C1/C1E/CE/D1/D1E/DE)
  // ni la possibilité d'en cumuler plusieurs. Voir constants/licenseCategories.js
  // pour la liste de référence (dupliquée côté src/) et
  // utils/runOnceMigration.js pour la conversion des anciennes valeurs texte
  // ("B", "B+C"...) déjà en base.
  permisCategorie: {
    type: [{ type: String, enum: LICENSE_CATEGORIES }],
    default: ["B"],
  },
  // Avec véhicule (true) : le chauffeur propose aussi son propre véhicule —
  // exige alors des photos du véhicule (`images`) en plus de `profilePhoto`.
  // Sans véhicule (false) : seule `profilePhoto` est exigée, `images` reste vide
  // (rien à photographier — le chauffeur conduit le véhicule du client).
  vehiculePersonnel: { type: Boolean, default: false },
  typeVehicule:   { type: String },                  // si véhicule perso

  // ── Médias ────────────────────────────────────────────────
  // Photos du véhicule uniquement si vehiculePersonnel=true (voir driverController.js
  // pour la validation). profilePhoto (photo du conducteur) est distincte et toujours
  // exigée, que le chauffeur ait un véhicule ou non.
  images: { type: [String], default: [] },

  // ── Statistiques ──────────────────────────────────────────
  noteMoyenne:  { type: Number, default: 0, min: 0, max: 5 },
  nombreAvis:   { type: Number, default: 0 },
  missionsTotal:{ type: Number, default: 0 },

  // ── Congés / indisponibilité bloquée manuellement ─────────────────────────
  // `disponibilite` (ci-dessus) est un simple libellé fixé une fois à la
  // création ("Temps plein"/"Weekends"...) — le partenaire n'avait jusqu'ici
  // aucun moyen de bloquer proactivement des dates précises (congés, arrêt
  // maladie) : seul l'historique des réservations existantes était visible
  // (calendrier en lecture seule). Manque réel trouvé en audit.
  blackoutDates: {
    type: [{
      start:  { type: Date, required: true },
      end:    { type: Date, required: true },
      reason: { type: String, default: "" },
    }],
    default: [],
  },

  // ── Documents chauffeur (restructuration 2026-09) ──────────
  // Remplace l'ancien mur bloquant (missingDriverDocs exigeait un
  // User.identity/driverLicenseOcr déjà VÉRIFIÉ par un admin via /kyc avant
  // même de pouvoir créer le profil — allers-retours réels documentés dans
  // VendorSubmit.jsx). Le chauffeur joint désormais sa pièce d'identité et son
  // permis directement à LA CRÉATION de son profil (comme un client joint son
  // document à une réservation) : aucun OCR, aucune revue manuelle bloquante —
  // le profil part en modération standard (`status: "pending"`, voir plus
  // bas), l'admin voit ces documents au moment d'approuver la fiche publique.
  identityDocument: {
    type:       { type: String, enum: ["cni", "passport", "permis", "carte_sejour", null], default: null },
    frontImage: { type: String, default: null },
    backImage:  { type: String, default: null },
  },
  licenseDocument: {
    frontImage: { type: String, default: null },
    backImage:  { type: String, default: null },
  },

  // ── Modération ────────────────────────────────────────────
  // "archived" : profil retiré du catalogue public sans le supprimer — utilisé
  // quand le compte propriétaire est supprimé par un admin (voir
  // usersController.deleteUser), pour ne jamais laisser un profil chauffeur
  // "fantôme" (owner inexistant) visible publiquement. Distinct de "rejected"
  // (refus qualité/vétting), qui reste un jugement sur le profil lui-même.
  status: {
    type: String,
    enum: ["pending", "approved", "rejected", "archived"],
    default: "pending",
  },
  rejectionReason: { type: String, default: null },
  // Publication directe (exploitant, 2026-12-16) : une fiche paraît dès que le
  // dossier du partenaire est complet et que le contrôle automatique ne relève
  // aucun manque bloquant (services/validationPartenaire.js
  // publierFichesChauffeur). L'administrateur contrôle APRÈS coup :
  //  • publieAutoLe : date de la publication automatique (les nouvelles
  //    publications sont montrées en tête de l'onglet Chauffeurs) ;
  //  • retenuParAdmin : fiche remise en attente ou retirée par un
  //    administrateur — jamais republiée automatiquement.
  publieAutoLe:   { type: Date, default: null },
  retenuParAdmin: { type: Boolean, default: false },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Mise en avant (lot F3a, 01/01/2027) — voir constants/miseEnAvant.js.
driverSchema.add(CHAMPS_MISE_EN_AVANT);

driverSchema.index({ owner: 1 });
driverSchema.index({ status: 1 });
driverSchema.index({ zone: 1 });
driverSchema.index({ country: 1 });
// Couvre le filtre + tri du catalogue public (status:"approved", pays précis,
// trié par récence) — même logique que Vehicle.
driverSchema.index({ status: 1, country: 1, createdAt: -1 });

driverSchema.pre("save", function () {
  this.updatedAt = new Date();
});

// Le cache catalogue (utils/catalogCache.js, 30 s, par processus) n'était
// jamais invalidé : une annonce vendue ou archivée restait listée jusqu'à
// trente secondes, et son ouverture répondait « introuvable » (constaté par
// le parcours visiteur, 2026-09-15). Toute écriture sur ce modèle — quel que
// soit le chemin, y compris findByIdAndUpdate depuis les transactions — vide
// le cache ; il se reconstruit à la lecture suivante.
driverSchema.post(["save", "findOneAndUpdate", "updateOne", "updateMany", "deleteOne", "deleteMany", "findOneAndDelete", "insertMany"], function () { cacheClear(); });

const Driver = mongoose.models.Driver || mongoose.model("Driver", driverSchema);
export default Driver;
