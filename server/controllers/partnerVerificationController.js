import logger from "../utils/logger.js";
import PartnerVerification, { CRITERIA_WEIGHTS } from "../models/PartnerVerification.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { logAction } from "../middleware/auditLog.js";
import { decryptField } from "../utils/fieldEncryption.js";
import { unpublishPartnerListings } from "../utils/partnerListings.js";
import { combinePaginated } from "../utils/paginateWithOrphans.js";
import { nonBloquant, signalerNonBloquant } from "../utils/nonBloquant.js";
import { validateDocumentDataUri } from "../utils/imageValidation.js";
import { deposerPiece } from "../utils/deposerPiece.js";
import { FOLDERS } from "../config/imagekit.js";
import { normaliserNumeros, numerosManquants, analyserPdf, lancerVerificationRegistre } from "../services/verificationRegistre.js";

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const CRITERIA_LIST = Object.keys(CRITERIA_WEIGHTS);

// ── Audit helper ──────────────────────────────────────────────────────────────
async function addAudit(docId, action, criterion, performedBy, note) {
  await PartnerVerification.findByIdAndUpdate(docId, {
    $push: { auditLog: { action, criterion: criterion || null, performedBy: performedBy || null, note: note || "", timestamp: new Date() } },
  }).catch(nonBloquant("partnerVerificationController"));
}

// ── Notifications regroupées du dossier (2026-10-06) ─────────────────────────
// Valider un dossier, c'est souvent 4 à 6 actions en quelques minutes (pièce
// ajoutée, critères cochés un à un, statut) : chacune créait sa notification,
// donc son e-mail — un partenaire en a reçu six d'affilée. Les actions d'une
// même fenêtre alimentent désormais UNE notification (mise à jour en place,
// sans nouvel e-mail) et UN e-mail récapitulatif, envoyé à la fin de la
// fenêtre avec le contenu final.
export const FENETRE_REGROUPEMENT_MS = 5 * 60 * 1000;
const TITRE_DOSSIER = "Votre dossier partenaire avance";
const LIBELLES_CRITERES = {
  businessLicense:   "licence commerciale / registre de commerce",
  websiteVerified:   "site web",
  addressVerified:   "adresse",
  repIdentified:     "représentant identifié",
  exportCapacity:    "capacité d'export",
  documentsReceived: "documents reçus",
  verificationDone:  "vérification terminée",
};

async function envoyerEmailRecapitulatif(notificationId) {
  const n = await Notification.findById(notificationId).lean();
  if (!n) return;
  const destinataire = await User.findById(n.user).select("email firstName notif_emailReminders").lean();
  if (!destinataire?.email || destinataire.notif_emailReminders === false) return;
  const { enqueue } = await import("../queue/index.js");
  const { QUEUE_NAMES } = await import("../queue/definitions.js");
  await enqueue(QUEUE_NAMES.EMAIL, "generic_notification_email", {
    type: "generic_notification", to: destinataire.email, userId: String(n.user),
    data: { firstName: destinataire.firstName, titre: n.titre, message: n.message, lien: n.lien },
  });
}

export async function notifierDossier(userId, ligne, lien = "/vendor/dashboard") {
  try {
    const depuis = new Date(Date.now() - FENETRE_REGROUPEMENT_MS);
    const ouverte = await Notification.findOne({ user: userId, titre: TITRE_DOSSIER, lu: false, createdAt: { $gte: depuis } }).lean();
    if (ouverte) {
      const message = `${ouverte.message}\n• ${ligne}`;
      // updateOne (pas save) : le hook post("save") enverrait un e-mail.
      await Notification.updateOne({ _id: ouverte._id }, { $set: { message } });
      if (global._io) global._io.to(`user_${userId}`).emit("notification_updated", { _id: ouverte._id, message });
      return;
    }
    const notif = await Notification.create({ user: userId, titre: TITRE_DOSSIER, message: `• ${ligne}`, type: "system", lien, skipEmail: true });
    if (global._io) {
      global._io.to(`user_${userId}`).emit("notification_new", {
        _id: notif._id, type: "system", titre: TITRE_DOSSIER, message: notif.message, lien, lu: false, createdAt: notif.createdAt,
      });
    }
    // Un seul e-mail, à la fin de la fenêtre, avec toutes les lignes.
    const minuterie = setTimeout(() => {
      envoyerEmailRecapitulatif(notif._id).catch((e) => signalerNonBloquant("partnerVerificationController", e));
    }, FENETRE_REGROUPEMENT_MS + 5000);
    minuterie.unref?.();
  } catch (err) { signalerNonBloquant("partnerVerificationController", err); }
}

// ── GET /api/partner-verification/admin/list ──────────────────────────────────
export const adminList = async (req, res) => {
  try {
    const { status, companyType, search, registre, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (status)      filter.status = status;
    // File « registre à contrôler » (lot C2, 22/12/2026).
    if (registre === "a_controler") filter["registre.verification.statut"] = "a_controler";
    if (companyType) filter.companyType = companyType;
    if (search) {
      const safe = escapeRegex(String(search).slice(0, 100));
      filter.$or = [
        { companyName: { $regex: safe, $options: "i" } },
        { email:       { $regex: safe, $options: "i" } },
        { country:     { $regex: safe, $options: "i" } },
      ];
    }

    // Comptes partenaire SANS AUCUN dossier de vérification — invisibles
    // autrement dans cette liste (bug réel corrigé, audit — même famille que
    // adminList Founding Partner/Certification déjà corrigés). PartnerVerification
    // n'est créé que via adminCreate (bouton manuel) ou la cascade Founding
    // Partner — aucune auto-création côté partenaire ici, contrairement à la
    // certification. Fusionné uniquement en l'absence de filtre — voir
    // combinePaginated pour la pagination correcte à travers les deux sources
    // (bug réel trouvé en audit : les orphelins n'étaient jamais paginés et se
    // répétaient identiques sur chaque page).
    const includeOrphans = !status && !companyType && !search && !registre;
    let existingUserIds = null;

    const primaryTotal = await PartnerVerification.countDocuments(filter);
    let orphanTotal = 0;
    if (includeOrphans) {
      existingUserIds = await PartnerVerification.distinct("userId");
      orphanTotal = await User.countDocuments({ role: "partenaire", _id: { $nin: existingUserIds } });
    }

    const { items: allDocs, total: allTotal } = await combinePaginated({
      page, limit, primaryTotal, orphanTotal,
      fetchPrimaryPage: (skip, lim) => PartnerVerification.find(filter)
        // Référentiel unique (23/12/2026) : le statut du partenaire se lit sur
        // le compte ; plus de tri ni de filtre par score ou niveau de confiance.
        .populate("userId", "firstName lastName email phone profilePhoto role isFounder validationPartenaire.statut validationPartenaire.entrepriseVerifiee")
        .populate("assignedTo", "firstName lastName")
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(lim)
        .lean(),
      fetchOrphanPage: includeOrphans ? async (skip, lim) => {
        const orphanUsers = await User.find({ role: "partenaire", _id: { $nin: existingUserIds } })
          .select("firstName lastName email phone profilePhoto role createdAt isFounder validationPartenaire.statut validationPartenaire.entrepriseVerifiee")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(lim)
          .lean();
        return orphanUsers.map((u) => ({
          _id:        u._id,
          noDossier:  true,
          userId:     u,
          status:     "not_started",
          companyName: `${u.firstName || ""} ${u.lastName || ""}`.trim() || "Partenaire VIT AUTO",
          createdAt:  u.createdAt,
          updatedAt:  u.createdAt,
        }));
      } : undefined,
    });

    res.json({ verifications: allDocs, total: allTotal, page: Number(page), limit: Number(limit) });
  } catch (err) {
    logger.error("partnerVerif adminList:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-verification/admin/stats ─────────────────────────────────
export const adminStats = async (req, res) => {
  try {
    const [total, byStatus, byType, registresAControler] = await Promise.all([
      PartnerVerification.countDocuments(),
      PartnerVerification.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      PartnerVerification.aggregate([{ $group: { _id: "$companyType", count: { $sum: 1 } } }]),
      // Même règle que « Mon poste » (services/monPoste.js) : un dossier fermé
      // (compte supprimé, refusé) ne compte plus.
      PartnerVerification.countDocuments({ "registre.verification.statut": "a_controler", status: { $nin: ["suspendu", "rejete"] } }),
    ]);

    res.json({
      total,
      byStatus:   Object.fromEntries(byStatus.map((x) => [x._id, x.count])),
      byType:     Object.fromEntries(byType.map((x)   => [x._id, x.count])),
      registresAControler, // lot C2 : file « registre à contrôler »
    });
  } catch (err) {
    logger.error("partnerVerif adminStats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-verification/admin/:userId ───────────────────────────────
export const adminDetail = async (req, res) => {
  try {
    let doc = await PartnerVerification.findOne({ userId: req.params.userId })
      .populate("userId", "firstName lastName email phone profilePhoto role isFounder validationPartenaire.statut validationPartenaire.entrepriseVerifiee createdAt")
      .populate("certificationId")
      .populate("assignedTo", "firstName lastName email")
      .populate("auditLog.performedBy", "firstName lastName")
      .lean();

    if (!doc) {
      const user = await User.findById(req.params.userId)
        .select("-password -refreshTokens -phoneOtp -phoneOtpExpires -twoFactor.secret -passwordResetToken -emailVerificationToken")
        .lean();
      if (!user) return res.status(404).json({ message: "Utilisateur introuvable." });
      return res.json({ verification: null, user });
    }

    // Enrichissement en LECTURE SEULE (jamais persisté) : les dossiers créés avant
    // que la cascade Founding Partner ne recopie les documents (voir
    // partnerOnboardingController.cascadeFoundingPartnerApproval) restent vides ici
    // même si les vraies pièces existent dans l'onboarding/KYC du partenaire — on
    // les complète à l'affichage pour ne pas dépendre d'une re-signature.
    if (!doc.documents?.businessLicenseDoc || !doc.documents?.rccmDoc || !doc.documents?.taxIdDoc || !doc.documents?.repIdDoc) {
      const [onboarding, identityUser] = await Promise.all([
        PartnerOnboarding.findOne({ userId: req.params.userId }).select("legalDocs platformMedia companyInfo businessVerification").lean(),
        User.findById(req.params.userId).select("identity.frontImage").lean(),
      ]);
      if (onboarding || identityUser) {
        doc.documents = doc.documents || {};
        doc.documents.businessLicenseDoc = doc.documents.businessLicenseDoc || onboarding?.legalDocs?.businessLicense || onboarding?.legalDocs?.businessRegistration || null;
        doc.documents.rccmDoc            = doc.documents.rccmDoc            || onboarding?.legalDocs?.businessRegistration || null;
        doc.documents.taxIdDoc           = doc.documents.taxIdDoc           || onboarding?.legalDocs?.taxCertificate || null;
        doc.documents.otherDoc           = doc.documents.otherDoc           || onboarding?.legalDocs?.exportLicense || onboarding?.legalDocs?.proofOfAddress || null;
        doc.documents.repIdDoc           = doc.documents.repIdDoc           || decryptField(identityUser?.identity?.frontImage) || null;
        doc.logoUrl     = doc.logoUrl     || onboarding?.platformMedia?.logo || null;
        doc.website     = doc.website     || onboarding?.companyInfo?.website || "";
        doc.email       = doc.email       || onboarding?.companyInfo?.email || "";
        doc.phone       = doc.phone       || onboarding?.companyInfo?.phone || "";
        doc.description = doc.description || onboarding?.businessVerification?.companyPresentation || "";
      }
    }

    res.json({ verification: doc });
  } catch (err) {
    logger.error("partnerVerif adminDetail:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-verification/admin ──────────────────────────────────────
export const adminCreate = async (req, res) => {
  try {
    const { userId, companyName, companyType, country, city, website, phone, email, description, exportCountries, importCountries, vehicleCategories, portsUsed, annualVolume, yearsExperience, paymentMethods, adminNote, internalRating, assignedTo } = req.body;

    if (!userId || !companyName) return res.status(400).json({ message: "userId et companyName requis." });

    const exists = await PartnerVerification.findOne({ userId });
    if (exists) return res.status(409).json({ message: "Un dossier existe déjà pour ce partenaire.", id: exists._id });

    // Lier la certification si elle existe
    const cert = await PartnerCertification.findOne({ userId }).lean();

    const doc = await PartnerVerification.create({
      userId, companyName, companyType, country, city, website, phone, email, description,
      certificationId: cert?._id || null,
      exportCountries: exportCountries || [],
      importCountries: importCountries || [],
      vehicleCategories: vehicleCategories || [],
      portsUsed: portsUsed || [],
      annualVolume: annualVolume || "",
      yearsExperience: yearsExperience || 0,
      paymentMethods: paymentMethods || [],
      adminNote: adminNote || "",
      internalRating: internalRating || 0,
      assignedTo: assignedTo || null,
    });

    await addAudit(doc._id, "DOSSIER_CREE", null, req.user.id, `Dossier créé par admin`);
    await notifierDossier(userId, "Votre dossier de vérification partenaire a été ouvert par l'équipe VIT AUTO.");

    res.status(201).json({ success: true, verification: doc });
  } catch (err) {
    logger.error("partnerVerif adminCreate:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-verification/admin/:userId/info ────────────────────────
export const adminUpdateInfo = async (req, res) => {
  try {
    // "status" RETIRÉ de cette liste : il court-circuitait adminUpdateStatus et
    // donc la dépublication des annonces (unpublishPartnerListings), l'audit, le
    // journal d'action et la notification au partenaire. Un {"status":"suspendu"}
    // envoyé ici suspendait le dossier EN LAISSANT les annonces publiées.
    // Le changement de statut passe exclusivement par PATCH .../status.
    const allowed = ["companyName","companyType","country","city","website","phone","email","description","exportCountries","importCountries","vehicleCategories","portsUsed","annualVolume","yearsExperience","paymentMethods","adminNote","internalRating","assignedTo","documents"];
    const update = {};
    for (const key of allowed) {
      if (key in req.body) update[key] = req.body[key];
    }

    const doc = await PartnerVerification.findOneAndUpdate(
      { userId: req.params.userId },
      { $set: update },
      { returnDocument: "after", runValidators: true }
    ).lean();

    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    await addAudit(doc._id, "INFO_MISE_A_JOUR", null, req.user.id, "Informations générales mises à jour");
    res.json({ success: true, verification: doc });
  } catch (err) {
    logger.error("partnerVerif adminUpdateInfo:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-verification/admin/:userId/criterion ──────────────────
export const adminToggleCriterion = async (req, res) => {
  try {
    const { criterion, verified, note, docUrl } = req.body;

    if (!CRITERIA_LIST.includes(criterion)) {
      return res.status(400).json({ message: `Critère invalide. Valeurs : ${CRITERIA_LIST.join(", ")}` });
    }

    const doc = await PartnerVerification.findOne({ userId: req.params.userId });
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    doc.criteria[criterion] = {
      verified: Boolean(verified),
      verifiedAt: verified ? new Date() : null,
      verifiedBy: verified ? req.user.id : null,
      note:       note    ?? doc.criteria[criterion]?.note ?? "",
      docUrl:     docUrl  ?? doc.criteria[criterion]?.docUrl ?? null,
    };
    // Registre vérifié automatiquement (lot C2) : la décision de l'équipe
    // prime. Retirer le badge le retire pour de bon — la machine ne le
    // réattribuera plus à ce compte.
    if (criterion === "businessLicense" && doc.registre?.verification?.statut) {
      doc.registre.verification.statut = verified ? "valide_admin" : "refuse";
      doc.registre.verification.motif = verified ? null : (note || "Badge retiré par l'équipe VIT AUTO.");
      if (!verified) doc.registre.verification.revoqueParAdmin = true;
    }

    await doc.save(); // déclenche le recalcul pre-save

    const actionLabel = verified ? "CRITERE_VALIDE" : "CRITERE_RETIRE";
    await addAudit(doc._id, actionLabel, criterion, req.user.id, note || "");

    // Notifier si tout est vérifié
    if (doc.trustScore === 100) {
      await notifierDossier(doc.userId, "Félicitations : tous vos critères de vérification sont validés.");
    } else if (verified) {
      await notifierDossier(doc.userId, `Critère validé : ${LIBELLES_CRITERES[criterion] || criterion}.`);
    }

    // Référentiel unique (23/12/2026) : ni score ni niveau de confiance renvoyés.
    const { trustScore: _s, trustLevel: _l, ...verification } = doc.toObject();
    res.json({ success: true, verification });
  } catch (err) {
    logger.error("partnerVerif adminToggleCriterion:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-verification/admin/:userId/status ─────────────────────
export const adminUpdateStatus = async (req, res) => {
  try {
    const { status, adminNote } = req.body;
    const VALID_STATUSES = ["en_cours", "en_attente", "verifie", "suspendu", "rejete"];
    if (!VALID_STATUSES.includes(status)) return res.status(400).json({ message: "Statut invalide." });

    const previous = await PartnerVerification.findOne({ userId: req.params.userId }).select("status").lean();
    const doc = await PartnerVerification.findOneAndUpdate(
      { userId: req.params.userId },
      { $set: { status, ...(adminNote !== undefined ? { adminNote } : {}) } },
      { returnDocument: "after" }
    );
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    // Un partenaire suspendu/rejeté ne doit plus avoir aucune annonce visible
    // en ligne — jusqu'ici seule la CRÉATION de nouvelles annonces était
    // bloquée, les annonces déjà approuvées restaient publiées indéfiniment.
    if (["suspendu", "rejete"].includes(status)) {
      await unpublishPartnerListings(doc.userId);
    }

    await addAudit(doc._id, "STATUT_CHANGE", null, req.user.id, `Statut → ${status}`);
    // Journal d'audit global (décision de vérification partenaire — action sensible)
    await logAction(req, "partner.verification_status_change", "PartnerVerification", doc._id, {
      before: { status: previous?.status ?? null },
      after:  { status },
    });

    const statusMessages = {
      verifie:   "Votre dossier partenaire a été vérifié et approuvé.",
      suspendu:  "Votre dossier partenaire a été temporairement suspendu.",
      rejete:    "Votre dossier partenaire a été rejeté. Contactez notre équipe pour plus d'informations.",
      en_cours:  "Votre dossier partenaire est en cours de traitement.",
      en_attente:"Votre dossier partenaire est en attente de documents complémentaires.",
    };
    if (statusMessages[status]) await notifierDossier(doc.userId, statusMessages[status]);

    res.json({ success: true, verification: doc });
  } catch (err) {
    logger.error("partnerVerif adminUpdateStatus:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-verification/admin/:userId/relance ──────────────────────
// Relance manuelle (bypass le cooldown de 7j du job automatique — voir
// utils/partnerReminders.js) : l'admin veut prévenir tout de suite.
export const adminRelance = async (req, res) => {
  try {
    // Pièces exigées selon le métier et l'entité du partenaire (règle du
    // 2026-10-09, services/validationPartenaire.js) — plus la liste figée de
    // documents d'entreprise, qui partait aussi vers des chauffeurs en règle.
    const { relancerValidation } = await import("../utils/partnerReminders.js");
    const doc = await PartnerVerification.findOne({ userId: req.params.userId }).select("_id").lean();
    const r = await relancerValidation(req.params.userId);
    if (r.erreur) return res.status(400).json({ message: r.erreur });
    if (doc) {
      await PartnerVerification.updateOne({ _id: doc._id }, { $set: { lastReminderSentAt: new Date() } });
      await addAudit(doc._id, "RELANCE_ENVOYEE", null, req.user.id, `Documents manquants : ${r.missingDocs.join(", ")}`);
    }
    res.json({ success: true, missingDocs: r.missingDocs });
  } catch (err) {
    logger.error("partnerVerif adminRelance:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── DELETE /api/partner-verification/admin/:userId ────────────────────────────
export const adminDelete = async (req, res) => {
  try {
    const doc = await PartnerVerification.findOneAndDelete({ userId: req.params.userId });
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });
    // Journal d'audit global (suppression de dossier partenaire — action sensible et irréversible)
    await logAction(req, "partner.verification_delete", "PartnerVerification", doc._id, {
      before: { userId: doc.userId, status: doc.status },
    });
    res.json({ success: true, message: "Dossier supprimé." });
  } catch (err) {
    logger.error("partnerVerif adminDelete:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-verification/me ───────────────────────────────────────────
// Le partenaire connecté consulte sa propre grille de critères — jusqu'ici ce
// détail n'existait que côté admin (adminDetail) ou publiquement une fois
// status="verifie" (publicProfile) : un partenaire pas encore (ou pas
// entièrement) vérifié n'avait aucun moyen de savoir précisément ce qui lui
// manquait pour progresser (quel critère, avec quelle note laissée par l'admin
// au dernier refus). adminNote/internalRating/assignedTo restent exclus : ce
// sont des champs internes admin, pas destinés au partenaire.
export const getMine = async (req, res) => {
  try {
    const doc = await PartnerVerification.findOne({ userId: req.user.id })
      .select("companyName companyType status criteria exportCountries importCountries vehicleCategories yearsExperience updatedAt")
      .lean();

    if (!doc) {
      return res.json({ verification: null, criteriaWeights: CRITERIA_WEIGHTS });
    }

    res.json({ verification: doc, criteriaWeights: CRITERIA_WEIGHTS });
  } catch (err) {
    logger.error("partnerVerif getMine:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-verification/public/:userId ──────────────────────────────
export const publicProfile = async (req, res) => {
  try {
    const doc = await PartnerVerification.findOne({ userId: req.params.userId, status: "verifie" })
      .select("companyName companyType country city website criteria exportCountries importCountries vehicleCategories yearsExperience logoUrl")
      .lean();
    if (!doc) return res.status(404).json({ message: "Profil non trouvé ou non vérifié." });
    res.json({ verification: doc });
  } catch (err) {
    logger.error("partnerVerif publicProfile:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-verif/admin/:userId/document ─────────────────────────
// L'administrateur ajoute lui-même une pièce au dossier d'un partenaire
// (2026-10-06) : registre de commerce reçu par WhatsApp ou e-mail, document
// que le partenaire n'arrive pas à téléverser… Avant, le dossier n'acceptait
// que des URL (adminUpdateInfo) — aucun moyen d'y déposer un fichier.
// Le fichier part sur ImageKit PRIVÉ (URL signée à la lecture), est recopié
// dans le dossier Fondateur du partenaire s'il existe, et coche « documents
// reçus ». Les critères de fond (licence, adresse, représentant) restent une
// décision explicite de l'admin (adminToggleCriterion).
const CHAMPS_DOCUMENTS = {
  businessLicenseDoc: { libelle: "licence commerciale",       onboarding: "businessLicense" },
  rccmDoc:            { libelle: "registre de commerce",      onboarding: "businessRegistration" },
  taxIdDoc:           { libelle: "attestation fiscale",       onboarding: "taxCertificate" },
  bankStatementDoc:   { libelle: "relevé bancaire",           onboarding: null },
  repIdDoc:           { libelle: "pièce d'identité du représentant", onboarding: null },
  otherDoc:           { libelle: "document complémentaire",   onboarding: "proofOfAddress" },
};
const TYPE_ENTREPRISE = { loueur: "loueur", vendeur: "concessionnaire", exportateur: "import_export" };

// `parPartenaire` (2026-12-10, « Mon dossier ») : le partenaire dépose lui-même
// sa pièce. Elle compte pour la validation automatique (même règle qu'un dépôt
// sur les autres pages), mais n'est PAS marquée « vérifiée » par l'équipe :
// les critères restent une décision de l'admin, qui est prévenu dans l'admin.
export async function ajouterDocumentPartenaire({ userId, champ, fichier, admin, req = null, parPartenaire = false, prevenirAdmin = true }) {
  const def = CHAMPS_DOCUMENTS[champ];
  if (!def) return { status: 400, body: { message: `Type de document invalide. Valeurs : ${Object.keys(CHAMPS_DOCUMENTS).join(", ")}` } };
  const verif = validateDocumentDataUri(fichier, 10 * 1024 * 1024);
  if (!fichier || !verif.ok) return { status: 400, body: { message: verif.message || "Fichier requis (image ou PDF)." } };

  const user = await User.findById(userId).select("firstName lastName role partnerActivity country email phone").lean();
  if (!user || user.role !== "partenaire") return { status: 404, body: { message: "Partenaire introuvable." } };

  let doc = await PartnerVerification.findOne({ userId });
  if (!doc) {
    // Dossier ouvert à la volée, à partir de l'entité par défaut du partenaire.
    const { default: PartnerBusiness } = await import("../models/PartnerBusiness.js");
    const entite = await PartnerBusiness.findOne({ owner: userId }).sort({ isDefault: -1 }).lean();
    const cert = await PartnerCertification.findOne({ userId }).select("_id").lean();
    doc = await PartnerVerification.create({
      userId,
      companyName: entite?.companyName || `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Partenaire",
      companyType: TYPE_ENTREPRISE[user.partnerActivity] || "autre",
      country: entite?.country || user.country || "",
      city: entite?.ville || "",
      phone: entite?.contactTel || user.phone || "",
      email: user.email || "",
      certificationId: cert?._id || null,
    });
    await addAudit(doc._id, "DOSSIER_CREE", null, admin?._id, parPartenaire ? "Dossier ouvert au dépôt d'une pièce par le partenaire" : "Dossier ouvert à l'ajout d'un document par l'admin");
  }

  const url = await deposerPiece(fichier, FOLDERS.docs, `verification_${userId}_${champ}`);
  doc.documents = { ...(doc.documents?.toObject?.() || doc.documents || {}), [champ]: url };
  if (!parPartenaire) doc.criteria.documentsReceived = {
    verified: true, verifiedAt: new Date(), verifiedBy: admin?._id || null,
    note: doc.criteria.documentsReceived?.note || "", docUrl: url,
  };
  if (!parPartenaire && ["rccmDoc", "businessLicenseDoc"].includes(champ) && !doc.criteria.businessLicense?.docUrl) {
    doc.criteria.businessLicense = { ...(doc.criteria.businessLicense?.toObject?.() || {}), docUrl: url };
  }
  await doc.save(); // recalcul du score (pre-save)

  if (def.onboarding) {
    await PartnerOnboarding.updateMany(
      { userId, [`legalDocs.${def.onboarding}`]: { $in: [null, ""] } },
      { $set: { [`legalDocs.${def.onboarding}`]: url, updatedAt: new Date() } },
    ).catch(nonBloquant("partnerVerificationController"));
  }

  await addAudit(doc._id, "DOCUMENT_AJOUTE", null, admin?._id, `${def.libelle} ajouté(e) par ${parPartenaire ? "le partenaire" : "l'administrateur"}`);
  if (req) await logAction(req, parPartenaire ? "partner.document_deposited" : "partner.document_added", "PartnerVerification", doc._id, { after: { champ } });
  if (parPartenaire) {
    // Dans l'admin seulement (kyc_submitted n'est pas une alerte e-mail).
    // Registre : la vérification automatique prévient elle-même (résultat).
    const { notifyAdmins } = await import("../utils/notifyAdmins.js");
    if (prevenirAdmin) await notifyAdmins("kyc_submitted", "Pièce déposée par un partenaire",
      `${`${user.firstName || ""} ${user.lastName || ""}`.trim() || "Un partenaire"} a déposé son ${def.libelle}.`, "/admin?tab=partner_verif").catch(nonBloquant("depotPartenaire"));
    const { reevaluerPartenaire } = await import("../services/validationPartenaire.js");
    reevaluerPartenaire(userId);
  } else {
    await notifierDossier(userId, `Votre ${def.libelle} a été ajouté(e) à votre dossier par l'équipe VIT AUTO.`);
  }
  return { status: 200, body: { success: true, verification: doc.toObject(), champ, url } };
}

// ── POST /api/partner-verif/me/document — « Mon dossier » ────────────
// Le partenaire dépose lui-même les pièces d'entreprise exigées par
// services/validationPartenaire.js. Codes de « Mon dossier » → champs du
// dossier de vérification (que l'admin consulte déjà).
// La pièce du représentant ne se dépose plus ici (23/12/2026) : elle passe par
// la vérification d'identité (/kyc, pièce + selfie), seule à valoir.
const CHAMP_DU_CODE = { registre: "rccmDoc" };
export const deposerMaPiece = async (req, res) => {
  try {
    const champ = CHAMP_DU_CODE[req.body?.code];
    if (!champ) return res.status(400).json({ message: "Cette pièce se dépose depuis sa page dédiée." });
    // Registre (lot C2, 22/12/2026) : le numéro est saisi au dépôt — c'est lui
    // que la vérification automatique confronte au registre officiel.
    const estRegistre = req.body.code === "registre";
    let numeros = null;
    if (estRegistre) {
      const u = await User.findById(req.user._id).select("country").lean();
      const pays = String(u?.country || "").toUpperCase();
      numeros = normaliserNumeros(req.body.numeros || {});
      const manque = numerosManquants(pays, numeros);
      if (manque) return res.status(400).json({ message: manque, code: "REGISTRE_NUMERO_REQUIS" });
    }
    const r = await ajouterDocumentPartenaire({ userId: req.user._id, champ, fichier: req.body.fichier, admin: null, req, parPartenaire: true, prevenirAdmin: !estRegistre });
    if (r.status !== 200) return res.status(r.status).json(r.body);
    if (estRegistre) {
      const pdf = await analyserPdf(req.body.fichier);
      const texteLu = typeof req.body.texteLu === "string" ? req.body.texteLu.slice(0, 5000) : null;
      await PartnerVerification.updateOne({ userId: req.user._id }, { $set: {
        "registre.siren": numeros.siren, "registre.rc": numeros.rc, "registre.ice": numeros.ice,
        "registre.tribunal": numeros.tribunal, "registre.denomination": numeros.denomination,
        "registre.texteLu": texteLu, "registre.pdf": pdf, "registre.deposeLe": new Date(),
        "registre.verification.statut": "en_cours", "registre.verification.motif": null,
      } });
      lancerVerificationRegistre(req.user._id);
    }
    res.json({ success: true, code: req.body.code });
  } catch (err) {
    logger.error("partnerVerif deposerMaPiece:", err);
    res.status(500).json({ message: "Dépôt impossible pour le moment. Réessayez." });
  }
};

// ── POST /api/partner-verif/admin/:userId/registre ─────────────────────────
// Décision de l'équipe sur le registre (lot C2, 22/12/2026) : valider,
// refuser (motif), demander un nouveau document (motif), ou relancer la
// vérification automatique (registre officiel injoignable, par exemple).
// Toute décision négative est définitive pour l'automate (revoqueParAdmin).
export const adminDecisionRegistre = async (req, res) => {
  try {
    const { decision } = req.body || {};
    const motif = String(req.body?.motif || "").trim().slice(0, 500);
    if (!["valider", "refuser", "nouveau_document", "relancer"].includes(decision)) {
      return res.status(400).json({ message: "Décision invalide (valider, refuser, nouveau_document, relancer)." });
    }
    if (["refuser", "nouveau_document"].includes(decision) && !motif) {
      return res.status(400).json({ message: "Indiquez le motif : il est envoyé au partenaire." });
    }
    const doc = await PartnerVerification.findOne({ userId: req.params.userId });
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    if (decision === "relancer") {
      if (!doc.registre?.siren && !doc.registre?.rc && !doc.registre?.ice) {
        return res.status(400).json({ message: "Aucun numéro de registre saisi : rien à vérifier automatiquement." });
      }
      const { verifierRegistre } = await import("../services/verificationRegistre.js");
      const verification = await verifierRegistre(doc.userId);
      await logAction(req, "partner.registre_reverifie", "PartnerVerification", doc._id, { after: { statut: verification?.statut || null } });
      const frais = await PartnerVerification.findById(doc._id).lean();
      return res.json({ success: true, verification: frais });
    }

    const avant = doc.registre?.verification?.statut || null;
    const v = doc.registre?.verification?.toObject?.() || doc.registre?.verification || {};
    doc.registre = doc.registre || {};
    doc.registre.verification = {
      ...v,
      statut: decision === "valider" ? "valide_admin" : decision === "refuser" ? "refuse" : "nouveau_document",
      motif: decision === "valider" ? null : motif,
      le: new Date(),
      revoqueParAdmin: decision === "valider" ? !!v.revoqueParAdmin : true,
    };
    doc.criteria.businessLicense = {
      verified: decision === "valider",
      verifiedAt: decision === "valider" ? new Date() : null,
      verifiedBy: decision === "valider" ? req.user._id || req.user.id : null,
      note: decision === "valider" ? "Registre contrôlé par l'équipe." : motif,
      docUrl: doc.documents?.rccmDoc || doc.criteria.businessLicense?.docUrl || null,
    };
    // Nouveau document demandé : l'ancien sort du dossier, le partenaire en
    // redépose un depuis « Mon dossier ».
    if (decision === "nouveau_document") doc.documents = { ...(doc.documents?.toObject?.() || doc.documents || {}), rccmDoc: null };
    await doc.save(); // le hook post-save réévalue le partenaire (badge)

    const ACTIONS = { valider: "REGISTRE_VALIDE_ADMIN", refuser: "REGISTRE_REFUSE", nouveau_document: "REGISTRE_NOUVEAU_DOCUMENT" };
    await addAudit(doc._id, ACTIONS[decision], "businessLicense", req.user._id || req.user.id, motif);
    await logAction(req, "partner.registre_decision", "PartnerVerification", doc._id, { before: { statut: avant }, after: { statut: doc.registre.verification.statut } });

    const messages = {
      valider: "Votre registre de commerce est vérifié : le badge « Entreprise vérifiée » s'affiche sur vos annonces.",
      refuser: `Votre registre de commerce n'a pas pu être validé : ${motif}`,
      nouveau_document: `Merci de déposer un nouveau registre de commerce dans Mon dossier : ${motif}`,
    };
    await notifierDossier(doc.userId, messages[decision], "/vendor/dossier");
    res.json({ success: true, verification: doc.toObject() });
  } catch (err) {
    logger.error("partnerVerif adminDecisionRegistre:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const adminAddDocument = async (req, res) => {
  try {
    const r = await ajouterDocumentPartenaire({ userId: req.params.userId, champ: req.body.champ, fichier: req.body.fichier, admin: req.user, req });
    res.status(r.status).json(r.body);
  } catch (err) {
    logger.error("partnerVerif adminAddDocument:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
