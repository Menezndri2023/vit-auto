import express from "express";
import {
  getMySubscription,
  getMesOutils,
  activatePlan,
  purchaseBoost,
  getPendingSubscriptionRequests,
  adminApprovePlanPayment,
  adminRejectPlanPayment,
  adminApproveBoost,
  getPartnerInsights,
  exportPartnerInsights,
  adminGrantTrial,
  getCommandesFacturees, adminAnnulerCommande, changerRenouvellement,
  getDisponibiliteBoost, getBilansBoosts,
} from "../controllers/subscriptionController.js";
import { authenticate as protect, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";

const router = express.Router();

// Tarifs publics : voir GET /api/pricing/config (server/routes/pricing.js) —
// remplace l'ancien GET /api/subscriptions/pricing (mort côté UI, jamais appelé).

// Protégé (vendeur connecté)
router.get("/me",            protect, getMySubscription);
// Cadenas des outils, lus AVANT le clic (voir planAccess.verdictsOutils).
router.get("/outils",        protect, getMesOutils);
// Reconduction automatique de la formule payée : arrêter / réactiver (01/01/2027).
router.patch("/renouvellement", protect, changerRenouvellement);
// Statistiques de performance — le contrôleur vérifie lui-même l'abonnement
// actif et répond 403 avec un message explicite, plutôt qu'un middleware
// générique : le partenaire doit savoir CE QUI l'en sépare.
router.get("/insights",      protect, getPartnerInsights);
router.get("/insights/export", protect, exportPartnerInsights);
router.post("/activate-plan", protect, activatePlan);
router.post("/boost",         protect, purchaseBoost);
// Places restantes de l'emplacement d'une annonce, lues AVANT la commande (lot F3b).
router.get("/boost/disponibilite", protect, getDisponibiliteBoost);
// Bilans chiffrés des mises en avant du partenaire (Statistiques, lot F3b).
router.get("/boosts/bilans", protect, getBilansBoosts);

// Admin — confirmation manuelle des paiements (pas de prestataire réel branché)
// Bug réel corrigé (audit exhaustif routes) : seul routeur admin du dépôt sans
// validateObjectId() — un identifiant malformé déclenchait un CastError
// Mongoose non intercepté, remontant en 500 avec le message d'erreur brut
// Mongoose renvoyé au client au lieu d'un 400 propre.
// Essai gratuit : un acte commercial, pas un encaissement — même portée
// "finance" que les autres décisions d'abonnement.
router.post("/admin/:vendorId/trial",                           protect, authorizeAdmin, requireAdminScope("finance"), validateObjectId("vendorId"), adminGrantTrial);
router.get("/admin/facturees",                                  protect, authorizeAdmin, requireAdminScope("finance"), getCommandesFacturees);
router.patch("/admin/commandes/:ledgerId/annuler",              protect, authorizeAdmin, requireAdminScope("finance"), validateObjectId("ledgerId"), adminAnnulerCommande);
router.get("/admin/pending",                                    protect, authorizeAdmin, requireAdminScope("finance"), getPendingSubscriptionRequests);
router.patch("/admin/:subscriptionId/plan/:paymentId/approve",  protect, authorizeAdmin, requireAdminScope("finance"), validateObjectId("subscriptionId", "paymentId"), adminApprovePlanPayment);
router.patch("/admin/:subscriptionId/plan/:paymentId/reject",   protect, authorizeAdmin, requireAdminScope("finance"), validateObjectId("subscriptionId", "paymentId"), adminRejectPlanPayment);
router.patch("/admin/:subscriptionId/boost/:boostId/approve",   protect, authorizeAdmin, requireAdminScope("finance"), validateObjectId("subscriptionId", "boostId"), adminApproveBoost);

export default router;
