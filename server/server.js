// Plafond global des find() sans limite — DOIT rester le premier import
// (voir utils/plafondRequetes.js : s'applique aux schémas compilés ensuite).
import "./utils/plafondRequetes.js";
import { pathToFileURL } from "url";
import express from "express";
import compression from "compression";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";
import rateLimit, { estLecture } from "./utils/limiteDebit.js"; // plafond ×N si relayé par Vercel
import mongoSanitize from "express-mongo-sanitize";
import { noterEvenementSecurite } from "./utils/journalSecurite.js";
import { langueReponse } from "./middleware/langueReponse.js";
import masquerErreursInternes from "./middleware/masquerErreursInternes.js";
import connectDB from "./config/db.js";
import logger from "./utils/logger.js";
import { makeRateLimitStore } from "./utils/rateLimitStore.js";
import { runOnceMigration } from "./utils/runOnceMigration.js";
import { initSentry, sentryRequestHandler, sentryTracingHandler, sentryErrorHandler, captureException } from "./config/sentry.js";
import { initQueues, isReady as isQueuesReady, getQueueStats } from "./queue/index.js";
import { startPartnerReminderScheduler } from "./utils/partnerReminders.js";
import { startPublicationScheduler } from "./utils/publicationPlanifiee.js";
import { startMonthlyReportScheduler } from "./utils/monthlyPartnerReport.js";
import { startBookingReminderScheduler } from "./utils/bookingReminders.js";
import { startPartnerResponseScheduler } from "./utils/partnerResponseReminders.js";
import { startExpirationReservationsIE } from "./services/expirationReservationsIE.js";
import { startSalesLeadScheduler } from "./utils/salesLeadScheduler.js";
import { startWeeklyFunnelReportScheduler } from "./utils/weeklyFunnelReport.js";
import { startDailyOpsDigestScheduler } from "./utils/dailyOpsDigest.js";
import { startCampagneAutoScheduler } from "./services/campagneRecrutement.js";
import { startCampagnesProspectionScheduler } from "./services/campagnesProspection.js";
import { startContactsClientsScheduler } from "./services/contactsClients.js";
import { startCampagneWhatsAppScheduler } from "./services/campagneWhatsApp.js";
import { startRecapHebdoScheduler } from "./utils/recapHebdoPartenaire.js";
import { startAlertesRechercheScheduler } from "./services/alertesRecherche.js";
import { startTauxDeChangeAuto } from "./services/tauxDeChangeAuto.js";
import { startGouvernanceAdmin } from "./services/gouvernanceAdmin.js";
import { startCommunicationHealthScheduler } from "./utils/communicationHealthCheck.js";
import { startAccountHealthScheduler } from "./utils/accountHealthCheck.js";
import { startInvoiceReminderScheduler } from "./services/finance/relancesFactures.js";
import { startFacturationMensuelleScheduler } from "./services/finance/facturationMensuelle.js";
import { startLitigeRelancesScheduler } from "./services/litigeRelances.js";
import { startAvailabilityScheduler } from "./services/disponibiliteVehicules.js";
import { startDemoScheduler } from "./services/demo/annoncesDemo.js";
import { startControleScheduler } from "./services/controle/controleCommercial.js";
import controleRoutes from "./routes/controle.js";
import documentsProRoutes from "./routes/documentsPro.js";

import authRoutes          from "./routes/auth.js";
import vehicleRoutes       from "./routes/vehicles.js";
import vehicleImportRoutes from "./routes/vehicleImport.js";
import partnerBusinessRoutes from "./routes/partnerBusiness.js";
import bookingRoutes       from "./routes/bookings.js";
import paymentRoutes       from "./routes/payments.js";
import * as paymentController from "./controllers/paymentController.js";
import userRoutes          from "./routes/users.js";
import driverRoutes        from "./routes/drivers.js";
import activityRoutes      from "./routes/activities.js";
import partRoutes from "./routes/parts.js";
import reviewRoutes        from "./routes/reviews.js";
import notificationRoutes  from "./routes/notifications.js";
import subscriptionRoutes  from "./routes/subscriptions.js";
import chatRoutes          from "./routes/chats.js";
import contractRoutes      from "./routes/contracts.js";
import importExportRoutes  from "./routes/importExport.js";
import dossiersImportRoutes from "./routes/dossiersImport.js";
import transitRoutes from "./routes/transit.js";
import logistiqueRoutes from "./routes/logistique.js";
import litigesRoutes from "./routes/litiges.js";
import validationsRoutes from "./routes/validations.js";
import monPosteRoutes from "./routes/monPoste.js";
import incotermRoutes from "./routes/incoterms.js";
import prospectsRoutes from "./routes/prospects.js";
import importCostRoutes    from "./routes/importCost.js";
import reportRoutes        from "./routes/reports.js";
import invoiceRoutes       from "./routes/invoices.js";
import adsRoutes           from "./routes/ads.js";
import geoRoutes           from "./routes/geo.js";
import kycRoutes           from "./routes/kyc.js";
import certificationRoutes    from "./routes/partnerCertification.js";
import partnerVerifRoutes     from "./routes/partnerVerification.js";
import pmsRoutes              from "./routes/pms.js";
import partnerOnboardingRoutes from "./routes/partnerOnboarding.js";
import partnerCrmRoutes       from "./routes/partnerCrm.js";
import contactsClientsRoutes   from "./routes/contactsClients.js";
import auditLogRoutes         from "./routes/auditLog.js";
import analyticsRoutes        from "./routes/analytics.js";
import insuranceRoutes        from "./routes/insurance.js";
import serviceRequestRoutes   from "./routes/serviceRequests.js";
import favoritesRoutes        from "./routes/favorites.js";
import alertesRoutes          from "./routes/alertes.js";
import whatsappRoutes         from "./routes/whatsapp.js";
import * as whatsappController from "./controllers/whatsappController.js";
import * as commWebhookController from "./controllers/commWebhookController.js";
import pricingRoutes          from "./routes/pricing.js";
import businessConfigRoutes   from "./routes/businessConfig.js";
import maintenanceRoutes      from "./routes/maintenance.js";
import { inventaireIntegrations } from "./utils/inventaireIntegrations.js";
import siteContentRoutes      from "./routes/siteContent.js";
import driverEmploymentRoutes from "./routes/driverEmployment.js";
import serviceInvoiceRoutes   from "./routes/serviceInvoices.js";
import commissionLedgerRoutes from "./routes/commissionLedger.js";
import reglementRoutes from "./routes/reglements.js";
import loyaltyRoutes from "./routes/loyalty.js";
import supportRoutes from "./routes/support.js";
import teamRoutes from "./routes/team.js";
import partnerSectorRoutes from "./routes/partnerSectors.js";
import apiKeyRoutes from "./routes/apiKeys.js";
import publicApiRoutes from "./routes/publicApi.js";
import vitrinePartenaireRoutes from "./routes/vitrinePartenaire.js";
import { servirSitemap } from "./controllers/sitemapController.js";
import { apercuVehicule, apercuAnnonceIE, apercuVitrine, apercuPartenaire } from "./controllers/partageController.js";
import { pageVilleLocation } from "./controllers/pageVilleController.js";
import spotlightRoutes from "./routes/spotlight.js";
import salesLeadRoutes from "./routes/salesLeads.js";
import { authenticate, authorizeAdmin } from "./middleware/auth.js";

dotenv.config();
initSentry();

// ── Validation des variables d'environnement critiques ────────────────────
const REQUIRED_ENV = ["JWT_SECRET", "REFRESH_TOKEN_SECRET", "MONGO_URI"];
const missingEnv = REQUIRED_ENV.filter((k) => !process.env[k]);
if (missingEnv.length > 0) {
  console.error("❌ Variables d'environnement manquantes :", missingEnv.join(", "));
  console.error("   Créez un fichier .env à partir de .env.example");
  process.exit(1);
}

// FIELD_ENCRYPTION_KEY n'est volontairement PAS dans REQUIRED_ENV ci-dessus —
// contrairement à JWT_SECRET/MONGO_URI, son absence ne doit pas empêcher tout
// le service de démarrer (la plateforme reste utilisable sans KYC/permis).
// Mais avant ce correctif (audit résilience), rien ne signalait cette absence
// au démarrage : seul /api/health la rapporte, or Render ne consulte pas cet
// endpoint pour son propre healthcheck — un déploiement sans cette variable
// pouvait tourner des jours avant qu'un chauffeur ne remonte l'échec (503) au
// premier envoi KYC/permis. Avertissement bruyant mais non bloquant.
if (!process.env.FIELD_ENCRYPTION_KEY) {
  console.error("⚠️  FIELD_ENCRYPTION_KEY absente — la soumission KYC/permis de conduire échouera (503) tant qu'elle n'est pas configurée. Le reste du service démarre normalement.");
} else if (!/^[0-9a-f]{64}$/i.test(process.env.FIELD_ENCRYPTION_KEY)) {
  console.error("⚠️  FIELD_ENCRYPTION_KEY mal formée (attendu : 64 caractères hexadécimaux) — même impact que si elle était absente.");
}

if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 64) {
  console.error("❌ JWT_SECRET trop court (minimum 64 caractères / 512 bits requis pour la sécurité cryptographique)");
  if (process.env.NODE_ENV === "production") process.exit(1);
  else console.warn("⚠️  Mode développement — clé acceptée temporairement.");
}

if (process.env.REFRESH_TOKEN_SECRET && process.env.REFRESH_TOKEN_SECRET.length < 64) {
  console.error("❌ REFRESH_TOKEN_SECRET trop court (minimum 64 caractères / 512 bits requis)");
  if (process.env.NODE_ENV === "production") process.exit(1);
  else console.warn("⚠️  Mode développement — clé acceptée temporairement.");
}

if (process.env.REFRESH_TOKEN_SECRET === process.env.JWT_SECRET) {
  console.error("❌ REFRESH_TOKEN_SECRET doit être DIFFÉRENT de JWT_SECRET (deux clés distinctes requises).");
  if (process.env.NODE_ENV === "production") process.exit(1);
}

// ── Filet de sécurité process : une exception/rejet non catché ne doit pas
// faire crasher le process en silence (ex: coupure Mongo pendant un await
// dans un handler async sans try/catch) — on logue puis on sort proprement
// pour que Railway relance le service au lieu de rester dans un état zombie.
process.on("unhandledRejection", async (reason) => {
  // Les tentatives de reconnexion ioredis (AUTH pendant le cycle connect/close)
  // rejettent parfois une promesse interne non rattrapée par le listener
  // "error" du client — sans ce filtre, une panne Redis dure (ex: quota
  // Upstash dépassé) inonderait les logs d'un dump brut à chaque reconnexion.
  // noteRedisError() reconnaît ce motif, ouvre le circuit-breaker (queue/index.js
  // met les workers en pause) et ne logue qu'une fois par fenêtre de cooldown.
  try {
    const { noteRedisError } = await import("./queue/connection.js");
    if (noteRedisError(reason)) return;
  } catch { /* ignore */ }
  logger.error("Unhandled promise rejection:", reason);
  captureException(reason, { source: "unhandledRejection" });
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception:", err);
  captureException(err, { source: "uncaughtException" });
  process.exit(1);
});

const app = express();

// Railway (et tout load balancer devant l'app) transmet X-Forwarded-For — sans
// ceci, express-rate-limit ne peut pas identifier les clients de façon fiable
// et logge une erreur de validation à chaque requête (tous les clients
// partageant potentiellement le même compteur de rate-limit derrière le proxy).
//
// 08/12/2026 : sur Render, la requête traverse DEUX relais, Cloudflare puis le
// répartiteur de Render. Avec 1, `req.ip` était l'adresse d'un serveur
// Cloudflare, différente presque à chaque requête : limiteurs inopérants, verrou
// de compte par adresse contourné, adresses de signature (LOI, accord, contrats)
// et journal d'audit faux. Avec 2, `req.ip` est l'adresse qui s'est connectée
// à Cloudflare, ajoutée par Cloudflare lui-même (non falsifiable). Réglable par
// TRUST_PROXY_HOPS si l'hébergement change. Voir utils/limiteDebit.js pour le
// trafic relayé par Vercel.
const sautsProxy = Number(process.env.TRUST_PROXY_HOPS);
app.set("trust proxy", process.env.TRUST_PROXY_HOPS && Number.isInteger(sautsProxy) && sautsProxy >= 0 ? sautsProxy : 2);

// ── Healthcheck (avant tout middleware) ───────────────────────────────────
// Doit répondre avant Helmet/CORS : les sondes Railway (et autres load balancers)
// n'envoient pas de header Origin, or la vérif CORS rejette toute requête sans
// origin en production — placé après ces middlewares, /api/ping échouait
// systématiquement, empêchant tout déploiement de passer le healthcheck.
app.get("/api/ping", (_req, res) => res.json({ status: "ok", timestamp: new Date() }));

// ── Sentry request handler (doit être le PREMIER middleware) ─────────────
app.use(sentryRequestHandler());
app.use(sentryTracingHandler());

// ── Compression gzip/brotli des réponses JSON — aucune réponse n'était compressée ──
app.use(compression());

// ── Origines autorisées ───────────────────────────────────────────────────
// Comparaison par NOM DE DOMAINE (sans "www.", indépendamment du protocole/port/slash
// final), pas par égalité stricte de chaîne — la précédente version comparait des
// chaînes exactes et restait fragile à la moindre différence entre FRONTEND_URL et
// l'origine réellement envoyée par le navigateur (www vs non-www, valeur sans
// protocole, etc.), reproduisant "CORS bloqué : origine ... non autorisée" en
// production malgré un premier correctif. Log de démarrage pour diagnostic immédiat
// dans les logs Railway si un domaine est rejeté à tort.
const configuredOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const normalizeHost = (raw) => {
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return new URL(withProto).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
};

const ALLOWED_HOSTS = [...new Set(configuredOrigins.map(normalizeHost).filter(Boolean))];
logger.info("[CORS] Domaines autorisés (www/non-www acceptés automatiquement)", {
  fromEnv: configuredOrigins, resolvedHosts: ALLOWED_HOSTS,
});

// Origines de l'APP NATIVE. Depuis que l'interface est embarquée (1.1) et non
// plus chargée depuis vit-auto.com, la vue web sert le paquet local et présente
// donc SA propre origine : `vitauto://localhost` sur iOS (voir `ios.scheme`),
// `https://localhost` sur Android (`androidScheme`). Sans elles, chaque appel
// d'API de l'app est refusé par le CORS — et l'app est alors invisible à
// corriger : il faut une nouvelle vérification Apple.
// Liste FERMÉE, pas un joker sur « localhost » : le navigateur d'un poste de
// développement présente lui aussi `http://localhost:5173`, déjà couvert par
// FRONTEND_URL, et l'ouvrir plus largement reviendrait à autoriser n'importe
// quelle page servie en local sur la machine d'un visiteur.
const ORIGINES_APP_NATIVE = ["capacitor://localhost", "vitauto://localhost", "https://localhost"];

const isOriginAllowed = (origin) => {
  if (!origin) return false;
  if (ORIGINES_APP_NATIVE.includes(origin)) return true;
  try {
    const host = new URL(origin).hostname.replace(/^www\./i, "").toLowerCase();
    return ALLOWED_HOSTS.includes(host);
  } catch {
    return false;
  }
};

// ── Sécurité headers (Helmet) ─────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    // L'API ne sert pas de HTML : CSP bloque les réponses non-JSON accidentelles
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));

// ── CORS restreint ────────────────────────────────────────────────────────
app.use(cors({
  origin: (origin, callback) => {
    // Aucune origine (healthchecks Railway, curl/Postman, apps mobiles, et — cas
    // découvert en prod — certaines requêtes fetch() same-origin du navigateur qui
    // n'envoient pas systématiquement d'en-tête Origin sur un simple GET) : on ne
    // bloque pas, car l'en-tête Origin est de toute façon trivialement falsifiable
    // et n'apporte donc aucune protection réelle contre un client malveillant — la
    // vraie protection vient de l'authentification (JWT) ou du token applicatif de
    // chaque route, pas de la présence d'un Origin.
    if (!origin) return callback(null, true);
    if (isOriginAllowed(origin)) return callback(null, true);
    callback(new Error(`CORS bloqué : origine ${origin} non autorisée`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  // X-Langue : langue de l'utilisateur, pour traduire les messages renvoyés
  // (middleware/langueReponse.js) — nécessaire à l'application mobile, qui
  // appelle l'API depuis une autre origine (contrôle préalable du navigateur).
  allowedHeaders: ["Content-Type", "Authorization", "X-Langue"],
}));

// Messages renvoyés traduits dans la langue de l'utilisateur (en-tête X-Langue).
app.use(langueReponse);

// Limiteur propre aux webhooks (audit sécurité 2026-09) : ils étaient montés
// AVANT la section de limitation de débit et n'étaient donc couverts par aucun
// plafond. Chacun calcule pourtant un HMAC sur un corps pouvant aller jusqu'à
// la limite de `express.raw`, et certains font une écriture en base — le tout
// sans authentification préalable, sur un processus dont le tas est borné.
// Plafond large : il ne doit jamais gêner un fournisseur qui rejoue ses
// événements, seulement écrêter un flood.
const webhookLimiter = rateLimit({
  store:           makeRateLimitStore("webhook"),
  windowMs:        60 * 1000,
  max:             120,
  message:         { message: "Trop de requêtes." },
  standardHeaders: true,
  legacyHeaders:   false,
  skip:            () => process.env.NODE_ENV === "test",
});

// ── Webhooks Stripe/Wave — corps BRUT requis pour vérifier leur signature
// cryptographique (stripe-signature / Wave-Signature), donc montés ICI, avant
// express.json() qui parserait sinon le corps et empêcherait toute vérification
// fiable de la signature (voir services/payment/providers/*Provider.js).
app.post("/api/payments/webhook/stripe", webhookLimiter, express.raw({ type: "application/json" }), paymentController.stripeWebhook);
app.post("/api/payments/webhook/wave",   webhookLimiter, express.raw({ type: "application/json" }), paymentController.waveWebhook);
// PayDunya (2026-10-09) : rappel en formulaire ; authentifié par son hash puis
// par relecture du statut chez PayDunya (voir paydunyaWebhook).
app.post("/api/payments/webhook/paydunya", webhookLimiter, express.urlencoded({ extended: true }), express.json(), paymentController.paydunyaWebhook);

// ── Webhook WhatsApp (Meta Cloud API) — même raison : signature X-Hub-Signature-256
// vérifiée sur le corps brut. Le challenge GET n'a besoin d'aucun body parsing.
app.get ("/api/whatsapp/webhook", whatsappController.verifyWebhook);
app.post("/api/whatsapp/webhook", webhookLimiter, express.raw({ type: "application/json" }), whatsappController.receiveWebhook);

// ── Webhook Resend (bounce/complaint/delivered) — même raison : signature
// svix-signature vérifiée sur le corps brut (voir commWebhookController.js
// pour la configuration requise côté dashboard Resend).
app.post("/api/comm/webhook/resend", webhookLimiter, express.raw({ type: "application/json" }), commWebhookController.resendWebhook);

// ── Body parsing — 20 MB pour couvrir jusqu'à 6 photos véhicule (VendorSubmit.jsx,
// recompressées côté client mais avec marge) en plus des photos base64 KYC ──
app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: true, limit: "20mb" }));

// ── Réponses 500 : le détail technique reste dans le journal (audit B-12) ──
app.use(masquerErreursInternes);

// ── Protection injection NoSQL (MongoDB) ──────────────────────────────────
// Supprime les opérateurs $... des inputs utilisateur (ex: { "$gt": "" })
app.use(mongoSanitize({
  replaceWith: "_",      // remplace $ et . plutôt que supprimer
  allowDots: false,
  onSanitize: ({ req, key }) => {
    noterEvenementSecurite("injection_nosql", { req, details: { champ: key } }).catch(() => {});
  },
}));

// ── Rate limiting ─────────────────────────────────────────────────────────
// NODE_ENV=test uniquement (jamais dev/production) — évite qu'une suite de
// tests HTTP (supertest) déclenche de faux 429 en dépassant 10 req/15min sur
// /api/auth/*, sans affaiblir la protection anti brute-force réelle.
const skipInTest = () => process.env.NODE_ENV === "test";

// `store` partagé (Redis) : sans lui les compteurs anti-force brute vivaient
// en mémoire du processus et repartaient de zéro à chaque redémarrage — un
// attaquant provoquait lui-même la remise à zéro sur un hébergement qui met le
// service en veille. Repli automatique en mémoire si Redis est absent.
const authLimiter = rateLimit({
  store:           makeRateLimitStore("auth"),
  windowMs:        15 * 60 * 1000,     // 15 minutes
  max:             10,                  // 10 tentatives (anti brute-force renforcé)
  message:         { message: "Trop de tentatives. Réessayez dans 15 minutes." },
  standardHeaders: true,
  legacyHeaders:   false,
  skipSuccessfulRequests: true,
  skip:            skipInTest,
});

const apiLimiter = rateLimit({
  store:           makeRateLimitStore("api"),
  windowMs:        10 * 60 * 1000,     // 10 minutes
  max:             300,
  message:         { message: "Trop de requêtes. Réessayez dans quelques minutes." },
  standardHeaders: true,
  legacyHeaders:   false,
  // Exempté en test comme authLimiter : la garde avant push exerce 43 onglets
  // d'administration depuis 127.0.0.1 en quelques minutes, bien au-delà de
  // 300 requêtes. Aucun effet hors NODE_ENV=test.
  skip:            skipInTest,
});

// Limiter catalogue public (anti-scraping bots)
const catalogueLimiter = rateLimit({
  store:           makeRateLimitStore("catalogue"),
  windowMs:        5 * 60 * 1000,
  max:             200,               // 200 req/5min = largement suffisant pour navigation normale
  message:         { message: "Trop de requêtes. Réessayez dans quelques minutes." },
  standardHeaders: true,
  legacyHeaders:   false,
  // Skip les IPs localhost en dev
  skip:            (req) => req.ip === "127.0.0.1" || req.ip === "::1",
});

// Limiter upload / KYC (ressources intensives)
const uploadLimiter = rateLimit({
  store:           makeRateLimitStore("upload"),
  windowMs:        60 * 60 * 1000,
  max:             20,
  message:         { message: "Trop de soumissions. Réessayez dans 1 heure." },
  standardHeaders: true,
  legacyHeaders:   false,
  // Seuls les DÉPÔTS comptent : les lectures passent par apiLimiter, monté
  // juste avant (voir estLecture dans utils/limiteDebit.js).
  skip:            estLecture,
});

// ── Request logging middleware ────────────────────────────────────────────
app.use((req, _res, next) => {
  logger.debug(`${req.method} ${req.path}`, { ip: req.ip });
  next();
});

// ── Health check détaillé (pour load balancers / monitoring) ─────────────
// Cette route DOIT rester publique : c'est la sonde de santé de l'hébergeur.
// Mais elle divulguait à quiconque l'inventaire complet du service (audit
// sécurité 2026-09) : intégrations configurées ou non, état des files, version,
// consommation mémoire — et surtout `fieldEncryption: "missing"`, qui annonçait
// noir sur blanc que les données KYC sont stockées NON CHIFFRÉES, avec le
// moment opportun pour frapper. Le détail n'est désormais renvoyé qu'à un
// administrateur authentifié ; le public ne reçoit que l'état de santé, seule
// information dont la sonde a besoin.
app.get("/api/health", async (req, res) => {
  const mongoose = await import("mongoose");
  const { isRedisAvailable } = await import("./config/redis.js");
  const dbState = ["disconnected", "connected", "connecting", "disconnecting"][mongoose.default.connection.readyState] || "unknown";
  const healthy = dbState === "connected";

  let isAdmin = false;
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (token) {
      const jwt = (await import("jsonwebtoken")).default;
      const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
      if (!decoded.purpose) {
        const { default: User } = await import("./models/User.js");
        const u = await User.findById(decoded.id).select("role isActive").lean();
        isAdmin = !!u && u.isActive !== false && u.role === "admin";
      }
    }
  } catch { /* jeton absent ou invalide → réponse publique minimale */ }

  if (!isAdmin) {
    return res.status(healthy ? 200 : 503).json({
      status:    healthy ? "healthy" : "degraded",
      timestamp: new Date().toISOString(),
    });
  }

  res.status(healthy ? 200 : 503).json({
    status:    healthy ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    version:   process.env.npm_package_version || "1.0.0",
    uptime:    Math.floor(process.uptime()),
    services:  {
      database: dbState,
      redis:    isRedisAvailable() ? "connected" : "unavailable",
      queues:   isQueuesReady() ? "ready" : "sync-mode",
      socketio: !!global._io,
      email:    process.env.RESEND_API_KEY ? "resend" : (process.env.SMTP_HOST ? "smtp" : "console"),
      imagekit: process.env.IMAGEKIT_PUBLIC_KEY ? "configured" : "disabled",
      whatsapp: process.env.WHATSAPP_TOKEN ? "configured" : "disabled",
      // FCM HTTP v1 (2026-09) — l'ancienne clé FCM_SERVER_KEY (API Legacy,
      // fermée par Google mi-2024) n'est plus le bon indicateur.
      push:     (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ? "configured" : "disabled",
      sentry:   process.env.SENTRY_DSN ? "configured" : "disabled",
      // Chiffrement KYC/permis (voir utils/fieldEncryption.js) — n'était vérifié
      // nulle part au démarrage ni ici : une clé absente ou mal formée (doit
      // faire 64 caractères hex = 32 octets) ne provoquait aucune erreur au
      // déploiement, seulement un 500 générique au premier envoi KYC/permis
      // (bug réel remonté par un chauffeur qui n'arrivait pas à soumettre son
      // permis — cette entrée permet de diagnostiquer ça en un coup d'œil).
      fieldEncryption: !process.env.FIELD_ENCRYPTION_KEY
        ? "missing"
        : /^[0-9a-f]{64}$/i.test(process.env.FIELD_ENCRYPTION_KEY)
          ? "configured"
          : "invalid_format",
      adminAlertEmail: process.env.ADMIN_ALERT_EMAIL ? "configured" : "disabled",
    },
    // Inventaire complet des intégrations (2026-10-07) : « configuré » ou
    // « manquant », JAMAIS la valeur. Sert de liste de contrôle quand on
    // branche un fournisseur (Meta, paiements, SMS…) — voir docs/maintenance.md.
    integrations: inventaireIntegrations(process.env),
    // Tâches automatiques (29/12/2026) : dernier passage, réussite ou erreur.
    tachesAutomatiques: await (await import("./utils/schedulerLock.js")).etatTachesAutomatiques().catch(() => null),
    memory:    {
      used:  Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + "MB",
      total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024) + "MB",
    },
  });
});

// ── Routes API ────────────────────────────────────────────────────────────
// Sitemap : servi par l'API et relayé par vercel.json. Hors limiteur — un
// robot d'indexation n'est pas un client, et le faire tomber sur un 429
// reviendrait à se retirer des moteurs.
app.get(["/sitemap.xml", "/api/sitemap.xml"], servirSitemap);
// Annonces et vitrines lisibles sans JavaScript : vercel.json n'y envoie que les
// robots d'aperçu et des moteurs de réponse, d'après leur user-agent (voir
// controllers/partageController.js).
app.get("/partage/vehicle/:id",          catalogueLimiter, apercuVehicule);
app.get("/partage/import-export/:id",    catalogueLimiter, apercuAnnonceIE);
app.get("/partage/p/:slug",              catalogueLimiter, apercuVitrine);
app.get("/partage/partner/:id",          catalogueLimiter, apercuPartenaire);
// Pages ville lisibles sans JavaScript (robots des moteurs de réponse et des
// aperçus), voir controllers/pageVilleController.js.
app.get("/partage/location-voiture/:ville", catalogueLimiter, pageVilleLocation);

app.use("/api/auth",           authLimiter,      authRoutes);
app.use("/api/vehicles/import", apiLimiter,      vehicleImportRoutes); // AVANT /api/vehicles (routes statiques d'abord)
app.use("/api/vehicles",       catalogueLimiter, vehicleRoutes);   // Anti-scraping catalogue
app.use("/api/bookings",       apiLimiter,       bookingRoutes);
app.use("/api/payments",       apiLimiter,       paymentRoutes);
app.use("/api/users",          apiLimiter,       userRoutes);
app.use("/api/partenaires",    apiLimiter,       vitrinePartenaireRoutes);
app.use("/api/drivers",        apiLimiter,       driverRoutes);
app.use("/api/activities",     apiLimiter,       activityRoutes);
// Pièces détachées (secteur « pieces », 2026-09-14) — voir docs/pieces-detachees.md.
app.use("/api/parts",          apiLimiter,       partRoutes);
app.use("/api/reviews",        apiLimiter,       reviewRoutes);
app.use("/api/notifications",  apiLimiter,       notificationRoutes);
app.use("/api/subscriptions",  apiLimiter,       subscriptionRoutes);
app.use("/api/chats",          apiLimiter,       chatRoutes);
app.use("/api/contracts",      apiLimiter,       contractRoutes);
app.use("/api/import-export",  apiLimiter,       importExportRoutes);
app.use("/api/dossiers-import", apiLimiter,       dossiersImportRoutes);  // Suivi des importations (client + admin)
app.use("/api/transit",         apiLimiter,       transitRoutes);         // Zone Transit : prestataires sur invitation
app.use("/api/logistique",      apiLimiter,       logistiqueRoutes);      // VIT AUTO Logistique : mise en relation gratuite
app.use("/api/litiges",         apiLimiter,       litigesRoutes);         // Réclamations : Import/Export, réservations, logistique
app.use("/api/incoterms",       apiLimiter,       incotermRoutes);        // Incoterms® 2020 : référentiel, aide au choix, conditions de commande
app.use("/api/prospects",       apiLimiter,       prospectsRoutes);       // Prospects : CRM partenaire + demandes d'essai VIT AUTO, vue unifiée
app.use("/api/invoices",       apiLimiter,       invoiceRoutes);
app.use("/api/ads",            catalogueLimiter, adsRoutes);
app.use("/api/geo",            apiLimiter,       geoRoutes);
app.use("/api/kyc",            apiLimiter, uploadLimiter, kycRoutes);        // KYC = ressource intensive
app.use("/api/certification",  apiLimiter, uploadLimiter, certificationRoutes); // Certification partenaire
app.use("/api/partner-verif", apiLimiter,       partnerVerifRoutes);  // Dossiers vérification partenaires
app.use("/api/pms",           apiLimiter,       pmsRoutes);           // Partner Management System
// apiLimiter ici (pas uploadLimiter) — "/my" et "/availability" sont pollés/rechargés
// fréquemment ; seule PATCH /section/:sectionName (documents/photos) reste sous uploadLimiter,
// appliqué directement dans routes/partnerOnboarding.js.
app.use("/api/partner-onboarding", apiLimiter, partnerOnboardingRoutes); // Founding Partner Onboarding
app.use("/api/partner-crm",        apiLimiter, partnerCrmRoutes);        // Pipeline de prospection partenaires
app.use("/api/contacts-clients",   apiLimiter, contactsClientsRoutes);   // Campagnes et messages automatiques clients (CRM lot 5)
app.use("/api/audit-log",          apiLimiter, auditLogRoutes);          // Journal d'audit (consultation admin)
app.use("/api/analytics",          apiLimiter, analyticsRoutes);         // Analytics avancé (consultation admin)
app.use("/api/insurance",          apiLimiter, insuranceRoutes);         // Demandes d'assurance
app.use("/api/service-requests",   apiLimiter, serviceRequestRoutes);    // Transport/Transit/Douanes/Immatriculation/Garantie/Financement/Change
app.use("/api/favorites",          apiLimiter, favoritesRoutes);         // Favoris véhicules / annonces IE
app.use("/api/alertes",            apiLimiter, alertesRoutes);           // Alertes de recherche des acheteurs (2026-12-17)
app.use("/api/import-cost",        apiLimiter, importCostRoutes);        // Moteur de calcul coût d'importation
app.use("/api/reports",            apiLimiter, reportRoutes);            // Signalement de contenu
app.use("/api/whatsapp",           apiLimiter, whatsappRoutes);           // Bot WhatsApp partenaires (admin)
app.use("/api/pricing",            catalogueLimiter, pricingRoutes);      // Devises/pays/tarifs — public, consulté au chargement de l'app
app.use("/api/admin/business-config", apiLimiter, businessConfigRoutes);  // Configuration métier (commissions/abonnements/devises...)
app.use("/api/admin/maintenance",     apiLimiter, maintenanceRoutes);
app.use("/api/admin/validations",     apiLimiter, validationsRoutes);     // Double validation des actions sensibles (services/doubleValidation.js)     // Veille de maintenance (utils/maintenanceWatchdog.js)
app.use("/api/admin/mon-poste",       apiLimiter, monPosteRoutes);        // Accueil admin par poste (services/monPoste.js)
app.use("/api/site-content",          catalogueLimiter, siteContentRoutes); // Contenu éditorial page d'accueil (hero) — GET public, PATCH admin
app.use("/api/partner/businesses",    apiLimiter, partnerBusinessRoutes);  // Entreprises gérées par un même partenaire (localisations multiples)
app.use("/api/driver-employment",     apiLimiter, driverEmploymentRoutes); // Embauche chauffeur temps plein (CDD/CDI)
app.use("/api/service-invoices",      apiLimiter, serviceInvoiceRoutes);   // Facture de prestation au partenaire après service
app.use("/api/commission-ledger",     apiLimiter, commissionLedgerRoutes); // Suivi des reversements partenaire (dû vs déjà versé)
app.use("/api/reglements",            apiLimiter, reglementRoutes);        // Virements des sommes dues à VIT GLOBAL : déclaration, rapprochement (référentiel financier v1.0)
app.use("/api/controle",              apiLimiter, controleRoutes);
app.use("/api/documents-pro",         apiLimiter, documentsProRoutes);       // Documents pro : contrat et facture du partenaire à son client (2026-11-30)           // Contrôle VIT AUTO : santé commerciale, suspension (2026-11-29)
app.use("/api/loyalty",               apiLimiter, loyaltyRoutes);          // Programme de fidélité à paliers (solde, historique)
app.use("/api/support",               apiLimiter, supportRoutes);         // Billetterie d'assistance — file prioritaire pour les abonnés
app.use("/api/team",                  apiLimiter, teamRoutes);            // Comptes d'équipe rattachés à un partenaire (palier Business)
app.use("/api/partner-sectors",       apiLimiter, partnerSectorRoutes);   // Secteurs d'activité d'un partenaire — ajout validé par l'administration, cumul selon le plan
app.use("/api/api-keys",              apiLimiter, apiKeyRoutes);          // Clés d'API partenaire (palier Exportateur)
app.use("/api/v1",                    apiLimiter, publicApiRoutes);       // API partenaire v1 — authentifiée par clé, pas par session
app.use("/api/spotlight",             catalogueLimiter, spotlightRoutes);  // Vitrines de mise en avant — public, consulté à chaque visite
app.use("/api/sales-leads",           apiLimiter, salesLeadRoutes);        // Vente par demande d'essai — leads, RDV, résultat, commission (docs/vente-demande-essai.md)

// ── Communication tracking (pixel ouverture + clic email) ────────────────────
const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"
);
app.get("/api/comm/track/open/:trackingId", apiLimiter, async (req, res) => {
  res.set({ "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache" });
  res.end(TRANSPARENT_GIF);
  const { trackOpen } = await import("./services/communication/analytics/CommunicationAnalytics.js");
  trackOpen(req.params.trackingId).catch(() => {});
});

app.get("/api/comm/track/click/:trackingId", apiLimiter, async (req, res) => {
  const { url } = req.query;
  const { trackClick } = await import("./services/communication/analytics/CommunicationAnalytics.js");
  trackClick(req.params.trackingId, url).catch(() => {});

  // Sécurité open-redirect : n'autoriser que les URLs du domaine VIT AUTO
  const SAFE_ORIGINS = [
    process.env.APP_URL        || "https://vit-auto.com",
    process.env.FRONTEND_URL   || "http://localhost:5173",
    "https://vit-auto.com",
    "https://www.vit-auto.com",
  ];
  const isSafe = url &&
    typeof url === "string" &&
    /^https?:\/\//.test(url) &&
    SAFE_ORIGINS.some((o) => url === o || url.startsWith(o + "/"));

  res.redirect(302, isSafe ? url : (process.env.APP_URL || "https://vit-auto.com"));
});

// ── Analytics communication (admin uniquement — JWT + rôle vérifié) ──────────
app.get("/api/comm/stats", apiLimiter, authenticate, authorizeAdmin, async (req, res) => {
  try {
    const { getStats } = await import("./services/communication/analytics/CommunicationAnalytics.js");
    const stats = await getStats(req.query);
    res.json({ stats });
  } catch (err) {
    logger.error("comm/stats error:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
});

// Liste exploitable des envois en échec/bounce (voir resendWebhook) — permet à
// l'admin de savoir précisément à qui renvoyer un document non délivré.
app.get("/api/comm/failures", apiLimiter, authenticate, authorizeAdmin, async (req, res) => {
  try {
    const { getRecentFailures } = await import("./services/communication/analytics/CommunicationAnalytics.js");
    const failures = await getRecentFailures(req.query.limit);
    res.json({ failures });
  } catch (err) {
    logger.error("comm/failures error:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
});

app.get("/api/comm/recent", apiLimiter, authenticate, authorizeAdmin, async (req, res) => {
  try {
    const { getRecentSends, CAMPAGNES } = await import("./services/communication/analytics/CommunicationAnalytics.js");
    const { SECTEURS_CAMPAGNE } = await import("./services/campagneRecrutement.js");
    // Campagnes créées dans l'admin (CRM lot 4) : ajoutées au filtre par leur nom.
    const { default: CampagneProspection } = await import("./models/CampagneProspection.js");
    const creees = await CampagneProspection.find({}).sort({ createdAt: -1 }).limit(100).select("nom").lean();
    // Contacts clients (CRM lot 5) : campagnes clients et messages automatiques.
    const { CampagneClient } = await import("./models/ContactClient.js");
    const { AUTOMATISATIONS } = await import("./services/contactsClients.js");
    const clients = await CampagneClient.find({}).sort({ createdAt: -1 }).limit(100).select("nom").lean();
    const toutes = {
      ...CAMPAGNES,
      ...Object.fromEntries(creees.map((c) => [String(c._id), c.nom])),
      ...Object.fromEntries(clients.map((c) => [String(c._id), `Clients : ${c.nom}`])),
      ...Object.fromEntries(Object.entries(AUTOMATISATIONS).map(([cle, a]) => [`auto:${cle}`, `Clients auto : ${a.titre}`])),
    };
    const q = req.query;
    const type = ["campagne", "echecs"].includes(q.type) ? q.type : "";
    const campagne = typeof q.campagne === "string" && Object.hasOwn(toutes, q.campagne) ? q.campagne : "";
    const metier = typeof q.metier === "string" && SECTEURS_CAMPAGNE.includes(q.metier) ? q.metier : "";
    const statut = q.statut === "echecs" ? "echecs" : "";
    const { envois, resume } = await getRecentSends({ limit: q.limit, type, campagne, metier, statut });
    res.json({ envois, resume, campagnes: toutes, metiers: SECTEURS_CAMPAGNE });
  } catch (err) {
    logger.error("comm/recent error:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
});

// ── Queue stats (admin) ────────────────────────────────────────────────────────
app.get("/api/queue/stats", apiLimiter, authenticate, authorizeAdmin, async (req, res) => {
  try {
    const stats = await getQueueStats();
    res.json({ ready: isQueuesReady(), queues: stats });
  } catch (err) {
    logger.error("queue/stats error:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
});

// ── 404 ───────────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ message: `Route ${req.method} ${req.path} non trouvée.` });
});

// ── Sentry error handler (doit être AVANT le handler d'erreur global) ────
app.use(sentryErrorHandler());

// ── Gestionnaire d'erreurs global ─────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err.message?.startsWith("CORS bloqué")) {
    logger.warn("[CORS] Origine rejetée", { origin: req.headers.origin, allowedHosts: ALLOWED_HOSTS, fromEnv: process.env.FRONTEND_URL });
    return res.status(403).json({ message: err.message });
  }
  const isProd = process.env.NODE_ENV === "production";
  logger.error("Erreur non gérée", {
    message: err.message,
    path:    req.path,
    method:  req.method,
    ...(isProd ? {} : { stack: err.stack }),
  });
  // Ne jamais exposer la stack en production
  res.status(err.status || 500).json({
    message: isProd ? "Erreur serveur interne." : (err.message || "Erreur serveur interne."),
  });
});

// ── Démarrage ─────────────────────────────────────────────────────────────
// ── Migrations de démarrage ───────────────────────────────────────────────────
// Exécutées EN ARRIÈRE-PLAN, après l'ouverture du port. Elles étaient
// auparavant attendues avant server.listen() : sur un redémarrage avec des
// annonces à convertir (upload ImageKit en série, une sauvegarde par annonce),
// le port pouvait rester fermé plusieurs minutes — le healthcheck de la
// plateforme d'hébergement ne recevait alors aucune réponse et le déploiement
// était déclaré en échec, ou le premier visiteur après une mise en veille
// attendait la durée complète. Chaque migration est déjà idempotente et non
// bloquante (voir runOnceMigration).
async function runStartupMigrations() {
  try {
      // Invoice.init() ci-dessus construit le nouvel index {partner, businessId,
      // year, month} mais ne supprime jamais l'ancien index unique
      // {partner, year, month} — tant qu'il reste en place, il bloque en 409 la
      // facturation d'une 2e entité pour le même partenaire/mois (voir
      // scripts/migrateInvoiceBusinessIndex.js, qui dépendait jusqu'ici d'un
      // opérateur pour être lancé manuellement après déploiement — même piège
      // que l'incident Vehicle.currency ci-dessous, désormais évité de la même façon).
      await runOnceMigration("invoice-drop-legacy-unique-index-2026-08-02", async () => {
        const { dropLegacyInvoiceIndex } = await import("./scripts/migrateInvoiceBusinessIndex.js");
        const { default: Invoice } = await import("./models/Invoice.js");
        await dropLegacyInvoiceIndex();
        await Invoice.syncIndexes();
      });

      // ── Migrations à usage unique (auto, jamais rejouées) ─────────────────
      // Vehicle.currency avait pour défaut de schéma "USD" bien avant d'avoir
      // un sens réel (voir models/Vehicle.js) — chaque annonce déjà publiée
      // porte donc littéralement "USD" en base. Depuis que ce champ pilote
      // l'affichage (PriceTag pinnedCurrency), laisser cette valeur telle
      // quelle FIGERAIT l'affichage de TOUTES les annonces existantes en USD
      // pour tout le monde au lieu de garder la conversion automatique par
      // pays du visiteur — un script de migration manuel existe
      // (scripts/migrate-vehicle-currency-reset.mjs) mais dépendre qu'un
      // opérateur se souvienne de le lancer après déploiement est justement ce
      // qui a causé l'incident. Rendu automatique et sans risque de répétition
      // (voir runOnceMigration.js).
      // Grille de commissions unique (exploitant, 2026-10-27) : location 10 %,
      // vente 2 %, vente export 3 %, pièces 5 % (7 % à l'export), chauffeur 10 %, loisirs 10 %,
      // fondateur = standard. Le document PricingConfig de production porte
      // encore l'ancienne grille et l'emporte sur les valeurs par défaut — sans
      // cette migration, le code annoncerait 10 % et la base facturerait 15 %.
      // Seules les clés du barème sont écrites (leasing et le reste du document
      // sont conservés). NB : le taux était en fait recalculé au règlement —
      // corrigé le 2026-10-30 (Booking.commissionFigee, ci-dessous).
      // Paiement, lot 1 (2026-11-28) : plusieurs paiements par réservation
      // (acompte, solde). Les paiements existants deviennent « integral » ;
      // l'ancien index « un paiement actif par réservation » est remplacé par
      // « un paiement actif par réservation et par nature ».
      await runOnceMigration("paiement-nature-2026-11-28", async () => {
        const { default: Payment } = await import("./models/Payment.js");
        await Payment.updateMany({ nature: { $exists: false } }, { $set: { nature: "integral" } });
        const index = await Payment.collection.indexes().catch(() => []);
        if (index.some((i) => i.name === "unique_active_payment_per_booking")) {
          await Payment.collection.dropIndex("unique_active_payment_per_booking");
        }
        await Payment.createIndexes();
      });

      // Référentiel financier v1.0 (2026-11-28) : le payé d'une facture devient
      // la somme des règlements confirmés (Invoice.montantRegle). Une facture
      // déjà marquée payée avant ce circuit l'était pour son total.
      await runOnceMigration("factures-montant-regle-2026-11-28", async () => {
        const { default: Invoice } = await import("./models/Invoice.js");
        await Invoice.updateMany({ status: "paid", montantRegle: { $exists: false } }, [{ $set: { montantRegle: "$totalCommission" } }]);
        await Invoice.updateMany({ montantRegle: { $exists: false } }, { $set: { montantRegle: 0 } });
      });

      // Après la précédente : les sommes confirmées avant le circuit de
      // règlement (abonnements, mises en avant, factures payées) reçoivent leur
      // règlement confirmé — historique et tableau de Direction complets.
      await runOnceMigration("reglements-reprise-historique-2026-11-29", async () => {
        const { reprendreHistorique } = await import("./services/finance/reglementsVitAuto.js");
        await reprendreHistorique();
      });

      // Frais d'accompagnement import déjà confirmés « réglés » par un conseiller
      // avant leur entrée dans le circuit de règlement (2026-11-29). La reprise
      // est idempotente : elle ne recrée rien de ce qui a déjà un règlement.
      await runOnceMigration("reglements-reprise-frais-import-2026-11-29", async () => {
        const { reprendreHistorique } = await import("./services/finance/reglementsVitAuto.js");
        await reprendreHistorique();
      });

      // Prix officiels des abonnements en dirhams (exploitant, 2026-12-02) :
      // 99 / 199 / 499 DH par mois. Ne remplace jamais un prix en DH déjà
      // saisi par l'administration.
      await runOnceMigration("prix-abonnements-mad-2026-12-02", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        for (const [palier, prix] of [["individuel_plus", 99], ["business", 199], ["exportateur", 499]]) {
          await PricingConfig.updateOne(
            { key: "global", [`subscriptions.${palier}.priceMAD`]: { $in: [null] } },
            { $set: { [`subscriptions.${palier}.priceMAD`]: prix } }
          );
        }
      });

      // Abonnements sur la facture mensuelle (exploitant, 01/01/2027) : la
      // première commande, « confirmée » sans paiement reçu, passe sur la
      // facture de janvier (accord de l'exploitant) ; formule gardée.
      await runOnceMigration("abonnement-confirme-sans-paiement-2027-01-01", async () => {
        const { reporterSurFactureMensuelle } = await import("./services/finance/facturationFormules.js");
        await reporterSurFactureMensuelle(["VA-ABO-2027-ADB36BB4"]);
      });

      // Type de partenaire resté à « concessionnaire » par défaut alors que le
      // métier est autre (chauffeur, loueur…) — exploitant, 01/01/2027
      // (Taxi Confort Maroc). Les documents signés affichaient déjà le bon type
      // (calculé depuis le métier) ; seul le champ enregistré est corrigé.
      await runOnceMigration("type-partenaire-aligne-metier-2027-01-01", async () => {
        const { default: PartnerOnboarding } = await import("./models/PartnerOnboarding.js");
        const { ACTIVITY_TO_PARTNER_TYPE } = await import("./constants/partnerTaxonomy.js");
        let total = 0;
        for (const [activity, type] of Object.entries(ACTIVITY_TO_PARTNER_TYPE)) {
          if (type === "concessionnaire") continue;
          const r = await PartnerOnboarding.updateMany({ activity, partnerType: "concessionnaire" }, { $set: { partnerType: type } });
          total += r.modifiedCount || 0;
        }
        logger.info(`[Migration] ${total} dossier(s) partenaire : type aligné sur le métier.`);
      });

      // Quotas par palier appliqués depuis le 11/12/2026 : les partenaires déjà
      // au-delà gardent leurs annonces et en sont prévenus une fois, sur les
      // trois canaux (exploitant, 2026-12-14 : texte et destinataires validés).
      await runOnceMigration("avertissement-quota-annonces-2026-12-14", async () => {
        const { avertirDepassementsQuota } = await import("./services/avertissementQuota.js");
        const n = await avertirDepassementsQuota();
        logger.info(`[Migration] Avertissement quota : ${n} notification(s) dans l'application.`);
      });

      // Identité exigée de tous depuis le 13/12/2026 : relance unique des
      // partenaires non vérifiés dont les 3 relances automatiques étaient déjà
      // épuisées (exploitant, 2026-12-14 : texte et destinataires validés,
      // trois canaux).
      await runOnceMigration("relance-identite-partenaires-2026-12-14", async () => {
        const { relancerIdentite } = await import("./services/relanceIdentite.js");
        const n = await relancerIdentite();
        logger.info(`[Migration] Relance identité : ${n} partenaire(s).`);
      });

      // Compte partenaire de revue Apple resté public après la revue, avec le
      // badge d'identité sans pièce réelle : même effet que
      // creerCompteReviewApple.mjs --retirer (exploitant, 2026-12-14).
      await runOnceMigration("retrait-compte-review-apple-2026-12-14", async () => {
        const { retirerCompteReviewPartenaire } = await import("./services/compteReviewApple.js");
        const r = await retirerCompteReviewPartenaire();
        logger.info("[Migration] Compte de revue Apple retiré du public", r);
      });

      // Partenaires « vérifiés » sans aucune pièce enregistrée : statut et
      // badge conservés, pièce + selfie demandés une fois, trois canaux
      // (exploitant, 2026-12-14 : texte et 5 destinataires validés).
      await runOnceMigration("demande-piece-verifies-2026-12-14", async () => {
        const { demanderPieceAuxVerifies } = await import("./services/relanceIdentiteVerifies.js");
        const n = await demanderPieceAuxVerifies();
        logger.info(`[Migration] Demande de pièce aux vérifiés sans document : ${n} partenaire(s).`);
      });

      // Kenya (exploitant, 2026-12-03) : « devise du pays, comme tous les pays
      // qui intégreront ». Pays et shilling kényan ajoutés s'ils manquent ;
      // le taux de départ est corrigé par la mise à jour quotidienne.
      await runOnceMigration("pays-kenya-kes-2026-12-03", async () => {
        const { CURRENCIES, COUNTRIES } = await import("./config/defaultCurrencies.js");
        const { default: ExchangeRate } = await import("./models/ExchangeRate.js");
        const { default: CountryConfig } = await import("./models/CountryConfig.js");
        const kes = CURRENCIES.find((c) => c.code === "KES");
        const ke = COUNTRIES.find((c) => c.code === "KE");
        await ExchangeRate.updateOne({ code: "KES" }, { $setOnInsert: { ...kes, active: true } }, { upsert: true });
        await CountryConfig.updateOne({ code: "KE" }, { $setOnInsert: { ...ke, active: true } }, { upsert: true });
      });

      // Seuils de prix retirés (exploitant, 2026-12-06) : les annonces gardaient
      // l'avertissement « [MONTANT] … très élevé », qui n'a plus lieu d'être.
      await runOnceMigration("retrait-seuils-montant-2026-12-06", async () => {
        const { default: Vehicle } = await import("./models/Vehicle.js");
        const { MARQUEUR_MONTANT_DOUTEUX } = await import("./constants/plausibilitePrix.js");
        const r = await Vehicle.updateMany(
          { validationWarnings: { $elemMatch: { $regex: "^\\[MONTANT\\]" } } },
          { $pull: { validationWarnings: { $regex: "^\\[MONTANT\\]" } } },
        );
        logger.info(`[Migration] retrait-seuils-montant : avertissement « ${MARQUEUR_MONTANT_DOUTEUX} » retiré de ${r.modifiedCount} annonce(s).`);
      });

      // Avis hors site (exploitant, 2026-12-06) : un avis invité par le loueur
      // n'a pas de réservation. L'ancien index unique {booking, reviewer,
      // targetType} sans filtre traiterait toutes ces réservations absentes
      // comme une seule valeur : il est remplacé par un index partiel.
      await runOnceMigration("avis-hors-site-index-2026-12-06", async () => {
        const { default: Review } = await import("./models/Review.js");
        const index = await Review.collection.indexes().catch(() => []);
        if (index.some((i) => i.name === "booking_1_reviewer_1_targetType_1")) {
          await Review.collection.dropIndex("booking_1_reviewer_1_targetType_1");
        }
        await Review.createIndexes();
      });
      // La migration ci-dessus a laissé en place un index encore plus ancien,
      // booking_1_reviewer_1, unique et sans filtre (vu en production le
      // 06/12) : voir utils/indexAvis.js.
      await runOnceMigration("avis-ancien-index-booking-reviewer-2026-12-06", async () => {
        const { default: Review } = await import("./models/Review.js");
        const { retirerAnciensIndexAvis } = await import("./utils/indexAvis.js");
        const retires = await retirerAnciensIndexAvis(Review);
        logger.info(`[Migration] index d'avis retirés : ${retires.join(", ") || "aucun"}.`);
      });

      // Mises en avant en dirhams (exploitant, 2026-12-03) : prix officiels en
      // DH, convertis des anciens prix en USD au taux du jour, arrondis au
      // dirham. Ne remplace jamais un prix en DH déjà saisi.
      await runOnceMigration("prix-mises-en-avant-mad-2026-12-03", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { getRateDetails } = await import("./services/currencyEngine.js");
        const mad = await getRateDetails("MAD");
        const conf = await PricingConfig.findOne({ key: "global" }).lean();
        if (!mad?.taux || !conf) return;
        for (const palier of ["24h", "7d", "30d", "international"]) {
          const usd = conf.boosts?.[palier];
          if (usd == null) continue;
          await PricingConfig.updateOne(
            { key: "global", [`boostsMAD.${palier}`]: { $in: [null] } },
            { $set: { [`boostsMAD.${palier}`]: Math.round(usd * mad.taux) } }
          );
        }
      });

      // Grilles fixes par pays (exploitant, 2026-12-03 : « zéro conversion ») :
      // abonnements et mises en avant ont un prix propre à chaque pays, dans
      // sa devise. Le Maroc reprend les prix en DH déjà en vigueur ; France et
      // Côte d'Ivoire reçoivent une grille de départ, modifiable en admin.
      // Ne remplace jamais une grille déjà saisie.
      await runOnceMigration("grilles-pays-abonnements-boosts-2026-12-03", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { GRILLES_PAYS_DEPART } = await import("./config/defaultPricingConfig.js");
        const conf = await PricingConfig.findOne({ key: "global" }).lean();
        if (!conf) return;
        const ma = GRILLES_PAYS_DEPART.MA;
        const depart = {
          ...GRILLES_PAYS_DEPART,
          MA: {
            devise: "MAD",
            abonnements: Object.fromEntries(Object.keys(ma.abonnements).map((k) => [k, conf.subscriptions?.[k]?.priceMAD ?? ma.abonnements[k]])),
            boosts: Object.fromEntries(Object.keys(ma.boosts).map((k) => [k, conf.boostsMAD?.[k] ?? ma.boosts[k]])),
          },
        };
        for (const [pays, grille] of Object.entries(depart)) {
          await PricingConfig.updateOne(
            { key: "global", [`grillesPays.${pays}`]: { $exists: false } },
            { $set: { [`grillesPays.${pays}`]: grille } }
          );
        }
      });

      // Mises en avant du 01/01/2027 (lot F3a) : « À la une » et « Accueil » en
      // 7/15/30 jours + pack de 5, prix de départ par pays (constants/miseEnAvant.js)
      // posés dans chaque grille existante — un prix déjà saisi n'est jamais
      // remplacé. Pays sans prix de départ : celui du pays de même devise, sinon rien.
      await runOnceMigration("prix-mises-en-avant-une-accueil-2027-01-01", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { PRIX_DEPART_MISE_EN_AVANT } = await import("./constants/miseEnAvant.js");
        const conf = await PricingConfig.findOne({ key: "global" }).lean();
        const grilles = conf?.grillesPays || {};
        const deviseDe = { MAD: "MA", EUR: "FR", XOF: "CI" };
        for (const [pays, g] of Object.entries(grilles)) {
          const prix = PRIX_DEPART_MISE_EN_AVANT[pays] || PRIX_DEPART_MISE_EN_AVANT[deviseDe[String(g?.devise || "").toUpperCase()]];
          if (!prix) continue;
          for (const [palier, montant] of Object.entries(prix)) {
            await PricingConfig.updateOne(
              { key: "global", [`grillesPays.${pays}`]: { $exists: true }, [`grillesPays.${pays}.boosts.${palier}`]: { $in: [null] } },
              { $set: { [`grillesPays.${pays}.boosts.${palier}`]: montant } });
          }
        }
      });

      // Annonces de démonstration (exploitant, 2026-11-29) : celles du compte de
      // vérification Apple marquées, puis une démonstration par pays actif et
      // par service sans annonce réelle.
      await runOnceMigration("annonces-demo-2026-11-29", async () => {
        const { marquerCompteRevue, semerDemos } = await import("./services/demo/annoncesDemo.js");
        await marquerCompteRevue();
        await semerDemos();
      });

      // Prix des annonces dans la devise de l'annonce (exploitant, 2026-12-03 :
      // « le USD ne devrait être stocké nulle part ») : chaque annonce encore
      // en USD passe dans la devise de son pays — montant exact saisi repris
      // quand il est dans cette devise (DH, €…), sinon conversion au taux du
      // jour arrondie à l'unité (dirham, franc CFA) ou au centime (euro).
      // Idempotent (seules les annonces sans prixDevise sont lues) ; une
      // annonce sans taux actif reste en USD, lue comme telle, et la migration
      // est retentée au prochain démarrage.
      await runOnceMigration("prix-annonces-devise-annonce-2026-12-03", async () => {
        const { default: Vehicle } = await import("./models/Vehicle.js");
        const { conversionVersDevise, deviseDeLAnnonce } = await import("./utils/prixAnnonce.js");
        const curseur = Vehicle.find({ prixDevise: { $in: [null, ""] } }).lean().cursor();
        let converties = 0;
        const sansTaux = new Set();
        for await (const v of curseur) {
          const devise = await deviseDeLAnnonce(v);
          try {
            const set = await conversionVersDevise(v, devise);
            if (set) await Vehicle.updateOne({ _id: v._id, prixDevise: { $in: [null, ""] } }, { $set: set });
            converties += 1;
          } catch (err) {
            if (err.code !== "TAUX_INDISPONIBLE") throw err;
            sansTaux.add(err.devise);
          }
        }
        logger.info(`[Migration] prix des annonces : ${converties} annonce(s) dans la devise de leur pays.`);
        if (sansTaux.size) throw new Error(`taux manquant pour ${[...sansTaux].join(", ")} — annonces concernées laissées en USD`);
      });

      // Tarifs des chauffeurs et des activités dans la devise de leur pays
      // (exploitant, 2026-12-03 : « zéro conversion » — lot 3b-1), comme les
      // annonces de véhicule au lot 2 : montant exact saisi repris quand il est
      // dans cette devise, sinon conversion au taux du jour arrondie à l'unité
      // (dirham, franc CFA) ou au centime (euro). Idempotent ; une fiche sans
      // taux actif reste en USD, lue comme telle, et la migration est retentée.
      await runOnceMigration("tarifs-chauffeurs-activites-devise-pays-2026-12-03", async () => {
        const { default: Driver } = await import("./models/Driver.js");
        const { default: Activity } = await import("./models/Activity.js");
        const { conversionTarifsVersDevise } = await import("./utils/prixTarifs.js");
        const { deviseDuPays } = await import("./utils/montantLocal.js");
        const sansTaux = new Set();
        for (const [Modele, sorte] of [[Driver, "chauffeur"], [Activity, "activite"]]) {
          let converties = 0;
          for await (const d of Modele.find({ prixDevise: { $in: [null, ""] } }).lean().cursor()) {
            try {
              const set = await conversionTarifsVersDevise(d, sorte, await deviseDuPays(d.country || null));
              if (set) await Modele.updateOne({ _id: d._id, prixDevise: { $in: [null, ""] } }, { $set: set });
              converties += 1;
            } catch (err) {
              if (err.code !== "TAUX_INDISPONIBLE") throw err;
              sansTaux.add(err.devise);
            }
          }
          logger.info(`[Migration] tarifs ${sorte} : ${converties} fiche(s) dans la devise de leur pays.`);
        }
        if (sansTaux.size) throw new Error(`taux manquant pour ${[...sansTaux].join(", ")} — fiches concernées laissées en USD`);
      });

      // Demandes de vente dans la devise de l'annonce (exploitant, 2026-12-03 :
      // « zéro conversion » — lot 4b). Anciennes demandes : prix de l'annonce
      // ramené dans sa devise (taux du jour, arrondi local) ; commission dans
      // la devise de la vente déclarée (taux × prix final, exact) et sa ligne
      // du registre alignée. Idempotent, retenté si un taux manque.
      await runOnceMigration("demandes-vente-devise-2026-12-03", async () => {
        const { default: SalesLead } = await import("./models/SalesLead.js");
        const { default: CommissionLedger } = await import("./models/CommissionLedger.js");
        const { arrondirLocal } = await import("./utils/montantLocal.js");
        const { facteurEntre } = await import("./utils/prixAnnonce.js");
        const sansTaux = new Set();
        let converties = 0;
        for await (const l of SalesLead.find({ $or: [
          { "listingSnapshot.price": null, "listingSnapshot.priceUSD": { $ne: null } },
          { "commission.amount": null, "commission.amountUSD": { $ne: null } },
        ] }).lean().cursor()) {
          try {
            const set = {};
            const snap = l.listingSnapshot || {};
            if (snap.price == null && snap.priceUSD != null) {
              const d = String(snap.currency || "USD").toUpperCase();
              set["listingSnapshot.price"] = d === "USD" ? snap.priceUSD : arrondirLocal(snap.priceUSD * await facteurEntre("USD", d), d);
              set["listingSnapshot.currency"] = d;
            }
            const c = l.commission || {};
            if (c.amount == null && c.amountUSD != null) {
              const dv = l.sale?.currency && l.sale?.finalPrice != null ? String(l.sale.currency).toUpperCase() : null;
              set["commission.amount"] = dv ? (c.amountUSD > 0 ? arrondirLocal(l.sale.finalPrice * c.rate, dv) : 0) : c.amountUSD;
              set["commission.devise"] = dv || "USD";
              if (dv && c.ledgerId) {
                await CommissionLedger.updateOne({ _id: c.ledgerId, currency: "USD" }, { $set: { grossAmount: l.sale.finalPrice, commissionAmount: set["commission.amount"], currency: dv } });
              }
            }
            if (Object.keys(set).length) await SalesLead.updateOne({ _id: l._id }, { $set: set });
            converties += 1;
          } catch (err) {
            if (err.code !== "TAUX_INDISPONIBLE") throw err;
            sansTaux.add(err.devise);
          }
        }
        logger.info(`[Migration] demandes de vente : ${converties} demande(s) dans la devise de l'annonce.`);
        if (sansTaux.size) throw new Error(`taux manquant pour ${[...sansTaux].join(", ")} — demandes concernées laissées en USD`);
      });

      // Pièces détachées dans la devise de leur pays (exploitant, 2026-12-03 :
      // « zéro conversion » — lot 4a) : prix, frais d'importation et
      // conditions de livraison. Montant exact saisi repris quand il est dans
      // cette devise, sinon conversion au taux du jour arrondie à l'unité
      // locale. Idempotent ; une pièce sans taux actif reste en USD, lue comme
      // telle, et la migration est retentée au démarrage suivant.
      await runOnceMigration("pieces-devise-pays-2026-12-03", async () => {
        const { default: SparePart } = await import("./models/SparePart.js");
        const { conversionPiece } = await import("./utils/prixPiece.js");
        const { deviseDuPays } = await import("./utils/montantLocal.js");
        const sansTaux = new Set();
        let converties = 0;
        for await (const p of SparePart.find({ prixDevise: { $in: [null, ""] } }).lean().cursor()) {
          try {
            const set = await conversionPiece(p, await deviseDuPays(p.country || null));
            if (set) await SparePart.updateOne({ _id: p._id, prixDevise: { $in: [null, ""] } }, { $set: set });
            converties += 1;
          } catch (err) {
            if (err.code !== "TAUX_INDISPONIBLE") throw err;
            sansTaux.add(err.devise);
          }
        }
        logger.info(`[Migration] pièces détachées : ${converties} pièce(s) dans la devise de leur pays.`);
        if (sansTaux.size) throw new Error(`taux manquant pour ${[...sansTaux].join(", ")} — pièces concernées laissées en USD`);
      });

      // Montants des contrats renommés (fin de l'étape 3) : terms.*XOF →
      // noms sans suffixe ; ils sont dans `currency`, valeurs inchangées.
      await runOnceMigration("renommage-contrats-2026-12-05", async () => {
        const { default: Contract } = await import("./models/Contract.js");
        const { renommerChampsContrats } = await import("./utils/renommageContrats.js");
        logger.info(`[Migration] contrats renommés : ${JSON.stringify(await renommerChampsContrats(Contract))}`);
      });

      // Acompte à la décision du partenaire (exploitant, 2026-12-05) : plus
      // aucune limite par service dans la configuration ; les anciennes sont
      // écrites au journal avant d'être retirées.
      await runOnceMigration("acompte-libre-2026-12-05", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { retirerLimitesAcompte } = await import("./utils/acompteLibre.js");
        logger.info(`[Migration] limites d'acompte retirées : ${JSON.stringify(await retirerLimitesAcompte(PricingConfig))}`);
      });

      // Montants des barèmes d'import renommés (lot 5b, étape 3d) : ils sont
      // dans `devise` depuis le lot 4c ; seuls les noms en …USD changent.
      // Placée AVANT les deux migrations des barèmes du 04/12, qui lisent
      // désormais les nouveaux noms (déjà passées en production).
      // Une facture de commission par devise (exploitant, 13/12/2026) : l'index
      // unique gagne la devise ; syncIndexes retire l'ancien (sans devise), qui
      // bloquerait la 2e facture d'un même mois. Aucune donnée modifiée.
      await runOnceMigration("invoice-index-par-devise-2026-12-13", async () => {
        const { default: Invoice } = await import("./models/Invoice.js");
        logger.info(`[Migration] index des factures : ${JSON.stringify(await Invoice.syncIndexes())}`);
      });

      await runOnceMigration("renommage-baremes-2026-12-05", async () => {
        const { default: ImportCostConfig } = await import("./models/ImportCostConfig.js");
        const { default: ShippingLaneRate } = await import("./models/ShippingLaneRate.js");
        const { renommerChampsBaremes } = await import("./utils/renommageBaremes.js");
        logger.info(`[Migration] barèmes d'import renommés : ${JSON.stringify(await renommerChampsBaremes(ImportCostConfig, ShippingLaneRate))}`);
      });

      // Barèmes d'importation et liaisons de fret dans la devise du pays de
      // destination (exploitant, 2026-12-03 : « zéro conversion » — lot 4c) :
      // le devis est rendu dans la devise du client. Montants fixes saisis en
      // USD convertis une fois au taux du jour, arrondis à l'unité locale.
      // Idempotent ; un pays sans taux ou de devise inconnue reste en USD (lu
      // comme tel par le moteur) et la migration est retentée.
      await runOnceMigration("baremes-import-devise-2026-12-04", async () => {
        const { default: ImportCostConfig } = await import("./models/ImportCostConfig.js");
        const { default: ShippingLaneRate } = await import("./models/ShippingLaneRate.js");
        const { deviseDestination, conversionBareme, CHAMPS_BAREME, CHAMPS_LIAISON } = await import("./utils/deviseImport.js");
        const manquants = new Set();
        let n = 0;
        const convertir = async (Modele, doc, champs, pays) => {
          const devise = (Modele === ShippingLaneRate
            ? (await ImportCostConfig.findOne({ country: doc.destCountry }).select("devise").lean())?.devise
            : null) || await deviseDestination(pays);
          if (!devise) { manquants.add(pays); return; }
          try {
            const set = await conversionBareme(doc, champs, devise);
            if (set) { await Modele.updateOne({ _id: doc._id, devise: { $in: [null, ""] } }, { $set: set }); n += 1; }
          } catch (err) {
            if (err.code !== "TAUX_INDISPONIBLE") throw err;
            manquants.add(err.devise);
          }
        };
        for (const c of await ImportCostConfig.find({ devise: { $in: [null, ""] } }).lean()) {
          await convertir(ImportCostConfig, c, CHAMPS_BAREME, c.country);
        }
        for (const l of await ShippingLaneRate.find({ devise: { $in: [null, ""] } }).lean()) {
          await convertir(ShippingLaneRate, l, CHAMPS_LIAISON, l.destCountry);
        }
        logger.info(`[Migration] import-export : ${n} barème(s)/liaison(s) dans la devise du pays de destination.`);
        // Pas d'échec pour autant : le moteur lit ces barèmes comme des USD et
        // convertit vers la devise du client ; un taux ajouté plus tard est
        // pris en compte à la prochaine saisie du barème par l'admin.
        if (manquants.size) logger.warn(`[Migration] import-export : devise ou taux manquant pour ${[...manquants].join(", ")} — laissés en USD.`);
      });

      // Correctif du lot 4c-1 : le champ defaultInlandTransport, ajouté par
      // ce lot, manquait aux barèmes déjà en base ; la migration précédente ne
      // l'a donc pas converti et le moteur lisait 150 (dollars par défaut du
      // modèle) comme 150 DH. Valeur générique de 150 $US posée dans la devise
      // de chaque barème. Idempotent : ne touche qu'un champ absent.
      await runOnceMigration("baremes-import-transport-defaut-2026-12-04", async () => {
        const { default: ImportCostConfig } = await import("./models/ImportCostConfig.js");
        const { facteurEntre } = await import("./utils/prixAnnonce.js");
        const { arrondirLocal } = await import("./utils/montantLocal.js");
        let n = 0;
        for (const c of await ImportCostConfig.find({ defaultInlandTransport: { $exists: false } }).select("devise").lean()) {
          const devise = c.devise || "USD";
          const f = await facteurEntre("USD", devise).catch(() => null);
          if (f == null) continue;
          await ImportCostConfig.updateOne({ _id: c._id, defaultInlandTransport: { $exists: false } }, { $set: { defaultInlandTransport: arrondirLocal(150 * f, devise) } });
          n += 1;
        }
        logger.info(`[Migration] import-export : transport par défaut posé sur ${n} barème(s).`);
      });

      // Montants des pièces renommés (lot 5b, étape 3a) : ils sont dans la
      // devise de la pièce depuis le lot 4a ; seuls les noms en …USD changent.
      await runOnceMigration("renommage-pieces-2026-12-05", async () => {
        const { default: SparePart } = await import("./models/SparePart.js");
        const { renommerChampsPieces } = await import("./utils/renommagePieces.js");
        logger.info(`[Migration] pièces renommées : ${JSON.stringify(await renommerChampsPieces(SparePart))}`);
      });

      // Anciens champs en dollars retirés (exploitant, 2026-12-04, lot 5b
      // étape 3-0) : historiques USD doublés par un champ natif, et réglages
      // en dollars devenus inutiles. Chaque valeur est sauvegardée dans la
      // collection « sauvegardechampsusd » avant retrait ; une valeur sans
      // équivalent natif est reprise telle quelle avec la devise « USD ».
      await runOnceMigration("suppression-champs-usd-2026-12-04", async () => {
        const { supprimerChampsUSD } = await import("./utils/suppressionChampsUSD.js");
        const modeles = {};
        for (const nom of ["SalesLead", "ServiceRequest", "Subscription", "PricingConfig", "DemandeLogistique"]) {
          modeles[nom] = (await import(`./models/${nom}.js`)).default;
        }
        const bilan = await supprimerChampsUSD(modeles);
        logger.info(`[Migration] champs USD retirés : ${JSON.stringify(bilan)}`);
      });

      // Données encore OUVERTES en USD reprises une fois dans la devise du
      // pays (exploitant, 2026-12-04, lot 5b-2). Les enregistrements clos
      // (payés, réglés, facturés, annulés, terminés) restent tels quels : ils
      // disent ce qui a été facturé. 1) Réservations pending/confirmed ni
      // réglées ni avec acompte → devise de l'annonce, sinon du pays du
      // client. 2) Demandes d'assurance non payées → devise du pays du client.
      // 3) Devise absente des demandes d'assurance, emplois chauffeur, leads
      // et devis PMS anciens → « USD » écrit (c'était leur devise), avant que
      // le défaut du schéma ne soit plus le dollar. Sans taux → laissé, signalé.
      await runOnceMigration("donnees-ouvertes-devise-2026-12-04", async () => {
        const { default: Booking } = await import("./models/Booking.js");
        const { default: InsuranceRequest } = await import("./models/InsuranceRequest.js");
        const { default: User } = await import("./models/User.js");
        const { default: Vehicle } = await import("./models/Vehicle.js");
        const { default: Driver } = await import("./models/Driver.js");
        const { default: Activity } = await import("./models/Activity.js");
        const { default: SparePart } = await import("./models/SparePart.js");
        const { conversionReservationOuverte, conversionAssuranceOuverte, STATUTS_RESERVATION_OUVERTE } = await import("./utils/donneesOuvertesDevise.js");
        const { deviseDuPaysConnu } = await import("./utils/deviseImport.js");
        const { facteurEntre } = await import("./utils/prixAnnonce.js");
        const { arrondirLocal } = await import("./utils/montantLocal.js");
        const maj = (d) => (d ? String(d).toUpperCase() : null);
        const paysDe = async (id) => (id ? (await User.findById(id).select("country").lean())?.country : null);

        // 3) d'abord : la devise historique écrite là où elle manque.
        for (const [Modele, chemin] of [[InsuranceRequest, "devise"]]) {
          await Modele.collection.updateMany({ [chemin]: { $exists: false } }, { $set: { [chemin]: "USD" } });
        }
        const { default: DriverEmployment } = await import("./models/DriverEmployment.js");
        const { default: Lead } = await import("./models/Lead.js");
        const { default: Quote } = await import("./models/Quote.js");
        await DriverEmployment.collection.updateMany({ currency: { $exists: false } }, { $set: { currency: "USD" } });
        await Lead.collection.updateMany({ budget: { $type: "object" }, "budget.currency": { $exists: false } }, { $set: { "budget.currency": "USD" } });
        await Quote.collection.updateMany({ currency: { $exists: false } }, { $set: { currency: "USD" } });

        const sansTaux = new Set();
        let nResa = 0;
        const resas = await Booking.find({ devise: { $in: ["USD", null] }, status: { $in: STATUTS_RESERVATION_OUVERTE }, isPaid: { $ne: true }, acompteRegleLe: null }).lean();
        for (const b of resas) {
          let devise = null;
          if (b.vehicle) devise = maj((await Vehicle.findById(b.vehicle).select("prixDevise").lean())?.prixDevise);
          else if (b.driver) devise = maj((await Driver.findById(b.driver).select("prixDevise").lean())?.prixDevise);
          else if (b.activity) devise = maj((await Activity.findById(b.activity).select("prixDevise").lean())?.prixDevise);
          else if (b.part) devise = maj(b.piece?.currency) || maj((await SparePart.findById(b.part).select("prixDevise").lean())?.prixDevise);
          if (!devise || devise === "USD") devise = await deviseDuPaysConnu(await paysDe(b.client));
          const f = await facteurEntre("USD", devise).catch(() => null);
          if (f == null) { sansTaux.add(devise); continue; }
          const op = conversionReservationOuverte(b, devise, f, arrondirLocal);
          if (!op) continue;
          await Booking.collection.updateOne({ _id: b._id, devise: b.devise ?? null, isPaid: { $ne: true } }, op);
          nResa += 1;
        }

        let nAss = 0;
        for (const r of await InsuranceRequest.find({ devise: "USD", isPaid: { $ne: true }, status: { $ne: "rejected" } }).lean()) {
          const devise = await deviseDuPaysConnu(await paysDe(r.client));
          const f = await facteurEntre("USD", devise).catch(() => null);
          if (f == null) { sansTaux.add(devise); continue; }
          const op = conversionAssuranceOuverte(r, devise, f, arrondirLocal);
          if (!op) continue;
          await InsuranceRequest.collection.updateOne({ _id: r._id, devise: "USD" }, op);
          nAss += 1;
        }
        logger.info(`[Migration] données ouvertes : ${nResa} réservation(s), ${nAss} demande(s) d'assurance dans la devise du pays.`);
        if (sansTaux.size) logger.warn(`[Migration] données ouvertes : taux manquant pour ${[...sansTaux].join(", ")} — laissées en USD.`);
      });

      // Montants des chauffeurs renommés (lot 5b, étape 3c) : ils sont dans
      // `prixDevise` depuis le lot 3b-1 ; seuls les noms en …USD changent.
      // Placée APRÈS la reprise des données ouvertes, comme l'étape 3b.
      await runOnceMigration("renommage-chauffeurs-2026-12-05", async () => {
        const { default: Driver } = await import("./models/Driver.js");
        const { renommerChampsChauffeurs } = await import("./utils/renommageChauffeurs.js");
        logger.info(`[Migration] chauffeurs renommés : ${JSON.stringify(await renommerChampsChauffeurs(Driver))}`);
      });

      // Montants des réservations renommés (lot 5b, étape 3b) : ils sont dans
      // `devise` depuis le lot 3b-2 ; seuls les noms en …USD/…FCFA changent.
      // Placée APRÈS la reprise des données ouvertes, qui lit les anciens noms.
      await runOnceMigration("renommage-reservations-2026-12-05", async () => {
        const { default: Booking } = await import("./models/Booking.js");
        const { renommerChampsReservations } = await import("./utils/renommageReservations.js");
        logger.info(`[Migration] réservations renommées : ${JSON.stringify(await renommerChampsReservations(Booking))}`);
      });

      // Frais de service et frais de l'estimateur d'import : minimum et
      // plafond par pays, dans la devise locale (exploitant, 2026-12-04, lot
      // 5b-1) — posés s'ils manquent, jamais écrasés. Frais toujours suspendus.
      await runOnceMigration("frais-service-devise-2026-12-04", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { GRILLES_PAYS_DEPART } = await import("./config/defaultPricingConfig.js");
        for (const [pays, g] of Object.entries(GRILLES_PAYS_DEPART)) {
          for (const section of ["fraisService", "fraisEstimationImport"]) {
            if (!g[section]) continue;
            await PricingConfig.updateOne(
              { key: "global", [`grillesPays.${pays}`]: { $exists: true }, [`grillesPays.${pays}.${section}.min`]: { $in: [null] } },
              { $set: { [`grillesPays.${pays}.${section}`]: g[section] } });
          }
        }
      });

      // Services et publicités dans la devise du pays (exploitant, 2026-12-04,
      // lot 5a). 1) Grilles par pays : tarifs publicitaires et fourchette des
      // frais de dossier du crédit auto, posés s'ils manquent (jamais écrasés).
      // 2) Demandes de service : devis et montants saisis en USD repris une
      // fois dans la devise du pays du client. Idempotent ; sans taux → laissé.
      await runOnceMigration("services-pubs-devise-2026-12-04", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { default: ServiceRequest } = await import("./models/ServiceRequest.js");
        const { default: User } = await import("./models/User.js");
        const { GRILLES_PAYS_DEPART } = await import("./config/defaultPricingConfig.js");
        const { conversionDemandeService } = await import("./utils/demandeServiceDevise.js");
        const { deviseDestination } = await import("./utils/deviseImport.js");
        const { facteurEntre } = await import("./utils/prixAnnonce.js");
        const { arrondirLocal, deviseDuPays } = await import("./utils/montantLocal.js");
        for (const [pays, g] of Object.entries(GRILLES_PAYS_DEPART)) {
          const existe = { key: "global", [`grillesPays.${pays}`]: { $exists: true } };
          if (g.publicites) {
            await PricingConfig.updateOne({ ...existe, [`grillesPays.${pays}.publicites.banner`]: { $in: [null] } },
              { $set: { [`grillesPays.${pays}.publicites`]: g.publicites } });
          }
          if (g.importAssist?.creditMin != null) {
            await PricingConfig.updateOne({ ...existe, [`grillesPays.${pays}.importAssist.creditMin`]: { $in: [null] } },
              { $set: { [`grillesPays.${pays}.importAssist.creditMin`]: g.importAssist.creditMin,
                [`grillesPays.${pays}.importAssist.creditMax`]: g.importAssist.creditMax } });
          }
        }
        const sansTaux = new Set();
        let n = 0;
        const demandes = await ServiceRequest.find({ $or: [
          { quotedAmountUSD: { $ne: null }, quotedAmount: null },
          { "details.amountUSD": { $exists: true } }, { "details.vehicleValueUSD": { $exists: true } },
        ] }).lean();
        for (const r of demandes) {
          const client = await User.findById(r.client).select("country").lean();
          const devise = r.quotedCurrency || r.details?.devise
            || (await deviseDestination(client?.country).catch(() => null)) || await deviseDuPays(client?.country);
          const f = await facteurEntre("USD", devise).catch(() => null);
          if (f == null) { sansTaux.add(devise); continue; }
          const maj = conversionDemandeService(r, devise, f, arrondirLocal);
          if (!maj) continue;
          const op = { $set: maj.$set };
          if (Object.keys(maj.$unset).length) op.$unset = maj.$unset;
          await ServiceRequest.collection.updateOne({ _id: r._id }, op);
          n += 1;
        }
        logger.info(`[Migration] services : ${n} demande(s) dans la devise du client.`);
        if (sansTaux.size) logger.warn(`[Migration] services : taux manquant pour ${[...sansTaux].join(", ")} — demandes laissées en USD.`);
      });

      // Accompagnement import dans la devise du pays (exploitant, 2026-12-04 —
      // lot 4c-2) : 1) grille des packs et inspections (Maroc en DH, Côte
      // d'Ivoire en FCFA, reprise par les pays de même devise), jamais
      // remplacée si déjà saisie ; 2) dossiers encore en USD ramenés dans la
      // devise de leur pays de destination (voir utils/tarifsImport.js
      // conversionDossier). Idempotent ; un dossier sans taux reste en USD.
      await runOnceMigration("accompagnement-import-devise-2026-12-04", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { default: DossierImport } = await import("./models/DossierImport.js");
        const { GRILLES_PAYS_DEPART } = await import("./config/defaultPricingConfig.js");
        const { tarifsImport, conversionDossier } = await import("./utils/tarifsImport.js");
        const { PACKS, FORMULES_INSPECTION } = await import("./constants/dossierImport.js");
        const { facteurEntre } = await import("./utils/prixAnnonce.js");
        const { arrondirLocal } = await import("./utils/montantLocal.js");
        for (const [pays, g] of Object.entries(GRILLES_PAYS_DEPART)) {
          if (!g.importAssist) continue;
          await PricingConfig.updateOne(
            { key: "global", [`grillesPays.${pays}`]: { $exists: true }, [`grillesPays.${pays}.importAssist.Silver`]: { $in: [null] } },
            { $set: { [`grillesPays.${pays}.importAssist`]: g.importAssist } });
        }
        const sansTaux = new Set();
        let n = 0;
        for (const d of await DossierImport.find({ "devis.devise": { $in: ["USD", null] } }).lean()) {
          const tarifs = await tarifsImport(d.destination?.pays);
          const f = await facteurEntre("USD", tarifs.devise).catch(() => null);
          if (f == null) { sansTaux.add(tarifs.devise); continue; }
          const set = conversionDossier(d, tarifs, f, { arrondir: arrondirLocal, PACKS, FORMULES_INSPECTION });
          if (set) { await DossierImport.updateOne({ _id: d._id, "devis.devise": d.devis?.devise ?? null }, { $set: set }); n += 1; }
        }
        logger.info(`[Migration] accompagnement import : ${n} dossier(s) dans la devise de leur pays.`);
        if (sansTaux.size) logger.warn(`[Migration] accompagnement import : taux manquant pour ${[...sansTaux].join(", ")} — dossiers laissés en USD.`);
      });

      // Options de location et fidélité dans la devise du pays (exploitant,
      // 2026-12-03 : « zéro conversion » — lot 3b-2). 1) Grilles par pays :
      // tarif VIT AUTO des options (Maroc et France repris des anciens prix en
      // USD au taux du jour, arrondis ; Côte d'Ivoire : anciens prix FCFA
      // exacts) et valeur des points. 2) Prix d'options des partenaires
      // convertis dans la devise du pays de leur entité. Ne remplace jamais
      // une grille déjà saisie ; idempotent, retenté si un taux manque.
      await runOnceMigration("options-fidelite-devise-pays-2026-12-03", async () => {
        const { default: PricingConfig } = await import("./models/PricingConfig.js");
        const { default: PartnerBusiness } = await import("./models/PartnerBusiness.js");
        const { GRILLES_PAYS_DEPART } = await import("./config/defaultPricingConfig.js");
        const { optionsPartenaireEnDevise } = await import("./services/rentalOptions.js");
        const { arrondirLocal, deviseDuPays } = await import("./utils/montantLocal.js");
        const { tauxUSD } = await import("./utils/prixAnnonce.js");
        const conf = await PricingConfig.findOne({ key: "global" }).lean();
        if (!conf) return;
        const grilles = conf.grillesPays || {};
        for (const [pays, g] of Object.entries(grilles)) {
          const depart = GRILLES_PAYS_DEPART[pays];
          let options = depart?.options || null;
          if (pays !== "CI" && conf.rentalOptions) {
            const t = await tauxUSD(g.devise);
            options = Object.fromEntries(Object.entries(conf.rentalOptions).map(([k, usd]) => [k, Number(usd) > 0 ? arrondirLocal(Number(usd) * t, g.devise) : 0]));
          }
          if (options) {
            await PricingConfig.updateOne({ key: "global", [`grillesPays.${pays}.options`]: { $exists: false } }, { $set: { [`grillesPays.${pays}.options`]: options } });
          }
          if (depart?.fidelite) {
            await PricingConfig.updateOne({ key: "global", [`grillesPays.${pays}.fidelite`]: { $exists: false } }, { $set: { [`grillesPays.${pays}.fidelite`]: depart.fidelite } });
          }
        }
        let entites = 0;
        for await (const b of PartnerBusiness.find({ "rentalPolicy.prixDevise": { $in: [null, ""] } }).lean().cursor()) {
          const cible = await deviseDuPays(b.country || null);
          const rentalOptions = b.rentalPolicy?.rentalOptions
            ? await optionsPartenaireEnDevise(b.rentalPolicy.rentalOptions, "USD", cible)
            : undefined;
          await PartnerBusiness.updateOne(
            { _id: b._id, "rentalPolicy.prixDevise": { $in: [null, ""] } },
            { $set: { "rentalPolicy.prixDevise": cible, ...(rentalOptions ? { "rentalPolicy.rentalOptions": rentalOptions } : {}) } }
          );
          entites += 1;
        }
        logger.info(`[Migration] options de location : ${entites} entité(s) partenaire dans la devise de leur pays.`);
      });

      // Contrôle VIT AUTO (2026-11-29) : information de chaque partenaire inscrit
      // sur les nouvelles règles (conditions partenaires, article 5 bis).
      await runOnceMigration("information-controle-partenaires-2026-11-29", async () => {
        const { default: User } = await import("./models/User.js");
        const { default: Notification } = await import("./models/Notification.js");
        const partenaires = await User.find({ role: "partenaire", isActive: { $ne: false } }).select("_id").lean();
        if (partenaires.length) await Notification.insertMany(partenaires.map((p) => ({
          user: p._id, type: "system", titre: "Nouvelles règles de suivi des services",
          message: "Pour garantir la qualité du service et des commissions : clôture des réservations après la date de fin, validation du client sous 72 h, code de remise à la prise en charge, coordonnées masquées avant confirmation, clients rattachés 12 mois. Détails : conditions partenaires, article 5 bis.",
          lien: "/conditions-partenaires",
        })));
      });

      await runOnceMigration("grille-commissions-unique-2026-10-27", async () => {
        const { appliquerGrilleUnique } = await import("./scripts/setCommissionRates.mjs");
        await appliquerGrilleUnique();
      });

      // Taux conservé (exploitant, 2026-10-30) : les transactions ouvertes créées
      // sous la grille du 27/10 gardent leur taux (il était recalculé au règlement).
      await runOnceMigration("taux-conserves-reservations-ouvertes-2026-10-30", async () => {
        const { conserverTauxReservationsOuvertes } = await import("./scripts/preavisGrille.mjs");
        await conserverTauxReservationsOuvertes();
      });
      // Grille officielle (exploitant, 2026-10-30) : pièces 5 % partout. Après
      // la conservation des taux, pour ne jamais modifier une commande créée.
      await runOnceMigration("grille-officielle-pieces-5-2026-10-30", async () => {
        const { appliquerGrilleOfficielle } = await import("./scripts/preavisGrille.mjs");
        await appliquerGrilleOfficielle();
      });
      // Règlement direct en trois étapes (exploitant, 2026-10-31). Les
      // déclarations faites depuis le 30/10 gardent leur état (aucune n'est
      // annulée) ; chaque transaction en attente de règlement reçoit une
      // version 1 des conditions, à accepter par les deux parties.
      await runOnceMigration("reglement-direct-trois-etapes-2026-10-31", async () => {
        const { default: IETransaction } = await import("./models/IETransaction.js");
        const { creerConditionsInitiales } = await import("./services/conditionsLiberationService.js");
        const confirmees = await IETransaction.updateMany({ "reglementDirect.confirmeParExportateurLe": { $ne: null } }, { $set: { "reglementDirect.etat": "payment_confirmed" } });
        const declarees = await IETransaction.updateMany({ "reglementDirect.declareParAcheteurLe": { $ne: null }, "reglementDirect.confirmeParExportateurLe": null }, { $set: { "reglementDirect.etat": "payment_declared" } });
        let creees = 0;
        for (const tx of await IETransaction.find({ status: "payment_pending", "finalOffer.totalAmount": { $gt: 0 } })) {
          if (await creerConditionsInitiales(tx)) creees += 1;
        }
        logger.info(`[Migration] règlement direct : ${confirmees.modifiedCount} confirmé(s), ${declarees.modifiedCount} déclaré(s), ${creees} version(s) 1 de conditions créée(s).`);
      });

      // Réclamations communes (2026-11-01) : les contestations de réservation
      // et litiges logistiques déjà ouverts reçoivent leur dossier, sans que
      // la réservation ni la demande ne soient modifiées.
      await runOnceMigration("litiges-reservations-logistique-2026-11-01", async () => {
        const { reprendreLitigesExistants } = await import("./services/litigeService.js");
        const n = await reprendreLitigesExistants();
        logger.info(`[Migration] réclamations reprises : ${n.reservations} réservation(s), ${n.logistique} demande(s) logistique(s).`);
      });

      // Comptes administrateurs vérifiés d'office (exploitant, 2026-10-09) :
      // les nouveaux le sont à l'enregistrement (models/User.js).
      await runOnceMigration("admins-verifies-2026-10-09", async () => {
        const { default: User, ADMIN_VERIFIE } = await import("./models/User.js");
        await User.updateMany({ role: "admin" }, { $set: { ...ADMIN_VERIFIE, "identity.verifiedAt": new Date() } });
      });

      // Plus aucune analyse du visage (CNDP, 2026-10-09) : les scores de
      // comparaison selfie / pièce déjà calculés sont effacés.
      await runOnceMigration("scores-visage-effaces-2026-10-09", async () => {
        const { default: User } = await import("./models/User.js");
        const { default: Booking } = await import("./models/Booking.js");
        await User.updateMany({ kycFaceMatchScore: { $ne: null } }, { $set: { kycFaceMatchScore: null } });
        await Booking.updateMany({ "clientKycSnapshot.faceMatchScore": { $ne: null } }, { $set: { "clientKycSnapshot.faceMatchScore": null } });
      });

      await runOnceMigration("vehicle-currency-reset-2026-07-28", async () => {
        const { default: Vehicle } = await import("./models/Vehicle.js");
        await Vehicle.updateMany({ currency: "USD" }, { $set: { currency: null } });
      });

      // Le champ unique `Vehicle.promotion` (un seul pourcentage, sans notion
      // de durée) est remplacé par `promotions[]` (paliers configurables — voir
      // models/Vehicle.js). Les annonces ayant déjà une promo active migrent
      // automatiquement vers une règle équivalente (percent, minDays:1) plutôt
      // que de perdre silencieusement leur promotion en cours ; `promotion` est
      // ensuite retiré du document (déjà absent du schéma).
      await runOnceMigration("vehicle-promotion-rules-2026-07-28", async () => {
        const { default: Vehicle } = await import("./models/Vehicle.js");
        const legacy = await Vehicle.collection.find(
          { "promotion.discountPercent": { $gt: 0 } },
          { projection: { promotion: 1 } }
        ).toArray();
        for (const doc of legacy) {
          const p = doc.promotion;
          await Vehicle.collection.updateOne(
            { _id: doc._id },
            {
              $set: {
                promotions: [{
                  type:      "percent",
                  value:     p.discountPercent,
                  minDays:   1,
                  label:     p.label || "",
                  active:    !!p.active,
                  startDate: p.startDate || null,
                  endDate:   p.endDate || null,
                }],
              },
              $unset: { promotion: "" },
            }
          );
        }
      });

      // Driver.permisCategorie passe d'une valeur texte libre unique ("B",
      // "B+C"...) à un tableau validé contre la liste standard (voir
      // constants/licenseCategories.js) — un chauffeur détient souvent
      // plusieurs catégories à la fois, et le sélecteur précédent ne proposait
      // que 5 valeurs dont une ("E" seul) qui n'est même pas une vraie
      // catégorie. Découpe les anciennes valeurs combinées (séparateurs +, /,
      // virgule, espace) et ne garde que les catégories réellement valides ;
      // "E" seul (invalide) et toute valeur vide retombent sur ["B"], comme le
      // défaut du schéma pour les profils qui n'avaient jamais renseigné ce champ.
      await runOnceMigration("driver-license-categories-array-2026-08-04", async () => {
        const { LICENSE_CATEGORIES } = await import("./constants/licenseCategories.js");
        const { default: Driver } = await import("./models/Driver.js");
        const legacy = await Driver.collection.find(
          { permisCategorie: { $type: "string" } },
          { projection: { permisCategorie: 1 } }
        ).toArray();
        for (const doc of legacy) {
          const parsed = String(doc.permisCategorie || "")
            .toUpperCase()
            .split(/[+/,\s]+/)
            .filter((c) => LICENSE_CATEGORIES.includes(c));
          const categories = [...new Set(parsed)];
          await Driver.collection.updateOne(
            { _id: doc._id },
            { $set: { permisCategorie: categories.length ? categories : ["B"] } }
          );
        }
      });

      // Driver.currency passe d'un défaut "USD" (jamais un vrai choix — champ
      // déclaré mais jamais lu nulle part avant ce correctif, voir Driver.js)
      // à `null` = automatique, cohérent avec Vehicle.currency. Sans cette
      // remise à zéro, tous les profils chauffeur déjà en base se
      // retrouveraient figés en USD pour tous les visiteurs dès l'activation
      // du sélecteur de devise, au lieu de garder la conversion automatique
      // par pays du visiteur (même incident que "vehicle-currency-reset-2026-07-28").
      await runOnceMigration("driver-currency-reset-2026-08-04", async () => {
        const { default: Driver } = await import("./models/Driver.js");
        await Driver.updateMany({ currency: "USD" }, { $set: { currency: null } });
      });

      // Les annonces véhicule existantes stockaient leurs photos en base64 brut
      // dans MongoDB (voir uploadBase64Images/config/imagekit.js pour le
      // correctif du flux de création/édition) — mesuré en production :
      // /api/vehicles?limit=20 pesait 1,37 Mo, retransmis en entier à chaque
      // chargement du catalogue, jamais mis en cache par le navigateur. Migre
      // les photos déjà stockées vers des URLs ImageKit hébergées ; une annonce
      // dont l'upload échoue (ImageKit indisponible, etc.) garde son base64
      // actuel et sera retentée au prochain démarrage (voir runOnceMigration).
      await runOnceMigration("vehicle-images-to-imagekit-2026-07-30", async () => {
        const { default: Vehicle } = await import("./models/Vehicle.js");
        const { uploadBase64Images, isImageKitConfigured } = await import("./config/imagekit.js");
        // Sans identifiants ImageKit, la conversion est un no-op silencieux : on
        // LÈVE pour que le marqueur ne soit pas posé et que la migration soit
        // retentée au prochain démarrage (une fois les variables en place).
        if (!isImageKitConfigured()) {
          throw new Error("ImageKit non configuré — migration reportée au prochain démarrage.");
        }
        const legacy = await Vehicle.find({
          $or: [{ images: { $regex: "^data:" } }, { thumbnail: { $regex: "^data:" } }],
        }).select("images thumbnail");
        for (const v of legacy) {
          if (v.images?.length) v.images = await uploadBase64Images(v.images);
          if (v.thumbnail?.startsWith("data:")) {
            const [uploaded] = await uploadBase64Images([v.thumbnail]);
            v.thumbnail = uploaded;
          }
          await v.save();
        }
        logger.info(`[Migration] vehicle-images-to-imagekit : ${legacy.length} annonce(s) traitée(s).`);
      });

      // Même bug/correctif que la migration véhicules ci-dessus, pour Driver.cv —
      // en plus du poids en base, un CV stocké en base64 brut ne s'ouvrait dans
      // AUCUN des endroits où le lien "Voir le CV" apparaît (DriverBooking,
      // VendorDashboard, AdminPanel) : les navigateurs modernes refusent de
      // naviguer un onglet vers une URL data: cliquée depuis un <a target="_blank">
      // (voir uploadBase64Document/config/imagekit.js).
      await runOnceMigration("driver-cv-to-imagekit-2026-08-04", async () => {
        const { default: Driver } = await import("./models/Driver.js");
        const { uploadBase64Document, FOLDERS, isImageKitConfigured } = await import("./config/imagekit.js");
        if (!isImageKitConfigured()) {
          throw new Error("ImageKit non configuré — migration reportée au prochain démarrage.");
        }
        const legacy = await Driver.find({ cv: { $regex: "^data:" } }).select("cv");
        for (const d of legacy) {
          d.cv = await uploadBase64Document(d.cv, FOLDERS.drivers);
          await d.save();
        }
        logger.info(`[Migration] driver-cv-to-imagekit : ${legacy.length} profil(s) chauffeur traité(s).`);
      });

      // Gate admin obligatoire (audit 2026-08) : Booking.adminValidation/
      // IETransaction.adminValidation viennent d'être ajoutés avec un défaut de
      // schéma "pending" — sans ce backfill, TOUTES les commandes déjà en base
      // disparaîtraient d'un coup des dashboards partenaires au déploiement
      // (voir bookingController.getPartnerBookings, filtré sur
      // adminValidation.status:"approved"). Seules les transactions IE
      // directPurchase sont concernées côté import/export (voir IETransaction.js).
      await runOnceMigration("booking-admin-validation-backfill-2026-08", async () => {
        const { default: Booking } = await import("./models/Booking.js");
        const result = await Booking.updateMany(
          { "adminValidation.status": { $exists: false } },
          { $set: { "adminValidation.status": "approved" } }
        );
        logger.info(`[Migration] booking-admin-validation-backfill : ${result.modifiedCount} commande(s) traitée(s).`);
      });
      // ── Chiffrement au repos des données bancaires, fiscales et de pièce ────
      // Les nouvelles écritures sont chiffrées depuis l'audit sécurité 2026-09
      // (partnerCertificationController.submitLevel, bookingController.
      // createBooking) ; cette migration rattrape l'existant. `encryptField` est
      // idempotent — une valeur déjà chiffrée est laissée telle quelle — et
      // `decryptField` restitue les valeurs non chiffrées : la lecture
      // fonctionne donc avant, pendant et après le passage de cette migration,
      // sans interruption de service.
      // Sans FIELD_ENCRYPTION_KEY, on LÈVE : le marqueur n'est pas posé et la
      // migration repassera au prochain démarrage, une fois la clé en place
      // (même principe que les migrations ImageKit).
      await runOnceMigration("encrypt-bank-tax-passport-2026-09", async () => {
        const { encryptField, isEncrypted } = await import("./utils/fieldEncryption.js");
        const [{ default: PartnerCertification }, { default: Booking }] = await Promise.all([
          import("./models/PartnerCertification.js"),
          import("./models/Booking.js"),
        ]);
        // Vérifie la clé AVANT toute écriture partielle.
        encryptField("test-de-cle");

        const CERT_FIELDS = { level1: ["taxId"], level4: ["iban", "swift", "accountHolder", "bankName"] };
        let certs = 0;
        const cursor = PartnerCertification.find({}).select("level1 level4").cursor();
        for (let doc = await cursor.next(); doc; doc = await cursor.next()) {
          const set = {};
          for (const [levelKey, fields] of Object.entries(CERT_FIELDS)) {
            for (const field of fields) {
              const val = doc[levelKey]?.[field];
              if (val && !isEncrypted(val)) set[`${levelKey}.${field}`] = encryptField(val);
            }
          }
          if (Object.keys(set).length) {
            await PartnerCertification.updateOne({ _id: doc._id }, { $set: set });
            certs += 1;
          }
        }

        let bookings = 0;
        const bCursor = Booking.find({ "clientInfo.passportNumber": { $nin: [null, ""] } })
          .select("clientInfo.passportNumber").cursor();
        for (let doc = await bCursor.next(); doc; doc = await bCursor.next()) {
          const val = doc.clientInfo?.passportNumber;
          if (val && !isEncrypted(val)) {
            await Booking.updateOne({ _id: doc._id }, { $set: { "clientInfo.passportNumber": encryptField(val) } });
            bookings += 1;
          }
        }
        logger.info(`[Migration] encrypt-bank-tax-passport : ${certs} dossier(s) de certification, ${bookings} réservation(s) chiffré(s).`);
      });

      await runOnceMigration("ie-transaction-admin-validation-backfill-2026-08", async () => {
        const { default: IETransaction } = await import("./models/IETransaction.js");
        const result = await IETransaction.updateMany(
          { directPurchase: true, "adminValidation.status": { $exists: false } },
          { $set: { "adminValidation.status": "approved" } }
        );
        logger.info(`[Migration] ie-transaction-admin-validation-backfill : ${result.modifiedCount} transaction(s) traitée(s).`);
      });

      // Annonces Import/Export importées en masse : trois défauts qui rendaient
      // tout calcul de coût faux, dont deux invisibles à l'œil nu — année du
      // jour de l'import au lieu du millésime (la limite légale des 5 ans à
      // l'import ne se déclenchait donc jamais), graphies multiples du pays
      // d'origine (« CHINA », « chi'na », « 中国 » — or le taux de droit dépend
      // de l'origine), et une PHRASE en guise de pays de destination
      // (« Deliveries available worldwide »), alors que le barème douanier est
      // indexé par pays. Voir scripts/migrateIEListingData.js. Idempotente.
      await runOnceMigration("ie-listing-data-normalisation-2026-09", async () => {
        const { migrateIEListingData } = await import("./scripts/migrateIEListingData.js");
        const r = await migrateIEListingData();
        logger.info(`[Migration] ie-listing-data : ${r.anneesCorrigees} année(s), ${r.originesNormalisees} origine(s), ${r.destinationsCorrigees} destination(s) corrigées sur ${r.total} annonces.`);
      });

      // Barèmes douaniers par pays de destination. Sans eux, le moteur de coût
      // — le différenciateur de la plateforme — répond « Aucun barème
      // configuré » et l'acheteur ne voit aucun prix rendu.
      //
      // ⚠️ VOLONTAIREMENT HORS `runOnceMigration`. Cet amorçage a d'abord été
      // écrit comme une migration à usage unique : elle s'est exécutée quand la
      // liste ne contenait que le Maroc et la Côte d'Ivoire, s'est marquée
      // faite, et le Sénégal ajouté ensuite N'A JAMAIS ÉTÉ CRÉÉ — silencieusement.
      //
      // Un amorçage qui s'ENRICHIT au fil du temps n'est pas une migration :
      // c'est un état à faire converger à chaque démarrage. La fonction ne crée
      // que les pays absents et ne réécrit jamais un barème ajusté par l'admin,
      // donc la rejouer est sans effet de bord — trois lectures indexées.
      {
        const { seedImportCostConfigs } = await import("./scripts/seedImportCostConfigs.js");
        const r = await seedImportCostConfigs();
        if (r.created) logger.info(`[Amorçage] barèmes d'importation : ${r.created} créé(s), ${r.skipped} déjà présent(s).`);
      }
  } catch (err) {
    logger.error("Migrations de démarrage : échec inattendu (non bloquant) :", err.message);
  }
}

const startServer = async () => {
  try {
    await connectDB();

    // ── Contraintes d'unicité critiques : garanties construites AVANT
    // d'accepter du trafic ────────────────────────────────────────────────
    // Mongoose déclare les index dès la définition du schéma, mais leur
    // construction réelle en base (autoIndex) est asynchrone et non
    // bloquante par défaut — une écriture peut donc théoriquement arriver
    // avant que l'index ne soit prêt, juste après un déploiement qui
    // introduit un nouvel index unique (fenêtre de course étroite mais
    // réelle, trouvée en audit lors de l'ajout de l'index unique
    // CommissionLedger {transactionId, transactionType} et Invoice
    // {partner, businessId, year, month}). `Model.init()` attend la fin de
    // la construction avant de résoudre — appelé ici une seule fois au
    // démarrage, jamais réévalué en boucle ensuite.
    try {
      const [{ default: Invoice }, { default: CommissionLedger }, { default: User }] = await Promise.all([
        import("./models/Invoice.js"),
        import("./models/CommissionLedger.js"),
        import("./models/User.js"),
      ]);
      // User.init() : construit l'index {createdAt} AVANT d'accepter du trafic.
      // Sans lui, la liste des comptes admin retomberait sur un tri en mémoire
      // le temps que la construction en arrière-plan se termine — et échouerait
      // en 500 sur une collection volumineuse (voir models/User.js).
      await Promise.all([Invoice.init(), CommissionLedger.init(), User.init()]);
    } catch (err) {
      logger.error("Construction des index critiques échouée (non bloquant) :", err.message);
    }

    // ── Statut d'administrateur général explicite (2026-09) ─────────────────
    // Un compte admin sans domaine assigné EST administrateur général : ses
    // identifiants de connexion lui suffisent, aucune permission à attribuer
    // (voir constants/adminScopes.js). Cette migration ne fait que rendre ce
    // statut EXPLICITE sur les comptes existants, pour que l'interface l'affiche
    // clairement (« 👑 Administrateur général ») plutôt que de le déduire.
    // Aucun compte ne peut être bloqué par son absence.
    await runOnceMigration("admin-scope-explicit-super-admin-2026-09", async () => {
      const { default: User } = await import("./models/User.js");
      const result = await User.updateMany(
        { role: "admin", $or: [{ adminScope: { $size: 0 } }, { adminScope: { $exists: false } }] },
        { $set: { adminScope: ["super_admin"] } }
      );
      logger.info(`[Migration] admin-scope-explicit-super-admin : ${result.modifiedCount} admin(s) passé(s) en administrateur général explicite.`);
    });

    // Registre de commerce FACULTATIF (exploitant, 21/12/2026) : réévalue tout
    // de suite chaque partenaire — ceux à qui ne manquait que le registre
    // passent « validé » et publient, sans attendre le passage quotidien.
    await runOnceMigration("registre-facultatif-reevaluation-2026-12-21", async () => {
      const { default: User } = await import("./models/User.js");
      const { evaluerPartenaire } = await import("./services/validationPartenaire.js");
      const partenaires = await User.find({ role: "partenaire" }).select("_id").lean();
      let valides = 0;
      for (const p of partenaires) {
        const r = await evaluerPartenaire(p._id);
        if (r?.statut === "valide") valides += 1;
      }
      logger.info(`[Migration] registre-facultatif : ${partenaires.length} partenaire(s) réévalué(s), ${valides} validé(s).`);
    });

    // « Mon poste fiable » (exploitant, 24/12/2026) : (1) les dossiers restés
    // ouverts sur des comptes supprimés sont fermés — ils comptaient comme des
    // décisions à prendre ; (2) les partenaires restés dans l'ancien circuit
    // Fondateur (candidature, LOI, accord) sont invités une fois, sur les trois
    // canaux, à adhérer en ligne. Les annonces en attente ne sont PAS touchées
    // (celles de HO RENT sont retenues volontairement).
    await runOnceMigration("dossiers-orphelins-fermes-2026-12-24", async () => {
      const { fermerDossiersOrphelins } = await import("./services/dossiersCompteSupprime.js");
      const r = await fermerDossiersOrphelins();
      logger.info(`[Migration] dossiers orphelins fermés : ${r.verifications} vérification(s), ${r.fondateurs} dossier(s) Fondateur, ${r.exportateurs} profil(s) exportateur.`);
    });
    // CV des chauffeurs (exploitant, 24/12/2026) : exigé seulement pour un
    // chauffeur proposé au mois ou à l'embauche. Les fiches existantes avaient
    // toutes un CV (il était obligatoire) et pouvaient recevoir une demande
    // d'embauche : elles restent proposées à l'embauche. Puis les partenaires
    // chauffeurs sont réévalués — le CV ne bloque plus ceux qui n'en ont pas
    // besoin.
    await runOnceMigration("chauffeurs-cv-selon-embauche-2026-12-24", async () => {
      const { default: Driver } = await import("./models/Driver.js");
      const { default: User } = await import("./models/User.js");
      const { evaluerPartenaire } = await import("./services/validationPartenaire.js");
      const r = await Driver.updateMany({ cv: { $nin: [null, ""] }, proposeEmploi: { $ne: true } }, { $set: { proposeEmploi: true } });
      const proprietaires = await Driver.distinct("owner");
      const partenaires = await User.find({ _id: { $in: proprietaires }, role: "partenaire" }).select("_id").lean();
      for (const p of partenaires) await evaluerPartenaire(p._id);
      logger.info(`[Migration] chauffeurs-cv : ${r.modifiedCount} fiche(s) avec CV proposée(s) à l'embauche, ${partenaires.length} partenaire(s) réévalué(s).`);
    });
    // Lien de mission commun à tous les métiers (lot Loueur, 24/12/2026) : les
    // liens émis pour des chauffeurs (chauffeur.mission) passent à `mission`,
    // sans être révoqués ; l'ancien index est retiré (le nouveau est créé par
    // le schéma).
    await runOnceMigration("lien-mission-commun-2026-12-24", async () => {
      const { migrerLienMissionCommun } = await import("./services/chauffeur/intervenants.js");
      const n = await migrerLienMissionCommun();
      logger.info(`[Migration] lien-mission-commun : ${n} réservation(s) reprise(s).`);
    });
    await runOnceMigration("invitation-adhesion-fondateur-2026-12-24", async () => {
      const { inviterAncienCircuit } = await import("./services/invitationAdhesionFondateur.js");
      const r = await inviterAncienCircuit();
      logger.info(`[Migration] invitation adhésion Fondateur : ${r.invites} partenaire(s) invité(s), ${r.ignores} ignoré(s)${r.offreFermee ? " (offre fermée)" : ""}.`);
    });
    // Réponses des prospects (25/12/2026) : messages « à traiter » relus avec
    // l'analyse corrigée (brouillons prêts, rien n'est envoyé) ; tâches
    // « Répondre au message WhatsApp » ouvertes par un répondeur automatique, closes.
    await runOnceMigration("reponses-prospects-reexamen-2026-12-25", async () => {
      const { reexaminerATraiter } = await import("./services/reponsesProspects.js");
      const { cloreTachesRepondeurs } = await import("./services/campagneWhatsApp.js");
      const r = await reexaminerATraiter();
      const w = await cloreTachesRepondeurs();
      logger.info(`[Migration] réponses prospects : ${r.prets}/${r.examines} e-mail(s) avec brouillon prêt, ${w} tâche(s) WhatsApp de répondeur close(s).`);
    });
    // Grille de l'Espace Gratuit dès maintenant (lot 3, exploitant 23/12/2026) :
    // dates du lot posées sur la configuration (si elle porte encore le
    // 01/07/2027), puis préavis de 30 jours envoyé UNE fois aux partenaires
    // existants dont la commission changera (application + e-mail).
    await runOnceMigration("grille-gratuite-maintenant-2026-12-26", async () => {
      // Dates seulement : le préavis part 30 jours avant la date des comptes
      // anciens (startPreavisGrilleGratuiteScheduler), jamais au déploiement.
      const { appliquerDatesGrilleGratuite } = await import("./services/preavisGrilleGratuite.js");
      const d = await appliquerDatesGrilleGratuite();
      logger.info(`[Migration] grille gratuite : dates ${d.modifie ? "posées" : "inchangées"}.`);
    });
    // Commandes d'abonnement de septembre sans devise (accord de l'exploitant,
    // 28/12/2026) : plus affichées aux partenaires comme sommes dues en USD.
    // Découpage des formules (exploitant 31/12/2026) : partenaires pour qui le
    // partage de vitrine, Ma flotte, le fichier clients et les entreprises
    // multiples se ferment, prévenus UNE fois (application + e-mail).
    await runOnceMigration("annonce-decoupage-formules-2026-12-31", async () => {
      const { annoncerDecoupageFormules } = await import("./services/annonceDecoupageFormules.js");
      const r = await annoncerDecoupageFormules();
      logger.info(`[Migration] découpage des formules : ${r.prevenus} partenaire(s) prévenu(s), ${r.emails} e-mail(s), sur ${r.examines}.`);
    });
    // Vérifications allégées (exploitant, 31/12/2026) : une société ne fait
    // vérifier que l'identité de son gérant, le CV n'est plus exigé de
    // personne. Les partenaires chauffeurs sont réévalués tout de suite :
    // ceux qui n'attendaient qu'un permis de chauffeur ou un CV passent
    // « validé », leurs fiches en attente sont publiées (publierFichesChauffeur)
    // et ces pièces disparaissent de leurs relances.
    await runOnceMigration("verifications-allegees-2026-12-31", async () => {
      const { default: Driver } = await import("./models/Driver.js");
      const { default: User } = await import("./models/User.js");
      const { evaluerPartenaire } = await import("./services/validationPartenaire.js");
      const proprietaires = await Driver.distinct("owner");
      const partenaires = await User.find({
        role: "partenaire",
        $or: [{ _id: { $in: proprietaires } }, { partnerActivity: "chauffeur" }, { partnerActivities: "chauffeur" }],
      }).select("_id").lean();
      let valides = 0;
      for (const p of partenaires) {
        const r = await evaluerPartenaire(p._id);
        if (r?.statut === "valide") valides += 1;
      }
      logger.info(`[Migration] vérifications allégées : ${partenaires.length} partenaire(s) chauffeur réévalué(s), ${valides} validé(s).`);
    });
    await runOnceMigration("commandes-sans-devise-expirees-2026-12-28", async () => {
      const { expirerCommandesSansDevise } = await import("./services/finance/commandesAnciennes.js");
      logger.info(`[Migration] ${await expirerCommandesSansDevise()} abonnement(s) avec commande sans devise passée(s) en « failed ».`);
    });


    // ── BullMQ : queues + workers (si Redis configuré) ───────────────────
    await initQueues();

    // Amorce la connexion Redis générale (cache/révocation token — distincte
    // de la connexion BullMQ ci-dessus) dès le démarrage plutôt que d'attendre
    // le premier appel réel (voir utils/tokenRevocation.js pour le bug corrigé
    // que ceci accélère la résorption de : sans cet appel, isRedisAvailable()
    // restait "false" jusqu'à la première requête authentifiée).
    const { getRedisClient } = await import("./config/redis.js");
    getRedisClient();

    // ── Relance automatique des dossiers partenaire incomplets ───────────
    // En mémoire (pas de job Redis) — voir utils/partnerReminders.js.
    startPartnerReminderScheduler();

    // ── Rapport mensuel de performance (abonnés Business et au-delà) ─────
    // En mémoire (pas de job Redis) — voir utils/monthlyPartnerReport.js.
    startMonthlyReportScheduler();

    // ── Rappel automatique avant prise en charge (location) ──────────────
    // En mémoire (pas de job Redis) — voir utils/bookingReminders.js.
    startBookingReminderScheduler();

    // ── Délai de réponse partenaire — Booking Engine (2026-09) ───────────
    // En mémoire (pas de job Redis) — voir utils/partnerResponseReminders.js.
    startPartnerResponseScheduler();

    // ── Import-export : réservation non confirmée sous 72 h → expirée (23/12/2026) ──
    startExpirationReservationsIE();

    // ── Demandes d'essai : SLA partenaire, résultat, suivi client ─────────
    // En mémoire (pas de job Redis) — voir utils/salesLeadScheduler.js.
    startSalesLeadScheduler();

    // ── Publication des annonces pré-approuvées ──────────────────────────
    // En mémoire (pas de job Redis) — voir utils/publicationPlanifiee.js.
    startPublicationScheduler();

    // ── Rapport hebdomadaire du funnel vente aux admins (lundi) ──────────
    startWeeklyFunnelReportScheduler();
    // Digest quotidien « à traiter aujourd'hui » des admins (suivi sans gate).
    startDailyOpsDigestScheduler();
    // Campagne de recrutement : 20 e-mails par jour, lundi-samedi dès 10 h (20/12/2026).
    startCampagneAutoScheduler();
    startCampagnesProspectionScheduler();
    startContactsClientsScheduler();
    startCampagneWhatsAppScheduler();
    // Récapitulatif hebdomadaire des loueurs, le lundi (audit commercial 06/12).
    startRecapHebdoScheduler();
    // Alertes de recherche des acheteurs, au plus une fois par jour (2026-12-17).
    startAlertesRechercheScheduler();
    // Taux de change de marché, une fois par jour (services/tauxDeChangeAuto.js).
    startTauxDeChangeAuto();
    startGouvernanceAdmin();

    // ── Alerte quotidienne sur les échecs d'envoi e-mail/SMS/WhatsApp/push ─
    startCommunicationHealthScheduler();

    // ── Relance automatique des profils/comptes incomplets (tous rôles) ──
    startAccountHealthScheduler();
    startInvoiceReminderScheduler();
    import("./services/preavisGrilleGratuite.js").then((m) => m.startPreavisGrilleGratuiteScheduler()).catch((e) => logger.error("[Préavis grille gratuite] planificateur :", e.message));
    startFacturationMensuelleScheduler();
    // Rappels d'échéance des formules (J-7, J-3, fin ; Fondateur J-30) — 01/01/2027.
    import("./services/rappelsFormules.js").then((m) => m.startRappelsFormulesScheduler()).catch((e) => logger.error("[Rappels formules] planificateur :", e.message));
    startLitigeRelancesScheduler();
    startAvailabilityScheduler();
    startDemoScheduler();
    startControleScheduler();

    const PORT = process.env.PORT || 5001;

    const http    = await import("http");
    const { Server } = await import("socket.io");
    const server  = http.createServer(app);

    // ── Socket.io — Temps réel partenaire & admin ────────────────────────────
    const io = new Server(server, {
      cors: {
        origin: (origin, callback) => {
          if (!origin || isOriginAllowed(origin)) return callback(null, true);
          callback(new Error(`CORS bloqué (socket.io) : origine ${origin} non autorisée`));
        },
        methods:     ["GET", "POST"],
        credentials: true,
      },
    });

    global._io = io;

    // Socket.io : vérifier le JWT avant d'autoriser la connexion
    const { verify: jwtVerify } = await import("jsonwebtoken");
    const JWT_SECRET = process.env.JWT_SECRET;

    // Mêmes contrôles que l'authentification HTTP (middleware/auth.js) — ils
    // manquaient ici (audit sécurité 2026-09), avec trois conséquences :
    //   • le RÔLE était lu dans le jeton et non en base : un administrateur
    //     rétrogradé gardait un jeton portant role:"admin" jusqu'à 7 jours et
    //     restait abonné au canal des admins, continuant de recevoir en temps
    //     réel litiges, dossiers KYC et alertes financières ;
    //   • ni `isActive`, ni `tokenVersion`, ni la révocation n'étaient
    //     vérifiés : une déconnexion, un blocage de compte ou un changement de
    //     mot de passe coupaient la session HTTP, jamais la socket ;
    //   • un jeton à usage restreint (challenge 2FA) ouvrait la socket, donc
    //     les notifications privées de la victime.
    io.use(async (socket, next) => {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (!token) return next(); // Connexion anonyme tolérée (lecture publique)
      try {
        const decoded = jwtVerify(token, JWT_SECRET, { algorithms: ["HS256"] });
        if (decoded.purpose) return next(); // jeton à usage restreint → anonyme

        const { isAccessTokenRevoked } = await import("./utils/tokenRevocation.js");
        if (decoded.jti && await isAccessTokenRevoked(decoded.jti)) return next();

        const { default: User } = await import("./models/User.js");
        const user = await User.findById(decoded.id || decoded.userId)
          .select("role isActive tokenVersion")
          .lean();
        if (!user || user.isActive === false) return next();
        if ((decoded.tokenVersion || 0) !== (user.tokenVersion || 0)) return next();

        socket.data.userId = user._id.toString();
        socket.data.role   = user.role; // rôle RÉEL, relu en base
        next();
      } catch {
        next(); // Token invalide → connexion anonyme
      }
    });

    io.on("connection", (socket) => {
      const userId = socket.data.userId;
      const role   = socket.data.role;
      if (userId) {
        socket.join(`user_${userId}`);
        if (role === "partenaire" || role === "admin") socket.join(`partner_${userId}`);
        if (role === "admin") socket.join("admins");
      }
      socket.on("disconnect", () => {});
    });

    // SO_REUSEADDR : permet de réutiliser un port en TIME_WAIT (Windows)
    server.listen({ port: PORT, exclusive: false }, () => {
      const env = process.env.NODE_ENV || "development";
      logger.info(`VIT AUTO API démarré — ${env.toUpperCase()}`, {
        port: PORT, corsHosts: ALLOWED_HOSTS.join(", "),
      });
      // Après l'ouverture du port : le service répond au healthcheck et sert
      // le trafic pendant que les migrations tournent (voir runStartupMigrations).
      runStartupMigrations();
    });

    // Gestion propre du port déjà occupé
    server.on("error", (err) => {
      if (err.code === "EADDRINUSE") {
        logger.error(`Port ${PORT} déjà utilisé`);
        process.exit(1);
      } else {
        logger.error("Erreur serveur", { message: err.message });
        process.exit(1);
      }
    });

    // Shutdown gracieux SIGTERM (Kubernetes, Docker, Railway)
    const gracefulShutdown = async (signal) => {
      logger.info(`Signal ${signal} reçu — arrêt gracieux`);
      server.close(async () => {
        logger.info("Serveur HTTP fermé — fermeture des queues BullMQ");
        try {
          const { closeQueues } = await import("./queue/index.js");
          await closeQueues();
        } catch { /* ignoré volontairement */ }
        try {
          const mongoose = (await import("mongoose")).default;
          await mongoose.connection.close();
        } catch { /* ignoré volontairement */ }
        process.exit(0);
      });
      setTimeout(() => { logger.error("Timeout shutdown — force exit"); process.exit(1); }, 30000);
    };
    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
    process.on("SIGINT",  () => gracefulShutdown("SIGINT"));

  } catch (error) {
    logger.error("Erreur démarrage", { message: error.message, stack: error.stack });
    process.exit(1);
  }
};

// Ne démarre le serveur (connexion Mongo réelle, queues, écoute HTTP/Socket.io)
// que lorsque ce fichier est exécuté directement (`node server.js`, utilisé par
// Railway) — pas quand il est importé pour son `app` Express (tests HTTP via
// supertest, voir server/tests/http.*.test.js). `app` reste exportée dans les
// deux cas : la construction des middlewares/routes ci-dessus est inconditionnelle.
// pathToFileURL résout aussi bien un argv[1] relatif ("node server.js" depuis
// server/) qu'absolu — une comparaison littérale `file://${process.argv[1]}`
// échoue silencieusement dès que Node ne fournit pas déjà un chemin absolu
// (le cas par défaut), empêchant startServer() de tourner en production.
const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  startServer();
}

export default app;
export { startServer };
