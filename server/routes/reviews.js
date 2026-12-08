import express from "express";
import rateLimit from "../utils/limiteDebit.js"; // plafond ×N si relayé par Vercel
import * as r from "../controllers/reviewController.js";
import * as inv from "../controllers/avisInvitationController.js";
import { authenticate, optionalAuth, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import { makeRateLimitStore } from "../utils/rateLimitStore.js";

const moderationScope = requireAdminScope("moderation");

const router = express.Router();

const createReviewLimiter = rateLimit({
  store: makeRateLimitStore("reviews"),
  windowMs:        60 * 60 * 1000,
  max:             20,
  message:         { message: "Trop d'avis publiés. Réessayez plus tard." },
  standardHeaders: true,
  legacyHeaders:   false,
});

// ── Public (platform/client filtrés côté contrôleur pour non-admin) ───────
// `/showcase` AVANT `/` : ordre sans conséquence ici (chemins distincts), mais
// conforme à la convention du projet — statique avant paramétré.
router.get("/showcase", r.getShowcaseReviews);   // avis réels, page d'accueil
router.get("/", optionalAuth, r.getReviews);

// ── Invitations à noter un loueur, clients servis hors du site (2026-12-06) ──
// `/invitations/mine` AVANT `/invitations/:jeton` (statique avant paramétré).
const invitationLimiter = rateLimit({
  store: makeRateLimitStore("avis-invitations"),
  windowMs:        60 * 60 * 1000,
  max:             60,
  message:         { message: "Trop d'invitations créées. Réessayez dans une heure." },
  standardHeaders: true,
  legacyHeaders:   false,
});
router.post("/invitations",         authenticate, invitationLimiter, inv.creerInvitation);
router.get ("/invitations/mine",    authenticate, inv.mesInvitations);
router.get ("/invitations/:jeton",  inv.lireInvitation);
router.post("/invitations/:jeton",  authenticate, createReviewLimiter, inv.deposerAvisInvite);

// ── Client connecté ───────────────────────────────────────
router.post("/", authenticate, createReviewLimiter, r.createReview);

// ── Admin ─────────────────────────────────────────────────
router.get  ("/admin/list", authenticate, authorizeAdmin, moderationScope, r.adminListReviews);
router.patch("/:id/hide",   validateObjectId(), authenticate, authorizeAdmin, requireAdminScope("moderation"), moderationScope, r.hideReview);
router.patch("/:id/unhide", validateObjectId(), authenticate, authorizeAdmin, requireAdminScope("moderation"), moderationScope, r.unhideReview);

export default router;
