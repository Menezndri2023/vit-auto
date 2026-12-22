import express from "express";
import { avecDoubleValidation } from "../services/doubleValidation.js";
import User from "../models/User.js";
import { monActivation } from "../controllers/directionController.js";
import rateLimit from "../utils/limiteDebit.js"; // plafond ×N si relayé par Vercel
import * as u from "../controllers/usersController.js";
import { authenticate, authorizeAdmin, requireAdminScope, requireAnyAdminScope, requireGeneralAdmin } from "../middleware/auth.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import { validate } from "../middleware/validate.js";
import { requestEmailChangeSchema, deactivateAccountSchema } from "../validators/auth.validators.js";
import { makeRateLimitStore } from "../utils/rateLimitStore.js";
import { auditerRefus } from "../middleware/auditLog.js";

const router = express.Router();

// Même limiteur que les actions sensibles d'auth (mot de passe requis à chaque appel)
const strictLimiter = rateLimit({
  store: makeRateLimitStore("users"),
  windowMs: 60 * 60 * 1000, max: 5,
  message: { message: "Trop de tentatives. Réessayez dans 1 heure." },
  standardHeaders: true, legacyHeaders: false,
});

// ── Utilisateur connecté ───────────────────────────────────────────────────
router.get("/me",              authenticate, u.getMyProfile);
router.get("/me/validation",   authenticate, u.getMaValidation);
router.get("/me/a-traiter",    authenticate, u.getMesDemandesATraiter); // lot D2 : demandes en attente de réponse
router.get("/me/activation",   authenticate, monActivation);   // inscrit → vérifié → activé (services/activationPartenaire.js)
router.post("/me/consentements", authenticate, u.accepterConsentements);
router.patch("/me",            authenticate, u.updateMyProfile);
router.post("/me/identity",    authenticate, u.submitIdentity);
router.post("/me/email-change", strictLimiter, authenticate, validate(requestEmailChangeSchema), u.requestEmailChange);
router.post("/me/deactivate",   strictLimiter, authenticate, validate(deactivateAccountSchema), u.deactivateMyAccount);
// Blocage d'un utilisateur (exigence App Store 1.2, à côté du signalement).
// Déclaré AVANT les routes admin "/:id" : "/me/blocked" ne doit pas être lu
// comme un identifiant.
router.get("/me/blocked",       authenticate, u.getBlockedUsers);
router.post("/:id/block",       authenticate, validateObjectId(), u.blockUser);
router.delete("/:id/block",     authenticate, validateObjectId(), u.unblockUser);

// ── Profil partenaire public (page PartnerProfile.jsx) ─────────────────────
router.get("/:id/public",      validateObjectId(), u.getPublicProfile);

// ── Admin ─────────────────────────────────────────────────────────────────
// Permissions assignées (2026-09) : la gestion des comptes relève du scope
// "users", les pièces d'identité du scope "kyc", et tout ce qui touche aux
// comptes ADMIN eux-mêmes est réservé à l'administrateur général.
router.get("/",                authenticate, authorizeAdmin, requireAdminScope("users"), u.getUsers);
router.get("/stats",           authenticate, authorizeAdmin, u.getAdminStats);
router.get("/pending-identity",authenticate, authorizeAdmin, requireAdminScope("kyc"), u.getPendingIdentities);
// Bug réel corrigé (audit sécurité) : aucune vérification de scope — un admin
// scopé uniquement "support"/"moderation" pouvait lister tous les comptes
// admin (emails, scopes). requireAdminScope("super_admin") reproduit
// exactement la garde déjà appliquée manuellement ailleurs dans ce contrôleur
// (adminScope=[] = accès complet, comportement historique inchangé).
router.get("/admin/accounts",  authenticate, authorizeAdmin, requireGeneralAdmin, u.getAdminAccounts);
router.patch("/admin/:id/scope", auditerRefus("user.scope_change", "User"), authenticate, authorizeAdmin, requireGeneralAdmin, validateObjectId(), avecDoubleValidation("admin.direction", u.updateAdminScope, {
  condition: async (req) => {
    const scope = req.body?.scope;
    if (!Array.isArray(scope)) return false; // le contrôleur répondra 400
    const devientDirection = scope.length === 0 || scope.includes("super_admin");
    if (!devientDirection) return false;
    const c = await User.findById(req.params.id).select("role adminScope").lean();
    if (!c || c.role !== "admin") return false;
    const s = c.adminScope || [];
    return !(s.length === 0 || s.includes("super_admin"));
  },
  cible: (req) => `admin:${req.params.id}`,
  resume: async (req) => `Donner l'accès Direction (complet) à ${await nomDe(req.params.id)}`,
}));
router.get("/:id",             authenticate, authorizeAdmin, requireAdminScope("users"), validateObjectId(), u.getUser);
router.get("/:id/trust-overview", authenticate, authorizeAdmin, requireAdminScope("users"), validateObjectId(), u.getUserTrustOverview);
// Dossier partenaire unique : ouvert depuis Comptes, KYC, Vérification,
// Chauffeurs, Exportateurs… — tout poste qui traite des partenaires. Les
// pièces sont filtrées selon le poste (services/dossierPartenaire.js).
router.get("/:id/dossier", authenticate, authorizeAdmin, requireAnyAdminScope("users", "kyc", "partners", "catalogue", "import_export"), validateObjectId(), u.getDossierPartenaire);
router.patch("/:id/role",      auditerRefus("user.role_change", "User"), authenticate, authorizeAdmin, requireAdminScope("users"), validateObjectId(), avecDoubleValidation("admin.direction", u.updateUserRole, {
  // Promu admin = administrateur Direction par défaut (adminScope vide).
  condition: async (req) => {
    if (req.body?.role !== "admin") return false;
    const c = await User.findById(req.params.id).select("role").lean();
    return !!c && c.role !== "admin";
  },
  cible: (req) => `admin:${req.params.id}`,
  resume: async (req) => `Nommer administrateur Direction : ${await nomDe(req.params.id)}`,
}));
router.patch("/:id/phone",     authenticate, authorizeAdmin, requireAdminScope("users"), validateObjectId(), u.adminUpdatePhone);
router.patch("/:id/toggle",    authenticate, authorizeAdmin, requireAdminScope("users"), validateObjectId(), u.toggleUserActive);
// Autorise un partenaire à publier avant sa certification, pour une durée
// limitée (days: 0 pour révoquer). N'accorde aucun badge public.
router.patch("/:id/provisional-publishing", authenticate, authorizeAdmin, requireAdminScope("users"), validateObjectId(), u.setProvisionalPublishing);
router.patch("/:id/verify-identity", authenticate, authorizeAdmin, requireAdminScope("kyc"), validateObjectId(), u.adminVerifyIdentity);
// Double validation (gouvernance 2026-11-30) : supprimer un compte, ou faire
// d'un compte un administrateur Direction (accès complet), exige l'accord d'un
// second administrateur Direction.
const nomDe = async (id) => {
  const c = await User.findById(id).select("firstName lastName email role").lean();
  return c ? `${[c.firstName, c.lastName].filter(Boolean).join(" ") || "(sans nom)"} <${c.email || "sans e-mail"}> (${c.role})` : `compte ${id}`;
};
router.delete("/:id",          authenticate, authorizeAdmin, requireAdminScope("users"), validateObjectId(), avecDoubleValidation("compte.suppression", u.deleteUser, {
  resume: async (req) => `Supprimer le compte ${await nomDe(req.params.id)}`,
}));

export default router;
