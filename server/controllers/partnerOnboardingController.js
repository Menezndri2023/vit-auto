import logger from "../utils/logger.js";
import crypto from "crypto";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerVerification, { CRITERIA_WEIGHTS } from "../models/PartnerVerification.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import { buildOnboardingPDFBuffer } from "../utils/pdfGenerator.js";
import { dispatch } from "../queue/index.js";
import { validateDocumentDataUri } from "../utils/imageValidation.js";
import { computeScore, computeBadge, syncUserBadge } from "./partnerCertificationController.js";
import { getConfig, getSubscriptionOffer } from "../services/pricingEngine.js";
import { formaterMontant } from "../utils/montantLocal.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { decryptField } from "../utils/fieldEncryption.js";
import { combinePaginated } from "../utils/paginateWithOrphans.js";
import { ensureDefaultPartnerBusiness } from "../utils/ensureDefaultPartnerBusiness.js";
import { etatOffre, MESSAGE_OFFRE_FERMEE } from "../services/offreFondateur.js";
import { synchroniserRangAnnonces } from "../services/fondateur.js";
import { ACTIVITIES, ACTIVITY_TO_PARTNER_TYPE } from "../constants/partnerTaxonomy.js";
import { autoLinkProspect } from "./partnerCrmController.js";
import { COMPANY, COMPANY_ADDRESS, COMPANY_ADDRESS_EN } from "../constants/company.js";
import { nonBloquant, signalerNonBloquant } from "../utils/nonBloquant.js";
import { deposerPiece } from "../utils/deposerPiece.js";
import { FOLDERS } from "../config/imagekit.js";

const APP_URL = process.env.APP_URL || "https://vit-auto.com";

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ── Demande explicite : le programme Founding Partner devient le parcours
// obligatoire de TOUT partenaire à l'inscription (voir Register.jsx) — le
// plafond de 20/pays, pensé pour une offre de lancement rare, est donc retiré
// (il bloquerait sinon les inscriptions dès le 21e partenaire d'un pays).
// Conservée en no-op (plutôt que supprimée) pour ne pas devoir retoucher tous
// ses appelants (applyToProgram/getAvailability) si une limite devait revenir.
// Offre ouverte ? Date de fin automatique + interrupteur (services/offreFondateur.js).
async function checkFoundingCapacity() {
  const etat = await etatOffre();
  return etat.ouverte ? { ok: true, finInscriptions: etat.finInscriptions } : { ok: false, message: MESSAGE_OFFRE_FERMEE, finInscriptions: etat.finInscriptions };
}

// ── Résolution de l'entité (PartnerBusiness) ciblée par la requête ───────────
// Le Founding Partner Program est désormais PAR ENTITÉ (voir
// PartnerOnboarding.businessId) : un partenaire possédant plusieurs entités doit
// préciser laquelle via ?businessId= (GET) ou businessId (body, POST/PATCH).
// S'il n'en possède qu'une (le cas de la grande majorité des partenaires), elle
// est résolue automatiquement — pas de sélecteur d'entité imposé inutilement
// (voir PartnerOnboardingPortal.jsx).
async function resolveBusinessIdForRead(req) {
  const requested = req.query?.businessId || req.body?.businessId || null;
  if (requested) {
    const owned = await PartnerBusiness.exists({ _id: requested, owner: req.user.id });
    return owned ? String(requested) : null;
  }
  const businesses = await PartnerBusiness.find({ owner: req.user.id })
    .select("_id isDefault createdAt").sort({ createdAt: 1 }).lean();
  if (businesses.length === 0) return null;
  return String((businesses.find((b) => b.isDefault) || businesses[0])._id);
}

// Variante utilisée quand un dossier doit pouvoir être créé s'il n'existe pas
// encore — crée une entité par défaut plutôt que de renvoyer null (voir
// ensureDefaultPartnerBusiness.js), pour qu'un partenaire "particulier" n'ayant
// jamais explicitement créé d'entité puisse quand même démarrer son dossier.
async function resolveOrCreateBusinessId(req) {
  const requested = req.query?.businessId || req.body?.businessId || null;
  if (requested) {
    const owned = await PartnerBusiness.exists({ _id: requested, owner: req.user.id });
    if (owned) return String(requested);
  }
  const business = await ensureDefaultPartnerBusiness(req.user);
  return String(business._id);
}

// ── Nom affiché dans les notifications admin ──────────────────────────────────
// `companyInfo.legalName` n'existe que pour professionnel/entreprise/exportateur
// — un dossier "particulier" (désormais la majorité des candidatures, le
// programme étant devenu le parcours obligatoire de tout partenaire) l'a
// toujours vide, ce qui affichait "undefined" dans les notifications admin.
function applicantDisplayName(doc, user) {
  return doc.companyInfo?.legalName
    || [user?.firstName, user?.lastName].filter(Boolean).join(" ")
    || "Candidat";
}

// ── Notification helper ───────────────────────────────────────────────────────
// skipEmail : à passer à true quand l'appelant envoie déjà, juste à côté, un
// email dédié (dispatch.loiReady/agreementReady/loiSigned/agreementSigned/
// documentsReadyReminder/foundingPartnerInfoRequested...) pour ce même
// destinataire — sinon le filet email générique (Notification.js) doublerait
// l'envoi (voir Booking Engine, 2026-09).
async function notify(userId, title, message, lien = null, celebrate = false, skipEmail = false) {
  try {
    const notif = await Notification.create({ user: userId, titre: title, message, type: "system", skipEmail });
    // Voir insuranceController.notify — même correctif (mauvais nom d'événement
    // + payload partiel, bug réel trouvé en audit).
    if (global._io) {
      global._io.to(`user_${userId}`).emit("notification_new", {
        _id: notif._id, type: "system", titre: title, message, lien, lu: false, createdAt: notif.createdAt, celebrate,
      });
    }
  } catch (err) { signalerNonBloquant("partnerOnboardingController", err); }
}

// ── Audit helper ──────────────────────────────────────────────────────────────
async function addAudit(docId, action, performedBy, note = "") {
  await PartnerOnboarding.findByIdAndUpdate(docId, {
    $push: { auditLog: { action, performedBy: performedBy || null, note, timestamp: new Date() } },
  }).catch(nonBloquant("partnerOnboardingController"));
}

// ── Cascade Founding Partner ──────────────────────────────────────────────────
// Avant ceci, signer l'Accord de Partenariat Fondateur ne posait le badge
// "fondateur" QUE sur User.certificationBadge : le KYC (User.kycStatus), la
// Certification 7 niveaux (PartnerCertification) et la Vérification Partenaire
// (PartnerVerification) restaient chacun dans leur état antérieur, inchangé —
// trois écrans admin séparés donnant une image incohérente du même partenaire
// (ex: "EN_ATTENTE" en KYC alors qu'il est déjà partenaire fondateur signé).
// L'Accord Founding Partner est le niveau de vérification le plus exigeant du
// site (identité + entreprise + représentant + banque + véhicules + export déjà
// collectés pendant l'onboarding) : sa signature vaut donc validation complète
// des 3 autres systèmes, pas seulement l'attribution d'un badge isolé.
const NOTE_AUTO = "Vérifié automatiquement — Accord de Partenariat Fondateur signé.";

async function cascadeFoundingPartnerApproval(doc) {
  const userId = doc.userId;
  const now = new Date();

  try {
    // 1. KYC — PLUS d'identité vérifiée d'office (exploitant, 14/12/2026) :
    //    « l'Offre Partenaire est temporaire, la vérification obligatoire pour
    //    tous ». La signature de l'Accord ne vaut plus vérification d'identité ;
    //    celle-ci passe par le parcours KYC, comme pour tout partenaire. Les
    //    critères qui en dépendent (certification niveau 2, représentant
    //    identifié) ne sont validés ici que si l'identité l'est DÉJÀ.
    const identiteVerifiee = (await User.findById(userId).select("kycStatus").lean())?.kycStatus === "VERIFIE";

    // Pièce d'identité KYC — réutilisée pour compléter Certification niveau 2 et
    // Vérification Partenaire ci-dessous (un seul fetch pour les deux).
    const identityUser = await User.findById(userId).select("identity.frontImage identity.backImage identity.selfie").lean();
    // Déchiffrement avant réutilisation dans d'autres collections (Certification/
    // Vérification Partenaire) — voir fieldEncryption.js. Sans ceci, le blob chiffré
    // serait copié tel quel et deviendrait indéchiffrable dans ces autres documents.
    if (identityUser?.identity) {
      identityUser.identity.frontImage = decryptField(identityUser.identity.frontImage);
      identityUser.identity.backImage  = decryptField(identityUser.identity.backImage);
      identityUser.identity.selfie     = decryptField(identityUser.identity.selfie);
    }

    // 2. Certification (7 niveaux) — même résultat qu'un admin approuvant
    //    manuellement chaque niveau (computeScore/computeBadge réutilisés tels
    //    quels, jamais recalculés séparément ici).
    let cert = await PartnerCertification.findOne({ userId });
    if (!cert) cert = new PartnerCertification({ userId });
    for (let n = 1; n <= 7; n++) {
      if (n === 2 && !identiteVerifiee) continue; // niveau 2 = identité
      const lvl = cert[`level${n}`];
      lvl.status     = "approved";
      lvl.reviewedAt = now;
      lvl.adminNote  = lvl.adminNote || NOTE_AUTO;
    }
    // Copier les vraies pièces collectées pendant l'onboarding — avant ceci, un
    // Founding Partner qui n'était jamais passé par le formulaire de certification
    // séparé (submitLevel) voyait ses 7 niveaux marqués "approved" sans aucun
    // document réel, alors que ces mêmes pièces existaient déjà dans son dossier
    // d'onboarding et son KYC.
    const fillCertDoc = (docObj, url) => (docObj?.data ? docObj : (url ? { name: NOTE_AUTO, data: url, uploadedAt: now } : docObj));
    // Un partenaire "particulier" n'a ni RCCM ni licence commerciale — sa seule
    // pièce (individualDoc) tient lieu de justificatif d'immatriculation/adresse.
    cert.level1.registrationDoc = fillCertDoc(cert.level1.registrationDoc, doc.legalDocs?.businessRegistration || doc.legalDocs?.businessLicense || doc.individualDoc?.file);
    cert.level1.taxDoc          = fillCertDoc(cert.level1.taxDoc, doc.legalDocs?.taxCertificate);
    cert.level1.addressProofDoc = fillCertDoc(cert.level1.addressProofDoc, doc.legalDocs?.proofOfAddress || doc.individualDoc?.file);
    cert.level2.idFrontDoc      = fillCertDoc(cert.level2.idFrontDoc, identityUser?.identity?.frontImage || doc.individualDoc?.file);
    cert.level2.idBackDoc       = fillCertDoc(cert.level2.idBackDoc, identityUser?.identity?.backImage);
    cert.level2.selfieDoc       = fillCertDoc(cert.level2.selfieDoc, identityUser?.identity?.selfie);
    // Un badge de niveau 8 attribué manuellement AVANT que ce partenaire ne
    // devienne Founding Partner (ex: "verifie" via adminAssignBadge) court-
    // circuite computeBadge() — qui teste level8.badgeAwarded en premier — et
    // masquait silencieusement le badge "fondateur" pourtant gagné par les 7
    // niveaux approuvés ci-dessus (constaté sur un partenaire réel en
    // production : score 96/100, 7 niveaux approuvés, badge resté "verifie").
    // Founding Partner est le niveau de vérification le plus exigeant du site,
    // il doit donc toujours l'emporter sur un badge de niveau 8 antérieur.
    cert.level8.badgeAwarded = "fondateur";
    cert.level8.status       = "approved";
    cert.level8.reviewedAt   = now;
    cert.level8.awardedAt    = cert.level8.awardedAt || now;
    cert.certificationScore = computeScore(cert);
    cert.certificationBadge = computeBadge(cert);
    cert.overallStatus      = "approved";
    await cert.save();
    await syncUserBadge(userId, cert.certificationBadge);

    // 3. Vérification Partenaire — tous les critères validés (recalcul
    //    trustScore/trustLevel automatique via le pre("save") du modèle).
    let pv = await PartnerVerification.findOne({ userId });
    if (!pv) {
      pv = new PartnerVerification({
        userId,
        companyName: doc.companyInfo?.legalName || `${doc.companyInfo?.mainContact || "Founding Partner"}`,
        companyType: "autre",
        country:     doc.companyInfo?.registrationCountry || "",
        city:        "",
      });
    }
    for (const key of Object.keys(CRITERIA_WEIGHTS)) {
      if (key === "repIdentified" && !identiteVerifiee) continue; // identité du représentant
      pv.criteria[key] = {
        verified:   true,
        verifiedAt: now,
        verifiedBy: null,
        note:       pv.criteria[key]?.note || NOTE_AUTO,
        docUrl:     pv.criteria[key]?.docUrl || null,
      };
    }
    if (identiteVerifiee) pv.status = "verifie";
    // Copier les vraies pièces/infos collectées pendant l'onboarding — avant ceci,
    // la cascade ne validait que les CRITÈRES (booléens) sans jamais recopier les
    // documents ni compléter le profil : l'onglet "Vérification Partenaires" de
    // l'admin affichait donc un dossier "vérifié" mais entièrement vide.
    pv.documents = pv.documents || {};
    pv.documents.businessLicenseDoc = pv.documents.businessLicenseDoc || doc.legalDocs?.businessLicense || doc.legalDocs?.businessRegistration || null;
    pv.documents.rccmDoc            = pv.documents.rccmDoc            || doc.legalDocs?.businessRegistration || null;
    pv.documents.taxIdDoc           = pv.documents.taxIdDoc           || doc.legalDocs?.taxCertificate || null;
    pv.documents.otherDoc           = pv.documents.otherDoc           || doc.legalDocs?.exportLicense || doc.legalDocs?.proofOfAddress || null;
    pv.logoUrl          = pv.logoUrl          || doc.platformMedia?.logo || null;
    pv.website           = pv.website           || doc.companyInfo?.website || "";
    pv.email              = pv.email              || doc.companyInfo?.email || "";
    pv.phone               = pv.phone               || doc.companyInfo?.phone || "";
    pv.description           = pv.description           || doc.businessVerification?.companyPresentation || "";
    pv.yearsExperience        = pv.yearsExperience        || doc.businessVerification?.yearsExperience || 0;
    if (!pv.exportCountries?.length) pv.exportCountries = doc.businessVerification?.exportMarkets || [];
    pv.documents.repIdDoc = pv.documents.repIdDoc || identityUser?.identity?.frontImage || doc.individualDoc?.file || null;
    await pv.save();

    // 4. Profil Importateur (Import/Export) — si un dossier existe déjà (ancien
    //    parcours /importer-apply, en attente ou refusé), le faire basculer
    //    "vérifié" lui aussi : le Founding Partner Program prime désormais sur
    //    cette candidature séparée pour l'accès à la publication export (voir
    //    ensureImporterProfile.js, appelé par importExportController).
    await ImporterPartnerProfile.findOneAndUpdate(
      { userId },
      { $set: { status: "verified", badgeLevel: "gold", reviewedAt: now, rejectionReason: null } }
    );

    logger.info("cascadeFoundingPartnerApproval : Certification/Vérification/Importateur synchronisés (identité : parcours KYC)", { userId: userId.toString() });
  } catch (err) {
    // Non bloquant : l'Accord Founding Partner reste valide même si la
    // synchronisation d'un des systèmes annexes échoue (à examiner via ce log).
    logger.error("cascadeFoundingPartnerApproval:", err);
  }
}

// ── Auto-génération de l'Accord juste après signature de la LOI ──────────────
// Avant ceci, l'Accord de Partenariat n'était généré qu'après une action admin
// manuelle séparée (adminSendAgreement), obligeant à envoyer un second lien/email
// au partenaire après la signature de la LOI — deux liens pour un seul parcours.
// Désormais un seul lien (ou une seule visite du tableau de bord partenaire)
// suffit pour signer les deux documents à la suite : voir signLOI et la branche
// LOI de signByToken. Non bloquant : si la génération échoue, le dossier reste
// en "loi_signee" et l'admin peut toujours déclencher l'envoi manuel via
// adminSendAgreement (filet de sécurité conservé).
async function autoGenerateAgreement(doc, reuseToken = null) {
  const user = await User.findById(doc.userId).lean();
  const refDate = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
  doc.agreement.content = await generateAgreement(doc, user, refDate, { langue: langueDocuments(doc, user) });
  doc.agreement.sentAt  = new Date();
  if (reuseToken) {
    doc.agreement.signingToken        = reuseToken;
    doc.agreement.signingTokenExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  }
  doc.status = "accord_envoye";
  await doc.save();
}

// ── Section update factory ────────────────────────────────────────────────────
const SECTION_FIELDS = {
  "company-info": ["legalName", "registrationNumber", "incorporationDate", "registrationCountry", "address", "website", "email", "phone", "whatsapp", "wechat", "mainContact", "mainContactPosition"],
  "legal-docs":   ["businessRegistration", "businessLicense", "exportLicense", "taxCertificate", "proofOfAddress"],
  "individual-doc": ["type", "file"],
  "business-verification": ["companyPresentation", "brands", "mainActivities", "exportMarkets", "annualExportCapacity", "yearsExperience", "oemAuthorization", "entityTypes"],
  "platform-media": ["logo", "companyPhotos", "officePhotos", "showroomPhotos", "warehousePhotos", "teamPhotos", "promotionalVideo"],
  "vehicle-inventory": ["newVehicles", "usedVehicles", "electricVehicles", "hybridVehicles", "luxuryVehicles", "commercialVehicles"],
  "export-capabilities": ["shippingPorts", "shippingMethods", "shippingPartners", "incoterms"],
  "payment-info": ["acceptedMethods", "bankName", "preferredCurrency"],
  "commercial-terms": ["minimumOrderQuantity", "depositPercentage", "depositTiming", "deliveryDays", "warrantyAvailable", "warrantyMonths", "inspectionType", "inspectionAgency", "paymentModes"],
};

const SECTION_KEYS = {
  "company-info": "companyInfo",
  "legal-docs": "legalDocs",
  "individual-doc": "individualDoc",
  "business-verification": "businessVerification",
  "platform-media": "platformMedia",
  "vehicle-inventory": "vehicleInventory",
  "export-capabilities": "exportCapabilities",
  "payment-info": "paymentInfo",
  "commercial-terms": "commercialTerms",
};

// ════════════════════════════════════════════════════════════════════════════════
// ROUTES PARTENAIRE
// ════════════════════════════════════════════════════════════════════════════════

// ── GET /api/partner-onboarding/my ───────────────────────────────────────────
// Lecture seule : ne crée plus rien. Un simple GET (déclenché par une navigation,
// un retour arrière, un bot, un pré-chargement de lien) ne doit jamais avoir d'effet
// de bord — la création du dossier (et la promotion de rôle qui va avec) exige
// désormais un clic explicite sur "Commencer ma candidature" (voir applyToProgram).
export const getMyOnboarding = async (req, res) => {
  try {
    const businessId = await resolveBusinessIdForRead(req);
    if (!businessId) return res.status(404).json({ message: "Aucun dossier existant.", notStarted: true });
    const doc = await PartnerOnboarding.findOne({ userId: req.user.id, businessId });
    if (!doc) return res.status(404).json({ message: "Aucun dossier existant.", notStarted: true });
    res.json({ onboarding: doc.toObject({ virtuals: true }) });
  } catch (err) {
    logger.error("getMyOnboarding:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-onboarding/my/all ───────────────────────────────────────
// Liste tous les dossiers du partenaire (un par entité) — alimente le sélecteur
// d'entité du portail (PartnerOnboardingPortal.jsx) quand il en possède plusieurs,
// et le CTA de relance depuis la page KYC (voir KYC.jsx).
export const getMyOnboardingAll = async (req, res) => {
  try {
    const docs = await PartnerOnboarding.find({ userId: req.user.id })
      .populate("businessId", "companyName country ville isDefault")
      .sort({ createdAt: 1 })
      .lean({ virtuals: true });
    res.json({ onboardings: docs });
  } catch (err) {
    logger.error("getMyOnboardingAll:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/apply ───────────────────────────────────────
// Action explicite (bouton "Commencer ma candidature") : crée le dossier et, si besoin,
// promeut le compte au rôle "partenaire". C'est la SEULE façon de créer un dossier —
// contrairement à l'ancien comportement où un simple GET le faisait déjà.
export const applyToProgram = async (req, res) => {
  try {
    const businessId = await resolveOrCreateBusinessId(req);
    const existing = await PartnerOnboarding.findOne({ userId: req.user.id, businessId });
    if (existing) return res.json({ onboarding: existing.toObject({ virtuals: true }) });

    const country = req.user.country || null;
    const check = await checkFoundingCapacity(country);
    if (!check.ok) {
      return res.status(403).json({ message: check.message, programFull: true, offreFermee: true });
    }
    if (!["partenaire", "admin"].includes(req.user.role)) {
      await User.findByIdAndUpdate(req.user.id, { role: "partenaire" });
      await notify(req.user.id, "🤝 Compte partenaire activé", "Votre compte est maintenant un compte partenaire suite à votre candidature au programme Founding Partner.");
    }
    // Reprend le statut choisi à l'inscription (Register.jsx — particulier/
    // professionnel/entreprise) : sans ça, le dossier démarrait toujours sur
    // "entreprise" par défaut, même pour un partenaire ayant explicitement
    // choisi "particulier" ou "professionnel", l'obligeant à re-choisir un
    // statut déjà donné et risquant une incohérence entre les deux.
    const legalEntityType = ["particulier", "professionnel", "entreprise"].includes(req.user.sellerType)
      ? req.user.sellerType
      : "entreprise";
    const activity = ACTIVITIES.includes(req.user.partnerActivity) ? req.user.partnerActivity : null;
    const doc = await PartnerOnboarding.create({ userId: req.user.id, businessId, country, legalEntityType, activity });
    res.status(201).json({ onboarding: doc.toObject({ virtuals: true }) });
  } catch (err) {
    logger.error("applyToProgram:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-onboarding/availability (public) ─────────────────────────
// Permet d'afficher "programme complet" avant même l'inscription, plutôt que de
// laisser un candidat remplir tout le dossier pour se le voir refuser à la fin.
// ?country=XX (code ISO) pour vérifier la limite du pays du visiteur — sans ce
// paramètre, vérifie la limite globale (tous pays confondus) par compatibilité.
export const getAvailability = async (req, res) => {
  try {
    const country = req.query.country ? String(req.query.country).toUpperCase().slice(0, 2) : null;
    const check = await checkFoundingCapacity(country);
    res.json({ available: check.ok, message: check.ok ? null : check.message, country, finInscriptions: check.finInscriptions || null });
  } catch (err) {
    logger.error("getAvailability:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-onboarding/section/:sectionName ──────────────────────
export const updateSection = async (req, res) => {
  try {
    const { sectionName } = req.params;
    const fields = SECTION_FIELDS[sectionName];
    const sectionKey = SECTION_KEYS[sectionName];

    if (!fields || !sectionKey) {
      return res.status(400).json({ message: "Section invalide." });
    }

    const businessId = await resolveOrCreateBusinessId(req);
    let doc = await PartnerOnboarding.findOne({ userId: req.user.id, businessId });
    if (!doc) doc = await PartnerOnboarding.create({ userId: req.user.id, businessId, country: req.user.country || null });

    if (["accord_signe", "actif"].includes(doc.status)) {
      return res.status(400).json({ message: "Dossier finalisé — modifications non autorisées." });
    }

    const MAX_FILE_BYTES = 6 * 1024 * 1024; // 6 Mo en base64 ≈ 5 Mo réels
    const update = {};
    for (const field of fields) {
      if (field in req.body) {
        const val = req.body[field];
        // Valider les fichiers base64 : taille ET type réel (magic bytes) — pas
        // seulement le préfixe "data:" déclaré, qu'un client malveillant peut
        // usurper (ex: un SVG contenant du script passerait un simple contrôle
        // de taille). S'applique aussi aux champs tableaux (companyPhotos, etc.).
        const candidates = Array.isArray(val) ? val : [val];
        for (const item of candidates) {
          if (typeof item === "string" && item.startsWith("data:")) {
            const check = validateDocumentDataUri(item, MAX_FILE_BYTES);
            if (!check.ok) {
              return res.status(400).json({ message: `Le fichier "${field}" est invalide : ${check.message}` });
            }
          }
        }
        // Fichiers déposés sur ImageKit PRIVÉ (URL signée à la lecture, voir
        // utils/signerDocuments.js) — même stockage que la migration du
        // 2026-09-12. Avant le 2026-10-06, le base64 brut était écrit dans le
        // dossier : 4 ou 5 documents d'entreprise dépassaient la limite de
        // 16 Mo d'un document MongoDB et l'enregistrement échouait en
        // « Erreur serveur » (dossier BENTCHICH CAR resté vide).
        const deposer = (item, i) => (typeof item === "string" && item.startsWith("data:")
          ? deposerPiece(item, FOLDERS.docs, `onboarding_${req.user.id}_${field}${Array.isArray(val) ? `_${i}` : ""}`)
          : item);
        update[`${sectionKey}.${field}`] = Array.isArray(val) ? await Promise.all(val.map(deposer)) : await deposer(val, 0);
      }
    }
    update.updatedAt = new Date();

    const updated = await PartnerOnboarding.findOneAndUpdate(
      { userId: req.user.id, businessId },
      { $set: update },
      { returnDocument: "after", runValidators: true }
    );

    res.json({ success: true, onboarding: updated.toObject({ virtuals: true }) });
  } catch (err) {
    logger.error("updateSection:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-onboarding/partner-type ───────────────────────────────
export const updatePartnerType = async (req, res) => {
  try {
    const VALID = ["agence_location", "concessionnaire", "importateur_exportateur", "chauffeur_professionnel", "expert_auto", "transitaire_logistique", "financement", "assurance", "inspecteur_vehicles"];
    const { partnerType } = req.body;
    if (!VALID.includes(partnerType)) return res.status(400).json({ message: "Type partenaire invalide." });

    const businessId = await resolveOrCreateBusinessId(req);
    let doc = await PartnerOnboarding.findOne({ userId: req.user.id, businessId });
    if (!doc) doc = await PartnerOnboarding.create({ userId: req.user.id, businessId, country: req.user.country || null });

    doc.partnerType = partnerType;
    await doc.save();
    res.json({ success: true, onboarding: doc.toObject({ virtuals: true }) });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-onboarding/legal-entity-type ──────────────────────────
// Détermine l'exigence documentaire à la soumission (voir submitApplication) :
// un particulier ne doit jamais être soumis aux mêmes exigences qu'une
// entreprise (RCCM, licence commerciale...) — une seule pièce d'identité
// suffit. Changer de statut ne supprime pas les documents déjà fournis (le
// partenaire peut revenir en arrière sans perdre sa saisie).
export const updateLegalEntityType = async (req, res) => {
  try {
    const VALID = ["particulier", "professionnel", "entreprise"];
    const { legalEntityType } = req.body;
    if (!VALID.includes(legalEntityType)) return res.status(400).json({ message: "Statut partenaire invalide." });

    const businessId = await resolveOrCreateBusinessId(req);
    let doc = await PartnerOnboarding.findOne({ userId: req.user.id, businessId });
    if (!doc) doc = await PartnerOnboarding.create({ userId: req.user.id, businessId, country: req.user.country || null });

    doc.legalEntityType = legalEntityType;
    await doc.save();
    res.json({ success: true, onboarding: doc.toObject({ virtuals: true }) });
  } catch (err) {
    logger.error("updateLegalEntityType:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-onboarding/activity ───────────────────────────────────
// Activité de l'entité pour ce dossier (loueur/vendeur/exportateur/chauffeur —
// voir server/constants/partnerTaxonomy.js), distincte de `partnerType` (ancien
// enum plus détaillé). Choisie normalement à l'inscription (Register.jsx) et
// reprise à la création du dossier (applyToProgram), modifiable ici si le
// partenaire change d'avis avant de soumettre.
export const updateActivity = async (req, res) => {
  try {
    const { activity } = req.body;
    if (!ACTIVITIES.includes(activity)) return res.status(400).json({ message: "Activité invalide." });

    const businessId = await resolveOrCreateBusinessId(req);
    let doc = await PartnerOnboarding.findOne({ userId: req.user.id, businessId });
    if (!doc) doc = await PartnerOnboarding.create({ userId: req.user.id, businessId, country: req.user.country || null });

    doc.activity = activity;
    await doc.save();
    res.json({ success: true, onboarding: doc.toObject({ virtuals: true }) });
  } catch (err) {
    logger.error("updateActivity:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-onboarding/accept-legal ───────────────────────────────
// Enregistre l'acceptation électronique de la LOI, du Founding Partner Agreement et
// de la Partner Verification Policy — requis avant de pouvoir soumettre le dossier.
export const acceptLegalDocuments = async (req, res) => {
  try {
    if (!req.body.accepted) {
      return res.status(400).json({ message: "L'acceptation des documents légaux est requise." });
    }
    const businessId = await resolveOrCreateBusinessId(req);
    let doc = await PartnerOnboarding.findOne({ userId: req.user.id, businessId });
    if (!doc) doc = await PartnerOnboarding.create({ userId: req.user.id, businessId, country: req.user.country || null });

    doc.legalAcceptance = {
      accepted: true,
      acceptedAt: new Date(),
      ip: req.ip || null,
    };
    await doc.save();
    await addAudit(doc._id, "DOCUMENTS_LEGAUX_ACCEPTES", req.user.id, "LOI + Founding Partner Agreement + Verification Policy acceptés électroniquement");

    res.json({ success: true, onboarding: doc.toObject({ virtuals: true }) });
  } catch (err) {
    logger.error("acceptLegalDocuments:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/submit ─────────────────────────────────────
export const submitApplication = async (req, res) => {
  try {
    const businessId = await resolveBusinessIdForRead(req);
    const doc = businessId ? await PartnerOnboarding.findOne({ userId: req.user.id, businessId }) : null;
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    if (!["brouillon", "info_demandee"].includes(doc.status)) {
      return res.status(400).json({ message: "Ce dossier a déjà été soumis." });
    }
    // Exigence documentaire différente selon le statut légal (voir
    // updateLegalEntityType) : un particulier n'a ni raison sociale, ni RCCM —
    // on ne doit jamais lui demander l'un ou l'autre. Une seule pièce
    // justificative au choix (CNI, passeport, autre) suffit à rendre son
    // dossier soumissible ; pour un professionnel/une entreprise, les
    // documents légaux classiques restent exigés (au moins un des cinq
    // possibles, au choix ou combinés — jusqu'ici seuls deux des cinq
    // comptaient, ce qui pénalisait un partenaire n'ayant fourni que sa
    // licence d'export ou son attestation fiscale par exemple).
    if (doc.legalEntityType === "particulier") {
      if (!doc.individualDoc?.file) {
        return res.status(400).json({ message: "Fournissez au moins une pièce justificative (pièce d'identité, passeport ou autre document) avant de soumettre." });
      }
    } else {
      if (!doc.companyInfo?.legalName) {
        return res.status(400).json({ message: "Le nom légal de l'entreprise est requis avant de soumettre." });
      }
      const hasAnyLegalDoc = ["businessRegistration", "businessLicense", "exportLicense", "taxCertificate", "proofOfAddress"]
        .some((k) => !!doc.legalDocs?.[k]);
      if (!hasAnyLegalDoc) {
        return res.status(400).json({ message: "Fournissez au moins un document légal (certificat d'immatriculation, licence commerciale, licence d'export, attestation fiscale ou justificatif d'adresse) avant de soumettre." });
      }
    }
    if (!doc.legalAcceptance?.accepted) {
      return res.status(400).json({ message: "Vous devez accepter la Letter of Intent, le Founding Partner Agreement et la Verification Policy avant de soumettre." });
    }

    // Dossier créé avant l'ajout du champ `country` (ou via un auto-create de
    // section qui ne le renseignait pas) — on le complète ici par cohérence
    // (utilisé ailleurs pour le filtrage CRM par pays), sans incidence sur la
    // soumission elle-même : le programme n'a plus de plafond par pays (voir
    // checkFoundingCapacity — devenu obligatoire pour tout partenaire).
    if (!doc.country && req.user.country) doc.country = req.user.country;

    doc.status = "soumis";
    await doc.save();
    await addAudit(doc._id, "DOSSIER_SOUMIS", req.user.id, "Candidature soumise par le partenaire");

    // Best-effort : si un prospect CRM existait déjà pour cet email (démarché
    // avant son inscription), on le rattache automatiquement au vrai dossier.
    autoLinkProspect({
      email: req.user.email,
      userId: req.user.id,
      businessId: doc.businessId,
      onboardingId: doc._id,
    }).catch(nonBloquant("partnerOnboardingController"));

    const admins = await User.find({ role: "admin", isActive: true }).limit(0).select("_id").lean();
    for (const admin of admins) {
      await notify(admin._id,
        "📋 Nouvelle candidature Founding Partner",
        `${applicantDisplayName(doc, req.user)} (réf. ${doc.referenceNumber}) a soumis sa candidature au programme Founding Partner.`
      );
    }

    res.json({ success: true, status: "soumis", referenceNumber: doc.referenceNumber });
  } catch (err) {
    logger.error("submitApplication:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/sign-loi ────────────────────────────────────
export const signLOI = async (req, res) => {
  try {
    const { signerName, signerPosition } = req.body;
    if (!signerName?.trim()) return res.status(400).json({ message: "Le nom du signataire est requis." });

    const businessId = await resolveBusinessIdForRead(req);
    const doc = businessId ? await PartnerOnboarding.findOne({ userId: req.user.id, businessId }) : null;
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });
    if (doc.status !== "loi_envoyee") {
      return res.status(400).json({ message: "La LOI n'est pas disponible pour signature." });
    }

    doc.loi.signedAt = new Date();
    doc.loi.signerName = signerName.trim();
    doc.loi.signerPosition = signerPosition?.trim() || "";
    doc.loi.signatureIp = req.ip || "unknown";
    doc.loi.signatureUserAgent = req.headers["user-agent"] || "";
    doc.loi.documentHash = crypto.createHash("sha256").update(doc.loi.content || "").digest("hex");
    doc.loi.signingToken = null;
    doc.loi.signingTokenExpires = null;
    doc.status = "loi_signee";
    await doc.save();

    await addAudit(doc._id, "LOI_SIGNEE", req.user.id, `Signé par: ${signerName}`);

    // Enchaîne immédiatement sur l'Accord — un seul lien/une seule visite du
    // tableau de bord suffit pour signer les deux documents à la suite.
    let chained = false;
    try {
      await autoGenerateAgreement(doc);
      chained = true;
      await addAudit(doc._id, "ACCORD_ENVOYE", null, "Généré automatiquement après signature de la LOI");
    } catch (agrErr) {
      logger.error("autoGenerateAgreement (signLOI):", agrErr.message);
    }

    await notify(doc.userId,
      chained ? "✅ LOI signée — Signez maintenant l'Accord" : "✅ LOI signée — Accord de partenariat en cours",
      chained
        ? "Votre Lettre d'Intention a été signée avec succès. Votre Accord de Partenariat Fondateur est prêt : signez-le dès maintenant depuis votre tableau de bord."
        : "Votre Lettre d'Intention a été signée avec succès. Notre équipe prépare votre Accord de Partenariat Fondateur.",
      null, false, true, // skipEmail : dispatch.loiSigned envoie déjà un email dédié juste en dessous
    );

    dispatch.loiSigned(req.user.email, req.user.id, {
      firstName:   req.user.firstName,
      companyName: doc.companyInfo?.legalName,
      loiRef:      doc.referenceNumber,
    }).catch((e) => logger.error("dispatch.loiSigned:", e.message));

    const admins = await User.find({ role: "admin", isActive: true }).limit(0).select("_id").lean();
    for (const admin of admins) {
      await notify(admin._id, "LOI signée",
        chained
          ? `${applicantDisplayName(doc, req.user)} (${doc.referenceNumber}) a signé la LOI. Accord généré automatiquement et en attente de signature.`
          : `${applicantDisplayName(doc, req.user)} (${doc.referenceNumber}) a signé la LOI. Veuillez envoyer l'Accord de Partenariat.`
      );
    }

    res.json({ success: true, status: doc.status });
  } catch (err) {
    logger.error("signLOI:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/sign-agreement ──────────────────────────────
export const signAgreement = async (req, res) => {
  try {
    const { signerName, signerPosition } = req.body;
    if (!signerName?.trim()) return res.status(400).json({ message: "Le nom du signataire est requis." });

    const businessId = await resolveBusinessIdForRead(req);
    const doc = businessId ? await PartnerOnboarding.findOne({ userId: req.user.id, businessId }) : null;
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });
    if (doc.status !== "accord_envoye") {
      return res.status(400).json({ message: "L'accord n'est pas disponible pour signature." });
    }

    const now = new Date();
    doc.agreement.signedAt = now;
    doc.agreement.signerName = signerName.trim();
    doc.agreement.signerPosition = signerPosition?.trim() || "";
    doc.agreement.signatureIp = req.ip || "unknown";
    doc.agreement.signatureUserAgent = req.headers["user-agent"] || "";
    doc.agreement.documentHash = crypto.createHash("sha256").update(doc.agreement.content || "").digest("hex");
    doc.agreement.signingToken = null;
    doc.agreement.signingTokenExpires = null;
    doc.commissions.lockedAt = now;
    doc.status = "accord_signe";
    doc.isFoundingPartner = true;
    await doc.save();

    // Activer le partenaire comme Founding Partner + synchroniser KYC,
    // Certification et Vérification Partenaire (voir cascadeFoundingPartnerApproval).
    await User.findByIdAndUpdate(doc.userId, { $set: { isFounder: true } });
    await cascadeFoundingPartnerApproval(doc);
    // Espace Pro offert : classement Pro immédiat sur ses annonces.
    await synchroniserRangAnnonces(doc.userId).catch(nonBloquant("partnerOnboarding.rang"));

    await addAudit(doc._id, "ACCORD_SIGNE", req.user.id, `Signé par: ${signerName} — Commissions verrouillées`);

    await notify(doc.userId,
      "🎉 Bienvenue dans le programme Founding Partner VIT AUTO !",
      `Félicitations ! Votre accord de partenariat fondateur a été signé. Votre badge exclusif "Founding Partner" est maintenant actif. Commissions : Location ${doc.commissions.location}% / Vente ${doc.commissions.vente}%.`,
      "/partner-pms", true, true, // skipEmail : dispatch.agreementSigned envoie déjà un email dédié juste en dessous
    );

    dispatch.agreementSigned(req.user.email, req.user.id, {
      firstName:      req.user.firstName,
      companyName:    doc.companyInfo?.legalName,
      commissionRate: doc.commissions.location,
      networkRate:    doc.commissions.vente,
      dashboardUrl:   `${APP_URL}/partner-pms`,
    }).catch((e) => logger.error("dispatch.agreementSigned:", e.message));

    res.json({
      success: true,
      status: "accord_signe",
      commissions: {
        location: doc.commissions.location,
        vente: doc.commissions.vente,
        chauffeur: doc.commissions.chauffeur,
      },
    });
  } catch (err) {
    logger.error("signAgreement:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ════════════════════════════════════════════════════════════════════════════════
// ROUTES ADMIN
// ════════════════════════════════════════════════════════════════════════════════

// ── GET /api/partner-onboarding/admin/list ───────────────────────────────────
export const adminList = async (req, res) => {
  try {
    const { status, partnerType, crmStatus, search, page = 1, limit = 20 } = req.query;
    const VALID_STATUS      = ["brouillon","soumis","en_review","loi_envoyee","loi_signee","accord_envoye","accord_signe","actif","rejete","info_demandee"];
    // Doit correspondre exactement à l'enum PartnerOnboarding.partnerType —
    // "founding"/"standard" ne matchaient aucune valeur réelle, rendant ce
    // filtre inopérant en silence (bug réel trouvé en audit).
    const VALID_PARTNER_TYPE = ["agence_location","concessionnaire","importateur_exportateur","chauffeur_professionnel","expert_auto","transitaire_logistique","financement","assurance","inspecteur_vehicles"];
    const VALID_CRM_STATUS  = ["interested","reserved","verified","active","inactive"];
    const filter = {};
    if (status      && VALID_STATUS.includes(status))           filter.status = status;
    if (partnerType && VALID_PARTNER_TYPE.includes(partnerType)) filter.partnerType = partnerType;
    if (crmStatus   && VALID_CRM_STATUS.includes(crmStatus))    filter["adminCRM.crmStatus"] = crmStatus;
    if (search) {
      const safe = escapeRegex(String(search).slice(0, 100));
      filter["companyInfo.legalName"] = { $regex: safe, $options: "i" };
    }

    // Comptes partenaire SANS AUCUN dossier Founding Partner — invisibles
    // autrement dans cette liste (aucun PartnerOnboarding n'existe pour eux,
    // applyToProgram étant un clic explicite jamais automatique). Bug réel
    // corrigé (audit) : la version précédente ne partait que des entités
    // PartnerBusiness déjà créées, ratant tout partenaire n'ayant même jamais
    // créé d'entité — ensureDefaultPartnerBusiness n'étant appelé qu'à la
    // candidature (applyToProgram) ou depuis "Mes entités", un partenaire qui
    // n'a fait ni l'un ni l'autre (ex: juste publié une annonce) n'a AUCUNE
    // PartnerBusiness et restait invisible même après ce premier correctif.
    // On part donc de User (role partenaire) directement, ce qui couvre aussi
    // ce cas. Fusionné uniquement en l'absence de filtre (aucun de
    // status/partnerType/crmStatus/search n'a de sens pour un compte qui n'a
    // pas encore de dossier), pour que la vue "tout voir" de l'admin les
    // retrouve et puisse les relancer — demande explicite. Voir
    // combinePaginated pour la pagination correcte à travers les deux sources
    // (bug réel trouvé en audit : les orphelins n'étaient jamais paginés et se
    // répétaient identiques sur chaque page, "Charger plus" ne montrant jamais
    // les dossiers réels suivants).
    const includeOrphans = !status && !partnerType && !crmStatus && !search;
    let existingUserIds = null;

    const primaryTotal = await PartnerOnboarding.countDocuments(filter);
    let orphanTotal = 0;
    if (includeOrphans) {
      existingUserIds = await PartnerOnboarding.distinct("userId");
      orphanTotal = await User.countDocuments({ role: "partenaire", _id: { $nin: existingUserIds } });
    }

    const { items: allDocs, total: allTotal } = await combinePaginated({
      page, limit, primaryTotal, orphanTotal,
      // Le tableau de bord Founding Partner (AdminPanel.jsx) demande limit=100
      // pour tout charger d'un coup (pas de pagination dans cet onglet) — le
      // plafond à 50 le coupait silencieusement en deux, cachant la moitié des
      // dossiers à l'admin dès que leur nombre dépassait 50 (bug réel).
      fetchPrimaryPage: (skip, lim) => PartnerOnboarding.find(filter)
        .populate("userId", "firstName lastName email phone profilePhoto certificationBadge country")
        .populate("businessId", "companyName country ville")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Math.min(lim, 200))
        .lean({ virtuals: true }),
      fetchOrphanPage: includeOrphans ? async (skip, lim) => {
        const orphanUsers = await User.find({ role: "partenaire", _id: { $nin: existingUserIds } })
          .select("firstName lastName email phone profilePhoto certificationBadge country createdAt")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(lim)
          .lean();
        if (!orphanUsers.length) return [];

        const orphanUserIds = orphanUsers.map((u) => u._id);
        // Entité par défaut si elle existe déjà (créée via "Mes entités" sans
        // jamais avoir candidaté) — sinon la ligne reste rattachée au User
        // directement (voir adminRelaunchBusiness, qui gère les deux cas).
        const businesses = await PartnerBusiness.find({ owner: { $in: orphanUserIds } })
          .select("owner companyName country ville isDefault createdAt")
          .sort({ isDefault: -1, createdAt: 1 })
          .lean();
        const businessByOwner = new Map();
        for (const b of businesses) {
          const key = b.owner.toString();
          if (!businessByOwner.has(key)) businessByOwner.set(key, b);
        }

        return orphanUsers.map((u) => {
          const biz = businessByOwner.get(u._id.toString());
          const companyName = biz?.companyName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || "Partenaire VIT AUTO";
          return {
            _id:              biz?._id || u._id,
            noDossier:        true,
            hasBusiness:      !!biz,
            status:           "aucun_dossier",
            referenceNumber:  null,
            userId:           { _id: u._id, firstName: u.firstName, lastName: u.lastName, email: u.email, phone: u.phone, profilePhoto: u.profilePhoto, certificationBadge: u.certificationBadge, country: u.country },
            businessId:       biz ? { _id: biz._id, companyName: biz.companyName, country: biz.country, ville: biz.ville } : null,
            companyInfo:      { legalName: companyName, registrationCountry: biz?.country || u.country || null },
            partnerType:      null,
            activity:         null,
            legalEntityType:  null,
            isFoundingPartner: false,
            commissions:      {},
            createdAt:        biz?.createdAt || u.createdAt,
            updatedAt:        biz?.createdAt || u.createdAt,
          };
        });
      } : undefined,
    });

    res.json({ onboardings: allDocs, total: allTotal, page: Number(page), limit: Number(limit) });
  } catch (err) {
    logger.error("adminList:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-onboarding/admin/stats ──────────────────────────────────
export const adminStats = async (req, res) => {
  try {
    const [total, byStatus, byType, founders] = await Promise.all([
      PartnerOnboarding.countDocuments(),
      PartnerOnboarding.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      PartnerOnboarding.aggregate([{ $group: { _id: "$partnerType", count: { $sum: 1 } } }]),
      PartnerOnboarding.countDocuments({ status: { $in: ["accord_signe", "actif"] } }),
    ]);

    res.json({
      total,
      activeFounders: founders,
      byStatus:  Object.fromEntries(byStatus.map((x) => [x._id, x.count])),
      byType:    Object.fromEntries(byType.map((x)   => [x._id, x.count])),
    });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/partner-onboarding/admin/:id ────────────────────────────────────
export const adminGetOne = async (req, res) => {
  try {
    const doc = await PartnerOnboarding.findById(req.params.id)
      .populate("userId", "firstName lastName email phone profilePhoto certificationBadge kycStatus createdAt")
      .populate("businessId", "companyName country ville isConcessionnaire")
      .populate("adminReview.reviewedBy", "firstName lastName email")
      .populate("auditLog.performedBy", "firstName lastName")
      .lean({ virtuals: true });
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });
    res.json({ onboarding: doc });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/admin/:id/approve ───────────────────────────
export const adminApprove = async (req, res) => {
  try {
    const { note } = req.body;
    const doc = await PartnerOnboarding.findById(req.params.id)
      .populate("userId", "firstName lastName email");
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });
    // "rejete" accepté : un rejet par erreur (mauvaise ligne cliquée) était
    // définitif — le partenaire ne pouvait plus resoumettre (« déjà soumis ») et
    // l'admin n'avait plus aucun bouton. Le dossier n'était réparable qu'en
    // base. Approuver depuis "rejete" est la correction naturelle.
    if (!["soumis", "en_review", "rejete"].includes(doc.status)) {
      return res.status(400).json({ message: "Ce dossier n'est pas en attente de validation." });
    }

    const user = doc.userId;
    const refDate = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

    const loiContent = await generateLOI(doc, user, refDate, { langue: langueDocuments(doc, user) });
    const loiToken = crypto.randomBytes(32).toString("hex");

    doc.loi.content             = loiContent;
    doc.loi.sentAt              = new Date();
    doc.loi.signingToken        = loiToken;
    doc.loi.signingTokenExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 jours
    doc.status    = "loi_envoyee";
    doc.adminReview = {
      reviewedBy: req.user.id,
      reviewedAt: new Date(),
      decision:   "approved",
      note:       note || "",
    };
    await doc.save();

    await addAudit(doc._id, "CANDIDATURE_APPROUVEE", req.user.id, note || "Candidature approuvée — LOI générée et envoyée");

    // Notification in-app
    const partnerId = doc.userId._id || doc.userId;
    await notify(partnerId,
      "✅ Candidature approuvée — Signez votre LOI",
      `Félicitations ${user.firstName} ! Votre candidature a été approuvée. Vous avez reçu un email avec votre LOI et un lien sécurisé pour la signer.`,
      null, false, true, // skipEmail : dispatch.loiReady envoie déjà un email dédié juste en dessous
    );

    // Email avec PDF via queue (non-bloquant)
    const signLink = `${APP_URL}/sign/${loiToken}`;
    dispatch.loiReady(
      String(user._id || doc.userId),
      user.email,
      user.firstName,
      applicantDisplayName(doc, user),
      loiContent,
      doc.referenceNumber,
      signLink,
      doc.loi.signingTokenExpires,
    ).catch((e) => logger.error("dispatch.loiReady:", e.message));

    res.json({ success: true, status: "loi_envoyee", referenceNumber: doc.referenceNumber, signLink });
  } catch (err) {
    logger.error("adminApprove:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/admin/:id/send-agreement ────────────────────
export const adminSendAgreement = async (req, res) => {
  try {
    const doc = await PartnerOnboarding.findById(req.params.id)
      .populate("userId", "firstName lastName email");
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });
    if (doc.status !== "loi_signee") {
      return res.status(400).json({ message: "La LOI doit être signée avant d'envoyer l'accord." });
    }

    const user = doc.userId;
    const refDate = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
    const agreementContent = await generateAgreement(doc, user, refDate, { langue: langueDocuments(doc, user) });
    const agrToken = crypto.randomBytes(32).toString("hex");

    doc.agreement.content             = agreementContent;
    doc.agreement.sentAt              = new Date();
    doc.agreement.signingToken        = agrToken;
    doc.agreement.signingTokenExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    doc.status = "accord_envoye";
    await doc.save();

    await addAudit(doc._id, "ACCORD_ENVOYE", req.user.id, "Founding Partner Agreement généré et envoyé");

    // Notification in-app
    const partnerId = doc.userId._id || doc.userId;
    await notify(partnerId,
      "📄 Accord de Partenariat Fondateur disponible",
      "Votre Accord est prêt. Vous avez reçu un email avec le document PDF et un lien sécurisé pour signer et activer votre statut Founding Partner.",
      null, false, true, // skipEmail : dispatch.agreementReady envoie déjà un email dédié juste en dessous
    );

    // Email avec PDF via queue (non-bloquant)
    const signLink = `${APP_URL}/sign/${agrToken}`;
    dispatch.agreementReady(
      String(user._id || doc.userId),
      user.email,
      user.firstName,
      applicantDisplayName(doc, user),
      agreementContent,
      doc.referenceNumber,
      signLink,
      doc.agreement.signingTokenExpires,
    ).catch((e) => logger.error("dispatch.agreementReady:", e.message));

    res.json({ success: true, status: "accord_envoye", signLink });
  } catch (err) {
    logger.error("adminSendAgreement:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/admin/:id/resend-documents ──────────────────
// Renvoie un lien de signature FRAIS pour le document actuellement en attente
// (LOI si loi_envoyee, Accord si accord_envoye) dans UN seul email — corrige
// deux angles morts réels : (1) aucune action n'existait pour renvoyer une LOI
// dont le lien a expiré/cassé une fois l'email initial envoyé (adminApprove ne
// peut pas être rejoué : il exige status "soumis"/"en_review") ; (2) le bouton
// "Renvoyer l'accord" affiché à l'état accord_envoye appelait adminSendAgreement,
// qui exige status "loi_signee" — donc échouait TOUJOURS une fois l'accord déjà
// envoyé une première fois. Ne régénère pas le contenu du document (déjà stocké
// en base), seulement le token/l'expiration — donc pas de PDF à reconstruire.
export const adminResendDocuments = async (req, res) => {
  try {
    const doc = await PartnerOnboarding.findById(req.params.id)
      .populate("userId", "firstName lastName email");
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });
    if (!["loi_envoyee", "accord_envoye"].includes(doc.status)) {
      return res.status(400).json({ message: "Aucune signature en attente pour ce dossier." });
    }

    const user = doc.userId;
    if (!user?.email) return res.status(400).json({ message: "Ce partenaire n'a pas d'email valide." });

    const isLoiStep = doc.status === "loi_envoyee";
    const token = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const signLink = `${APP_URL}/sign/${token}`;

    if (isLoiStep) {
      doc.loi.signingToken = token;
      doc.loi.signingTokenExpires = expires;
      doc.loi.sentAt = new Date();
    } else {
      doc.agreement.signingToken = token;
      doc.agreement.signingTokenExpires = expires;
      doc.agreement.sentAt = new Date();
    }
    await doc.save();

    await addAudit(doc._id, "DOCUMENTS_RENVOYES", req.user.id,
      `Lien de signature (${isLoiStep ? "LOI" : "Accord"}) régénéré et renvoyé par email`);

    const partnerId = user._id || doc.userId;
    await notify(partnerId,
      "✍️ Signature en attente",
      `Un nouveau lien sécurisé pour signer votre ${isLoiStep ? "Lettre d'Intention" : "Accord de Partenariat Fondateur"} vous a été envoyé par email.`,
      "/partner-onboarding", false, true, // skipEmail : dispatch.documentsReadyReminder envoie déjà un email dédié juste en dessous
    );

    dispatch.documentsReadyReminder(String(partnerId), user.email, {
      firstName:       user.firstName,
      companyName:     applicantDisplayName(doc, user),
      referenceNumber: doc.referenceNumber,
      loiUrl:          isLoiStep ? signLink : null,
      agreementUrl:    isLoiStep ? null : signLink,
      expiresAt:       expires,
    }).catch((e) => logger.error("dispatch.documentsReadyReminder:", e.message));

    res.json({ success: true, status: doc.status, signLink });
  } catch (err) {
    logger.error("adminResendDocuments:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/admin/relaunch-business/:businessId ─────────
// Relance manuelle pour un compte partenaire SANS AUCUN dossier Founding
// Partner (voir les lignes "orphanRows" de adminList) — équivalent déclenché
// par l'admin de la relance automatique checkPartnerBusinessesWithoutOnboarding.
// Il n'existe encore ni LOI ni Accord à renvoyer (rien n'a jamais été soumis) :
// la seule action possible est d'inviter le partenaire à démarrer sa candidature.
export const adminRelaunchBusiness = async (req, res) => {
  try {
    let business = await PartnerBusiness.findById(req.params.businessId)
      .populate("owner", "firstName lastName email role");

    // Bug réel corrigé (audit) : adminList envoie désormais l'ID du User lui-
    // même (pas d'une PartnerBusiness) pour un partenaire n'en ayant jamais
    // créé une — le cas le plus dépourvu (ex: partenaire n'ayant que publié
    // une annonce, sans jamais passer par "Mes entités" ni candidater). On
    // lui crée sa fiche minimale à la volée (même utilitaire que
    // applyToProgram, ensureDefaultPartnerBusiness) pour pouvoir envoyer la
    // relance — jamais de création à la simple LISTE (adminList), seulement
    // ici, sur une action explicite de l'admin.
    if (!business) {
      const user = await User.findById(req.params.businessId);
      if (user?.role === "partenaire") {
        const created = await ensureDefaultPartnerBusiness(user);
        business = await PartnerBusiness.findById(created._id).populate("owner", "firstName lastName email role");
      }
    }

    if (!business) return res.status(404).json({ message: "Entité introuvable." });
    if (business.owner?.role !== "partenaire") {
      return res.status(400).json({ message: "Le propriétaire de cette entité n'est pas un compte partenaire." });
    }
    const alreadyStarted = await PartnerOnboarding.exists({ businessId: business._id });
    if (alreadyStarted) {
      return res.status(400).json({ message: "Cette entité a déjà un dossier Founding Partner — utilisez le renvoi de documents." });
    }
    if (!business.owner.email) {
      return res.status(400).json({ message: "Ce partenaire n'a pas d'email valide." });
    }
    // Offre fermée (date de fin ou interrupteur) : plus proposée, donc plus relancée.
    if (!(await etatOffre()).ouverte) {
      return res.status(400).json({ message: "L'Offre Partenaire est fermée : aucune relance à envoyer." });
    }

    const { sendReminder } = await import("../utils/partnerReminders.js");
    await sendReminder({
      userId:      business.owner._id,
      companyName: business.companyName,
      missingDocs: ["Candidature à l'Offre Partenaire (facultative : Espace Pro offert 12 mois et commission réduite), jamais démarrée pour cette entité"],
      portalPath:  "/partner-onboarding",
    });
    await PartnerBusiness.updateOne({ _id: business._id }, { $set: { lastReminderSentAt: new Date() } });

    res.json({ success: true });
  } catch (err) {
    logger.error("adminRelaunchBusiness:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/admin/:id/reject ────────────────────────────
export const adminReject = async (req, res) => {
  try {
    const { note } = req.body;
    if (!note?.trim()) return res.status(400).json({ message: "Une note de rejet est requise." });

    const doc = await PartnerOnboarding.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    doc.status = "rejete";
    doc.adminReview = {
      reviewedBy: req.user.id,
      reviewedAt: new Date(),
      decision:   "rejected",
      note:       note.trim(),
    };
    await doc.save();

    await addAudit(doc._id, "CANDIDATURE_REJETEE", req.user.id, note);
    await notify(doc.userId,
      "Candidature non retenue",
      `Après examen de votre dossier, votre candidature n'a pas été retenue. Motif : ${note}. N'hésitez pas à nous contacter pour plus d'informations.`
    );

    res.json({ success: true, status: "rejete" });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/admin/:id/request-info ──────────────────────
export const adminRequestInfo = async (req, res) => {
  try {
    const { infoRequested } = req.body;
    if (!infoRequested?.trim()) return res.status(400).json({ message: "Précisez les informations demandées." });

    const doc = await PartnerOnboarding.findById(req.params.id)
      .populate("userId", "firstName lastName email");
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    // Garde de statut absente : appelée sur un dossier "actif" ou déjà signé,
    // cette action rembobinait un Founding Partner en "info_demandee".
    // "rejete" est volontairement accepté : c'est la seconde voie de sortie
    // d'un rejet (le partenaire peut alors resoumettre, submitApplication
    // acceptant "info_demandee").
    if (!["soumis", "en_review", "info_demandee", "rejete"].includes(doc.status)) {
      return res.status(409).json({ message: `Action impossible sur un dossier au statut « ${doc.status} ».` });
    }

    const partner = doc.userId;
    doc.status = "info_demandee";
    doc.adminReview.infoRequested = infoRequested.trim();
    doc.adminReview.reviewedBy    = req.user.id;
    doc.adminReview.reviewedAt    = new Date();
    await doc.save();

    await addAudit(doc._id, "INFO_DEMANDEE", req.user.id, infoRequested);

    const partnerId = partner._id || partner;
    await notify(partnerId,
      "📝 Informations complémentaires requises",
      `Notre équipe a besoin d'informations supplémentaires pour traiter votre candidature : ${infoRequested}. Mettez à jour votre dossier et resoumettez.`,
      null, false, true, // skipEmail : dispatch.foundingPartnerInfoRequested envoie déjà un email dédié juste en dessous (si partner.email)
    );

    // Email — un partenaire resté en "brouillon" ne consulte pas forcément le
    // site : une notification in-app seule (comportement précédent) ne le
    // touche jamais s'il n'est pas déjà connecté.
    if (partner?.email) {
      dispatch.foundingPartnerInfoRequested(partner.email, String(partnerId), {
        firstName:       partner.firstName,
        companyName:     doc.companyInfo?.legalName,
        infoRequested:   infoRequested.trim(),
        referenceNumber: doc.referenceNumber,
      }).catch((e) => logger.error("dispatch.foundingPartnerInfoRequested:", e.message));
    }

    res.json({ success: true, status: "info_demandee" });
  } catch (err) {
    logger.error("adminRequestInfo:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-onboarding/admin/:id/status ───────────────────────────
export const adminUpdateStatus = async (req, res) => {
  try {
    const VALID = ["brouillon", "soumis", "en_review", "loi_envoyee", "loi_signee", "accord_envoye", "accord_signe", "actif", "rejete", "info_demandee"];
    const { status, note } = req.body;
    if (!VALID.includes(status)) return res.status(400).json({ message: "Statut invalide." });

    const doc = await PartnerOnboarding.findByIdAndUpdate(
      req.params.id,
      { $set: { status, updatedAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    await addAudit(doc._id, "STATUT_MODIFIE", req.user.id, `Statut → ${status}${note ? ` (${note})` : ""}`);
    res.json({ success: true, status });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/partner-onboarding/admin/:id/crm ──────────────────────────────
export const adminUpdateCRM = async (req, res) => {
  try {
    const VALID_CRM_STATUS   = ["interested", "reserved", "verified", "active", "inactive"];
    const VALID_CHANNELS     = ["whatsapp", "wechat", "email", "phone", "meeting", "other", ""];
    const VALID_PRIORITY     = ["high", "medium", "low"];

    const {
      crmStatus, lastContactDate, lastContactChannel,
      nextFollowUpDate, internalNotes, priority,
    } = req.body;

    const parseSafeDate = (val) => {
      if (!val || typeof val !== "string" || val.length > 50) return null;
      const d = new Date(val);
      return isNaN(d.getTime()) ? null : d;
    };

    const update = {};
    if (crmStatus         !== undefined && VALID_CRM_STATUS.includes(crmStatus))   update["adminCRM.crmStatus"]          = crmStatus;
    if (lastContactDate   !== undefined) update["adminCRM.lastContactDate"]   = parseSafeDate(lastContactDate);
    if (lastContactChannel !== undefined && VALID_CHANNELS.includes(lastContactChannel)) update["adminCRM.lastContactChannel"] = lastContactChannel;
    if (nextFollowUpDate  !== undefined) update["adminCRM.nextFollowUpDate"]  = parseSafeDate(nextFollowUpDate);
    if (internalNotes     !== undefined) update["adminCRM.internalNotes"]     = String(internalNotes).slice(0, 2000);
    if (priority          !== undefined && VALID_PRIORITY.includes(priority)) update["adminCRM.priority"] = priority;
    if (Object.keys(update).length === 0)
      return res.status(400).json({ message: "Aucune donnée CRM valide fournie." });

    update.updatedAt = new Date();

    const doc = await PartnerOnboarding.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { returnDocument: "after", select: "adminCRM companyInfo.legalName" }
    );
    if (!doc) return res.status(404).json({ message: "Dossier introuvable." });

    await addAudit(doc._id, "CRM_UPDATED", req.user.id, `crmStatus=${doc.adminCRM.crmStatus}`);
    res.json({ success: true, adminCRM: doc.adminCRM });
  } catch (err) {
    logger.error("adminUpdateCRM:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ════════════════════════════════════════════════════════════════════════════════
// SIGNATURE PAR LIEN SÉCURISÉ (public — sans authentification)
// ════════════════════════════════════════════════════════════════════════════════

// ── GET /api/partner-onboarding/sign-token/:token ─────────────────────────────
export const verifySigningToken = async (req, res) => {
  try {
    const { token } = req.params;
    if (!token || token.length < 32) return res.status(400).json({ valid: false, message: "Token invalide." });
    const now = new Date();

    // Chercher LOI
    let doc = await PartnerOnboarding.findOne({
      "loi.signingToken": token,
      "loi.signingTokenExpires": { $gt: now },
    }).populate("userId", "firstName lastName email").lean();

    if (doc) {
      return res.json({
        valid:           true,
        type:            "loi",
        referenceNumber: doc.referenceNumber,
        content:         doc.loi.content,
        companyName:     doc.companyInfo?.legalName || "—",
        partnerName:     `${doc.userId?.firstName || ""} ${doc.userId?.lastName || ""}`.trim(),
        alreadySigned:   !!doc.loi.signedAt,
      });
    }

    // Chercher Accord
    doc = await PartnerOnboarding.findOne({
      "agreement.signingToken": token,
      "agreement.signingTokenExpires": { $gt: now },
    }).populate("userId", "firstName lastName email").lean();

    if (doc) {
      return res.json({
        valid:           true,
        type:            "agreement",
        referenceNumber: doc.referenceNumber,
        content:         doc.agreement.content,
        companyName:     doc.companyInfo?.legalName || "—",
        partnerName:     `${doc.userId?.firstName || ""} ${doc.userId?.lastName || ""}`.trim(),
        alreadySigned:   !!doc.agreement.signedAt,
        commissions:     doc.commissions,
      });
    }

    res.status(404).json({ valid: false, message: "Lien invalide ou expiré. Contactez votre responsable VIT AUTO." });
  } catch (err) {
    logger.error("verifySigningToken:", err);
    res.status(500).json({ valid: false, message: "Erreur serveur." });
  }
};

// ── POST /api/partner-onboarding/sign-by-token/:token ─────────────────────────
export const signByToken = async (req, res) => {
  try {
    const { token } = req.params;
    const { signerName, signerPosition } = req.body;
    if (!signerName?.trim()) return res.status(400).json({ message: "Le nom du signataire est requis." });

    const now = new Date();
    const ip  = req.ip || "unknown";
    const ua  = req.headers["user-agent"] || "";

    // ── Essayer LOI ──────────────────────────────────────────────────────────
    let doc = await PartnerOnboarding.findOne({
      "loi.signingToken": token,
      "loi.signingTokenExpires": { $gt: now },
      "loi.signedAt": null,
    });

    if (doc) {
      if (doc.status !== "loi_envoyee") {
        return res.status(400).json({ message: "Ce document ne peut plus être signé." });
      }
      const hash = crypto.createHash("sha256").update(doc.loi.content || "").digest("hex");
      doc.loi.signedAt             = now;
      doc.loi.signerName           = signerName.trim();
      doc.loi.signerPosition       = signerPosition?.trim() || "";
      doc.loi.signatureIp          = ip;
      doc.loi.signatureUserAgent   = ua;
      doc.loi.documentHash         = hash;
      doc.loi.signingToken         = null;
      doc.loi.signingTokenExpires  = null;
      doc.status = "loi_signee";
      await doc.save();

      await addAudit(doc._id, "LOI_SIGNEE_PAR_LIEN", null, `Via lien sécurisé — IP: ${ip}`);

      // Enchaîne immédiatement sur l'Accord en réutilisant EXACTEMENT le même
      // token/lien — le partenaire n'a besoin que d'un seul lien envoyé par email
      // pour signer la LOI puis, dans la foulée, l'Accord de Partenariat.
      let chained = false;
      try {
        await autoGenerateAgreement(doc, token);
        chained = true;
        await addAudit(doc._id, "ACCORD_ENVOYE", null, "Généré automatiquement après signature de la LOI (lien combiné)");
      } catch (agrErr) {
        logger.error("autoGenerateAgreement (signByToken):", agrErr.message);
      }

      await notify(doc.userId,
        chained ? "✅ LOI signée — Signez maintenant l'Accord" : "✅ LOI signée — Accord en préparation",
        chained
          ? "Votre Lettre d'Intention a été signée via le lien sécurisé. Le même lien vous permet maintenant de signer votre Accord de Partenariat Fondateur."
          : "Votre Lettre d'Intention a été signée via le lien sécurisé. Notre équipe prépare votre Accord de Partenariat Fondateur.",
        null, false, true, // skipEmail : dispatch.loiSigned envoie déjà un email dédié juste en dessous
      );

      const loiSigner = await User.findById(doc.userId).select("email firstName").lean();
      if (loiSigner) {
        dispatch.loiSigned(loiSigner.email, doc.userId, {
          firstName:   loiSigner.firstName,
          companyName: doc.companyInfo?.legalName,
          loiRef:      doc.referenceNumber,
        }).catch((e) => logger.error("dispatch.loiSigned:", e.message));
      }

      const admins = await User.find({ role: "admin", isActive: true }).limit(0).select("_id").lean();
      for (const admin of admins) {
        await notify(admin._id, "LOI signée (lien sécurisé)",
          chained
            ? `${doc.companyInfo?.legalName} (${doc.referenceNumber}) a signé la LOI via le lien email. Accord généré automatiquement sur le même lien.`
            : `${doc.companyInfo?.legalName} (${doc.referenceNumber}) a signé la LOI via le lien email.`);
      }
      return res.json({ success: true, type: "loi", status: doc.status, chained, documentHash: hash });
    }

    // ── Essayer Accord ───────────────────────────────────────────────────────
    doc = await PartnerOnboarding.findOne({
      "agreement.signingToken": token,
      "agreement.signingTokenExpires": { $gt: now },
      "agreement.signedAt": null,
    });

    if (doc) {
      if (doc.status !== "accord_envoye") {
        return res.status(400).json({ message: "Ce document ne peut plus être signé." });
      }
      const hash = crypto.createHash("sha256").update(doc.agreement.content || "").digest("hex");
      doc.agreement.signedAt            = now;
      doc.agreement.signerName          = signerName.trim();
      doc.agreement.signerPosition      = signerPosition?.trim() || "";
      doc.agreement.signatureIp         = ip;
      doc.agreement.signatureUserAgent  = ua;
      doc.agreement.documentHash        = hash;
      doc.agreement.signingToken        = null;
      doc.agreement.signingTokenExpires = null;
      doc.commissions.lockedAt          = now;
      doc.status = "accord_signe";
      doc.isFoundingPartner = true;
      await doc.save();

      await User.findByIdAndUpdate(doc.userId, { $set: { isFounder: true } });
      await cascadeFoundingPartnerApproval(doc);
      await synchroniserRangAnnonces(doc.userId).catch(nonBloquant("partnerOnboarding.rang"));

      await addAudit(doc._id, "ACCORD_SIGNE_PAR_LIEN", null, `Via lien sécurisé — IP: ${ip}`);

      await notify(doc.userId, "🎉 Bienvenue dans le programme Founding Partner VIT AUTO !",
        `Votre accord a été signé. Badge "Founding Partner" activé ! Commissions : Location ${doc.commissions.location}% / Vente ${doc.commissions.vente}%.`,
        "/partner-pms", true, true); // skipEmail : dispatch.agreementSigned envoie déjà un email dédié juste en dessous

      const agreementSigner = await User.findById(doc.userId).select("email firstName").lean();
      if (agreementSigner) {
        dispatch.agreementSigned(agreementSigner.email, doc.userId, {
          firstName:      agreementSigner.firstName,
          companyName:    doc.companyInfo?.legalName,
          commissionRate: doc.commissions.location,
          networkRate:    doc.commissions.vente,
          dashboardUrl:   `${APP_URL}/partner-pms`,
        }).catch((e) => logger.error("dispatch.agreementSigned:", e.message));
      }

      const admins = await User.find({ role: "admin", isActive: true }).limit(0).select("_id").lean();
      for (const admin of admins) {
        await notify(admin._id, "Accord signé (lien sécurisé)",
          `${doc.companyInfo?.legalName} (${doc.referenceNumber}) a signé l'accord. Partenaire Fondateur activé.`);
      }
      return res.json({
        success: true,
        type:    "agreement",
        status:  "accord_signe",
        documentHash: hash,
        commissions:  { location: doc.commissions.location, vente: doc.commissions.vente },
      });
    }

    res.status(404).json({ message: "Lien invalide, expiré ou document déjà signé." });
  } catch (err) {
    logger.error("signByToken:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ════════════════════════════════════════════════════════════════════════════════
// TÉLÉCHARGEMENT PDF (partenaire authentifié)
// ════════════════════════════════════════════════════════════════════════════════

// ── GET /api/partner-onboarding/my/loi/pdf ────────────────────────────────────
export const downloadLOIPDF = async (req, res) => {
  try {
    const businessId = await resolveBusinessIdForRead(req);
    const doc = businessId ? await PartnerOnboarding.findOne({ userId: req.user.id, businessId }).lean() : null;
    if (!doc?.loi?.content) return res.status(404).json({ message: "LOI non disponible." });

    const signBlock = doc.loi.signedAt ? {
      signerName:   doc.loi.signerName,
      signerPosition: doc.loi.signerPosition,
      signedAt:     doc.loi.signedAt,
      documentHash: doc.loi.documentHash,
    } : null;

    const buffer = await buildOnboardingPDFBuffer(
      doc.loi.content,
      "LETTRE D'INTENTION",
      `VA-LOI-${doc.referenceNumber}`,
      signBlock
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="LOI-${doc.referenceNumber}.pdf"`);
    res.send(buffer);
  } catch (err) {
    logger.error("downloadLOIPDF:", err);
    res.status(500).json({ message: "Erreur génération PDF." });
  }
};

// ── GET /api/partner-onboarding/my/agreement/pdf ──────────────────────────────
export const downloadAgreementPDF = async (req, res) => {
  try {
    const businessId = await resolveBusinessIdForRead(req);
    const doc = businessId ? await PartnerOnboarding.findOne({ userId: req.user.id, businessId }).lean() : null;
    if (!doc?.agreement?.content) return res.status(404).json({ message: "Accord non disponible." });

    const signBlock = doc.agreement.signedAt ? {
      signerName:     doc.agreement.signerName,
      signerPosition: doc.agreement.signerPosition,
      signedAt:       doc.agreement.signedAt,
      documentHash:   doc.agreement.documentHash,
    } : null;

    const buffer = await buildOnboardingPDFBuffer(
      doc.agreement.content,
      "ACCORD DE PARTENARIAT FONDATEUR",
      `VA-FPA-${doc.referenceNumber}`,
      signBlock
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="Accord-${doc.referenceNumber}.pdf"`);
    res.send(buffer);
  } catch (err) {
    logger.error("downloadAgreementPDF:", err);
    res.status(500).json({ message: "Erreur génération PDF." });
  }
};

// ════════════════════════════════════════════════════════════════════════════════
// GÉNÉRATEURS DE DOCUMENTS
// ════════════════════════════════════════════════════════════════════════════════

const PARTNER_TYPE_LABELS = {
  agence_location:         "Rental Agency / Agence de Location",
  concessionnaire:         "Dealer / Concessionnaire",
  importateur_exportateur: "Importer & Exporter",
  chauffeur_professionnel: "Professional Driver / Chauffeur Professionnel",
  expert_auto:             "Automotive Expert",
  transitaire_logistique:  "Freight Forwarder & Logistics",
  financement:             "Financing Partner",
  assurance:               "Insurance Partner",
  inspecteur_vehicles:     "Vehicle Inspector",
};

// Libellés français des types de partenaire (documents en français, 2026-12-02).
const PARTNER_TYPE_LABELS_FR = {
  agence_location:         "Agence de location",
  concessionnaire:         "Concessionnaire",
  importateur_exportateur: "Importateur / exportateur",
  chauffeur_professionnel: "Chauffeur professionnel",
  activites_loisirs:       "Activités et loisirs",
  pieces_detachees:        "Pièces détachées",
  expert_auto:             "Expert automobile",
  transitaire_logistique:  "Transitaire et logistique",
  financement:             "Partenaire financement",
  assurance:               "Partenaire assurance",
  inspecteur_vehicles:     "Inspecteur de véhicules",
};

// ── Langue de la lettre d'intention et de l'accord (exploitant, 2026-12-02) ──
// Français pour les partenaires établis au Maroc, en France et dans les pays
// francophones ; anglais pour les autres (exportateurs de Chine, des Émirats…).
// Le document signé est celui généré : sa langue est figée à l'envoi.
const PAYS_DOCUMENTS_FR = new Set([
  "MA", "FR", "BE", "CH", "LU", "MC", "CA", "DZ", "TN", "MR", "SN", "CI", "ML", "BF", "NE", "TG", "BJ",
  "GN", "CM", "GA", "CG", "CD", "CF", "TD", "MG", "DJ", "KM", "BI", "RW", "HT",
]);
export function langueDocuments(doc, user) {
  const code = String(doc?.country || user?.country || "").trim().toUpperCase();
  return PAYS_DOCUMENTS_FR.has(code) ? "fr" : "en";
}

// ── Type de partenaire réellement affiché dans les documents légaux ──────────
// `activity` (Loueur/Vendeur/Exportateur/Chauffeur — voir StepTypeInfo.jsx)
// est le champ canonique choisi en premier dans l'assistant et marqué "*"
// requis ; `partnerType` est l'ancien enum plus détaillé, dont la carte de
// sélection dans l'assistant N'EST PAS marquée requise. Un partenaire ayant
// choisi son activité sans jamais cliquer une carte "Type de partenaire" —
// le cas le plus fréquent — se retrouvait donc avec le partnerType par
// défaut du schéma ("concessionnaire") figé dans sa LOI/son Accord signés,
// même s'il avait choisi "Chauffeur" ou "Exportateur". On dérive donc
// l'affichage depuis l'activité en priorité (le mapping existe déjà,
// ACTIVITY_TO_PARTNER_TYPE) ; seules les catégories spécialisées sans
// équivalent dans ACTIVITIES (assurance, financement, expert auto...)
// continuent de dépendre du partnerType choisi explicitement.
function effectivePartnerType(doc) {
  return (doc.activity && ACTIVITY_TO_PARTNER_TYPE[doc.activity]) || doc.partnerType;
}

// Taux en pourcentage lisible : 0.07 × 100 vaut 7.000000000000001 en virgule
// flottante — un accord ne doit jamais l'imprimer.
const pctTexte = (v) => `${Math.round(v * 10000) / 100}%`;

// Grille unique (exploitant, 2026-10-27) : quand aucun taux fondateur ne
// diffère du standard, la LOI et l'Accord n'annoncent ni « taux
// préférentiel » ni « retour au standard » — deux colonnes identiques
// promettraient une remise qui n'existe pas. Si l'admin fixe un jour un
// tarif fondateur distinct, l'ancienne présentation revient d'elle-même.
const CLES_GRILLE = ["location", "vente", "import_export", "chauffeur", "activite", "piece", "piece_import"];
function grilleFondateurIdentique(config, tier) {
  const fp = config.foundingPartner?.[tier] || {};
  const std = config.commissions?.standard || {};
  return CLES_GRILLE.every((k) => fp[k] == null || fp[k] === std[k]);
}

export async function generateLOI(doc, user, date, { langue = "en" } = {}) {
  const company   = doc.companyInfo?.legalName   || "—";
  const contact   = doc.companyInfo?.mainContact || `${user.firstName || ""} ${user.lastName || ""}`.trim() || "—";
  const position  = doc.companyInfo?.mainContactPosition || "—";
  // Pour un "particulier", registrationCountry n'est jamais collecté (le
  // formulaire cache ce champ — voir StepTypeInfo.jsx, réservé aux
  // professionnel/entreprise) : sans repli, la LOI/l'Accord affichait "—"
  // au lieu du pays réel du partenaire, déjà connu via doc.country
  // (dénormalisé depuis User.country à la candidature).
  const country   = doc.companyInfo?.registrationCountry || doc.country || "—";
  const email     = doc.companyInfo?.email || user.email || "—";
  const partnerTypeValue = effectivePartnerType(doc);
  const typeLabel = PARTNER_TYPE_LABELS[partnerTypeValue] || partnerTypeValue;
  const loiTier   = doc.legalEntityType === "particulier" ? "particulier" : "entreprise";

  // Conditions commerciales lues live depuis PricingConfig (jamais figées dans
  // le texte légal) — reflète exactement ce que pricingEngine.resolveCommissionRate
  // applique réellement à la facturation, même si l'admin les modifie ensuite.
  const config       = await getConfig();
  const fpRate       = config.foundingPartner[loiTier];
  const fpDuration   = config.foundingPartner.durationMonths;
  const stdLocation  = Math.round(config.commissions.standard.location * 100);
  const stdVente     = Math.round(config.commissions.standard.vente * 100);
  // Valeur de l'abonnement offert : prix de la grille fixe du pays du
  // partenaire, dans sa devise, sans conversion (2026-12-03).
  const offreBusiness = await getSubscriptionOffer("business", user?.country || doc.companyInfo?.country || "MA");
  const valeurOfferte = offreBusiness ? formaterMontant(offreBusiness.montant * fpDuration, offreBusiness.devise) : "—";
  const std          = config.commissions.standard;
  const lignesCommission = grilleFondateurIdentique(config, loiTier)
    ? `  ✓  Commission Grid ................... the Pro space (founders and subscribers) grid, charged only on completed transactions:
                                         rental, driver and leisure ${pctTexte(std.location)} · vehicle sales, imported or exported included, ${pctTexte(std.vente)} · spare parts ${pctTexte(std.piece ?? 0.05)} · other eligible import-export transactions ${pctTexte(std.import_export)} (never added) · logistics 0%
                                         (the Free space pays a separate, higher grid from 01/07/2027)`
    : `  ✓  Rental Commission ................. ${pctTexte(fpRate.location)} for ${fpDuration} months, then standard rate (${stdLocation}%)
  ✓  Sales Commission .................. ${pctTexte(fpRate.vente)} for ${fpDuration} months, then standard rate (${stdVente}%)
  ✓  Driver Commission ................. ${doc.commissions?.chauffeur || 10}%`;

  if (langue === "fr") {
    const typeFr = PARTNER_TYPE_LABELS_FR[partnerTypeValue] || typeLabel;
    const lignesFr = grilleFondateurIdentique(config, loiTier)
      ? `  ✓  Grille de commission ............. celle de l'Espace Pro (fondateurs et abonnés), uniquement sur les opérations conclues :
                                         location, chauffeur et loisirs ${pctTexte(std.location)} · vente de véhicules, importés ou exportés compris, ${pctTexte(std.vente)} · pièces détachées ${pctTexte(std.piece ?? 0.05)} · autres opérations d'import-export éligibles ${pctTexte(std.import_export)} (jamais cumulé) · logistique 0 %
                                         (l'Espace Gratuit paie une grille distincte, plus élevée, à partir du 01/07/2027)`
      : `  ✓  Commission location .............. ${pctTexte(fpRate.location)} pendant ${fpDuration} mois, puis taux standard (${stdLocation} %)
  ✓  Commission vente ................. ${pctTexte(fpRate.vente)} pendant ${fpDuration} mois, puis taux standard (${stdVente} %)
  ✓  Commission chauffeur ............. ${doc.commissions?.chauffeur || 10} %`;
    return `LETTRE D'INTENTION — PROGRAMME PARTENAIRE FONDATEUR VIT AUTO
══════════════════════════════════════════════════════════════

Référence  : VA-LOI-${doc.referenceNumber}
Date       : ${date}
Statut     : EN ATTENTE DE LA SIGNATURE DU PARTENAIRE

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ENTRE :

  ${COMPANY.legalName} ${COMPANY.legalForm} — exploitant de la plateforme VIT AUTO
  Société à responsabilité limitée à associé unique, au capital de ${COMPANY.capital}
  RC ${COMPANY.rc} (Tribunal de commerce de Casablanca) · ICE ${COMPANY.ice} · IF ${COMPANY.taxId}
  ${COMPANY_ADDRESS}
  contact@vit-auto.com · vit-auto.com
  Représentée par : ${COMPANY.manager}, fondateur et gérant

  (ci-après « la Plateforme »)

ET :

  ${company}
  Pays d'immatriculation : ${country}
  Représenté(e) par : ${contact} — ${position}
  E-mail de contact : ${email}

  (ci-après « le Partenaire »)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

OBJET

La présente lettre d'intention formalise l'intention commune de VIT AUTO
et de ${company} d'établir une relation de Partenaire Fondateur.

Catégorie de partenaire : ${typeFr}
Programme               : Programme Partenaire Fondateur (Offre Partenaire, facultative)
Référence               : ${doc.referenceNumber}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

AVANTAGES DU PARTENAIRE FONDATEUR

  ✓  Espace Pro offert ................ ${fpDuration} mois (valeur : ${valeurOfferte}) — tous les outils métier, statistiques, 4 mises en avant par mois
${lignesFr}
  ✓  Badge exclusif « Partenaire Fondateur » sur toutes les annonces
  ✓  Classement prioritaire au catalogue  rang Pro pendant ${fpDuration} mois
  ✓  Accès anticipé aux nouveautés ...... toutes les nouvelles fonctions en premier
  ✓  Accompagnement dédié à l'intégration
  ✓  Visibilité ........................ dans tout le Maroc, en 5 langues

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ÉTAPES SUIVANTES

Par la signature de la présente lettre, les deux parties s'engagent à :
  1. Conclure l'Accord Partenaire Fondateur dans un délai de 7 jours ouvrés
  2. Achever l'intégration sur la plateforme et l'activation du profil
  3. Mettre le Partenaire en ligne au catalogue VIT AUTO au lancement de la plateforme

La présente lettre d'intention n'a pas de caractère contraignant ; elle constitue
une déclaration d'intention formelle. Les obligations des parties seront définies
dans l'Accord Partenaire Fondateur.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Pour ${COMPANY.legalName} ${COMPANY.legalForm} (VIT AUTO) :
  ${COMPANY.manager} — fondateur et gérant
  Signé le : ${date}

Pour le Partenaire :
  Signature en attente sur l'espace partenaire sécurisé

─────────────────────────────────────────────────────────────
Référence du document : ${doc.referenceNumber}
VIT AUTO © 2026 · vit-auto.com · contact@vit-auto.com`;
  }

  return `LETTER OF INTENT — VIT AUTO FOUNDING PARTNER PROGRAM
══════════════════════════════════════════════════════════════

Reference  : VA-LOI-${doc.referenceNumber}
Date       : ${date}
Status     : PENDING PARTNER SIGNATURE

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

BETWEEN:

  ${COMPANY.legalName} ${COMPANY.legalForm} — operator of the VIT AUTO platform
  Limited liability company with a sole shareholder, share capital ${COMPANY.capital}
  RC ${COMPANY.rc} (Casablanca Commercial Court) · ICE ${COMPANY.ice} · Tax ID ${COMPANY.taxId}
  ${COMPANY_ADDRESS_EN}
  contact@vit-auto.com · vit-auto.com
  Represented by: ${COMPANY.manager}, Founder & CEO

  (hereinafter "the Platform")

AND:

  ${company}
  Country of Registration: ${country}
  Represented by: ${contact} — ${position}
  Contact email: ${email}

  (hereinafter "the Partner")

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

INTENT

This Letter of Intent formalizes the mutual intention of VIT AUTO
and ${company} to enter into a Founding Partner relationship.

Partner Category : ${typeLabel}
Program          : Founding Partner Program (Partner Offer, optional)
Reference        : ${doc.referenceNumber}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

FOUNDING PARTNER BENEFITS

  ✓  Free Pro Space .................... ${fpDuration} months (value: ${valeurOfferte}) — every trade tool, statistics, 4 boosts a month
${lignesCommission}
  ✓  Exclusive "Founding Partner" Badge  on all listings
  ✓  Priority Catalog Ranking .......... Pro rank for ${fpDuration} months
  ✓  Early Feature Access .............. all new features first
  ✓  Dedicated Onboarding Support ...... hands-on integration
  ✓  Nationwide Visibility ............. across Morocco, in 5 languages

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

NEXT STEPS

Upon signing this LOI, both parties agree to:
  1. Proceed to the Founding Partner Agreement within 7 business days
  2. Complete platform integration and profile activation
  3. Go live in the VIT AUTO catalog at platform launch

This LOI is non-binding but constitutes a formal statement of intent.
All binding obligations will be defined in the Founding Partner Agreement.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

For ${COMPANY.legalName} ${COMPANY.legalForm} (VIT AUTO):
  ${COMPANY.manager} — Founder & CEO, Managing Director
  Signed: ${date}

For the Partner:
  Signature pending via Secure Partner Portal

─────────────────────────────────────────────────────────────
Document Reference: ${doc.referenceNumber}
VIT AUTO © 2026 · vit-auto.com · contact@vit-auto.com`;
}

export async function generateAgreement(doc, user, date, { langue = "en" } = {}) {
  const company   = doc.companyInfo?.legalName   || "—";
  const contact   = doc.companyInfo?.mainContact || `${user.firstName || ""} ${user.lastName || ""}`.trim() || "—";
  const position  = doc.companyInfo?.mainContactPosition || "—";
  // Pour un "particulier", registrationCountry n'est jamais collecté (le
  // formulaire cache ce champ — voir StepTypeInfo.jsx, réservé aux
  // professionnel/entreprise) : sans repli, la LOI/l'Accord affichait "—"
  // au lieu du pays réel du partenaire, déjà connu via doc.country
  // (dénormalisé depuis User.country à la candidature).
  const country   = doc.companyInfo?.registrationCountry || doc.country || "—";
  const regNum    = doc.companyInfo?.registrationNumber  || "—";
  const email     = doc.companyInfo?.email || user.email || "—";
  const partnerTypeValue = effectivePartnerType(doc);
  const typeLabel = PARTNER_TYPE_LABELS[partnerTypeValue] || partnerTypeValue;
  const agrTier   = doc.legalEntityType === "particulier" ? "particulier" : "entreprise";

  // Conditions commerciales lues live depuis PricingConfig — voir generateLOI.
  const config      = await getConfig();
  const fpRate      = config.foundingPartner[agrTier];
  const fpDuration  = config.foundingPartner.durationMonths;
  const stdLocation = Math.round(config.commissions.standard.location * 100);
  const stdVente    = Math.round(config.commissions.standard.vente * 100);
  const stdDrv      = Math.round(config.commissions.standard.chauffeur * 100);
  const drvRate     = doc.commissions?.chauffeur || stdDrv;
  // Vente par demande d'essai (docs/vente-demande-essai.md) : même ligne
  // « vente » de la grille (standard / fondateur) ; fenêtre d'attribution
  // dans PricingConfig.salesLead.
  const leadCfg     = { ...DEFAULT_PRICING_CONFIG.salesLead, ...(config.salesLead || {}) };
  const leadWindow  = leadCfg.attributionDays;
  const stdExport   = Math.round((config.commissions.standard.import_export ?? 0.05) * 100);
  const stdActivite = Math.round((config.commissions.standard.activite ?? 0.15) * 100);
  const fpExport    = Math.round((fpRate.import_export ?? 0.03) * 100);
  const fpActivite  = Math.round((fpRate.activite ?? 0.10) * 100);
  const std         = config.commissions.standard;
  const unique      = grilleFondateurIdentique(config, agrTier);
  const article3 = unique
    ? `3.1  Commission rates — the Founding Partner pays the Pro space grid
     (the one subscribers pay) for the duration of the offer:

     Transaction Type       Rate
     ─────────────────────────────────────────────────────────────────
     Vehicle Rental         ${pctTexte(std.location)}
     Vehicle Sales          ${pctTexte(std.vente)}    imported or exported vehicles included (never ${pctTexte(std.vente)} + ${pctTexte(std.import_export)})
     Spare Parts            ${pctTexte(std.piece ?? 0.05)}    local or export (parts price only, excluding delivery and import charges)
     Import-Export          ${pctTexte(std.import_export)}    eligible general transactions only, never added to the rates above
     Professional Driver    ${pctTexte(std.chauffeur)}
     Activities & Leisure   ${pctTexte(std.activite ?? 0.10)}
     Logistics              no commission at this stage
     Pro Space (Pro plan)   FREE for ${fpDuration} months, then optional

3.2  Each transaction bears a single rate — the one in force when the
     transaction is created. Rates are never cumulated. Rental, driver and
     leisure commissions apply to the service price and to options supplied
     by VIT AUTO only — never to delivery or to options the Partner supplies.

3.3  Agreement signing date: ${date}

3.4  After the offer, without a subscription, the Free space grid applies
     (separate and higher, from 01/07/2027). Transactions already created
     keep their rate.`
    : `3.1  Preferential rate for ${fpDuration} months from the Agreement signing date, then automatic return to the standard rate:

     Transaction Type       Standard Rate   Founding Partner Rate (${fpDuration} months)
     ─────────────────────────────────────────────────────────────────
     Vehicle Rental         ${stdLocation}%             ${pctTexte(fpRate.location)}
     Vehicle Sales          ${stdVente}%              ${pctTexte(fpRate.vente)}
     Export Sales           ${stdExport}%              ${fpExport}%
     Professional Driver    ${stdDrv}%             ${drvRate}%
     Activities & Leisure   ${stdActivite}%             ${fpActivite}%
     Pro Space (Pro plan)   Paid            FREE (${fpDuration} months)

3.2  The Founding Partner rate above applies for the first ${fpDuration} months
     from the Agreement signing date (Article 3.3). From month ${fpDuration + 1}
     onward, the Standard Rate applies automatically, without requiring
     a new agreement or admin action.

3.3  Commission rates locked from Agreement signing date: ${date}

3.4  After the offer, without a subscription, the Free space grid applies
     (separate and higher, from 01/07/2027). Transactions already created
     keep their rate.`;
  const tauxVente = unique
    ? `${pctTexte(std.vente)}`
    : `${pctTexte(fpRate.vente)}
        during the Founding Partner period, then ${stdVente}%`;

  if (langue === "fr") {
    const typeFr = PARTNER_TYPE_LABELS_FR[partnerTypeValue] || typeLabel;
    const article3Fr = unique
      ? `3.1  Taux de commission — le Partenaire Fondateur paie la grille de l'Espace
     Pro (celle des abonnés) pendant la durée de l'offre :

     Type d'opération         Taux
     ─────────────────────────────────────────────────────────────────
     Location de véhicule     ${pctTexte(std.location)}
     Vente de véhicule        ${pctTexte(std.vente)}    véhicules importés ou exportés compris (jamais ${pctTexte(std.vente)} + ${pctTexte(std.import_export)})
     Pièces détachées         ${pctTexte(std.piece ?? 0.05)}    locales ou à l'export (prix des pièces seul, hors livraison et frais d'importation)
     Import-export            ${pctTexte(std.import_export)}    opérations générales éligibles uniquement, jamais cumulé avec les taux ci-dessus
     Chauffeur professionnel  ${pctTexte(std.chauffeur)}
     Activités et loisirs     ${pctTexte(std.activite ?? 0.10)}
     Logistique               aucune commission à ce stade
     Espace Pro (formule Pro) OFFERT pendant ${fpDuration} mois, puis facultatif

3.2  Chaque opération supporte un seul taux : celui en vigueur à la création de
     l'opération. Les taux ne se cumulent jamais. Les commissions de location,
     de chauffeur et de loisirs portent sur le prix de la prestation et sur les
     seules options fournies par VIT AUTO — jamais sur la livraison ni sur les
     options fournies par le Partenaire.

3.3  Date de signature de l'Accord : ${date}

3.4  À l'issue de l'offre, sans abonnement, la grille de l'Espace Gratuit
     s'applique (distincte et plus élevée, à partir du 01/07/2027). Les
     opérations déjà créées gardent leur taux.`
      : `3.1  Taux préférentiel pendant ${fpDuration} mois à compter de la signature de l'Accord, puis retour automatique au taux standard :

     Type d'opération         Taux standard   Taux Partenaire Fondateur (${fpDuration} mois)
     ─────────────────────────────────────────────────────────────────
     Location de véhicule     ${stdLocation} %            ${pctTexte(fpRate.location)}
     Vente de véhicule        ${stdVente} %             ${pctTexte(fpRate.vente)}
     Vente à l'export         ${stdExport} %             ${fpExport} %
     Chauffeur professionnel  ${stdDrv} %            ${drvRate} %
     Activités et loisirs     ${stdActivite} %            ${fpActivite} %
     Espace Pro (formule Pro) Payant          OFFERT (${fpDuration} mois)

3.2  Le taux Partenaire Fondateur ci-dessus s'applique pendant les ${fpDuration} premiers
     mois suivant la signature de l'Accord (article 3.3). À partir du mois ${fpDuration + 1},
     le taux standard s'applique automatiquement, sans nouvel accord ni
     intervention de l'administration.

3.3  Taux de commission figés à la date de signature de l'Accord : ${date}

3.4  À l'issue de l'offre, sans abonnement, la grille de l'Espace Gratuit
     s'applique (distincte et plus élevée, à partir du 01/07/2027). Les
     opérations déjà créées gardent leur taux.`;
    const tauxVenteFr = unique ? `${pctTexte(std.vente)}` : `${pctTexte(fpRate.vente)} pendant la période Partenaire Fondateur, puis ${stdVente} %`;
    return `ACCORD PARTENAIRE FONDATEUR
══════════════════════════════════════════════════════════════

Référence  : VA-FPA-${doc.referenceNumber}
Date       : ${date}
Version    : 1.0
Statut     : EN ATTENTE DE LA SIGNATURE DU PARTENAIRE

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ENTRE :

  ${COMPANY.legalName} ${COMPANY.legalForm} — exploitant de la plateforme VIT AUTO
  Société à responsabilité limitée à associé unique, au capital de ${COMPANY.capital}
  RC ${COMPANY.rc} (Tribunal de commerce de Casablanca) · ICE ${COMPANY.ice} · IF ${COMPANY.taxId}
  ${COMPANY_ADDRESS}
  contact@vit-auto.com · vit-auto.com
  Représentée par : ${COMPANY.manager}, fondateur et gérant
  (ci-après « la Plateforme »)

ET :

  ${company}
  N° d'immatriculation : ${regNum} · Pays : ${country}
  Représenté(e) par : ${contact}, ${position}
  E-mail : ${email}
  (ci-après « le Partenaire »)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ARTICLE 1 — OBJET

Le présent Accord Partenaire Fondateur définit les conditions dans lesquelles
${company} rejoint VIT AUTO en qualité de Partenaire Fondateur et bénéficie
de conditions préférentielles en reconnaissance de son engagement précoce.

ARTICLE 2 — STATUT DE PARTENAIRE FONDATEUR

2.1  Le Partenaire est reconnu Partenaire Fondateur de VIT AUTO, ayant rejoint
     l'Offre Partenaire (programme facultatif).

2.2  Ce statut est incessible et enregistré de façon permanente dans le profil
     du Partenaire sous la référence ${doc.referenceNumber}.

2.3  Type de partenaire : ${typeFr}

2.4  Le badge exclusif « Partenaire Fondateur » est affiché sur toutes les
     annonces du Partenaire pendant toute la durée du partenariat.

ARTICLE 3 — CONDITIONS COMMERCIALES

${article3Fr}

3.4  Ventes de véhicules apportées par VIT AUTO (demandes d'essai et de rappel).
     VIT AUTO n'est pas une boutique en ligne de véhicules : la vente est conclue
     directement entre le Partenaire et l'acheteur, aux conditions propres du
     Partenaire (véhicule, prix, négociation, financement, livraison). VIT AUTO
     apporte le prospect, identifié par une référence unique, et suit la démarche
     jusqu'à son issue.
     a) Période d'attribution : tout prospect apporté par VIT AUTO lui reste
        attribué pendant ${leadWindow} jours à compter de la date de la demande.
     b) Commission : le taux « Vente de véhicule » de l'article 3.1 (${tauxVenteFr}),
        appliqué au prix de vente final et dû uniquement si ce prospect achète au
        Partenaire le véhicule concerné pendant la période d'attribution. Aucun
        abonnement, frais d'inscription ou de publication ne s'applique aux ventes
        de véhicules.
     c) Déclaration : le Partenaire déclare la vente (prix final, date) depuis son
        espace partenaire ; VIT AUTO la confirme avant facturation. Obtenir les
        coordonnées d'un prospect par VIT AUTO et conclure la vente sans la
        déclarer constitue un manquement à l'article 4.

ARTICLE 4 — OBLIGATIONS DU PARTENAIRE

4.1  Le Partenaire s'engage à :
     a) Tenir ses annonces exactes et à jour sur la plateforme
     b) Répondre aux demandes des clients dans un délai maximal de 48 heures
     c) Respecter les exigences de qualité et de conformité de VIT AUTO
     d) Maintenir ses documents de vérification à jour et valides
     e) Respecter les lois applicables dans ses pays d'activité
     f) Participer aux retours et à l'amélioration de la plateforme
     g) S'abstenir de toute pratique frauduleuse ou trompeuse

ARTICLE 5 — OBLIGATIONS DE LA PLATEFORME

5.1  VIT AUTO s'engage à :
     a) Fournir et tenir à jour un profil vérifié de Partenaire Fondateur
     b) Appliquer les taux de commission de l'article 3
     c) Accorder le classement prioritaire de l'Espace Pro pendant la durée de l'offre
     d) Fournir un accompagnement dédié à l'intégration
     e) Donner un accès anticipé à toutes les nouvelles fonctions
     f) Afficher le badge Partenaire Fondateur sur toutes les annonces
     g) Préserver la confidentialité des données du Partenaire

ARTICLE 6 — PROPRIÉTÉ INTELLECTUELLE

6.1  Le Partenaire concède à VIT AUTO une licence non exclusive d'utilisation des
     logos, photos et médias transmis, pour leur affichage sur la plateforme.

6.2  VIT AUTO conserve tous les droits sur la plateforme et sa technologie.
     Le Partenaire conserve l'intégralité des droits sur ses propres contenus.

ARTICLE 7 — CONFIDENTIALITÉ

7.1  Les parties s'engagent à garder strictement confidentielles les conditions
     du présent Accord et à ne pas les divulguer à des tiers sans accord écrit
     préalable.

ARTICLE 8 — DURÉE ET RÉSILIATION

8.1  Le présent Accord est conclu pour 24 mois à compter de sa signature.

8.2  Chaque partie peut le résilier moyennant un préavis écrit de 30 jours,
     à l'issue de la période initiale de 12 mois.

8.3  VIT AUTO peut le résilier sans délai en cas de manquement grave, de fraude
     ou de non-respect des exigences de qualité de la plateforme.

8.4  En cas de résiliation, les avantages de Partenaire Fondateur prennent fin à
     la date de résiliation seulement ; les taux déjà appliqués aux opérations
     passées ne sont pas révisés.

ARTICLE 9 — RÈGLEMENT DES DIFFÉRENDS

9.1  Les différends sont d'abord réglés par une négociation de bonne foi dans les
     30 jours suivant une notification écrite.

9.2  À défaut, chaque partie peut soumettre le différend à la médiation
     conventionnelle ou à l'arbitrage, conformément à la loi marocaine n° 95-17
     relative à l'arbitrage et à la médiation conventionnelle.

9.3  À défaut d'accord sur la médiation ou l'arbitrage, le Tribunal de commerce
     de Casablanca est seul compétent.

ARTICLE 10 — DROIT APPLICABLE

10.1  Le présent Accord est régi par le droit du Royaume du Maroc.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

SIGNATURES

Pour ${COMPANY.legalName} ${COMPANY.legalForm} (VIT AUTO) :
  ${COMPANY.manager}
  Fondateur et gérant
  Signé le : ${date}

Pour le Partenaire (${company}) :
  Signature électronique sur l'espace partenaire sécurisé
  Nom : ${contact}
  Fonction : ${position}
  Signature : [En attente]

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Référence : ${doc.referenceNumber} · VIT AUTO © 2026
vit-auto.com · contact@vit-auto.com`;
  }

  return `FOUNDING PARTNER AGREEMENT
══════════════════════════════════════════════════════════════

Reference  : VA-FPA-${doc.referenceNumber}
Date       : ${date}
Version    : 1.0
Status     : PENDING PARTNER SIGNATURE

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

BETWEEN:

  ${COMPANY.legalName} ${COMPANY.legalForm} — operator of the VIT AUTO platform
  Limited liability company with a sole shareholder, share capital ${COMPANY.capital}
  RC ${COMPANY.rc} (Casablanca Commercial Court) · ICE ${COMPANY.ice} · Tax ID ${COMPANY.taxId}
  ${COMPANY_ADDRESS_EN}
  contact@vit-auto.com · vit-auto.com
  Represented by: ${COMPANY.manager}, Founder & CEO
  (hereinafter "the Platform")

AND:

  ${company}
  Registration No: ${regNum} · Country: ${country}
  Represented by: ${contact}, ${position}
  Email: ${email}
  (hereinafter "the Partner")

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ARTICLE 1 — PURPOSE

This Founding Partner Agreement defines the terms under which
${company} joins VIT AUTO as a Founding Partner and benefits
from preferential conditions in recognition of early commitment.

ARTICLE 2 — FOUNDING PARTNER STATUS

2.1  The Partner is recognized as a Founding Partner of VIT AUTO,
     having joined the Partner Offer (optional program).

2.2  This status is non-transferable and permanently recorded
     in the Partner profile under reference ${doc.referenceNumber}.

2.3  Partner type: ${typeLabel}

2.4  The exclusive "Founding Partner" badge is displayed
     on all Partner listings for the duration of the partnership.

ARTICLE 3 — COMMERCIAL CONDITIONS

${article3}

3.4  Vehicle sales originated by VIT AUTO (test-drive and call-back requests).
     VIT AUTO is not an online vehicle store: the sale is concluded directly
     between the Partner and the buyer, on the Partner's own terms (vehicle,
     price, negotiation, financing, delivery). VIT AUTO supplies the prospect,
     identified by a unique reference, and follows the process to its outcome.
     a) Attribution window: any prospect supplied by VIT AUTO remains
        attributed to VIT AUTO for ${leadWindow} days from the request date.
     b) Commission: the "Vehicle Sales" rate of Article 3.1 (${tauxVente}), applied to the
        final sale price and due only when such a prospect purchases the
        vehicle concerned from the Partner within the attribution window. No
        subscription, registration or listing fee applies to vehicle sales.
     c) Declaration: the Partner declares the sale (final price, date) from
        the partner dashboard; VIT AUTO confirms it before invoicing.
        Obtaining a prospect's contact details through VIT AUTO and concluding
        the sale without declaring it is a breach of Article 4.

ARTICLE 4 — PARTNER OBLIGATIONS

4.1  The Partner agrees to:
     a) Maintain accurate and up-to-date listings on the platform
     b) Respond to customer inquiries within 48 hours maximum
     c) Uphold VIT AUTO quality and compliance standards
     d) Keep all verification documents current and valid
     e) Comply with all applicable laws in countries of operation
     f) Participate in the platform feedback and improvement process
     g) Not engage in fraudulent or misleading practices

ARTICLE 5 — PLATFORM OBLIGATIONS

5.1  VIT AUTO agrees to:
     a) Provide and maintain a verified Founding Partner profile
     b) Apply the commission rates in Article 3
     c) Grant the Pro space priority ranking for the duration of the offer
     d) Provide dedicated onboarding and integration support
     e) Give early access to all new platform features
     f) Display the Founding Partner badge on all listings
     g) Maintain partner data confidentiality

ARTICLE 6 — INTELLECTUAL PROPERTY

6.1  The Partner grants VIT AUTO a non-exclusive license to use
     submitted logos, photos, and media for platform display.

6.2  VIT AUTO retains all platform and technology rights.
     The Partner retains full rights to their own content.

ARTICLE 7 — CONFIDENTIALITY

7.1  Both parties agree to keep the terms of this Agreement
     strictly confidential and not disclose them to third parties
     without prior written consent.

ARTICLE 8 — TERM AND TERMINATION

8.1  This Agreement is valid from the signing date for 24 months.

8.2  Either party may terminate with 30 days' written notice
     after the initial 12-month period.

8.3  VIT AUTO may terminate immediately for material breach,
     fraud, or non-compliance with platform quality standards.

8.4  Upon termination, Founding Partner benefits end from the termination
     date only; rates already applied to past transactions are not revised.

ARTICLE 9 — DISPUTE RESOLUTION

9.1  Disputes shall be resolved first through good-faith negotiation
     within 30 days of written notice.

9.2  If unresolved, either party may refer the dispute to
     conventional mediation or arbitration under Moroccan Law
     No. 95-17 on arbitration and conventional mediation.

9.3  Failing agreement on mediation or arbitration, the Commercial
     Court of Casablanca shall have exclusive jurisdiction.

ARTICLE 10 — GOVERNING LAW

10.1  This Agreement is governed by the laws of the Kingdom of Morocco.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

SIGNATURES

For ${COMPANY.legalName} ${COMPANY.legalForm} (VIT AUTO):
  ${COMPANY.manager}
  Founder & CEO, Managing Director
  Signed: ${date}

For the Partner (${company}):
  Electronic signature via Secure Partner Portal
  Name: ${contact}
  Position: ${position}
  Signature: [Pending]

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Reference: ${doc.referenceNumber} · VIT AUTO © 2026
vit-auto.com · contact@vit-auto.com`;
}
