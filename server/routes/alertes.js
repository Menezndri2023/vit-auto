import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import * as alertes from "../controllers/alerteRechercheController.js";

// Alertes de recherche (lot 4, 2026-12-17).
const router = Router();

router.get("/",                    authenticate, alertes.mesAlertes);
router.post("/",                   authenticate, alertes.creerAlerte);
router.delete("/:id",              authenticate, validateObjectId("id"), alertes.supprimerAlerte);
// Public : lien de désabonnement des e-mails.
router.post("/desabonner/:jeton",  alertes.desabonner);

export default router;
