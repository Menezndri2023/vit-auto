import { Router } from "express";
import rateLimit from "../utils/limiteDebit.js"; // plafond ×N si relayé par Vercel
import { authenticate as protect, authorizeAdmin, requireAdminScope } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import { makeRateLimitStore } from "../utils/rateLimitStore.js";
import {
  getMyOnboarding,
  getMyOnboardingAll,
  applyToProgram,
  updateSection,
  updatePartnerType,
  updateLegalEntityType,
  updateActivity,
  etatAdhesion,
  apercuAdhesion,
  adhererOffre,
  downloadLOIPDF,
  downloadAgreementPDF,
  getAvailability,
  adminList,
  adminStats,
  adminGetOne,
  adminRelaunchBusiness,
  adminRetirerOffre,
  adminUpdateStatus,
  adminUpdateCRM,
} from "../controllers/partnerOnboardingController.js";

const router = Router();

// ── Middleware accès partenaire ou admin ──────────────────────────────────────
const requirePartner = (req, res, next) => {
  if (!req.user) return res.status(401).json({ message: "Non authentifié." });
  if (!["partenaire", "admin"].includes(req.user.role)) {
    return res.status(403).json({ message: "Accès réservé aux partenaires." });
  }
  next();
};
const isPartner = [protect, requirePartner];
const isAdmin   = [protect, authorizeAdmin, requireAdminScope("partners")];

// PATCH /section/:sectionName transporte des documents/photos en base64 (ressource
// intensive) — seule cette route reste sous un limiteur strict, contrairement à /my et
// /availability qui sont pollées/rechargées fréquemment par le portail.
const sectionUploadLimiter = rateLimit({
  store: makeRateLimitStore("partnerOnboarding"),
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: { message: "Trop de soumissions. Réessayez dans 1 heure." },
  standardHeaders: true,
  legacyHeaders: false,
});

// ── Route publique ───────────────────────────────────────────────────────────
// Les liens de signature par jeton (/sign/:token) ont disparu avec l'adhésion
// en ligne (23/12/2026) : on signe connecté, depuis la page de l'offre.
router.get  ("/availability",                 getAvailability);

// ── Routes partenaire (self-service) ─────────────────────────────────────────
// GET /my est en lecture seule (404 si aucun dossier) — la création (et la promotion
// de rôle qui va avec) exige l'action explicite POST /apply, jamais un simple GET.
router.get  ("/my",                           protect, getMyOnboarding);
// Liste tous les dossiers du partenaire (un par entité) — alimente le
// sélecteur d'entité du portail et le CTA de relance depuis KYC.jsx.
router.get  ("/my/all",                       protect, getMyOnboardingAll);
router.post ("/apply",                        protect, applyToProgram);
router.get  ("/my/loi/pdf",                   isPartner, downloadLOIPDF);
router.get  ("/my/agreement/pdf",             isPartner, downloadAgreementPDF);
router.patch("/partner-type",                 isPartner, updatePartnerType);
router.patch("/legal-entity-type",            isPartner, updateLegalEntityType);
router.patch("/activity",                     isPartner, updateActivity);
router.patch("/section/:sectionName",         isPartner, sectionUploadLimiter, updateSection);
// Adhésion en ligne à l'Offre Partenaire Fondateur : état, aperçu de l'accord, signature.
router.get  ("/adhesion",                     isPartner, etatAdhesion);
router.post ("/adhesion/apercu",              isPartner, apercuAdhesion);
router.post ("/adhesion",                     isPartner, adhererOffre);

// ── Routes admin ──────────────────────────────────────────────────────────────
router.get  ("/admin/list",                   isAdmin, adminList);
router.get  ("/admin/stats",                  isAdmin, adminStats);
router.get  ("/admin/:id",                    isAdmin, validateObjectId(), adminGetOne);
router.post ("/admin/relaunch-business/:businessId", isAdmin, validateObjectId("businessId"), adminRelaunchBusiness);
router.post ("/admin/:id/retirer",            isAdmin, validateObjectId(), adminRetirerOffre);
router.patch("/admin/:id/status",             isAdmin, requireAdminScope("partners"), validateObjectId(), adminUpdateStatus);
router.patch("/admin/:id/crm",               isAdmin, requireAdminScope("partners"), validateObjectId(), adminUpdateCRM);

export default router;
