import { Router } from "express";
import { authenticate, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { getAnalytics } from "../controllers/analyticsController.js";
import { tableauDirection, listeActivation } from "../controllers/directionController.js";
import { statistiquesTransactions, exporterTransactions } from "../controllers/statistiquesController.js";
import { noterOuvertureEspace, usageEspaces } from "../controllers/mesureEspaceController.js";
import { calculerStatsAvancees } from "../services/statsAvancees.js";
import { compterEtapeCampagne } from "../services/mesureCampagne.js";
import logger from "../utils/logger.js";

const router = Router();

router.get("/admin", authenticate, authorizeAdmin, requireAdminScope("finance"), getAnalytics);
// Tableau de bord de direction (prompt maître §13) et suivi de l'activation
// des partenaires (§6) — 2026-10-28.
router.get("/direction",  authenticate, authorizeAdmin, requireAdminScope("finance"), tableauDirection);
router.get("/activation", authenticate, authorizeAdmin, requireAdminScope("finance"), listeActivation);
// Vrais chiffres, tous services, du registre unique des transactions (29/12) :
// plateforme entière pour l'administration (poste finance), ses propres
// transactions pour un partenaire.
router.get("/transactions", authenticate, (req, res, next) => (req.user?.role === "admin" ? requireAdminScope("finance")(req, res, next) : next()), statistiquesTransactions);
router.get("/transactions.csv", authenticate, (req, res, next) => (req.user?.role === "admin" ? requireAdminScope("finance")(req, res, next) : next()), exporterTransactions);
// Statistiques avancées (lot 4, 2026-12-10) : conversion par pays × secteur,
// délais de traitement de l'administration, activité des administrateurs.
const datePeriode = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
router.get("/direction/avance", authenticate, authorizeAdmin, requireAdminScope("finance"), async (req, res) => {
  try {
    res.json(await calculerStatsAvancees({ depuis: datePeriode(req.query.depuis), jusqua: datePeriode(req.query.jusqua) }));
  } catch (err) {
    logger.error("statsAvancees:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
});
// Usage des espaces partenaire (étape 5, 2026-12-09) : le partenaire signale
// l'ouverture d'une rubrique ; l'admin lit l'agrégat.
router.post("/espace-partenaire", authenticate, noterOuvertureEspace);
// Entonnoir des campagnes de recrutement (23/12/2026) : compteurs anonymes,
// sans compte, sans cookie. Répond toujours 204 : jamais gênant pour le visiteur.
router.post("/campagne", (req, res) => {
  res.status(204).end();
  compterEtapeCampagne(req.body || {});
});
router.get("/espaces-partenaire", authenticate, authorizeAdmin, requireAdminScope("finance"), usageEspaces);

export default router;
