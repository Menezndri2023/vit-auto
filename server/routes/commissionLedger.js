import express from "express";
import CommissionLedger from "../models/CommissionLedger.js";
import { convertAmount } from "../services/currencyEngine.js";
import { avecDoubleValidation } from "../services/doubleValidation.js";
import * as cl from "../controllers/commissionLedgerController.js";
import { authenticate, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";

const router = express.Router();

router.get("/mine", authenticate, cl.getMyPayouts);

router.get("/admin", authenticate, authorizeAdmin, requireAdminScope("finance"), cl.adminListPayouts);
// Double validation au-delà de 10 000 MAD (équivalent ; montant non
// convertible = validation exigée par prudence).
export const SEUIL_REVERSEMENT_MAD = 10000;
const montantEnMAD = async (id) => {
  const l = await CommissionLedger.findById(id).select("commissionAmount currency").lean();
  if (!l) return { l: null, mad: null };
  return { l, mad: await convertAmount(l.commissionAmount, l.currency || "XOF", "MAD") };
};
router.patch("/admin/:id/mark-paid", validateObjectId(), authenticate, authorizeAdmin, requireAdminScope("finance"), avecDoubleValidation("reversement.paiement", cl.adminMarkPaid, {
  condition: async (req) => {
    const { l, mad } = await montantEnMAD(req.params.id);
    if (!l) return false; // le contrôleur répondra 404
    return mad == null || mad > SEUIL_REVERSEMENT_MAD;
  },
  resume: async (req) => {
    const { l, mad } = await montantEnMAD(req.params.id);
    return `Marquer payé un reversement de ${l?.commissionAmount} ${l?.currency || ""}${mad != null ? ` (≈ ${Math.round(mad).toLocaleString("fr-FR")} MAD)` : ""}`;
  },
}));

export default router;
