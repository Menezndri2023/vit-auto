import mongoose from "mongoose";
import { notifyAdminByEmail, notifyAdminsByEmailBulk, TYPES_EMAIL_ADMIN } from "../utils/adminAlertEmail.js";
import logger from "../utils/logger.js";

const notificationSchema = new mongoose.Schema({
  // ── Destinataire ──────────────────────────────────────────
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  // ── Type d'événement ─────────────────────────────────────
  type: {
    type: String,
    enum: [
      // Réservations
      "booking_confirmed",
      "booking_cancelled",
      "booking_completed",
      "new_booking",
      "booking_pending_review",
      "booking_admin_approved",
      "booking_admin_rejected",
      // Annonces
      "listing_approved",
      "listing_rejected",
      "new_vehicle",
      "new_driver",
      "new_activity",
      // Paiements
      "payment_received",
      "payment_failed",
      "invoice_available",
      // Documents pro du partenaire (contrat, facture) — 2026-11-30
      "document_pro",
      "refund_processed",
      // KYC
      "kyc_submitted",
      "kyc_approved",
      "kyc_rejected",
      // Partners
      "partner_approved",
      "partner_suspended",
      // Secteurs d'activité (location, vente, export, chauffeur, loisirs)
      "sector_requested",
      "sector_approved",
      "sector_rejected",
      "loi_ready",
      "agreement_ready",
      "onboarding_step",
      // Import/Export
      "ie_request",
      "ie_profile",
      "ie_listing",
      "ie_step_update",
      "ie_escrow_released",
      // Import/Export — cycle de vie transaction (ieTransactionController.js)
      "ie_reservation",
      "ie_offer",
      "ie_inspection",
      "ie_payment",
      "ie_delivery",
      "ie_dispute",
      "ie_direct_purchase_pending_review",
      "ie_direct_purchase_approved",
      "ie_direct_purchase_rejected",
      // Logistique (assignation transitaire/agent). Ces types étaient émis par
      // onEscrowSecured/ieTransactionController.js SANS figurer ici : la
      // validation Mongoose levait, l'erreur était avalée par le catch, et la
      // cascade emportait avec elle la notification destinée au CLIENT écrite
      // juste après — personne (ni admin, ni client, ni transitaire) n'était
      // prévenu qu'un dossier venait d'être pris en charge.
      "ie_transitaire_assigned",
      "ie_needs_assignment",
      // Délivrabilité email (webhook Resend — commWebhookController.js) : même
      // problème, le type manquait et l'alerte de non-délivrance d'un document
      // partenaire n'atteignait jamais les admins.
      "email_bounce",
      // Avis
      "new_review",
      // Chat
      "new_message",
      // Assistance (billetterie support — supportController.js). Le type doit
      // figurer ici AVANT d'être émis : absent de l'enum, la validation lève,
      // le catch avale l'erreur, et le partenaire n'apprend jamais qu'on lui a
      // répondu.
      "support_ticket",
      "support_reply",
      // Drivers
      "driver_assigned",
      // Transactions transmises au partenaire (2026-12-06) : leur e-mail part
      // même si le partenaire a coupé les rappels (voir TYPES_TRANSACTION).
      "employment_request",
      // Réponse à une proposition d'embauche, adressée au client (2026-12-29).
      "employment_response",
      "pms_devis_accepte",
      "driver_completed",
      // Fidélité
      "loyalty_tier_up",
      // Prospects vente (demande d'essai) — voir services/salesLeadService.js
      "sales_lead",
      // Alerte de recherche d'un acheteur (2026-12-17) — services/alertesRecherche.js
      "alerte_recherche",
      // Rapports périodiques destinés aux administrateurs — type PROPRE, pour
       // qu'ils puissent partir par e-mail sans rouvrir la porte aux
       // notifications individuelles qui partagaient leur ancien type
       // (le rapport hebdomadaire était typé "sales_lead", comme chaque
       // prospect). Voir utils/adminAlertEmail.js.
      "rapport_admin",
      // Conversation WhatsApp qu'un conseiller doit reprendre (2026-12-10) :
      // dans l'admin seulement, aucun e-mail (était « system »).
      "whatsapp_reprise",
      // Relance de dossier adressée au PARTENAIRE. Était typée "system" —
      // sans rapport avec une panne, et il suffisait que le compte admin ait
      // lui aussi un dossier incomplet pour que ces relances lui arrivent par
      // e-mail au titre des alertes systèmes.
      "dossier_partenaire",
      // Dossier administratif à traiter — sans urgence : rejoint le
      // récapitulatif quotidien. Ces évènements étaient typés "system", qui
      // sert aux PANNES : les mélanger obligeait à choisir entre rater une
      // panne et recevoir chaque dossier partenaire par e-mail.
      "dossier_admin",
      // VIT AUTO Logistique (2026-10-27) : demandes, devis, étapes.
      "logistique",
      // Modification programmée de la grille de commissions (préavis, 2026-10-30).
      "conditions_tarifaires",
      // Échéance d'une formule (J-7, J-3, fin ; Offre Fondateur J-30) —
      // services/rappelsFormules.js (01/01/2027).
      "formule_echeance",
      // Système
      "system",
      "info",
      "success",
      "error",
      "warning",
    ],
    required: true,
  },

  // ── Canal de diffusion ────────────────────────────────────
  // "internal" = notification in-app uniquement (défaut)
  // Les autres canaux sont envoyés EN PLUS de l'in-app
  channel: {
    type: String,
    enum: ["internal", "email", "sms", "whatsapp", "push"],
    default: "internal",
  },

  // ── Contenu ───────────────────────────────────────────────
  titre:   { type: String, required: true },
  message: { type: String, required: true },
  lien:    { type: String, default: null },

  // ── Métadonnées de livraison ──────────────────────────────
  delivered: { type: Boolean, default: false },
  deliveredAt: { type: Date, default: null },
  deliveryError: { type: String, default: null },

  // ── État lecture ──────────────────────────────────────────
  lu:    { type: Boolean, default: false },
  luAt:  { type: Date, default: null },

  // Filet email (Booking Engine, 2026-09) — voir le hook post("save")
  // ci-dessous. `true` uniquement pour les quelques événements qui envoient
  // déjà un email dédié au même destinataire pour le même événement (évite un
  // doublon) — voir queue/index.js (bookingCreated, bookingStatusChanged).
  skipEmail: { type: Boolean, default: false },

  // Boutons d'action de l'e-mail (lot D3, 22/12/2026) — ex. Accepter / Refuser
  // une réservation via un lien signé (services/reponseParEmail.js). Jamais
  // affichés dans l'application : ils n'existent que dans l'e-mail.
  boutonsEmail: {
    type: [{ _id: false, libelle: String, url: String, style: { type: String, enum: ["principal", "secondaire"] } }],
    default: undefined,
  },

  createdAt: { type: Date, default: Date.now },
});

notificationSchema.index({ user: 1, lu: 1 });
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ createdAt: -1 });
// Purge automatique après un an : une notification n'a pas de valeur
// d'archive (l'audit vit dans AuditLog) et la collection croissait sans fin.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 3600 });

// ── Copie email des notifications admin (voir utils/adminAlertEmail.js) ──────
// Centralisé ici (plutôt que dans chacun des ~50 appels Notification.create/
// insertMany à travers le projet) : couvre tous les points d'appel actuels ET
// futurs sans avoir à modifier chacun d'eux. insertMany() ne déclenche pas les
// hooks "save" par défaut dans Mongoose, d'où le second hook dédié ci-dessous.
notificationSchema.post("save", function (doc) {
  notifyAdminByEmail(doc).catch(() => {});
});

// ── Filet email pour toute notification (push/in-app) ────────────────────────
// Tant que le canal push (FCM) n'est pas garanti fiable en production, toute
// notification qui passerait par lui doit aussi atteindre l'utilisateur par
// email — voir services/communication/templates/email/GenericNotification.js.
// Centralisé ici pour couvrir d'un coup les ~20 contrôleurs qui créent une
// Notification directement (Notification.create), sans qu'aucun d'eux n'ait
// à changer. `insertMany()` (utilisé par sendInternalBroadcast) ne déclenche
// pas ce hook — voir la logique équivalente ajoutée explicitement là-bas.
// Surtout PAS une fonction "async" ici : un hook post("save") async, dont la
// promesse est attendue, est BLOQUANT — Mongoose attendrait tout ce filet
// email (lookup User + enqueue + traitement email en fallback synchrone si
// Redis indisponible) avant de laisser Notification.create()/save() se
// résoudre, ralentissant db tout appelant existant (bug réel constaté : la
// suite de tests entière a ralenti, plusieurs tests ont timeout). Le hook
// jumeau ci-dessus (notifyAdminByEmail) évite déjà ce piège — même principe
// ici : lancer le travail async SANS le retourner/l'attendre.
const TYPES_REGROUPES = new Set(["listing_approved", "listing_rejected"]);
// Transactions (réservation, demande d'essai, import, transport…) : l'e-mail
// part TOUJOURS, même si le destinataire a coupé « Rappels par e-mail » — une
// préférence de rappels ne doit pas lui cacher une demande de client
// (exploitant, 2026-12-06 : toute transaction notifiée dans l'application,
// sur WhatsApp et par e-mail).
export const TYPES_TRANSACTION = new Set([
  "new_booking", "booking_admin_approved", "sales_lead",
  "ie_reservation", "ie_offer", "ie_direct_purchase_approved", "ie_transitaire_assigned",
  "logistique", "employment_request", "employment_response", "pms_devis_accepte",
  // Réclamations (2026-12-13) : ouverture, messages, relance à l'échéance.
  "ie_dispute",
  // Échéance de formule (01/01/2027) : sans ce rappel, la formule s'arrête
  // sans que le partenaire l'ait vu venir.
  "formule_echeance",
]);
notificationSchema.post("save", function (doc) {
  if (doc.skipEmail) return;
  (async () => {
    const User = mongoose.model("User");
    const recipient = await User.findById(doc.user).select("email firstName role notif_emailReminders isTestAccount deletedAt isActive").lean();
    if (!recipient?.email) return;
    // Comptes de test, supprimés ou bloqués : la notification reste dans
    // l'application, aucun e-mail ne part (2026-10-09).
    if (recipient.isTestAccount || recipient.deletedAt || recipient.isActive === false) return;
    // Admins : seulement les alertes nécessaires (2026-12-10, voir
    // TYPES_EMAIL_ADMIN dans utils/adminAlertEmail.js).
    if (recipient.role === "admin" && !TYPES_EMAIL_ADMIN.has(doc.type)) return;
    // Modération d'annonces : même titre déjà notifié à la même personne dans
    // les 6 dernières heures → un seul e-mail. 47 « Annonce approuvée » étaient
    // partis en une semaine vers deux partenaires, un par annonce d'une flotte
    // validée d'un coup. Limité à ces types : une réservation, un paiement ou
    // un message reste TOUJOURS envoyé, même s'il en arrive deux.
    const doublon = TYPES_REGROUPES.has(doc.type) && await mongoose.model("Notification").exists({
      _id: { $ne: doc._id }, user: doc.user, titre: doc.titre, skipEmail: { $ne: true },
      createdAt: { $gte: new Date(Date.now() - 6 * 3600 * 1000), $lt: doc.createdAt || new Date() },
    });
    if (doublon) return;
    // Respecte la préférence "Rappels par email" (Profile.jsx, déjà branchée
    // en écriture via PATCH /api/users/me mais jusqu'ici jamais consultée
    // avant un envoi réel — bug réel corrigé en même temps que ce filet).
    if (recipient.notif_emailReminders === false && !TYPES_TRANSACTION.has(doc.type)) return;
    const { enqueue } = await import("../queue/index.js");
    const { QUEUE_NAMES } = await import("../queue/definitions.js");
    await enqueue(QUEUE_NAMES.EMAIL, "generic_notification_email", {
      type:   "generic_notification",
      to:     recipient.email,
      userId: doc.user.toString(),
      data:   { firstName: recipient.firstName, titre: doc.titre, message: doc.message, lien: doc.lien,
        ...(doc.boutonsEmail?.length ? { boutons: doc.boutonsEmail.map(({ libelle, url, style }) => ({ libelle, url, style })) } : {}) },
    });
  })().catch((err) => {
    // Non-bloquant : ne doit jamais faire échouer la création de la
    // notification elle-même ni l'action métier qui l'a déclenchée.
    logger.warn("[Notification] Filet email non envoyé (non bloquant) :", err?.message);
  });
});
notificationSchema.post("insertMany", function (docs) {
  notifyAdminsByEmailBulk(docs).catch(() => {});
});

const Notification = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
export default Notification;
