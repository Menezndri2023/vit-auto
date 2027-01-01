/**
 * VIT AUTO — BullMQ Queue System
 *
 * Point d'entrée unique.
 * Usage :
 *   import { initQueues, dispatch } from "../queue/index.js";
 *   await initQueues();
 *   dispatch.bookingCreated(booking, client, vehicle);
 */
import { Queue } from "bullmq";
import logger from "../utils/logger.js";
import { QUEUE_NAMES, QUEUE_OPTIONS, PRIORITY } from "./definitions.js";
import { initQueueConnection, isConnectionHardBroken } from "./connection.js";
import { newBookingClientPush, bookingConfirmedClientPush } from "../services/communication/templates/push/BookingPush.js";
import { nonBloquant } from "../utils/nonBloquant.js";

// ── Registre des queues ───────────────────────────────────────────────────────
let _queues = {};
let _workers = [];
let _ready = false;
let _workersPaused = false;
let _pauseMonitor = null;

// ── Initialisation ────────────────────────────────────────────────────────────
export async function initQueues() {
  const conn = await initQueueConnection();
  if (!conn) {
    logger.warn("[Queue] Mode synchrone — BullMQ désactivé (REDIS_URL manquant)");
    return false;
  }

  // Créer toutes les queues
  for (const name of Object.values(QUEUE_NAMES)) {
    _queues[name] = new Queue(name, {
      connection:         conn,
      defaultJobOptions:  QUEUE_OPTIONS[name] || {},
    });
  }

  _ready = true;
  logger.info("[Queue] Toutes les queues initialisées", { queues: Object.values(QUEUE_NAMES).join(", ") });

  // Démarrer tous les workers
  await startAllWorkers(conn);
  startPauseMonitor();
  return true;
}

// ── Surveillance panne dure Redis ─────────────────────────────────────────────
// Vérification purement locale (aucun appel Redis) : quand une panne dure est
// détectée (ex: quota Upstash), on met les workers en pause pour arrêter de
// solliciter Redis en boucle — les jobs continuent d'être traités via le
// fallback synchrone de enqueue(). Reprise automatique dès que ça se résorbe.
function startPauseMonitor() {
  if (_pauseMonitor) return;
  _pauseMonitor = setInterval(() => {
    const broken = isConnectionHardBroken();
    if (broken && !_workersPaused) {
      _workersPaused = true;
      _workers.forEach((w) => w.pause(true).catch(nonBloquant("index")));
      logger.warn("[Queue] Workers mis en pause (panne Redis dure)");
    } else if (!broken && _workersPaused) {
      _workersPaused = false;
      // bullmq 6 : resume() est asynchrone — une erreur ne doit pas devenir un
      // rejet non géré (qui arrêterait le processus).
      _workers.forEach((w) => Promise.resolve(w.resume()).catch(nonBloquant("index")));
      logger.info("[Queue] Workers repris (Redis rétabli)");
    }
  }, 5000);
  _pauseMonitor.unref?.();
}

async function startAllWorkers(conn) {
  const [
    { startEmailWorker },
    { startSmsWorker },
    { startWhatsAppWorker },
    { startNotificationWorker },
    { startPdfWorker },
    { startOcrWorker },
    { startImportWorker },
    { startAiWorker },
    { startPartnerFeedWorker },
  ] = await Promise.all([
    import("./workers/email.worker.js"),
    import("./workers/sms.worker.js"),
    import("./workers/whatsapp.worker.js"),
    import("./workers/notification.worker.js"),
    import("./workers/pdf.worker.js"),
    import("./workers/ocr.worker.js"),
    import("./workers/import.worker.js"),
    import("./workers/ai.worker.js"),
    import("./workers/partnerFeed.worker.js"),
  ]);

  _workers = [
    startEmailWorker(conn),
    startSmsWorker(conn),
    startWhatsAppWorker(conn),
    startNotificationWorker(conn),
    startPdfWorker(conn),
    startOcrWorker(conn),
    startImportWorker(conn),
    startAiWorker(conn),
    startPartnerFeedWorker(conn),
  ].filter(Boolean);

  logger.info("[Queue] Workers démarrés", { count: _workers.length });
}

// ── Utilitaires ───────────────────────────────────────────────────────────────
export const isReady = () => _ready;

export async function getQueueStats() {
  if (!_ready) return null;
  const stats = {};
  for (const [name, q] of Object.entries(_queues)) {
    stats[name] = await q.getJobCounts("waiting", "active", "completed", "failed", "delayed").catch(() => ({}));
  }
  return stats;
}

export async function closeQueues() {
  if (_pauseMonitor) { clearInterval(_pauseMonitor); _pauseMonitor = null; }
  await Promise.all(_workers.map((w) => w.close?.().catch(nonBloquant("index"))));
  await Promise.all(Object.values(_queues).map((q) => q.close?.().catch(nonBloquant("index"))));
  const { closeQueueConnection } = await import("./connection.js");
  await closeQueueConnection();
  _ready = false;
  logger.info("[Queue] Fermeture propre effectuée");
}

// ── Fallback synchrone (Redis/BullMQ indisponible) ────────────────────────────
// Chaque entrée charge (dynamiquement, comme startAllWorkers) la fonction de
// traitement exportée par le worker correspondant, pour exécuter le job en
// synchrone quand la queue n'est pas prête — au lieu de le perdre silencieusement.
const SYNC_FALLBACK_LOADERS = {
  [QUEUE_NAMES.EMAIL]:        async () => (await import("./workers/email.worker.js")).processEmail,
  [QUEUE_NAMES.SMS]:          async () => (await import("./workers/sms.worker.js")).processSmsJob,
  [QUEUE_NAMES.WHATSAPP]:     async () => (await import("./workers/whatsapp.worker.js")).processWhatsAppJob,
  [QUEUE_NAMES.NOTIFICATION]: async () => (await import("./workers/notification.worker.js")).processNotificationJob,
  [QUEUE_NAMES.PDF]:          async () => (await import("./workers/pdf.worker.js")).processPdfJob,
  [QUEUE_NAMES.OCR]:          async () => (await import("./workers/ocr.worker.js")).processOcrJob,
  [QUEUE_NAMES.IMPORT]:       async () => (await import("./workers/import.worker.js")).processImportJob,
  [QUEUE_NAMES.AI]:           async () => (await import("./workers/ai.worker.js")).processAiJob,
  [QUEUE_NAMES.PARTNER_FEED]: async () => (await import("./workers/partnerFeed.worker.js")).processPartnerFeedJob,
};

// Queues dont le traitement peut être long (téléchargement d'images, écritures DB
// en volume) : on les exécute après la réponse HTTP en cours (setImmediate) pour
// éviter un timeout de la requête. Le comportement observable reste identique
// (le job est bien traité), seule la latence change — comme en mode BullMQ normal.
const DEFERRED_SYNC_QUEUES = new Set([QUEUE_NAMES.PARTNER_FEED]);

async function runSyncFallback(queueName, jobName, data) {
  const loadProcessor = SYNC_FALLBACK_LOADERS[queueName];
  if (!loadProcessor) {
    logger.error("[Queue] Aucun fallback synchrone connu pour cette queue — job perdu", { queue: queueName, job: jobName });
    return null;
  }

  const fakeJob = { id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: jobName, data };

  const execute = async () => {
    try {
      const processFn = await loadProcessor();
      await processFn(fakeJob);
      logger.info("[Queue] Fallback synchrone exécuté avec succès", { queue: queueName, job: jobName, jobId: fakeJob.id });
    } catch (err) {
      logger.error("[Queue] Échec du fallback synchrone — job perdu", { queue: queueName, job: jobName, jobId: fakeJob.id, error: err.message });
    }
  };

  if (DEFERRED_SYNC_QUEUES.has(queueName)) {
    // Ne bloque pas la requête HTTP en cours : traitement différé après la réponse.
    setImmediate(execute);
    return fakeJob.id;
  }

  await execute();
  return fakeJob.id;
}

// ── Circuit-breaker Redis ──────────────────────────────────────────────────
// Si un quota Redis (ex: Upstash) est dépassé, CHAQUE q.add() échoue de toute
// façon — les retenter à chaque requête HTTP ne fait qu'ajouter de la latence
// et du bruit dans les logs pour rien. Après un échec, on saute directement le
// fallback synchrone pendant un court délai plutôt que de re-solliciter Redis
// à chaque appel ; un succès referme aussitôt le circuit (reprise automatique
// dès que le quota/la connexion redevient disponible).
const REDIS_BREAKER_COOLDOWN_MS = 60_000;
// Au-delà de ce délai, Redis est considéré injoignable et le job part en
// traitement synchrone. Volontairement court : ce délai s'ajoute au temps de
// réponse d'une requête HTTP utilisateur (création de réservation, paiement…).
const ENQUEUE_TIMEOUT_MS = 3_000;
let _redisBrokenUntil = 0;

// ── Fonction d'enqueue bas niveau ─────────────────────────────────────────────
export async function enqueue(queueName, jobName, data, opts = {}) {
  const q = _queues[queueName];
  if (!q) {
    // Redis indisponible (REDIS_URL manquant ou jamais connecté) — fallback synchrone.
    logger.warn("[Queue] Queue indisponible — fallback synchrone", { queue: queueName, job: jobName });
    return runSyncFallback(queueName, jobName, data);
  }
  if (Date.now() < _redisBrokenUntil) {
    logger.warn("[Queue] Circuit Redis ouvert (échec récent) — fallback synchrone direct", { queue: queueName, job: jobName });
    return runSyncFallback(queueName, jobName, data);
  }
  try {
    // Délai maximal d'attente sur Redis. Sans lui, `q.add` peut ne JAMAIS
    // rendre la main : la connexion est créée avec `maxRetriesPerRequest: null`
    // et l'offline queue d'ioredis activée (voir queue/connection.js), donc si
    // Redis devient injoignable (DNS, identifiants rotés, partition réseau) la
    // commande est mise en file d'attente locale indéfiniment au lieu d'être
    // rejetée. Le `catch` ci-dessous — et donc tout le filet de sécurité
    // synchrone — n'était alors jamais atteint : la requête HTTP appelante
    // restait suspendue (réservation créée, mais aucun email/notification
    // envoyé, et le client voyait une page qui tourne jusqu'au 504).
    const job = await Promise.race([
      q.add(jobName, data, opts),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Redis ne répond pas après ${ENQUEUE_TIMEOUT_MS}ms`)), ENQUEUE_TIMEOUT_MS).unref?.()
      ),
    ]);
    _redisBrokenUntil = 0;
    return job.id;
  } catch (err) {
    // Redis était connecté mais l'ajout échoue (ex : quota Upstash dépassé) — même filet
    // de sécurité que ci-dessus pour ne jamais perdre le job silencieusement.
    _redisBrokenUntil = Date.now() + REDIS_BREAKER_COOLDOWN_MS;
    logger.error("[Queue] Erreur enqueue — bascule en fallback synchrone (circuit ouvert 60s)", { queue: queueName, job: jobName, error: err.message });
    return runSyncFallback(queueName, jobName, data);
  }
}

// ── Planification (delayed job) ────────────────────────────────────────────────
export async function schedule(queueName, jobName, data, delayMs) {
  return enqueue(queueName, jobName, data, { delay: delayMs });
}

// ══════════════════════════════════════════════════════════════════════════════
// DISPATCHERS MÉTIER — fonctions haut-niveau pour les controllers
// ══════════════════════════════════════════════════════════════════════════════

export const dispatch = {

  // ── Notification push native (iOS/Android) ──────────────────────────────────
  // Résout les pushTokens de l'utilisateur puis enqueue vers le canal "push"
  // déjà routé par notification.worker.js → CommunicationService.sendViaPush.
  // No-op silencieux si l'utilisateur n'a aucun appareil natif enregistré (voir
  // NotificationContext.jsx côté client) — ne bloque jamais l'appelant.
  async pushNotification(userId, title, body, data = {}) {
    if (!userId) return;
    const User = (await import("../models/User.js")).default;
    const user = await User.findById(userId).select("pushTokens").lean();
    const tokens = user?.pushTokens || [];
    if (!tokens.length) return;
    await enqueue(QUEUE_NAMES.NOTIFICATION, "push_notification", {
      channel: "push",
      to:      tokens,
      title,
      body,
      data,
    });
  },

  // ── Booking ────────────────────────────────────────────────────────────────
  async bookingCreated(booking, client, vehicle) {
    const bId  = booking._id?.toString() || booking.id;
    const ref  = booking.reference;

    await Promise.allSettled([
      // Email confirmation client
      client?.email && enqueue(QUEUE_NAMES.EMAIL, "booking_confirmation", {
        type: "booking_confirmation",
        to:   client.email,
        userId: client._id?.toString(),
        data: {
          firstName:    client.firstName,
          reference:    ref,
          vehicleTitle: vehicle?.title || "Véhicule",
          startDate:    booking.location?.startDate,
          endDate:      booking.location?.endDate,
          montantTotal: booking.montantTotal,
          type:         booking.type,
        },
      }),

      // SMS client
      client?.phone && enqueue(QUEUE_NAMES.SMS, "booking_confirmed_sms", {
        type: "booking_confirmed",
        to:   client.phone,
        data: { reference: ref, vehicleTitle: vehicle?.title, firstName: client.firstName },
      }),

      // Notification interne client — email dédié déjà envoyé juste au-dessus
      // (booking_confirmation) pour ce même événement/destinataire : skipEmail
      // évite un doublon avec le filet email générique (Notification.js).
      // pushTitle/pushBody : modèle dédié au push (voir templates/push/BookingPush.js),
      // plus court/actionnable que le texte in-app ci-dessus.
      client?._id && enqueue(QUEUE_NAMES.NOTIFICATION, "booking_created_notif", {
        channel: "internal",
        userId:  client._id?.toString(),
        type:    "new_booking",   // "booking" n'existe pas dans l'enum Notification.type — échec silencieux sinon
        titre:   "🚗 Réservation créée",
        message: `Votre réservation ${ref} a été enregistrée. En attente de confirmation du partenaire.`,
        lien:    `/dashboard`,
        skipEmail: true,
        ...(() => { const p = newBookingClientPush({ reference: ref, vehicleTitle: vehicle?.title }); return { pushTitle: p.title, pushBody: p.body }; })(),
      }),

      // Notification partenaire : PAS ici. Depuis la transmission directe
      // (2026-09-14), chaque réservation passe par adminValidateBooking, qui
      // notifie le partenaire (application + e-mail + push) et lui envoie le
      // WhatsApp avec boutons. Celle-ci la doublait : 2 notifications et
      // 2 e-mails par réservation (constaté le 2026-12-06).

      // AI : analyse risque — purement INFORMATIVE depuis la transmission
      // directe au partenaire (2026-09-14, voir bookingController) : elle
      // renseigne Booking.fraudCheck et alerte les admins en risque élevé,
      // sans plus décider d'aucune approbation (voir ai.worker.js).
      client?._id && enqueue(QUEUE_NAMES.AI, "fraud_check", {
        type: "fraud_detection",
        data: {
          bookingId:   bId,
          userId:      client._id?.toString(),
          amount:      booking.montantTotal,
          // Essai (restructuration 2026-09) : le client conduit seul le
          // véhicule d'un tiers avant tout engagement — toujours revu par un
          // vrai admin, jamais par ce score automatique (voir ai.worker.js).
          bookingType: booking.type,
        },
      }, { priority: PRIORITY.NORMAL }),
    ]);
  },

  async bookingStatusChanged(booking, client, vehicle, newStatus) {
    const ref = booking.reference;

    // `type` doit être une valeur existante de l'enum Notification.type — "booking"
    // n'en fait pas partie (échouait silencieusement pour TOUS les changements de
    // statut). booking_confirmed/completed/cancelled existent déjà spécifiquement ;
    // in_progress n'a pas d'équivalent dédié, "system" est le fallback générique
    // déjà utilisé ailleurs (ex: vehicleController) pour ce cas.
    const STATUS_MESSAGES = {
      confirmed:    { type: "booking_confirmed", titre: "✅ Réservation confirmée", message: `Votre réservation ${ref} est confirmée.` },
      in_progress:  { type: "system",            titre: "🚗 Location en cours", message: `Votre réservation ${ref} est maintenant en cours.` },
      completed:    { type: "booking_completed", titre: "✅ Location terminée", message: `Votre réservation ${ref} est terminée. Merci !` },
      cancelled:    { type: "booking_cancelled", titre: "❌ Réservation annulée", message: `Votre réservation ${ref} a été annulée.` },
    };

    const notif = STATUS_MESSAGES[newStatus];
    if (notif && client?._id) {
      const confirmedPush = newStatus === "confirmed" ? bookingConfirmedClientPush({ reference: ref, vehicleTitle: vehicle?.title }) : null;
      await enqueue(QUEUE_NAMES.NOTIFICATION, `booking_${newStatus}`, {
        channel: "internal",
        userId:  client._id?.toString(),
        type:    notif.type,
        titre:   notif.titre,
        message: notif.message,
        // Page de suivi unique de la réservation (lot 3b, 22/12/2026).
        lien:    booking._id ? `/suivi/${booking._id}` : `/dashboard`,
        // "confirmed" a déjà un email dédié (booking_accepted_email, juste en
        // dessous) — skipEmail évite le doublon avec le filet générique. Les
        // autres statuts (in_progress/completed/cancelled) n'ont aujourd'hui
        // aucun email dédié : ils reçoivent désormais le filet générique.
        skipEmail: newStatus === "confirmed",
        ...(confirmedPush ? { pushTitle: confirmedPush.title, pushBody: confirmedPush.body } : {}),
      });
    }

    // Email si confirmé
    if (newStatus === "confirmed" && client?.email) {
      await enqueue(QUEUE_NAMES.EMAIL, "booking_accepted_email", {
        type:   "booking_accepted",
        to:     client.email,
        userId: client._id?.toString(),
        data:   { firstName: client.firstName, reference: ref, vehicleTitle: vehicle?.title },
      });
    }
  },

  // ── WhatsApp partenaire : nouvelle réservation validée ──────────────────────
  // Appelé UNIQUEMENT depuis bookingController.adminValidateBooking (decision
  // "approved") — jamais à la création (voir le commentaire "Gate admin
  // obligatoire" dans createBooking : le partenaire ne doit rien savoir d'une
  // demande avant qu'un admin ne l'ait validée). Nécessite un template Meta
  // pré-approuvé nommé "new_booking_partner" (catégorie UTILITY) — voir
  // server/services/communication/channels/WhatsAppChannel.js pour les
  // identifiants requis (WHATSAPP_TOKEN/WHATSAPP_PHONE_ID). Silencieux tant
  // que ces identifiants ne sont pas configurés (sendWhatsApp gère déjà ce cas).
  async partnerBookingApproved(booking, ownerId, serviceTitle) {
    if (!ownerId) return;
    const User = (await import("../models/User.js")).default;
    const owner = await User.findById(ownerId).select("firstName phone").lean();
    if (!owner?.phone) return;

    const clientName = `${booking.clientInfo?.firstName || ""} ${booking.clientInfo?.lastName || ""}`.trim() || "Client";
    const bookingId = booking._id?.toString();
    // Booking Engine — livraison (2026-09) : le partenaire voit directement le
    // mode de récupération choisi par le client dans la notification initiale
    // (§34 du cahier des charges) — accepter confirme la livraison du même
    // geste (voir bookingActionService.acceptBooking).
    const pickupInfo = booking.location?.pickupMethod === "livraison"
      ? `Livraison — ${booking.location.pickupPosition?.address || booking.location.pickupLocation || "adresse à confirmer"}`
      : "Retrait en agence";
    await enqueue(QUEUE_NAMES.WHATSAPP, "new_booking_partner_wa", {
      to:       owner.phone,
      template: "new_booking_partner",
      language: "fr",
      userId:   ownerId.toString(),
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: owner.firstName || "Partenaire" },
            { type: "text", text: booking.reference || "" },
            { type: "text", text: serviceTitle || "votre annonce" },
            { type: "text", text: clientName },
            { type: "text", text: pickupInfo },
          ],
        },
        // Boutons de réponse rapide (Booking Engine, 2026-09) — le template
        // Meta approuvé doit déclarer 3 boutons "quick_reply" dans cet ordre
        // exact (Accepter/Refuser/Alternative) ; le payload ici porte l'ID de
        // réservation, relu par whatsappController.handleInteractiveButton.
        { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: `ACCEPT_${bookingId}` }] },
        { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: `REJECT_${bookingId}` }] },
        { type: "button", sub_type: "quick_reply", index: "2", parameters: [{ type: "payload", payload: `ALT_${bookingId}` }] },
      ],
      data: { bookingId },
    });
  },

  // ── WhatsApp partenaire : toute autre demande client (2026-10-07) ─────────
  // Règle de l'exploitant : le partenaire est prévenu sur WhatsApp de CHAQUE
  // demande d'un client. Les réservations passent par new_booking_partner
  // (ci-dessus, avec boutons) ; tout le reste (embauche, import/export, achat,
  // essai-vente, devis accepté) par ce modèle générique, à créer dans Meta :
  //   nom : nouvelle_demande_partenaire — catégorie Utilitaire — langue fr
  //   corps : « Bonjour {{1}}, vous avez reçu {{2}} sur VIT AUTO : {{3}}.
  //            Référence : {{4}}. Répondez au client depuis votre espace
  //            partenaire sur vit-auto.com. »
  // Un modèle est obligatoire : Meta refuse le texte libre hors de la fenêtre
  // de 24 h ouverte par le destinataire.
  async nouvelleDemandePartenaire(partnerId, { demande, detail, reference }) {
    if (!partnerId) return;
    const User = (await import("../models/User.js")).default;
    const owner = await User.findById(partnerId).select("firstName phone").lean();
    if (!owner?.phone) return;
    const court = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n) || "—";
    await enqueue(QUEUE_NAMES.WHATSAPP, "nouvelle_demande_partenaire_wa", {
      to:       owner.phone,
      template: "nouvelle_demande_partenaire",
      language: "fr",
      userId:   partnerId.toString(),
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: court(owner.firstName || "Partenaire", 60) },
          { type: "text", text: court(demande, 80) },
          { type: "text", text: court(detail, 300) },
          { type: "text", text: court(reference, 60) },
        ],
      }],
    });
  },

  // ── WhatsApp partenaire : formule qui va s'arrêter (01/01/2027) ───────────
  // Modèle approuvé par Meta le 01/01/2027 :
  //   nom : rappel_formule_partenaire — catégorie Utilitaire — langue fr
  //   corps : « Bonjour {{1}}, votre formule {{2}} VIT AUTO se termine le
  //            {{3}}. Renouvelez-la depuis Mon compte › Ma formule sur
  //            vit-auto.com. » + bouton « Renouveler » (vit-auto.com/plans).
  // Envoyé seulement quand la formule s'arrête vraiment (rappelsFormules.js).
  async rappelFormulePartenaire(partnerId, { formule, date }) {
    if (!partnerId) return;
    const User = (await import("../models/User.js")).default;
    const owner = await User.findById(partnerId).select("firstName phone isTestAccount").lean();
    if (!owner?.phone || owner.isTestAccount) return;
    const court = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n) || "—";
    await enqueue(QUEUE_NAMES.WHATSAPP, "rappel_formule_partenaire_wa", {
      to:       owner.phone,
      template: "rappel_formule_partenaire",
      language: "fr",
      userId:   partnerId.toString(),
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: court(owner.firstName || "Partenaire", 60) },
          { type: "text", text: court(formule, 60) },
          { type: "text", text: court(date, 20) },
        ],
      }],
    });
  },

  // ── KYC ───────────────────────────────────────────────────────────────────
  async kycSubmitted(userId, userEmail, firstName) {
    await Promise.allSettled([
      // Validation serveur asynchrone (score + anti-fraude)
      enqueue(QUEUE_NAMES.OCR, "validate_kyc", {
        type: "validate_kyc_data",
        userId,
      }, { priority: PRIORITY.NORMAL }),

      // Email confirmation soumission
      userEmail && enqueue(QUEUE_NAMES.EMAIL, "kyc_submitted_email", {
        type:   "kyc_submitted",
        to:     userEmail,
        userId,
        data:   { firstName },
      }),
    ]);
  },

  async kycReviewed(userId, userEmail, firstName, decision, note) {
    const emailType = decision === "VERIFIE" ? "kyc_approved" : "kyc_rejected";
    await Promise.allSettled([
      userEmail && enqueue(QUEUE_NAMES.EMAIL, "kyc_review_email", {
        type:   emailType,
        to:     userEmail,
        userId,
        data:   { firstName, reason: note },
      }),
    ]);
  },

  // ── Partenaires ──────────────────────────────────────────────────────────
  async partnerWelcome(userId, email, firstName) {
    await enqueue(QUEUE_NAMES.EMAIL, "welcome_partner_email", {
      type:   "welcome_partner",
      to:     email,
      userId,
      data:   { firstName },
    });
  },

  async loiReady(userId, email, partnerName, companyName, loiContent, referenceNumber, signLink, expiresAt) {
    // PDF + email en un seul job PDF worker
    await enqueue(QUEUE_NAMES.PDF, "generate_loi", {
      type:      "loi",
      sendEmail: true,
      data: {
        userId,
        partnerEmail:    email,
        partnerName,
        companyName,
        loiContent,
        referenceNumber,
        signLink,
        expiresAt,
      },
    });
  },

  async agreementReady(userId, email, partnerName, companyName, agreementContent, referenceNumber, signLink, expiresAt) {
    await enqueue(QUEUE_NAMES.PDF, "generate_agreement", {
      type:      "agreement",
      sendEmail: true,
      data: {
        userId,
        partnerEmail:    email,
        partnerName,
        companyName,
        agreementContent,
        referenceNumber,
        signLink,
        expiresAt,
      },
    });
  },

  // Relance — regroupe LOI et/ou Accord encore en attente en UN seul email
  // (renvoi manuel admin ou relance automatique sur dossier bloqué). Pas de PDF
  // à regénérer : le document existe déjà (doc.loi.content / doc.agreement.content),
  // seul le lien de signature change — direct sur la queue EMAIL (pas PDF).
  async documentsReadyReminder(userId, email, { firstName, companyName, referenceNumber, loiUrl, agreementUrl, expiresAt }) {
    await enqueue(QUEUE_NAMES.EMAIL, "documents_ready_reminder", {
      type:   "documents_ready_reminder",
      to:     email,
      userId,
      data: { firstName, companyName, referenceNumber, loiUrl, agreementUrl, expiresAt },
    });
  },

  // Confirmation email — LOI signée par le partenaire (pas de PDF à regénérer ici,
  // juste la confirmation ; le PDF signé reste consultable depuis le dossier).
  async loiSigned(to, userId, data) {
    await enqueue(QUEUE_NAMES.EMAIL, "loi_signed", {
      type: "loi_signed",
      to,
      userId,
      data,
    }, { priority: PRIORITY.HIGH });
  },

  // Confirmation email — Accord signé = badge Founding Partner activé.
  async agreementSigned(to, userId, data) {
    await enqueue(QUEUE_NAMES.EMAIL, "agreement_signed", {
      type: "agreement_signed",
      to,
      userId,
      data,
    }, { priority: PRIORITY.HIGH });
  },

  // Relance — dossier de l'Offre Partenaire Fondateur resté incomplet (voir adminRequestInfo).
  async foundingPartnerInfoRequested(to, userId, data) {
    await enqueue(QUEUE_NAMES.EMAIL, "founding_partner_info_requested", {
      type: "founding_partner_info_requested",
      to,
      userId,
      data,
    }, { priority: PRIORITY.HIGH });
  },

  // Relance générique — dossier Vérification Partenaire ou Certification resté
  // incomplet (voir utils/partnerReminders.js).
  async partnerDocumentsMissing(to, userId, data) {
    await enqueue(QUEUE_NAMES.EMAIL, "partner_documents_missing", {
      type: "partner_documents_missing",
      to,
      userId,
      data,
    }, { priority: PRIORITY.NORMAL });
  },

  // Relance "profil incomplet" — tous les comptes (voir utils/accountHealthCheck.js).
  async accountIncomplete(to, userId, data) {
    await enqueue(QUEUE_NAMES.EMAIL, "account_incomplete", {
      type: "account_incomplete",
      to,
      userId,
      data,
    }, { priority: PRIORITY.LOW });
  },

  // ── Import/Export ─────────────────────────────────────────────────────────
  async ieStepTransition(transactionId, newStep, triggerUserId, note) {
    await enqueue(QUEUE_NAMES.IMPORT, `ie_step_${newStep}`, {
      type:          "step_transition",
      transactionId,
      data:          { newStep, triggerUserId, note },
    });

    // Vérifier escrow aux étapes clés (7, 13, 14)
    if ([7, 13, 14].includes(newStep)) {
      await enqueue(QUEUE_NAMES.IMPORT, `ie_escrow_check_${newStep}`, {
        type:          "escrow_check",
        transactionId,
        data:          { step: newStep },
      }, { delay: 2000 }); // Délai 2s pour laisser la DB se mettre à jour
    }

    // Invitation évaluation à la clôture
    if (newStep === 14) {
      await schedule(QUEUE_NAMES.IMPORT, "ie_evaluation_prompt", {
        type:          "evaluation_prompt",
        transactionId,
        data:          {},
      }, 24 * 3600 * 1000); // 24h après la clôture
    }
  },

  // ── Véhicules ────────────────────────────────────────────────────────────
  async vehicleCreated(vehicleId) {
    await enqueue(QUEUE_NAMES.AI, "score_vehicle", {
      type: "score_vehicle",
      data: { vehicleId },
    }, { priority: PRIORITY.LOW });
  },

  // ── Import de flotte partenaire ───────────────────────────────────────────
  async vehicleImportBatchQueued(batchId) {
    return enqueue(QUEUE_NAMES.PARTNER_FEED, "process_import_batch", {
      type: "process_import_batch",
      batchId,
    });
  },

  // ── Authentification ─────────────────────────────────────────────────────
  async emailVerification(to, userId, verifyUrl, firstName, code = null) {
    await enqueue(QUEUE_NAMES.EMAIL, "email_verification", {
      type:   "email_verification",
      to,
      userId,
      data:   { verifyUrl, firstName, code },
    }, { priority: PRIORITY.HIGH });
  },

  // Envoyé à la NOUVELLE adresse (voir usersController.requestEmailChange) —
  // l'ancienne adresse n'est jamais notifiée, l'ancienne reste active tant que
  // ce lien n'est pas confirmé.
  async emailChangeConfirmation(to, userId, confirmUrl, firstName, newEmail) {
    await enqueue(QUEUE_NAMES.EMAIL, "email_change_confirmation", {
      type:   "email_change_confirmation",
      to,
      userId,
      data:   { confirmUrl, firstName, newEmail },
    }, { priority: PRIORITY.HIGH });
  },

  async passwordReset(to, userId, resetUrl, firstName) {
    await enqueue(QUEUE_NAMES.EMAIL, "password_reset", {
      type:   "password_reset",
      to,
      userId,
      data:   { resetUrl, firstName },
    }, { priority: PRIORITY.HIGH });
  },

  // ── Factures ─────────────────────────────────────────────────────────────
  async invoiceReady(to, userId, invoiceData) {
    await enqueue(QUEUE_NAMES.EMAIL, "invoice_ready", {
      type:   "invoice_ready",
      to,
      userId,
      data:   invoiceData,
    });
  },

  // Facture mensuelle de commission partenaire — génère le PDF et l'envoie en
  // pièce jointe (voir queue/workers/pdf.worker.js, case "invoice").
  async partnerInvoiceReady(invoice, partnerEmail, partnerId, partnerName) {
    await enqueue(QUEUE_NAMES.PDF, "generate_invoice", {
      type:      "invoice",
      sendEmail: true,
      data:      { invoice, partnerEmail, partnerName, userId: partnerId },
    });
  },

  // ── Reçu de transaction ──────────────────────────────────────────────────
  // Déclenché après toute transaction réglée — cash sur place (validateTransaction)
  // ou paiement en ligne confirmé (webhook/simulatePayment) — pour que le client
  // reçoive systématiquement un reçu PDF par email, peu importe le mode de paiement.
  async transactionReceiptReady(booking, clientEmail, userId) {
    if (!clientEmail) return;
    await enqueue(QUEUE_NAMES.PDF, "generate_receipt", {
      type:      "receipt",
      sendEmail: true,
      data:      { booking, clientEmail, userId },
    });
  },
};
