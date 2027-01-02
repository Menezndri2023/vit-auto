import express from "express";
import { journaliserModeration } from "../middleware/auditLog.js";
import * as d from "../controllers/driverController.js";
import { authenticate, optionalAuth, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";

const router = express.Router();

// ── Public ────────────────────────────────────────────────
router.get("/", d.getDrivers);

// ── Partenaire authentifié ────────────────────────────────
router.post("/", authenticate, d.createDriver);
router.post("/import", authenticate, d.importDrivers); // import de profils par fichier (lot I4)
router.get("/mine", authenticate, d.getMyDrivers);
router.post("/bulk-delete", authenticate, d.bulkDeleteDrivers); // supprimer plusieurs profils (sélection)
router.patch("/:id", authenticate, validateObjectId(), d.updateDriver);
router.delete("/:id", authenticate, validateObjectId(), d.deleteDriver);
router.post("/:id/blackout", authenticate, validateObjectId(), d.addDriverBlackout);
router.delete("/:id/blackout/:blackoutId", authenticate, validateObjectId(), validateObjectId("blackoutId"), d.removeDriverBlackout);

// ── Admin ─────────────────────────────────────────────────
router.get("/pending", authenticate, authorizeAdmin, requireAdminScope("catalogue"), d.getPendingDrivers);
// Après les routes nommées (« /mine », « /pending ») : fiche publique d'un chauffeur.
router.get("/:id/cv", authenticate, validateObjectId(), d.getDriverCv); // CV : admin, chauffeur, client avec réservation acceptée
// `optionalAuth` : fiche publique, mais le propriétaire n'est pas compté dans les visites.
router.get("/:id", validateObjectId(), optionalAuth, d.getDriverPublic);
router.patch("/:id/status", authenticate, authorizeAdmin, requireAdminScope("catalogue"), validateObjectId(), journaliserModeration("Driver"), d.updateDriverStatus);
router.patch("/:id/transfer", authenticate, authorizeAdmin, requireAdminScope("catalogue"), validateObjectId(), d.transferDriver);

export default router;
