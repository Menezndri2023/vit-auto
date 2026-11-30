// Double validation des actions sensibles — voir services/doubleValidation.js.
// Un administrateur Direction voit toutes les demandes et décide ; un admin à
// accès assigné ne voit que les siennes et peut les retirer.
import express from "express";
import { authenticate, authorizeAdmin } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import DemandeValidation, { ACTIONS_DOUBLE_VALIDATION } from "../models/DemandeValidation.js";
import { approuverDemande, refuserDemande, annulerDemande, ValidationError } from "../services/doubleValidation.js";
import { isGeneralAdmin } from "../constants/adminScopes.js";
import logger from "../utils/logger.js";

const router = express.Router();
const admin = [authenticate, authorizeAdmin];

const repondreErreur = (res, err, ctx) => {
  if (err instanceof ValidationError) return res.status(err.status).json({ message: err.message });
  logger.error(`validations ${ctx}:`, err);
  return res.status(500).json({ message: "Erreur serveur." });
};

router.get("/", ...admin, async (req, res) => {
  try {
    // Les demandes échues sont marquées à la lecture (pas de tâche planifiée).
    await DemandeValidation.updateMany({ statut: "en_attente", expireLe: { $lte: new Date() } }, { $set: { statut: "expiree" } });
    const filtre = isGeneralAdmin(req.user) ? {} : { demandeur: req.user._id };
    if (req.query.statut) filtre.statut = String(req.query.statut);
    const demandes = await DemandeValidation.find(filtre)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate("demandeur", "firstName lastName email")
      .populate("valideur", "firstName lastName email")
      .select("-requete.body")
      .lean();
    const enAttente = demandes.filter((d) => d.statut === "en_attente").length;
    res.json({ demandes, enAttente, actions: ACTIONS_DOUBLE_VALIDATION, moi: String(req.user._id) });
  } catch (err) {
    repondreErreur(res, err, "liste");
  }
});

router.post("/:id/approuver", validateObjectId(), ...admin, async (req, res) => {
  try {
    const d = await approuverDemande(req.params.id, req.user, req);
    res.json({ demande: d, message: d.statut === "approuvee" ? "Action validée et exécutée." : `Action validée mais non exécutée : ${d.resultat?.message || "erreur"}` });
  } catch (err) {
    repondreErreur(res, err, "approuver");
  }
});

router.post("/:id/refuser", validateObjectId(), ...admin, async (req, res) => {
  try {
    const d = await refuserDemande(req.params.id, req.user, req.body?.motif, req);
    res.json({ demande: d, message: "Demande refusée." });
  } catch (err) {
    repondreErreur(res, err, "refuser");
  }
});

router.post("/:id/annuler", validateObjectId(), ...admin, async (req, res) => {
  try {
    const d = await annulerDemande(req.params.id, req.user, req);
    res.json({ demande: d, message: "Demande retirée." });
  } catch (err) {
    repondreErreur(res, err, "annuler");
  }
});

export default router;
