// « Mon poste » — accueil de l'administrateur selon son poste (services/monPoste.js).
// Ouvert à tout compte admin : chacun ne reçoit que les files de ses domaines.
import express from "express";
import { authenticate, authorizeAdmin } from "../middleware/auth.js";
import { monPoste } from "../services/monPoste.js";
import logger from "../utils/logger.js";

const router = express.Router();

router.get("/", authenticate, authorizeAdmin, async (req, res) => {
  try {
    res.json(await monPoste(req.user));
  } catch (err) {
    logger.error("mon-poste:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
});

export default router;
