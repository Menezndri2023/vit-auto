import { paiementsOuverts, PAYMENTS_DISABLED_MESSAGE, encaissementPourTiersOuvert, ENCAISSEMENT_TIERS_MESSAGE } from "../config/featureFlags.js";
import crypto from "crypto";
import logger from "../utils/logger.js";
import Payment from "../models/Payment.js";
import Booking from "../models/Booking.js";
import ServiceRequest from "../models/ServiceRequest.js";
import InsuranceRequest from "../models/InsuranceRequest.js";
import IETransaction from "../models/IETransaction.js";
import Notification from "../models/Notification.js";
import AuditLog from "../models/AuditLog.js";
import { initiateCheckout, stripeProvider, waveProvider, orangeMoneyProvider, paydunyaProvider, methodeDisponible, simulationAutorisee, abandonnerCheckout } from "../services/payment/gateway.js";
import { traiterUneFois } from "../services/payment/journalEvenements.js";
import { ecartMontant, toStripeAmount, montantEntier } from "../services/payment/montants.js";
import { completeIEEscrowPayment } from "./ieTransactionController.js";
import { dispatch } from "../queue/index.js";
import { captureException } from "../config/sentry.js";
import { isMalformedObjectId } from "../utils/objectId.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { signedDocumentUrl } from "../config/imagekit.js";

// Trace un changement d'état financier (webhook fournisseur ou simulation
// sandbox) — ces événements n'ont pas de req.user (appels serveur-à-serveur),
// donc on log directement plutôt que via logAction(req, ...). Ne doit jamais
// bloquer le webhook si l'écriture échoue.
async function logPaymentEvent(action, payment, source) {
  try {
    await AuditLog.create({
      userId: null,
      userRole: "system",
      action,
      resource: "Payment",
      resourceId: payment._id?.toString?.() ?? null,
      changes: { after: { status: payment.status, amount: payment.amount, method: payment.method, source } },
      success: true,
    });
  } catch (err) {
    logger.error("logPaymentEvent:", err.message);
  }
}

// Moyens de paiement disponibles au choix du client pour les services
// domestiques (location/vente/essai/chauffeur/assurance/services) — carte,
// espèces et mobile money international. Espèces exclu volontairement du
// flux Import/Export (achat international, voir ieTransactionController.js/
// IETransactionTracking.jsx — virement/mobile_money/crypto/lc uniquement, pas
// de remise en main propre possible pour un container à l'international).
const ALLOWED_METHODS = ["card", "cash", "orange_money", "wave", "mtn", "moov", "paypal"];
const ONLINE_METHODS  = ["card", "orange_money", "wave", "mtn", "moov"];

// ── Helpers partagés (webhooks + simulation) ────────────────────────────────
// Cible d'un paiement — exactement un des trois (voir Payment.pre("validate")).
// ServiceRequest/InsuranceRequest couvrent le paiement d'un devis approuvé
// (assurance, transport, garantie...), qui n'avait auparavant aucun moyen de
// règlement depuis l'interface client.
export async function resolvePaymentTarget(payment) {
  if (payment.booking)           return { type: "booking",           doc: await Booking.findById(payment.booking).populate("vehicle", "title") };
  if (payment.serviceRequest)    return { type: "serviceRequest",    doc: await ServiceRequest.findById(payment.serviceRequest) };
  if (payment.insuranceRequest)  return { type: "insuranceRequest",  doc: await InsuranceRequest.findById(payment.insuranceRequest) };
  return { type: null, doc: null };
}

// Propriétaire de la cible (client) — utilisé pour les contrôles d'accès de
// getPaymentStatus/simulatePayment, génériques aux 3 types de cible.
async function getTargetOwnerId(payment) {
  if (payment.booking)          return (await Booking.findById(payment.booking).select("client"))?.client ?? null;
  if (payment.serviceRequest)   return (await ServiceRequest.findById(payment.serviceRequest).select("client"))?.client ?? null;
  if (payment.insuranceRequest) return (await InsuranceRequest.findById(payment.insuranceRequest).select("client"))?.client ?? null;
  return null;
}

// Statuts d'une commande qui ne peut plus être payée.
const STATUTS_NON_PAYABLES = ["cancelled", "transaction_not_concluded", "client_absent"];

// ── Périmètre du paiement en ligne (décisions de l'exploitant, 2026-11-28) ──
// Seuls la location (avec ou sans chauffeur), les chauffeurs, les activités et
// les pièces détachées entrent dans le système de paiement. Restent exclus,
// quels que soient les interrupteurs : l'achat direct d'un véhicule (essai),
// le leasing / financement et les primes d'assurance (encaissement suspendu
// jusqu'à validation du cadre réglementaire, contractuel et technique), ainsi
// que les services soumis à agrément. L'Import/Export n'utilise pas cette route.
export const TYPES_RESERVATION_PAYABLES = ["location", "chauffeur", "activite", "piece"];
const CATEGORIES_SERVICE_EXCLUES = ["financement", "change_devises", "sequestre"];
const HORS_PERIMETRE = { code: "HORS_PERIMETRE_PAIEMENT", message: "Ce service ne se règle pas en ligne sur VIT AUTO : réglez-le directement auprès du partenaire." };

// Une tentative en attente n'est réutilisée que si elle porte le même moyen,
// le même montant, la même devise et a moins de 30 minutes ; sinon elle est
// abandonnée (« expired ») et remplacée — avant, une page ouverte la veille
// ou à l'ancien montant restait réutilisée indéfiniment.
export const DUREE_VIE_TENTATIVE_MS = 30 * 60 * 1000;
const tentativeReutilisable = (payment, { method, amount, devise }) =>
  payment.method === method
  && Number(payment.amount) === Number(amount)
  && (payment.devise || "USD") === (devise || "USD")
  && Date.now() - new Date(payment.createdAt).getTime() < DUREE_VIE_TENTATIVE_MS;

// Montant ou devise annoncés par le prestataire différents de ceux demandés :
// le paiement n'est PAS confirmé, l'équipe est alertée.
async function signalerMontantIncorrect(payment, source, ecart) {
  logger.warn("[SECURITY] Notification de paiement avec un montant inattendu — non confirmée", { paymentId: payment._id.toString(), source, ecart });
  await AuditLog.create({
    userId: null, userRole: "system", action: "payment.amount_mismatch", resource: "Payment",
    resourceId: payment._id.toString(), changes: { after: { source, ecart, amount: payment.amount, devise: payment.devise } }, success: false,
  }).catch(nonBloquant("paymentController"));
  notifyAdmins("warning", "Paiement non confirmé : montant inattendu",
    `Paiement ${payment._id} (${payment.amount} ${payment.devise || "USD"}) : ${source} annonce ${ecart}. Rien n'a été confirmé ; vérifiez dans l'espace du prestataire.`,
    "/admin?tab=paiements").catch(nonBloquant("paymentController"));
  return `montant_incorrect: ${ecart}`;
}

async function completePayment(payment, { providerRef, source = payment.method } = {}) {
  // Vérification + écriture atomiques (bug réel corrigé en audit) : un simple
  // check en mémoire (if payment.status === "completed") puis save() séparés
  // laissait une fenêtre où deux livraisons concurrentes du même webhook
  // (retry fournisseur classique) passaient toutes deux le contrôle avant
  // qu'aucune n'ait écrit — pas de double paiement (le statut final converge
  // bien), mais l'email de reçu PDF et la notification "paiement confirmé"
  // partaient deux fois au client. findOneAndUpdate sur un seul document est
  // nativement atomique, aucune transaction nécessaire ici.
  let updated;
  try {
    updated = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $in: ["pending", "failed", "expired"] } },
      { $set: { status: "completed", ...(providerRef ? { transactionId: providerRef } : {}), webhookReceivedAt: new Date() } },
      { new: true }
    );
  } catch (err) {
    // Règlement d'une tentative abandonnée alors qu'une autre est active (index
    // « un paiement actif par cible ») : l'argent est reçu, mais le confirmer
    // ferait deux paiements. Il est consigné et l'équipe décide (2026-11-28).
    if (err?.code !== 11000) throw err;
    await Payment.updateOne(
      { _id: payment._id },
      { $set: { "encaissementTardif.recuLe": new Date(), "encaissementTardif.reference": providerRef || null, ...(providerRef ? { transactionId: providerRef } : {}), webhookReceivedAt: new Date() } },
    );
    logPaymentEvent("payment.late_success_conflict", payment, source);
    notifyAdmins("warning", "Règlement reçu sur une tentative abandonnée",
      `Paiement ${payment._id} (${payment.amount} ${payment.devise || "USD"}) réglé après son remplacement par une autre tentative : double encaissement possible, à vérifier et rembourser si besoin.`,
      "/admin?tab=paiements").catch(nonBloquant("paymentController"));
    return payment;
  }
  // Déjà complété (ou remboursé) entre-temps — idempotent, effets de bord non rejoués.
  if (!updated) return payment;
  // Bug réel corrigé (audit régression) : réassigner le paramètre local
  // `payment = updated` ne mettait à jour QUE la référence locale à cette
  // fonction — l'appelant (ex. simulatePayment, qui lit payment.status après
  // l'appel pour construire sa réponse HTTP) gardait l'ancien objet en
  // mémoire, jamais muté. `.set()` applique les nouveaux champs sur le MÊME
  // objet Mongoose que l'appelant référence déjà.
  payment.set(updated.toObject());
  logPaymentEvent("payment.completed", payment, source);

  const { type, doc } = await resolvePaymentTarget(payment);

  if (type === "booking" && doc && !doc.isPaid) {
    const booking = doc;
    booking.isPaid = true;
    booking.paidAt = new Date();
    await booking.save();
    // Paiement arrivé APRÈS une annulation (paiement lancé avant, ou
    // fournisseur en retard) : l'argent est encaissé, il faut le rendre.
    if (STATUTS_NON_PAYABLES.includes(booking.status)) {
      notifyAdmins("warning", "💸 Paiement reçu sur une réservation annulée",
        `${booking.reference || booking._id} — ${payment.amount ?? ""} ${payment.devise || booking.devise || ""} encaissé alors que la commande est « ${booking.status} » : remboursement à effectuer.`,
        "/admin?tab=paiements").catch(nonBloquant("paymentController"));
    }
    if (booking.client) {
      const titre   = "💳 Paiement confirmé";
      const message = `Votre paiement pour la réservation ${booking.reference || ""} a été confirmé.`;
      const notifDoc = await Notification.create({
        user: booking.client, type: "payment_received", titre, message, lien: `/dashboard`,
      }).catch(() => null);
      if (notifDoc && global._io) {
        global._io.to(`user_${booking.client}`).emit("notification_new", {
          _id: notifDoc._id, type: "payment_received", titre, message, lien: "/dashboard", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    }

    // Reçu PDF automatique par email — même mécanisme que pour le règlement
    // en espèces (bookingController.validateTransaction). Le sous-objet
    // `transaction.paymentMethod` n'est renseigné que par le workflow partenaire
    // (recordTransaction) : pour un paiement en ligne on retombe sur la méthode
    // réelle du Payment pour que le reçu affiche le bon mode de règlement.
    const bookingForReceipt = booking.transaction?.paymentMethod
      ? booking
      : { ...booking.toObject(), transaction: { ...(booking.transaction?.toObject?.() || booking.transaction), paymentMethod: payment.method } };
    dispatch.transactionReceiptReady(bookingForReceipt, booking.clientInfo?.email, booking.client).catch(nonBloquant("paymentController"));
  } else if (type === "serviceRequest" && doc && !doc.isPaid) {
    doc.isPaid = true;
    doc.paidAt = new Date();
    await doc.save();
    const titre   = "💳 Paiement confirmé";
    const message = `Votre paiement pour la demande de service (${doc.category}) a été confirmé.`;
    const lien    = `/services/${doc.category}`;
    const notifDoc = await Notification.create({
      user: doc.client, type: "payment_received", titre, message, lien,
    }).catch(() => null);
    if (notifDoc && global._io) {
      global._io.to(`user_${doc.client}`).emit("notification_new", {
        _id: notifDoc._id, type: "payment_received", titre, message, lien, lu: false, createdAt: notifDoc.createdAt,
      });
    }
  } else if (type === "insuranceRequest" && doc && !doc.isPaid) {
    doc.isPaid = true;
    doc.paidAt = new Date();
    await doc.save();
    const titre   = "💳 Paiement confirmé";
    const message = "Votre paiement de la prime d'assurance a été confirmé.";
    const lien    = "/insurance-request";
    const notifDoc = await Notification.create({
      user: doc.client, type: "payment_received", titre, message, lien,
    }).catch(() => null);
    if (notifDoc && global._io) {
      global._io.to(`user_${doc.client}`).emit("notification_new", {
        _id: notifDoc._id, type: "payment_received", titre, message, lien, lu: false, createdAt: notifDoc.createdAt,
      });
    }
  }
  return payment;
}

async function failPayment(payment, reason) {
  // Même correctif atomique que completePayment ci-dessus — ne jamais
  // rétrograder un paiement déjà confirmé, et ne jamais renvoyer deux fois la
  // notification d'échec sur un webhook rejoué.
  const updated = await Payment.findOneAndUpdate(
    // Seule une tentative en attente peut échouer : un échec annoncé en retard
    // ne rétrograde ni un paiement confirmé ou remboursé, ni une tentative
    // abandonnée.
    { _id: payment._id, status: "pending" },
    { $set: { status: "failed", webhookReceivedAt: new Date() } },
    { new: true }
  );
  if (!updated) return payment;
  // Même correctif que completePayment ci-dessus — muter le même objet
  // Mongoose que l'appelant référence déjà, pas seulement la variable locale.
  payment.set(updated.toObject());
  logPaymentEvent("payment.failed", payment, reason);

  const { doc } = await resolvePaymentTarget(payment);
  if (doc?.client) {
    const isBooking = !!payment.booking;
    const titre   = "❌ Paiement échoué";
    const message = isBooking
      ? `Le paiement pour la réservation ${doc.reference || ""} a échoué${reason ? ` (${reason})` : ""}. Vous pouvez réessayer.`
      : `Le paiement de votre devis a échoué${reason ? ` (${reason})` : ""}. Vous pouvez réessayer.`;
    const notifDoc = await Notification.create({
      user: doc.client, type: "payment_failed", titre, message, lien: "/dashboard",
    }).catch(() => null);
    if (notifDoc && global._io) {
      global._io.to(`user_${doc.client}`).emit("notification_new", {
        _id: notifDoc._id, type: "payment_failed", titre, message, lien: "/dashboard", lu: false, createdAt: notifDoc.createdAt,
      });
    }
  }
  return payment;
}

// ── Initier un paiement en ligne (carte/Orange Money/Wave) ──────────────────
// Cible : bookingId (réservation) OU serviceRequestId/insuranceRequestId (devis
// approuvé — voir Payment.serviceRequest/insuranceRequest). Exactement une des
// trois doit être fournie.
export const initiatePayment = async (req, res) => {
  try {
    // Interrupteur unique des paiements (config/featureFlags.js) : un compte
    // marchand configuré ne suffit plus à encaisser tant que PAYMENTS_ENABLED
    // n'est pas ouvert — il le permettait jusqu'au 2026-10-30.
    if (!paiementsOuverts()) {
      return res.status(503).json({ code: "PAYMENTS_DISABLED", message: PAYMENTS_DISABLED_MESSAGE });
    }
    // Toutes les cibles de cette route (réservation, devis de service, prime
    // d'assurance) sont dues à un tiers : refusé tant que l'encaissement pour
    // compte de tiers n'est pas validé (config/featureFlags.js). Aucun Payment créé.
    if (!encaissementPourTiersOuvert()) {
      return res.status(503).json({ code: "ENCAISSEMENT_TIERS_SUSPENDU", message: ENCAISSEMENT_TIERS_MESSAGE });
    }
    const { bookingId, serviceRequestId, insuranceRequestId, method } = req.body;
    if (!ONLINE_METHODS.includes(method)) {
      return res.status(400).json({ message: `Méthode non prise en charge par le paiement en ligne. Acceptées : ${ONLINE_METHODS.join(", ")}` });
    }
    // Aucun compte marchand pour ce moyen et simulation fermée (production) :
    // on le dit tout de suite, sans créer de paiement en attente.
    if (!methodeDisponible(method)) {
      return res.status(503).json({ code: "PAIEMENT_INDISPONIBLE", message: "Le paiement en ligne n'est pas encore ouvert pour ce moyen. Réglez selon les instructions de la réservation." });
    }
    const targetCount = [bookingId, serviceRequestId, insuranceRequestId].filter(Boolean).length;
    if (targetCount !== 1) {
      return res.status(400).json({ message: "Fournissez exactement une cible : bookingId, serviceRequestId ou insuranceRequestId." });
    }
    // Sans ce contrôle, une cible malformée lève un CastError → 500 (le client
    // voit "Erreur serveur" au moment de payer, sans savoir quoi corriger).
    if ([bookingId, serviceRequestId, insuranceRequestId].some(isMalformedObjectId)) {
      return res.status(400).json({ message: "Identifiant de cible invalide." });
    }

    let target, amount, devise, ownerId, paymentField, notFoundMsg, alreadyPaidMsg;
    if (bookingId) {
      target = await Booking.findById(bookingId);
      notFoundMsg = "Réservation introuvable.";
      alreadyPaidMsg = "Cette réservation est déjà payée.";
      paymentField = "booking";
      if (target) {
        if (!TYPES_RESERVATION_PAYABLES.includes(target.type)) return res.status(403).json(HORS_PERIMETRE);
        if (target.isPaid) return res.status(409).json({ message: alreadyPaidMsg });
        // Une commande annulée ou refusée ne se paie plus : l'argent était
        // capté sans que personne ne soit prévenu (audit du 2026-10-05).
        if (STATUTS_NON_PAYABLES.includes(target.status) || target.adminValidation?.status === "rejected") {
          return res.status(409).json({ message: "Cette réservation n'est plus active (annulée ou refusée) : aucun paiement n'est possible.", code: "BOOKING_INACTIVE" });
        }
        amount = target.montantTotal; devise = target.devise; ownerId = target.client;
      }
    } else if (serviceRequestId) {
      target = await ServiceRequest.findById(serviceRequestId);
      notFoundMsg = "Demande de service introuvable.";
      alreadyPaidMsg = "Ce devis est déjà payé.";
      paymentField = "serviceRequest";
      if (target) {
        if (CATEGORIES_SERVICE_EXCLUES.includes(target.category)) return res.status(403).json(HORS_PERIMETRE);
        if (target.status !== "approved" || target.quotedAmountUSD == null) {
          return res.status(409).json({ message: "Cette demande n'a pas encore de devis approuvé." });
        }
        if (target.isPaid) return res.status(409).json({ message: alreadyPaidMsg });
        amount = target.quotedAmountUSD; devise = "USD"; ownerId = target.client;
      }
    } else {
      // Prime d'assurance : encaissement suspendu (décision Q6 du 2026-11-28).
      // VIT AUTO présente l'offre et met en relation ; il n'encaisse pas. Les
      // primes déjà payées avant restent lisibles (resolvePaymentTarget).
      return res.status(403).json(HORS_PERIMETRE);
    }
    if (!target) return res.status(404).json({ message: notFoundMsg });

    // Si la cible appartient à un compte (pas une réservation invité), exiger
    // d'être authentifié en tant que ce client (ou admin) — ne rejette QUE si
    // req.user est présent ET ne correspond pas, sinon un appel anonyme (sans
    // en-tête Authorization) passerait sur la ressource d'un compte réel.
    if (ownerId && (!req.user || (req.user.role !== "admin" && ownerId.toString() !== req.user._id.toString()))) {
      return res.status(403).json({ message: "Accès refusé. Vous ne pouvez payer que vos propres demandes." });
    }

    let payment = await Payment.findOne({ [paymentField]: target._id, status: { $in: ["pending", "completed"] } });
    if (payment?.status === "completed") {
      return res.status(409).json({ message: alreadyPaidMsg });
    }
    if (payment && !tentativeReutilisable(payment, { method, amount, devise })) {
      const abandonne = await Payment.findOneAndUpdate(
        { _id: payment._id, status: "pending" },
        { $set: { status: "expired", expireLe: new Date() } },
        { new: true },
      );
      if (!abandonne) return res.status(409).json({ message: "Un paiement vient d'être confirmé pour cette commande. Actualisez la page." });
      await abandonnerCheckout(abandonne);
      payment = null;
    }
    if (!payment) {
      try {
        payment = await Payment.create({
          [paymentField]: target._id,
          amount,
          devise: devise || "USD",
          method,
          status: "pending",
        });
      } catch (err) {
        // Une autre tentative vient d'être créée ou confirmée (double clic,
        // règlement tardif) : jamais deux paiements actifs pour une commande.
        if (err?.code === 11000) return res.status(409).json({ message: "Un paiement est déjà en cours pour cette commande. Actualisez la page." });
        throw err;
      }
      if (paymentField === "booking") {
        target.payment = payment._id;
        await target.save();
      }
    }

    // Les fournisseurs (stripe/wave/orangeMoney) n'utilisent que `.reference`
    // (avec repli sur l'ID) et `._id` du second argument — une réservation
    // réelle ou un objet minimal font également l'affaire pour un devis.
    const bookingArg = paymentField === "booking" ? target : { _id: target._id, reference: target._id.toString().slice(-8).toUpperCase() };
    const { checkoutUrl, providerRef, simulated, webhookToken, fournisseur, montantXOF } = await initiateCheckout({ payment, booking: bookingArg });
    payment.checkoutUrl   = checkoutUrl;
    payment.transactionId = providerRef;
    payment.simulated     = simulated;
    if (fournisseur) { payment.fournisseur = fournisseur; payment.montantFournisseur = montantXOF ?? null; }
    // Uniquement renseigné par orangeMoneyProvider.createCheckout — voir sa
    // vérification dans orangeMoneyWebhook ci-dessous.
    if (webhookToken) payment.webhookToken = webhookToken;
    await payment.save();

    res.json({ checkoutUrl, paymentId: payment._id, simulated });
  } catch (err) {
    logger.error("initiatePayment:", err);
    // Le CORPS COMPLET partait chez Sentry sur toute erreur : montant, méthode,
    // identifiants de cible et, selon la méthode, le numéro Mobile Money du
    // client — données personnelles répliquées chez un tiers, hors de la
    // politique de rétention de la plateforme. Seuls les champs utiles au
    // diagnostic sont conservés (même approche que la ligne voisine 518).
    captureException(err, {
      controller: "paymentController.initiatePayment",
      method:     req.body?.method,
      target:     req.body?.bookingId || req.body?.serviceRequestId || req.body?.insuranceRequestId || null,
    });
    res.status(500).json({ message: "Erreur lors de l'initialisation du paiement." });
  }
};

// ── Statut d'un paiement (page de retour après redirection) ────────────────
export const getPaymentStatus = async (req, res) => {
  try {
    const payment = await Payment.findById(req.params.id).select("status simulated amount devise method booking serviceRequest insuranceRequest");
    if (!payment) return res.status(404).json({ message: "Paiement introuvable." });

    // Contrairement à ses routes sœurs (initiatePayment/simulatePayment), cette
    // route ne vérifiait aucune propriété — n'importe qui connaissant/devinant
    // un ObjectId de Payment pouvait consulter son montant, sa méthode et son
    // statut. Même garde que simulatePayment : exige d'être le client de la
    // cible (ou admin) dès qu'elle appartient à un compte ; une réservation
    // invité (sans client) reste consultable par quiconque détient l'ID,
    // comme pour le reste du flux de paiement invité.
    // Garde FERMÉE (audit sécurité 2026-09). Elle tolérait auparavant l'absence
    // de propriétaire : une cible « invité » (sans compte client rattaché)
    // restait accessible à quiconque en détenait l'identifiant. Cette tolérance
    // avait un sens tant que la réservation invité existait ; depuis que
    // POST /api/bookings exige un compte vérifié, elle ne couvre plus que des
    // dossiers historiques — et laissait un anonyme marquer « payée » la
    // réservation d'un tiers (déclenchant notification et reçu PDF au client).
    const ownerId = await getTargetOwnerId(payment);
    const isAdmin = req.user?.role === "admin";
    if (!isAdmin && (!req.user || !ownerId || ownerId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    // PayDunya : si le rappel n'est pas encore arrivé, on lit le statut à la
    // source — le client qui revient de la page de paiement voit tout de suite
    // « payé ».
    if (payment.status === "pending" && payment.fournisseur === "paydunya" && payment.transactionId) {
      await appliquerStatutPaydunya(payment.transactionId).catch((e) => logger.warn("[PayDunya] lecture du statut :", e.message));
      const frais = await Payment.findById(payment._id).select("status simulated amount devise method booking serviceRequest insuranceRequest");
      return res.json({ payment: frais });
    }
    res.json({ payment });
  } catch (err) {
    logger.error("getPaymentStatus:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Simuler l'issue d'un paiement (mode sandbox uniquement) ────────────────
export const simulatePayment = async (req, res) => {
  try {
    const { outcome } = req.body; // "success" | "fail"
    const payment = await Payment.findById(req.params.id);
    if (!payment) return res.status(404).json({ message: "Paiement introuvable." });
    if (!payment.simulated) {
      return res.status(403).json({ message: "Ce paiement utilise un vrai fournisseur — impossible de le simuler." });
    }
    if (!simulationAutorisee()) {
      return res.status(403).json({ message: "Simulation de paiement désactivée en production." });
    }
    if (payment.status !== "pending") {
      return res.status(409).json({ message: "Ce paiement n'est plus en attente." });
    }

    // Route non authentifiée à l'origine : n'importe qui connaissant/devinant
    // un ObjectId de Payment pouvait marquer la cible d'un tiers comme payée
    // gratuitement. Même garde que initiatePayment ci-dessus — exige d'être
    // le client de la cible (ou admin) dès qu'elle appartient à un compte ;
    // une réservation invité (sans client) reste simulable par quiconque
    // détient l'ID, comme n'importe quel flux de paiement invité.
    // Garde FERMÉE (audit sécurité 2026-09). Elle tolérait auparavant l'absence
    // de propriétaire : une cible « invité » (sans compte client rattaché)
    // restait accessible à quiconque en détenait l'identifiant. Cette tolérance
    // avait un sens tant que la réservation invité existait ; depuis que
    // POST /api/bookings exige un compte vérifié, elle ne couvre plus que des
    // dossiers historiques — et laissait un anonyme marquer « payée » la
    // réservation d'un tiers (déclenchant notification et reçu PDF au client).
    const ownerId = await getTargetOwnerId(payment);
    const isAdmin = req.user?.role === "admin";
    if (!isAdmin && (!req.user || !ownerId || ownerId.toString() !== req.user._id.toString())) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    if (outcome === "success") await completePayment(payment, { providerRef: `sim_${payment._id}`, source: "simulation" });
    else await failPayment(payment, "simulated_failure");

    res.json({ status: payment.status });
  } catch (err) {
    logger.error("simulatePayment:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PayDunya (agrégateur, 2026-10-09) ───────────────────────────────────────
// Le rappel prouve son origine par `hash` (SHA-512 de la clé principale), puis
// le statut est TOUJOURS relu chez PayDunya et le montant comparé à celui
// envoyé : un rappel forgé ou rejoué ne peut rien valider.
async function appliquerStatutPaydunya(token) {
  const payment = await Payment.findOne({ transactionId: token, fournisseur: "paydunya" }).select("status amount devise method booking serviceRequest insuranceRequest montantFournisseur transactionId");
  if (!payment || payment.status !== "pending") return payment;
  const st = await paydunyaProvider.confirm(token);
  if (st.paymentId && st.paymentId !== payment._id.toString()) throw new Error("Facture PayDunya rattachée à un autre paiement.");
  if (st.status === "completed") {
    if (payment.montantFournisseur != null && Math.round(st.montant) !== Math.round(payment.montantFournisseur)) {
      throw new Error(`Montant PayDunya inattendu (${st.montant} au lieu de ${payment.montantFournisseur}).`);
    }
    await completePayment(payment, { providerRef: token, source: "paydunya" });
  } else if (st.status === "cancelled" || st.status === "failed") {
    await failPayment(payment, st.failReason || `paydunya_${st.status}`);
  }
  return payment;
}

export const paydunyaWebhook = async (req, res) => {
  try {
    const data = req.body?.data || req.body || {};
    if (!paydunyaProvider.verifierHash(data.hash)) return res.status(401).json({ message: "Rappel non authentifié." });
    const token = data.invoice?.token || data.token;
    if (!token) return res.status(400).json({ message: "Facture absente." });
    // Le statut est relu chez PayDunya et le montant comparé (appliquerStatutPaydunya) ;
    // le journal évite de retraiter un rappel déjà appliqué.
    await traiterUneFois({ prestataire: "paydunya", evenementId: `${token}:${data.status || "notification"}`, type: data.status || null }, async () => {
      const p = await appliquerStatutPaydunya(String(token));
      if (!p) return "ignore: facture inconnue";
      return { completed: "complete", failed: "echec", pending: "en_attente" }[p.status] || "ignore";
    });
    res.json({ received: true });
  } catch (err) {
    logger.error("paydunyaWebhook:", err.message);
    captureException(err, { controller: "paymentController.paydunyaWebhook" });
    res.status(400).json({ message: "Rappel invalide." });
  }
};

// ── Webhooks fournisseurs ────────────────────────────────────────────────────
// Chaque notification signée passe par le journal (traiterUneFois : une seule
// application par événement) et, pour une confirmation, par le contrôle du
// montant et de la devise (2026-11-28).
export const stripeWebhook = async (req, res) => {
  try {
    const event = stripeProvider.verifyWebhookSignature(req.body, req.headers["stripe-signature"]);
    const obj = event.data?.object || {};
    const evenementId = event.id || `${event.type}:${obj.id}`;

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired") {
      const paymentId = obj.metadata?.paymentId || obj.client_reference_id;
      const payment = paymentId && isMalformedObjectId(paymentId) === false && await Payment.findById(paymentId);
      if (payment) {
        await traiterUneFois({ prestataire: "stripe", evenementId, type: event.type, payment: payment._id }, async () => {
          if (event.type === "checkout.session.expired") {
            await failPayment(payment, "session_expired");
            return "echec";
          }
          // Session close sans paiement effectif (moyen asynchrone encore en cours).
          if (obj.payment_status !== "paid") return `en_attente: payment_status ${obj.payment_status ?? "absent"}`;
          const ecart = ecartMontant({
            attendu: toStripeAmount(payment.amount, payment.devise), recu: obj.amount_total,
            deviseAttendue: payment.devise || "XOF", deviseRecue: obj.currency,
          });
          if (ecart) return signalerMontantIncorrect(payment, "stripe_webhook", ecart);
          await completePayment(payment, { providerRef: obj.id, source: "stripe_webhook" });
          return "complete";
        });
      } else if (paymentId && event.type === "checkout.session.completed") {
        // Aucun Payment (flux réservation classique) trouvé pour cet ID — il
        // s'agit peut-être d'un escrow Import/Export, qui n'utilise pas le
        // modèle Payment (voir ieTransactionController.payEscrow). Hors du
        // périmètre de cette mission : comportement inchangé.
        const tx = await IETransaction.findById(paymentId);
        if (tx) await completeIEEscrowPayment(tx, obj.id);
      }
    } else if (["refund.updated", "refund.failed", "charge.refund.updated"].includes(event.type)) {
      // Statut final d'un remboursement resté « en attente » (refundService).
      const { appliquerStatutRemboursement } = await import("../services/payment/refundService.js");
      await traiterUneFois({ prestataire: "stripe", evenementId, type: event.type }, () =>
        appliquerStatutRemboursement({ providerRefundId: obj.id, statut: obj.status }));
    }
    res.json({ received: true });
  } catch (err) {
    logger.error("stripeWebhook:", err.message);
    captureException(err, { controller: "paymentController.stripeWebhook" });
    res.status(400).json({ message: "Webhook invalide." });
  }
};

export const waveWebhook = async (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : req.body;
    const event = waveProvider.verifyWebhookSignature(rawBody, req.headers["wave-signature"]);
    // Wave enveloppe la session dans { id, type, data } ; l'ancienne forme à
    // plat (session seule) reste acceptée. L'identifiant de SESSION (et non
    // celui de l'événement) est celui qu'attend le remboursement.
    const enveloppe = event?.data && typeof event.data === "object";
    const session = enveloppe ? event.data : event;
    const etat = session.payment_status || session.checkout_status;
    const evenementId = enveloppe && event.id ? event.id : `${session.id}:${etat}`;
    const paymentId = session.client_reference;
    const payment = paymentId && isMalformedObjectId(paymentId) === false && await Payment.findById(paymentId);
    if (payment) {
      await traiterUneFois({ prestataire: "wave", evenementId, type: event.type || etat || null, payment: payment._id }, async () => {
        if (session.payment_status === "succeeded" || session.checkout_status === "complete") {
          const ecart = ecartMontant({
            attendu: montantEntier(payment.amount), recu: session.amount,
            deviseAttendue: payment.devise || "XOF", deviseRecue: session.currency,
          });
          if (ecart) return signalerMontantIncorrect(payment, "wave_webhook", ecart);
          await completePayment(payment, { providerRef: session.id, source: "wave_webhook" });
          return "complete";
        }
        if (session.payment_status === "failed" || session.checkout_status === "expired") {
          await failPayment(payment, etat);
          return "echec";
        }
        return `ignore: ${etat ?? "état absent"}`;
      });
    }
    res.json({ received: true });
  } catch (err) {
    logger.error("waveWebhook:", err.message);
    captureException(err, { controller: "paymentController.waveWebhook" });
    res.status(400).json({ message: "Webhook invalide." });
  }
};

export const orangeMoneyWebhook = async (req, res) => {
  try {
    const body = orangeMoneyProvider.verifyWebhookPayload(req.body);
    const payment = !isMalformedObjectId(body.order_id) && await Payment.findById(body.order_id).select("+webhookToken");
    if (payment) {
      // Orange Money ne signe pas ses callbacks (voir orangeMoneyProvider.js) —
      // sans cette vérification, quiconque connaît/devine un order_id peut
      // simuler un paiement réussi en appelant directement ce webhook. Un
      // paiement sans webhookToken (créé avant ce correctif, ou jamais passé
      // par le vrai fournisseur) est rejeté par prudence.
      const expectedToken = payment.webhookToken;
      const providedToken = String(req.query.wt || "");
      const a = Buffer.from(expectedToken || "");
      const b = Buffer.from(providedToken);
      const tokenValid = !!expectedToken && a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!tokenValid) {
        logger.warn("[SECURITY] Webhook Orange Money rejeté (jeton invalide/absent)", { paymentId: payment._id.toString(), ip: req.ip });
        return res.status(401).json({ message: "Jeton de notification invalide." });
      }
      // La notification Orange Money ne porte pas le montant : seul le jeton
      // secret à usage unique la rattache au paiement (limite documentée dans
      // docs/paiement-phase1-audit.md).
      const statut = String(body.status).toUpperCase();
      await traiterUneFois({ prestataire: "orange_money", evenementId: `${body.txnid || body.order_id}:${statut}`, type: statut, payment: payment._id }, async () => {
        if (["SUCCESS", "SUCCESSFUL"].includes(statut)) {
          await completePayment(payment, { providerRef: body.txnid || body.order_id, source: "orange_money_webhook" });
          return "complete";
        }
        await failPayment(payment, body.status);
        return "echec";
      });
    }
    res.json({ received: true });
  } catch (err) {
    logger.error("orangeMoneyWebhook:", err.message);
    captureException(err, { controller: "paymentController.orangeMoneyWebhook" });
    res.status(400).json({ message: "Webhook invalide." });
  }
};

// ── Créer un enregistrement de paiement ─────────────────────────────────────
export const createPayment = async (req, res) => {
  try {
    const { booking: bookingId, amount: rawAmount, method, mobileNumber, cardLast4, cardHolder, provider } = req.body;
    const amount = Number(rawAmount);

    // Validation stricte des champs requis
    if (!bookingId)          return res.status(400).json({ message: "bookingId requis." });
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: "Montant invalide." });
    if (!method || !ALLOWED_METHODS.includes(method))
      return res.status(400).json({ message: `Méthode de paiement invalide. Acceptées : ${ALLOWED_METHODS.join(", ")}` });

    // Vérifier que la réservation existe et n'est pas déjà payée
    const booking = await Booking.findById(bookingId);
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    if (booking.isPaid) return res.status(409).json({ message: "Cette réservation est déjà payée." });

    // Vérifier la propriété : si la réservation a un client assigné, seul ce client (ou un admin) peut payer
    if (booking.client) {
      if (!req.user) {
        return res.status(401).json({ message: "Connectez-vous pour payer cette réservation." });
      }
      if (req.user.role !== "admin" && booking.client.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Accès refusé. Vous ne pouvez payer que vos propres réservations." });
      }
    }

    // Vérifier que le montant correspond au montant attendu (± 0.01 USD pour arrondi)
    if (Math.abs(amount - booking.montantTotal) > 0.01) {
      return res.status(400).json({
        message: `Montant incorrect. Attendu : ${booking.montantTotal} ${booking.devise || "USD"}, reçu : ${amount} ${booking.devise || "USD"}.`,
      });
    }

    // Construire les détails de paiement sans données sensibles en clair
    const paymentDetails = {};
    if (["orange_money", "wave", "mtn", "moov"].includes(method) && mobileNumber) {
      paymentDetails.mobileNumber = mobileNumber.replace(/\d(?=\d{2})/g, "*"); // masquer sauf 2 derniers chiffres
      paymentDetails.provider = method;
    }
    if (method === "card") {
      // Le client ne transmet déjà plus que les 4 derniers chiffres (troncature
      // faite dans le navigateur) — le numéro complet ne doit jamais atteindre
      // le serveur, sans quoi la plateforme entrerait inutilement dans le
      // périmètre PCI-DSS.
      paymentDetails.cardLast4 = cardLast4 ? String(cardLast4).slice(-4) : null;
      paymentDetails.cardHolder = cardHolder || null;
      paymentDetails.provider = provider || "card";
    }

    // Empêche la création de plusieurs paiements en attente pour la même réservation
    // (double-clic/retry) — condition unique appliquée aussi en base (index ci-dessous).
    const existingPending = await Payment.findOne({ booking: bookingId, status: { $in: ["pending", "completed"] } });
    if (existingPending) {
      return res.status(409).json({ message: "Un paiement est déjà enregistré pour cette réservation." });
    }

    // Aucun prestataire de paiement réel n'est branché à ce jour (pas de vérification
    // cryptographique de webhook) : on enregistre la demande en "pending" plutôt que de
    // confirmer automatiquement la réservation. Un partenaire/admin doit valider la
    // réception réelle des fonds via recordTransaction/partnerConfirm avant confirmation.
    const payment = await Payment.create({
      booking: bookingId,
      amount,
      devise:  booking.devise || "USD",
      method,
      status:  "pending",
      paymentDetails,
    });

    booking.payment = payment._id;
    await booking.save();

    res.status(202).json({
      payment,
      booking: { _id: booking._id, status: booking.status, isPaid: false },
      message: "Paiement enregistré, en attente de confirmation par le partenaire.",
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Un paiement est déjà enregistré pour cette réservation." });
    }
    logger.error("createPayment:", err);
    captureException(err, { controller: "paymentController.createPayment", bookingId: req.body?.booking });
    res.status(500).json({ message: "Erreur serveur lors du paiement." });
  }
};

// ── Remboursement — filet admin (Booking Engine, 2026-09) ───────────────────
// Pour les cas où aucune automatisation n'a pu s'appliquer (Orange Money,
// espèces...) et où l'admin a traité le remboursement lui-même hors
// plateforme — enregistre l'action réelle au lieu du toast "refund_needed"
// sans suite qui existait jusqu'ici. Voir server/services/payment/refundService.js
// pour la logique (identique à celle utilisée automatiquement ailleurs).
// Depuis le 2026-11-01, un remboursement manuel exige `preuve.reference` (et
// accepte une date et un justificatif) : sans elle, rien n'est enregistré.
export const refundPaymentAdmin = async (req, res) => {
  try {
    const { amount, reason, preuve } = req.body || {};
    const { refundPayment } = await import("../services/payment/refundService.js");
    const result = await refundPayment({
      paymentId: req.params.id, amount, reason, actorId: req.user._id, actorType: "ADMIN", preuve,
    });
    if (!result.ok) return res.status(409).json({ message: result.message, ...(result.preuveRequise ? { code: "PREUVE_REQUISE" } : {}) });
    res.json({ payment: result.payment, automatic: result.automatic });
  } catch (err) {
    logger.error("refundPaymentAdmin:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Obtenir les paiements d'une réservation (auth) ───────────────────────────
export const getBookingPayment = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const booking = await Booking.findById(bookingId).populate("payment");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });

    const isOwner  = booking.client?.toString() === req.user._id.toString();
    const isAdmin  = req.user.role === "admin";
    if (!isOwner && !isAdmin) return res.status(403).json({ message: "Accès refusé." });

    res.json({ payment: booking.payment || null });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── ADMIN : GET /api/payments/admin/list — tous les paiements ──────────────
// Il n'existait AUCUNE liste des paiements côté admin (audit du 2026-10-05) :
// l'argent encaissé ou échoué n'était visible que commande par commande.
// Les paiements Import/Export (séquestre) restent dans l'onglet Escrow.
export const adminListPayments = async (req, res) => {
  try {
    const { status, method, page = 1, limit = 50 } = req.query;
    const filtre = {};
    if (status && ["pending", "completed", "failed", "refunded", "partially_refunded", "expired"].includes(status)) filtre.status = status;
    if (method && typeof method === "string") filtre.method = method;
    const parPage = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const pageNum = Math.max(Number(page) || 1, 1);

    const [payments, total, parStatut] = await Promise.all([
      Payment.find(filtre)
        .populate("booking", "reference type status montantTotal devise client")
        .populate("serviceRequest", "reference category status")
        .populate("insuranceRequest", "reference status")
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * parPage)
        .limit(parPage)
        .lean(),
      Payment.countDocuments(filtre),
      Payment.aggregate([{ $group: { _id: { status: "$status", devise: "$devise" }, n: { $sum: 1 }, montant: { $sum: "$amount" } } }]),
    ]);
    // Justificatifs de remboursement : dossier privé, lus par URL signée.
    for (const p of payments) {
      for (const r of p.remboursements || []) if (r.preuve?.url) r.preuve.url = signedDocumentUrl(r.preuve.url);
    }
    res.json({ payments, total, page: pageNum, pages: Math.max(1, Math.ceil(total / parPage)), parStatut });
  } catch (err) {
    logger.error("adminListPayments:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
