import { VERSION_CONSENTEMENT, consentementComplet, enregistrementConsentement } from "../constants/consentement.js";
import logger from "../utils/logger.js";
import { PASSWORD_ROUNDS, CODE_ROUNDS, JWT_VERIFY_OPTIONS } from "../config/security.js";
import { noterEvenementSecurite, noterConnexion } from "../utils/journalSecurite.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { OAuth2Client } from "google-auth-library";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { serverValidateIdentity } from "../utils/idValidation.js";
import { smsConfigured, twilioVerifyConfigured } from "../utils/smsConfigured.js";
import { refusDePublication } from "../utils/publishingGate.js";
import { statutPartenaire } from "../utils/referentielStatuts.js";
import { dispatch } from "../queue/index.js";
import { sendVerification, checkVerification } from "../services/twilioVerify.js";
import { isValidCountryCode } from "../utils/countries.js";
import { encryptField, decryptField } from "../utils/fieldEncryption.js";
import { revokeAccessToken } from "../utils/tokenRevocation.js";
import { ACTIVITIES, ENTITY_TYPES, entityTypeToSellerType } from "../constants/partnerTaxonomy.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { statutIdentite } from "../utils/statutIdentite.js";
import { verifierJetonApple } from "../utils/verifierJetonApple.js";
import { origineDepuisRequete } from "../utils/origineInscription.js";

const googleClient = new OAuth2Client(process.env.GOOGLE_OAUTH_CLIENT_ID);

// Identifiant OAuth « iOS » de l'app (public, comme celui du web) — la connexion
// Google native de l'app iOS (2026-12-15) émet des jetons destinés à ce client.
// Surchargé par GOOGLE_OAUTH_IOS_CLIENT_ID si le projet Google change.
const GOOGLE_IOS_CLIENT_ID_DEFAUT = "31768918035-hjssj587ktm8b09ou9ksvjofeae6mpmp.apps.googleusercontent.com";
const audiencesGoogle = () => [
  process.env.GOOGLE_OAUTH_CLIENT_ID,
  process.env.GOOGLE_OAUTH_IOS_CLIENT_ID || GOOGLE_IOS_CLIENT_ID_DEFAUT,
].filter(Boolean);

const JWT_SECRET         = () => process.env.JWT_SECRET;
// REFRESH_TOKEN_SECRET est obligatoire et vérifié au démarrage (server.js) — jamais
// dérivé de JWT_SECRET (une fuite partielle de JWT_SECRET permettrait sinon de
// forger des refresh tokens valides).
const REFRESH_SECRET     = () => process.env.REFRESH_TOKEN_SECRET;
const APP_URL            = () => process.env.APP_URL || process.env.FRONTEND_URL || "http://localhost:5173";
const VERIFY_TTL         = 24 * 60 * 60 * 1000; // 24h
const REFRESH_TTL_DAYS   = 30;

// Durée de vie du jeton d'accès. Court volontairement : c'est la fenêtre
// pendant laquelle un jeton volé reste exploitable.
const ACCESS_TOKEN_TTL = process.env.ACCESS_TOKEN_TTL || "1h";


function makeToken() {
  return crypto.randomBytes(32).toString("hex");
}

function signJWT(user) {
  return jwt.sign(
    // jti unique par token émis — permet de révoquer CE token précis à la
    // déconnexion (voir revokeRefreshToken) sans affecter les autres sessions
    // de l'utilisateur, contrairement à tokenVersion (global, toutes sessions).
    // Charge utile MINIMALE : `email` et `role` y figuraient sans nécessité —
    // un JWT n'est que du base64, quiconque intercepte le jeton (journal de
    // proxy, historique, capture réseau) les lisait sans la clé. `authenticate`
    // relit de toute façon l'utilisateur en base.
    { id: user._id, tokenVersion: user.tokenVersion || 0, jti: makeToken() },
    JWT_SECRET(),
    // 1 heure au lieu de 7 jours (audit sécurité 2026-09). Les jetons vivent
    // dans le localStorage du navigateur : une seule injection donnait
    // auparavant une semaine d'accès, non révocable de façon fiable quand Redis
    // est indisponible. La rotation du refresh token (30 j) prend le relais de
    // façon transparente — l'expérience utilisateur est inchangée.
    { expiresIn: ACCESS_TOKEN_TTL }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    // jti unique par jeton émis. Sans lui, le payload ({id}) et `iat` (précision
    // à la seconde) sont constants : deux rotations dans la même seconde
    // produisent deux chaînes STRICTEMENT identiques. La rotation devenait alors
    // un non-événement, et surtout la détection de rejeu ci-dessous ne pouvait
    // pas distinguer l'ancien jeton du nouveau.
    { id: user._id, jti: makeToken() },
    REFRESH_SECRET(),
    { expiresIn: `${REFRESH_TTL_DAYS}d` }
  );
}

// Les refresh tokens ne sont jamais stockés en clair en base (compromission DB
// = vol direct de sessions actives sinon) : on ne persiste que leur hash SHA-256.
// Le token étant déjà un secret haute-entropie (JWT signé), un hash simple suffit
// (pas besoin de bcrypt/salt comme pour un mot de passe humain).
function hashRefreshToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// Même raisonnement pour le jeton de réinitialisation de mot de passe : il était
// stocké EN CLAIR (audit sécurité 2026-09), alors que les refresh tokens sont
// hachés depuis longtemps pour cette raison exacte. Toute lecture de la
// collection `users` — sauvegarde mal protégée, snapshot, exception journalisée
// contenant le document — livrait les jetons actifs, donc la prise de contrôle
// de tous les comptes dont une réinitialisation était en cours, sans jamais
// toucher à leur boîte mail. Le jeton est déjà à haute entropie
// (crypto.randomBytes(32)) : un hachage simple suffit, comme pour les refresh.
const hashResetToken = hashRefreshToken;

// Prévient le titulaire qu'une attaque par force brute vise son compte — il
// n'était jamais informé, alors que c'est précisément le moment où il devrait
// changer son mot de passe. Jamais bloquant pour la connexion.
async function notifyBruteForceAttempt(user) {
  try {
    const { default: Notification } = await import("../models/Notification.js");
    const titre = "🔐 Tentatives de connexion suspectes";
    const message = "Plusieurs tentatives de connexion ont échoué sur votre compte. Si ce n'était pas vous, changez votre mot de passe.";
    const notif = await Notification.create({ user: user._id, type: "system", titre, message, lien: "/profile" });
    if (global._io) {
      global._io.to(`user_${user._id}`).emit("notification_new", {
        _id: notif._id, type: "system", titre, message, lien: "/profile", lu: false, createdAt: notif.createdAt,
      });
    }
  } catch (err) {
    logger.error("notifyBruteForceAttempt:", err.message);
  }
}

function safeUser(u) {
  return {
    id:               u._id,
    firstName:        u.firstName,
    lastName:         u.lastName,
    email:            u.email,
    phone:            u.phone,
    country:          u.country || null,
    role:             u.role,
    // Permissions admin — indispensable côté interface : AdminPanel masque ses
    // onglets selon ce tableau (canSeeTab, miroir de requireAdminScope côté
    // serveur). Il n'était renvoyé NULLE PART (ni au login, ni par /auth/me),
    // ce qui n'avait pas d'importance tant qu'un tableau vide valait « accès
    // complet ». Depuis le passage aux permissions explicites, son absence
    // faisait croire à l'interface que le compte n'avait AUCUNE permission :
    // tous les onglets disparaissaient et le panneau d'administration
    // s'affichait vide. Renvoyé uniquement pour un compte admin.
    adminScope:       u.role === "admin" ? (u.adminScope || []) : undefined,
    sellerType:       u.sellerType || null,
    activity:         u.partnerActivity || null,
    // Secteurs ajoutés après l'inscription (voir partnerSectorController) : le
    // dashboard masque les modules hors secteur via couvreSecteur(user, …), qui
    // lit ce tableau sur l'utilisateur connecté — sans lui, un secteur approuvé
    // par l'admin restait invisible jusqu'à un passage par /profile.
    partnerActivities: u.partnerActivities || [],
    entityType:       u.entityType || null,
    emailVerified:    u.emailVerified,
    phoneVerified:    u.phoneVerified,
    // Faux tant que le compte n'a pas accepté la version EN VIGUEUR des
    // consentements : le site ouvre alors la fenêtre qui les demande.
    consentementAJour: u.consentements?.version === VERSION_CONSENTEMENT,
    identityStatus:   statutIdentite(u.identity),
    documentsVerified: u.documentsVerified,
    profilePhoto:     u.profilePhoto,
    kycStatus:        u.kycStatus        || "EN_ATTENTE",
    // Distingue « dossier envoyé, en examen » de « jamais envoyé » : le statut
    // par défaut EN_ATTENTE couvre les deux (écrans de publication, 2026-10-05).
    kycSubmittedAt:   u.kycSubmittedAt   || null,
    kycScore:         u.kycScore         ?? 0,
    kycBadge:         u.kycBadge         || "INSUFFISANT",
    createdAt:        u.createdAt,
    lastLogin:        u.lastLogin,
    importerProfile:  u.importerProfile  || null,
    // Bug réel corrigé (audit) : ces 3 champs sont lus directement sur l'objet
    // `user` d'AuthContext par VendorDashboard.jsx (isFounder pour les portes
    // KYC/certification, driverLicenseOcr.expiryDate pour l'alerte de péremption du
    // permis) mais n'étaient jamais renvoyés par safeUser() — toujours
    // `undefined` côté client, rendant ces fonctionnalités silencieusement
    // invisibles/mortes pour TOUS les partenaires, pas seulement les
    // nouveaux. Sous-ensemble minimal exposé pour driverLicenseOcr (jamais
    // les images recto/verso ni le texte OCR brut, comme `identity` déjà
    // limité à `.status` ci-dessus).
    isFounder:          !!u.isFounder,
    // Référentiel unique des statuts (utils/referentielStatuts.js, 23/12/2026) :
    // l'ancien badge bronze/argent/or/vérifié et l'autorisation provisoire ne
    // sont plus renvoyés — l'espace partenaire lit ces deux booléens.
    partenaireVerifie:  statutPartenaire(u).partenaireVerifie,
    entrepriseVerifiee: statutPartenaire(u).entrepriseVerifiee,
    // Peut publier aujourd'hui (même règle que le serveur, utils/publishingGate.js) :
    // partenaire validé, ou particulier à l'identité vérifiée.
    peutPublier:        u.role === "partenaire" && !refusDePublication(u),
    loyaltyPoints:      u.loyaltyPoints ?? 0,
    driverLicenseOcr: u.driverLicenseOcr ? {
      expiryDate: u.driverLicenseOcr.expiryDate || null,
      isExpired:  !!u.driverLicenseOcr.isExpired,
    } : null,
    // Même piège que ci-dessus (isFounder), à nouveau
    // constaté : ces champs, ajoutés par des chantiers plus récents (avis
    // bidirectionnels, auto-acceptation, parrainage), n'étaient lus par le
    // frontend (AuthContext.user) qu'après une réponse PATCH /api/users/me
    // qui les renvoie déjà (projection différente, en liste noire) — jamais
    // au login/getMe initial (safeUser, en liste blanche). Ajoutés ici pour
    // que ce soit cohérent dès la première connexion, pas seulement après
    // une modification de profil.
    partnerRating:             u.partnerRating             || { noteMoyenne: 0, nombreAvis: 0 },
    clientReliability:         u.clientReliability         || { noteMoyenne: 0, nombreAvis: 0 },
    autoAcceptTrustedClients:  u.autoAcceptTrustedClients  || { enabled: false, minRating: 4, minReviews: 2 },
    referralCode:              u.referralCode || null,
    // Revue du parcours partenaire (2026-12-02) : le dossier Partenaire
    // fondateur redemandait le RC saisi à l'inscription, faute de le recevoir.
    // Données du titulaire du compte uniquement (jamais le logo ni le reste).
    business: u.role === "partenaire" ? {
      companyName: u.business?.companyName || null,
      rccm:        u.business?.rccm        || null,
      address:     u.business?.address     || null,
      // Ville de la page publique (Profil › Mon entreprise) : étape
      // « Coordonnées » de la carte Démarrer (lot C, 21/12/2026).
      city:        u.defaultLocation?.city || null,
    } : undefined,
  };
}

// true quand on est en dev ET que le SMTP n'est pas configuré
const smtpConfigured = () =>
  !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const isDevNoSmtp = () =>
  process.env.NODE_ENV !== "production" && !smtpConfigured();

// ── Sanitisation basique (strip HTML, trim) ───────────────────────────────
const sanitize = (v) => (typeof v === "string" ? v.replace(/<[^>]*>/g, "").trim() : v);

// ── Ne garder que les chiffres d'un numéro (ignore +, espaces, tirets,
// parenthèses, points) — le formulaire d'inscription accepte volontairement
// un format libre (regex `^[+\d\s\-().]{6,20}$`, voir register ci-dessous),
// donc le même numéro peut être stocké différemment selon comment chaque
// utilisateur l'a tapé (+212612345678 / 0612345678 / 06 12 34 56 78...).
// Sans cette normalisation, une connexion par téléphone échoue silencieusement
// dès que le format saisi diffère de celui stocké à l'inscription — même
// compte, même numéro réel, "Identifiants invalides" trompeur. Bug réel
// trouvé en audit (compte partenaire réel injoignable par son propriétaire).
const phoneDigits = (v) => String(v || "").replace(/\D/g, "");

// ── Canaux disponibles (public) ───────────────────────────────────────────
// Le site demande ici si l'inscription par téléphone est possible.
export const canauxAuth = (_req, res) => {
  res.json({ email: true, sms: twilioVerifyConfigured() });
};

// ── Inscription ───────────────────────────────────────────────────────────
// Règle de l'exploitant (2026-10-07) : l'e-mail en priorité ; sans e-mail, le
// téléphone, vérifié par un code SMS (Twilio Verify) — seulement quand les SMS
// sont allumés (SMS_ENABLED=true + identifiants Twilio, voir smsConfigured.js).
// Majorité à l'inscription : déclaration « J'ai 18 ans ou plus » (majeur: true)
// ou, pour les anciennes versions de l'application, date de naissance.
// Renvoie { birthDate } (null si seule la déclaration est fournie) ou { erreur }.
export function verifierMajorite(corps = {}) {
  const brut = corps.birthDate;
  if (brut) {
    const birthDate = new Date(brut);
    if (isNaN(birthDate.getTime())) return { erreur: { status: 400, corps: { message: "Date de naissance invalide." } } };
    const age = (Date.now() - birthDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
    if (age < 18) {
      return { erreur: { status: 403, corps: { message: "Vous devez avoir au moins 18 ans pour créer un compte VIT AUTO.", code: "MINOR_NOT_ALLOWED" } } };
    }
    if (age > 120) return { erreur: { status: 400, corps: { message: "Date de naissance invalide." } } };
    return { birthDate };
  }
  if (corps.majeur === true) return { birthDate: null };
  return { erreur: { status: 400, corps: { message: "Confirmez que vous avez 18 ans ou plus pour créer votre compte.", code: "MAJORITE_REQUISE" } } };
}

export const register = async (req, res) => {
  const firstName = sanitize(req.body.firstName);
  const lastName  = sanitize(req.body.lastName);
  const password  = req.body.password; // Ne pas modifier le mot de passe
  const role      = sanitize(req.body.role);

  const email   = sanitize(req.body.email)?.toLowerCase() || null;
  const phone   = sanitize(req.body.phone) || null;
  const country = sanitize(req.body.country)?.toUpperCase() || null;
  // Précisé uniquement pour role="partenaire" (voir Register.jsx) — activity
  // (loueur/vendeur/exportateur/chauffeur) détermine le parcours documentaire
  // (voir server/utils/partnerRequirements.js), entityType détermine le niveau
  // de vérification exigé pour publier une annonce (particulier : KYC identité
  // seul ; professionnel/entreprise/concessionnaire : certification complète —
  // voir vehicleController.js/driverController.js createVehicle/createDriver).
  // `sellerType` reste accepté pour compat avec un éventuel vieux client (déprécié) :
  // s'il est envoyé sans entityType, il sert de repli pour dériver entityType.
  const activityIn = sanitize(req.body.activity);
  const entityTypeIn = sanitize(req.body.entityType);
  const legacySellerTypeIn = sanitize(req.body.sellerType);
  const rccm = sanitize(req.body.rccm);
  const activity = ACTIVITIES.includes(activityIn) ? activityIn : null;
  let entityType = ENTITY_TYPES.includes(entityTypeIn) ? entityTypeIn : null;
  if (!entityType && ["particulier", "professionnel", "entreprise"].includes(legacySellerTypeIn)) {
    entityType = legacySellerTypeIn;
  }

  if (!password || !firstName || !lastName) {
    return res.status(400).json({ message: "Données manquantes." });
  }
  // Consentements exprès (dossier CNDP, 2026-10-10) : conditions et
  // politique de confidentialité, et hébergement hors du Maroc.
  if (!consentementComplet(req.body.consentements)) {
    return res.status(400).json({ code: "CONSENTEMENT_REQUIS", message: "Acceptez les conditions et l'hébergement de vos données pour créer votre compte." });
  }
  if (role === "partenaire" && (!activity || !entityType)) {
    return res.status(400).json({ message: "Activité et type de compte requis pour un partenaire." });
  }
  // Registre de Commerce : plus demandé à l'inscription (2026-12-14). Le
  // document est exigé dans « Mon dossier » avant toute publication
  // (services/validationPartenaire.js, utils/publishingGate.js) : le numéro
  // saisi à l'inscription faisait doublon. Un numéro envoyé reste enregistré.
  if (rccm && (rccm.length < 3 || rccm.length > 60)) {
    return res.status(400).json({ message: "Numéro de Registre de Commerce invalide (3 à 60 caractères)." });
  }
  if (country && !(await isValidCountryCode(country))) {
    return res.status(400).json({ message: "Pays invalide." });
  }
  // Inscription par téléphone seul : uniquement si les SMS sont allumés.
  const parTelephone = !email && !!phone && twilioVerifyConfigured();
  if (!email && !parTelephone) {
    return res.status(400).json({ message: "Une adresse e-mail est requise pour créer un compte." });
  }
  if (firstName.length < 1 || firstName.length > 100) {
    return res.status(400).json({ message: "Le prénom doit contenir entre 1 et 100 caractères." });
  }
  if (lastName.length < 1 || lastName.length > 100) {
    return res.status(400).json({ message: "Le nom doit contenir entre 1 et 100 caractères." });
  }
  if (password.length < 8) {
    return res.status(400).json({ message: "Le mot de passe doit contenir au moins 8 caractères." });
  }
  if (password.length > 128) {
    return res.status(400).json({ message: "Mot de passe trop long." });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Format d'e-mail invalide." });
  }
  if (email && email.length > 254) {
    return res.status(400).json({ message: "Adresse e-mail trop longue." });
  }
  if (phone && !/^[+\d\s\-().]{6,20}$/.test(phone)) {
    return res.status(400).json({ message: "Format de téléphone invalide." });
  }

  // ── Majorité (2026-07-16, revu le 2026-12-14) ─────────────────────────────
  // Le formulaire demandait la date de naissance. Elle était superflue : l'âge
  // réel est lu sur la pièce d'identité à la vérification (kycOcrData.birthDate,
  // que le moteur d'éligibilité utilise en priorité). Il demande désormais une
  // déclaration « J'ai 18 ans ou plus » (CGU, article 3). Une date de naissance
  // reste acceptée — les applications iOS 1.2 et 1.3 l'envoient encore — et
  // refuse toujours un mineur.
  const majorite = verifierMajorite(req.body);
  if (majorite.erreur) return res.status(majorite.erreur.status).json(majorite.erreur.corps);
  const { birthDate } = majorite;

  try {
    const existing = email ? await User.findOne({ email }) : null;
    if (existing) {
      // En dev sans SMTP : si le compte existe mais n'est pas vérifié, on le vérifie automatiquement
      if (isDevNoSmtp() && !existing.emailVerified) {
        existing.emailVerified = true;
        existing.emailVerificationToken   = null;
        existing.emailVerificationExpires = null;
        await existing.save();
        const jwtToken = signJWT(existing);
        return res.status(200).json({
          user: safeUser(existing),
          token: jwtToken,
          emailVerificationSent: false,
          message: "[DEV] Compte existant auto-vérifié. Vous pouvez vous connecter.",
        });
      }
      return res.status(409).json({ message: "Adresse e-mail déjà utilisée.", code: "EMAIL_ALREADY_USED" });
    }

    // Bug réel corrigé (audit) : le téléphone n'avait jusqu'ici AUCUNE
    // vérification préalable — une collision (numéro déjà utilisé par un
    // compte actif) ne surgissait qu'en erreur brute E11000 depuis
    // User.create() plus bas, remontant en 500 générique ("Erreur serveur")
    // au lieu d'un message clair, contrairement au cas email (409 propre).
    if (phone) {
      const existingPhone = await User.findOne({ phone });
      if (existingPhone) {
        return res.status(409).json({ message: "Ce numéro de téléphone est déjà utilisé.", code: "PHONE_ALREADY_USED" });
      }
    }

    const allowedRoles = ["client", "partenaire"];
    const userRole = allowedRoles.includes(role) ? role : "client";
    const isPartner = userRole === "partenaire";
    const sellerType = isPartner && entityType ? entityTypeToSellerType(entityType) : null;
    const hash = await bcrypt.hash(password, PASSWORD_ROUNDS);

    // Parrainage (2026-09) — posé une seule fois ici, jamais réécrit ensuite.
    // Un code invalide/inconnu est silencieusement ignoré (pas de raison de
    // bloquer une inscription pour un lien de parrainage périmé/mal recopié).
    const referralCodeIn = sanitize(req.body.referralCode);
    let referredBy = null;
    if (referralCodeIn) {
      const referrer = await User.findOne({ referralCode: referralCodeIn.toUpperCase() }).select("_id");
      if (referrer) referredBy = referrer._id;
    }

    // Compte au téléphone : le code SMS part AVANT la création, pour ne jamais
    // laisser un compte qu'on ne pourrait pas confirmer.
    if (parTelephone) {
      const envoi = await sendVerification(phone);
      if (!envoi.sent) {
        logger.error("register (téléphone): échec envoi du code", { error: envoi.error });
        return res.status(503).json({
          message: "Impossible d'envoyer le code SMS pour le moment. Inscrivez-vous avec une adresse e-mail ou réessayez plus tard.",
          smsUnavailable: true,
        });
      }
    }

    const token = makeToken();
    const autoVerify = !parTelephone && isDevNoSmtp(); // En développement sans SMTP : auto-vérifier l'email

    // Code court (6 chiffres) — voir commentaire User.emailVerificationCode :
    // c'est ce code, saisi dans Register.jsx, qui rend la confirmation
    // bloquante avant de pouvoir continuer l'inscription (même patron que
    // phoneOtp : hashé en base, jamais stocké en clair).
    const code     = autoVerify || parTelephone ? null : crypto.randomInt(100000, 1000000).toString();
    const codeHash = code ? await bcrypt.hash(code, CODE_ROUNDS) : null;
    const CODE_TTL = 10 * 60 * 1000; // 10 min

    const user = await User.create({
      firstName, lastName,
      email,
      phone,
      country,
      birthDate,
      majeurDeclareLe: req.body.majeur === true ? new Date() : null,
      consentements: enregistrementConsentement(req),
      password: hash,
      role: userRole,
      sellerType,
      partnerActivity: isPartner ? activity : null,
      entityType: isPartner ? entityType : null,
      // Stocké sur le compte, consultable uniquement côté administration
      // (jamais exposé par le profil partenaire public — voir getPublicProfile,
      // dont la liste de champs est stricte).
      ...(isPartner && rccm ? { business: { rccm } } : {}),
      referredBy,
      origineInscription: origineDepuisRequete(req.body.origine),
      emailVerificationToken:       autoVerify || parTelephone ? null : token,
      emailVerificationExpires:      autoVerify || parTelephone ? null : new Date(Date.now() + VERIFY_TTL),
      emailVerificationCode:         codeHash,
      emailVerificationCodeExpires:  code ? new Date(Date.now() + CODE_TTL) : null,
      emailVerified:                 autoVerify,
    });

    const jwtToken = signJWT(user);
    // Généré ici aussi (auparavant seulement à login()) : sans lui, le moindre
    // 401 prématuré juste après l'inscription (ex: un composant qui appelle
    // l'API avant que le contexte d'auth n'ait fini de se mettre à jour)
    // déconnectait silencieusement le partenaire fraîchement inscrit — le
    // rafraîchissement automatique du token (apiClient.js) n'avait alors
    // aucun refresh token à utiliser et effaçait la session entière.
    const refreshToken = signRefreshToken(user);
    user.refreshTokens = [hashRefreshToken(refreshToken)];
    await user.save();

    if (autoVerify) {
      logger.info("[DEV] Compte auto-vérifié", { email: user.email });
      return res.status(201).json({
        user: safeUser(user),
        token: jwtToken,
        refreshToken,
        emailVerificationSent: false,
        message: "Compte créé et activé automatiquement (mode développement).",
      });
    }

    if (parTelephone) {
      return res.status(201).json({
        user: safeUser(user),
        token: jwtToken,
        refreshToken,
        // Front (Register.jsx) : saisie du code via POST /api/auth/verify-phone-otp.
        phoneVerificationCodeRequired: true,
        message: `Compte créé ! Saisissez le code reçu par SMS au ${phone}.`,
      });
    }

    const verifyUrl = `${APP_URL()}/verify-email?token=${token}`;
    dispatch.emailVerification(user.email, user._id.toString(), verifyUrl, user.firstName, code).catch(nonBloquant("authController"));

    // Le JWT est délivré immédiatement (l'utilisateur navigue déjà connecté) — cette
    // notification in-app est donc visible tout de suite, en plus de l'email, au cas
    // où celui-ci tarde ou finisse en indésirables (aucune garantie de délivrabilité
    // ici : l'envoi est fire-and-forget, voir dispatch.emailVerification ci-dessus).
    try {
      const titre   = "📧 Vérifiez votre adresse email";
      const message = `Un code de confirmation a été envoyé à ${user.email}. Saisissez-le pour activer pleinement votre compte.`;
      const notifDoc = await Notification.create({ user: user._id, type: "system", titre, message, lien: "/profile" });
      if (global._io) {
        global._io.to(`user_${user._id}`).emit("notification_new", {
          _id: notifDoc._id, type: "system", titre, message, lien: "/profile", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    } catch (notifErr) {
      logger.error("Notification inscription (non bloquant):", notifErr.message);
    }

    return res.status(201).json({
      user: safeUser(user),
      token: jwtToken,
      refreshToken,
      emailVerificationSent: true,
      // Front (Register.jsx) : bloque la suite du parcours tant que le code
      // n'est pas confirmé via POST /api/auth/verify-email-code.
      emailVerificationCodeRequired: true,
      message: "Compte créé ! Saisissez le code reçu par email pour activer votre compte.",
    });
  } catch (err) {
    logger.error("register:", err);
    res.status(500).json({ message: "Erreur serveur lors de l'inscription." });
  }
};

// ── Connexion ─────────────────────────────────────────────────────────────
// Identifiant unique : email OU téléphone (voir Login.jsx — un seul champ,
// détection automatique du type saisi).
export const login = async (req, res) => {
  const rawIdentifier = sanitize(req.body.identifier ?? req.body.email ?? req.body.phone);
  const password       = req.body.password;
  if (!rawIdentifier || !password) return res.status(400).json({ message: "Données manquantes." });
  if (password.length > 128) return res.status(400).json({ message: "Mot de passe trop long." });

  const isEmailLike = rawIdentifier.includes("@");
  const email = isEmailLike ? rawIdentifier.toLowerCase() : null;
  const phone = isEmailLike ? null : rawIdentifier;

  try {
    let user = await User.findOne(email ? { email } : { phone });
    // Repli téléphone : même numéro réel, format de saisie différent de celui
    // stocké à l'inscription (voir phoneDigits ci-dessus). Ne s'exécute que si
    // la correspondance exacte a échoué — jamais de coût supplémentaire sur le
    // chemin normal (email, ou téléphone déjà au même format).
    if (!user && phone) {
      const digits = phoneDigits(phone);
      // Comparaison sur les 9 derniers chiffres (numéro national, indicatif
      // pays ignoré) — les séparateurs (espaces, tirets...) pouvant tomber
      // n'importe où dans le numéro stocké, un simple regex de fin de chaîne
      // ne suffit pas : comparaison en mémoire après normalisation des deux
      // côtés. Repli borné (max 3000 comptes ayant un téléphone) — n'est
      // jamais emprunté sur le chemin normal (email, ou téléphone déjà au
      // même format que celui stocké), uniquement quand la recherche exacte
      // a échoué.
      if (digits.length >= 6) {
        const suffix = digits.slice(-9);
        const candidates = await User.find({ phone: { $exists: true, $ne: null } }).limit(3000);
        user = candidates.find((u) => phoneDigits(u.phone).endsWith(suffix)) || null;
      }
    }
    if (!user) return res.status(401).json({ message: "Identifiants invalides." });

    if (!user.isActive) {
      return res.status(403).json({ message: "Compte bloqué. Contactez le support VIT AUTO." });
    }

    // Verrouillage par compte (complète authLimiter, par IP — voir server.js) :
    // sans ça, un attaquant distribuant ses tentatives sur plusieurs IP ou
    // attendant simplement la fenêtre de 15 min n'a aucune résistance au
    // niveau du compte lui-même.
    // Le verrou ne bloque QUE l'adresse fautive (audit sécurité 2026-09) — ou
    // tout le monde en cas d'attaque distribuée (lockIp null). Auparavant il
    // était global : quiconque connaissait l'e-mail d'un partenaire ou d'un
    // admin — visible sur les fiches publiques — le tenait hors de son compte
    // en permanence en envoyant 5 mauvais mots de passe toutes les 15 minutes.
    // La victime n'avait aucun recours.
    if (user.lockUntil && user.lockUntil > new Date() && (!user.lockIp || user.lockIp === req.ip)) {
      const minutesLeft = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({ message: `Compte temporairement verrouillé après trop de tentatives. Réessayez dans ${minutesLeft} min.` });
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      const MAX_ATTEMPTS = 5;              // verrou ciblé sur l'adresse fautive
      const ESCALATION_ATTEMPTS = 30;      // au-delà : attaque distribuée → verrou global
      const LOCKOUT_MS = 15 * 60 * 1000;
      // $inc atomique : deux requêtes concurrentes (ex: double-clic, script
      // brute-force parallèle) incrémentent chacune leur propre valeur sans
      // écraser l'autre, contrairement à un read-then-write en JS.
      const updated = await User.findByIdAndUpdate(
        user._id,
        { $inc: { failedLoginAttempts: 1 } },
        { returnDocument: "after" }
      ).select("failedLoginAttempts");

      const attempts = updated.failedLoginAttempts;

      // Escalade : autant d'échecs consécutifs signale une attaque menée depuis
      // plusieurs adresses. Là seulement, le verrou devient global — et le
      // titulaire est prévenu, ce qui n'était jamais le cas auparavant.
      if (attempts >= ESCALATION_ATTEMPTS) {
        await User.updateOne({ _id: user._id }, { $set: { lockUntil: new Date(Date.now() + LOCKOUT_MS), lockIp: null } });
        await noterEvenementSecurite("force_brute", { req, user, details: { tentatives: attempts } });
        notifyBruteForceAttempt(user).catch(nonBloquant("authController"));
        return res.status(429).json({ message: "Compte temporairement verrouillé après trop de tentatives. Réessayez dans 15 min." });
      }

      // Verrou ciblé : ne gêne que l'adresse qui multiplie les tentatives.
      if (attempts % MAX_ATTEMPTS === 0) {
        await User.updateOne({ _id: user._id }, { $set: { lockUntil: new Date(Date.now() + LOCKOUT_MS), lockIp: req.ip } });
        await noterEvenementSecurite("verrou_appareil", { req, user, details: { tentatives: attempts } });
        return res.status(429).json({ message: "Trop de tentatives depuis cet appareil. Réessayez dans 15 min." });
      }
      return res.status(401).json({ message: "Identifiants invalides." });
    }

    // Mot de passe correct : réinitialise le compteur d'échecs.
    if (user.failedLoginAttempts || user.lockUntil) {
      await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0, lockUntil: null, lockIp: null } });
    }

    // RÈGLE : l'adresse e-mail est vérifiée UNE SEULE FOIS, à l'inscription.
    // Se connecter ne l'exige jamais.
    //
    // Un portillon avait été ajouté ici lors de l'audit de sécurité, au motif
    // qu'on pouvait s'inscrire avec l'adresse d'un tiers. Il était à la fois
    // redondant et contraire au dessein du projet : l'inscription est DÉJÀ
    // bloquante sur la saisie du code reçu par e-mail (Register.jsx, étape
    // « code », qui résiste même à un rechargement de page). La vérification a
    // donc bien lieu — au bon endroit, une seule fois — et la refaire à chaque
    // connexion n'ajoutait aucune sécurité, seulement des comptes légitimes
    // enfermés dehors le jour où un e-mail de confirmation se perd.
    //
    // En dev sans SMTP : auto-vérifier à la première connexion si pas encore fait
    if (!user.emailVerified && isDevNoSmtp()) {
      user.emailVerified = true;
      user.emailVerificationToken   = null;
      user.emailVerificationExpires = null;
    }

    // La vérification téléphone n'est jamais exigée à la connexion — voir
    // smsConfigured.js (SMS désactivé) : seule l'adresse e-mail est vérifiée, et
    // uniquement à l'inscription (lien envoyé une fois, voir register()). Se
    // connecter ne doit jamais exiger la saisie d'un code.

    // 2FA — si activé, retourner un challenge signé au lieu des tokens. Un
    // jeton dédié (pas le userId brut) preuve que le mot de passe a déjà été
    // vérifié : sans ça, /2fa/verify acceptait n'importe quel userId fourni
    // par l'appelant, permettant de compléter la connexion à un compte tiers
    // en connaissant seulement son secret TOTP (ou un code de secours fuité),
    // sans jamais avoir prouvé connaître le mot de passe.
    if (user.twoFactor?.enabled) {
      const challengeToken = jwt.sign(
        // `purpose` est REFUSÉ par authenticate (voir middleware/auth.js) :
        // ce jeton ne sert qu'à soumettre le code, jamais de session.
        // `tokenVersion` inclus pour qu'un changement ou une réinitialisation
        // de mot de passe invalide immédiatement un challenge en cours.
        { id: user._id, purpose: "2fa_challenge", tokenVersion: user.tokenVersion || 0 },
        JWT_SECRET(),
        { expiresIn: "10m" }
      );
      return res.json({
        requiresTwoFactor: true,
        challengeToken,
        message: "Code d'authentification requis.",
      });
    }

    // Mettre à jour lastLogin
    user.lastLogin = new Date();

    // Générer refresh token et l'enregistrer (max 5 devices)
    const refreshToken = signRefreshToken(user);
    user.refreshTokens = [...(user.refreshTokens || []).slice(-4), hashRefreshToken(refreshToken)];
    await user.save();
    await noterConnexion(req, user);

    const token = signJWT(user);

    res.json({
      user: safeUser(user),
      token,
      refreshToken,
    });
  } catch (err) {
    logger.error("login:", err);
    res.status(500).json({ message: "Erreur serveur lors de la connexion." });
  }
};

// ── Connexion / inscription via un fournisseur (Google, Apple) ────────────
// Le jeton du fournisseur est vérifié côté serveur (Google : google-auth-library ;
// Apple : clés publiques d'Apple, utils/verifierJetonApple.js) — seuls des
// identifiants publics sont nécessaires, jamais de secret. `majeur`/`country`
// ne sont envoyés que depuis Register.jsx : aucun fournisseur ne donne la date
// de naissance, indispensable à la vérification 18+ ci-dessous pour toute
// création de compte. Si le bouton est utilisé sur /login (pas de déclaration)
// et qu'aucun compte n'existe, on renvoie OAUTH_NO_ACCOUNT plutôt que de créer
// un compte sans cette vérification.
//
// `identite` = ce que le fournisseur a prouvé :
//   { fournisseur: "google"|"apple", libelle, champId: "googleId"|"appleId",
//     idExterne, email, emailVerifie, prenom, nom, photo }
async function connexionSociale(req, res, identite) {
  const { fournisseur, libelle, champId, idExterne, emailVerifie, prenom, nom, photo } = identite;
  const email = identite.email ? String(identite.email).toLowerCase() : null;
  const {
    birthDate: birthDateRaw, country: countryRaw, role: roleRaw,
    sellerType: sellerTypeRaw, activity: activityRaw, entityType: entityTypeRaw, rccm: rccmRaw,
  } = req.body;

  try {
    // Rattachement par e-mail seulement si le fournisseur l'a vérifié : sinon un
    // tiers pourrait déclarer l'adresse d'autrui et prendre son compte.
    const criteres = [{ [champId]: idExterne }];
    if (email && emailVerifie) criteres.push({ email });
    let user = await User.findOne({ $or: criteres });

    if (!user) {
      if (!email) {
        return res.status(400).json({ message: `Impossible de récupérer votre adresse e-mail depuis ${libelle}.` });
      }
      // Inscription seulement depuis le formulaire d'inscription, qui envoie la
      // déclaration de majorité (ou, ancienne version, la date de naissance).
      if (!birthDateRaw && req.body.majeur !== true) {
        return res.status(404).json({
          message: `Aucun compte associé à cette adresse ${libelle}. Merci de vous inscrire d'abord.`,
          code: "OAUTH_NO_ACCOUNT",
        });
      }
      // Une adresse déjà prise par un autre compte, non prouvée par le
      // fournisseur : on ne crée pas de doublon (index unique) ni ne rattache.
      if (await User.exists({ email })) {
        return res.status(409).json({ message: "Un compte existe déjà avec cette adresse. Connectez-vous avec votre mot de passe." });
      }

      const country = sanitize(countryRaw)?.toUpperCase() || null;
      if (country && !(await isValidCountryCode(country))) {
        return res.status(400).json({ message: "Pays invalide." });
      }

      const majorite = verifierMajorite(req.body);
      if (majorite.erreur) return res.status(majorite.erreur.status).json(majorite.erreur.corps);
      const { birthDate } = majorite;

      const allowedRoles = ["client", "partenaire"];
      const role = allowedRoles.includes(sanitize(roleRaw)) ? sanitize(roleRaw) : "client";
      const isPartner = role === "partenaire";

      const activityIn = sanitize(activityRaw);
      const entityTypeIn = sanitize(entityTypeRaw);
      const rccmIn = sanitize(rccmRaw);
      const legacySellerTypeIn = sanitize(sellerTypeRaw);
      const activity = ACTIVITIES.includes(activityIn) ? activityIn : null;
      let entityType = ENTITY_TYPES.includes(entityTypeIn) ? entityTypeIn : null;
      if (!entityType && ["particulier", "professionnel", "entreprise"].includes(legacySellerTypeIn)) {
        entityType = legacySellerTypeIn;
      }
      if (isPartner && (!activity || !entityType)) {
        return res.status(400).json({ message: "Activité et type de compte requis pour un partenaire." });
      }
      const sellerType = isPartner && entityType ? entityTypeToSellerType(entityType) : null;
      const randomPassword = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), PASSWORD_ROUNDS);

      user = await User.create({
        firstName: sanitize(prenom) || "Utilisateur",
        // Nom absent (Apple ne le transmet qu'à la toute première autorisation ;
        // certains comptes Google n'en ont pas) : « - » plutôt qu'une chaîne vide,
        // que le modèle refuse (lastName requis) — c'était une erreur 500. Le
        // nom se corrige ensuite dans le profil.
        lastName:  sanitize(nom) || "-",
        email,
        [champId]: idExterne,
        authProvider: fournisseur,
        birthDate,
        majeurDeclareLe: req.body.majeur === true ? new Date() : null,
        country,
        role,
        sellerType,
        partnerActivity: isPartner ? activity : null,
        entityType: isPartner ? entityType : null,
        ...(isPartner && rccmIn ? { business: { rccm: rccmIn } } : {}),
        password:      randomPassword,
        emailVerified: !!emailVerifie, // le fournisseur a déjà vérifié cette adresse
        profilePhoto:  photo || null,
        origineInscription: origineDepuisRequete(req.body.origine),
        // Inscription depuis la page d'inscription : cases cochées et
        // transmises. Depuis la page de connexion : pas encore — la fenêtre
        // de consentement les demandera (Layout, consentementAJour).
        ...(consentementComplet(req.body.consentements) ? { consentements: enregistrementConsentement(req) } : {}),
      });
    } else if (!user[champId]) {
      // Compte existant (mot de passe classique) avec le même e-mail — le
      // fournisseur vient de prouver cryptographiquement qu'il en est le
      // propriétaire : liaison sûre plutôt que de créer un doublon.
      user[champId] = idExterne;
      if (!user.emailVerified) user.emailVerified = true;
      await user.save();
    }

    if (!user.isActive) {
      return res.status(403).json({ message: "Compte bloqué. Contactez le support VIT AUTO." });
    }

    if (user.twoFactor?.enabled) {
      const challengeToken = jwt.sign(
        // `purpose` est REFUSÉ par authenticate (voir middleware/auth.js) :
        // ce jeton ne sert qu'à soumettre le code, jamais de session.
        // `tokenVersion` inclus pour qu'un changement ou une réinitialisation
        // de mot de passe invalide immédiatement un challenge en cours.
        { id: user._id, purpose: "2fa_challenge", tokenVersion: user.tokenVersion || 0 },
        JWT_SECRET(),
        { expiresIn: "10m" }
      );
      return res.json({
        requiresTwoFactor: true,
        challengeToken,
        message: "Code d'authentification requis.",
      });
    }

    user.lastLogin = new Date();
    const refreshToken = signRefreshToken(user);
    user.refreshTokens = [...(user.refreshTokens || []).slice(-4), hashRefreshToken(refreshToken)];
    await user.save();
    await noterConnexion(req, user);
    const token = signJWT(user);

    res.json({
      user: safeUser(user),
      token,
      refreshToken,
    });
  } catch (err) {
    logger.error(`oauth ${fournisseur}:`, err);
    res.status(500).json({ message: `Erreur serveur lors de l'authentification ${libelle}.` });
  }
}

// Google : site web (bouton Google) et app iOS (connexion native, 2026-12-15)
// — le jeton est accepté pour le client web comme pour le client iOS.
export const oauthGoogle = async (req, res) => {
  if (!process.env.GOOGLE_OAUTH_CLIENT_ID) {
    return res.status(503).json({ message: "La connexion Google n'est pas encore configurée." });
  }
  const { credential } = req.body;
  if (!credential) return res.status(400).json({ message: "Jeton Google manquant." });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: audiencesGoogle() });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ message: "Authentification Google invalide ou expirée." });
  }
  if (!payload?.email) {
    return res.status(400).json({ message: "Impossible de récupérer votre adresse e-mail depuis Google." });
  }

  return connexionSociale(req, res, {
    fournisseur: "google", libelle: "Google", champId: "googleId",
    idExterne: payload.sub, email: payload.email,
    // Comportement historique conservé : Google ne délivre un jeton que pour
    // une adresse qu'il gère ou a vérifiée.
    emailVerifie: true,
    prenom: payload.given_name, nom: payload.family_name, photo: payload.picture,
  });
};

// Apple (« Se connecter avec Apple », app iOS, 2026-12-15 — exigé par Apple
// dès qu'une connexion Google est proposée dans l'app). Apple ne transmet le
// nom qu'à la toute première autorisation : l'app le renvoie alors ici
// (firstName/lastName). L'adresse peut être un relais privé
// (…@privaterelay.appleid.com) — elle reçoit nos e-mails normalement.
export const oauthApple = async (req, res) => {
  const { identityToken, firstName, lastName } = req.body;
  if (!identityToken) return res.status(400).json({ message: "Jeton Apple manquant." });

  let identite;
  try {
    identite = await verifierJetonApple(identityToken);
  } catch {
    return res.status(401).json({ message: "Authentification Apple invalide ou expirée." });
  }

  return connexionSociale(req, res, {
    fournisseur: "apple", libelle: "Apple", champId: "appleId",
    idExterne: identite.sub, email: identite.email, emailVerifie: identite.emailVerifie,
    prenom: firstName, nom: lastName, photo: null,
  });
};

// ── Vérifier l'e-mail via token ───────────────────────────────────────────
export const verifyEmail = async (req, res) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ message: "Token manquant." });

  try {
    let user = await User.findOne({
      emailVerificationToken:   token,
      emailVerificationExpires: { $gt: new Date() },
    });

    if (!user) {
      // Beaucoup de clients mail (Gmail, Outlook Safe Links, filtres anti-spam
      // d'entreprise) préchargent automatiquement les liens d'un email dès sa
      // réception, AVANT que l'utilisateur ne clique lui-même. Si on invalide le
      // token dès le premier hit, le clic réel de l'utilisateur tombe toujours en
      // échec juste après. On ne le supprime donc plus (voir plus bas) — et ici,
      // si le token ne matche plus une demande active mais correspond à un compte
      // déjà vérifié, on traite quand même le clic comme un succès (idempotent).
      const alreadyVerified = await User.findOne({ emailVerificationToken: token, emailVerified: true });
      if (alreadyVerified) user = alreadyVerified;
    }

    if (!user) {
      return res.status(400).json({
        message: "Lien de vérification invalide ou expiré. Demandez un nouveau lien.",
      });
    }

    // Capturé AVANT la mise à jour : les clients mail préchargent parfois ce lien
    // plusieurs fois (voir commentaire ci-dessus) — sans ce garde-fou, chaque clic
    // répété sur le même lien créerait une notification "email vérifié" en double.
    const alreadyWasVerified = user.emailVerified;
    user.emailVerified = true;
    await user.save();

    if (!alreadyWasVerified) {
      try {
        const titre   = "✅ Email vérifié";
        const message = "Votre adresse email a été vérifiée avec succès. Votre compte est maintenant pleinement actif.";
        const notifDoc = await Notification.create({ user: user._id, type: "success", titre, message, lien: "/profile" });
        if (global._io) {
          global._io.to(`user_${user._id}`).emit("notification_new", {
            _id: notifDoc._id, type: "success", titre, message, lien: "/profile", lu: false, createdAt: notifDoc.createdAt,
          });
        }
      } catch (notifErr) {
        logger.error("Notification email vérifié (non bloquant):", notifErr.message);
      }
    }

    // Faille réelle corrigée (audit) : le token de vérification n'est jamais
    // supprimé (voir commentaire plus haut — préchargement des liens), donc le
    // repli "déjà vérifié" ci-dessus continue de matcher CE MÊME token
    // indéfiniment, même des mois après expiration. Renvoyer un JWT à CHAQUE
    // hit répété transformait ce lien en identifiant d'accès permanent, sans
    // mot de passe. On ne délivre donc un token que lors de la vérification
    // réelle (première fois) ; les hits suivants restent idempotents (succès)
    // mais sans ouvrir de session.
    res.json({
      message: "E-mail vérifié avec succès !",
      success: true,
      user:    safeUser(user),
      token:   alreadyWasVerified ? undefined : signJWT(user),
    });
  } catch (err) {
    logger.error("verifyEmail:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Vérifier le code de confirmation e-mail (bloquant à l'inscription) ────
// Contrepartie "code" de verifyEmail (lien) — voir Register.jsx : c'est cet
// endpoint qui débloque la suite du parcours d'inscription. Route protégée
// (req.user) car register() délivre déjà un JWT — même patron que
// verifyPhoneOtp, jamais de userId pris depuis le corps de la requête.
export const verifyEmailCode = async (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ message: "Code requis." });

  try {
    const user = req.user;
    if (user.emailVerified) {
      return res.json({ message: "E-mail déjà vérifié.", success: true, user: safeUser(user) });
    }
    if (!user.emailVerificationCode) {
      return res.status(400).json({ message: "Aucun code en attente. Demandez-en un nouveau." });
    }
    if (!user.emailVerificationCodeExpires || user.emailVerificationCodeExpires < new Date()) {
      return res.status(400).json({ message: "Code expiré. Demandez un nouveau code." });
    }
    const valid = await bcrypt.compare(String(code).trim(), user.emailVerificationCode);
    if (!valid) return res.status(400).json({ message: "Code incorrect." });

    user.emailVerified                = true;
    user.emailVerificationCode        = null;
    user.emailVerificationCodeExpires = null;
    user.emailVerificationToken       = null;
    user.emailVerificationExpires     = null;
    await user.save();

    try {
      const titre   = "✅ Email vérifié";
      const message = "Votre adresse email a été vérifiée avec succès. Votre compte est maintenant pleinement actif.";
      const notifDoc = await Notification.create({ user: user._id, type: "success", titre, message, lien: "/profile" });
      if (global._io) {
        global._io.to(`user_${user._id}`).emit("notification_new", {
          _id: notifDoc._id, type: "success", titre, message, lien: "/profile", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    } catch (notifErr) {
      logger.error("Notification email vérifié (non bloquant):", notifErr.message);
    }

    const jwtToken = signJWT(user);
    res.json({ message: "E-mail vérifié avec succès !", success: true, user: safeUser(user), token: jwtToken });
  } catch (err) {
    logger.error("verifyEmailCode:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Renvoyer un nouveau code de confirmation e-mail ────────────────────────
export const resendEmailCode = async (req, res) => {
  try {
    const user = req.user;
    if (user.emailVerified) {
      return res.json({ message: "E-mail déjà vérifié.", alreadyVerified: true });
    }
    if (!user.email) return res.status(400).json({ message: "Aucune adresse e-mail sur ce compte." });

    const code = crypto.randomInt(100000, 1000000).toString();
    user.emailVerificationCode        = await bcrypt.hash(code, CODE_ROUNDS);
    user.emailVerificationCodeExpires = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    const verifyUrl = `${APP_URL()}/verify-email?token=${user.emailVerificationToken || ""}`;
    dispatch.emailVerification(user.email, user._id.toString(), verifyUrl, user.firstName, code).catch(nonBloquant("authController"));

    res.json({ message: `Nouveau code envoyé à ${user.email}.` });
  } catch (err) {
    logger.error("resendEmailCode:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Confirmer un changement d'e-mail (lien envoyé à la NOUVELLE adresse) ──
// Voir usersController.requestEmailChange — l'ancienne adresse n'est jamais
// modifiée avant cette confirmation.
export const confirmEmailChange = async (req, res) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ message: "Token manquant." });

  try {
    const user = await User.findOne({
      pendingEmailToken:   token,
      pendingEmailExpires: { $gt: new Date() },
    });
    if (!user) {
      return res.status(400).json({
        message: "Lien de confirmation invalide ou expiré. Relancez la demande de changement d'e-mail.",
      });
    }

    user.email               = user.pendingEmail;
    user.emailVerified        = true;
    user.pendingEmail         = null;
    user.pendingEmailToken    = null;
    user.pendingEmailExpires  = null;
    await user.save();

    try {
      const titre   = "✅ Adresse e-mail mise à jour";
      const message = `Votre adresse e-mail de connexion est désormais ${user.email}.`;
      const notifDoc = await Notification.create({ user: user._id, type: "success", titre, message, lien: "/profile" });
      if (global._io) {
        global._io.to(`user_${user._id}`).emit("notification_new", {
          _id: notifDoc._id, type: "success", titre, message, lien: "/profile", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    } catch (notifErr) {
      logger.error("Notification changement email (non bloquant):", notifErr.message);
    }

    const jwtToken = signJWT(user);
    res.json({
      message: "Adresse e-mail mise à jour avec succès !",
      success: true,
      user:    safeUser(user),
      token:   jwtToken,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Cette adresse e-mail est déjà utilisée par un autre compte." });
    }
    logger.error("confirmEmailChange:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Renvoyer l'e-mail de vérification ────────────────────────────────────
export const resendVerification = async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: "E-mail requis." });

  // Réponse générique systématique (compte inexistant ou déjà vérifié) — même
  // principe que forgotPassword : un 404 différencié ici permettait de sonder
  // l'existence d'un compte par adresse e-mail.
  const genericRes = () => res.json({ message: "Si un compte existe avec cette adresse, un nouveau lien a été envoyé." });
  try {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || user.emailVerified) return genericRes();

    const token = makeToken();
    user.emailVerificationToken   = token;
    user.emailVerificationExpires = new Date(Date.now() + VERIFY_TTL);
    await user.save();

    const verifyUrl = `${APP_URL()}/verify-email?token=${token}`;
    await dispatch.emailVerification(user.email, user._id.toString(), verifyUrl, user.firstName).catch(nonBloquant("authController"));

    genericRes();
  } catch (err) {
    logger.error("resendVerification:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Profil connecté ───────────────────────────────────────────────────────
export const getMe = async (req, res) => {
  try {
    res.json({ user: safeUser(req.user) });
  } catch (err) {
    logger.error("getMe:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Changer le mot de passe (connecté) ───────────────────────────────────
export const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: "Mot de passe actuel et nouveau requis." });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ message: "Le nouveau mot de passe doit contenir au moins 8 caractères." });
  }
  try {
    const user = await User.findById(req.user._id);
    const isValid = await bcrypt.compare(currentPassword, user.password);
    if (!isValid) {
      // Bug réel corrigé (audit) : un compte créé via Google (authController.oauthGoogle)
      // a un mot de passe aléatoire, jamais connu de l'utilisateur — cette
      // vérification échoue alors TOUJOURS, le piégeant sans qu'il comprenne
      // pourquoi (message générique identique à un vrai mauvais mot de passe).
      // Le chemin de contournement existe déjà (mot de passe oublié, voir
      // User.js) mais n'était pas mentionné ici.
      if (["google", "apple"].includes(user.authProvider)) {
        return res.status(401).json({
          message: `Ce compte a été créé via ${user.authProvider === "apple" ? "Apple" : "Google"} et n'a pas de mot de passe classique. Utilisez « Mot de passe oublié » sur la page de connexion pour en définir un, puis réessayez.`,
          code: "GOOGLE_ACCOUNT_NO_PASSWORD",
        });
      }
      return res.status(401).json({ message: "Mot de passe actuel incorrect." });
    }

    user.password = await bcrypt.hash(newPassword, PASSWORD_ROUNDS);
    user.refreshTokens = [];
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    // tokenVersion invalide tout JWT émis avant ce changement (y compris un
    // éventuel token volé) — mais casserait aussi la session en cours de
    // l'appelant lui-même s'il continuait à utiliser son ancien token. On lui
    // renvoie donc immédiatement un nouveau token à jour.
    res.json({ message: "Mot de passe modifié avec succès.", token: signJWT(user) });
  } catch (err) {
    logger.error("changePassword:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Déconnecter tous les autres appareils (garde la session courante) ────
// Réutilise le même mécanisme que changePassword (tokenVersion) — aucun
// changement de schéma nécessaire. Contrairement à changePassword, aucune
// donnée sensible n'est modifiée : pas de re-confirmation de mot de passe.
export const logoutOtherSessions = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });

    user.refreshTokens = [];
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    // Réémet un token pour la session courante — sinon l'appelant se
    // déconnecterait lui-même à sa prochaine requête (même mécanisme que
    // changePassword ci-dessus).
    res.json({ message: "Déconnecté de tous les autres appareils.", token: signJWT(user) });
  } catch (err) {
    logger.error("logoutOtherSessions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── DEV UNIQUEMENT : vérifier un compte sans email ───────────────────────
export const devVerify = async (req, res) => {
  // Bloqué en production ET si SMTP est configuré (environnement "vrai")
  const isDevOnly = process.env.NODE_ENV !== "production" &&
    !(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  if (!isDevOnly) {
    return res.status(404).json({ message: "Route non disponible." });
  }
  const { email } = req.params;
  try {
    const user = await User.findOneAndUpdate(
      { email: decodeURIComponent(email).toLowerCase() },
      { emailVerified: true, emailVerificationToken: null, emailVerificationExpires: null },
      { returnDocument: "after" }
    );
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    const token = signJWT(user);
    logger.info("[DEV] Email vérifié manuellement", { email: user.email });
    res.json({ message: `Email vérifié pour ${user.email}. Vous pouvez vous connecter.`, token, user: safeUser(user) });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Mot de passe oublié ───────────────────────────────────────────────────
// Par email (lien) ou par téléphone (OTP Twilio Verify), selon le canal du compte —
// identifier unique en entrée (voir ForgotPassword.jsx).
export const forgotPassword = async (req, res) => {
  const identifier = sanitize(req.body.identifier)?.trim();
  if (!identifier) return res.status(400).json({ message: "Email ou téléphone requis." });

  const isEmailLike = identifier.includes("@");
  const generic = { message: "Si ce compte existe, un code ou un lien a été envoyé." };

  try {
    const user = await User.findOne(isEmailLike ? { email: identifier.toLowerCase() } : { phone: identifier });
    // Toujours répondre OK pour ne pas révéler l'existence d'un compte
    if (!user) return res.json(generic);

    if (isEmailLike) {
      const token = makeToken();
      // Seul le HACHÉ est persisté ; la valeur en clair ne quitte le serveur que
      // dans le lien envoyé par e-mail à la personne concernée.
      user.passwordResetToken   = hashResetToken(token);
      user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000); // 1h
      await user.save();

      const resetUrl = `${APP_URL()}/reset-password?token=${token}`;
      dispatch.passwordReset(user.email, user._id.toString(), resetUrl, user.firstName).catch(nonBloquant("authController"));
    } else if (twilioVerifyConfigured()) {
      await sendVerification(user.phone).catch((err) => logger.error("forgotPassword (Twilio Verify):", err.message));
    }

    res.json(generic);
  } catch (err) {
    logger.error("forgotPassword:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Envoi SMS — fonction commune (Africa's Talking → Twilio → console) ───
async function sendSmsOtp(phoneNumber, otp) {
  const message = `VIT AUTO — Votre code de vérification : ${otp}. Valable 10 minutes. Ne le partagez jamais.`;

  // ── 1. Africa's Talking (priorité — Afrique de l'Ouest) ──────────────
  if (process.env.AT_USERNAME && process.env.AT_API_KEY &&
      process.env.AT_API_KEY !== "atsk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx") {
    try {
      const AfricasTalking = (await import("africastalking")).default;
      const at = AfricasTalking({ username: process.env.AT_USERNAME, apiKey: process.env.AT_API_KEY });
      const result = await at.SMS.send({
        to:      [phoneNumber],
        message,
        from:    process.env.AT_SENDER_ID || "VIT-AUTO",
      });
      logger.info("SMS envoyé via Africa's Talking", { phoneNumber });
      return { sent: true, provider: "africastalking", result };
    } catch (err) {
      logger.error("Africa's Talking SMS error:", err.message);
    }
  }

  // ── 2. Twilio (fallback international) ───────────────────────────────
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_FROM) {
    try {
      const { default: twilio } = await import("twilio");
      const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
      await client.messages.create({ body: message, from: process.env.TWILIO_PHONE_FROM, to: phoneNumber });
      logger.info("SMS envoyé via Twilio", { phoneNumber });
      return { sent: true, provider: "twilio" };
    } catch (err) {
      logger.error("Twilio SMS error:", err.message);
    }
  }

  // ── 3. Fallback console (dev uniquement — jamais en production) ──────
  if (process.env.NODE_ENV !== "production") {
    logger.info(`[SMS DEV] code OTP simulé`, { maskedPhone: phoneNumber.slice(0, -4).replace(/./g, "*") + "****" });
  }
  return { sent: false, provider: "console" };
}

// ── Envoyer OTP téléphone ─────────────────────────────────────────────────
// Twilio Verify (prioritaire s'il est configuré) génère et gère lui-même le code
// — on ne stocke plus rien localement pour ce provider. Le flux OTP maison
// (génération + hash bcrypt) n'est conservé que pour Africa's Talking / dev.
export const sendPhoneOtp = async (req, res) => {
  // Coupe-circuit AVANT toute lecture/écriture en base : sans ce garde, cet
  // endpoint non authentifié restait exploitable même SMS désactivé — un
  // appelant connaissant (ou devinant) le numéro de téléphone d'un compte tiers
  // pouvait quand même déclencher user.phoneVerified=false + génération d'un
  // OTP stocké en base pour ce compte, avant même de savoir qu'aucun SMS ne
  // sera jamais délivré (voir smsConfigured.js — interrupteur SMS_ENABLED).
  if (!smsConfigured()) {
    return res.status(503).json({
      message: "Le service d'envoi de SMS est momentanément indisponible. Contactez le support VIT AUTO (contact@vit-auto.com) pour vérifier votre compte.",
      smsUnavailable: true,
    });
  }

  const { phone } = req.body;
  const target = phone?.trim();
  if (!target) return res.status(400).json({ message: "Numéro de téléphone requis." });

  try {
    // Toujours le compte de l'appelant authentifié (jamais un `userId` fourni
    // dans le corps de la requête) — sinon n'importe qui connaissant l'ID d'un
    // compte tiers pouvait déclencher l'envoi d'un OTP vers SON téléphone à lui
    // et réinitialiser son statut phoneVerified, sans jamais être ce compte.
    const user = req.user;
    if (user.phoneVerified && user.phone === target) {
      return res.json({ message: "Téléphone déjà vérifié.", alreadyVerified: true });
    }

    if (target) user.phone = target;
    user.phoneVerified = false;

    if (twilioVerifyConfigured()) {
      await user.save();
      const result = await sendVerification(target);
      if (!result.sent) {
        logger.error("sendPhoneOtp (Twilio Verify): échec envoi", { phone: target, error: result.error });
        return res.status(503).json({
          message: "Le service d'envoi de SMS est momentanément indisponible. Contactez le support VIT AUTO (contact@vit-auto.com) pour vérifier votre compte.",
          smsUnavailable: true,
        });
      }
      return res.json({
        message:  `✅ Code envoyé par SMS au ${target}. Vérifiez vos messages.`,
        provider: "twilio_verify",
      });
    }

    // ── Flux OTP maison (Africa's Talking / dev console) ─────────────────
    const otp     = crypto.randomInt(100000, 1000000).toString();
    const otpHash = await bcrypt.hash(otp, CODE_ROUNDS);
    user.phoneOtp        = otpHash;
    user.phoneOtpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 min
    await user.save();

    const smsResult = await sendSmsOtp(target, otp);
    const isDev = process.env.NODE_ENV !== "production";

    // Ne JAMAIS répondre "code envoyé" si ce n'est pas vrai — l'utilisateur resterait
    // sinon bloqué à attendre indéfiniment un SMS qui n'arrivera jamais, sans recours.
    if (!smsResult.sent && !isDev) {
      logger.error("sendPhoneOtp: aucun provider SMS fonctionnel en production", { phone: target });
      return res.status(503).json({
        message: "Le service d'envoi de SMS est momentanément indisponible. Contactez le support VIT AUTO (contact@vit-auto.com) pour vérifier votre compte.",
        smsUnavailable: true,
      });
    }

    res.json({
      message:  smsResult.sent
        ? `✅ Code envoyé par SMS au ${target}. Vérifiez vos messages.`
        : `[DEV] Aucun provider SMS configuré. Code visible dans le terminal serveur.`,
      provider: smsResult.provider,
      // En dev : retourner le code en clair pour faciliter les tests
      devOtp:   isDev ? otp : undefined,
    });
  } catch (err) {
    logger.error("sendPhoneOtp:", err);
    res.status(500).json({ message: "Erreur lors de l'envoi du SMS." });
  }
};

// ── Vérifier OTP téléphone ────────────────────────────────────────────────
export const verifyPhoneOtp = async (req, res) => {
  if (!smsConfigured()) {
    return res.status(503).json({ message: "Le service de vérification par SMS est momentanément indisponible.", smsUnavailable: true });
  }

  const { otp } = req.body;
  if (!otp) return res.status(400).json({ message: "Code OTP requis." });

  try {
    // Même principe que sendPhoneOtp — jamais un userId fourni par le client.
    const user = req.user;
    if (user.phoneVerified) return res.json({ message: "Téléphone déjà vérifié.", success: true });

    let otpValid;
    if (twilioVerifyConfigured()) {
      // Toujours le numéro du compte (posé par sendPhoneOtp/register) : un
      // numéro fourni dans la requête permettait de valider un AUTRE numéro
      // que celui enregistré sur le compte.
      const check = await checkVerification(user.phone, otp);
      otpValid = check.valid;
      if (!otpValid) return res.status(400).json({ message: "Code OTP incorrect ou expiré." });
    } else {
      otpValid = user.phoneOtp && await bcrypt.compare(otp, user.phoneOtp);
      if (!otpValid) {
        return res.status(400).json({ message: "Code OTP incorrect." });
      }
      if (!user.phoneOtpExpires || user.phoneOtpExpires < new Date()) {
        return res.status(400).json({ message: "Code OTP expiré. Demandez un nouveau code." });
      }
    }

    user.phoneVerified   = true;
    user.phoneOtp        = null;
    user.phoneOtpExpires = null;
    await user.save();

    const token = signJWT(user);
    res.json({ message: "Téléphone vérifié avec succès !", success: true, user: safeUser(user), token });
  } catch (err) {
    logger.error("verifyPhoneOtp:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Validation identité (double-check serveur) ────────────────────────────
export const validateIdentity = async (req, res) => {
  try {
    const { type, number, expiryDate } = req.body;
    if (!type || !number) {
      return res.status(400).json({ valid: false, message: "Type et numéro de document requis." });
    }

    const result = serverValidateIdentity(type, number, expiryDate || null);

    if (!result.valid) {
      // Log les tentatives suspectes
      if (result.fraud) {
        // Le numéro lui-même n'est plus écrit dans les journaux (donnée personnelle).
        await noterEvenementSecurite("fraude_identite", { req, details: { typeDocument: type } });
      }
      return res.status(422).json(result);
    }

    res.json({ valid: true, country: result.country, message: "Document valide." });
  } catch (err) {
    logger.error("validateIdentity:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Refresh Token ─────────────────────────────────────────────────────────
export const refreshToken = async (req, res) => {
  const { refreshToken: token } = req.body;
  if (!token) return res.status(401).json({ message: "Refresh token manquant." });

  try {
    const decoded = jwt.verify(token, REFRESH_SECRET(), JWT_VERIFY_OPTIONS);
    const user = await User.findById(decoded.id);

    if (!user || !user.isActive) {
      return res.status(401).json({ message: "Utilisateur invalide." });
    }
    const tokenHash = hashRefreshToken(token);

    // REVENDICATION ATOMIQUE du jeton (bug réel, 2026-09-12). L'ancienne
    // rotation lisait la liste, la filtrait en mémoire et la RÉÉCRIVAIT
    // entière : deux sessions du même compte (téléphone + ordinateur, ou deux
    // onglets) rafraîchissant au même instant s'écrasaient l'une l'autre —
    // le jeton fraîchement émis à la première était perdu, son rafraîchissement
    // suivant ne le trouvait plus, et la détection de rejeu ci-dessous fermait
    // TOUTES les sessions du compte. Déconnexions « au hasard » sur tous les
    // appareils, et jusqu'à trois fois de suite lors d'une même vérification.
    // `$pull` conditionné à la présence du jeton : un seul appel peut le
    // retirer, et rien d'autre dans la liste n'est touché.
    const revendique = await User.findOneAndUpdate(
      { _id: user._id, refreshTokens: tokenHash },
      { $pull: { refreshTokens: tokenHash } },
      { returnDocument: "before" }
    );
    if (!revendique) {
      // DÉTECTION DE RÉUTILISATION (audit sécurité 2026-09). La rotation était
      // bien en place, mais un jeton déjà consommé renvoyait un simple 401 : un
      // attaquant ayant volé un refresh token et l'utilisant AVANT la victime
      // obtenait une chaîne de sessions parallèle, la victime était seulement
      // déconnectée et se reconnectait — personne ne détectait l'intrusion.
      //
      // Un jeton valide cryptographiquement mais absent de la liste ne peut
      // signifier qu'une chose : il a déjà été échangé. Soit c'est un rejeu, et
      // la session est compromise. On révoque alors TOUTE la famille — toutes
      // les sessions du compte — et on prévient le titulaire. C'est la
      // contre-mesure standard qui manquait à un mécanisme par ailleurs correct.
      if (user.refreshTokens?.length) {
        await User.updateOne(
          { _id: user._id },
          { $set: { refreshTokens: [] }, $inc: { tokenVersion: 1 } }
        );
        await noterEvenementSecurite("rejeu_jeton", { req, user });
        notifyBruteForceAttempt(user).catch(nonBloquant("authController"));
        return res.status(401).json({
          message: "Session compromise : toutes vos sessions ont été fermées par sécurité. Reconnectez-vous.",
          code: "REFRESH_TOKEN_REUSE",
        });
      }
      return res.status(401).json({ message: "Refresh token révoqué ou invalide." });
    }

    // Rotation : l'ancien jeton a été retiré atomiquement ci-dessus, le
    // nouveau est ajouté de même — `$slice: -5` conserve les cinq plus récents
    // (max 5 appareils), sans jamais réécrire la liste entière.
    const newRefreshToken = signRefreshToken(user);
    await User.updateOne(
      { _id: user._id },
      { $push: { refreshTokens: { $each: [hashRefreshToken(newRefreshToken)], $slice: -5 } } }
    );

    const newAccessToken = signJWT(user);
    res.json({ token: newAccessToken, refreshToken: newRefreshToken });
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Refresh token expiré. Reconnectez-vous." });
    }
    return res.status(401).json({ message: "Refresh token invalide." });
  }
};

// ── Révoquer refresh token (déconnexion) ─────────────────────────────────
export const revokeRefreshToken = async (req, res) => {
  const { refreshToken: token } = req.body;
  if (!token) return res.status(400).json({ message: "Token requis." });

  // Faille réelle corrigée (audit) : seul le refresh token était révoqué ici —
  // le JWT d'accès en cours (jusqu'à 7 jours de validité) restait pleinement
  // utilisable après une déconnexion volontaire, y compris s'il avait fuité
  // (poste public, XSS). On révoque en plus CE token précis (par jti, voir
  // tokenRevocation.js) sans toucher aux autres appareils de l'utilisateur.
  const accessToken = req.headers.authorization?.split(" ")[1];
  if (accessToken) {
    try {
      const decodedAccess = jwt.decode(accessToken);
      if (decodedAccess?.jti && decodedAccess?.exp) {
        await revokeAccessToken(decodedAccess.jti, decodedAccess.exp);
      }
    } catch { /* best-effort — ne bloque jamais la déconnexion */ }
  }

  try {
    const decoded = jwt.verify(token, REFRESH_SECRET(), JWT_VERIFY_OPTIONS);
    await User.findByIdAndUpdate(decoded.id, {
      $pull: { refreshTokens: hashRefreshToken(token) },
    });
    res.json({ message: "Token révoqué avec succès." });
  } catch {
    res.json({ message: "Token révoqué (ou déjà invalide)." });
  }
};

// ── Réinitialisation du mot de passe ──────────────────────────────────────
// Deux chemins : { token, password } (lien email) ou { phone, otp, password }
// (OTP Twilio Verify) — voir forgotPassword() ci-dessus.
export const resetPassword = async (req, res) => {
  const { token, phone, otp, password } = req.body;
  if (!password || password.length < 8) {
    return res.status(400).json({ message: "Le mot de passe doit contenir au moins 8 caractères." });
  }
  if (!token && !(phone && otp)) {
    return res.status(400).json({ message: "Token ou (téléphone + code) requis." });
  }

  try {
    let user;

    if (token) {
      user = await User.findOne({
        passwordResetToken:   hashResetToken(token),
        passwordResetExpires: { $gt: new Date() },
      });
      if (!user) {
        return res.status(400).json({ message: "Lien invalide ou expiré. Recommencez la procédure." });
      }
    } else {
      const target = phone.trim();
      user = await User.findOne({ phone: target });
      if (!user) {
        return res.status(400).json({ message: "Code invalide ou expiré. Recommencez la procédure." });
      }
      const check = twilioVerifyConfigured()
        ? await checkVerification(target, otp)
        : { valid: false };
      if (!check.valid) {
        return res.status(400).json({ message: "Code invalide ou expiré. Recommencez la procédure." });
      }
    }

    user.password             = await bcrypt.hash(password, PASSWORD_ROUNDS);
    user.passwordResetToken   = null;
    user.passwordResetExpires = null;
    user.refreshTokens        = [];
    user.tokenVersion         = (user.tokenVersion || 0) + 1;
    await user.save();

    res.json({ message: "Mot de passe réinitialisé avec succès. Vous pouvez vous connecter.", success: true });
  } catch (err) {
    logger.error("resetPassword:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// 2FA — Authentification à deux facteurs (TOTP — Google Authenticator)
// ══════════════════════════════════════════════════════════════════════════════

function buildTotp(secret, email) {
  return new OTPAuth.TOTP({
    issuer:    "VIT AUTO",
    label:     email,
    algorithm: "SHA1",
    digits:    6,
    period:    30,
    secret:    OTPAuth.Secret.fromBase32(secret),
  });
}

// POST /api/auth/2fa/setup — Génère secret + QR code (sans activer)
export const setup2FA = async (req, res) => {
  try {
    // req.user (posé par le middleware authenticate) exclut volontairement
    // twoFactor.secret et password de sa projection — on doit donc recharger
    // l'utilisateur ici (même pattern que changePassword) pour pouvoir écrire
    // ces champs sans les écraser par inadvertance à partir d'un objet où ils
    // sont déjà `undefined`.
    const user = await User.findById(req.user._id);
    if (user.twoFactor?.enabled) {
      return res.status(400).json({ message: "2FA déjà activé." });
    }

    // Générer un nouveau secret
    const secret = new OTPAuth.Secret({ size: 20 }).base32;
    const totp   = buildTotp(secret, user.email);
    const qrUrl  = await QRCode.toDataURL(totp.toString());

    // Stocker temporairement (non encore activé) — chiffré au repos (même
    // utilitaire que les données KYC, voir fieldEncryption.js). Bug de
    // sécurité réel corrigé (audit) : ce secret TOTP était écrit en clair en
    // base malgré le commentaire du schéma (User.js) affirmant le contraire
    // — une fuite de base aurait permis de régénérer les codes 2FA de tout
    // compte, contournant entièrement le second facteur.
    user.twoFactor = { ...user.twoFactor, secret: encryptField(secret), enabled: false };
    await user.save();

    res.json({
      secret,
      qrCode:  qrUrl,
      message: "Scannez le QR code avec Google Authenticator puis activez le 2FA.",
    });
  } catch (err) {
    logger.error("setup2FA:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /api/auth/2fa/enable — Active le 2FA après vérification du premier code
export const enable2FA = async (req, res) => {
  try {
    const { token } = req.body;
    // Bug réel trouvé en test E2E : req.user n'a jamais twoFactor.secret (exclu
    // par authenticate(), voir commentaire dans setup2FA) — avec `req.user`
    // directement, cette vérification échouait TOUJOURS, même juste après un
    // /2fa/setup réussi, rendant l'activation du 2FA impossible pour quiconque.
    const user = await User.findById(req.user._id);

    if (!user.twoFactor?.secret) {
      return res.status(400).json({ message: "Lancez d'abord /2fa/setup." });
    }
    if (user.twoFactor.enabled) {
      return res.status(400).json({ message: "2FA déjà activé." });
    }

    const totp  = buildTotp(decryptField(user.twoFactor.secret), user.email);
    const delta = totp.validate({ token, window: 1 });
    if (delta === null) {
      return res.status(400).json({ message: "Code invalide. Réessayez." });
    }

    // Générer 10 codes de secours (hashés)
    const rawCodes     = Array.from({ length: 10 }, () => crypto.randomBytes(4).toString("hex").toUpperCase());
    const hashedCodes  = await Promise.all(rawCodes.map((c) => bcrypt.hash(c, CODE_ROUNDS)));

    user.twoFactor.enabled    = true;
    user.twoFactor.enabledAt  = new Date();
    user.twoFactor.backupCodes = hashedCodes.map((h) => ({ code: h, used: false }));
    await user.save();

    res.json({
      message:     "2FA activé avec succès.",
      backupCodes: rawCodes,  // affichés UNE SEULE fois
    });
  } catch (err) {
    logger.error("enable2FA:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /api/auth/2fa/verify — Complète la connexion après challenge 2FA
export const verify2FA = async (req, res) => {
  try {
    const { challengeToken, token } = req.body;
    if (!challengeToken || !token) return res.status(400).json({ message: "challengeToken et token requis." });

    let decoded;
    try {
      decoded = jwt.verify(challengeToken, JWT_SECRET(), JWT_VERIFY_OPTIONS);
    } catch {
      return res.status(401).json({ message: "Session de connexion expirée. Reconnectez-vous." });
    }
    if (decoded.purpose !== "2fa_challenge") return res.status(401).json({ message: "Jeton invalide." });

    const user = await User.findById(decoded.id);
    if (!user || !user.isActive) return res.status(401).json({ message: "Utilisateur introuvable." });
    if (!user.twoFactor?.enabled) return res.status(400).json({ message: "2FA non activé." });
    // Le défi reste valable 10 minutes : sans ce contrôle, un compte verrouillé
    // pendant ce temps continuait d'accepter des essais de code.
    if (user.lockUntil && user.lockUntil > new Date()) {
      return res.status(429).json({ message: "Compte temporairement verrouillé après trop de tentatives. Réessayez dans 15 min." });
    }

    const totp  = buildTotp(decryptField(user.twoFactor.secret), user.email);
    const delta = totp.validate({ token, window: 1 });

    // Tenter les codes de secours si TOTP échoue — Array.prototype.findIndex n'attend
    // jamais un prédicat async (il retourne toujours une Promise, donc toujours "truthy"),
    // ce qui validait N'IMPORTE QUEL code : boucle explicite avec await à la place.
    if (delta === null) {
      const backupCodes = user.twoFactor.backupCodes || [];
      let codeIdx = -1;
      for (let i = 0; i < backupCodes.length; i++) {
        if (!backupCodes[i].used && await bcrypt.compare(token, backupCodes[i].code)) {
          codeIdx = i;
          break;
        }
      }
      if (codeIdx < 0) {
        // Compteur d'échecs PAR COMPTE (2026-12-29) : seul le limiteur par
        // adresse freinait les essais — un attaquant qui change d'adresse
        // pouvait enchaîner les codes à 6 chiffres. 5 codes faux = 15 min de
        // verrou, comme pour le mot de passe.
        const apres = await User.findByIdAndUpdate(user._id, { $inc: { failedLoginAttempts: 1 } }, { returnDocument: "after" }).select("failedLoginAttempts");
        if ((apres?.failedLoginAttempts || 0) >= 5) {
          await User.updateOne({ _id: user._id }, { $set: { lockUntil: new Date(Date.now() + 15 * 60 * 1000), lockIp: null, failedLoginAttempts: 0 } });
          await noterEvenementSecurite("verrou_2fa", { req, user });
          return res.status(429).json({ message: "Compte temporairement verrouillé après trop de codes faux. Réessayez dans 15 min." });
        }
        await noterEvenementSecurite("code_2fa_refuse", { req, user });
        return res.status(401).json({ message: "Code invalide." });
      }
      user.twoFactor.backupCodes[codeIdx].used = true;
    }

    user.lastLogin = new Date();
    user.failedLoginAttempts = 0;
    const refreshToken = signRefreshToken(user);
    user.refreshTokens = [...(user.refreshTokens || []).slice(-4), hashRefreshToken(refreshToken)];
    await user.save();
    await noterConnexion(req, user);

    res.json({
      user: safeUser(user),
      token: signJWT(user),
      refreshToken,
    });
  } catch (err) {
    logger.error("verify2FA:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /api/auth/2fa/disable — Désactive le 2FA (mot de passe requis)
export const disable2FA = async (req, res) => {
  try {
    const { password } = req.body;
    // req.user.password est aussi exclu par authenticate() (voir setup2FA) —
    // bcrypt.compare(password, undefined) aurait toujours échoué.
    const user = await User.findById(req.user._id);

    if (!user.twoFactor?.enabled) {
      return res.status(400).json({ message: "2FA non activé." });
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      // Même correctif que changePassword — voir le commentaire là-bas.
      if (["google", "apple"].includes(user.authProvider)) {
        return res.status(401).json({
          message: `Ce compte a été créé via ${user.authProvider === "apple" ? "Apple" : "Google"} et n'a pas de mot de passe classique. Utilisez « Mot de passe oublié » sur la page de connexion pour en définir un, puis réessayez.`,
          code: "GOOGLE_ACCOUNT_NO_PASSWORD",
        });
      }
      return res.status(401).json({ message: "Mot de passe incorrect." });
    }

    user.twoFactor = { enabled: false, secret: null, backupCodes: [], enabledAt: null };
    await user.save();

    res.json({ message: "2FA désactivé." });
  } catch (err) {
    logger.error("disable2FA:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
