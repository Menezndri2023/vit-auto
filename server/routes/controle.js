import express from "express";
import { authenticate, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import logger from "../utils/logger.js";
import { sante, suspendre } from "../services/controle/controleCommercial.js";

// Contrôle VIT AUTO (2026-11-29) : santé commerciale des partenaires et
// suspension des nouvelles réservations, sur décision de l'administration.
const router = express.Router();
const finance = [authenticate, authorizeAdmin, requireAdminScope("finance")];

router.get("/sante", ...finance, async (_req, res) => {
  try { res.json({ partenaires: await sante() }); }
  catch (err) { logger.error("controle/sante:", err); res.status(500).json({ message: "Erreur serveur." }); }
});

router.post("/partenaires/:id/suspension", validateObjectId(), ...finance, async (req, res) => {
  try {
    const r = await suspendre({ partenaireId: req.params.id, admin: req.user, active: req.body?.active === true, motif: req.body?.motif });
    res.status(r.statut).json(r.statut === 200 ? { partenaire: r.partenaire, message: req.body?.active ? "Nouvelles réservations suspendues ; le partenaire est prévenu." : "Réservations rétablies." } : { message: r.message });
  } catch (err) { logger.error("controle/suspension:", err); res.status(500).json({ message: "Erreur serveur." }); }
});

export default router;
