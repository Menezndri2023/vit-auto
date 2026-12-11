// « Mon poste » — accueil de l'administrateur selon son poste (services/monPoste.js)
// et délégation des dossiers (services/delegationAdmin.js).
// Ouvert à tout compte admin : chacun ne reçoit que les files de ses domaines ;
// confier un dossier, reprendre ou libérer celui d'un autre : Direction seulement.
import express from "express";
import { authenticate, authorizeAdmin } from "../middleware/auth.js";
import { monPoste } from "../services/monPoste.js";
import { DelegationError, adminsPourFile, confier, dossiersDeFile, liberer, mesDossiers, prendre } from "../services/delegationAdmin.js";
import { isGeneralAdmin } from "../constants/adminScopes.js";
import logger from "../utils/logger.js";

const router = express.Router();
const admin = [authenticate, authorizeAdmin];

const erreur = (res, err, ctx) => {
  if (err instanceof DelegationError) return res.status(err.status).json({ message: err.message, code: err.code });
  logger.error(`mon-poste ${ctx}:`, err);
  return res.status(500).json({ message: "Erreur serveur." });
};

router.get("/", ...admin, async (req, res) => {
  try {
    const [poste, dossiers] = await Promise.all([monPoste(req.user), mesDossiers(req.user)]);
    res.json({ ...poste, ...dossiers });
  } catch (err) { erreur(res, err, "accueil"); }
});

router.get("/file/:cle", ...admin, async (req, res) => {
  try {
    const r = await dossiersDeFile(req.user, req.params.cle, { limite: req.query.limite });
    if (isGeneralAdmin(req.user)) r.admins = await adminsPourFile(req.params.cle);
    res.json(r);
  } catch (err) { erreur(res, err, "file"); }
});

router.post("/prendre", ...admin, async (req, res) => {
  try { res.json({ priseEnCharge: await prendre(req.user, req.body?.file, req.body?.ref) }); }
  catch (err) { erreur(res, err, "prendre"); }
});

router.post("/confier", ...admin, async (req, res) => {
  try { res.json({ priseEnCharge: await confier(req.user, req.body?.file, req.body?.ref, req.body?.adminId, req.body?.note) }); }
  catch (err) { erreur(res, err, "confier"); }
});

router.delete("/prise-en-charge/:id", ...admin, async (req, res) => {
  try { res.json(await liberer(req.user, req.params.id)); }
  catch (err) { erreur(res, err, "liberer"); }
});

export default router;
