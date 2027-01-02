import { verifierDossierChauffeur } from "../services/verificationChauffeur.js";
import mongoose from "mongoose";
import logger from "../utils/logger.js";
import { avecRepliMondial } from "../utils/repliMondial.js";
import Driver from "../models/Driver.js";
import { appliquerRegleDemo } from "../services/demo/regleDemo.js";
import { outilOuvert, messageRefus } from "../services/planAccess.js";
import User from "../models/User.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import Notification from "../models/Notification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import { cacheGet, cacheSet, cacheClear, buildCacheKey } from "../utils/catalogCache.js";
import { validateImageDataUri, validateDocumentDataUri } from "../utils/imageValidation.js";
import { logAction } from "../middleware/auditLog.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { uploadBase64Images, uploadBase64Document, FOLDERS, signedDocumentUrl } from "../config/imagekit.js";
import { evaluerPartenaire } from "../services/validationPartenaire.js";
import { refusDePerimetre } from "../utils/perimetre.js";
import { refusDeQuota } from "../services/quotaAnnonces.js";
import { refuserPublication } from "../utils/maintenanceWatchdog.js";
import { delaisReponseChauffeurs, libelleDelai } from "../services/delaiReponse.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { estSociete } from "../constants/documentsPartenaire.js";
import { normaliserSaisieTarifs, conversionTarifsVersDevise, deviseDesTarifs, nomsActuelsTarifs } from "../utils/prixTarifs.js";
import { deviseDuPays } from "../utils/montantLocal.js";
import { normaliserFicheChauffeur, incoherencesTarifs } from "../utils/ficheChauffeur.js";
import { politiqueCommuneChauffeur } from "../services/payment/modalites.js";
import { getConfig } from "../services/pricingEngine.js";
import { identiteVerifieeDe } from "../utils/publishingGate.js";
import { rangsParProprietaire } from "../services/spotlightEngine.js";
import { classerCatalogue, estSponsorise, compterAffichages } from "../services/miseEnAvant.js";
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const MAX_DRIVER_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_URL_LENGTH   = 2048;
const MAX_CV_BYTES           = 8 * 1024 * 1024;

// CV — consultable par un employeur potentiel avant une proposition
// d'embauche CDD/CDI (DriverEmployment). Accepte PDF ou image scannée
// (validateDocumentDataUri), ou une URL http(s) déjà hébergée. Facultatif
// pour tous depuis le 31/12/2026 (vérifications allégées) ; un CV joint est
// toujours contrôlé.
function validateCv(cv, requis = true) {
  if (!cv) return requis ? "CV requis pour un chauffeur proposé au mois ou à l'embauche." : null;
  if (typeof cv === "string" && cv.startsWith("data:")) {
    const check = validateDocumentDataUri(cv, MAX_CV_BYTES);
    if (!check.ok) return check.message;
  } else if (typeof cv !== "string" || !/^https?:\/\//i.test(cv) || cv.length > MAX_IMAGE_URL_LENGTH) {
    return "CV invalide : PDF/image encodée ou URL http(s) attendue.";
  }
  return null;
}

// Même validation que vehicleController.validateVehicleImages — un partenaire
// authentifié ne doit jamais pouvoir soumettre un blob arbitraire dans
// `images`/`profilePhoto` en dehors du flux prévu (compression client + upload).
function validateDriverImages(images) {
  if (!Array.isArray(images)) return null;
  for (const img of images) {
    if (typeof img !== "string" || !img) continue;
    if (img.startsWith("data:")) {
      const check = validateImageDataUri(img, MAX_DRIVER_IMAGE_BYTES);
      if (!check.ok) return check.message;
    } else if (!/^https?:\/\//i.test(img) || img.length > MAX_IMAGE_URL_LENGTH) {
      return "Image invalide : URL http(s) ou image encodée attendue.";
    }
  }
  return null;
}

// ── Pièce d'identité (CNI/passeport) + permis de conduire — restructuration
// réservation 2026-09, même principe que pour une réservation client (voir
// bookingController.processBookingDocuments) : un chauffeur transporte des
// clients, l'identité et le permis restent obligatoires, mais joints
// DIRECTEMENT à la création du profil plutôt que via un aller-retour séparé
// par /kyc (ancien circuit `missingDriverDocs`, qui exigeait un
// User.identity/driverLicenseOcr déjà VÉRIFIÉ par un admin AVANT même de
// pouvoir soumettre le profil — origine de bugs réels documentés dans
// VendorSubmit.jsx, partenaire bloqué indéfiniment). Aucun OCR, aucune revue
// manuelle bloquante ici : le profil part en modération standard
// (Driver.status: "pending"), l'admin voit ces documents au moment d'approuver
// la fiche publique (voir getDriverById ci-dessous et AdminPanel.jsx).
const MAX_DRIVER_DOC_BYTES = 6 * 1024 * 1024;

async function processDriverDocuments({ identityDocument, licenseDocument }, { exigerPermis = true } = {}) {
  for (const [label, img] of [
    ["identité (recto)", identityDocument?.frontImage], ["identité (verso)", identityDocument?.backImage],
    ["permis (recto)", licenseDocument?.frontImage], ["permis (verso)", licenseDocument?.backImage],
  ]) {
    const check = validateImageDataUri(img, MAX_DRIVER_DOC_BYTES);
    if (!check.ok) return { error: `Document ${label} : ${check.message}` };
  }
  // Règle de l'exploitant (2026-10-09) : un chauffeur fournit son permis et
  // son CV, rien d'autre. La pièce d'identité reste acceptée si elle est
  // jointe, elle n'est plus exigée.
  // Vérifications allégées (exploitant, 31/12/2026) : une société répond de
  // ses chauffeurs, le permis de chacun lui est facultatif ; un chauffeur
  // indépendant conduit lui-même le client, son permis reste exigé.
  if (exigerPermis && !licenseDocument?.frontImage) return { error: "Permis de conduire (recto) requis pour publier un profil chauffeur." };
  // `driverDocs`, et non `drivers` : ces pièces sont déposées en PRIVÉ (URL
  // signée obligatoire), tandis que le CV et les photos du même chauffeur
  // restent publics dans le dossier parent — voir FOLDERS dans config/imagekit.js.
  const [idFront, idBack, licFront, licBack] = await Promise.all([
    uploadBase64Document(identityDocument?.frontImage || null, FOLDERS.driverDocs),
    uploadBase64Document(identityDocument?.backImage || null, FOLDERS.driverDocs),
    uploadBase64Document(licenseDocument?.frontImage || null, FOLDERS.driverDocs),
    uploadBase64Document(licenseDocument?.backImage || null, FOLDERS.driverDocs),
  ]);
  return {
    error: null,
    identityDocument: { type: identityDocument?.type || null, frontImage: idFront, backImage: idBack },
    licenseDocument:  { frontImage: licFront, backImage: licBack },
  };
}

// ── Pièces du véhicule + autorisation de transport (2026-12-12) ──────────
// Profil « avec véhicule » : carte grise et assurance obligatoires à la
// publication, visite technique facultative. Autorisation / agrément de
// transport : facultative (dépend du pays), l'administration voit si elle
// manque. Toutes PRIVÉES (FOLDERS.driverDocs, URL signée). Une valeur déjà
// enregistrée (URL) est conservée telle quelle à la modification.
async function traiterPiecesVehicule(body = {}, { exiger = false } = {}) {
  const src = body.vehiculeDocuments && typeof body.vehiculeDocuments === "object" ? body.vehiculeDocuments : {};
  const entrees = [["carteGrise", "carte grise", src.carteGrise], ["assurance", "assurance du véhicule", src.assurance],
    ["visiteTechnique", "visite technique", src.visiteTechnique], ["autorisationTransport", "autorisation de transport", body.autorisationTransport]];
  for (const [, label, v] of entrees) {
    if (typeof v === "string" && v.startsWith("data:")) {
      const check = validateImageDataUri(v, MAX_DRIVER_DOC_BYTES);
      if (!check.ok) return { error: `Document ${label} : ${check.message}`, champs: {} };
    }
  }
  if (exiger && (!src.carteGrise || !src.assurance)) {
    return { error: "Avec votre véhicule : joignez la carte grise et l'attestation d'assurance.", champs: {} };
  }
  const envoyer = async (v) => (typeof v === "string" && v.startsWith("data:") ? uploadBase64Document(v, FOLDERS.driverDocs) : (typeof v === "string" && v ? v : null));
  const champs = {};
  if (body.vehiculeDocuments !== undefined) {
    const [carteGrise, assurance, visiteTechnique] = await Promise.all([envoyer(src.carteGrise), envoyer(src.assurance), envoyer(src.visiteTechnique)]);
    champs.vehiculeDocuments = { carteGrise, assurance, visiteTechnique };
  }
  if (body.autorisationTransport !== undefined) champs.autorisationTransport = await envoyer(body.autorisationTransport);
  return { error: null, champs };
}

// ── Créer un profil chauffeur (partenaire) ────────────────────────────────
export const createDriver = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "Réservé aux partenaires." });
    }

    // Même logique que pour les véhicules (voir vehicleController.js createVehicle) :
    // un chauffeur particulier proposant son propre service n'a besoin que d'une
    // vérification d'identité KYC (déjà disponible via /kyc), pas de la
    // certification entreprise complète. Le type n'est jamais relu depuis
    // req.body une fois déjà fixé sur le compte (anti-contournement) — le corps
    // de la requête ne sert qu'à amorcer les comptes plus anciens.
    const SELLER_TYPES = ["particulier", "professionnel", "entreprise"];
    if (!req.user.sellerType && SELLER_TYPES.includes(req.body.typePubliant)) {
      req.user.sellerType = req.body.typePubliant;
      await req.user.save();
    }
    // Documents adaptés au service (décision de l'exploitant, 2026-09-15) :
    // pour un chauffeur PARTICULIER, la pièce d'identité et le permis joints
    // à ce profil (obligatoires, voir processDriverDocuments ci-dessous) SONT
    // sa vérification — l'admin les voit à la modération de la fiche. Exiger
    // en plus un KYC préalable par /kyc bloquait un vrai chauffeur cinq jours
    // sans qu'il sache quoi faire (VendorSubmit.jsx). Une entreprise reste
    // soumise à la certification de l'entité : ce sont SES documents.
    // Règle de l'exploitant (2026-10-09) : les pièces d'un chauffeur sont son
    // permis et son CV, joints à CE formulaire — quelle que soit son entité.
    // Lui demander en plus la certification d'une entreprise était l'une des
    // incohérences relevées. Un compte qui publie aussi d'autres offres reste
    // soumis à la règle de son entité pour celles-ci.

    // Secteur Chauffeur, puis quota du plan (voir perimetre.js et
    // quotaAnnonces.js). Un loueur qui propose ses véhicules AVEC chauffeur
    // passe par l'option `withDriver` de son annonce de location, pas par un
    // profil chauffeur : ce profil-ci est celui d'un partenaire chauffeur.
    const refusSecteur = refusDePerimetre(req.user, "chauffeur", "publier un profil chauffeur");
    if (refusSecteur) return refuserPublication(req, res, "Driver", refusSecteur);
    const refusQuota = await refusDeQuota(req.user, "chauffeur");
    if (refusQuota) return refuserPublication(req, res, "Driver", refusQuota);

    // Suspension/rejet Vérification Partenaire — voir vehicleController.js
    // createVehicle pour l'explication complète (deux systèmes de vérification
    // qui ne communiquaient jamais entre eux).
    const suspendedVerif = await PartnerVerification.findOne({
      userId: req.user._id,
      status: { $in: ["suspendu", "rejete"] },
    }).select("status").lean();
    if (suspendedVerif) {
      return res.status(403).json({
        code:    "PARTNER_SUSPENDED",
        message: suspendedVerif.status === "suspendu"
          ? "Votre dossier partenaire est suspendu. Contactez le support VIT AUTO."
          : "Votre dossier partenaire a été rejeté. Contactez le support VIT AUTO.",
      });
    }

    // ── Pièce d'identité + permis obligatoires (voir processDriverDocuments) ──
    const driverDocsResult = await processDriverDocuments({
      identityDocument: req.body.identityDocument, licenseDocument: req.body.licenseDocument,
    }, { exigerPermis: !estSociete(req.user) });
    if (driverDocsResult.error) {
      return res.status(400).json({ code: "DRIVER_DOCS_REQUIRED", message: driverDocsResult.error });
    }

    // ── Tarifs dans la devise du pays de la fiche (2026-12-03, lot 3b-1) ───
    // Le montant tapé fait foi (utils/prixTarifs.js). Sans taux du jour pour
    // cette devise (rare), la publication n'est jamais bloquée : la fiche garde
    // l'ancien enregistrement en USD (prixDevise vide), lu comme tel.
    let prixDeviseFiche = null;
    {
      const bizPays = req.body.businessId && mongoose.Types.ObjectId.isValid(req.body.businessId)
        ? (await PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).select("country").lean())?.country
        : null;
      const deviseCible = await deviseDuPays(bizPays || req.user.country || null);
      nomsActuelsTarifs(req.body);
      try {
        const tarifs = await normaliserSaisieTarifs(req.body, "chauffeur", deviseCible);
        Object.assign(req.body, tarifs);
        prixDeviseFiche = tarifs.prixDevise || deviseCible;
      } catch (err) {
        if (err.code !== "TAUX_INDISPONIBLE") throw err;
        logger.warn(`createDriver : ${err.message} — tarifs enregistrés en USD.`);
      }
    }

    // Whitelist des champs autorisés (évite mass assignment sur owner, stats, status)
    const {
      firstName, lastName, telephone, contactTel, phone: phoneRaw,
      profilePhoto, cv, title, description,
      tarif, tarifDemiJournee, tarifHeure, tarifMois,
      tarifEntered, tarifDemiJourneeEntered, tarifHeureEntered, tarifMoisEntered, priceEntryCurrency,
      disponibilite, zone, ville,
      experience, langues, permisCategorie, vehiculePersonnel, typeVehicule,
      images, zonesTarifaires, miseADisposition, forfaitTransfert, proposeEmploi,
    } = req.body;

    const transfert = normaliserForfaitTransfert(forfaitTransfert);
    if (transfert.error) return res.status(400).json({ message: transfert.error });
    if (tarifManquant({ tarif, tarifDemiJournee, tarifHeure, tarifMois, forfaitTransfert: transfert.forfait })) {
      return res.status(400).json({ code: "TARIF_REQUIS", message: MESSAGE_TARIF_MANQUANT });
    }

    const phone = telephone || contactTel || phoneRaw;

    // ── Fiche complète (2026-12-12) : heures par journée, horaires, villes,
    // véhicule, ce que comprend le prix (obligatoire), attente, options.
    const fiche = normaliserFicheChauffeur(req.body, { exiger: true, vehiculePersonnel: !!vehiculePersonnel });
    if (fiche.error) return res.status(400).json({ code: "FICHE_CHAUFFEUR_INCOMPLETE", message: fiche.error });
    // Papiers du véhicule : facultatifs pour tous (31/12/2026), contrôlés s'ils sont joints.
    const piecesVehicule = await traiterPiecesVehicule(req.body, { exiger: false });
    if (piecesVehicule.error) return res.status(400).json({ code: "DRIVER_DOCS_REQUIRED", message: piecesVehicule.error });

    // Devise : celle du pays de la fiche, sans choix ni conversion
    // (exploitant, 2026-12-03 « zéro conversion ») — l'ancien champ de
    // « devise d'affichage » est ignoré.

    // ── Photos : celle du chauffeur est facultative (31/12/2026 — une société
    // ne montre pas ses chauffeurs) ; celle du véhicule reste demandée pour un
    // profil "avec véhicule" : c'est ce que le client réserve. ──
    const vehicleImages = vehiculePersonnel ? (images || []) : [];
    if (vehiculePersonnel && vehicleImages.length === 0) {
      return res.status(400).json({ message: "Au moins une photo du véhicule est requise pour un chauffeur avec véhicule." });
    }
    const imagesError = validateDriverImages([profilePhoto || null, ...vehicleImages]);
    if (imagesError) return res.status(400).json({ message: imagesError });


    // ── Outils de palier saisis dès la publication (2026-09-27) ────────────
    // Ils passent par les MÊMES normaliseurs qu'à l'édition. Ils étaient
    // absents de la création : le partenaire saisissait ses zones au
    // formulaire de publication et elles disparaissaient sans un mot — une
    // écriture perdue en silence, faute d'être déclarée. Le verrou de palier
    // s'applique donc aussi ici.
    const zonesTarif = await normaliserZonesTarifaires(req.user, zonesTarifaires);
    if (zonesTarif.error) return res.status(400).json({ message: zonesTarif.error });
    if (zonesTarif.refus) return res.status(403).json(zonesTarif.refus);

    const dispo = await normaliserMiseADisposition(req.user, miseADisposition, { tarifMois });
    if (dispo.error) return res.status(400).json({ message: dispo.error });
    if (dispo.refus) return res.status(403).json(dispo.refus);

    // ── CV : facultatif pour tous (31/12/2026), contrôlé s'il est joint ─────
    const cvError = validateCv(cv, false);
    if (cvError) return res.status(400).json({ code: "CV_REQUIS", message: cvError });

    // ── Entreprise du partenaire (facultatif) — même principe que Vehicle ───
    let business = null;
    if (req.body.businessId) {
      business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).lean() : null);
      if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
    }

    // Bug réel corrigé (audit) : contrairement à vehicleController.createVehicle,
    // les photos chauffeur n'étaient jamais envoyées vers ImageKit — stockées en
    // base64 brut, gonflant chaque réponse /api/drivers (catalogue public,
    // aucune exclusion de champ contrairement à limitVehicleImages côté
    // véhicules) — même goulot d'étranglement déjà corrigé pour les véhicules
    // (voir imagekit.js uploadBase64Images). Jamais bloquant si ImageKit est
    // indisponible : reste en base64 en dégradation gracieuse.
    const [uploadedProfilePhoto = null] = profilePhoto ? await uploadBase64Images([profilePhoto], FOLDERS.drivers) : [];
    const uploadedVehicleImages = vehicleImages.length ? await uploadBase64Images(vehicleImages, FOLDERS.drivers) : [];
    // Même correctif que profilePhoto/images ci-dessus — voir uploadBase64Document.
    const uploadedCv = cv ? await uploadBase64Document(cv, FOLDERS.drivers) : null;

    const driver = await Driver.create({
      firstName, lastName, title, description,
      ...(phone ? { phone } : {}),
      profilePhoto: uploadedProfilePhoto, cv: uploadedCv, proposeEmploi: proposeEmploi === true,
      tarif: tarif || undefined, tarifDemiJournee: tarifDemiJournee || undefined, tarifHeure: tarifHeure || undefined, tarifMois: tarifMois || undefined,
      tarifEntered: tarifEntered != null && tarifEntered !== "" ? Number(tarifEntered) : null,
      tarifDemiJourneeEntered: tarifDemiJourneeEntered != null && tarifDemiJourneeEntered !== "" ? Number(tarifDemiJourneeEntered) : null,
      tarifHeureEntered: tarifHeureEntered != null && tarifHeureEntered !== "" ? Number(tarifHeureEntered) : null,
      tarifMoisEntered: tarifMoisEntered != null && tarifMoisEntered !== "" ? Number(tarifMoisEntered) : null,
      priceEntryCurrency: priceEntryCurrency || null,
      currency: null,
      prixDevise: prixDeviseFiche,
      ...fiche.champs,
      ...piecesVehicule.champs,
      disponibilite, zone, ville,
      ...(zonesTarif.zones !== undefined ? { zonesTarifaires: zonesTarif.zones } : {}),
      ...(dispo.offre !== undefined ? { miseADisposition: dispo.offre } : {}),
      ...(transfert.forfait !== undefined ? { forfaitTransfert: transfert.forfait } : {}),
      experience,
      langues: langues || ["Français"],
      permisCategorie: Array.isArray(permisCategorie) && permisCategorie.length ? permisCategorie : ["B"],
      vehiculePersonnel: !!vehiculePersonnel,
      typeVehicule,
      images: uploadedVehicleImages,
      identityDocument: driverDocsResult.identityDocument,
      licenseDocument:  driverDocsResult.licenseDocument,
      // Champs serveur — jamais depuis req.body
      owner:         req.user._id,
      business:      business?._id || null,
      country:       business?.country || req.user.country || null,
      status:        "pending",
      noteMoyenne:   0,
      nombreAvis:    0,
      missionsTotal: 0,
    });

    // Publication directe (exploitant, 2026-12-16) : si le dossier du
    // partenaire est complet, evaluerPartenaire publie la fiche (sauf manque
    // bloquant relevé par le contrôle automatique) et prévient les admins.
    const evaluation = await evaluerPartenaire(req.user._id);
    cacheClear(); // fiche publiée directement : visible tout de suite au catalogue
    const ficheEnBase = await Driver.findById(driver._id);
    const publie = ficheEnBase?.status === "approved";

    try {
      const titre   = publie ? "Profil chauffeur en ligne" : "Profil chauffeur enregistré";
      const message = publie
        ? "Votre profil chauffeur est publié : les clients peuvent vous réserver dès maintenant."
        : evaluation?.manquants?.length
          ? "Votre profil sera publié dès que votre dossier sera complet. Il manque encore des pièces : voir votre tableau de bord."
          : "Votre profil est en attente : l'équipe VIT AUTO vérifie un point de votre dossier (permis ou CV).";
      const notifDoc = await Notification.create({ user: req.user._id, type: "system", titre, message, lien: "/vendor/dashboard" });
      if (global._io) {
        global._io.to(`user_${req.user._id}`).emit("notification_new", {
          _id: notifDoc._id, type: "system", titre, message, lien: "/vendor/dashboard", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    } catch (notifErr) {
      logger.error("Notification (non bloquant) :", notifErr.message);
    }

    // Fiche non publiée malgré un dossier complet : manque bloquant relevé
    // par le contrôle automatique — seul cas où l'admin doit agir.
    if (!publie && evaluation?.statut === "valide") {
      const verdict = verifierDossierChauffeur(driver.toObject ? driver.toObject() : driver, req.user);
      notifyAdmins(
        "new_driver",
        "🧑‍✈️ Profil chauffeur non publié — manque bloquant",
        `${driver.firstName} ${driver.lastName} (partenaire ${req.user.firstName || ""} ${req.user.lastName || ""}) — contrôle automatique : ${verdict.score}/100, ${verdict.controles.filter((c) => c.bloquant && c.ok === false).map((c) => c.libelle).join(", ") || "incomplet"}.`,
        "/admin?tab=chauffeurs",
      ).catch((err) => logger.error("notifyAdmins createDriver (non bloquant) :", err.message));
    }

    res.status(201).json({ driver: ficheEnBase || driver, publie, manquants: evaluation?.manquants || [] });
  } catch (err) {
    logger.error("createDriver:", err);
    res.status(400).json({ message: err.message || "Erreur création chauffeur." });
  }
};

// ── Import de profils chauffeurs par fichier (lot I4, 01/01/2027) ─────────
// Mêmes portes que createDriver (métier chauffeur, dossier suspendu, quota de
// la formule pour le lot entier). Une ligne complète est enregistrée comme une
// publication à la main (status "pending"), puis le contrôle du dossier
// (evaluerPartenaire, UNE fois pour tout le lot) la publie. Une ligne
// incomplète revient avec ce qui manque et son brouillon (voir
// services/importChauffeurs.js) — jamais de photo ni de document.
const MAX_IMPORT_CHAUFFEURS = 200;
export const importDrivers = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) return res.status(403).json({ message: "Réservé aux partenaires." });
    const refusSecteur = refusDePerimetre(req.user, "chauffeur", "importer des profils chauffeurs");
    if (refusSecteur) return refuserPublication(req, res, "Driver (import)", refusSecteur);
    const suspendu = await PartnerVerification.findOne({ userId: req.user._id, status: { $in: ["suspendu", "rejete"] } }).select("status").lean();
    if (suspendu) {
      return res.status(403).json({ code: "PARTNER_SUSPENDED", message: "Votre dossier partenaire est suspendu ou rejeté. Contactez le support VIT AUTO." });
    }

    const { fileBase64, fileName = "chauffeurs.csv", dryRun = false } = req.body || {};
    if (!fileBase64 || typeof fileBase64 !== "string") return res.status(400).json({ message: "Fichier requis (CSV ou XLSX)." });
    const buffer = Buffer.from(fileBase64.includes(",") ? fileBase64.split(",").pop() : fileBase64, "base64");
    if (buffer.length > 5 * 1024 * 1024) return res.status(400).json({ message: "Fichier trop volumineux (5 Mo maximum)." });
    const { parseUploadedFile } = await import("../services/vehicleImportService.js");
    const { lireLigneChauffeur, manquesChauffeur, brouillonSansMontants } = await import("../services/importChauffeurs.js");
    let rows;
    try { rows = await parseUploadedFile(buffer, fileName); } catch (e) { return res.status(400).json({ message: e.message }); }
    if (!rows.length) return res.status(400).json({ message: "Aucune ligne trouvée dans le fichier." });
    if (rows.length > MAX_IMPORT_CHAUFFEURS) return res.status(400).json({ message: `Maximum ${MAX_IMPORT_CHAUFFEURS} lignes par import (${rows.length} trouvées).` });

    let business = null;
    if (req.body.businessId && mongoose.Types.ObjectId.isValid(req.body.businessId)) {
      business = await PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).lean();
    }
    const pays = business?.country || req.user.country || null;
    const deviseCible = await deviseDuPays(pays);
    const permisFacultatif = estSociete(req.user);

    const aCompleter = [];
    const prets = [];
    for (const [i, row] of rows.entries()) {
      const ligne = i + 2; // en-tête = ligne 1
      const lue = lireLigneChauffeur(row);
      const c = lue.corps;
      const autreDevise = c.devise && c.devise !== deviseCible;
      const brouillon = autreDevise ? brouillonSansMontants(lue.brouillon) : lue.brouillon;
      const nomLigne = [c.firstName, c.lastName].filter(Boolean).join(" ") || null;
      const { manques, fiche } = manquesChauffeur(lue, { permisFacultatif });
      if (manques.length) { aCompleter.push({ ligne, titre: nomLigne, manques, brouillon }); continue; }
      // Tarifs dans la devise indiquée (sinon celle du pays), enregistrés dans la devise du pays.
      let tarifs;
      try {
        const saisis = Object.fromEntries(["tarif", "tarifDemiJournee", "tarifHeure", "tarifMois", "tarifHeureSup"].filter((k) => c[k] > 0).map((k) => [k, c[k]]));
        tarifs = await normaliserSaisieTarifs({ ...saisis, prixDevise: c.devise || deviseCible }, "chauffeur", deviseCible);
      } catch (e) {
        if (e.code !== "TAUX_INDISPONIBLE") throw e;
        aCompleter.push({ ligne, titre: nomLigne, manques: [`Devise inconnue ou sans taux « ${c.devise} »`], brouillon });
        continue;
      }
      prets.push({
        firstName: c.firstName, lastName: c.lastName, title: c.title, description: c.description,
        tarif: tarifs.tarif || undefined, tarifDemiJournee: tarifs.tarifDemiJournee || undefined,
        tarifHeure: tarifs.tarifHeure || undefined, tarifMois: tarifs.tarifMois || undefined,
        tarifEntered: tarifs.tarifEntered ?? null, tarifDemiJourneeEntered: tarifs.tarifDemiJourneeEntered ?? null,
        tarifHeureEntered: tarifs.tarifHeureEntered ?? null, tarifMoisEntered: tarifs.tarifMoisEntered ?? null,
        priceEntryCurrency: deviseCible, currency: null, prixDevise: tarifs.prixDevise || deviseCible,
        ...fiche.champs,
        ...(tarifs.tarifHeureSup ? { tarifHeureSup: tarifs.tarifHeureSup, tarifHeureSupEntered: tarifs.tarifHeureSup } : {}),
        disponibilite: c.disponibilite,
        zone: [c.ville, ...c.villesCouvertes].filter(Boolean).join(", ") + (c.longueDistance ? " · longues distances" : ""),
        ville: c.ville || c.villesCouvertes[0],
        experience: c.experience, langues: c.langues, permisCategorie: c.permisCategorie,
        vehiculePersonnel: c.vehiculePersonnel,
        typeVehicule: c.vehiculePersonnel ? [c.vehicule.marque, c.vehicule.modele].filter(Boolean).join(" ") : "",
        images: lue.photos,
        owner: req.user._id, business: business?._id || null, country: pays,
        status: "pending", noteMoyenne: 0, nombreAvis: 0, missionsTotal: 0,
      });
    }

    // Quota du plan : le lot entier doit tenir (voir services/quotaAnnonces.js).
    if (prets.length && !agitEnAdmin(req, "catalogue")) {
      const refusQuota = await refusDeQuota(req.user, "chauffeur", new Date(), prets.length);
      if (refusQuota) return res.status(403).json({ ...refusQuota, aCompleter });
    }
    if (dryRun) return res.json({ dryRun: true, lignes: rows.length, valides: prets.length, aCompleter });

    const creees = prets.length ? await Driver.create(prets) : [];
    let publiees = 0;
    if (creees.length) {
      // Publication directe si le dossier du partenaire est complet (même
      // contrôle qu'une publication à la main) — une fois pour tout le lot.
      await evaluerPartenaire(req.user._id);
      cacheClear();
      publiees = await Driver.countDocuments({ _id: { $in: creees.map((d) => d._id) }, status: "approved" });
      notifyAdmins("new_driver", "🧑‍✈️ Import de profils chauffeurs",
        `${req.user.firstName || ""} ${req.user.lastName || ""} a importé ${creees.length} profil(s) chauffeur, dont ${publiees} publié(s) directement. Vous pouvez retirer ceux qui ne respectent pas les règles.`,
        "/admin?tab=chauffeurs").catch((e) => logger.error("notifyAdmins importDrivers (non bloquant) :", e.message));
    }
    res.status(201).json({ lignes: rows.length, creees: creees.length, publiees, aCompleter });
  } catch (err) {
    logger.error("importDrivers:", err);
    res.status(500).json({ message: "Erreur lors de l'import." });
  }
};

// ── Tous les chauffeurs approuvés (public) ────────────────────────────────
export const getDrivers = async (req, res) => {
  try {
    const { zone, disponibilite, country } = req.query;

    const cacheKey = buildCacheKey("drivers", { zone, disponibilite, country });
    const cached = cacheGet(cacheKey);
    if (cached) { compterAffichages("chauffeur", cached); return res.json(cached); }

    const filter = { status: "approved" };
    if (zone)         filter.zone = new RegExp(escapeRegex(String(zone).slice(0, 100)), "i");
    if (disponibilite) filter.disponibilite = disponibilite;
    // Voir vehicleController.getVehicles pour le même filtre (pays absent = pas de restriction).
    let clePays = null;
    if (country && country !== "INTL") {
      // Strict depuis le 2026-10-09 : le pays du visiteur et lui seul.
      filter.country = String(country).toUpperCase();
      clePays = "country";
    }

    // owner.identity/driverLicenseOcr sont récupérés UNIQUEMENT pour calculer les
    // deux booléens publics ci-dessous (identityVerified/licenseVerified) — jamais
    // renvoyés tels quels : `owner` est reconstruit sans eux avant res.json (voir
    // .map ci-dessous). Le CV (`cv`), lui, est déjà public par conception (voir
    // Driver.js — "consultable par l'employeur potentiel").
    // Repli mondial : aucun chauffeur dans le pays du visiteur → l'offre
    // internationale entière (voir utils/repliMondial.js).
    Object.assign(filter, await appliquerRegleDemo(Driver, filter));
    const { resultat: drivers } = await avecRepliMondial(filter, clePays, (f) =>
      Driver.find(f)
        .sort({ noteMoyenne: -1, createdAt: -1 })
        .populate("owner", "firstName phone kycStatus identity.type identity.status driverLicenseOcr.licenseNumber driverLicenseOcr.isExpired entityType sellerType validationPartenaire.entrepriseVerifiee")
        .populate("business", "companyName")
        .lean(),
      (d) => d.country === String(country).toUpperCase());

    // Lot F3a (01/01/2027) : chauffeurs mis en avant d'abord (bandeau
    // « Chauffeurs recommandés »), puis rang de formule (Premium, Pro,
    // Fondateur), puis l'ordre habituel (note, date).
    const classes = classerCatalogue(drivers, await rangsParProprietaire());
    const delais = await delaisReponseChauffeurs(classes.map((d) => d._id));
    const publicDrivers = classes.map((d) => ({ ...fichePublique(d, delais.get(String(d._id))), sponsorise: estSponsorise(d) }));

    cacheSet(cacheKey, publicDrivers);
    compterAffichages("chauffeur", publicDrivers);
    res.json(publicDrivers);
  } catch (err) {
    logger.error("getDrivers:", err);
    res.status(500).json({ message: "Erreur récupération chauffeurs." });
  }
};

// ── Une fiche chauffeur publique (2026-10-09) ─────────────────────────────
// Le catalogue ne charge plus que les chauffeurs du pays du visiteur : un lien
// direct (partagé, ou depuis un autre pays) vers la réservation ou l'embauche
// d'un chauffeur doit pouvoir lire SA fiche. Même mise en forme que la liste.
export const getDriverPublic = async (req, res) => {
  try {
    const d = await Driver.findOne({ _id: req.params.id, status: "approved" })
      .populate("owner", "firstName phone kycStatus identity.type identity.status driverLicenseOcr.licenseNumber driverLicenseOcr.isExpired entityType sellerType validationPartenaire.entrepriseVerifiee")
        .populate("business", "companyName")
      .lean();
    if (!d) return res.status(404).json({ message: "Chauffeur introuvable." });
    // Compteur de visites (lot F3b) : jamais bloquant, propriétaire et admin exclus.
    if (String(d.owner?._id || d.owner) !== String(req.user?._id || "") && !agitEnAdmin(req, "catalogue")) {
      Driver.updateOne({ _id: d._id }, { $inc: { vues: 1 } })
        .catch((err) => logger.warn("compteur de vues chauffeur (non bloquant) :", err.message));
    }
    const delais = await delaisReponseChauffeurs([d._id]);
    // Règle d'annulation commune (2026-12-12) : montrée AVANT la réservation.
    const annulation = politiqueCommuneChauffeur(await getConfig().catch(() => null));
    res.json({ driver: fichePublique(d, delais.get(String(d._id))), annulation: { libelle: annulation.libelle } });
  } catch (err) {
    logger.error("getDriverPublic:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── CV d'un chauffeur — accès restreint (exploitant, 14/12/2026) ────────────
// Admin (catalogue, kyc, partenaires), le chauffeur lui-même, ou un client
// dont la réservation avec ce chauffeur a été acceptée par le partenaire.
const STATUTS_RESERVATION_ACCEPTEE = ["confirmed", "preparing", "ready", "in_progress", "driver_arrived", "client_arrived",
  "transaction_concluded", "waiting_client_validation", "completed", "disputed"];
export const getDriverCv = async (req, res) => {
  try {
    const d = await Driver.findById(req.params.id).select("owner cv").lean();
    if (!d) return res.status(404).json({ message: "Chauffeur introuvable." });
    // Réponse 200 avec `acces` plutôt qu'un 403/404 : la page chauffeur la lit
    // pour tout client connecté, une erreur HTTP polluerait sa console (relevé
    // par la garde avant push, 14/12/2026). Le CV lui-même ne sort que pour
    // un ayant droit.
    if (!d.cv) return res.json({ cv: null, cvFourni: false, acces: false });
    let autorise = agitEnAdmin(req, "catalogue", "kyc", "partners") || String(d.owner) === String(req.user._id);
    if (!autorise) {
      const { default: Booking } = await import("../models/Booking.js");
      autorise = !!(await Booking.exists({ driver: d._id, client: req.user._id, status: { $in: STATUTS_RESERVATION_ACCEPTEE } }));
    }
    if (!autorise) return res.json({ cv: null, cvFourni: true, acces: false, message: "Le CV est visible après acceptation de votre réservation." });
    res.json({ cv: d.cv, cvFourni: true, acces: true });
  } catch (err) {
    logger.error("getDriverCv:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

function fichePublique(d, delai = null) {
  const owner = d.owner || {};
  // Identité vérifiée : même règle que partout ailleurs (23/12/2026) — KYC
  // validé OU pièce d'identité validée. Ne lire que la pièce masquait le
  // badge d'un partenaire dont le KYC avait été validé.
  const identityVerified = identiteVerifieeDe(owner);
  const license = owner.driverLicenseOcr;
  const licenseVerified = !!(license?.licenseNumber && !license?.isExpired);
  // Restructuration 2026-09 : document joint au profil mais pas encore
  // vérifié par un admin — jamais les images elles-mêmes en public
  // (identityDocument/licenseDocument exclus du spread ci-dessous).
  // Fuite PII corrigée (audit sécurité 2026-09) : le spread ne retirait que
  // les deux documents d'identité — `phone` et `cv` du chauffeur partaient
  // donc en clair sur une route PUBLIQUE et non authentifiée. `GET /api/drivers`
  // constituait ainsi un annuaire téléphonique complet des chauffeurs
  // publiés, moissonnable en une requête. Aucun contact direct ne doit être
  // exposé : le client passe par le service client centralisé (voir
  // utils/customerServiceContact.js), politique déjà appliquée au
  // propriétaire ci-dessous mais oubliée pour le chauffeur lui-même.
  // `cv` est retiré lui aussi (exploitant, 14/12/2026) : la fiche publique
  // dit seulement « CV fourni » ; le CV se lit via GET /api/drivers/:id/cv,
  // réservé à l'admin, au chauffeur et au client dont la réservation est
  // acceptée. `phone` n'a aucune raison d'y être.
  // `phone` renommé `_phone` : il est extrait uniquement pour être EXCLU de
  // la réponse publique (le préfixe `_` marque une variable volontairement
  // inutilisée, convention reconnue par la configuration de lint).
  // Pièces du véhicule et autorisation de transport (2026-12-12) : privées
  // elles aussi — seule leur PRÉSENCE est publique.
  // CV (exploitant, 14/12/2026) : plus public — il peut porter un téléphone ou
  // une adresse. Seule sa PRÉSENCE l'est ; le document se lit par
  // GET /api/drivers/:id/cv (admin, chauffeur, client avec réservation).
  const { identityDocument, licenseDocument, phone: _phone, vehiculeDocuments, autorisationTransport, cv, ...publicFields } = d;
  return {
    ...publicFields,
    cvFourni: !!cv,
    vehiculeAssure: !!(vehiculeDocuments?.carteGrise && vehiculeDocuments?.assurance),
    autorisationTransportFournie: !!autorisationTransport,
    owner: { _id: owner._id, firstName: owner.firstName },
    business: d.business?._id || d.business || null,
    // Chauffeur d'une société (exploitant, 24/12/2026) : le client voit avec
    // qui il traite — la société confirme la course et en répond.
    societe: estSociete(owner)
      ? { nom: d.business?.companyName || owner.firstName || null, entrepriseVerifiee: owner.validationPartenaire?.entrepriseVerifiee === true }
      : null,
    identityVerified,
    licenseVerified,
    identityProvided: !!identityDocument?.frontImage,
    licenseProvided:  !!licenseDocument?.frontImage,
    // Délai de réponse médian mesuré (services/delaiReponse.js) — null tant
    // qu'il n'y a pas assez de demandes pour le dire honnêtement.
    delaiReponse: delai ? { ...delai, libelle: libelleDelai(delai.medianeMinutes) } : null,
  };
}

// ── Mes profils chauffeur (partenaire) ────────────────────────────────────
export const getMyDrivers = async (req, res) => {
  try {
    const drivers = await Driver.find({ owner: req.user._id }).sort({ createdAt: -1 });
    res.json({ drivers });
  } catch (err) {
    logger.error("getMyDrivers:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Chauffeurs (admin) — même pattern que vehicleController.getVehicles :
// `status` par défaut "pending" (comportement historique de cette route,
// conservé pour ne rien casser côté appelants existants), ou "approved"/
// "rejected"/"all" pour couvrir toute la gestion admin (l'UI n'affichait
// jusqu'ici QUE les chauffeurs en attente, impossible de gérer/filtrer les
// profils déjà publiés ou rejetés sans repasser par la base directement).
export const getPendingDrivers = async (req, res) => {
  try {
    const { status = "pending" } = req.query;
    const filter = status && status !== "all" ? { status } : {};
    // File d'attente pending triée du plus ancien au plus récent (ordre de
    // traitement FIFO déjà en place) ; les autres vues (approved/rejected/all)
    // en plus récent d'abord, comme vehicleController.getVehicles.
    const drivers = await Driver.find(filter)
      .sort({ createdAt: status === "pending" ? 1 : -1 })
      .populate("owner", "firstName lastName email entityType sellerType emailVerified phoneVerified kycStatus identity.status driverLicenseOcr.expiryDate driverLicenseOcr.isExpired licenseExpiry");
    // Contrôle automatique joint à chaque fiche (services/verificationChauffeur.js) :
    // il prépare la décision de l'admin, il ne publie ni ne refuse rien.
    const bruts = drivers.map((d) => d.toJSON());
    res.json({
      drivers: bruts.map((d) => {
        const { owner } = d;
        const verificationAuto = verifierDossierChauffeur(d, owner, bruts);
        // Le compte n'expose à l'admin que nom + e-mail ; le reste a servi au contrôle.
        // Pièces déposées en PRIVÉ (FOLDERS.driverDocs) : illisibles sans URL
        // signée — l'admin voyait des images cassées. Signées à la lecture.
        const signer = (doc) => (doc ? { ...doc, frontImage: signedDocumentUrl(doc.frontImage), backImage: signedDocumentUrl(doc.backImage) } : doc);
        return {
          ...d,
          identityDocument: signer(d.identityDocument),
          licenseDocument: signer(d.licenseDocument),
          vehiculeDocuments: d.vehiculeDocuments ? Object.fromEntries(Object.entries(d.vehiculeDocuments).map(([k, v]) => [k, v ? signedDocumentUrl(v) : v])) : d.vehiculeDocuments,
          autorisationTransport: d.autorisationTransport ? signedDocumentUrl(d.autorisationTransport) : null,
          incoherencesTarifs: incoherencesTarifs(d),
          owner: owner ? { _id: owner._id, firstName: owner.firstName, lastName: owner.lastName, email: owner.email } : owner,
          verificationAuto,
        };
      }),
    });
  } catch (err) {
    logger.error("getPendingDrivers:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Approuver / rejeter un chauffeur (admin) ──────────────────────────────
export const updateDriverStatus = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    const allowed = ["approved", "rejected", "pending"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }

    const driver = await Driver.findByIdAndUpdate(
      req.params.id,
      // Remise en attente ou retrait par l'admin : jamais republiée
      // automatiquement (publierFichesChauffeur) ; une approbation lève la marque.
      { status, rejectionReason: rejectionReason || null, retenuParAdmin: status !== "approved" },
      { returnDocument: "after" }
    ).populate("owner", "_id firstName");

    if (!driver) return res.status(404).json({ message: "Chauffeur introuvable." });
    // Le catalogue public est mis en cache : publication ou retrait immédiats.
    cacheClear();

    const driverStatusNotif = {
      type: status === "approved" ? "listing_approved" : "listing_rejected",
      titre: status === "approved" ? "Profil chauffeur approuvé ✅" : "Profil chauffeur rejeté ❌",
      message: status === "approved"
        ? `Votre profil "${driver.title}" est maintenant visible.`
        : `Votre profil "${driver.title}" a été rejeté. ${rejectionReason || ""}`,
      lien: "/vendor/dashboard",
    };
    const driverNotifDoc = await Notification.create({ user: driver.owner._id, ...driverStatusNotif });
    // Même angle mort que vehicleController.js corrigé précédemment : aucune
    // émission temps réel à l'approbation/rejet admin d'un profil chauffeur.
    if (global._io) {
      global._io.to(`user_${driver.owner._id}`).emit("notification_new", {
        _id: driverNotifDoc._id, ...driverStatusNotif, lu: false, createdAt: driverNotifDoc.createdAt,
      });
    }

    res.json({ driver });
  } catch (err) {
    logger.error("updateDriverStatus:", err);
    res.status(500).json({ message: "Erreur mise à jour statut." });
  }
};

// ── Supprimer un profil (propriétaire ou admin) ───────────────────────────
export const deleteDriver = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ message: "Chauffeur introuvable." });

    const isOwner = driver.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    await driver.deleteOne();
    res.json({ message: "Profil supprimé." });
  } catch (err) {
    logger.error("deleteDriver:", err);
    res.status(500).json({ message: "Erreur suppression." });
  }
};

// ── Bloquer des dates (congés/indisponibilité) — jusqu'ici seul le calendrier
// en lecture seule (réservations existantes) était visible, aucun moyen pour
// le partenaire de bloquer proactivement des dates pour un chauffeur.
export const addDriverBlackout = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ message: "Chauffeur introuvable." });

    const isOwner = driver.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const { start, end, reason } = req.body;
    const startDate = start ? new Date(start) : null;
    const endDate   = end   ? new Date(end)   : null;
    if (!startDate || !endDate || isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate <= startDate) {
      return res.status(400).json({ message: "Période invalide (date de fin après la date de début requises)." });
    }

    driver.blackoutDates.push({ start: startDate, end: endDate, reason: (reason || "").slice(0, 200) });
    await driver.save();

    res.status(201).json({ driver });
  } catch (err) {
    logger.error("addDriverBlackout:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const removeDriverBlackout = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ message: "Chauffeur introuvable." });

    const isOwner = driver.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    driver.blackoutDates = driver.blackoutDates.filter((b) => b._id.toString() !== req.params.blackoutId);
    await driver.save();

    res.json({ driver });
  } catch (err) {
    logger.error("removeDriverBlackout:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Supprimer plusieurs profils à la fois (sélection multiple) ──────────────
// Même principe que vehicleController.bulkDeleteVehicles : un partenaire ne
// peut supprimer que SES propres profils, même s'il envoie des IDs hors
// périmètre (filtrés silencieusement, jamais d'erreur trompeuse).
const MAX_BULK_DELETE = 100;
export const bulkDeleteDrivers = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Liste d'identifiants requise." });
    }
    if (ids.length > MAX_BULK_DELETE) {
      return res.status(400).json({ message: `Maximum ${MAX_BULK_DELETE} profils à la fois.` });
    }
    const validIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));

    const filter = { _id: { $in: validIds } };
    if (!agitEnAdmin(req, "catalogue")) filter.owner = req.user._id;

    const toDelete = await Driver.find(filter).select("_id firstName lastName owner").lean();
    if (toDelete.length === 0) {
      return res.status(404).json({ message: "Aucun profil trouvé ou accès refusé." });
    }

    const deletedIds = toDelete.map((d) => d._id.toString());
    await Driver.deleteMany({ _id: { $in: deletedIds } });

    if (agitEnAdmin(req, "catalogue")) {
      await logAction(req, "driver.admin_bulk_delete", "Driver", null, {
        before: { count: deletedIds.length, ids: deletedIds },
      });
    }

    res.json({ message: `${deletedIds.length} profil(s) supprimé(s).`, deletedCount: deletedIds.length, deletedIds });
  } catch (err) {
    logger.error("bulkDeleteDrivers:", err);
    res.status(500).json({ message: "Erreur suppression multiple." });
  }
};

// ── Modifier un profil chauffeur (propriétaire ou admin) ─────────────────────
// Il n'existait jusqu'ici aucune route d'édition pour un chauffeur (contrairement
// à Vehicle) — un partenaire ne pouvait que créer ou supprimer. Whitelist calquée
// sur vehicleController.updateVehicle : mêmes garde-fous (mass assignment, photos).
/**
 * Valide les zones tarifaires et vérifie le palier d'abonnement.
 *
 * Renvoie `{ error }`, `{ refus }` ou `{ zones }`. Comme ailleurs, DÉFINIR
 * des zones demande le palier ; les RETIRER reste libre — on ne piège pas un
 * partenaire dans une grille qu'il ne pourrait plus simplifier.
 */
async function normaliserZonesTarifaires(user, brut) {
  if (brut === undefined) return {};
  if (!Array.isArray(brut)) return { error: "Zones tarifaires invalides." };
  if (brut.length === 0) return { zones: [] };

  const verdict = await outilOuvert(user, "zonesTarifairesChauffeur");
  if (!verdict.ouvert) {
    return { refus: { message: messageRefus("zonesTarifairesChauffeur"), code: "PLAN_REQUIS", feature: "zonesTarifairesChauffeur" } };
  }

  const zones = [];
  const noms = new Set();
  for (const z of brut.slice(0, 12)) {
    const nom = String(z?.nom || "").trim().slice(0, 60);
    const supplement = Number(z?.supplement);
    if (!nom) return { error: "Chaque zone tarifaire doit porter un nom." };
    if (!Number.isFinite(supplement) || supplement < 0) return { error: `Supplément invalide pour la zone « ${nom} ».` };
    const cle = nom.toLowerCase();
    if (noms.has(cle)) return { error: `Deux zones s'appellent « ${nom} » — le supplément deviendrait ambigu.` };
    noms.add(cle);
    zones.push({ nom, supplement: Math.round(supplement * 100) / 100 });
  }
  return { zones };
}

/**
 * Valide l'offre de mise à disposition longue durée et vérifie le palier.
 *
 * Comme pour les zones tarifaires : ACTIVER l'offre demande le palier, la
 * DÉSACTIVER reste libre. Un partenaire qui redescend d'abonnement doit
 * pouvoir retirer une promesse qu'il ne veut plus tenir — l'enfermer dedans
 * serait le punir d'avoir été client.
 */
async function normaliserMiseADisposition(user, brut, driver) {
  if (brut === undefined) return {};
  if (typeof brut !== "object" || brut === null) return { error: "Offre de mise à disposition invalide." };

  const active = Boolean(brut.active);
  const etaitActive = Boolean(driver?.miseADisposition?.active);
  if (active && !etaitActive) {
    const verdict = await outilOuvert(user, "miseADisposition");
    if (!verdict.ouvert) {
      return { refus: { message: messageRefus("miseADisposition"), code: "PLAN_REQUIS", feature: "miseADisposition" } };
    }
  }
  if (!active) return { offre: { ...(driver?.miseADisposition?.toObject?.() || {}), active: false } };

  if (!(Number(driver?.tarifMois) > 0) && !(Number(brut.tarifMois) > 0)) {
    return { error: "Un tarif au mois est nécessaire avant de proposer une mise à disposition longue durée." };
  }

  const dureeMin = Math.floor(Number(brut.dureeMinMois));
  const dureeMax = Math.floor(Number(brut.dureeMaxMois));
  if (!Number.isFinite(dureeMin) || dureeMin < 1 || dureeMin > 24) return { error: "Durée minimale d'engagement invalide (1 à 24 mois)." };
  if (!Number.isFinite(dureeMax) || dureeMax < dureeMin || dureeMax > 36) return { error: "Durée maximale invalide : elle doit aller de la durée minimale à 36 mois." };

  const paliers = [];
  const seuils = new Set();
  for (const p of Array.isArray(brut.paliers) ? brut.paliers.slice(0, 6) : []) {
    const seuil  = Math.floor(Number(p?.aPartirDeMois));
    const remise = Number(p?.remisePourcent);
    if (!Number.isFinite(seuil) || seuil < 1) return { error: "Chaque palier de remise doit partir d'un nombre de mois." };
    if (!Number.isFinite(remise) || remise < 0 || remise > 100) return { error: `Remise invalide pour le palier « à partir de ${seuil} mois ».` };
    if (seuil > dureeMax) return { error: `Le palier « à partir de ${seuil} mois » dépasse la durée maximale du contrat.` };
    if (seuils.has(seuil)) return { error: `Deux paliers partent de ${seuil} mois — la remise deviendrait ambiguë.` };
    seuils.add(seuil);
    paliers.push({ aPartirDeMois: seuil, remisePourcent: Math.round(remise * 100) / 100 });
  }

  return {
    offre: {
      active: true,
      dureeMinMois: dureeMin,
      dureeMaxMois: dureeMax,
      paliers,
      conditions: brut.conditions ? String(brut.conditions).trim().slice(0, 600) : null,
    },
  };
}

/**
 * Transfert à prix fixe (2026-11-30). `undefined` = non transmis (inchangé).
 * Désactiver est toujours possible ; activer exige un prix et un libellé.
 */
export function normaliserForfaitTransfert(brut) {
  if (brut === undefined) return {};
  if (brut === null || typeof brut !== "object") return { error: "Forfait transfert invalide." };
  const dureeBrute = Number(brut.dureeHeures);
  const dureeHeures = Number.isFinite(dureeBrute) && dureeBrute >= 0.5 && dureeBrute <= 12 ? Math.round(dureeBrute * 2) / 2 : 2;
  if (!brut.actif) {
    return { forfait: { actif: false, libelle: brut.libelle ? String(brut.libelle).trim().slice(0, 80) : null,
      prix: Number(brut.prix) > 0 ? Number(brut.prix) : null, prixEntered: Number(brut.prixEntered) > 0 ? Number(brut.prixEntered) : null, dureeHeures } };
  }
  const prix = Number(brut.prix);
  if (!Number.isFinite(prix) || prix <= 0) return { error: "Indiquez le prix du transfert." };
  const libelle = String(brut.libelle || "").trim().slice(0, 80);
  if (!libelle) return { error: "Indiquez le trajet du transfert (ex. « Aéroport ↔ centre-ville »)." };
  return { forfait: { actif: true, libelle, prix: Math.round(prix * 100) / 100,
    prixEntered: Number(brut.prixEntered) > 0 ? Number(brut.prixEntered) : null, dureeHeures } };
}

/**
 * Au moins un prix réservable (2026-11-30). Un profil sans aucun tarif
 * s'affichait au catalogue mais aucune formule n'était réservable : le client
 * tombait sur « pas encore de tarif » après avoir tout rempli.
 */
export function tarifManquant(d) {
  const tarifs = [d.tarif, d.tarifDemiJournee, d.tarifHeure, d.tarifMois].map(Number);
  const forfait = d.forfaitTransfert?.actif && Number(d.forfaitTransfert.prix) > 0;
  return !tarifs.some((t) => Number.isFinite(t) && t > 0) && !forfait;
}
export const MESSAGE_TARIF_MANQUANT = "Indiquez au moins un tarif (à l'heure, à la demi-journée, à la journée, au mois ou un transfert à prix fixe) : sans prix, aucun client ne peut vous réserver.";

export const updateDriver = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ message: "Chauffeur introuvable." });

    const isOwner = driver.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const EDITABLE = [
      "firstName", "lastName", "phone", "profilePhoto", "cv", "title", "description",
      "tarif", "tarifDemiJournee", "tarifHeure", "tarifMois",
      "tarifEntered", "tarifDemiJourneeEntered", "tarifHeureEntered", "tarifMoisEntered", "priceEntryCurrency",
      "disponibilite", "zone", "ville", "zonesTarifaires", "miseADisposition", "forfaitTransfert",
      "experience", "langues", "permisCategorie", "vehiculePersonnel", "typeVehicule",
      "images", "proposeEmploi",
    ];

    // ── Tarifs dans la devise du pays de la fiche (2026-12-03, lot 3b-1) ───
    // Plus de « devise d'affichage » (zéro conversion) : un ancien choix est
    // remis à zéro à la première modification. Une fiche encore dans une autre devise (USD d'avant la conversion) est
    // d'abord entièrement convertie, puis les montants reçus s'appliquent —
    // jamais un mélange de devises sur une même fiche.
    let conversionTarifs = null;
    {
      const deviseCible = await deviseDuPays(driver.country || null);
      nomsActuelsTarifs(req.body);
      try {
        const tarifs = await normaliserSaisieTarifs(req.body, "chauffeur", deviseCible);
        conversionTarifs = deviseDesTarifs(driver) === deviseCible ? null : await conversionTarifsVersDevise(driver.toObject(), "chauffeur", deviseCible);
        Object.assign(req.body, tarifs);
      } catch (err) {
        if (err.code !== "TAUX_INDISPONIBLE") throw err;
        if (driver.prixDevise) return res.status(503).json({ code: err.code, message: `${err.message} Réessayez dans quelques minutes.` });
        conversionTarifs = null;
      }
    }

    const safeUpdate = {};
    for (const key of EDITABLE) {
      if (req.body[key] !== undefined) safeUpdate[key] = req.body[key];
    }
    if (conversionTarifs) {
      // Les montants reçus priment ; le reste de la fiche est converti.
      for (const [cle, valeur] of Object.entries(conversionTarifs)) {
        const racine = cle.split(".")[0];
        if (racine in safeUpdate) continue;
        safeUpdate[cle] = valeur;
      }
    }
    if (req.body.prixDevise) safeUpdate.prixDevise = req.body.prixDevise;
    if (driver.currency) safeUpdate.currency = null;

    // Fiche complète (2026-12-12) : seuls les champs envoyés sont lus — une
    // fiche d'avant reste modifiable sans tout ressaisir.
    const fiche = normaliserFicheChauffeur(req.body, { exiger: false });
    if (fiche.error) return res.status(400).json({ code: "FICHE_CHAUFFEUR_INCOMPLETE", message: fiche.error });
    Object.assign(safeUpdate, fiche.champs);
    // Fiche venue de l'ancienne application : chaque information complétée
    // sort de la liste « à compléter » (2026-12-16).
    if (driver.ficheACompleter?.length) {
      const i = fiche.champs.inclus;
      const reste = driver.ficheACompleter.filter((c) =>
        c === "horaires" ? !(fiche.champs.horaires?.jours?.length)
          : c === "inclus" ? !(i && [i.carburant, i.peage, i.parking].every((x) => x === true || x === false))
            : true);
      if (reste.length !== driver.ficheACompleter.length) safeUpdate.ficheACompleter = reste;
    }
    const piecesVehicule = await traiterPiecesVehicule(req.body, { exiger: false });
    if (piecesVehicule.error) return res.status(400).json({ code: "DRIVER_DOCS_REQUIRED", message: piecesVehicule.error });
    Object.assign(safeUpdate, piecesVehicule.champs);

    const zonesTarif = await normaliserZonesTarifaires(req.user, safeUpdate.zonesTarifaires);
    if (zonesTarif.error) return res.status(400).json({ message: zonesTarif.error });
    if (zonesTarif.refus) return res.status(403).json(zonesTarif.refus);
    if (zonesTarif.zones !== undefined) safeUpdate.zonesTarifaires = zonesTarif.zones;

    const dispo = await normaliserMiseADisposition(req.user, safeUpdate.miseADisposition, driver);
    if (dispo.error) return res.status(400).json({ message: dispo.error });
    if (dispo.refus) return res.status(403).json(dispo.refus);
    if (dispo.offre !== undefined) safeUpdate.miseADisposition = dispo.offre;

    const transfert = normaliserForfaitTransfert(safeUpdate.forfaitTransfert);
    if (transfert.error) return res.status(400).json({ message: transfert.error });
    if (transfert.forfait !== undefined) safeUpdate.forfaitTransfert = transfert.forfait;

    // Un profil déjà publié ne peut pas retirer son DERNIER prix. Un profil
    // ancien encore sans tarif reste modifiable sur ses autres champs (aucun
    // retrait automatique) : le contrôle ne joue que si un tarif est touché.
    const toucheTarif = ["tarif", "tarifDemiJournee", "tarifHeure", "tarifMois", "forfaitTransfert"].some((k) => safeUpdate[k] !== undefined);
    if (toucheTarif && tarifManquant({ ...driver.toObject(), ...safeUpdate })) {
      return res.status(400).json({ code: "TARIF_REQUIS", message: MESSAGE_TARIF_MANQUANT });
    }

    // Cohérence photos si l'un des deux champs est modifié (voir createDriver)
    const nextProfilePhoto = safeUpdate.profilePhoto !== undefined ? safeUpdate.profilePhoto : driver.profilePhoto;
    const nextVehiculePersonnel = safeUpdate.vehiculePersonnel !== undefined ? safeUpdate.vehiculePersonnel : driver.vehiculePersonnel;
    const nextImages = safeUpdate.images !== undefined ? safeUpdate.images : driver.images;
    if (!nextProfilePhoto) {
      return res.status(400).json({ message: "Photo de profil du chauffeur requise." });
    }
    if (nextVehiculePersonnel && (!nextImages || nextImages.length === 0)) {
      return res.status(400).json({ message: "Au moins une photo du véhicule est requise pour un chauffeur avec véhicule." });
    }
    if (!nextVehiculePersonnel) safeUpdate.images = [];
    const imagesError = validateDriverImages([nextProfilePhoto, ...(nextVehiculePersonnel ? nextImages : [])]);
    if (imagesError) return res.status(400).json({ message: imagesError });

    // uploadBase64Images ignore déjà toute valeur qui n'est pas un data URI
    // (une URL ImageKit déjà hébergée passe donc inchangée) — voir createDriver
    // pour le même correctif à la création.
    if (safeUpdate.profilePhoto !== undefined) {
      [safeUpdate.profilePhoto] = await uploadBase64Images([safeUpdate.profilePhoto], FOLDERS.drivers);
    }
    if (safeUpdate.images?.length) {
      safeUpdate.images = await uploadBase64Images(safeUpdate.images, FOLDERS.drivers);
    }

    // ── CV : facultatif (31/12/2026), contrôlé s'il est joint ───────────────
    if (safeUpdate.proposeEmploi !== undefined) safeUpdate.proposeEmploi = safeUpdate.proposeEmploi === true;
    const cvError = safeUpdate.cv ? validateCv(safeUpdate.cv, false) : null;
    if (cvError) return res.status(400).json({ code: "CV_REQUIS", message: cvError });
    // Même correctif que profilePhoto/images ci-dessus — voir uploadBase64Document.
    if (safeUpdate.cv) {
      safeUpdate.cv = await uploadBase64Document(safeUpdate.cv, FOLDERS.drivers);
    }

    // Rattachement à une entreprise du même propriétaire — même logique que
    // vehicleController.updateVehicle (déplacement du partenaire entre ses
    // propres entreprises/villes, sans changer de compte).
    if (req.body.businessId !== undefined) {
      if (req.body.businessId === null) {
        safeUpdate.business = null;
      } else {
        const business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: driver.owner }).lean() : null);
        if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
        safeUpdate.business = business._id;
      }
    }

    // Permis de conduire : le partenaire peut le joindre ou le remplacer à
    // l'édition (une fiche publiée sans permis ne pouvait jamais se compléter).
    const permis = req.body.licenseDocument;
    if (permis?.frontImage && String(permis.frontImage).startsWith("data:")) {
      for (const img of [permis.frontImage, permis.backImage].filter(Boolean)) {
        const check = validateImageDataUri(img, MAX_DRIVER_DOC_BYTES);
        if (!check.ok) return res.status(400).json({ message: `Permis : ${check.message}` });
      }
      const [recto, verso] = await Promise.all([
        uploadBase64Document(permis.frontImage, FOLDERS.driverDocs),
        uploadBase64Document(permis.backImage || null, FOLDERS.driverDocs),
      ]);
      safeUpdate.licenseDocument = { frontImage: recto, backImage: verso };
    }

    // Fiche publiée dont le partenaire change l'identité ou les pièces (nom,
    // CV, permis) : elle RESTE en ligne (publication directe, exploitant
    // 2026-12-16) et l'admin est prévenu pour contrôler après coup.
    const parAdmin = agitEnAdmin(req, "catalogue") && !isOwner;
    const change = (k) => safeUpdate[k] !== undefined && String(safeUpdate[k] ?? "") !== String(driver[k] ?? "");
    const aControler = !parAdmin && driver.status === "approved"
      && (change("firstName") || change("lastName") || change("cv") || safeUpdate.licenseDocument !== undefined);

    const updated = await Driver.findByIdAndUpdate(req.params.id, safeUpdate, { returnDocument: "after", runValidators: true });
    // Le catalogue public est mis en cache 10 min : sans ceci, un tarif ou la
    // case « embauche » modifiés restaient invisibles au public (24/12/2026).
    cacheClear();
    if (aControler) {
      notifyAdmins(
        "new_driver",
        "🧑‍✈️ Profil chauffeur modifié — à contrôler",
        `${updated.firstName} ${updated.lastName} : nom, CV ou permis modifié par le partenaire. La fiche reste en ligne ; vous pouvez la remettre en attente ou la retirer.`,
        "/admin?tab=chauffeurs",
      ).catch((e) => logger.error("notifyAdmins updateDriver (non bloquant) :", e.message));
    }
    // Permis et CV désormais complets : le partenaire peut devenir validé.
    if (isOwner) await evaluerPartenaire(driver.owner);
    res.json({ driver: isOwner ? await Driver.findById(updated._id) : updated });
  } catch (err) {
    logger.error("updateDriver:", err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Données invalides : " + err.message });
    }
    res.status(500).json({ message: "Erreur mise à jour." });
  }
};

// ── Transférer un profil chauffeur vers un autre compte/entreprise/ville/pays
// (admin uniquement) ─────────────────────────────────────────────────────────
// Un partenaire ne peut déplacer ses propres chauffeurs qu'entre SES entreprises
// (voir updateDriver ci-dessus, businessId) — changer le compte propriétaire
// (owner) reste un outil de support réservé à l'admin (annonce mal rattachée à
// la création, transfert de portefeuille entre partenaires...).
export const transferDriver = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ message: "Chauffeur introuvable." });

    const { ownerId, businessId, country, ville } = req.body;
    const before = { owner: driver.owner, business: driver.business, country: driver.country, ville: driver.ville };
    const update = {};

    let resolvedOwnerId = driver.owner;
    if (ownerId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(ownerId)) {
        return res.status(400).json({ message: "Compte propriétaire invalide." });
      }
      const newOwner = await User.findById(ownerId).select("role").lean();
      if (!newOwner || !["partenaire", "admin"].includes(newOwner.role)) {
        return res.status(400).json({ message: "Le compte destinataire doit être un partenaire." });
      }
      resolvedOwnerId = ownerId;
      update.owner = ownerId;
    }

    if (businessId !== undefined) {
      // Un businessId malformé ferait lever un CastError à findOne (→ 500) au
      // lieu d'un simple refus de saisie.
      if (businessId !== null && !mongoose.Types.ObjectId.isValid(businessId)) {
        return res.status(400).json({ message: "Entreprise invalide." });
      }
      if (businessId === null) {
        update.business = null;
      } else {
        const business = await PartnerBusiness.findOne({ _id: businessId, owner: resolvedOwnerId }).lean();
        if (!business) return res.status(400).json({ message: "Entreprise introuvable pour ce propriétaire." });
        update.business = business._id;
        // Une entreprise choisie fait autorité sur le pays, sauf si un pays est
        // explicitement fourni par ailleurs dans la même requête.
        if (country === undefined) update.country = business.country;
      }
    }
    if (country !== undefined) update.country = country ? String(country).toUpperCase() : null;
    if (ville   !== undefined) update.ville   = ville || undefined;

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ message: "Aucun changement fourni (ownerId, businessId, country ou ville)." });
    }

    const updated = await Driver.findByIdAndUpdate(req.params.id, update, { returnDocument: "after", runValidators: true });
    await logAction(req, "driver.admin_transfer", "Driver", req.params.id, { before, after: update });

    res.json({ driver: updated });
  } catch (err) {
    logger.error("transferDriver:", err);
    res.status(500).json({ message: "Erreur lors du transfert." });
  }
};
