import mongoose from "mongoose";
import { ACTIVITIES, ENTITY_TYPES, entityTypeToSellerType } from "../constants/partnerTaxonomy.js";

const userSchema = new mongoose.Schema({
  // Contrôle VIT AUTO (2026-11-29) : décidée par l'administration seulement
  // (jamais automatique), p. ex. pour impayé. Les annonces restent visibles,
  // les NOUVELLES réservations sont refusées avec un message clair.
  suspensionReservations: {
    active: { type: Boolean, default: false },
    motif:  { type: String, default: null, maxlength: 300 },
    le:     { type: Date, default: null },
    par:    { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  // Documents pro (2026-11-30) : identité légale du partenaire imprimée sur
  // SES contrats et SES factures. VIT AUTO fournit l'outil, n'est pas partie
  // au document. Mentions marocaines : ICE, IF, RC, patente (CGI art. 145).
  documentsPro: {
    raisonSociale:      { type: String, trim: true, maxlength: 120, default: null },
    formeJuridique:     { type: String, trim: true, maxlength: 40, default: null },
    adresse:            { type: String, trim: true, maxlength: 240, default: null },
    ville:              { type: String, trim: true, maxlength: 80, default: null },
    telephone:          { type: String, trim: true, maxlength: 30, default: null },
    email:              { type: String, trim: true, maxlength: 120, default: null },
    ice:                { type: String, trim: true, maxlength: 20, default: null },
    identifiantFiscal:  { type: String, trim: true, maxlength: 20, default: null },
    rc:                 { type: String, trim: true, maxlength: 40, default: null },
    patente:            { type: String, trim: true, maxlength: 20, default: null },
    tvaAssujetti:       { type: Boolean, default: false },
    tauxTva:            { type: Number, min: 0, max: 30, default: 20 },
    logo:               { type: String, default: null },  // URL ImageKit
    clausesContrat:     { type: String, trim: true, maxlength: 6000, default: null },
    mentionsFacture:    { type: String, trim: true, maxlength: 600, default: null },
    // Lot 2 : le contrat du partenaire, téléversé en PDF (palier Business).
    // Il devient les « conditions générales » annexées à la page de
    // conditions particulières que VIT AUTO remplit (parties, véhicule, dates,
    // prix). Dossier privé ImageKit, lu par URL signée.
    contratModele: {
      url:         { type: String, default: null },
      nom:         { type: String, trim: true, maxlength: 120, default: null },
      pages:       { type: Number, default: null },
      televerseLe: { type: Date, default: null },
    },
  },
  firstName:  { type: String, required: true, trim: true },
  lastName:   { type: String, required: true, trim: true },
  // Vérification d'âge à l'inscription (ajoutée 2026-07-16) — les comptes créés
  // avant cette date n'ont pas ce champ, ne jamais bloquer un compte existant
  // sur son absence.
  birthDate:  { type: Date, default: null },
  // Déclaration « J'ai 18 ans ou plus » à l'inscription (2026-12-14) : date
  // à laquelle elle a été faite. L'âge réel vient de la pièce d'identité.
  majeurDeclareLe: { type: Date, default: null },
  // Email et téléphone sont mutuellement optionnels (l'un ou l'autre suffit à
  // l'inscription — voir authController.js/register), mais l'unicité de chacun
  // reste appliquée dès qu'une valeur réelle est renseignée (index partiels
  // ci-dessous, qui ignorent les valeurs vides/absentes contrairement à un
  // simple `sparse`, qui indexerait quand même les `null` explicites).
  email:      { type: String, lowercase: true, trim: true, default: null },
  password:   { type: String, required: true },
  phone:      { type: String, trim: true, default: null },

  // Connexion Google (voir authController.js oauthGoogle) — un compte créé via
  // Google a un mot de passe aléatoire inutilisable dans `password` (le schéma
  // l'exige toujours) ; il peut le remplacer via "mot de passe oublié" s'il
  // veut aussi se connecter classiquement. Index unique déclaré plus bas en
  // partial index (voir pourquoi à côté de celui d'email/phone) — `sparse`
  // seul indexerait quand même les `null` explicites du `default: null` ici.
  googleId:     { type: String, default: null },
  // « Se connecter avec Apple » (app iOS, 2026-12-15) — identifiant stable
  // (`sub`) du jeton Apple ; même principe et même index que googleId.
  appleId:      { type: String, default: null },
  authProvider: { type: String, enum: ["local", "google", "apple"], default: "local" },

  role: {
    type: String,
    // "prestataire" (2026-10-07) : transitaire, commissionnaire en douane,
    // inspecteur de la zone Transit — inscrit UNIQUEMENT sur invitation de
    // l'admin (voir controllers/transitController.js), jamais par /register.
    enum: ["client", "partenaire", "chauffeur", "admin", "prestataire"],
    default: "client",
  },

  // ── Compte d'équipe rattaché à un partenaire (palier Business et au-delà) ──
  // `teamOf` porte l'identifiant du TITULAIRE. Un compte d'équipe reste un
  // compte à part entière — son propre mot de passe, son propre 2FA, ses
  // propres notifications ; seul l'accès aux ANNONCES et aux RÉSERVATIONS du
  // titulaire lui est délégué (voir middleware/team.js, monté uniquement sur
  // ces deux routeurs).
  //
  // La délégation n'est volontairement PAS globale : montée sur /api/auth ou
  // /api/users, elle aurait permis à un agent de changer le mot de passe de son
  // employeur. Le périmètre est donc défini par les routeurs où le middleware
  // est monté, jamais par ce champ seul.
  // ── Compte de test ───────────────────────────────────────────────────────
  // Marque un compte créé par un script de test ou un audit. Il reste
  // PLEINEMENT fonctionnel — connexion, publication, réservation — mais
  // n'apparaît sur aucune surface publique. Marquer plutôt que supprimer :
  // ces comptes resservent, et une suppression est irréversible.
  //
  // Complète la détection par domaine réservé (constants/testAccounts.js) : ce
  // drapeau couvre les comptes dont l'adresse ne suit aucune convention, comme
  // « t-partner-...@ex.com », qu'aucune règle automatique ne peut reconnaître
  // sans risquer d'emporter un compte légitime.
  isTestAccount: { type: Boolean, default: false },

  teamOf:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  teamRole: { type: String, enum: ["gestionnaire", "lecture"], default: null },

  // Permissions fines pour les comptes role="admin" — tableau VIDE = accès
  // complet (rétrocompatible : tous les admins existants avant l'ajout de ce
  // champ gardent un accès total, jamais de verrouillage rétroactif). Non
  // exhaustif : seules les routes ajoutées avec requireAdminScope() le
  // vérifient réellement (voir middleware/auth.js) — les routes admin
  // préexistantes restent en accès admin classique, sans rétrofit global.
  // Permissions fines d'un compte admin (voir middleware/auth.js
  // requireAdminScope et ADMIN_SCOPES ci-dessous).
  //   super_admin  → ADMIN GÉNÉRAL : accès total, seul habilité à créer,
  //                  promouvoir, scoper, désactiver ou supprimer un autre admin.
  //   autres       → accès assigné, strictement limité à son domaine.
  // Un tableau VIDE ne donne plus accès à rien (voir la migration
  // "admin-scope-explicit-super-admin" dans server.js, qui a rendu explicite
  // l'accès complet des comptes historiques) : les permissions d'un admin sont
  // désormais toujours attribuées explicitement.
  adminScope: {
    type: [String],
    enum: [
      "super_admin",     // Admin général — tout
      "finance",         // Factures, commissions, reversements, paiements, escrow, tarifs
      "kyc",             // Dossiers KYC et pièces d'identité
      "import_export",   // Transactions I/E, annonces export, logistique
      "support",         // Conversations, notifications, WhatsApp, signalements
      "moderation",      // Avis, signalements, contenu publié
      "users",           // Comptes clients/partenaires (rôles, activation, suppression)
      "bookings",        // Réservations : validation, litiges, statuts, export
      "catalogue",       // Annonces véhicules/chauffeurs/activités, publicités
      "partners",        // Onboarding, certification, vérification, CRM, PMS
      "transitaire",     // Transit & logistique : assignation des dossiers export, suivi d'expédition
      "lecture_seule",   // Consultation sans modification (constants/adminScopes.js LECTURE_SEULE_DOMAINES)
    ],
    default: [],
  },

  // Renseigné à la première publication d'annonce (voir VendorSubmit.jsx —
  // identity.typePubliant) : détermine le niveau de vérification exigé avant de
  // publier — KYC identité (léger) pour un particulier vs certification
  // entreprise (RCCM, IBAN, export...) pour un professionnel/une entreprise.
  // Voir vehicleController.js createVehicle.
  sellerType: {
    type: String,
    enum: ["particulier", "professionnel", "entreprise", null],
    default: null,
  },

  // Catégorie partenaire du nouveau modèle économique (Particulier/Professionnel/
  // Exportateur international/Entreprise) — surensemble de `sellerType`, gardé
  // distinct pour ne jamais perturber la logique de vérification KYC/certification
  // déjà branchée sur `sellerType` (vehicleController.js/driverController.js).
  // "exportateur" n'a pas d'équivalent dans l'ancien système (branché sur
  // ImporterPartnerProfile/isFounder, pas sur ce champ) ; les 3 autres valeurs
  // restent synchronisées avec `sellerType` (voir le hook pre("validate") plus bas).
  partnerCategory: {
    type: String,
    enum: ["particulier", "professionnel", "exportateur", "entreprise", "concessionnaire", null],
    default: null,
  },

  // ── Taxonomie partenaire canonique (voir server/constants/partnerTaxonomy.js) ──
  // Remplace progressivement sellerType/partnerCategory ci-dessus sans les
  // retirer : `entityType` devient la source de vérité pour la charge
  // documentaire requise (KYC seul vs documents d'entité), `partnerActivity`
  // pour l'activité choisie à l'inscription. Les anciens champs restent
  // dérivés automatiquement (voir hook pre("validate") plus bas) pour que tout
  // le code existant (vehicleController.js/driverController.js/VendorSubmit.jsx)
  // continue de fonctionner sans modification.
  partnerActivity: {
    type: String,
    enum: [...ACTIVITIES, null],
    default: null,
  },
  // Activités additionnelles ajoutées après l'inscription depuis le dashboard
  // partenaire (un compte n'est jamais limité à une seule activité à vie,
  // seulement à l'inscription).
  partnerActivities: {
    type: [String],
    enum: ACTIVITIES,
    default: [],
  },
  entityType: {
    type: String,
    enum: [...ENTITY_TYPES, null],
    default: null,
  },

  profilePhoto: { type: String, default: null },
  address:      { type: String, default: null },

  // ── Permis de conduire (client, saisie manuelle, page Profil) ────────────
  // Bug réel corrigé (audit) : updateMyProfile whitelistait déjà ces deux
  // clés, mais elles n'existaient pas au niveau racine du schéma — Mongoose
  // (strict par défaut) les ignorait silencieusement en $set, alors que le
  // front affichait "Profil mis à jour avec succès". Distinct de
  // driverLicenseOcr.licenseNumber (extrait par OCR lors du KYC, seul utilisé
  // pour valider une réservation) et de driver.licenseNumber (profil
  // chauffeur professionnel) : ce champ reste une saisie manuelle informative
  // côté client, jamais lue côté serveur pour bloquer une action.
  licenseNumber: { type: String, default: null },
  licenseExpiry: { type: Date,   default: null },

  // Pays de résidence/d'opération (code ISO-2, ex: "MA", "CI", "FR", "CN") —
  // sert au filtrage international du catalogue (véhicules/IE) et au drapeau
  // de reconnaissance admin. `null` = comptes créés avant cette fonctionnalité
  // ou pays non renseigné : traité comme "visible partout" (aucune restriction),
  // jamais comme un blocage rétroactif.
  country: { type: String, uppercase: true, trim: true, default: null },

  // ── Préférences de notifications (Profile.jsx → onglet Notifications) ──
  notif_emailReminders:       { type: Boolean, default: true },
  notif_smsReminders:         { type: Boolean, default: false },
  notif_promotionalEmails:    { type: Boolean, default: true },
  notif_bookingConfirmations: { type: Boolean, default: true },
  // Récapitulatif hebdomadaire des loueurs (utils/recapHebdoPartenaire.js) :
  // date du dernier envoi et total des vues relevé ce jour-là, pour mesurer
  // les vues de la semaine par différence. Déclaré : un champ non déclaré
  // serait perdu en silence.
  recapHebdo: {
    envoyeLe: { type: Date, default: null },
    vues:     { type: Number, default: null },
  },

  // ── Pièce d'identité ───────────────────────────────────────────
  identity: {
    type: {
      type: String,
      enum: ["cni", "passport", "permis", "carte_sejour", null],
      default: null,
    },
    number:     { type: String, default: null },
    expiryDate: { type: Date,   default: null },
    frontImage: { type: String, default: null },
    backImage:  { type: String, default: null },
    selfie:     { type: String, default: null },
    status: {
      type: String,
      enum: ["not_submitted", "pending", "verified", "rejected"],
      default: "not_submitted",
    },
    submittedAt:     { type: Date,   default: null },
    verifiedAt:      { type: Date,   default: null },
    rejectionReason: { type: String, default: null },
  },

  // ── KYC — Statut officiel ──────────────────────────────────────
  kycStatus: {
    type: String,
    enum: ["EN_ATTENTE", "VERIFIE", "REFUSE", "A_REVOIR_MANUELLEMENT"],
    default: "EN_ATTENTE",
  },

  // ── KYC — Données OCR extraites du document ────────────────────
  kycOcrData: {
    firstName:        { type: String, default: null },
    lastName:         { type: String, default: null },
    birthDate:        { type: Date,   default: null },
    gender:           { type: String, enum: ["M", "F", null], default: null },
    documentNumber:   { type: String, default: null }, // chiffré au repos (voir fieldEncryption.js)
    // Index déterministe (HMAC) pour la détection de doublon — documentNumber
    // étant chiffré avec un IV aléatoire, il n'est plus cherchable par égalité.
    documentNumberHash: { type: String, default: null, index: true },
    expiryDate:       { type: Date,   default: null },
    issuingCountry:   { type: String, default: null },
    documentType:     { type: String, default: null },
    rawOcrText:       { type: String, default: null }, // chiffré au repos (voir fieldEncryption.js)
    ocrConfidence:    { type: Number, default: 0 },
    isExpired:        { type: Boolean, default: false },
    processedAt:      { type: Date,   default: null },
    qualityScore:     { type: Number, default: 0 },
  },

  // ── KYC — Score de correspondance visage ──────────────────────
  kycFaceMatchScore: { type: Number, default: null },

  // ── KYC — Score et Badge ──────────────────────────────────────
  kycScore:        { type: Number, default: 0 },
  kycBadge:        {
    type: String,
    enum: ["CERTIFIÉ", "VÉRIFIÉ", "INSUFFISANT"],
    default: "INSUFFISANT",
  },
  kycSubmittedAt:  { type: Date,   default: null },
  kycDocumentHash: { type: String, default: null },

  // ── KYC — Note de révision admin ─────────────────────────────
  kycReviewNote:       { type: String, default: null },
  kycRejectionReason:  { type: String, default: null },

  // ── KYC — Journal d'audit ────────────────────────────────────
  kycAuditLog: [{
    action:      { type: String, required: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    note:        { type: String, default: null },
    timestamp:   { type: Date, default: Date.now },
  }],

  // ── Permis de conduire OCR (pour réservations location) ───────
  driverLicenseOcr: {
    licenseNumber:   { type: String, default: null },
    deliveredDate:   { type: Date,   default: null },
    expiryDate:      { type: Date,   default: null },
    categories:      { type: String, default: null },
    issuingCountry:  { type: String, default: null },
    isExpired:       { type: Boolean, default: false },
    rawOcrText:      { type: String, default: null },
    processedAt:     { type: Date,   default: null },
    frontImage:      { type: String, default: null },  // recto permis
    backImage:       { type: String, default: null },  // verso permis
  },

  // ── Informations pro (partenaire / chauffeur) ──────────────────
  business: {
    companyName:  { type: String, default: null },
    rccm:         { type: String, default: null },
    taxId:        { type: String, default: null },
    address:      { type: String, default: null },
    logo:         { type: String, default: null },
    // Présentation publique (page /partner/:id) — rédigée par le partenaire
    // lui-même depuis son profil (2026-09-14). Jamais de contact direct
    // dedans : la mise en relation passe par VIT AUTO (audit 2026-08).
    description:  { type: String, default: null, maxlength: 1500 },
    website:      { type: String, default: null, maxlength: 300 },
  },

  // ── Chauffeur : infos spécifiques ─────────────────────────────
  driver: {
    licenseNumber:   { type: String, default: null },
    licenseCategory: { type: String, default: null },
    licenseExpiry:   { type: Date,   default: null },
    licenseImage:    { type: String, default: null },
    yearsExperience: { type: Number, default: 0 },
    languages:       { type: [String], default: [] },
    isAvailable:     { type: Boolean, default: true },
  },

  defaultLocation: {
    address: { type: String, default: null },
    city:    { type: String, default: null },
    lat:     { type: Number, default: null },
    lng:     { type: Number, default: null },
  },

  // ── Vérification e-mail ────────────────────────────────────────
  emailVerified:            { type: Boolean, default: false },
  emailVerificationToken:   { type: String,  default: null },
  emailVerificationExpires: { type: Date,    default: null },
  // Code court (6 chiffres, hashé — même patron que phoneOtp) envoyé en plus
  // du lien ci-dessus : la confirmation par CODE, saisie directement dans le
  // parcours d'inscription (voir Register.jsx), est désormais obligatoire
  // avant de pouvoir continuer — contrairement au lien, qui restait ignorable
  // indéfiniment sans jamais bloquer la suite de l'inscription.
  emailVerificationCode:        { type: String, default: null },
  emailVerificationCodeExpires: { type: Date,   default: null },

  // ── Changement d'e-mail (self-service, page Profil) ──────────────
  // L'adresse en cours n'est jamais modifiée tant que la nouvelle n'est pas
  // confirmée via ce token (envoyé à la NOUVELLE adresse) — voir
  // requestEmailChange/confirmEmailChange.
  pendingEmail:        { type: String, default: null },
  pendingEmailToken:   { type: String, default: null },
  pendingEmailExpires: { type: Date,   default: null },

  // ── Vérification téléphone (OTP 6 chiffres) ───────────────────
  phoneVerified:   { type: Boolean, default: false },
  phoneOtp:        { type: String,  default: null },
  phoneOtpExpires: { type: Date,    default: null },

  // ── Réinitialisation mot de passe ────────────────────────────
  passwordResetToken:   { type: String, default: null },
  passwordResetExpires: { type: Date,   default: null },

  // Hash SHA-256 des refresh tokens actifs (jamais la valeur en clair — voir authController.js hashRefreshToken)
  refreshTokens: { type: [String], default: [] },

  // Tokens FCM des appareils natifs (iOS/Android via app Capacitor) — plusieurs
  // possibles par utilisateur (téléphone + tablette...). Voir PushChannel.js
  // (envoi effectif, no-op tant que FIREBASE_PROJECT_ID/FIREBASE_SERVICE_ACCOUNT_JSON ne sont pas configurés).
  pushTokens: { type: [String], default: [] },

  // Incrémenté à chaque changement/réinitialisation de mot de passe — permet à
  // authenticate() de rejeter immédiatement tout JWT d'accès émis AVANT ce
  // changement (jusqu'à 7 jours de validité sinon), par exemple un token volé
  // avant que le titulaire ne sécurise son compte.
  tokenVersion: { type: Number, default: 0 },

  importerProfile: {
    status: {
      type: String,
      enum: ["none", "pending", "verified", "rejected", "suspended"],
      default: "none",
    },
    badgeLevel: {
      type: String,
      enum: ["none", "silver", "gold", "platinum"],
      default: "none",
    },
    profileId: { type: mongoose.Schema.Types.ObjectId, ref: "ImporterPartnerProfile", default: null },
  },

  // ── Statut Founding Partner ─────────────────────────────────────────────────
  isFounder: { type: Boolean, default: false },

  // ── Adresse lisible de la vitrine partageable (/p/:slug) ───────────────────
  // Attribué à la DEMANDE, jamais en masse : un slug écrit dans la base est
  // une adresse publique que le partenaire peut avoir imprimée, et la faire
  // bouger ensuite casserait ses cartes de visite. Tant qu'il n'existe pas, la
  // vitrine reste atteignable par /partner/<id> — la page n'a jamais dépendu
  // du slug (décision de l'exploitant : la page publique reste ouverte à tous
  // les paliers, c'est le lien COURT qui s'achète).
  //
  // `sparse` est indispensable : sans lui, l'index unique refuserait le
  // deuxième compte sans slug — c'est-à-dire tous les clients du site.
  vitrineSlug: { type: String, trim: true, lowercase: true, unique: true, sparse: true },

  // ── Utilisateurs bloqués (contenu généré par les utilisateurs) ──────────────
  // Exigence App Store 1.2 : à côté du signalement, l'utilisateur doit pouvoir
  // BLOQUER un autre compte. Effet : plus aucun message échangé dans le chat
  // client ↔ partenaire, dans les deux sens (voir chatController). Les
  // réservations en cours ne sont pas touchées : le service client reste
  // joignable pour les régler.
  blockedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],

  // Suppression du compte par son titulaire (App Store 5.1.1 v) : quand des
  // réservations d'autres parties citent encore ce compte, le document est
  // conservé anonymisé et cette date est posée. Jamais réactivable.
  deletedAt: { type: Date, default: null },

  // ── Fidélité client ──────────────────────────────────────────────────────────
  // N'existait pas du tout jusqu'ici. 1 point = 1 USD dépensé sur une commande
  // menée à "completed" (voir bookingController — awardLoyaltyPoints, appelée
  // aux 4 points de sortie déjà identifiés dans ce fichier pour le sondage
  // post-service : updateBookingStatus/validateTransaction/resolveDispute/
  // adminForceComplete). 100 points = 1 USD de remise à la réservation
  // suivante (voir createBooking, paramètre pointsToRedeem), plafonné à 20%
  // du montant de base pour éviter une réservation quasi gratuite.
  loyaltyPoints: { type: Number, default: 0, min: 0 },
  // Cumul à vie, jamais décrémenté par une dépense de points — seule base du
  // calcul de palier (voir server/constants/loyaltyTiers.js), pour qu'un
  // client ne rétrograde jamais en utilisant ses points.
  loyaltyLifetimePoints: { type: Number, default: 0, min: 0 },
  loyaltyTier: { type: String, enum: ["bronze", "argent", "or"], default: "bronze" },

  // ── Certification Partenaire Vérifié Vit-Auto ──────────────────────────────
  certificationBadge: {
    type: String,
    enum: ["none", "verifie", "fondateur", "premium"],
    default: "none",
  },

  // ── Autorisation de publier AVANT la certification ─────────────────────────
  // Un partenaire dont l'activité est vérifiable autrement (site professionnel,
  // établissement identifiable, affiliation fédérale) peut être mis en ligne
  // pendant qu'il rassemble ses pièces. Sans elle, la seule façon de le
  // débloquer était de lui poser `certificationBadge: "verifie"` — c'est-à-dire
  // d'AFFICHER PUBLIQUEMENT un badge « Partenaire Vérifié » que rien ne fonde.
  // Cette autorisation ne confère donc AUCUN badge : elle ouvre la publication,
  // rien d'autre.
  //
  // `granted` et `until` sont SÉPARÉS à dessein. La première version n'avait
  // qu'une date, si bien qu'« autorisé » et « jusqu'à quand » ne faisaient
  // qu'un : impossible d'exprimer « autorisé jusqu'à nouvel ordre » autrement
  // qu'en inscrivant une date lointaine — une date fausse, que personne
  // n'aurait su relire dix mois plus tard. Ici `until: null` dit exactement ce
  // qu'il veut dire : aucune échéance, le retrait sera une décision, pas
  // l'effet d'un calendrier.
  provisionalPublishing: {
    granted:   { type: Boolean, default: false },
    // null = aucune échéance. Une date = fermeture automatique ce jour-là.
    until:     { type: Date, default: null },
    grantedAt: { type: Date, default: null },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Motif de l'octroi : ce qui a fait juger l'activité vérifiable sans pièces.
    reason:    { type: String, trim: true, default: null },
  },
  certificationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PartnerCertification",
    default: null,
  },

  // Dernière relance envoyée à ce partenaire au sujet de ses ANNONCES
  // incomplètes. Distincte de PartnerVerification/PartnerOnboarding.lastReminderSentAt,
  // qui portent sur les documents et la signature : un partenaire dont le
  // dossier est complet peut très bien avoir des annonces à finir, et
  // réutiliser leur compteur le priverait de l'une des deux relances.
  lastListingReminderAt: { type: Date, default: null },

  documentsVerified: { type: Boolean, default: false },
  isActive:          { type: Boolean, default: true },
  lastLogin:         { type: Date,    default: null },
  // Gouvernance admin (2026-11-30) : dernière requête authentifiée d'un compte
  // admin (mise à jour au plus une fois par heure par middleware/auth.js) —
  // sert à suspendre les accès délégués inactifs depuis 90 jours.
  adminDerniereActivite: { type: Date, default: null },
  adminRappelInactivite: { type: Date, default: null },

  // Dernière relance "complétez votre profil" — voir utils/accountHealthCheck.js.
  lastAccountHealthNudgeAt: { type: Date, default: null },
  accountHealthNudgeCount:  { type: Number, default: 0 },
  listingReminderCount:     { type: Number, default: 0 },

  // Consentements (2026-10-10, dossier CNDP) — voir constants/consentement.js.
  consentements: {
    version:     { type: String, default: null },
    cguLe:       { type: Date, default: null },
    transfertLe: { type: Date, default: null },
    ip:          { type: String, default: null },
  },

  // Validation du partenaire (2026-10-09) — calculée par
  // services/validationPartenaire.js à partir des documents exigés pour SON
  // métier et SON entité ; jamais saisie à la main. « valide » = il publie et
  // ne reçoit plus aucune relance de documents.
  validationPartenaire: {
    statut:    { type: String, enum: ["a_completer", "valide", "suspendu", null], default: null },
    mode:      { type: String, enum: ["auto", "fondateur", null], default: null },
    exiges:    { type: [String], default: undefined },
    manquants: { type: [String], default: undefined },
    valideLe:  { type: Date, default: null },
    evalueLe:  { type: Date, default: null },
    // Badge public « Entreprise vérifiée » (21/12/2026) : registre de commerce
    // fourni ET contrôlé par l'équipe. Calculé par validationPartenaire.js.
    entrepriseVerifiee: { type: Boolean, default: false },
    // Relance UNIQUE « badge Entreprise vérifiée » (exploitant, 21/12/2026) :
    // date de l'envoi ; jamais renvoyée ensuite.
    relanceBadge: { type: Date, default: null },
    // Relance unique « première annonce » (lot C, 21/12/2026).
    relancePremiereAnnonce: { type: Date, default: null },
    // Relances : 3 au plus pour une même liste de pièces manquantes ; le
    // compteur repart si la liste change (le partenaire a avancé).
    relances: {
      nombre:    { type: Number, default: 0 },
      derniere:  { type: Date, default: null },
      signature: { type: String, default: null },
    },
  },

  // ── Verrouillage anti brute-force par compte ──────────────────
  // Complète le rate-limit par IP (authLimiter, 10/15min) — un attaquant
  // distribuant ses tentatives sur plusieurs IP ou attendant la fenêtre n'a
  // sinon aucune résistance au niveau du compte lui-même.
  failedLoginAttempts: { type: Number, default: 0 },
  lockUntil:           { type: Date,   default: null },
  // Adresse IP à l'origine du verrouillage. Le verrou était GLOBAL : n'importe
  // qui connaissant l'e-mail d'un partenaire ou d'un admin (visible sur les
  // fiches publiques) le tenait hors de son compte en permanence, en envoyant
  // 5 mauvais mots de passe toutes les 15 minutes — un déni de service ciblé,
  // sans aucun moyen d'action pour la victime. Le verrou ne s'applique
  // désormais qu'à l'adresse fautive ; `null` signifie un verrou GLOBAL,
  // réservé aux attaques distribuées (voir ESCALATION_ATTEMPTS/authController).
  lockIp:              { type: String, default: null },

  // ── Authentification à deux facteurs (TOTP) ──────────────────
  twoFactor: {
    enabled:     { type: Boolean, default: false },
    secret:      { type: String,  default: null },   // stocké chiffré en production
    backupCodes: [{
      code: String,   // hashé bcrypt avant stockage
      used: { type: Boolean, default: false },
    }],
    enabledAt: { type: Date, default: null },
  },

  // ── Abonnement ────────────────────────────────────────────────
  // (le statut Partenaire Fondateur vit dans le champ `isFounder` racine ci-dessus —
  // seul celui-ci est jamais écrit par partnerOnboardingController.js)
  subscription: {
    planId:    { type: String, default: null },
    status:    { type: String, enum: ["active", "inactive", "trial"], default: "inactive" },
    expiresAt: { type: Date, default: null },
  },

  // ── Avis bidirectionnels (Booking Engine Phase 5) ──────────────
  // partnerRating : moyenne des avis "agence" laissés par les clients sur ce
  //   compte quand il est propriétaire d'un véhicule/chauffeur (Review targetType="partner").
  // clientReliability : moyenne des avis laissés par les partenaires sur ce
  //   compte quand il est client d'une réservation (Review targetType="client").
  // Les deux restent à 0/0 tant que le compte n'a jamais été ciblé — jamais
  // remplis pour un rôle qui n'est pas concerné.
  partnerRating: {
    noteMoyenne: { type: Number, default: 0 },
    nombreAvis:  { type: Number, default: 0 },
  },
  clientReliability: {
    noteMoyenne: { type: Number, default: 0 },
    nombreAvis:  { type: Number, default: 0 },
  },

  // ── Auto-acceptation des clients fiables (2026-09) ──────────────
  // Opt-in partenaire (jamais activé par défaut) — quand une réservation est
  // approuvée automatiquement côté fraude (low/medium, voir ai.worker.js +
  // bookingActionService.autoApproveBooking), le partenaire peut choisir de
  // sauter aussi sa propre confirmation manuelle pour les clients dont le
  // clientReliability dépasse ces seuils. Sur User (pas PartnerBusiness) pour
  // rester disponible même aux partenaires sans entité déclarée.
  autoAcceptTrustedClients: {
    enabled:    { type: Boolean, default: false },
    minRating:  { type: Number, default: 4 },
    minReviews: { type: Number, default: 2 },
  },

  // ── Parrainage (2026-09) ────────────────────────────────────────
  // referralCode : généré automatiquement (pre-save ci-dessous, dérivé de
  // _id — toujours unique sans avoir besoin d'une boucle de retry). Partagé
  // par le client via un lien `?ref=CODE` (voir Register.jsx/Loyalty.jsx).
  // referredBy : posé UNE SEULE FOIS à l'inscription (authController.register),
  // jamais réécrit ensuite — le crédit du parrain se joue à la première
  // réservation complétée du filleul (voir bookingController.awardLoyaltyPoints).
  referralCode: { type: String, default: null, unique: true, sparse: true },
  referredBy:   { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

  // ── Origine de l'inscription (2026-12-16) ───────────────────────
  // Posée UNE SEULE FOIS à la création du compte (register, Google, Apple),
  // depuis les paramètres de l'adresse : from=partenaires, utm_*. Sert au
  // tableau de Direction (inscriptions de partenaires par origine). Voir
  // utils/origineInscription.js. null = inscription sans origine (« direct »).
  origineInscription: {
    type: new mongoose.Schema({
      from:        { type: String, default: null },
      utmSource:   { type: String, default: null },
      utmMedium:   { type: String, default: null },
      utmCampaign: { type: String, default: null },
    }, { _id: false }),
    default: null,
  },

  createdAt: { type: Date, default: Date.now },
});

userSchema.pre("save", function () {
  if (!this.referralCode) this.referralCode = this._id.toString().slice(-8).toUpperCase();
  // Un compte administrateur est vérifié d'office (décision de l'exploitant,
  // 2026-10-09) : aucun document tiers à fournir, donc aucun message de
  // vérification (identité, e-mail) ne doit lui être montré.
  if (this.role === "admin") this.set(ADMIN_VERIFIE);
});

userSchema.index({ role: 1 });
// Décompte des sièges occupés par titulaire, sans balayage de la collection.
userSchema.index({ teamOf: 1 });
// Résolution de la liste des comptes de test à chaque page publique.
userSchema.index({ isTestAccount: 1 });
userSchema.index({ kycStatus: 1 });

// Tri de la liste des comptes admin (usersController.getUsers, sort createdAt
// décroissant). Bug réel corrigé : cet index MANQUAIT — seul modèle listé par
// l'admin dans ce cas, alors que Booking, Vehicle et Driver l'ont tous. Sans
// index, MongoDB doit trier la collection ENTIÈRE en mémoire (étape SORT
// bloquante) et refuse au-delà de 32 Mo : « Sort exceeded memory limit ». Les
// comptes portant une photo de profil ou un logo en base64, cette limite est
// atteinte dès quelques centaines d'utilisateurs — l'onglet Comptes renvoyait
// alors une erreur 500 en production, tout en fonctionnant en développement
// sur un petit jeu de données.
userSchema.index({ createdAt: -1 });

// Tri de la liste KYC admin (GET /api/kyc/admin/list). SANS cet index, MongoDB
// trie EN MÉMOIRE, plafonné à 32 Mo : la collection `users` pèse 43 Mo pour 33
// documents (photos d'identité en base64, jusqu'à 12 Mo par compte), donc le
// tri dépassait le plafond et l'onglet KYC/Identités renvoyait 500.
// Mesuré en production le 2026-09-11 : « Sort exceeded memory limit of
// 33554432 bytes ». Un tri servi par un index n'est pas bloquant et échappe à
// cette limite, quelle que soit la taille des documents.
userSchema.index({ kycSubmittedAt: -1 });

// Même raison pour la revue des pièces d'identité
// (GET /api/users/pending-identity) : filtre sur identity.status puis tri sur
// identity.submittedAt, aucun des deux indexé.
userSchema.index({ "identity.status": 1, "identity.submittedAt": 1 });
// Variante filtrée par rôle (« Clients », « Partenaires »… dans l'onglet
// Comptes) : sans elle, le filtre par rôle repasserait par un tri bloquant.
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: "string" } } }
);
userSchema.index(
  { phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $type: "string" } } }
);
userSchema.index(
  { googleId: 1 },
  { unique: true, partialFilterExpression: { googleId: { $type: "string" } } }
);
userSchema.index(
  { appleId: 1 },
  { unique: true, partialFilterExpression: { appleId: { $type: "string" } } }
);

// Garde-fou modèle (en plus de la validation dans authController.js) : un compte
// doit toujours avoir au moins un moyen de contact/connexion.
export const ADMIN_VERIFIE = { emailVerified: true, kycStatus: "VERIFIE", documentsVerified: true, "identity.status": "verified" };

// Validation du partenaire (2026-10-09) : confirmer son e-mail ou son
// téléphone, voir son identité vérifiée, devenir fondateur ou changer de
// métier peut rendre le partenaire « validé » (services/validationPartenaire.js).
const CHAMPS_VALIDATION = ["emailVerified", "phoneVerified", "kycStatus", "identity.status", "isFounder", "entityType", "partnerActivity", "partnerActivities", "driverLicenseOcr.frontImage"];
userSchema.pre("save", function () {
  this.$locals.revaliderPartenaire = this.role === "partenaire" && !this.isNew && CHAMPS_VALIDATION.some((c) => this.isModified(c));
});
userSchema.post("save", function (doc) {
  if (!doc.$locals?.revaliderPartenaire) return;
  import("../services/validationPartenaire.js").then((m) => m.reevaluerPartenaire(doc._id)).catch(() => {});
});

userSchema.pre("validate", function () {
  if (!this.email && !this.phone) {
    throw new Error("Un compte doit avoir au moins un email ou un numéro de téléphone.");
  }
  // L'ORDRE DE CES DEUX BLOCS COMPTE, et il était inversé.
  //
  // La chaîne est entityType -> sellerType -> partnerCategory. En dérivant
  // partnerCategory d'abord, un compte créé par le parcours MODERNE (entityType
  // seul, sans sellerType — c'est-à-dire l'inscription partenaire d'aujourd'hui)
  // trouvait `sellerType` encore vide : partnerCategory restait donc null, et le
  // compte ressortait à moitié typé. Le défaut ne se voyait pas sur les comptes
  // anciens, qui portaient déjà un sellerType explicite.
  //
  // entityType -> sellerType : ne backfill que si sellerType n'a jamais été
  // renseigné (jamais d'écrasement d'une valeur déjà choisie explicitement,
  // pour ne pas perturber un compte créé avant l'introduction d'entityType).
  if (this.entityType && !this.sellerType) {
    this.sellerType = entityTypeToSellerType(this.entityType);
  }
  // Synchronisation partnerCategory ↔ sellerType : tout code existant qui ne
  // connaît que `sellerType` (Register.jsx, VendorSubmit.jsx) continue de
  // fonctionner sans modification — `partnerCategory` se dérive automatiquement
  // tant qu'il n'a jamais été fixé explicitement à une valeur propre au nouveau
  // système ("exportateur", qui n'a pas d'équivalent dans sellerType).
  if (!this.partnerCategory && this.sellerType) {
    this.partnerCategory = this.sellerType;
  }
});

// ── Filtre de sérialisation ────────────────────────────────────────────────
// Plusieurs routes n'excluaient que `-password` via `.select()` (pattern liste
// noire, dispersé sur ~8 endroits) sans exclure `refreshTokens`, `twoFactor.secret`
// (secret TOTP en clair), `phoneOtp`, `passwordResetToken`, `emailVerificationToken`
// — confirmé en fuite réelle sur `PATCH /api/users/me`. Un transform au niveau du
// schéma protège TOUTES les routes d'un coup (y compris celles pas encore écrites),
// plutôt que de compter sur chaque appelant pour se souvenir de la bonne liste.
// Ne s'applique pas aux requêtes `.lean()` (objets bruts sans méthodes Mongoose) —
// ces routes doivent continuer à exclure explicitement via `.select()`.
const stripSensitive = (_doc, ret) => {
  delete ret.password;
  delete ret.refreshTokens;
  delete ret.phoneOtp;
  delete ret.passwordResetToken;
  delete ret.emailVerificationToken;
  delete ret.pendingEmailToken;
  if (ret.twoFactor) {
    delete ret.twoFactor.secret;
    delete ret.twoFactor.backupCodes;
  }
  return ret;
};
userSchema.set("toJSON",   { transform: stripSensitive });
userSchema.set("toObject", { transform: stripSensitive });

const User = mongoose.models.User || mongoose.model("User", userSchema);
export default User;
