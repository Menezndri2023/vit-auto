import express from "express";
import rateLimit from "../utils/limiteDebit.js"; // plafond ×N si relayé par Vercel
import * as paymentController from "../controllers/paymentController.js";
import { authenticate, optionalAuth, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import { makeRateLimitStore } from "../utils/rateLimitStore.js";

const router = express.Router();
const vid = validateObjectId();

// La simulation complète réellement un paiement (voir simulatePayment) — sans
// limite dédiée, le apiLimiter générique (300/10min) laissait un IP tenter un
// grand nombre de complétions frauduleuses avant blocage.
const simulateLimiter = rateLimit({
  store: makeRateLimitStore("payments"),
  windowMs:        10 * 60 * 1000,
  max:             15,
  message:         { message: "Trop de tentatives. Réessayez plus tard." },
  standardHeaders: true,
  legacyHeaders:   false,
});

router.post("/",                          optionalAuth, paymentController.createPayment);
router.get("/booking/:bookingId",         validateObjectId("bookingId"), authenticate, paymentController.getBookingPayment);

// ── Passerelle de paiement réelle (Stripe/Orange Money/Wave, avec repli
// simulé si aucun identifiant n'est configuré — voir services/payment/) ────
router.post("/devis",                     optionalAuth, paymentController.devisPaiement);
router.post("/initiate",                  optionalAuth, paymentController.initiatePayment);
router.get("/:id/status",                 vid, optionalAuth, paymentController.getPaymentStatus);
router.post("/:id/simulate",              vid, optionalAuth, simulateLimiter, paymentController.simulatePayment);
// Booking Engine — Remboursements (2026-09) : filet admin pour les cas restés
// manuels (Orange Money, espèces...) — voir server/services/payment/refundService.js.
// Rembourse réellement via la passerelle (Stripe/Wave) : réservé au scope
// finance, comme le reversement des commissions — un admin support pouvait
// déclencher un remboursement alors qu'il ne peut même pas LIRE le registre
// des commissions.
// Liste admin de tous les paiements (finance) — voir adminListPayments.
router.get("/admin/list",                 authenticate, authorizeAdmin, requireAdminScope("finance"), paymentController.adminListPayments);
router.post("/:id/refund",                vid, authenticate, authorizeAdmin, requireAdminScope("finance"), paymentController.refundPaymentAdmin);
// Lot 8 (2026-11-28) : exécution du remboursement proposé à l'annulation, sur
// tous les paiements de la réservation (acompte et solde).
router.patch("/:id/frais-prestataire",     vid, authenticate, authorizeAdmin, requireAdminScope("finance"), paymentController.enregistrerFraisPrestataire);
router.post("/booking/:bookingId/refund",  validateObjectId("bookingId"), authenticate, authorizeAdmin, requireAdminScope("finance"), paymentController.rembourserReservationAdmin);
// Lot 7 : file des propositions à décider, et décision « aucun remboursement ».
router.get("/admin/remboursements-proposes", authenticate, authorizeAdmin, requireAdminScope("finance"), paymentController.listerRemboursementsProposes);
router.post("/booking/:bookingId/refund/classer", validateObjectId("bookingId"), authenticate, authorizeAdmin, requireAdminScope("finance"), paymentController.classerRemboursementAdmin);

// Orange Money ne nécessite pas le corps brut (pas de vérification HMAC) —
// passe par le parsing JSON normal. Stripe et Wave, eux, ont besoin du corps
// BRUT pour vérifier leur signature : leurs routes webhook sont montées
// directement dans server.js, AVANT express.json(), pas ici.
router.post("/webhook/orange-money",      paymentController.orangeMoneyWebhook);

export default router;
