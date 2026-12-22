import bcrypt from "bcryptjs";
import { arrondirLocal, DEVISE_PAR_DEFAUT } from "../utils/montantLocal.js";
import crypto from "crypto";
import logger from "../utils/logger.js";
import { dispatch } from "../queue/index.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import IETransaction from "../models/IETransaction.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Notification from "../models/Notification.js";
import { sendEmail, identityRejectedTemplate } from "../config/email.js";
import { identiteComplete, FILTRE_IDENTITE_EN_ATTENTE } from "../utils/statutIdentite.js";
import { logAction } from "../middleware/auditLog.js";
import { uploadBase64Images, FOLDERS } from "../config/imagekit.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { deposerPiece } from "../utils/deposerPiece.js";
import { encryptField } from "../utils/fieldEncryption.js";
import { isValidCountryCode } from "../utils/countries.js";
import { ADMIN_SCOPES, ADMIN_POSTES, posteDe, isGeneralAdmin, dateObligation2FA, obligation2FAActive } from "../constants/adminScopes.js";
import PartnerVerification from "../models/PartnerVerification.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import PartnerShowroom from "../models/PartnerShowroom.js";
import Review from "../models/Review.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import AlerteRecherche from "../models/AlerteRecherche.js";
import { reevaluerPartenaire } from "../services/validationPartenaire.js";

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Commandes TERMINÉES de tous les services, chacune dans sa devise :
// réservations (location, chauffeur, loisirs, pièces, leasing…) terminées,
// ventes conclues par demande d'essai, transactions import-export complètes.
// Date = fin de la commande (vente : soldAt ; sinon dernière mise à jour).
export async function volumesTermines() {
  const sources = [
    [Booking, { status: "completed" }, { $ifNull: ["$transaction.finalAmount", "$montantTotal"] }, "$devise", "$updatedAt"],
    [SalesLead, { status: "SOLD", "sale.finalPrice": { $gt: 0 } }, "$sale.finalPrice", "$sale.currency", { $ifNull: ["$sale.soldAt", "$updatedAt"] }],
    [IETransaction, { status: "completed" }, "$finalOffer.totalAmount", "$finalOffer.currency", "$updatedAt"],
  ];
  const lots = await Promise.all(sources.map(([Modele, filtre, montant, devise, date]) => Modele.aggregate([
    { $match: filtre },
    { $project: { _id: 0, montant: { $ifNull: [montant, 0] }, devise: { $toUpper: { $ifNull: [devise, "USD"] } }, date } },
  ])));
  return lots.flat().filter((t) => t.montant > 0).map((t) => ({ ...t, date: new Date(t.date) }));
}

// ── Liste de tous les utilisateurs (admin) ────────────────────────────────
export const getUsers = async (req, res) => {
  try {
    const { role, page = 1, limit = 20, search } = req.query;
    // Plafond relevé (bug réel trouvé en audit) : AdminPanel.jsx charge tout
    // l'onglet Comptes en un seul appel puis "pagine" côté client sur ces
    // résultats déjà tronqués — au-delà de 200 comptes, les plus anciens
    // devenaient invisibles sans aucun indice de troncature. Voir
    // loadMoreUsers (AdminPanel.jsx) pour le "Charger plus" côté front.
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 1000);
    const filter = {};
    if (role) filter.role = role;
    if (search) {
      const s = escapeRegex(String(search).slice(0, 100));
      // Bug réel trouvé en audit : le téléphone n'était jamais cherché — un
      // admin recherchant un partenaire par le numéro qu'il lui a communiqué
      // (plutôt que son nom/email exact) ne trouvait jamais le compte, même
      // existant. Recherche brute (substring) en plus de la comparaison
      // normalisée ci-dessous, qui tolère les formats de saisie différents
      // (+212612345678 / 0612345678 / 06 12 34 56 78 — voir authController.js
      // phoneDigits, même correctif pour la connexion par téléphone).
      filter.$or = [
        { firstName: new RegExp(s, "i") },
        { lastName:  new RegExp(s, "i") },
        { email:     new RegExp(s, "i") },
        { phone:     new RegExp(s, "i") },
      ];
    }

    // Exclut les photos KYC en base64 (identity/driverLicenseOcr) de la LISTE — ces champs
    // peuvent peser plusieurs Mo par utilisateur et ne servent qu'à la vue détail d'un
    // utilisateur précis (getUser), jamais à un listing de jusqu'à 200 lignes.
    // Exclusion explicite des champs sensibles ici : le transform toJSON du schéma
    // User (voir models/User.js) ne s'applique qu'aux documents Mongoose, pas aux
    // objets bruts retournés par .lean() — confirmé en simulation (refreshTokens
    // fuitait sur cette route précise malgré le transform).
    const [users, total] = await Promise.all([
      User.find(filter)
        // `business.logo`, `kycOcrData` et les textes OCR bruts sont eux aussi
        // exclus : comme les photos ci-dessus, ce sont des champs volumineux
        // (logo en base64, OCR intégral) qu'aucune colonne de la liste
        // n'affiche — ils ne servent qu'à la vue détail d'un compte précis.
        // Sur plusieurs centaines de comptes, ils pesaient plusieurs Mo dans
        // une réponse retransmise à chaque ouverture de l'onglet.
        .select("-password -identity.frontImage -identity.backImage -identity.selfie -driverLicenseOcr.frontImage -driverLicenseOcr.backImage -driverLicenseOcr.rawOcrText -driver.rawOcrText -kycOcrData -business.logo -refreshTokens -twoFactor.secret -twoFactor.backupCodes -phoneOtp -passwordResetToken -emailVerificationToken")
        .sort({ createdAt: -1 })
        .skip((Math.max(Number(page), 1) - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
      User.countDocuments(filter),
    ]);

    res.json({ users, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getUsers:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Profil partenaire public (aucune authentification requise) ────────────
// Champ whitelist strict : jamais l'email ni le téléphone — aucun contact
// direct partenaire n'est plus jamais exposé publiquement (audit 2026-08) ;
// `country` permet au frontend de résoudre le numéro de service client
// centralisé à appeler à la place (voir customerServiceContact.js).
export const getPublicProfile = async (req, res) => {
  try {
    // Sélection au niveau champ ET sous-champ : `business`/`defaultLocation` sont
    // des sous-documents complets (rccm, taxId, logo, adresse, lat/lng précis) —
    // les inclure entiers exposait ces données à tout visiteur anonyme sans
    // qu'aucun usage frontend ne les consomme. Fuite PII trouvée en audit (2026-07).
    const user = await User.findById(req.params.id)
      // Le site web du partenaire n'est JAMAIS public (décision de
      // l'exploitant, 2026-09-14) : il servirait de contact direct hors
      // plateforme. Il reste visible de l'admin.
      .select("firstName lastName country profilePhoto business.companyName business.logo business.description partnerType partnerActivity defaultLocation.city isFounder certificationBadge role isActive validationPartenaire.entrepriseVerifiee")
      .lean();
    if (!user || !user.isActive || !["partenaire", "admin"].includes(user.role)) {
      return res.status(404).json({ message: "Partenaire introuvable." });
    }

    // Note globale du partenaire — agrégée sur TOUTES ses annonces (véhicules
    // ET chauffeurs), pas seulement une annonce précise. Review.noteMoyenne
    // n'existe qu'au niveau d'un véhicule/chauffeur individuel (voir Review.js
    // recalcTargetStats) ; aucune moyenne au niveau partenaire n'existait avant.
    const [vehicleIds, driverIds] = await Promise.all([
      Vehicle.find({ owner: user._id }).limit(0).select("_id").lean(),
      Driver.find({ owner: user._id }).limit(0).select("_id").lean(),
    ]);
    // + les avis sur l'agence elle-même (targetType "partner"), y compris ceux
    // de clients servis hors du site et invités par le loueur (2026-12-06).
    const targets = [
      { targetType: "partner", targetId: user._id },
      ...vehicleIds.map((v) => ({ targetType: "vehicle", targetId: v._id })),
      ...driverIds.map((d) => ({ targetType: "driver", targetId: d._id })),
    ];
    let rating = { average: 0, count: 0 };
    {
      const agg = await Review.aggregate([
        { $match: { visible: true, $or: targets } },
        { $group: { _id: null, avg: { $avg: "$note" }, count: { $sum: 1 } } },
      ]);
      if (agg.length) rating = { average: Math.round(agg[0].avg * 10) / 10, count: agg[0].count };
    }

    // Badge « Entreprise vérifiée » (21/12/2026) : le booléen seul.
    const { isActive: _isActive, role: _role, validationPartenaire, ...publicFields } = user;
    res.json({ ...publicFields, entrepriseVerifiee: validationPartenaire?.entrepriseVerifiee === true, rating });
  } catch (err) {
    logger.error("getPublicProfile:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Détail d'un utilisateur (admin) ───────────────────────────────────────
export const getUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select("-password");
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    res.json({ user });
  } catch (err) {
    logger.error("getUser:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Vue de confiance unifiée (admin) — ajoutée 2026-07-16 ─────────────────
// VIT AUTO a accumulé 6 systèmes de confiance/vérification distincts au fil
// des sessions (sellerType, certificationBadge/PartnerCertification,
// PartnerVerification, Founding Partner/PartnerOnboarding, ImporterPartnerProfile,
// PartnerShowroom.trustScore), sans jamais les fusionner ni les relier
// clairement — un admin devait ouvrir 5 onglets différents pour comprendre le
// niveau de confiance réel d'un partenaire. Cet endpoint ne fusionne AUCUNE
// donnée (risque jugé disproportionné) : il se contente d'agréger en lecture
// seule ce qui existe déjà, pour un seul affichage consolidé côté admin.
export const getUserTrustOverview = async (req, res) => {
  try {
    const userId = req.params.id;
    const [user, verification, certification, onboarding, importerProfile, showroom, businesses, onboardings, drivers] = await Promise.all([
      User.findById(userId).select("sellerType certificationBadge kycStatus kycBadge isFounder role identity.frontImage identity.selfie").lean(),
      PartnerVerification.findOne({ userId }).select("status trustScore trustLevel").lean(),
      PartnerCertification.findOne({ userId }).select("overallStatus certificationBadge").lean(),
      PartnerOnboarding.findOne({ userId }).select("isFoundingPartner legalEntityType status commissions.lockedAt").lean(),
      ImporterPartnerProfile.findOne({ userId }).select("status badgeLevel").lean(),
      PartnerShowroom.findOne({ partnerId: userId }).select("trustScore.overall isPublished").lean(),
      // ── Ajouts : détail par entité + présence de documents (drill-through) ──
      // Le Founding Partner Program est désormais PAR ENTITÉ (voir
      // PartnerOnboarding.businessId) : un même utilisateur peut avoir plusieurs
      // entités, chacune avec son propre dossier. `foundingPartner` ci-dessus
      // reste tel quel (rétrocompatibilité) ; `entities` donne le détail complet.
      PartnerBusiness.find({ owner: userId }).select("companyName country ville isDefault").sort({ createdAt: 1 }).lean(),
      PartnerOnboarding.find({ userId }).populate("businessId", "companyName country ville").select("businessId status referenceNumber isFoundingPartner").lean(),
      Driver.find({ owner: userId }).select("firstName lastName status cv").lean(),
    ]);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });

    const entities = businesses.map((b) => ({
      business: { id: b._id, companyName: b.companyName, country: b.country, ville: b.ville, isDefault: b.isDefault },
      onboarding: onboardings.find((o) => String(o.businessId?._id) === String(b._id)) || null,
    }));
    // Dossiers orphelins (businessId non résolu par le populate — ne devrait
    // plus arriver après migration, gardé par prudence pour ne jamais en
    // perdre un silencieusement dans la vue admin).
    for (const o of onboardings) {
      if (!o.businessId) entities.push({ business: null, onboarding: o });
    }

    res.json({
      overview: {
        sellerType:          user.sellerType || null,
        kyc:                 { status: user.kycStatus || null, badge: user.kycBadge || null },
        certificationBadge:  user.certificationBadge || null, // badge synchronisé sur User (source: PartnerCertification)
        partnerVerification: verification ? { status: verification.status, trustScore: verification.trustScore, trustLevel: verification.trustLevel } : null,
        partnerCertification: certification ? { status: certification.overallStatus, badge: certification.certificationBadge } : null,
        foundingPartner:     onboarding ? { isFoundingPartner: onboarding.isFoundingPartner, legalEntityType: onboarding.legalEntityType, status: onboarding.status, lockedAt: onboarding.commissions?.lockedAt } : null,
        importerProfile:     importerProfile ? { status: importerProfile.status, badgeLevel: importerProfile.badgeLevel } : null,
        showroom:            showroom ? { trustScore: showroom.trustScore?.overall ?? null, isPublished: showroom.isPublished } : null,
        entities,
        documents: {
          identityFront:   !!user.identity?.frontImage,
          kycSelfie:       !!user.identity?.selfie,
          driverProfiles:  drivers.map((d) => ({ id: d._id, name: `${d.firstName} ${d.lastName}`.trim(), status: d.status, hasCv: !!d.cv })),
        },
      },
    });
  } catch (err) {
    logger.error("getUserTrustOverview:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Dossier partenaire unique (admin, lecture seule) — 13/12/2026 ────────
// Identité, validation, toutes les pièces quelle que soit leur source,
// annonces et activité : voir services/dossierPartenaire.js.
export const getDossierPartenaire = async (req, res) => {
  try {
    const { construireDossierPartenaire } = await import("../services/dossierPartenaire.js");
    const dossier = await construireDossierPartenaire(req.params.id, req.user);
    if (!dossier) return res.status(404).json({ message: "Compte introuvable." });
    res.json({ dossier });
  } catch (err) {
    logger.error("getDossierPartenaire:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Mettre à jour le rôle d'un utilisateur (admin) ───────────────────────
export const updateUserRole = async (req, res) => {
  try {
    const { role } = req.body;
    if (!["client", "partenaire", "admin"].includes(role)) {
      return res.status(400).json({ message: "Rôle invalide." });
    }
    const previousRole = await User.findById(req.params.id).select("role").lean();
    // Créer un admin (ou démettre un admin existant) : réservé à
    // l'ADMINISTRATEUR GÉNÉRAL, sinon cette route contournait entièrement la
    // protection déjà en place sur /admin/:id/scope.
    if ((role === "admin" || previousRole?.role === "admin") && !isGeneralAdmin(req.user)) {
      return res.status(403).json({ message: "Seul l'administrateur général peut créer ou modifier un compte admin." });
    }
    // Un compte promu admin devient ADMINISTRATEUR GÉNÉRAL : ses identifiants
    // de connexion lui suffisent, aucune permission à lui attribuer ensuite.
    // Le restreindre à des domaines est une décision explicite, prise après
    // coup depuis « Rôles & Permissions ». La remise à zéro évite aussi qu'un
    // compte anciennement restreint (rétrogradé puis repromu) reprenne ses
    // anciennes limitations sans qu'on l'ait décidé.
    const update = { role };
    if (role === "admin" && previousRole?.role !== "admin") update.adminScope = [];
    if (role !== "admin") update.adminScope = [];

    const user = await User.findByIdAndUpdate(req.params.id, update, { returnDocument: "after" }).select("-password");
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    // Journal d'audit global (changement de rôle — action sensible)
    await logAction(req, "user.role_change", "User", req.params.id, {
      before: { role: previousRole?.role ?? null },
      after:  { role },
    });
    res.json({ user });
  } catch (err) {
    logger.error("updateUserRole:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/users/:id/phone — un admin corrige/renseigne le numéro d'un
// compte (bug réel trouvé en audit : aucun formulaire n'exposait ce champ en
// écriture côté admin — le numéro n'était éditable que par l'utilisateur
// lui-même via /me, voir updateMyProfile — un partenaire inscrit par email
// sans jamais renseigner de téléphone, ou avec un numéro faux/périmé,
// n'avait aucun moyen d'être corrigé par le support). Même garde-fous que
// updateMyProfile : phoneVerified retombe à false si la valeur change (un
// numéro modifié par un tiers ne doit jamais hériter du statut "vérifié" d'un
// ancien OTP), et un doublon (index unique sparse) répond 409, pas 500.
export const adminUpdatePhone = async (req, res) => {
  try {
    const { phone } = req.body;
    const target = await User.findById(req.params.id).select("phone email");
    if (!target) return res.status(404).json({ message: "Utilisateur introuvable." });

    const next = phone == null ? null : String(phone).trim();
    if (!next && !target.email) {
      return res.status(400).json({ message: "Ce compte n'a pas d'email — impossible de retirer son seul moyen de connexion." });
    }

    const changed = (target.phone || null) !== (next || null);
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { phone: next || null, ...(changed ? { phoneVerified: false } : {}) } },
      { returnDocument: "after", runValidators: true }
    ).select("-password");

    await logAction(req, "user.phone_change", "User", req.params.id, {
      before: { phone: target.phone || null }, after: { phone: next || null },
    });
    res.json({ user });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Ce numéro de téléphone est déjà utilisé par un autre compte." });
    }
    logger.error("adminUpdatePhone:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Rôles & Permissions — comptes admin et leurs permissions fines ────────
// (voir middleware/auth.js requireAdminScope). adminScope=[] = accès complet
// (comportement historique, avant l'ajout de ce champ) — n'affiche donc pas
// "aucune permission" pour un admin non encore scopé, mais "Accès complet".
export const getAdminAccounts = async (req, res) => {
  try {
    const admins = await User.find({ role: "admin" })
      .select("firstName lastName email adminScope isActive createdAt lastLogin adminDerniereActivite twoFactor.enabled")
      .sort({ createdAt: 1 })
      .lean();
    // Poste déduit des domaines (constants/adminScopes.js ADMIN_POSTES) et
    // état de la double authentification, pour l'écran Rôles & Permissions.
    res.json({
      admins: admins.map((a) => ({
        ...a,
        poste: posteDe(a.adminScope || []),
        deuxFacteurs: !!a.twoFactor?.enabled,
        twoFactor: undefined,
      })),
      postes: ADMIN_POSTES,
      obligation2FA: { des: dateObligation2FA(), active: obligation2FAActive() },
    });
  } catch (err) {
    logger.error("getAdminAccounts:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/users/admin/:id/scope ──────────────────────────────────────
export const updateAdminScope = async (req, res) => {
  try {
    // Liste importée depuis la source unique de vérité (constants/adminScopes.js)
    // plutôt que recopiée ici : cette copie locale n'avait PAS été mise à jour
    // lors de l'ajout des domaines users/bookings/catalogue/partners — les
    // attribuer renvoyait « Permissions invalides », rendant les nouveaux
    // domaines inattribuables.
    const VALID_SCOPES = ADMIN_SCOPES;
    const { scope } = req.body;
    if (!Array.isArray(scope) || scope.some((s) => !VALID_SCOPES.includes(s))) {
      return res.status(400).json({ message: "Permissions invalides." });
    }
    // Inclut email/phone même si non modifiés ici : le hook pre("validate") du
    // modèle ("au moins un email ou téléphone") s'exécute sur target.save() plus
    // bas et rejetait systématiquement cette sauvegarde quand ces champs
    // n'étaient pas chargés (undefined sur le document ≠ absent en base) — bug
    // réel qui cassait cette route à 100% avant ce correctif.
    const target = await User.findById(req.params.id).select("role adminScope email phone");
    if (!target) return res.status(404).json({ message: "Utilisateur introuvable." });
    if (target.role !== "admin") return res.status(400).json({ message: "Ce compte n'est pas un compte admin." });

    // Seul un ADMINISTRATEUR GÉNÉRAL peut restreindre un autre admin — sinon
    // un admin "finance" pourrait s'auto-attribuer l'accès complet.
    if (!isGeneralAdmin(req.user)) {
      return res.status(403).json({ message: "Seul l'administrateur général peut modifier les permissions." });
    }

    const before = target.adminScope || [];
    // Filet de sécurité final (voir aussi la confirmation côté AdminPanel.jsx,
    // toggleAdminScope) : sans ce garde, restreindre le DERNIER administrateur
    // général rendait la plateforme impossible à administrer — plus personne
    // n'aurait pu rendre l'accès complet à quiconque.
    // Accès complet = adminScope VIDE (défaut : être admin suffit) OU contenant
    // explicitement "super_admin" — les deux sont équivalents.
    const wasFullAccess   = before.length === 0 || before.includes("super_admin");
    const willBeFullAccess = scope.length === 0 || scope.includes("super_admin");
    if (wasFullAccess && !willBeFullAccess) {
      // isActive:true est indispensable ici (bug réel trouvé en audit) — sans
      // lui, un admin à accès complet mais DÉSACTIVÉ compte quand même comme
      // un filet de sécurité valide, ce qui permet de retirer l'accès complet
      // au dernier admin réellement actif et donc de verrouiller la plateforme.
      const otherFullAccess = await User.countDocuments({
        role: "admin",
        isActive: true,
        _id: { $ne: target._id },
        $or: [{ adminScope: { $size: 0 } }, { adminScope: "super_admin" }],
      });
      if (otherFullAccess === 0) {
        return res.status(400).json({ message: "Impossible : au moins un administrateur général actif doit exister sur la plateforme." });
      }
    }

    target.adminScope = scope;
    await target.save();

    await logAction(req, "user.admin_scope_change", "User", req.params.id, { before, after: scope });

    res.json({ success: true, adminScope: target.adminScope });
  } catch (err) {
    logger.error("updateAdminScope:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Désactiver / réactiver un compte (admin) ──────────────────────────────
export const toggleUserActive = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    // Même protection que deleteUser ci-dessous : sans elle, un admin à accès
    // restreint (ex: scope "moderation") pouvait désactiver le compte d'un
    // super admin, neutralisant sa propre chaîne de contrôle.
    if (user.role === "admin") {
      if (!isGeneralAdmin(req.user)) {
        return res.status(403).json({ message: "Seul l'administrateur général peut activer/désactiver un compte admin." });
      }
    }
    const wasActive = user.isActive;
    user.isActive = !user.isActive;
    // Un admin réactivé repart avec une activité « maintenant » : sinon la
    // suspension pour inactivité (services/gouvernanceAdmin.js) le
    // désactiverait de nouveau au cycle suivant.
    if (user.isActive && user.role === "admin") user.adminDerniereActivite = new Date();
    await user.save();
    // Journal d'audit global (activation/désactivation de compte — action sensible)
    await logAction(req, user.isActive ? "user.activate" : "user.deactivate", "User", req.params.id, {
      before: { isActive: wasActive },
      after:  { isActive: user.isActive },
    });
    res.json({ user: { id: user._id, isActive: user.isActive } });
  } catch (err) {
    logger.error("toggleUserActive:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Autorisation provisoire de publier (admin) ────────────────────────────
// Ouvre la publication à un partenaire professionnel pas encore certifié, pour
// une durée limitée. Sans cette route, la seule façon de débloquer un tel
// partenaire était de lui poser `certificationBadge: "verifie"` — c'est-à-dire
// d'AFFICHER un badge « Partenaire Vérifié » que rien ne fonde, sur toutes ses
// annonces et devant tous les clients.
//
// Ici, aucun badge : seulement le droit de publier.
//
// Trois formes, et l'absence d'échéance en est une à part entière :
//   { days: 90 }      → autorisé, fermeture automatique dans 90 jours
//   { indefinite: true } → autorisé jusqu'à retrait explicite
//   { days: 0 }       → révoqué immédiatement
//
// « Jusqu'à retrait explicite » n'est pas un oubli déguisé : le retrait devient
// une décision tracée, au lieu d'arriver un matin par expiration silencieuse.
const MAX_JOURS_PROVISOIRE = 365;

export const setProvisionalPublishing = async (req, res) => {
  try {
    const { days, indefinite, reason } = req.body;
    const sansEcheance = indefinite === true;
    const jours = Number(days);

    if (!sansEcheance && (!Number.isFinite(jours) || jours < 0 || jours > MAX_JOURS_PROVISOIRE)) {
      return res.status(400).json({
        message: `Indiquez « days » entre 0 (révoquer) et ${MAX_JOURS_PROVISOIRE}, ou « indefinite: true » pour une autorisation sans échéance.`,
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    if (user.role !== "partenaire") {
      return res.status(400).json({ message: "Cette autorisation ne concerne que les partenaires." });
    }

    const avant = user.provisionalPublishing?.toObject?.() || null;
    const accorde = sansEcheance || jours > 0;

    user.provisionalPublishing.granted   = accorde;
    user.provisionalPublishing.until     = accorde && !sansEcheance ? new Date(Date.now() + jours * 86400000) : null;
    user.provisionalPublishing.grantedAt = accorde ? new Date() : null;
    user.provisionalPublishing.grantedBy = accorde ? req.user._id : null;
    user.provisionalPublishing.reason    = accorde ? (String(reason || "").trim() || null) : null;
    await user.save();

    // Action sensible : elle contourne une vérification. Elle doit laisser une
    // trace nominative, au même titre qu'une activation de compte — et d'autant
    // plus lorsqu'elle est accordée sans échéance.
    await logAction(req, accorde ? "user.provisional_publishing.grant" : "user.provisional_publishing.revoke", "User", req.params.id, {
      before: avant,
      after:  user.provisionalPublishing.toObject(),
    });

    res.json({ user: { id: user._id, provisionalPublishing: user.provisionalPublishing } });
  } catch (err) {
    logger.error("setProvisionalPublishing:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Supprimer un utilisateur (admin) ──────────────────────────────────────
export const deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    if (user.role === "admin") return res.status(403).json({ message: "Impossible de supprimer un admin." });
    await User.findByIdAndDelete(req.params.id);

    // Bug réel corrigé (audit) : la suppression ne touchait QUE le compte
    // User lui-même — ses annonces véhicule/profils chauffeur restaient
    // visibles dans le catalogue public avec un `owner` pointant vers un
    // compte qui n'existe plus ("annonces fantômes"), et l'email/téléphone
    // du compte supprimé redevenait bien libre pour une réinscription (voir
    // tests/reRegisterAfterDelete.test.js) mais laissait ces données
    // orphelines traîner indéfiniment. Nettoyage réel demandé — supprimées
    // pour de bon, SAUF celles ayant déjà au moins une réservation
    // (Booking.vehicle/driver) : Booking ne stocke aucune copie des détails
    // du véhicule/chauffeur (juste une référence), donc les supprimer
    // casserait l'historique de réservation d'un AUTRE utilisateur (le
    // client qui a réservé) — dans ce seul cas, on archive à la place
    // (retiré du catalogue public, jamais supprimé).
    const [ownedVehicles, ownedDrivers] = await Promise.all([
      Vehicle.find({ owner: req.params.id }).limit(0).select("_id").lean(),
      Driver.find({ owner: req.params.id }).limit(0).select("_id").lean(),
    ]);
    const vehicleIds = ownedVehicles.map((v) => v._id);
    const driverIds  = ownedDrivers.map((d) => d._id);

    const [vehiclesWithBookings, driversWithBookings] = await Promise.all([
      vehicleIds.length ? Booking.distinct("vehicle", { vehicle: { $in: vehicleIds } }) : [],
      driverIds.length  ? Booking.distinct("driver",  { driver:  { $in: driverIds } })  : [],
    ]);
    const bookedVehicleIds = new Set(vehiclesWithBookings.map(String));
    const bookedDriverIds  = new Set(driversWithBookings.map(String));

    const vehiclesToDelete  = vehicleIds.filter((id) => !bookedVehicleIds.has(String(id)));
    const vehiclesToArchive = vehicleIds.filter((id) => bookedVehicleIds.has(String(id)));
    const driversToDelete   = driverIds.filter((id) => !bookedDriverIds.has(String(id)));
    const driversToArchive  = driverIds.filter((id) => bookedDriverIds.has(String(id)));

    const [vehiclesDeleted, vehiclesArchived, driversDeleted, driversArchived] = await Promise.all([
      vehiclesToDelete.length  ? Vehicle.deleteMany({ _id: { $in: vehiclesToDelete } })  : Promise.resolve({ deletedCount: 0 }),
      vehiclesToArchive.length ? Vehicle.updateMany({ _id: { $in: vehiclesToArchive } }, { $set: { available: false, status: "archived" } }) : Promise.resolve({ modifiedCount: 0 }),
      driversToDelete.length   ? Driver.deleteMany({ _id: { $in: driversToDelete } })    : Promise.resolve({ deletedCount: 0 }),
      driversToArchive.length  ? Driver.updateMany({ _id: { $in: driversToArchive } }, { $set: { status: "archived" } }) : Promise.resolve({ modifiedCount: 0 }),
    ]);

    // Journal d'audit global (suppression de compte — action sensible et irréversible)
    await logAction(req, "user.delete", "User", req.params.id, {
      before: { email: user.email, role: user.role },
      cleanup: {
        vehiclesDeleted: vehiclesDeleted.deletedCount, vehiclesArchived: vehiclesArchived.modifiedCount,
        driversDeleted: driversDeleted.deletedCount, driversArchived: driversArchived.modifiedCount,
      },
    });
    res.json({ message: "Utilisateur supprimé." });
  } catch (err) {
    logger.error("deleteUser:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Tableau de bord statistiques admin (enrichi) ──────────────────────────
export const getAdminStats = async (req, res) => {
  try {
    const now   = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1); // 1er du mois courant

    const [
      totalClients,
      totalPartenaires,
      totalAdmins,
      blockedUsers,
      approvedVehicles,
      pendingVehicles,
      rejectedVehicles,
      totalDrivers,
      totalBookings,
      pendingBookings,
      confirmedBookings,
      completedBookings,
      cancelledBookings,
      newUsersThisMonth,
      newBookingsThisMonth,
    ] = await Promise.all([
      User.countDocuments({ role: "client" }),
      User.countDocuments({ role: "partenaire" }),
      User.countDocuments({ role: "admin" }),
      User.countDocuments({ isActive: false }),
      Vehicle.countDocuments({ status: "approved" }),
      Vehicle.countDocuments({ status: "pending" }),
      Vehicle.countDocuments({ status: "rejected" }),
      Driver.countDocuments({ status: "approved" }),
      Booking.countDocuments(),
      Booking.countDocuments({ status: "pending" }),
      Booking.countDocuments({ status: { $in: ["confirmed", "preparing", "ready", "in_progress"] } }),
      Booking.countDocuments({ status: "completed" }),
      Booking.countDocuments({ status: "cancelled" }),
      User.countDocuments({ createdAt: { $gte: start } }),
      Booking.countDocuments({ createdAt: { $gte: start } }),
    ]);

    // Revenus = volume des commandes TERMINÉES, tous services (décision de
    // l'exploitant, 19/12/2026) : les clients règlent le partenaire en direct,
    // le filtre « payé sur la plateforme » laissait ce chiffre à 0. Par devise,
    // jamais additionnées (zéro conversion).
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const termines = await volumesTermines();
    const parDeviseRev = new Map();
    const parMoisRev = new Map();
    for (const t of termines) {
      const e = parDeviseRev.get(t.devise) || { devise: t.devise, total: 0, thisMonth: 0, count: 0 };
      e.total += t.montant; e.count += 1;
      if (t.date >= start) e.thisMonth += t.montant;
      parDeviseRev.set(t.devise, e);
      if (t.date >= sixMonthsAgo) {
        const cle = `${t.date.getFullYear()}-${t.date.getMonth() + 1}-${t.devise}`;
        const m = parMoisRev.get(cle) || { _id: { year: t.date.getFullYear(), month: t.date.getMonth() + 1, devise: t.devise }, total: 0, count: 0 };
        m.total += t.montant; m.count += 1;
        parMoisRev.set(cle, m);
      }
    }
    const revenueAgg = [...parDeviseRev.values()].sort((x, y) => y.count - x.count || y.total - x.total);

    // Répartition par type de booking
    const bookingsByType = await Booking.aggregate([
      { $group: { _id: "$type", count: { $sum: 1 } } },
    ]);

    const revenueByMonth = [...parMoisRev.values()].sort((x, y) => x._id.year - y._id.year || x._id.month - y._id.month);
    // Devise principale : celle du plus grand nombre de commandes terminées.
    const deviseRev = revenueAgg[0]?.devise || DEVISE_PAR_DEFAUT;

    res.json({
      users: {
        total: totalClients + totalPartenaires + totalAdmins,
        clients: totalClients,
        partenaires: totalPartenaires,
        admins: totalAdmins,
        blocked: blockedUsers,
        newThisMonth: newUsersThisMonth,
      },
      vehicles: {
        approved: approvedVehicles,
        pending: pendingVehicles,
        rejected: rejectedVehicles,
        total: approvedVehicles + pendingVehicles + rejectedVehicles,
      },
      drivers: { total: totalDrivers },
      bookings: {
        total: totalBookings,
        pending: pendingBookings,
        confirmed: confirmedBookings,
        completed: completedBookings,
        cancelled: cancelledBookings,
        newThisMonth: newBookingsThisMonth,
        byType: bookingsByType,
      },
      revenue: {
        total: arrondirLocal(revenueAgg[0]?.total || 0, deviseRev),
        thisMonth: arrondirLocal(revenueAgg[0]?.thisMonth || 0, deviseRev),
        byMonth: revenueByMonth
          .filter((r) => r._id.devise === deviseRev)
          .map((r) => ({ ...r, _id: { year: r._id.year, month: r._id.month }, total: arrondirLocal(r.total, deviseRev) })),
        devise: deviseRev,
        parDevise: revenueAgg.map((r) => ({ devise: r.devise, total: arrondirLocal(r.total, r.devise), thisMonth: arrondirLocal(r.thisMonth, r.devise), count: r.count })),
      },
    });
  } catch (err) {
    logger.error("getAdminStats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Soumettre sa pièce d'identité (utilisateur connecté) ─────────────────
export const submitIdentity = async (req, res) => {
  try {
    const { type, number, expiryDate, frontImage, backImage, selfie } = req.body;

    if (!type || !number) {
      return res.status(400).json({ message: "Type et numéro de pièce requis." });
    }
    const allowed = ["cni", "passport", "permis", "carte_sejour"];
    if (!allowed.includes(type)) {
      return res.status(400).json({ message: "Type de pièce invalide." });
    }
    // Validation basique du numéro (non vide, longueur raisonnable)
    if (number.trim().length < 4) {
      return res.status(400).json({ message: "Numéro de pièce trop court." });
    }

    for (const [label, img] of [["recto", frontImage], ["verso", backImage], ["selfie", selfie]]) {
      const check = validateImageDataUri(img, 6 * 1024 * 1024);
      if (!check.ok) return res.status(400).json({ message: `Photo (${label}) : ${check.message}` });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });

    // Photos déposées sur ImageKit PRIVÉ, URL chiffrée en base — même circuit
    // que kycController (utils/deposerPiece.js). Avant le 2026-10-05, ce chemin
    // écrivait les photos brutes dans le document User : au-delà de 16 Mo
    // (trois photos de téléphone), l'enregistrement échouait en 500.
    // Une photo non renvoyée CONSERVE la précédente : mettre à jour le numéro
    // ou une seule face n'efface plus les autres justificatifs.
    const prec = user.identity || {};
    const [recto, verso, autoportrait] = await Promise.all([
      frontImage ? deposerPiece(frontImage, FOLDERS.kyc, `profil_${user._id}_recto`) : null,
      backImage  ? deposerPiece(backImage,  FOLDERS.kyc, `profil_${user._id}_verso`) : null,
      selfie     ? deposerPiece(selfie,     FOLDERS.kyc, `profil_${user._id}_selfie`) : null,
    ]);
    const identite = {
      type,
      number:      number.trim(),
      expiryDate:  expiryDate ? new Date(expiryDate) : null,
      frontImage:  recto        ? encryptField(recto)        : (prec.frontImage || null),
      backImage:   verso        ? encryptField(verso)        : (prec.backImage  || null),
      selfie:      autoportrait ? encryptField(autoportrait) : (prec.selfie     || null),
    };
    // 14/12/2026 : sans selfie ni photo de la pièce, rien n'est à vérifier —
    // le numéro est conservé, le statut reste « non fournie ».
    const complete = identiteComplete(identite);
    user.identity = { ...identite, status: complete ? "pending" : "not_submitted", submittedAt: complete ? new Date() : (prec.submittedAt || null) };
    await user.save();
    if (!complete) {
      return res.json({ message: "Numéro enregistré. Ajoutez une photo de votre pièce et un selfie pour la faire vérifier.", status: "not_submitted" });
    }

    // Notifier l'admin — bug réel corrigé (audit) : Notification.insertMany
    // ne pousse jamais l'événement socket temps réel (même trou déjà comblé
    // pour vehicle/driver/KYC/showroom/Import-Export) — basculé sur
    // notifyAdmins() (email + in-app + socket, un seul mécanisme partout).
    notifyAdmins(
      "dossier_admin",
      "📋 Nouvelle pièce d'identité soumise",
      `${user.firstName} ${user.lastName} a soumis sa pièce d'identité.`,
      "/admin?tab=kyc",
    ).catch((e) => logger.error("notifyAdmins submitIdentity (non bloquant) :", e.message));

    res.json({ message: "Pièce d'identité soumise. En attente de vérification.", status: "pending" });
  } catch (err) {
    logger.error("submitIdentity:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Vérifier / rejeter une identité (admin) ───────────────────────────────
export const adminVerifyIdentity = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    if (!["verified", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Statut invalide (verified | rejected)." });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    // 19/12/2026 : la file « Pièces d'identité » liste les dossiers qui ont des
    // PHOTOS (FILTRE_IDENTITE_EN_ATTENTE) ; la décision exigeait un NUMÉRO.
    // Un dossier photos + selfie sans numéro saisi s'affichait donc avec ses
    // pièces mais « Valider » répondait « Aucune pièce soumise ». Même règle
    // des deux côtés : on décide dès qu'il y a des photos (ou un numéro, pour
    // pouvoir refuser un ancien dossier numéro seul).
    if (!identiteComplete(user.identity) && !user.identity?.number) {
      return res.status(400).json({ message: "Aucune pièce soumise pour cet utilisateur." });
    }
    if (status === "verified" && !identiteComplete(user.identity)) {
      return res.status(400).json({ message: "Impossible de valider : la photo de la pièce et le selfie sont nécessaires." });
    }

    const previousStatus = user.identity.status;
    user.identity.status = status;
    // Une seule identité, un seul verdict (19/12/2026) : cette décision
    // laissait le dossier KYC « à revoir » et ne relançait pas le contrôle du
    // dossier partenaire (publication automatique des fiches chauffeur…).
    if (status === "verified") {
      user.identity.verifiedAt  = new Date();
      user.documentsVerified    = true;
      user.kycStatus            = "VERIFIE";
      user.kycRejectionReason   = null;
    } else {
      user.identity.rejectionReason = rejectionReason || null;
      user.documentsVerified        = false;
      user.kycStatus                = "REFUSE";
      user.kycRejectionReason       = rejectionReason || "Pièce d'identité refusée par l'administrateur.";
    }
    await user.save();
    reevaluerPartenaire(user._id);

    // Journal d'audit global (décision de vérification d'identité — action sensible)
    await logAction(req, `identity.${status}`, "User", req.params.id, {
      before: { identityStatus: previousStatus },
      after:  { identityStatus: status, rejectionReason: status === "rejected" ? (rejectionReason || null) : null },
    });

    // Notifier l'utilisateur
    const identityNotifType  = status === "verified" ? "listing_approved" : "listing_rejected";
    const identityNotifTitre = status === "verified" ? "✅ Identité vérifiée" : "❌ Identité refusée";
    const identityNotifMsg   = status === "verified"
      ? "Votre pièce d'identité a été vérifiée avec succès."
      : `Votre pièce a été refusée. ${rejectionReason || ""}`;
    const identityNotifDoc = await Notification.create({
      user:    user._id,
      type:    identityNotifType,
      titre:   identityNotifTitre,
      message: identityNotifMsg,
      lien: "/profile",
    });

    // Émission temps réel — même correctif que kycController.js (voie de
    // vérification d'identité principale) : sans ça la décision admin n'est
    // visible côté client qu'au prochain polling de notifications.
    if (global._io) {
      global._io.to(`user_${user._id}`).emit("notification_new", {
        _id: identityNotifDoc._id, type: identityNotifType, titre: identityNotifTitre,
        message: identityNotifMsg, lien: "/profile", lu: false, createdAt: identityNotifDoc.createdAt,
      });
    }

    if (status === "rejected") {
      sendEmail({
        to:       user.email,
        subject:  "VIT AUTO — Vérification d'identité refusée",
        html:     identityRejectedTemplate(user.firstName, rejectionReason),
        template: "identity_rejected",
        userId:   user._id,
      }).catch((e) => logger.error("sendEmail identityRejected:", { error: e.message }));
    }

    res.json({ message: `Identité ${status === "verified" ? "vérifiée" : "refusée"}.`, user: { id: user._id, identityStatus: user.identity.status } });
  } catch (err) {
    logger.error("adminVerifyIdentity:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Liste des identités en attente (admin) ────────────────────────────────
export const getPendingIdentities = async (req, res) => {
  try {
    // `.select("-password")` renvoyait TOUT le reste, dont les pièces
    // d'identité en base64 : mesuré en production le 2026-09-11, deux dossiers
    // en attente pesaient 12,6 Mo et 8,6 Mo, soit 20,8 Mo dans une seule
    // réponse. L'appel mettait 90 s puis échouait en 500, et l'onglet
    // Paiements restait sur « Chargement impossible ».
    // La liste ne porte plus que ce qu'elle affiche ; le panneau charge les
    // images d'un dossier précis via GET /api/kyc/admin/:userId, qui les sert
    // déjà déchiffrées (voir kycController.getKycDetail).
    // Seulement les dossiers où une pièce a réellement été jointe (14/12/2026).
    const users = await User.find(FILTRE_IDENTITE_EN_ATTENTE)
      .select("firstName lastName email phone role country identity.type identity.number identity.status identity.submittedAt identity.expiryDate")
      .sort({ "identity.submittedAt": 1 })
      .lean();
    res.json({ users });
  } catch (err) {
    logger.error("getPendingIdentities:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Mettre à jour son propre profil (utilisateur connecté) ───────────────
export const updateMyProfile = async (req, res) => {
  try {
    const allowed = ["firstName", "lastName", "phone", "address", "country",
                     "notif_emailReminders", "notif_smsReminders",
                     "notif_promotionalEmails", "notif_bookingConfirmations",
                     "licenseNumber", "licenseExpiry", "profilePhoto",
                     "autoAcceptTrustedClients"];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    if (updates.country) {
      updates.country = String(updates.country).toUpperCase();
      if (!(await isValidCountryCode(updates.country))) {
        return res.status(400).json({ message: "Pays invalide." });
      }
    }

    if (updates.profilePhoto) {
      // Depuis la migration des photos vers ImageKit (2026-09-11), la photo
      // en base est une URL — que le formulaire de profil renvoie telle
      // quelle à chaque sauvegarde. La valider comme data URI refusait TOUTE
      // modification de profil aux comptes migrés (« Format d'image
      // invalide »). Une valeur qui n'est pas une nouvelle image est ignorée.
      if (!String(updates.profilePhoto).startsWith("data:")) {
        delete updates.profilePhoto;
      } else {
        const check = validateImageDataUri(updates.profilePhoto, 4 * 1024 * 1024);
        if (!check.ok) return res.status(400).json({ message: check.message });
        // Hébergée sur ImageKit, jamais stockée en base64 dans le document
        // (le poids de `users` faisait tomber la vitrine, voir la migration).
        [updates.profilePhoto] = await uploadBase64Images([updates.profilePhoto], FOLDERS.avatars);
      }
    }

    // Présentation publique du partenaire (voir getPublicProfile) — champs
    // imbriqués écrits un à un pour ne jamais écraser rccm/taxId/address.
    if (["partenaire", "admin"].includes(req.user.role)) {
      const b = req.body.business;
      if (b && typeof b === "object") {
        const texte = (v, max) => (v === null || v === undefined ? null : String(v).trim().slice(0, max) || null);
        if (b.companyName !== undefined) updates["business.companyName"] = texte(b.companyName, 120);
        if (b.description !== undefined) updates["business.description"] = texte(b.description, 1500);
        if (b.website !== undefined) {
          const site = texte(b.website, 300);
          if (site && !/^https?:\/\/[^\s<>"']+$/i.test(site)) {
            return res.status(400).json({ message: "Site web invalide : une adresse http(s) est attendue." });
          }
          updates["business.website"] = site;
        }
        if (b.logo !== undefined) {
          if (!b.logo) {
            updates["business.logo"] = null;
          } else if (String(b.logo).startsWith("data:")) {
            const check = validateImageDataUri(b.logo, 2 * 1024 * 1024);
            if (!check.ok) return res.status(400).json({ message: check.message });
            [updates["business.logo"]] = await uploadBase64Images([b.logo], FOLDERS.partners);
          }
          // URL déjà hébergée renvoyée telle quelle par le formulaire : rien à faire.
        }
      }
      const city = req.body.defaultLocation?.city;
      if (city !== undefined) updates["defaultLocation.city"] = city === null ? null : String(city).trim().slice(0, 80) || null;
    }

    // Changer de numéro ici doit repasser par une vérification OTP (send/verify-phone-otp) :
    // sans ce reset, le nouveau numéro héritait du statut "vérifié" de l'ancien,
    // permettant de renseigner n'importe quel numéro tout en gardant phoneVerified=true
    // et donc de contourner le blocage login/KYC sur téléphone non vérifié.
    if (updates.phone !== undefined && updates.phone !== req.user.phone) {
      updates.phoneVerified = false;
    }
    // Un compte inscrit par téléphone (pas d'email) ne doit pas pouvoir se retrouver
    // sans aucun moyen de connexion en vidant son seul numéro (findByIdAndUpdate ne
    // déclenche pas le hook pre("validate") du schéma — vérifié explicitement ici).
    if (!req.user.email && (updates.phone === "" || updates.phone === null)) {
      return res.status(400).json({ message: "Vous devez conserver un email ou un numéro de téléphone sur votre compte." });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    ).select("-password -emailVerificationToken");
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    res.json({ user });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Ce numéro de téléphone est déjà utilisé par un autre compte." });
    }
    logger.error("updateMyProfile:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

const APP_URL = () => process.env.APP_URL || "https://vit-auto.com";
const EMAIL_CHANGE_TTL = 24 * 60 * 60 * 1000; // 24h — même durée que la vérification à l'inscription

// ── Demander un changement d'adresse e-mail (connecté) ────────────────────
// N'écrit jamais directement `user.email` — l'ancienne adresse reste active
// tant que la nouvelle n'est pas confirmée via le lien envoyé (voir
// authController.confirmEmailChange). Corrige un bug réel : le champ email
// du formulaire Profil était éditable côté UI mais absent de la liste
// blanche `allowed` d'updateMyProfile ci-dessus — toute modification était
// donc silencieusement ignorée par le serveur.
export const requestEmailChange = async (req, res) => {
  try {
    const { newEmail, currentPassword } = req.body;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });

    const isValid = await bcrypt.compare(currentPassword, user.password);
    if (!isValid) {
      // Même correctif que changePassword (authController.js) : un compte
      // Google a un mot de passe aléatoire jamais connu de l'utilisateur.
      if (["google", "apple"].includes(user.authProvider)) {
        return res.status(401).json({
          message: `Ce compte a été créé via ${user.authProvider === "apple" ? "Apple" : "Google"} et n'a pas de mot de passe classique. Utilisez « Mot de passe oublié » sur la page de connexion pour en définir un, puis réessayez.`,
          code: "GOOGLE_ACCOUNT_NO_PASSWORD",
        });
      }
      return res.status(401).json({ message: "Mot de passe incorrect." });
    }

    if (newEmail === user.email) {
      return res.status(400).json({ message: "Cette adresse est déjà la vôtre." });
    }
    // Vérifie à la fois les emails déjà actifs ET les changements déjà en
    // attente d'un autre compte — sans ce second contrôle, deux utilisateurs
    // pourraient réclamer simultanément la même nouvelle adresse.
    const taken = await User.findOne({
      _id: { $ne: user._id },
      $or: [{ email: newEmail }, { pendingEmail: newEmail }],
    });
    if (taken) return res.status(409).json({ message: "Cette adresse e-mail est déjà utilisée." });

    const token = crypto.randomBytes(32).toString("hex");
    user.pendingEmail        = newEmail;
    user.pendingEmailToken   = token;
    user.pendingEmailExpires = new Date(Date.now() + EMAIL_CHANGE_TTL);
    await user.save();

    const confirmUrl = `${APP_URL()}/confirm-email-change?token=${token}`;
    await dispatch.emailChangeConfirmation(newEmail, user._id.toString(), confirmUrl, user.firstName, newEmail).catch(nonBloquant("usersController"));

    res.json({ message: "Un e-mail de confirmation a été envoyé à votre nouvelle adresse.", pendingEmail: newEmail });
  } catch (err) {
    logger.error("requestEmailChange:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Auto-désactivation du compte (connecté) ───────────────────────────────
// Désactivation réversible (contacter le support pour réactiver), pas une
// suppression définitive — l'effacement RGPD/suppression dure des données
// (réservations, factures, documents KYC liés) nécessite un arbitrage
// produit/légal séparé, volontairement hors scope ici.
// ── Bloquer / débloquer un utilisateur ───────────────────────────────────────
// Symétrique du signalement : le signalement remonte à la modération, le
// blocage agit tout de suite pour la personne. Un admin ne se bloque pas (il
// est le support), et l'on ne se bloque pas soi-même.
export const blockUser = async (req, res) => {
  try {
    const cibleId = req.params.id;
    if (cibleId === req.user._id.toString()) return res.status(400).json({ message: "Vous ne pouvez pas vous bloquer vous-même." });
    const cible = await User.findById(cibleId).select("role").lean();
    if (!cible) return res.status(404).json({ message: "Utilisateur introuvable." });
    if (cible.role === "admin") return res.status(400).json({ message: "Le service client VIT AUTO ne peut pas être bloqué." });
    await User.updateOne({ _id: req.user._id }, { $addToSet: { blockedUsers: cible._id } });
    res.json({ blocked: true, userId: cibleId });
  } catch (err) {
    logger.error("blockUser:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const unblockUser = async (req, res) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $pull: { blockedUsers: req.params.id } });
    res.json({ blocked: false, userId: req.params.id });
  } catch (err) {
    logger.error("unblockUser:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const getBlockedUsers = async (req, res) => {
  try {
    const me = await User.findById(req.user._id).select("blockedUsers").populate("blockedUsers", "firstName lastName role profilePhoto").lean();
    res.json({ blocked: me?.blockedUsers || [] });
  } catch (err) {
    logger.error("getBlockedUsers:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const deactivateMyAccount = async (req, res) => {
  try {
    const { password } = req.body;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      // Même correctif que changePassword (authController.js) : un compte
      // Google a un mot de passe aléatoire jamais connu de l'utilisateur.
      if (["google", "apple"].includes(user.authProvider)) {
        return res.status(401).json({
          message: `Ce compte a été créé via ${user.authProvider === "apple" ? "Apple" : "Google"} et n'a pas de mot de passe classique. Utilisez « Mot de passe oublié » sur la page de connexion pour en définir un, puis réessayez.`,
          code: "GOOGLE_ACCOUNT_NO_PASSWORD",
        });
      }
      return res.status(401).json({ message: "Mot de passe incorrect." });
    }

    // SUPPRESSION RÉELLE, pas une désactivation. App Store 5.1.1 (v) : une app
    // qui crée des comptes doit permettre de les supprimer, et « désactiver ou
    // suspendre temporairement » est explicitement insuffisant — c'était
    // pourtant tout ce que faisait cette route (isActive:false, « réversible
    // via le support »). Deux cas :
    //  - aucune réservation ni commande ne cite ce compte : suppression pure,
    //    avec le même nettoyage des annonces que la suppression par un admin ;
    //  - sinon : les réservations, factures et litiges des AUTRES parties
    //    doivent rester lisibles (obligations contractuelles et comptables),
    //    donc le document reste mais toute donnée personnelle est effacée
    //    (identité, pièces, photo, téléphone, adresse, e-mail remplacé) et le
    //    compte est définitivement inutilisable. L'e-mail et le téléphone sont
    //    libérés : la personne peut se réinscrire.
    const aDesReservations = await Booking.exists({ client: user._id });
    const [vehicules, chauffeurs] = await Promise.all([
      Vehicle.find({ owner: user._id }).select("_id").lean(),
      Driver.find({ owner: user._id }).select("_id").lean(),
    ]);
    const idsV = vehicules.map((v) => v._id), idsD = chauffeurs.map((d) => d._id);
    const [vReserves, dReserves] = await Promise.all([
      idsV.length ? Booking.distinct("vehicle", { vehicle: { $in: idsV } }) : [],
      idsD.length ? Booking.distinct("driver",  { driver:  { $in: idsD } })  : [],
    ]);
    const vReservesSet = new Set(vReserves.map(String)), dReservesSet = new Set(dReserves.map(String));
    await Promise.all([
      Vehicle.deleteMany({ _id: { $in: idsV.filter((id) => !vReservesSet.has(String(id))) } }),
      Vehicle.updateMany({ _id: { $in: idsV.filter((id) => vReservesSet.has(String(id))) } }, { $set: { available: false, status: "archived" } }),
      Driver.deleteMany({ _id: { $in: idsD.filter((id) => !dReservesSet.has(String(id))) } }),
      Driver.updateMany({ _id: { $in: idsD.filter((id) => dReservesSet.has(String(id))) } }, { $set: { status: "archived" } }),
    ]);

    // Autres annonces du compte (loisirs, pièces, export) : retirées de la
    // vente — archivées, jamais supprimées, des commandes peuvent les citer.
    const [Activity, SparePart, ImportExportListing] = await Promise.all([
      import("../models/Activity.js"), import("../models/SparePart.js"), import("../models/ImportExportListing.js"),
    ]).then((m) => m.map((x) => x.default));
    await Promise.all([
      Activity.updateMany({ owner: user._id, status: { $ne: "archived" } }, { $set: { status: "archived" } }),
      SparePart.updateMany({ owner: user._id, status: { $ne: "archived" } }, { $set: { status: "archived" } }),
      ImportExportListing.updateMany({ partner: user._id, status: { $nin: ["archived", "sold"] } }, { $set: { status: "archived" } }),
    ]);

    // Alertes de recherche : supprimées avec le compte (aucun e-mail ne doit
    // plus partir vers une adresse effacée).
    await AlerteRecherche.deleteMany({ user: user._id });

    const mode = aDesReservations || vReserves.length || dReserves.length ? "anonymise" : "supprime";
    if (mode === "supprime") {
      await User.deleteOne({ _id: user._id });
    } else {
      Object.assign(user, {
        firstName: "Compte", lastName: "supprimé",
        email: `supprime-${user._id}@anonyme.vit-auto.com`, phone: null, googleId: null, appleId: null,
        profilePhoto: null, address: null, birthDate: null,
        identity: { type: null, number: null, frontImage: null, backImage: null, selfie: null, status: "not_submitted" },
        kycStatus: "EN_ATTENTE", kycOcrData: null, kycFaceMatchScore: null, kycScore: 0, kycDocumentHash: null,
        driverLicenseOcr: null, blockedUsers: [],
        isActive: false, deletedAt: new Date(),
        refreshTokens: [], tokenVersion: (user.tokenVersion || 0) + 1,
        password: await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10),
      });
      await user.save({ validateBeforeSave: false });
    }

    await logAction(req, "user.self_delete", "User", user._id, {
      before: { email: req.user.email, role: user.role },
      after:  { mode },
    });

    res.json({ message: "Votre compte a été supprimé définitivement." });
  } catch (err) {
    logger.error("deactivateMyAccount:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Profil complet de l'utilisateur connecté ──────────────────────────────
export const getMyProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password -emailVerificationToken");
    if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
    res.json({ user });
  } catch (err) {
    logger.error("getMyProfile:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/users/me/validation ────────────────────────────────────────────
// Validation du partenaire (2026-10-09) : les pièces exigées pour SON métier
// et SON entité, celles qui manquent, et où les déposer. Le tableau de bord
// l'affiche à la place des anciens bandeaux « KYC » / « certification ».
export const getMaValidation = async (req, res) => {
  try {
    if (req.user.role !== "partenaire") return res.json({ validation: null });
    const { evaluerPartenaire, vueValidation } = await import("../services/validationPartenaire.js");
    res.json({ validation: vueValidation(await evaluerPartenaire(req.user._id)) });
  } catch (err) {
    logger.error("getMaValidation:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/users/me/a-traiter ─────────────────────────────────────────────
// Lot D2 (22/12/2026) : toutes les demandes qui attendent la réponse du
// partenaire (réservations, essais, import-export, embauches, logistique),
// les plus pressées d'abord. Lecture seule — services/demandesATraiter.js.
export const getMesDemandesATraiter = async (req, res) => {
  try {
    if (req.user.role !== "partenaire") return res.json({ demandes: [] });
    const { demandesATraiter } = await import("../services/demandesATraiter.js");
    res.json({ demandes: await demandesATraiter(req.user._id) });
  } catch (err) {
    logger.error("getMesDemandesATraiter:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/users/me/consentements ───────────────────────────────────────
// Compte créé avant le 2026-10-10 (ou par Google depuis la connexion) : la
// fenêtre de consentement du site enregistre ici les deux accords exprès.
export const accepterConsentements = async (req, res) => {
  try {
    const { consentementComplet, enregistrementConsentement } = await import("../constants/consentement.js");
    if (!consentementComplet(req.body?.consentements)) {
      return res.status(400).json({ code: "CONSENTEMENT_REQUIS", message: "Les deux accords sont nécessaires pour utiliser VIT AUTO." });
    }
    await User.updateOne({ _id: req.user._id }, { $set: { consentements: enregistrementConsentement(req) } });
    res.json({ ok: true, consentementAJour: true });
  } catch (err) {
    logger.error("accepterConsentements:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
