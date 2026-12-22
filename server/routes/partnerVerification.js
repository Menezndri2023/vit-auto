import { Router } from "express";
import { authenticate as protect, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import * as pv from "../controllers/partnerVerificationController.js";
import { validateObjectId } from "../middleware/validateObjectId.js";

const router = Router();
const vidUser = validateObjectId("userId");

// ── Partenaire connecté ─────────────────────────────────────────────────────────
router.get("/me", protect, pv.getMine);
// « Mon dossier » (2026-12-10) : registre de commerce, pièce du représentant.
router.post("/me/document", protect, pv.deposerMaPiece);

// ── Public ────────────────────────────────────────────────────────────────────
router.get("/public/:userId", vidUser, pv.publicProfile);

// ── Administration ────────────────────────────────────────────────────────────
router.get("/admin/list",                        protect, authorizeAdmin, requireAdminScope("partners"), pv.adminList);
router.get("/admin/stats",                       protect, authorizeAdmin, requireAdminScope("partners"), pv.adminStats);
router.get("/admin/:userId",                     protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminDetail);
router.post("/admin",                            protect, authorizeAdmin, requireAdminScope("partners"), pv.adminCreate);
router.patch("/admin/:userId/info",              protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminUpdateInfo);
router.patch("/admin/:userId/criterion",         protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminToggleCriterion);
router.post("/admin/:userId/document",          protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminAddDocument);
// Registre : décision de l'équipe ou nouvelle vérification automatique (lot C2).
router.post("/admin/:userId/registre",           protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminDecisionRegistre);
router.patch("/admin/:userId/status",            protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminUpdateStatus);
router.post("/admin/:userId/relance",            protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminRelance);
router.delete("/admin/:userId",                  protect, authorizeAdmin, requireAdminScope("partners"), vidUser, pv.adminDelete);

export default router;
