import mongoose from "mongoose";
import logger from "../utils/logger.js";
import { avecRepliMondial } from "../utils/repliMondial.js";
import Activity from "../models/Activity.js";
import { appliquerRegleDemo } from "../services/demo/regleDemo.js";
import User from "../models/User.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import Notification from "../models/Notification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import { outilOuvert, messageRefus } from "../services/planAccess.js";
import { cacheGet, cacheSet, cacheClear, buildCacheKey } from "../utils/catalogCache.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { logAction } from "../middleware/auditLog.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { uploadBase64Images, FOLDERS } from "../config/imagekit.js";
import { refusDePublication } from "../utils/publishingGate.js";
import { refusDePerimetre } from "../utils/perimetre.js";
import { refusDeQuota } from "../services/quotaAnnonces.js";
import { ACTIVITY_TYPES, ACTIVITY_PRICE_UNITS } from "../constants/activityTypes.js";
import { refuserPublication } from "../utils/maintenanceWatchdog.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { normaliserSaisieTarifs, conversionTarifsVersDevise, deviseDesTarifs } from "../utils/prixTarifs.js";
import { deviseDuPays } from "../utils/montantLocal.js";
import { normaliserFicheActivite, VERSION_FICHE_ACTIVITE, lignesFicheActivite } from "../utils/ficheActivite.js";
import { textes, details } from "../utils/bonASavoir.js";
import { modalitesPourReservation } from "../services/payment/modalites.js";
import { delaiReponsePartenaire } from "../services/delaiReponse.js";
import { lireLigneActivite, manquesActivite } from "../services/importActivites.js";
import { rangsParProprietaire } from "../services/spotlightEngine.js";
import { classerCatalogue, estSponsorise, compterAffichages } from "../services/miseEnAvant.js";
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const MAX_ACTIVITY_IMAGE_BYTES = 6 * 1024 * 1024; // cohérent avec Vehicle/Driver
const MAX_IMAGE_URL_LENGTH     = 2048;

// Même validation que vehicleController.validateVehicleImages/driverController
// .validateDriverImages — jamais de blob arbitraire en dehors du flux prévu
// (compression client + upload ImageKit).
function validateActivityImages(images) {
  if (!Array.isArray(images)) return null;
  for (const img of images) {
    if (typeof img !== "string" || !img) continue;
    if (img.startsWith("data:")) {
      const check = validateImageDataUri(img, MAX_ACTIVITY_IMAGE_BYTES);
      if (!check.ok) return check.message;
    } else if (!/^https?:\/\//i.test(img) || img.length > MAX_IMAGE_URL_LENGTH) {
      return "Image invalide : URL http(s) ou image encodée attendue.";
    }
  }
  return null;
}

const EDITABLE = [
  "activityType", "title", "description",
  "price", "priceUnit", "currency", "priceEntered", "priceEntryCurrency",
  "durationMinutes", "capacity",
  "essaiDisponible", "essaiDurationMinutes", "essaiPrice",
  "weatherDependent",
  "tarifsGroupe",
  "images", "thumbnail",
  "ville", "adresse", "coordonnees",
  "available", "manuallyPaused",
];

// ── Créer une annonce activité (partenaire) ───────────────────────────────
/**
 * Valide et normalise les paliers de groupe, et vérifie le palier d'abonnement.
 *
 * Renvoie `{ error }`, `{ refus }` ou `{ paliers }`. La validation est ici et
 * pas dans le modèle : un message qui dit CE QUI cloche vaut mieux qu'un
 * ValidationError Mongoose, que le partenaire ne sait pas lire.
 */
async function normaliserTarifsGroupe(user, brut) {
  if (brut === undefined) return {};
  if (!Array.isArray(brut)) return { error: "Tarifs de groupe invalides." };
  if (brut.length === 0) return { paliers: [] }; // retirer reste toujours libre

  const verdict = await outilOuvert(user, "tarifsGroupe");
  if (!verdict.ouvert) {
    return { refus: { message: messageRefus("tarifsGroupe"), code: "PLAN_REQUIS", feature: "tarifsGroupe" } };
  }

  const paliers = [];
  const seuils = new Set();
  for (const p of brut.slice(0, 8)) {
    const seuil = Math.floor(Number(p?.aPartirDe));
    const prix  = Number(p?.prixParPersonne);
    if (!Number.isFinite(seuil) || seuil < 2) {
      return { error: "Un palier de groupe commence à 2 participants au minimum." };
    }
    if (!Number.isFinite(prix) || prix < 0) return { error: "Prix de groupe invalide." };
    if (seuils.has(seuil)) return { error: `Deux paliers commencent à ${seuil} participants — le prix deviendrait ambigu.` };
    seuils.add(seuil);
    paliers.push({ aPartirDe: seuil, prixParPersonne: Math.round(prix * 100) / 100 });
  }
  return { paliers };
}

export const createActivity = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "Réservé aux partenaires." });
    }

    // Même gating que vehicleController.createVehicle : KYC identité suffit
    // pour un particulier, certification partenaire complète sinon (sauf
    // Founding Partner déjà vérifié).
    const refus = refusDePublication(req.user, "publier une annonce");
    if (refus) return refuserPublication(req, res, "Activity", refus);

    // Secteur Activités & loisirs, puis quota du plan (voir perimetre.js et
    // quotaAnnonces.js) — le dashboard masque, le serveur refuse.
    const refusSecteur = refusDePerimetre(req.user, "loisirs", "publier une activité");
    if (refusSecteur) return refuserPublication(req, res, "Activity", refusSecteur);
    const refusQuota = await refusDeQuota(req.user, "loisirs");
    if (refusQuota) return refuserPublication(req, res, "Activity", refusQuota);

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
      try {
        const tarifs = await normaliserSaisieTarifs(req.body, "activite", deviseCible);
        Object.assign(req.body, tarifs);
        prixDeviseFiche = tarifs.prixDevise || deviseCible;
      } catch (err) {
        if (err.code !== "TAUX_INDISPONIBLE") throw err;
        logger.warn(`createActivity : ${err.message} — tarifs enregistrés en USD.`);
      }
    }

    const {
      activityType, title, description,
      price, priceUnit, currency, priceEntered, priceEntryCurrency,
      durationMinutes, capacity,
      essaiDisponible, essaiDurationMinutes, essaiPrice, weatherDependent,
      images, thumbnail, ville, adresse, coordonnees,
      tarifsGroupe,
    } = req.body;

    if (!ACTIVITY_TYPES.includes(activityType)) {
      return res.status(400).json({ message: "Type d'activité invalide." });
    }
    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: "Titre requis." });
    }
    if (!(Number(price) > 0)) {
      return res.status(400).json({ message: "Prix requis." });
    }
    if (priceUnit && !ACTIVITY_PRICE_UNITS.includes(priceUnit)) {
      return res.status(400).json({ message: "Unité de prix invalide." });
    }
    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ message: "Au moins une photo est requise." });
    }
    const imagesError = validateActivityImages([...images, thumbnail].filter(Boolean));
    if (imagesError) return res.status(400).json({ message: imagesError });

    // Fiche complète (2026-12-12) : exigée du formulaire actuel seulement ;
    // l'application mobile installée (ancien format) publie toujours.
    const fiche = normaliserFicheActivite(req.body, { exiger: Number(req.body.ficheActivite) >= VERSION_FICHE_ACTIVITE });
    if (fiche.erreurs.length) {
      return res.status(400).json({ code: "FICHE_ACTIVITE_INCOMPLETE", message: fiche.erreurs[0], erreurs: fiche.erreurs });
    }

    let business = null;
    if (req.body.businessId) {
      business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).lean() : null);
      if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
    }

    // Les paliers de groupe passent par le MÊME normaliseur qu'à l'édition
    // (2026-09-27). Ils étaient jusqu'ici absents de la création : le
    // partenaire les saisissait au formulaire de publication et ils
    // disparaissaient sans un mot — une écriture perdue en silence, faute
    // d'être déclarée. Le verrou de palier s'applique donc aussi ici.
    const groupe = await normaliserTarifsGroupe(req.user, tarifsGroupe);
    if (groupe.error) return res.status(400).json({ message: groupe.error });
    if (groupe.refus) return res.status(403).json(groupe.refus);

    const uploadedImages = await uploadBase64Images(images, FOLDERS.activities);
    const [uploadedThumb] = thumbnail ? await uploadBase64Images([thumbnail], FOLDERS.activities) : [null];

    const activity = await Activity.create({
      activityType, title, description,
      price: Number(price),
      priceUnit: priceUnit || "per_person",
      currency: currency || null,
      prixDevise: prixDeviseFiche,
      priceEntered: priceEntered != null ? Number(priceEntered) : null,
      priceEntryCurrency: priceEntryCurrency || null,
      durationMinutes: Number(durationMinutes) > 0 ? Number(durationMinutes) : 60,
      capacity: Number(capacity) > 0 ? Number(capacity) : 1,
      essaiDisponible: !!essaiDisponible,
      essaiDurationMinutes: Number(essaiDurationMinutes) > 0 ? Number(essaiDurationMinutes) : 30,
      essaiPrice: essaiPrice != null && essaiPrice !== "" ? Number(essaiPrice) : null,
      // null = décidé par le type (WEATHER_DEPENDENT_TYPES) ; true/false = choix du partenaire
      weatherDependent: weatherDependent === true || weatherDependent === "true" ? true : weatherDependent === false || weatherDependent === "false" ? false : null,
      images: uploadedImages,
      thumbnail: uploadedThumb,
      ...(groupe.paliers !== undefined ? { tarifsGroupe: groupe.paliers } : {}),
      ville, adresse, coordonnees,
      ...fiche.champs,
      // Champs serveur — jamais depuis req.body
      owner:    req.user._id,
      business: business?._id || null,
      country:  business?.country || req.user.country || null,
      // Publication directe (exploitant, 2026-12-16) : le partenaire a passé
      // refusDePublication (dossier vérifié selon son entité) — plus de
      // validation admin avant la mise en ligne.
      status:       "approved",
      publieAutoLe: new Date(),
    });
    cacheClear();

    try {
      const titre   = "Annonce activité en ligne";
      const message = `Votre annonce "${activity.title}" est publiée : les clients peuvent la réserver dès maintenant.`;
      const notifDoc = await Notification.create({ user: req.user._id, type: "system", titre, message, lien: "/vendor/dashboard" });
      if (global._io) {
        global._io.to(`user_${req.user._id}`).emit("notification_new", {
          _id: notifDoc._id, type: "system", titre, message, lien: "/vendor/dashboard", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    } catch (notifErr) {
      logger.error("Notification (non bloquant) :", notifErr.message);
    }

    notifyAdmins(
      "new_activity",
      "🎈 Nouvelle activité publiée",
      `"${activity.title}" publiée par ${req.user.firstName || ""} ${req.user.lastName || ""} est en ligne. Vous pouvez la retirer si elle ne respecte pas les règles.`,
      "/admin?tab=activites",
    ).catch((err) => logger.error("notifyAdmins createActivity (non bloquant) :", err.message));

    res.status(201).json({ activity });
  } catch (err) {
    logger.error("createActivity:", err);
    res.status(400).json({ message: err.message || "Erreur création activité." });
  }
};

// ── Import d'activités par fichier (lot I2, 31/12/2026) ─────────────────────
// CSV « ; » ou « , », ou .xlsx (voir services/importActivites.js). Mêmes portes
// que createActivity. Une ligne complète est publiée directement ; une ligne
// incomplète revient dans `aCompleter` avec son brouillon, pour ouvrir le
// formulaire d'activité pré-rempli. `dryRun` : contrôle sans rien créer.
const MAX_IMPORT_ACTIVITES = 300;
export const importActivities = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) return res.status(403).json({ message: "Réservé aux partenaires." });
    const refus = refusDePublication(req.user, "importer des activités");
    if (refus) return refuserPublication(req, res, "Activity (import)", refus);
    const refusSecteur = refusDePerimetre(req.user, "loisirs", "importer des activités");
    if (refusSecteur) return refuserPublication(req, res, "Activity (import)", refusSecteur);
    const suspendu = await PartnerVerification.findOne({ userId: req.user._id, status: { $in: ["suspendu", "rejete"] } }).select("status").lean();
    if (suspendu) {
      return res.status(403).json({ code: "PARTNER_SUSPENDED", message: "Votre dossier partenaire est suspendu ou rejeté. Contactez le support VIT AUTO." });
    }

    const { fileBase64, fileName = "activites.csv", dryRun = false } = req.body || {};
    if (!fileBase64 || typeof fileBase64 !== "string") return res.status(400).json({ message: "Fichier requis (CSV ou XLSX)." });
    const buffer = Buffer.from(fileBase64.includes(",") ? fileBase64.split(",").pop() : fileBase64, "base64");
    if (buffer.length > 5 * 1024 * 1024) return res.status(400).json({ message: "Fichier trop volumineux (5 Mo maximum)." });
    const { parseUploadedFile } = await import("../services/vehicleImportService.js");
    let rows;
    try { rows = await parseUploadedFile(buffer, fileName); } catch (e) { return res.status(400).json({ message: e.message }); }
    if (!rows.length) return res.status(400).json({ message: "Aucune ligne trouvée dans le fichier." });
    if (rows.length > MAX_IMPORT_ACTIVITES) return res.status(400).json({ message: `Maximum ${MAX_IMPORT_ACTIVITES} lignes par import (${rows.length} trouvées).` });

    let business = null;
    if (req.body.businessId && mongoose.Types.ObjectId.isValid(req.body.businessId)) {
      business = await PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).lean();
    }
    const pays = business?.country || req.user.country || null;
    const deviseCible = await deviseDuPays(pays);

    const aCompleter = [];
    const prets = [];
    for (const [i, row] of rows.entries()) {
      const ligne = i + 2; // en-tête = ligne 1
      const lue = lireLigneActivite(row);
      const { manques, fiche } = manquesActivite(lue);
      if (manques.length) { aCompleter.push({ ligne, titre: lue.corps.title || null, manques, brouillon: lue.brouillon }); continue; }
      // Montant dans la devise indiquée (sinon celle du pays), enregistré dans la devise du pays.
      let tarifs;
      try {
        tarifs = await normaliserSaisieTarifs({ price: lue.corps.price, prixDevise: lue.corps.devise || deviseCible }, "activite", deviseCible);
      } catch (e) {
        if (e.code !== "TAUX_INDISPONIBLE") throw e;
        aCompleter.push({ ligne, titre: lue.corps.title, manques: [`Devise inconnue ou sans taux « ${lue.corps.devise} »`], brouillon: lue.brouillon });
        continue;
      }
      const c = lue.corps;
      prets.push({
        activityType: c.activityType, title: c.title, description: c.description,
        price: Number(tarifs.price ?? c.price), priceUnit: c.priceUnit, prixDevise: tarifs.prixDevise || deviseCible,
        durationMinutes: Number(c.durationMinutes) > 0 ? Number(c.durationMinutes) : 60,
        capacity: Number(c.capacity) > 0 ? Math.round(Number(c.capacity)) : 1,
        ville: c.ville || business?.ville || "", adresse: c.adresse,
        images: lue.photos, thumbnail: lue.photos[0],
        ...fiche.champs,
        owner: req.user._id, business: business?._id || null, country: pays,
        status: "approved", publieAutoLe: new Date(),
      });
    }

    // Quota du plan : le lot entier doit tenir (voir services/quotaAnnonces.js).
    if (prets.length && !agitEnAdmin(req, "catalogue")) {
      const refusQuota = await refusDeQuota(req.user, "loisirs", new Date(), prets.length);
      if (refusQuota) return res.status(403).json({ ...refusQuota, aCompleter });
    }
    if (dryRun) return res.json({ dryRun: true, lignes: rows.length, valides: prets.length, aCompleter });

    // create (et non insertMany) : le pre("save") du modèle pose ou retire la
    // localisation GeoJSON — sans lui, l'index 2dsphere refuse l'insertion.
    const creees = prets.length ? await Activity.create(prets) : [];
    if (creees.length) {
      cacheClear();
      notifyAdmins("new_activity", "🎈 Import d'activités publié",
        `${req.user.firstName || ""} ${req.user.lastName || ""} a importé ${creees.length} activité(s), publiées directement. Vous pouvez retirer celles qui ne respectent pas les règles.`,
        "/admin?tab=activites").catch((e) => logger.error("notifyAdmins importActivities (non bloquant) :", e.message));
    }
    res.status(201).json({ lignes: rows.length, creees: creees.length, aCompleter });
  } catch (err) {
    logger.error("importActivities:", err);
    res.status(500).json({ message: "Erreur lors de l'import." });
  }
};

// ── Toutes les activités approuvées (public) ──────────────────────────────
export const getActivities = async (req, res) => {
  try {
    const { activityType, country, ville, essaiDisponible } = req.query;

    const cacheKey = buildCacheKey("activities", { activityType, country, ville, essaiDisponible });
    const cached = cacheGet(cacheKey);
    if (cached) { compterAffichages("activite", cached); return res.json(cached); }

    const filter = { status: "approved", available: true, manuallyPaused: { $ne: true } };
    if (activityType && ACTIVITY_TYPES.includes(activityType)) filter.activityType = activityType;
    if (ville) filter.ville = new RegExp(escapeRegex(String(ville).slice(0, 100)), "i");
    if (essaiDisponible === "true") filter.essaiDisponible = true;
    let clePays = null;
    if (country && country !== "INTL") {
      // Strict depuis le 2026-10-09 : le pays du visiteur et lui seul.
      filter.country = String(country).toUpperCase();
      clePays = "country";
    }

    // Repli mondial : aucune activité dans le pays du visiteur → l'offre
    // internationale entière, jamais une page vide (voir utils/repliMondial.js).
    Object.assign(filter, await appliquerRegleDemo(Activity, filter));
    const { resultat: activities } = await avecRepliMondial(filter, clePays, (f) =>
      Activity.find(f)
        .sort({ noteMoyenne: -1, createdAt: -1 })
        // Fuite PII corrigée (audit 2026-09) : `phone` était peuplé sur des routes
        // PUBLIQUES — aucun contact direct partenaire ne doit être exposé.
        .populate("owner", "firstName")
        .lean(),
      (a) => a.country === String(country).toUpperCase());

    // Lot F3a (01/01/2027) : loisirs mis en avant d'abord (« À la une » de la liste), puis rang de
    // formule (Premium, Pro, Fondateur), puis l'ordre habituel (note, date).
    const classees = classerCatalogue(activities, await rangsParProprietaire())
      .map((a) => ({ ...a, sponsorise: estSponsorise(a) }));
    cacheSet(cacheKey, classees);
    compterAffichages("activite", classees);
    res.json(classees);
  } catch (err) {
    logger.error("getActivities:", err);
    res.status(500).json({ message: "Erreur récupération activités." });
  }
};

export const getActivityById = async (req, res) => {
  try {
    // Fuite PII corrigée (audit sécurité 2026-09) : `phone` était peuplé sur
    // cette route PUBLIQUE — aucun contact direct partenaire ne doit être
    // exposé (le client passe par le service client centralisé).
    const activity = await Activity.findById(req.params.id).populate("owner", "firstName");
    if (!activity) return res.status(404).json({ message: "Activité introuvable." });
    // Filtre de statut ABSENT : une activité `pending` ou `rejected` était
    // lisible publiquement par son identifiant, avant toute modération.
    const isAdmin = agitEnAdmin(req, "catalogue");
    const isOwner = req.user && activity.owner?._id?.toString() === req.user._id?.toString();
    if (activity.status !== "approved" && !isAdmin && !isOwner) {
      return res.status(404).json({ message: "Activité introuvable." });
    }
    // Compteur de visites (lot F3b, 02/01/2027) : le champ `vues` existait sans
    // jamais être incrémenté. Même règle que les véhicules et les pièces : ni le
    // propriétaire ni l'administrateur ne comptent ; jamais bloquant.
    if (activity.status === "approved" && !isOwner && !isAdmin) {
      Activity.updateOne({ _id: activity._id }, { $inc: { vues: 1 } })
        .catch((err) => logger.warn("compteur de vues activité (non bloquant) :", err.message));
    }
    // Fiche (âge, inclus, rendez-vous, niveau, horaires) et règle d'annulation
    // applicable, montrées AVANT la réservation — même source que la réservation.
    const m = await modalitesPourReservation({ type: "activite", annonce: activity, ownerId: activity.owner?._id, montantTotal: null }).catch(() => null);
    const pol = m?.politiqueAnnulation;
    res.json({
      activity,
      annulation: pol ? { libelle: pol.libelle, code: pol.code } : null,
      bonASavoir: textes(lignesFicheActivite(activity)),
      bonASavoirDetail: details(lignesFicheActivite(activity)),
      horaires: activity.horaires?.jours?.length ? activity.horaires : null,
      delaiReponse: activity.owner?._id ? await delaiReponsePartenaire(activity.owner._id).catch(() => null) : null,
    });
  } catch (err) {
    logger.error("getActivityById:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Mes annonces activité (partenaire) ────────────────────────────────────
export const getMyActivities = async (req, res) => {
  try {
    const activities = await Activity.find({ owner: req.user._id }).sort({ createdAt: -1 });
    res.json({ activities });
  } catch (err) {
    logger.error("getMyActivities:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Activités (admin) — même pattern que driverController.getPendingDrivers ──
export const getPendingActivities = async (req, res) => {
  try {
    const { status = "pending" } = req.query;
    const filter = status && status !== "all" ? { status } : {};
    const activities = await Activity.find(filter)
      .sort({ createdAt: status === "pending" ? 1 : -1 })
      .populate("owner", "firstName lastName email");
    res.json({ activities });
  } catch (err) {
    logger.error("getPendingActivities:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Approuver / rejeter une activité (admin) ──────────────────────────────
export const updateActivityStatus = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    const allowed = ["approved", "rejected", "pending", "archived"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }

    const activity = await Activity.findByIdAndUpdate(
      req.params.id,
      { status, rejectionReason: rejectionReason || null },
      { returnDocument: "after" }
    ).populate("owner", "_id firstName");

    if (!activity) return res.status(404).json({ message: "Activité introuvable." });
    // Le catalogue public est mis en cache : publication ou retrait immédiats.
    cacheClear();

    const notifData = {
      type: status === "approved" ? "listing_approved" : "listing_rejected",
      titre: status === "approved" ? "Annonce activité approuvée ✅" : "Annonce activité rejetée ❌",
      message: status === "approved"
        ? `Votre annonce "${activity.title}" est maintenant visible.`
        : `Votre annonce "${activity.title}" a été rejetée. ${rejectionReason || ""}`,
      lien: "/vendor/dashboard",
    };
    const notifDoc = await Notification.create({ user: activity.owner._id, ...notifData });
    if (global._io) {
      global._io.to(`user_${activity.owner._id}`).emit("notification_new", {
        _id: notifDoc._id, ...notifData, lu: false, createdAt: notifDoc.createdAt,
      });
    }

    res.json({ activity });
  } catch (err) {
    logger.error("updateActivityStatus:", err);
    res.status(500).json({ message: "Erreur mise à jour statut." });
  }
};

// ── Modifier une annonce activité (propriétaire ou admin) ────────────────
export const updateActivity = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.id);
    if (!activity) return res.status(404).json({ message: "Activité introuvable." });

    const isOwner = activity.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    // ── Tarifs dans la devise du pays de la fiche (2026-12-03, lot 3b-1) ───
    // Fiche encore dans une autre devise (USD d'avant la conversion) : d'abord
    // entièrement convertie, puis les montants reçus s'appliquent.
    let conversionTarifs = null;
    {
      const deviseCible = await deviseDuPays(activity.country || null);
      try {
        const tarifs = await normaliserSaisieTarifs(req.body, "activite", deviseCible);
        conversionTarifs = deviseDesTarifs(activity) === deviseCible ? null : await conversionTarifsVersDevise(activity.toObject(), "activite", deviseCible);
        Object.assign(req.body, tarifs);
      } catch (err) {
        if (err.code !== "TAUX_INDISPONIBLE") throw err;
        if (activity.prixDevise) return res.status(503).json({ code: err.code, message: `${err.message} Réessayez dans quelques minutes.` });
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
        if (cle.split(".")[0] in safeUpdate) continue;
        safeUpdate[cle] = valeur;
      }
    }
    if (req.body.prixDevise) safeUpdate.prixDevise = req.body.prixDevise;

    const fiche = normaliserFicheActivite(req.body, { exiger: Number(req.body.ficheActivite) >= VERSION_FICHE_ACTIVITE });
    if (fiche.erreurs.length) {
      return res.status(400).json({ code: "FICHE_ACTIVITE_INCOMPLETE", message: fiche.erreurs[0], erreurs: fiche.erreurs });
    }
    Object.assign(safeUpdate, fiche.champs);

    if (safeUpdate.activityType && !ACTIVITY_TYPES.includes(safeUpdate.activityType)) {
      return res.status(400).json({ message: "Type d'activité invalide." });
    }
    if (safeUpdate.priceUnit && !ACTIVITY_PRICE_UNITS.includes(safeUpdate.priceUnit)) {
      return res.status(400).json({ message: "Unité de prix invalide." });
    }
    const groupe = await normaliserTarifsGroupe(req.user, safeUpdate.tarifsGroupe);
    if (groupe.error) return res.status(400).json({ message: groupe.error });
    if (groupe.refus) return res.status(403).json(groupe.refus);
    if (groupe.paliers !== undefined) safeUpdate.tarifsGroupe = groupe.paliers;

    const nextImages = safeUpdate.images !== undefined ? safeUpdate.images : activity.images;
    if (!nextImages || nextImages.length === 0) {
      return res.status(400).json({ message: "Au moins une photo est requise." });
    }
    const imagesError = validateActivityImages([...nextImages, safeUpdate.thumbnail].filter(Boolean));
    if (imagesError) return res.status(400).json({ message: imagesError });

    if (safeUpdate.images?.length) {
      safeUpdate.images = await uploadBase64Images(safeUpdate.images, FOLDERS.activities);
    }
    if (safeUpdate.thumbnail) {
      [safeUpdate.thumbnail] = await uploadBase64Images([safeUpdate.thumbnail], FOLDERS.activities);
    }

    if (req.body.businessId !== undefined) {
      if (req.body.businessId === null) {
        safeUpdate.business = null;
      } else {
        const business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: activity.owner }).lean() : null);
        if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
        safeUpdate.business = business._id;
      }
    }

    const updated = await Activity.findByIdAndUpdate(req.params.id, safeUpdate, { returnDocument: "after", runValidators: true });
    res.json({ activity: updated });
  } catch (err) {
    logger.error("updateActivity:", err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Données invalides : " + err.message });
    }
    res.status(500).json({ message: "Erreur mise à jour." });
  }
};

// ── Supprimer une annonce (propriétaire ou admin) ─────────────────────────
export const deleteActivity = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.id);
    if (!activity) return res.status(404).json({ message: "Activité introuvable." });

    const isOwner = activity.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    await activity.deleteOne();
    res.json({ message: "Annonce supprimée." });
  } catch (err) {
    logger.error("deleteActivity:", err);
    res.status(500).json({ message: "Erreur suppression." });
  }
};

// ── Bloquer des dates (congés/indisponibilité) — voir driverController
// .addDriverBlackout pour le même principe (maintenance matériel, congé). ──
export const addActivityBlackout = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.id);
    if (!activity) return res.status(404).json({ message: "Activité introuvable." });

    const isOwner = activity.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const { start, end, reason } = req.body;
    const startDate = start ? new Date(start) : null;
    const endDate   = end   ? new Date(end)   : null;
    if (!startDate || !endDate || isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate <= startDate) {
      return res.status(400).json({ message: "Période invalide (date de fin après la date de début requises)." });
    }

    activity.blackoutDates.push({ start: startDate, end: endDate, reason: (reason || "").slice(0, 200) });
    await activity.save();

    res.status(201).json({ activity });
  } catch (err) {
    logger.error("addActivityBlackout:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

export const removeActivityBlackout = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.id);
    if (!activity) return res.status(404).json({ message: "Activité introuvable." });

    const isOwner = activity.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    activity.blackoutDates = activity.blackoutDates.filter((b) => b._id.toString() !== req.params.blackoutId);
    await activity.save();

    res.json({ activity });
  } catch (err) {
    logger.error("removeActivityBlackout:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Transférer une annonce activité vers un autre compte/entreprise/ville/pays
// (admin uniquement) — voir driverController.transferDriver pour le même principe. ──
export const transferActivity = async (req, res) => {
  try {
    const activity = await Activity.findById(req.params.id);
    if (!activity) return res.status(404).json({ message: "Activité introuvable." });

    const { ownerId, businessId, country, ville } = req.body;
    const before = { owner: activity.owner, business: activity.business, country: activity.country, ville: activity.ville };
    const update = {};

    let resolvedOwnerId = activity.owner;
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
        if (country === undefined) update.country = business.country;
      }
    }
    if (country !== undefined) update.country = country ? String(country).toUpperCase() : null;
    if (ville   !== undefined) update.ville   = ville || undefined;

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ message: "Aucun changement fourni (ownerId, businessId, country ou ville)." });
    }

    const updated = await Activity.findByIdAndUpdate(req.params.id, update, { returnDocument: "after", runValidators: true });
    await logAction(req, "activity.admin_transfer", "Activity", req.params.id, { before, after: update });

    res.json({ activity: updated });
  } catch (err) {
    logger.error("transferActivity:", err);
    res.status(500).json({ message: "Erreur lors du transfert." });
  }
};

// ── Supprimer plusieurs annonces à la fois (sélection multiple) ──────────
const MAX_BULK_DELETE = 100;
export const bulkDeleteActivities = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Liste d'identifiants requise." });
    }
    if (ids.length > MAX_BULK_DELETE) {
      return res.status(400).json({ message: `Maximum ${MAX_BULK_DELETE} annonces à la fois.` });
    }
    const validIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));

    const filter = { _id: { $in: validIds } };
    if (!agitEnAdmin(req, "catalogue")) filter.owner = req.user._id;

    const toDelete = await Activity.find(filter).select("_id title owner").lean();
    if (toDelete.length === 0) {
      return res.status(404).json({ message: "Aucune annonce trouvée ou accès refusé." });
    }

    const deletedIds = toDelete.map((a) => a._id.toString());
    await Activity.deleteMany({ _id: { $in: deletedIds } });

    if (agitEnAdmin(req, "catalogue")) {
      await logAction(req, "activity.admin_bulk_delete", "Activity", null, {
        before: { count: deletedIds.length, ids: deletedIds },
      });
    }

    res.json({ message: `${deletedIds.length} annonce(s) supprimée(s).`, deletedCount: deletedIds.length, deletedIds });
  } catch (err) {
    logger.error("bulkDeleteActivities:", err);
    res.status(500).json({ message: "Erreur suppression multiple." });
  }
};
