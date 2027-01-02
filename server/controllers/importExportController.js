import logger from "../utils/logger.js";
import mongoose from "mongoose";
import { rangsParProprietaire } from "../services/spotlightEngine.js";
import { etapesClassement, tournerSponsorises, compterAffichages } from "../services/miseEnAvant.js";
import { imageLegereOuRien } from "../utils/imagePayload.js";
import { uploadBase64Images, FOLDERS } from "../config/imagekit.js";
import { creerDossierDepuisDemande } from "../services/dossierImportService.js";
import { codePays, codesDestinations, codesOrigines } from "../constants/dossierImport.js";
import ImportExportRequest     from "../models/ImportExportRequest.js";
import ImporterPartnerProfile  from "../models/ImporterPartnerProfile.js";
import ImportExportListing     from "../models/ImportExportListing.js";
import ImportCostConfig        from "../models/ImportCostConfig.js";
import User                   from "../models/User.js";
import Notification            from "../models/Notification.js";
import PartnerVerification     from "../models/PartnerVerification.js";
import PartnerOnboarding       from "../models/PartnerOnboarding.js";
import PartnerBusiness         from "../models/PartnerBusiness.js";
import { ensureImporterProfile, PROFIL_EXPORT_BLOQUE } from "../utils/ensureImporterProfile.js";
import { refusDePublication } from "../utils/publishingGate.js";
import { outilOuvert, messageRefus } from "../services/planAccess.js";
import { COUNTRY_CODE_TO_NAME } from "../utils/countries.js";
import { cacheGet, cacheSet, buildCacheKey } from "../utils/catalogCache.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { isIncotermCompatible, getIncoterm } from "../constants/incoterms.js";
import { validateListingForPublication } from "../services/ieListingValidation.js";
import { resolveDefaultPartnerBusinessId } from "../utils/ensureDefaultPartnerBusiness.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { isMalformedObjectId } from "../utils/objectId.js";
import { refusDePerimetre } from "../utils/perimetre.js";
import { refusDeQuota } from "../services/quotaAnnonces.js";
import { refuserPublication } from "../utils/maintenanceWatchdog.js";
import { deposerPiece } from "../utils/deposerPiece.js";
import { validateDocumentDataUri } from "../utils/imageValidation.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { deviseDestination } from "../utils/deviseImport.js";
import { controlerFicheIE, lignesBonASavoirIE, nettoyerVin, ANNULATION_IMPORT, VERSION_FICHE_IE } from "../utils/ficheImportExport.js";
import { textes, details } from "../utils/bonASavoir.js";

// Refus 400 si le formulaire annonce la fiche actuelle et qu'elle est
// incomplète ; null sinon (ancien formulaire, fiche complète).
function refusFicheIE(body, existant = null) {
  if (!(Number(body?.ficheIE) >= VERSION_FICHE_IE)) return null;
  const erreurs = controlerFicheIE(body, existant);
  if (!erreurs.length) return null;
  return { code: "FICHE_IE_INCOMPLETE", message: erreurs[0].message, erreurs };
}

// Champ vide du formulaire ("") = non renseigné, jamais 0 : un fret à « 0 DH »
// laissait croire à l'acheteur que le transport était offert.
const coutOuNull = (v) => {
  if (v === null || v === undefined || (typeof v === "string" && !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const statutApresEdition = (statut) =>
  statut === "rejected" ? "pending" : statut === "draft" ? "approved" : statut;
const MAX_LISTING_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_URL_LENGTH    = 2048;

// Bug réel corrigé (audit) : les 3 Notification.create() de ce fichier ne
// déclenchaient jamais d'émission socket temps réel (contrairement au
// patron déjà utilisé dans bookingController.js/partnerOnboardingController.js) —
// le client/partenaire ne voyait la mise à jour qu'au prochain polling (20s).
async function notify(userId, data) {
  if (!userId) return;
  const notif = await Notification.create({ user: userId, ...data }).catch(() => null);
  if (notif && global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", {
      _id: notif._id, ...data, lu: false, createdAt: notif.createdAt,
    });
  }
}

// Même garde que vehicleController.js (validateVehicleImages) — absente ici
// jusqu'à présent : un partenaire pouvait soumettre un blob base64 énorme ou
// une chaîne arbitraire directement dans photos/mainPhoto, avec un risque
// concret de dépasser la limite BSON de 16 Mo par document MongoDB.
function validateListingImages(images) {
  if (!Array.isArray(images)) return null;
  for (const img of images) {
    if (typeof img !== "string" || !img) continue;
    if (img.startsWith("data:")) {
      const check = validateImageDataUri(img, MAX_LISTING_IMAGE_BYTES);
      if (!check.ok) return check.message;
    } else if (!/^https?:\/\//i.test(img) || img.length > MAX_IMAGE_URL_LENGTH) {
      return "Image invalide : URL http(s) ou image encodée attendue.";
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// DEMANDES CLIENT (import/export requests)
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/import-export/requests  — public, pas besoin d'être connecté
/**
 * Les prix par Incoterm sont un outil de palier (`incotermsMultiples`).
 *
 * Refus explicite plutôt que suppression silencieuse : un partenaire qui a
 * saisi trois variantes de prix doit savoir qu'elles n'ont pas été retenues,
 * sinon il croit vendre en CIF alors que l'acheteur voit du FOB. Un palier
 * gratuit garde UN prix et UN Incoterm, ce qui suffit pour vendre.
 */
async function incotermsRefuses(user, incotermPricing) {
  if (!Array.isArray(incotermPricing) || incotermPricing.length === 0) return null;
  const verdict = await outilOuvert(user, "incotermsMultiples");
  return verdict.ouvert ? null : messageRefus("incotermsMultiples");
}

export const createRequest = async (req, res) => {
  try {
    const {
      firstName, lastName, email, phone,
      serviceType, pack,
      sourceCountry, destCountry,
      vehicleType, vehicleMake, vehicleModel, vehicleYear,
      budget, currency, message,
    } = req.body;

    if (!firstName || !lastName || !email) {
      return res.status(400).json({ message: "Prénom, nom et email sont requis." });
    }
    // Trajets ouverts (2026-10-07) : Chine, Émirats, Europe → Maroc, Côte
    // d'Ivoire, Sénégal, Bénin, Togo.
    if ((serviceType || "import") === "import") {
      if (!codesDestinations().includes(codePays(destCountry))) {
        return res.status(400).json({ message: "Destination pas encore ouverte : Maroc, Côte d'Ivoire, Sénégal, Bénin ou Togo." });
      }
      if (sourceCountry && !codesOrigines().includes(codePays(sourceCountry))) {
        return res.status(400).json({ message: "Origine pas encore ouverte : Chine, Émirats arabes unis ou Europe." });
      }
    }

    const request = await ImportExportRequest.create({
      firstName, lastName, email, phone,
      userId: req.user?._id || null,
      serviceType: serviceType || "import",
      pack: pack || "Silver",
      sourceCountry, destCountry,
      vehicleType, vehicleMake, vehicleModel, vehicleYear,
      budget: budget ? Number(budget) : undefined,
      // Budget dans la devise du client : celle envoyée, sinon celle de son
      // pays de destination (lot 4c), jamais l'euro par défaut.
      currency: (typeof currency === "string" && currency.trim() ? currency.trim().toUpperCase() : null)
        || (await deviseDestination(destCountry)) || "MAD",
      message,
    });

    // Notifier les admins — bug réel corrigé (audit) : Notification.insertMany
    // ne pousse jamais l'événement socket temps réel (contrairement à
    // notifyAdmins(), déjà utilisé partout ailleurs sur le site) — l'admin ne
    // découvrait cette demande qu'au prochain rechargement/poll, comme le
    // trou déjà comblé pour vehicle/driver/KYC/showroom.
    notifyAdmins(
      "ie_request",
      "Nouvelle demande Import/Export",
      `${firstName} ${lastName} — Pack ${pack || "Silver"} — ${sourceCountry || "?"} → ${destCountry || "?"}`,
      "/admin?tab=import_export",
    ).catch((e) => logger.error("notifyAdmins createRequest (non bloquant) :", e.message));

    // Le dossier d'import s'ouvre aussitôt : le client suit sa demande depuis
    // « Mes importations ».
    let dossier = null;
    try { dossier = await creerDossierDepuisDemande(request); }
    catch (e) { logger.error("creerDossierDepuisDemande (non bloquant) :", e.message); }

    res.status(201).json({ message: "Demande envoyée avec succès.", request, dossier: dossier ? { _id: dossier._id, reference: dossier.reference } : null });
  } catch (err) {
    logger.error("createRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/requests  — admin only
export const getRequests = async (req, res) => {
  try {
    const { status, limit = 100, page = 1 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safePage  = Math.max(Number(page), 1);
    const filter = {};
    if (status) filter.status = status;

    const [requests, total] = await Promise.all([
      ImportExportRequest.find(filter)
        .populate("userId", "firstName lastName email profilePhoto")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      ImportExportRequest.countDocuments(filter),
    ]);

    res.json({ requests, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getRequests:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/requests/:id/status  — admin only
export const updateRequestStatus = async (req, res) => {
  try {
    const { status, adminNote } = req.body;
    const allowed = ["pending", "processing", "approved", "rejected", "contacted"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }

    const request = await ImportExportRequest.findByIdAndUpdate(
      req.params.id,
      { status, adminNote: adminNote || null, handledBy: req.user._id, handledAt: new Date() },
      { returnDocument: "after" }
    );
    if (!request) return res.status(404).json({ message: "Demande introuvable." });

    // Notifier le demandeur s'il a un compte
    if (request.userId) {
      const labels = {
        processing: "votre demande est en cours de traitement",
        approved:   "votre demande Import/Export a été validée",
        rejected:   "votre demande Import/Export a été refusée",
        contacted:  "notre équipe vous a contacté",
      };
      if (labels[status]) {
        await notify(request.userId, {
          type:    status === "rejected" ? "error" : "success",
          titre:   "Import / Export",
          message: `Bonjour ${request.firstName}, ${labels[status]}.${adminNote ? " Note : " + adminNote : ""}`,
          lien:    "/import-export",
        });
      }
    }

    res.json({ request });
  } catch (err) {
    logger.error("updateRequestStatus:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// DELETE /api/import-export/requests/:id  — admin only
export const deleteRequest = async (req, res) => {
  try {
    await ImportExportRequest.findByIdAndDelete(req.params.id);
    res.json({ message: "Demande supprimée." });
  } catch (err) {
    logger.error("deleteRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// PROFIL PARTENAIRE IMPORTATEUR
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/import-export/importer-profile  — partenaire connecté (son propre profil)
// Auto-provisionne un profil "vérifié" à partir du dossier de l'Offre Partenaire Fondateur signé
// (voir ensureImporterProfile) — un Founding Partner n'a plus besoin de soumettre
// une candidature "Importateur" séparée.
export const getMyImporterProfile = async (req, res) => {
  try {
    const profile = await ImporterPartnerProfile.findOne({ userId: req.user._id })
      || await ensureImporterProfile(req.user);
    res.json({ profile: profile || null });
  } catch (err) {
    logger.error("getMyImporterProfile:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /api/import-export/importer-profile  — partenaire soumet sa candidature
export const submitImporterProfile = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "Réservé aux partenaires." });
    }

    const {
      companyName, rccm, taxId, operatingLicense,
      address, city, country, website,
      documents,
      activityType, operatingCountries, vehicleCategories,
      annualVolume, yearsExperience,
      references, description,
    } = req.body;

    if (!companyName) {
      return res.status(400).json({ message: "Nom de l'entreprise requis." });
    }

    // Pièces justificatives : contrôle du contenu réel (image ou PDF, 6 Mo) puis
    // dépôt sur ImageKit PRIVÉ — le base64 écrit dans le profil dépassait la
    // limite de 16 Mo d'un document MongoDB au-delà de quelques pièces
    // (2026-10-06, même défaut que le portail Fondateur et la page Profil).
    let documentsDeposes = {};
    if (documents && typeof documents === "object") {
      for (const [cle, valeur] of Object.entries(documents)) {
        if (typeof valeur === "string" && valeur.startsWith("data:")) {
          const verif = validateDocumentDataUri(valeur, 6 * 1024 * 1024);
          if (!verif.ok) return res.status(400).json({ message: `Document « ${cle} » : ${verif.message}` });
          documentsDeposes[cle] = await deposerPiece(valeur, FOLDERS.docs, `importateur_${req.user._id}_${cle}`);
        } else if (valeur != null) {
          documentsDeposes[cle] = valeur;
        }
      }
    }

    const existing = await ImporterPartnerProfile.findOne({ userId: req.user._id });

    if (existing) {
      // Mise à jour — ne peut re-soumettre que si rejeté ou not_submitted
      if (!["not_submitted", "rejected"].includes(existing.status)) {
        return res.status(409).json({ message: "Une candidature est déjà en cours ou validée." });
      }
      Object.assign(existing, {
        companyName, rccm, taxId, operatingLicense,
        address, city, country, website,
        // toObject() : diffuser un sous-document Mongoose recopie ses champs
        // internes et casse la validation (piège connu de ce dépôt).
        documents: { ...(existing.documents?.toObject?.() || existing.documents || {}), ...documentsDeposes },
        activityType: activityType || existing.activityType,
        operatingCountries: operatingCountries || existing.operatingCountries,
        vehicleCategories: vehicleCategories || existing.vehicleCategories,
        annualVolume, yearsExperience,
        references, description,
        status: "pending",
        submittedAt: new Date(),
        rejectionReason: null,
      });
      await existing.save();

      // Notifier admins (temps réel — voir notifyAdmins.js)
      notifyAdmins(
        "ie_profile",
        "Candidature importateur re-soumise",
        `${req.user.firstName} ${req.user.lastName} a re-soumis sa candidature importateur.`,
        "/admin?tab=exportateurs",
      ).catch((e) => logger.error("notifyAdmins submitImporterProfile (non bloquant) :", e.message));

      return res.json({ message: "Candidature mise à jour.", profile: existing });
    }

    const profile = await ImporterPartnerProfile.create({
      userId: req.user._id,
      companyName, rccm, taxId, operatingLicense,
      address, city, country, website,
      documents: documentsDeposes,
      activityType: activityType || ["import"],
      operatingCountries: operatingCountries || [],
      vehicleCategories: vehicleCategories || [],
      annualVolume, yearsExperience: yearsExperience || 0,
      references, description,
      status: "pending",
      submittedAt: new Date(),
    });

    // Notifier admins (temps réel — voir notifyAdmins.js)
    notifyAdmins(
      "ie_profile",
      "Nouvelle candidature importateur",
      `${req.user.firstName} ${req.user.lastName} (${companyName}) a soumis sa candidature.`,
      "/admin?tab=exportateurs",
    ).catch((e) => logger.error("notifyAdmins submitImporterProfile (non bloquant) :", e.message));

    res.status(201).json({ message: "Candidature soumise avec succès.", profile });
  } catch (err) {
    // Une valeur hors énumération (activityType inconnu, par exemple) est une
    // erreur du client, pas du serveur : 400 avec le champ en cause, au lieu
    // d'un 500 muet qui laissait le partenaire sans rien à corriger.
    if (err?.name === "ValidationError") {
      const champ = Object.keys(err.errors || {})[0];
      return res.status(400).json({ message: champ ? `Champ invalide : ${champ}.` : "Données invalides." });
    }
    logger.error("submitImporterProfile:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/importer-profiles  — admin : liste toutes les candidatures
export const getImporterProfiles = async (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 500);
    const safePage  = Math.max(Number(page), 1);
    const filter = {};
    if (status) filter.status = status;

    const [profiles, total] = await Promise.all([
      ImporterPartnerProfile.find(filter)
        // `documents` porte les pièces justificatives en base64 — un seul
        // profil en production en contient 5 Mo. Elles ne sont affichées que
        // dans la fiche détail, jamais dans la liste : le panneau les charge
        // via GET /api/import-export/importer-profiles/:id à l'ouverture de la
        // fiche. Les renvoyer ici faisait échouer l'onglet après 90 s.
        .select("-documents")
        .populate("userId", "firstName lastName email phone profilePhoto role business")
        .populate("reviewedBy", "firstName lastName")
        .sort({ submittedAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
      ImporterPartnerProfile.countDocuments(filter),
    ]);

    res.json({ profiles, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getImporterProfiles:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/importer-profiles/:id/review  — admin valide/rejette
export const reviewImporterProfile = async (req, res) => {
  try {
    const { status, rejectionReason, badgeLevel } = req.body;
    const allowed = ["verified", "rejected", "suspended"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }

    const profile = await ImporterPartnerProfile.findByIdAndUpdate(
      req.params.id,
      {
        status,
        rejectionReason: status === "rejected" ? rejectionReason : null,
        badgeLevel: status === "verified" ? (badgeLevel || "silver") : "none",
        reviewedAt: new Date(),
        reviewedBy: req.user._id,
      },
      { returnDocument: "after" }
    ).populate("userId", "firstName lastName email");

    if (!profile) return res.status(404).json({ message: "Profil introuvable." });

    // Mettre à jour importerStatus sur l'User
    await User.findByIdAndUpdate(profile.userId._id, {
      "importerProfile.status": status,
      "importerProfile.badgeLevel": status === "verified" ? (badgeLevel || "silver") : "none",
      "importerProfile.profileId": profile._id,
    });

    // Notifier le partenaire
    await notify(profile.userId._id, {
      type:    status === "verified" ? "success" : "error",
      titre:   status === "verified" ? "Candidature importateur approuvée !" : "Candidature importateur refusée",
      message: status === "verified"
        ? "Félicitations ! Votre profil importateur a été vérifié. Vous pouvez maintenant publier des annonces import/export."
        : `Votre candidature a été refusée.${rejectionReason ? " Motif : " + rejectionReason : ""}`,
      lien:    "/importer-dashboard",
    });

    res.json({ profile });
  } catch (err) {
    logger.error("reviewImporterProfile:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/importer-profiles/:id  — détail d'un profil (admin)
export const getImporterProfileById = async (req, res) => {
  try {
    const profile = await ImporterPartnerProfile.findById(req.params.id)
      .populate("userId", "firstName lastName email phone profilePhoto role business identity");
    if (!profile) return res.status(404).json({ message: "Profil introuvable." });
    res.json({ profile });
  } catch (err) {
    logger.error("getImporterProfileById:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// ANNONCES IMPORT/EXPORT (listings)
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/import-export/listings  — public
export const getListings = async (req, res) => {
  try {
    const { sourceCountry, status, page = 1, limit = 20, partner, country } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const safePage  = Math.max(Number(page), 1);

    // Seul un admin peut consulter les annonces non approuvées (pending/rejected) —
    // sinon n'importe quel visiteur pourrait lister les annonces en attente de
    // validation d'un partenaire via ?status=pending (fuite d'information).
    const isAdmin = agitEnAdmin(req, "import_export");

    const cacheKey = !isAdmin
      ? buildCacheKey("ie_listings", { sourceCountry, page, limit, partner, country })
      : null;
    if (cacheKey) {
      const cached = cacheGet(cacheKey);
      if (cached) { compterAffichages("annonce_ie", cached.listings); return res.json(cached); }
    }

    const filter = isAdmin && status ? { status } : { status: "approved" };

    if (sourceCountry) {
      // `slice` APRÈS l'échappement coupait un antislash doublé en deux et
      // produisait une expression invalide → 500 sur une route publique. Et
      // `sourceCountry` n'était pas converti : `?sourceCountry=a&sourceCountry=b`
      // arrive en TABLEAU et faisait planter `.replace`. Ordre corrigé, comme
      // partout ailleurs dans le projet.
      const escaped = String(sourceCountry).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.sourceCountry = new RegExp(escaped, "i");
    }
    if (partner && /^[0-9a-f]{24}$/i.test(String(partner))) filter.partner = partner;

    // Filtre international (code ISO du pays du visiteur) — une annonce est
    // pertinente pour ce pays si elle en provient (sourceCountry) OU si elle y
    // est proposée à la livraison (availableIn). "INTL"/absent = pas de filtre
    // (comportement actuel inchangé, cohérent avec vehicleController.getVehicles).
    if (country && country !== "INTL") {
      const countryName = COUNTRY_CODE_TO_NAME[String(country).toUpperCase()];
      if (countryName) {
        // Insensible à la casse : sourceCountry/availableIn sont de la saisie
        // libre (datalist, pas un enum strict), la casse exacte n'est pas garantie.
        const re = new RegExp(`^${countryName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
        // Limite d'âge légale à l'importation (audit 2026-11-30) : au Maroc,
        // 58 des 208 annonces proposées avaient plus de 5 ans — visibles,
        // mais impossibles à importer, ce que l'acheteur découvrait au devis.
        // Une annonce SITUÉE dans le pays n'est pas une importation : pas de limite.
        const cfg = await ImportCostConfig.findOne({ country: re, active: true }).select("maxVehicleAgeYears").lean();
        const anneeMin = cfg?.maxVehicleAgeYears != null ? new Date().getFullYear() - cfg.maxVehicleAgeYears : null;
        filter.$or = [
          { sourceCountry: re },
          anneeMin != null ? { availableIn: re, year: { $gte: anneeMin } } : { availableIn: re },
        ];
      }
    }

    // `photos` (base64, jusqu'à plusieurs Mo par annonce) n'est jamais affiché
    // en vue liste — seul `mainPhoto` l'est. Il était pourtant RAPATRIÉ depuis
    // Atlas puis vidé en mémoire : 211 annonces pèsent 441 Mo, soit ~104 Mo
    // transférés pour une page de 50 et ~42 Mo pour la page de 20 de
    // l'interface. En production, la requête dépassait le délai maximum et la
    // route publique renvoyait 500 — catalogue Import/Export inaccessible.
    // `-photos` exclut le champ CÔTÉ BASE : plus rien ne transite.
    // Lot F3a (01/01/2027) : annonces mises en avant d'abord (« Sélection
    // export »), puis rang de formule du partenaire (Premium, Pro, Fondateur),
    // puis les plus récentes — classement fait en base, AVANT la pagination.
    // L'agrégation ne convertit pas les identifiants : `partner` l'est ici.
    const filtreAgg = filter.partner ? { ...filter, partner: new mongoose.Types.ObjectId(String(filter.partner)) } : filter;
    const maintenant = new Date();
    const [listingsTries, total] = await Promise.all([
      ImportExportListing.aggregate([
        { $match: filtreAgg },
        { $addFields: etapesClassement(await rangsParProprietaire(), { proprietaire: "partner", maintenant }) },
        { $sort: { _sponsorise: -1, _rang: -1, createdAt: -1, _id: -1 } },
        { $skip: (safePage - 1) * safeLimit },
        { $limit: safeLimit },
        { $project: { photos: 0, _rang: 0 } },
      ]),
      ImportExportListing.countDocuments(filter),
    ]);
    const listingsRaw = (await ImportExportListing.populate(listingsTries, [
      { path: "partner", select: "firstName lastName profilePhoto business" },
      { path: "importerProfile", select: "companyName badgeLevel" },
    ])).map(({ _sponsorise, ...l }) => ({ ...l, sponsorise: _sponsorise > 0 }));
    // Rotation horaire entre annonces mises en avant de même niveau (lot F3b).
    const listingsTournes = tournerSponsorises(listingsRaw);

    // Le badge « 📷 N » a toujours besoin du NOMBRE de photos. `$size` le
    // calcule dans MongoDB et ne renvoie qu'un entier par annonce : le tableau
    // ne quitte jamais la base. Non bloquant — un badge absent vaut mieux
    // qu'une liste en erreur.
    let comptes = new Map();
    try {
      const ids = listingsTournes.map((l) => l._id);
      const res2 = ids.length
        ? await ImportExportListing.aggregate([
            { $match: { _id: { $in: ids } } },
            { $project: { n: { $size: { $ifNull: ["$photos", []] } } } },
          ])
        : [];
      comptes = new Map(res2.map((r) => [String(r._id), r.n]));
    } catch (err) {
      logger.warn?.("getListings: comptage des photos indisponible", { error: err.message });
    }
    // Même filet que pour les véhicules : `mainPhoto` doit être une URL. La
    // migration a converti l'existant et la création téléverse désormais vers
    // ImageKit, mais cette conversion reste non bloquante — une annonce publiée
    // pendant une indisponibilité du service garderait son base64, et vingt
    // d'entre elles feraient de nouveau tomber la page.
    const listings = listingsTournes.map((l) => ({
      ...l,
      mainPhoto: imageLegereOuRien(l.mainPhoto),
      photosCount: comptes.get(String(l._id)) ?? 0,
    }));

    const payload = { listings, total, pages: Math.ceil(total / safeLimit) };
    if (cacheKey) cacheSet(cacheKey, payload);
    compterAffichages("annonce_ie", listings);
    res.json(payload);
  } catch (err) {
    logger.error("getListings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/listings/mine  — partenaire : ses propres annonces
export const getMyListings = async (req, res) => {
  try {
    const listingsRaw = await ImportExportListing.find({ partner: req.user._id })
      .populate("importerProfile", "companyName badgeLevel status")
      .sort({ createdAt: -1 })
      .lean();
    // `photos` (base64, jusqu'à plusieurs Mo/annonce) n'est jamais affiché en
    // vue liste — seul `mainPhoto` l'est (Catalogue/Favorites/IEListings/...).
    // Le détail (getListingById) reste seul à recevoir le tableau complet.
    const listings = listingsRaw.map((l) => (
      Array.isArray(l.photos) && l.photos.length > 0 ? { ...l, photos: [] } : l
    ));
    res.json({ listings });
  } catch (err) {
    logger.error("getMyListings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/listings/:id  — détail
export const getListingById = async (req, res) => {
  try {
    const listing = await ImportExportListing.findById(req.params.id)
      // Fuite PII/fiscale corrigée (audit sécurité 2026-09) : `business` renvoyait
      // le sous-document COMPLET — companyName, mais aussi RCCM, numéro fiscal et
      // adresse du siège — et `phone` le contact direct du partenaire, sur une
      // route PUBLIQUE. En itérant sur les annonces, on reconstituait l'annuaire
      // fiscal et téléphonique de tous les exportateurs. Le projet applique déjà
      // cette restriction ailleurs (usersController.getPublicProfile, pmsController) :
      // seul le nom commercial et le logo ont vocation à être publics.
      .populate("partner", "firstName lastName profilePhoto business.companyName business.logo")
      .populate("importerProfile", "companyName badgeLevel operatingCountries");

    if (!listing) return res.status(404).json({ message: "Annonce introuvable." });

    // Masquer les annonces non approuvées à tout le monde sauf leur propriétaire et l'admin
    // (sinon une annonce encore en attente/rejetée serait consultable par ID deviné).
    const isOwner = listing.partner?._id?.toString() === req.user?._id?.toString();
    if (listing.status !== "approved" && !agitEnAdmin(req, "import_export") && !isOwner) {
      return res.status(404).json({ message: "Annonce introuvable." });
    }

    // Vue comptabilisée uniquement pour les annonces publiques déjà approuvées
    if (listing.status === "approved") {
      await ImportExportListing.updateOne({ _id: listing._id }, { $inc: { views: 1 } });
    }

    // « Bon à savoir » de l'acheteur : ce que le prix comprend, l'usure, la
    // livraison, les papiers, et la règle d'annulation commune.
    // `bonASavoirDetail` : codes traduisibles, même ordre (utils/bonASavoir.js).
    const lignesBAS = lignesBonASavoirIE(listing);
    res.json({ listing, bonASavoir: textes(lignesBAS), bonASavoirDetail: details(lignesBAS), annulation: ANNULATION_IMPORT });
  } catch (err) {
    logger.error("getListingById:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /api/import-export/listings  — Founding Partner uniquement
// Variantes d'Incoterm proposées par l'exportateur, avec leur prix.
//
// Trois garde-fous, chacun pour une raison vécue :
//  • une règle maritime (FOB/CIF/CFR/FAS) sur un envoi aérien promettrait à
//    l'acheteur une condition de vente inapplicable ;
//  • la règle par défaut de l'annonce n'a pas à être répétée ici — son prix,
//    c'est `price` ;
//  • un prix nul ou négatif rendrait l'importation gratuite dans le devis. On
//    l'efface plutôt que de le refuser : `null` signifie « prix à convenir »,
//    et l'annonce affichera un tiret.
function sanitizeIncotermPricing(entrees, shippingType, incotermParDefaut) {
  if (!Array.isArray(entrees)) return [];
  const vues = new Set();
  return entrees.reduce((acc, e) => {
    const code = String(e?.incoterm || "").toUpperCase();
    if (!code || vues.has(code)) return acc;
    if (code === incotermParDefaut) return acc;
    if (!isIncotermCompatible(code, shippingType)) return acc;
    vues.add(code);
    const prix = Number(e?.price);
    acc.push({ incoterm: code, price: Number.isFinite(prix) && prix > 0 ? prix : null });
    return acc;
  }, []);
}

// Ports nommés par l'Incoterm (2026-12-09) : texte court, liste dédoublonnée
// et bornée — `undefined` quand le champ est absent du corps (garder l'existant).
const nettoyerPort = (v) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, 80) : null);
function nettoyerPorts(liste) {
  if (liste === undefined) return undefined;
  const brut = Array.isArray(liste) ? liste : String(liste || "").split(",");
  const vus = new Set();
  return brut.map(nettoyerPort).filter((p) => p && !vus.has(p.toLowerCase()) && vus.add(p.toLowerCase())).slice(0, 10);
}

export const createListing = async (req, res) => {
  try {
    // Même règle que la location et la vente (exploitant, 2026-12-11) :
    // l'Offre Partenaire Fondateur est facultative, l'export n'en dépend plus.
    if (req.user.role !== "partenaire" && !req.user.isFounder) {
      return res.status(403).json({ code: "PARTENAIRE_REQUIS", message: "La publication d'annonces d'export est réservée aux partenaires." });
    }
    const refusPublication = refusDePublication(req.user, "publier une annonce d'export");
    if (refusPublication) return refuserPublication(req, res, "ImportExportListing", refusPublication);
    // Secteur Import / Export, puis quota du plan (voir perimetre.js et
    // quotaAnnonces.js) — le dashboard masque, le serveur refuse.
    const refusSecteur = refusDePerimetre(req.user, "exportateur", "publier une annonce d'export");
    if (refusSecteur) return refuserPublication(req, res, "ImportExportListing", refusSecteur);
    const refusQuota = await refusDeQuota(req.user, "exportateur");
    if (refusQuota) return refuserPublication(req, res, "ImportExportListing", refusQuota);
    // Suspension/rejet Vérification Partenaire — voir vehicleController.js
    // createVehicle pour l'explication complète : isFounder ne communique
    // jamais avec PartnerVerification, un admin "suspendant" un Founding
    // Partner via l'onglet Vérification Partenaires ne l'empêchait pas de
    // continuer à publier des annonces export.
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
    // ── Entreprise du partenaire (facultatif, comme Vehicle.business) ──────
    // Résolue AVANT la vérification du dossier de l'Offre Partenaire Fondateur ci-dessous : le
    // Programme est désormais PAR ENTITÉ (voir PartnerOnboarding.businessId), le
    // dossier à vérifier est donc celui de l'entité utilisée pour CETTE annonce,
    // pas un dossier arbitraire parmi ceux du partenaire.
    const { businessId } = req.body;
    // Un businessId malformé lèverait un CastError (→ 500) au lieu d'un refus clair.
    if (isMalformedObjectId(businessId)) return res.status(400).json({ message: "Entreprise invalide." });
    let business = null;
    if (businessId) {
      business = await PartnerBusiness.findOne({ _id: businessId, owner: req.user._id }).lean();
      if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
    }

    // Plafond annonces pour un Founding Partner "particulier" — même principe
    // que INDIVIDUAL_SELLER_MAX_ACTIVE (vehicleController.js), mais ce champ
    // vient de PartnerOnboarding.legalEntityType (pas User.sellerType, qui
    // concerne uniquement le marché local location/vente).
    const INDIVIDUAL_FOUNDER_MAX_ACTIVE = 10;
    // Si l'annonce ne précise pas d'entité, on retombe sur l'entité par défaut
    // du partenaire (le cas courant pour un particulier n'ayant jamais choisi
    // d'entité explicitement) plutôt que de chercher un dossier businessId:null,
    // qui n'existe plus après la migration vers le Founding Partner par entité.
    const onboardingBusinessId = business?._id || await resolveDefaultPartnerBusinessId(req.user._id);
    const onboarding = await PartnerOnboarding.findOne({ userId: req.user._id, businessId: onboardingBusinessId }).select("legalEntityType").lean();
    if (onboarding?.legalEntityType === "particulier") {
      const activeCount = await ImportExportListing.countDocuments({ partner: req.user._id, status: { $ne: "rejected" } });
      if (activeCount >= INDIVIDUAL_FOUNDER_MAX_ACTIVE) {
        return res.status(403).json({
          code:    "LISTING_LIMIT_REACHED",
          message: `Les Partenaires Fondateurs "Particulier" sont limités à ${INDIVIDUAL_FOUNDER_MAX_ACTIVE} annonces actives.`,
        });
      }
    }

    const importerProfile = await ensureImporterProfile(req.user);
    if (!importerProfile) return res.status(403).json(PROFIL_EXPORT_BLOQUE);

    const {
      title, make, model, year, mileage, fuelType, transmission,
      bodyType, color, condition, description,
      sourceCountry, sourceCity, availableIn,
      price, currency, priceIncludes, negotiable, stockQty,
      photos, mainPhoto,
      vin, vehicleHistory, estimatedShippingCost, shippingCostCurrency,
      estimatedDelay, shippingType, exportDocumentsAvailable, videoUrl,
      acceptedPaymentMethods, incoterm, incotermPricing, portDepart, portsArrivee,
    } = req.body;

    const refusIncoterms = await incotermsRefuses(req.user, incotermPricing);
    if (refusIncoterms) {
      return res.status(403).json({ message: refusIncoterms, code: "PLAN_REQUIS", feature: "incotermsMultiples" });
    }

    // Contrôle complet avant publication. La validation se résumait à
    // « Champs obligatoires manquants » — sans dire lesquels : le partenaire
    // corrigeait au hasard, ou renonçait. Elle distingue désormais ce qui
    // BLOQUE de ce qui mérite un AVERTISSEMENT, ce dernier étant le plus utile :
    // une annonce dont le véhicule dépasse la limite d'âge d'un pays de
    // destination est parfaitement valide, mais le véhicule y serait refusé au
    // port. Le partenaire doit le savoir avant de publier, pas le découvrir
    // après le paiement de l'acheteur.
    const controle = await validateListingForPublication(req.body);
    if (!controle.valid) {
      return res.status(400).json({
        message: controle.errors[0].message,
        errors: controle.errors,
        warnings: controle.warnings,
      });
    }
    // Fiche complète (décisions de l'exploitant, 13/12/2026) : exigée seulement
    // du formulaire actuel (`ficheIE: 2`) — l'application iOS 1.1 et les
    // anciens appels publient comme avant.
    const refusFiche = refusFicheIE(req.body);
    if (refusFiche) return res.status(400).json(refusFiche);

    const imagesError = validateListingImages([...(photos || []), mainPhoto].filter(Boolean));
    if (imagesError) return res.status(400).json({ message: imagesError });

    // Les photos envoyées par le partenaire arrivent en base64. Stockées telles
    // quelles DANS le document, elles l'alourdissaient de plusieurs mégaoctets :
    // 211 annonces pesaient 441 Mo et la route publique de liste finissait par
    // dépasser le délai maximum — panne réelle du catalogue Import/Export, voir
    // scripts/migrateIEPhotosToImageKit.mjs. On les héberge donc sur ImageKit
    // dès la création, et le document ne garde que des URL.
    //
    // Le partenaire continue d'envoyer SES vraies photos exactement comme
    // avant : rien ne change pour lui, seul l'endroit où l'image est rangée
    // change. Sans identifiants ImageKit, uploadBase64Images renvoie l'entrée
    // inchangée — la publication reste possible, jamais bloquée par
    // l'indisponibilité d'un service tiers.
    const photosHebergees   = await uploadBase64Images(photos || [], FOLDERS.vehicles);
    const [mainPhotoHeberge] = mainPhoto
      ? await uploadBase64Images([mainPhoto], FOLDERS.vehicles)
      : [null];

    const listing = await ImportExportListing.create({
      partner: req.user._id,
      business: business?._id || null,
      importerProfile: importerProfile._id,
      title, make, model, year: Number(year),
      mileage: Number(mileage) || 0,
      fuelType, transmission, bodyType, color,
      condition: condition || "occasion",
      description,
      sourceCountry, sourceCity,
      availableIn: availableIn || [],
      // USD par défaut : devise de cotation des exportateurs et pivot de la
      // plateforme. L'euro par défaut étiquetait « EUR » un prix saisi en
      // dollars, avec ~8 % d'écart pour l'acheteur.
      price: Number(price), currency: currency || "USD",
      priceIncludes: priceIncludes || [],
      negotiable: !!negotiable,
      stockQty: Number(stockQty) || 1,
      photos: photosHebergees,
      mainPhoto: mainPhotoHeberge || (photosHebergees?.[0] || null),
      vin: nettoyerVin(vin),
      vehicleHistory: vehicleHistory || null,
      estimatedShippingCost: coutOuNull(estimatedShippingCost),
      shippingCostCurrency: shippingCostCurrency || "USD",
      estimatedDelay: estimatedDelay || null,
      shippingType: shippingType || null,
      exportDocumentsAvailable: exportDocumentsAvailable || [],
      videoUrl: videoUrl || null,
      acceptedPaymentMethods: acceptedPaymentMethods || [],
      incoterm: incoterm || null,
      // Sans cette ligne, le champ serait ignoré SANS ERREUR : le formulaire
      // afficherait « enregistré » et les variantes n'existeraient pas. C'est
      // le motif exact qui avait laissé Vehicle.featured mort pendant des mois.
      incotermPricing: sanitizeIncotermPricing(incotermPricing, shippingType, incoterm),
      portDepart: nettoyerPort(portDepart),
      portsArrivee: nettoyerPorts(portsArrivee) || [],
      // Publication directe (exploitant, 13/12/2026) : plus de modération
      // préalable. L'admin peut toujours retirer l'annonce ; approvedBy null =
      // publiée d'office, sans décision humaine.
      status: "approved",
      approvedBy: null,
      approvedAt: new Date(),
    });

    // Notifier admins (temps réel — voir notifyAdmins.js)
    notifyAdmins(
      "ie_listing",
      "Nouvelle annonce import/export publiée",
      `${req.user.firstName} ${req.user.lastName} — ${title} (${sourceCountry})`,
      "/admin?tab=import_export",
    ).catch((e) => logger.error("notifyAdmins createListing (non bloquant) :", e.message));

    // Les avertissements accompagnent la réussite : l'annonce est bien créée,
    // mais le partenaire apprend tout de suite ce qui la desservira — véhicule
    // refusé au port dans l'un des pays visés, absence d'Incoterm, trop peu de
    // photos. Le lui dire après coup, c'est le lui laisser découvrir par
    // l'absence d'acheteurs.
    res.status(201).json({
      message: "Annonce publiée.",
      listing,
      warnings: controle.warnings,
    });
  } catch (err) {
    logger.error("createListing:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PUT /api/import-export/listings/:id  — partenaire modifie (si draft ou rejected)
export const updateListing = async (req, res) => {
  try {
    const isAdmin = agitEnAdmin(req, "import_export");
    // Le filtre `partner: req.user._id` excluait de fait TOUT admin (son ID ne
    // correspond jamais au partenaire propriétaire) — l'édition admin de cet
    // endpoint était inatteignable malgré les vérifications `role !== admin`
    // plus bas qui laissaient croire le contraire.
    const listing = await ImportExportListing.findOne(
      isAdmin ? { _id: req.params.id } : { _id: req.params.id, partner: req.user._id }
    );
    if (!listing) return res.status(404).json({ message: "Annonce introuvable." });
    // Une vente conclue ("sold") est un historique figé — tout le reste
    // (draft/pending/approved/rejected/archived) reste modifiable par le
    // partenaire propriétaire. Modifier une annonce déjà approuvée la repasse
    // en "pending" ci-dessous (re-modération), cohérent avec vehicleController.
    if (listing.status === "sold" && !isAdmin) {
      return res.status(403).json({ message: "Une annonce vendue ne peut plus être modifiée." });
    }

    // Whitelist des champs modifiables par le partenaire (évite le mass assignment)
    const {
      title, make, model, year, mileage, fuelType, transmission,
      bodyType, color, condition, description,
      sourceCountry, sourceCity, availableIn,
      price, currency, priceIncludes, negotiable, stockQty,
      photos, mainPhoto,
      vin, vehicleHistory, estimatedShippingCost, shippingCostCurrency,
      estimatedDelay, shippingType, exportDocumentsAvailable, videoUrl,
      acceptedPaymentMethods, incoterm, incotermPricing, businessId, portDepart, portsArrivee,
    } = req.body;

    const refusIncoterms = await incotermsRefuses(req.user, incotermPricing);
    if (refusIncoterms) {
      return res.status(403).json({ message: refusIncoterms, code: "PLAN_REQUIS", feature: "incotermsMultiples" });
    }

    let business = undefined;
    if (businessId !== undefined) {
      if (businessId !== null && isMalformedObjectId(businessId)) {
        return res.status(400).json({ message: "Entreprise invalide." });
      }
      if (businessId === null) {
        business = null;
      } else {
        business = await PartnerBusiness.findOne({ _id: businessId, owner: listing.partner }).lean();
        if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
      }
    }

    // Fiche complète jugée sur les valeurs effectives (corps + annonce) —
    // avant l'hébergement des photos, pour ne rien envoyer à ImageKit en vain.
    const refusFiche = refusFicheIE(req.body, listing);
    if (refusFiche) return res.status(400).json(refusFiche);

    const photosMaj = photos ? await uploadBase64Images(photos, FOLDERS.vehicles) : undefined;
    const [mainPhotoMaj] = mainPhoto ? await uploadBase64Images([mainPhoto], FOLDERS.vehicles) : [undefined];

    const imagesError = validateListingImages([...(photos || []), mainPhoto].filter(Boolean));
    if (imagesError) return res.status(400).json({ message: imagesError });
    if (availableIn !== undefined && (!Array.isArray(availableIn) || availableIn.length === 0)) {
      return res.status(400).json({ message: "Indiquez au moins un pays de destination (livraison disponible vers)." });
    }
    // Un champ omis garde son ancienne valeur (voir Object.assign plus bas) —
    // la validation doit donc tenir compte de la valeur effective résultante,
    // pas seulement de ce que ce PUT envoie.
    const effectiveIncoterm = incoterm !== undefined ? incoterm : listing.incoterm;
    const effectiveShippingType = shippingType !== undefined ? shippingType : listing.shippingType;
    if (effectiveIncoterm && !isIncotermCompatible(effectiveIncoterm, effectiveShippingType)) {
      return res.status(400).json({ message: "Cet Incoterm est réservé au transport maritime — choisissez FAS, FOB, CFR ou CIF uniquement avec un type de transport maritime." });
    }

    // Un champ omis (undefined) doit garder sa valeur existante — l'ancienne
    // version écrasait directement title/make/model/fuelType/... par
    // `undefined` dès qu'un appelant envoyait un payload partiel (aucune UI ne
    // le fait aujourd'hui, mais l'API elle-même le permettait), ce qui faisait
    // échouer la validation Mongoose des champs requis à la sauvegarde.
    Object.assign(listing, {
      title: title !== undefined ? title : listing.title,
      make: make !== undefined ? make : listing.make,
      model: model !== undefined ? model : listing.model,
      year: year ? Number(year) : listing.year,
      mileage: mileage !== undefined ? Number(mileage) : listing.mileage,
      fuelType: fuelType !== undefined ? fuelType : listing.fuelType,
      transmission: transmission !== undefined ? transmission : listing.transmission,
      bodyType: bodyType !== undefined ? bodyType : listing.bodyType,
      color: color !== undefined ? color : listing.color,
      condition: condition !== undefined ? condition : listing.condition,
      description: description !== undefined ? description : listing.description,
      sourceCountry: sourceCountry !== undefined ? sourceCountry : listing.sourceCountry,
      sourceCity: sourceCity !== undefined ? sourceCity : listing.sourceCity,
      availableIn: availableIn || listing.availableIn,
      price: price ? Number(price) : listing.price,
      currency: currency || listing.currency,
      priceIncludes: priceIncludes || listing.priceIncludes,
      negotiable: negotiable !== undefined ? !!negotiable : listing.negotiable,
      stockQty: stockQty ? Number(stockQty) : listing.stockQty,
      photos: photosMaj || listing.photos,
      mainPhoto: mainPhotoMaj || listing.mainPhoto,
      vin: vin !== undefined ? nettoyerVin(vin) : listing.vin,
      vehicleHistory: vehicleHistory !== undefined ? vehicleHistory : listing.vehicleHistory,
      estimatedShippingCost: estimatedShippingCost !== undefined ? coutOuNull(estimatedShippingCost) : listing.estimatedShippingCost,
      shippingCostCurrency: shippingCostCurrency || listing.shippingCostCurrency,
      estimatedDelay: estimatedDelay !== undefined ? estimatedDelay : listing.estimatedDelay,
      shippingType: shippingType !== undefined ? shippingType : listing.shippingType,
      exportDocumentsAvailable: exportDocumentsAvailable || listing.exportDocumentsAvailable,
      videoUrl: videoUrl !== undefined ? videoUrl : listing.videoUrl,
      acceptedPaymentMethods: acceptedPaymentMethods || listing.acceptedPaymentMethods,
      // `undefined` = champ absent du corps → on garde l'existant. Un tableau
      // vide EFFACE volontairement les variantes : le partenaire doit pouvoir
      // n'en proposer plus aucune, pas seulement les modifier.
      incotermPricing: incotermPricing === undefined
        ? listing.incotermPricing
        : sanitizeIncotermPricing(incotermPricing, effectiveShippingType, effectiveIncoterm),
      incoterm: effectiveIncoterm || null,
      portDepart: portDepart !== undefined ? nettoyerPort(portDepart) : listing.portDepart,
      portsArrivee: nettoyerPorts(portsArrivee) ?? listing.portsArrivee,
      business: business !== undefined ? (business?._id || null) : listing.business,
      // Publication directe (exploitant, 13/12/2026) : une annonce publiée le
      // reste quand son exportateur la modifie. Exceptions voulues : une
      // annonce REFUSÉE par l'admin repasse en revue (la modifier ne doit pas
      // suffire à contourner le refus) ; une annonce encore en attente ou
      // archivée garde son statut (les annonces en attente restent à l'admin).
      // Une édition admin ne touche jamais au statut.
      status: isAdmin ? listing.status : statutApresEdition(listing.status),
      updatedAt: new Date(),
    });
    await listing.save();
    res.json({ listing });
  } catch (err) {
    logger.error("updateListing:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// POST /api/import-export/listings/bulk-logistics — saisie groupée (2026-12-09)
//
// Un exportateur de plusieurs centaines d'annonces devait renseigner
// l'Incoterm annonce par annonce : aucune ne l'avait jamais été. Cette route
// applique EN UNE FOIS l'Incoterm par défaut et les conditions logistiques
// (transport, fret estimé, délai) à ses annonces.
//
// Choix délibéré : ces champs ne décrivent pas le véhicule, ils précisent ce
// que couvre le prix. Contrairement à une édition d'annonce (updateListing),
// ils ne repassent PAS l'annonce en modération — sinon tout le catalogue de
// l'exportateur disparaîtrait d'un coup en attente de validation. L'admin est
// prévenu de chaque saisie groupée. Titre, prix, photos et description restent
// modifiables uniquement annonce par annonce, avec re-modération.
const TRANSPORTS = ["maritime", "terrestre", "aerien", "multiple"];
export const updateListingsLogisticsBulk = async (req, res) => {
  try {
    const { incoterm, shippingType, estimatedShippingCost, shippingCostCurrency, estimatedDelay, portDepart, portsArrivee } = req.body || {};
    const seulementSansIncoterm = req.body?.seulementSansIncoterm !== false;
    const code = String(incoterm || "").toUpperCase();
    if (!getIncoterm(code)) return res.status(400).json({ message: "Choisissez un Incoterm valide." });
    if (shippingType != null && shippingType !== "" && !TRANSPORTS.includes(shippingType)) {
      return res.status(400).json({ message: "Mode de transport invalide." });
    }
    const transport = shippingType || null;
    if (transport && !isIncotermCompatible(code, transport)) {
      return res.status(400).json({ message: "Cet Incoterm est réservé au transport maritime — choisissez FAS, FOB, CFR ou CIF uniquement avec un type de transport maritime." });
    }
    const fret = estimatedShippingCost === undefined || estimatedShippingCost === null || estimatedShippingCost === ""
      ? undefined : Number(estimatedShippingCost);
    if (fret !== undefined && !(Number.isFinite(fret) && fret >= 0)) {
      return res.status(400).json({ message: "Le fret estimé doit être un montant positif." });
    }
    if (fret !== undefined && !/^[A-Z]{3}$/.test(String(shippingCostCurrency || ""))) {
      return res.status(400).json({ message: "Indiquez la devise du fret estimé." });
    }

    const base = { partner: req.user._id, status: { $ne: "sold" } };
    if (seulementSansIncoterm) base.incoterm = { $in: [null, ""] };
    // Une règle maritime (FOB, CIF…) ne s'applique pas à une annonce déjà
    // déclarée en transport aérien ou terrestre : on la laisse intacte et on la
    // compte comme ignorée, plutôt que de promettre une condition inapplicable.
    const filtre = { ...base };
    if (!transport && getIncoterm(code).group === "maritime") filtre.shippingType = { $in: [null, "", "maritime"] };

    const set = { incoterm: code, updatedAt: new Date() };
    if (transport) set.shippingType = transport;
    if (fret !== undefined) { set.estimatedShippingCost = fret; set.shippingCostCurrency = shippingCostCurrency; }
    if (typeof estimatedDelay === "string" && estimatedDelay.trim()) set.estimatedDelay = estimatedDelay.trim().slice(0, 60);
    // Ports : seulement s'ils sont renseignés — un champ vide ne doit pas
    // effacer le port déjà saisi annonce par annonce.
    if (nettoyerPort(portDepart)) set.portDepart = nettoyerPort(portDepart);
    const ports = nettoyerPorts(portsArrivee);
    if (ports?.length) set.portsArrivee = ports;

    const visees = await ImportExportListing.countDocuments(base);
    // La règle par défaut n'a pas à figurer aussi parmi les variantes de prix.
    const r = await ImportExportListing.updateMany(filtre, { $set: set, $pull: { incotermPricing: { incoterm: code } } });
    const modifiees = r.modifiedCount ?? 0;
    const ignorees = Math.max(visees - (r.matchedCount ?? 0), 0);

    if (modifiees > 0) {
      notifyAdmins(
        "ie_listing",
        "Saisie groupée d'Incoterm",
        `${req.user.firstName || ""} ${req.user.lastName || ""} — ${code} appliqué à ${modifiees} annonce(s) export`,
        "/admin?tab=import_export",
      ).catch((e) => logger.error("notifyAdmins bulk-logistics (non bloquant) :", e.message));
    }
    res.json({ modifiees, ignorees, incoterm: code });
  } catch (err) {
    logger.error("updateListingsLogisticsBulk:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/listings/:id/status  — admin valide/rejette
export const updateListingStatus = async (req, res) => {
  try {
    const { status, adminNote } = req.body;
    const allowed = ["approved", "rejected", "archived"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }

    const listing = await ImportExportListing.findByIdAndUpdate(
      req.params.id,
      {
        status,
        adminNote: adminNote || null,
        // `approvedBy/At` n'étaient remis à null que parce que le statut n'était
        // pas "approved" — archiver une annonce DÉJÀ validée effaçait donc la
        // trace de qui l'avait validée et quand. On ne les touche qu'à la
        // validation elle-même, ou à un refus explicite.
        ...(status === "approved"
          ? { approvedBy: req.user._id, approvedAt: new Date() }
          : status === "rejected"
            ? { approvedBy: null, approvedAt: null }
            : {}),
      },
      { returnDocument: "after" }
    ).populate("partner", "firstName lastName");

    if (!listing) return res.status(404).json({ message: "Annonce introuvable." });

    // Notifier le partenaire
    // L'archivage annonçait au partenaire « Votre annonce a été refusée » —
    // message faux et alarmant pour une annonce publiée puis simplement retirée.
    const isArchived = status === "archived";
    await notify(listing.partner._id, {
      type:    status === "approved" ? "success" : isArchived ? "info" : "error",
      titre:   status === "approved" ? "Annonce import/export publiée !"
             : isArchived ? "Annonce import/export archivée"
             : "Annonce import/export refusée",
      message: status === "approved"
        ? `Votre annonce "${listing.title}" est maintenant publiée sur VIT AUTO.`
        : isArchived
          ? `Votre annonce "${listing.title}" a été retirée du catalogue.${adminNote ? " Motif : " + adminNote : ""}`
          : `Votre annonce "${listing.title}" a été refusée.${adminNote ? " Motif : " + adminNote : ""}`,
      lien:    "/importer-dashboard",
    });

    res.json({ listing });
  } catch (err) {
    logger.error("updateListingStatus:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// DELETE /api/import-export/listings/:id  — partenaire ou admin
export const deleteListing = async (req, res) => {
  try {
    const filter = agitEnAdmin(req, "import_export")
      ? { _id: req.params.id }
      : { _id: req.params.id, partner: req.user._id };

    const listing = await ImportExportListing.findOneAndDelete(filter);
    if (!listing) return res.status(404).json({ message: "Annonce introuvable." });
    res.json({ message: "Annonce supprimée." });
  } catch (err) {
    logger.error("deleteListing:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/listings/admin  — admin : toutes les annonces (tous statuts)
export const getAdminListings = async (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 500);
    const safePage  = Math.max(Number(page), 1);
    const filter = {};
    if (status) filter.status = status;

    const [listingsRaw, total] = await Promise.all([
      ImportExportListing.find(filter)
        // `photos` (base64, 1,7 Mo par annonce en moyenne, 372 Mo au total)
        // était écarté APRÈS la requête — donc lu en base et transféré pour
        // rien. L'exclusion se fait maintenant au niveau de la requête.
        .select("-photos")
        .populate("partner", "firstName lastName email profilePhoto")
        .populate("importerProfile", "companyName badgeLevel")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
      ImportExportListing.countDocuments(filter),
    ]);
    // `photos` n'est jamais affiché en vue liste — seul `mainPhoto` l'est
    // (Catalogue/Favorites/IEListings/...). Le détail (getListingById) reste
    // seul à recevoir le tableau complet. Le tableau vide est conservé pour ne
    // pas changer la forme de la réponse attendue par le panneau.
    const listings = listingsRaw.map((l) => ({ ...l, photos: [] }));

    res.json({ listings, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getAdminListings:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// STATS — admin dashboard
// ─────────────────────────────────────────────────────────────────────────────

export const getStats = async (req, res) => {
  try {
    const [
      totalRequests, pendingRequests, approvedRequests, rejectedRequests,
      totalProfiles, pendingProfiles, verifiedProfiles,
      totalListings, pendingListings, approvedListings,
    ] = await Promise.all([
      ImportExportRequest.countDocuments(),
      ImportExportRequest.countDocuments({ status: "pending" }),
      ImportExportRequest.countDocuments({ status: "approved" }),
      ImportExportRequest.countDocuments({ status: "rejected" }),
      ImporterPartnerProfile.countDocuments(),
      ImporterPartnerProfile.countDocuments({ status: "pending" }),
      ImporterPartnerProfile.countDocuments({ status: "verified" }),
      ImportExportListing.countDocuments(),
      ImportExportListing.countDocuments({ status: "pending" }),
      ImportExportListing.countDocuments({ status: "approved" }),
    ]);

    res.json({
      requests: { total: totalRequests, pending: pendingRequests, approved: approvedRequests, rejected: rejectedRequests },
      profiles: { total: totalProfiles, pending: pendingProfiles, verified: verifiedProfiles },
      listings: { total: totalListings, pending: pendingListings, approved: approvedListings },
    });
  } catch (err) {
    logger.error("getStats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
