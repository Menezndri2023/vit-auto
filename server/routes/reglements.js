import express from "express";
import * as rc from "../controllers/reglementController.js";
import { authenticate, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";

// Règlement des sommes dues à VIT GLOBAL (référentiel financier v1.0) :
// abonnements, mises en avant, factures de commissions. Jamais les sommes
// dues aux partenaires ni les paiements des clients.
const router = express.Router();
const finance = [authenticate, authorizeAdmin, requireAdminScope("finance")];

// ── Partenaire ──────────────────────────────────────────────
router.get("/mine",            authenticate, rc.mesSommesDues);
router.post("/declarer",       authenticate, rc.declarer);
router.get("/releve",          authenticate, rc.monReleve);
router.get("/releve/pdf",      authenticate, rc.monRelevePdf);
router.get("/:id/recu",        validateObjectId(), authenticate, rc.recuReglement);

// ── Administration (finance) ────────────────────────────────
router.get("/admin",           ...finance, rc.adminLister);
router.get("/admin/synthese",  ...finance, rc.adminSynthese);
router.get("/admin/tableau",   ...finance, rc.adminTableau);
router.get("/admin/releve/:partnerId",     ...finance, rc.adminReleve);
router.get("/admin/releve/:partnerId/pdf", ...finance, rc.adminRelevePdf);
router.post("/admin/saisir",   ...finance, rc.adminSaisir);
router.post("/admin/:id/confirmer", validateObjectId(), ...finance, rc.adminConfirmer);
router.post("/admin/:id/rejeter",   validateObjectId(), ...finance, rc.adminRejeter);
router.post("/admin/:id/rembourser", validateObjectId(), ...finance, rc.adminRembourser);
router.get("/admin/:id/piece",      validateObjectId(), ...finance, rc.adminPiece);

export default router;
