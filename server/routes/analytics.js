import { Router } from "express";
import { authenticate, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { getAnalytics } from "../controllers/analyticsController.js";
import { tableauDirection, listeActivation } from "../controllers/directionController.js";
import { noterOuvertureEspace, usageEspaces } from "../controllers/mesureEspaceController.js";

const router = Router();

router.get("/admin", authenticate, authorizeAdmin, requireAdminScope("finance"), getAnalytics);
// Tableau de bord de direction (prompt maître §13) et suivi de l'activation
// des partenaires (§6) — 2026-10-28.
router.get("/direction",  authenticate, authorizeAdmin, requireAdminScope("finance"), tableauDirection);
router.get("/activation", authenticate, authorizeAdmin, requireAdminScope("finance"), listeActivation);
// Usage des espaces partenaire (étape 5, 2026-12-09) : le partenaire signale
// l'ouverture d'une rubrique ; l'admin lit l'agrégat.
router.post("/espace-partenaire", authenticate, noterOuvertureEspace);
router.get("/espaces-partenaire", authenticate, authorizeAdmin, requireAdminScope("finance"), usageEspaces);

export default router;
