import express from "express";
import * as r from "../controllers/reportController.js";
import { authenticate, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import rateLimit from "../utils/limiteDebit.js"; // plafond ×N si relayé par Vercel
import { makeRateLimitStore } from "../utils/rateLimitStore.js";

const router = express.Router();
const vid = validateObjectId();
const moderationScope = requireAdminScope("moderation");

const createReportLimiter = rateLimit({
  store: makeRateLimitStore("reports"),
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { message: "Trop de signalements envoyés. Réessayez plus tard." },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post ("/",             authenticate, createReportLimiter, r.createReport);
router.get  ("/admin",         authenticate, authorizeAdmin, moderationScope,      r.getReports);
router.patch("/admin/:id",     vid, authenticate, authorizeAdmin, requireAdminScope("moderation"), moderationScope, r.updateReportStatus);

export default router;
