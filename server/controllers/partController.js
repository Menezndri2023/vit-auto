import mongoose from "mongoose";
import logger from "../utils/logger.js";
import { avecRepliMondial } from "../utils/repliMondial.js";
import SparePart from "../models/SparePart.js";
import { conversionPiece, normaliserSaisiePiece, devisePiece } from "../utils/prixPiece.js";
import { deviseDuPays, arrondirLocal } from "../utils/montantLocal.js";
import { appliquerRegleDemo } from "../services/demo/regleDemo.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import Notification from "../models/Notification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import { cacheGet, cacheSet, cacheClear, buildCacheKey } from "../utils/catalogCache.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { logAction } from "../middleware/auditLog.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { uploadBase64Images, FOLDERS } from "../config/imagekit.js";
import { refusDePublication } from "../utils/publishingGate.js";
import { refusDePerimetre } from "../utils/perimetre.js";
import { outilOuvert, messageRefus } from "../services/planAccess.js";
import { rearmerAlerteStock } from "../services/partStock.js";
import { refusDeQuota, enregistrerCompteur } from "../services/quotaAnnonces.js";
import { isValidCountryCode } from "../utils/countries.js";
import { calculerLivraisonPiece, fraisImportationPiece } from "../services/partShipping.js";
import { refuserPublication } from "../utils/maintenanceWatchdog.js";
import { normaliserFichePiece, VERSION_FICHE_PIECE, lignesFichePiece } from "../utils/fichePiece.js";
import { textes, details } from "../utils/bonASavoir.js";
import { modalitesPourReservation } from "../services/payment/modalites.js";
import {
  PART_CATEGORIES, PART_CATEGORY_LABELS, PART_CONDITIONS, PART_SALE_MODES, PART_SHIPPING_MODES, MAX_PART_QUANTITY,
} from "../constants/spareParts.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { delaiReponsePartenaire } from "../services/delaiReponse.js";
import { rangsParProprietaire } from "../services/spotlightEngine.js";
import { classerCatalogue, estSponsorise, compterAffichages } from "../services/miseEnAvant.js";
// Quota d'annonces du secteur « pièces » (voir services/quotaAnnonces.js) :
// le compteur vit ici, avec le modèle.
enregistrerCompteur("pieces", (ownerId, statutsActifs) =>
  SparePart.countDocuments({ owner: ownerId, status: { $in: statutsActifs } }));

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MAX_PART_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_URL_LENGTH = 2048;
const MAX_PHOTOS = 8;

// Même validation que activityController.validateActivityImages.
function validatePartImages(images) {
  if (!Array.isArray(images)) return null;
  if (images.length > MAX_PHOTOS + 1) return `Maximum ${MAX_PHOTOS} photos.`;
  for (const img of images) {
    if (typeof img !== "string" || !img) continue;
    if (img.startsWith("data:")) {
      const check = validateImageDataUri(img, MAX_PART_IMAGE_BYTES);
      if (!check.ok) return check.message;
    } else if (!/^https?:\/\//i.test(img) || img.length > MAX_IMAGE_URL_LENGTH) {
      return "Image invalide : URL http(s) ou image encodée attendue.";
    }
  }
  return null;
}

const num = (v, { min = 0, max = Infinity, def = null } = {}) => {
  if (v === undefined || v === null || v === "") return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return undefined; // invalide
  return n;
};

// Normalise et valide les champs métier communs à la création et à l'édition.
// Renvoie { error } ou { data }.
async function normaliserChamps(body, { partial = false } = {}) {
  const data = {};
  const has = (k) => body[k] !== undefined;

  if (has("category") || !partial) {
    if (!PART_CATEGORIES.includes(body.category)) return { error: "Catégorie invalide." };
    data.category = body.category;
  }
  if (has("title") || !partial) {
    const t = String(body.title || "").trim();
    if (!t) return { error: "Titre requis." };
    data.title = t.slice(0, 160);
  }
  if (has("description")) data.description = String(body.description || "").trim().slice(0, 4000);
  if (has("brand"))       data.brand = String(body.brand || "").trim().slice(0, 80) || null;
  if (has("reference"))   data.reference = String(body.reference || "").trim().slice(0, 80) || null;
  if (has("condition")) {
    if (!PART_CONDITIONS.includes(body.condition)) return { error: "État de la pièce invalide." };
    data.condition = body.condition;
  }
  if (has("compatibility")) {
    if (!Array.isArray(body.compatibility)) return { error: "Compatibilité invalide." };
    data.compatibility = body.compatibility
      .filter((c) => c && String(c.marque || "").trim())
      .slice(0, 30)
      .map((c) => ({
        marque: String(c.marque).trim().slice(0, 60),
        modele: c.modele ? String(c.modele).trim().slice(0, 60) : null,
        anneeDebut: num(c.anneeDebut, { min: 1950, max: 2100 }) ?? null,
        anneeFin:   num(c.anneeFin,   { min: 1950, max: 2100 }) ?? null,
      }));
  }
  if (has("compatibilityText")) data.compatibilityText = String(body.compatibilityText || "").trim().slice(0, 500) || null;

  if (has("saleMode") || !partial) {
    const m = body.saleMode || "direct";
    if (!PART_SALE_MODES.includes(m)) return { error: "Mode de vente invalide." };
    data.saleMode = m;
  }
  if (has("importInfo")) {
    const ii = body.importInfo || {};
    const origin = ii.originCountry ? String(ii.originCountry).toUpperCase() : null;
    if (origin && !(await isValidCountryCode(origin))) return { error: "Pays d'origine invalide." };
    const leadTimeDays = num(ii.leadTimeDays, { min: 1, max: 120 });
    // Anciens noms (…USD) encore acceptés d'une page restée ouverte (lot 5b, 3a).
    const fees = num(ii.fees ?? ii.feesUSD, { min: 0, def: 0 });
    const depositPercent = num(ii.depositPercent, { min: 0, max: 100, def: 50 });
    if (leadTimeDays === undefined || fees === undefined || depositPercent === undefined) return { error: "Informations d'importation invalides." };
    data.importInfo = { originCountry: origin, leadTimeDays, fees, customsIncluded: ii.customsIncluded !== false, depositPercent };
  }

  if (has("price") || !partial) {
    const p = num(body.price, { min: 0 });
    if (!(p > 0)) return { error: "Prix requis." };
    data.price = p;
  }
  if (has("currency"))           data.currency = body.currency || null;
  if (has("priceEntered"))       data.priceEntered = num(body.priceEntered, { min: 0 }) ?? null;
  if (has("priceEntryCurrency")) data.priceEntryCurrency = body.priceEntryCurrency || null;

  if (has("stock")) {
    const s = num(body.stock, { min: 0, def: null });
    if (s === undefined) return { error: "Stock invalide." };
    data.stock = s == null ? null : Math.floor(s);
  }
  // Seuil d'alerte de stock bas — outil de palier (`alerteStockBas`). Le
  // contrôle du plan se fait dans le handler, qui connaît l'utilisateur ;
  // ici on ne fait que valider la forme.
  if (has("seuilStockBas")) {
    const v = num(body.seuilStockBas, { min: 0, def: null });
    if (v === undefined) return { error: "Seuil d'alerte invalide." };
    data.seuilStockBas = v == null ? null : Math.floor(v);
  }
  if (has("minOrderQty")) {
    const q = num(body.minOrderQty, { min: 1, max: MAX_PART_QUANTITY, def: 1 });
    if (q === undefined) return { error: "Quantité minimale invalide." };
    data.minOrderQty = Math.floor(q);
  }
  if (has("weightKg")) {
    const w = num(body.weightKg, { min: 0, def: null });
    if (w === undefined) return { error: "Poids invalide." };
    data.weightKg = w;
  }

  if (has("shipping")) {
    const sh = body.shipping || {};
    const mode = sh.mode || "forfait";
    if (!PART_SHIPPING_MODES.includes(mode)) return { error: "Mode de livraison invalide." };
    const forfait = num(sh.forfait ?? sh.forfaitUSD, { min: 0, def: 0 });
    const freeAbove = num(sh.freeAbove ?? sh.freeAboveUSD, { min: 0, def: null });
    const dMin = num(sh.deliveryDaysMin, { min: 0, max: 120, def: 1 });
    const dMax = num(sh.deliveryDaysMax, { min: 0, max: 120, def: 5 });
    if ([forfait, freeAbove, dMin, dMax].includes(undefined)) return { error: "Conditions de livraison invalides." };
    const countries = Array.isArray(sh.countries) ? sh.countries.map((c) => String(c).toUpperCase()).filter(Boolean).slice(0, 30) : [];
    for (const c of countries) if (!(await isValidCountryCode(c))) return { error: `Pays de livraison invalide : ${c}.` };
    // ── Zones tarifaires (outil de palier `fraisPortParZone`) ────────────
    // La forme est validée ici ; le PALIER est vérifié dans le handler, qui
    // connaît l'utilisateur. Un pays ne peut appartenir qu'à une zone : deux
    // zones qui se chevauchent rendraient le prix impossible à expliquer.
    const zones = [];
    if (Array.isArray(sh.zones)) {
      const vus = new Set();
      for (const z of sh.zones.slice(0, 10)) {
        const pays = Array.isArray(z?.countries)
          ? z.countries.map((c) => String(c).toUpperCase().trim()).filter(Boolean).slice(0, 30) : [];
        if (pays.length === 0) return { error: "Une zone de livraison doit couvrir au moins un pays." };
        for (const c of pays) {
          if (!(await isValidCountryCode(c))) return { error: `Pays de livraison invalide : ${c}.` };
          if (vus.has(c)) return { error: `Le pays ${c} figure dans deux zones de livraison — un pays ne peut appartenir qu'à une seule.` };
          vus.add(c);
        }
        const zf = num(z.forfait ?? z.forfaitUSD, { min: 0, def: 0 });
        const za = num(z.freeAbove ?? z.freeAboveUSD, { min: 0, def: null });
        const zMin = num(z.deliveryDaysMin, { min: 0, max: 120, def: null });
        const zMax = num(z.deliveryDaysMax, { min: 0, max: 120, def: null });
        if ([zf, za, zMin, zMax].includes(undefined)) return { error: "Conditions d'une zone de livraison invalides." };
        zones.push({
          countries: pays, forfait: zf, freeAbove: za,
          deliveryDaysMin: zMin,
          deliveryDaysMax: zMin != null && zMax != null ? Math.max(zMin, zMax) : zMax,
        });
      }
    }
    data.shipping = { mode, forfait, freeAbove, deliveryDaysMin: dMin, deliveryDaysMax: Math.max(dMin, dMax), countries, zones };
  }

  for (const k of ["ville", "adresse"]) if (has(k)) data[k] = String(body[k] || "").trim().slice(0, 160);
  if (has("coordonnees")) {
    const lat = num(body.coordonnees?.lat, { min: -90, max: 90, def: null });
    const lng = num(body.coordonnees?.lng, { min: -180, max: 180, def: null });
    data.coordonnees = lat != null && lng != null ? { lat, lng } : { lat: null, lng: null };
  }
  if (has("available"))      data.available = !!body.available;
  if (has("manuallyPaused")) data.manuallyPaused = !!body.manuallyPaused;
  return { data };
}

// Saisie qui n'a pas pu être ramenée dans la devise du pays (taux absent) :
// enregistrée telle quelle, dans la devise déclarée par la requête — sinon
// en USD, ancien format. Jamais un montant étiqueté d'une autre devise.
function saisieSansTaux(data, body) {
  const d = body?.prixDevise ? String(body.prixDevise).toUpperCase() : null;
  return d ? { ...data, prixDevise: d, currency: d } : data;
}

async function dossierSuspendu(userId) {
  const v = await PartnerVerification.findOne({ userId, status: { $in: ["suspendu", "rejete"] } }).select("status").lean();
  if (!v) return null;
  return {
    code: "PARTNER_SUSPENDED",
    message: v.status === "suspendu"
      ? "Votre dossier partenaire est suspendu. Contactez le support VIT AUTO."
      : "Votre dossier partenaire a été rejeté. Contactez le support VIT AUTO.",
  };
}

/**
 * Poser un seuil d'alerte de stock demande le palier qui l'ouvre.
 *
 * Le RETRAIT reste libre : on ne piège pas un partenaire dans une alerte
 * qu'il ne pourrait plus enlever si son abonnement s'arrête.
 */
async function refusSeuilAlerte(user, seuilDemande, seuilActuel = null) {
  if (seuilDemande == null || seuilDemande === seuilActuel) return null;
  const verdict = await outilOuvert(user, "alerteStockBas");
  if (verdict.ouvert) return null;
  return { message: messageRefus("alerteStockBas"), code: "PLAN_REQUIS", feature: "alerteStockBas" };
}

/**
 * Définir des zones tarifaires demande le palier qui les ouvre.
 *
 * Comme pour le seuil d'alerte, les SUPPRIMER reste libre : on ne piège pas
 * un partenaire dans une grille qu'il ne pourrait plus simplifier.
 */
async function refusZonesLivraison(user, zonesDemandees) {
  if (!Array.isArray(zonesDemandees) || zonesDemandees.length === 0) return null;
  const verdict = await outilOuvert(user, "fraisPortParZone");
  if (verdict.ouvert) return null;
  return { message: messageRefus("fraisPortParZone"), code: "PLAN_REQUIS", feature: "fraisPortParZone" };
}

// ── Créer une annonce pièce (partenaire) ──────────────────────────────────
export const createPart = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "Réservé aux partenaires." });
    }
    const refus = refusDePublication(req.user, "publier une pièce");
    if (refus) return refuserPublication(req, res, "SparePart", refus);
    const refusSecteur = refusDePerimetre(req.user, "pieces", "publier une pièce");
    if (refusSecteur) return refuserPublication(req, res, "SparePart", refusSecteur);
    const refusQuota = await refusDeQuota(req.user, "pieces");
    if (refusQuota) return refuserPublication(req, res, "SparePart", refusQuota);
    const suspendu = await dossierSuspendu(req.user._id);
    if (suspendu) return refuserPublication(req, res, "SparePart", suspendu);

    const { images, thumbnail } = req.body;
    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ message: "Au moins une photo est requise." });
    }
    const imagesError = validatePartImages([...images, thumbnail].filter(Boolean));
    if (imagesError) return res.status(400).json({ message: imagesError });

    const { error, data: champs } = await normaliserChamps(req.body);
    if (error) return res.status(400).json({ message: error });
    // Fiche complète (2026-12-13) : exigée du formulaire actuel (fichePiece: 2),
    // seulement contrôlée pour l'application installée et l'import CSV.
    const fiche = normaliserFichePiece(req.body, { exiger: Number(req.body.fichePiece) >= VERSION_FICHE_PIECE });
    if (fiche.erreurs.length) {
      return res.status(400).json({ code: "FICHE_PIECE_INCOMPLETE", message: fiche.erreurs[0], erreurs: fiche.erreurs });
    }
    let business = null;
    if (req.body.businessId) {
      business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).lean() : null);
      if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
    }
    // Montants dans la devise du pays de la pièce (lot 4a). Sans taux pour
    // une ancienne saisie en USD, la publication n'est jamais bloquée : la
    // pièce garde l'ancien format, lu comme tel.
    const paysPiece = business?.country || req.user.country || null;
    let data = champs;
    try {
      data = await normaliserSaisiePiece(champs, req.body, await deviseDuPays(paysPiece));
    } catch (e) {
      if (e.code !== "TAUX_INDISPONIBLE") throw e;
      data = saisieSansTaux(champs, req.body);
    }
    const refusSeuil = await refusSeuilAlerte(req.user, data.seuilStockBas);
    if (refusSeuil) return res.status(403).json(refusSeuil);
    const refusZones = await refusZonesLivraison(req.user, data.shipping?.zones);
    if (refusZones) return res.status(403).json(refusZones);
    if (data.saleMode === "import" && !data.importInfo?.originCountry) {
      return res.status(400).json({ message: "Pays d'origine requis pour une vente importation." });
    }

    const uploadedImages = await uploadBase64Images(images, FOLDERS.parts);
    const [uploadedThumb] = thumbnail ? await uploadBase64Images([thumbnail], FOLDERS.parts) : [null];

    const part = await SparePart.create({
      ...data,
      ...fiche.champs,
      images: uploadedImages,
      thumbnail: uploadedThumb || uploadedImages[0] || null,
      // Champs serveur — jamais depuis req.body
      owner:    req.user._id,
      business: business?._id || null,
      country:  paysPiece,
      // Localisation héritée de l'entité si l'annonce n'en donne pas.
      ville:    data.ville || business?.ville || null,
      coordonnees: data.coordonnees?.lat != null ? data.coordonnees : (business?.coordonnees?.lat != null ? business.coordonnees : undefined),
      // Publication directe (exploitant, 2026-12-16) : le partenaire a passé
      // refusDePublication — plus de validation admin avant la mise en ligne.
      status:       "approved",
      publieAutoLe: new Date(),
    });
    cacheClear();

    try {
      const titre = "Annonce pièce en ligne";
      const message = `Votre pièce « ${part.title} » est publiée : les clients peuvent la commander dès maintenant.`;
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
      "system",
      "🔩 Nouvelle pièce détachée publiée",
      `« ${part.title} » publiée par ${req.user.firstName || ""} ${req.user.lastName || ""} est en ligne. Vous pouvez la retirer si elle ne respecte pas les règles.`,
      "/admin?tab=pieces"
    ).catch((e) => logger.error("notifyAdmins (non bloquant) :", e.message));

    res.status(201).json({ part });
  } catch (err) {
    logger.error("createPart:", err);
    if (err.name === "ValidationError") return res.status(400).json({ message: "Données invalides : " + err.message });
    res.status(500).json({ message: "Erreur création de l'annonce." });
  }
};

// ── Catalogue public ──────────────────────────────────────────────────────
export const getParts = async (req, res) => {
  try {
    const { category, marque, modele, condition, saleMode, country, ville, q } = req.query;
    const cacheKey = buildCacheKey("parts", { category, marque, modele, condition, saleMode, country, ville, q });
    const cached = cacheGet(cacheKey);
    if (cached) { compterAffichages("piece", cached); return res.json(cached); }

    const filter = { status: "approved", available: true, manuallyPaused: { $ne: true } };
    if (category && PART_CATEGORIES.includes(category)) filter.category = category;
    if (condition && PART_CONDITIONS.includes(condition)) filter.condition = condition;
    if (saleMode && PART_SALE_MODES.includes(saleMode)) filter.saleMode = saleMode;
    if (ville) filter.ville = new RegExp(escapeRegex(String(ville).slice(0, 100)), "i");
    if (marque) filter["compatibility.marque"] = new RegExp(`^${escapeRegex(String(marque).slice(0, 60))}$`, "i");
    if (modele) filter["compatibility.modele"] = new RegExp(escapeRegex(String(modele).slice(0, 60)), "i");
    if (q) {
      const rx = new RegExp(escapeRegex(String(q).slice(0, 100)), "i");
      filter.$or = [{ title: rx }, { reference: rx }, { brand: rx }, { compatibilityText: rx }];
    }
    // `$and` et non `$or` : le `$or` porte déjà la recherche `q` ci-dessus, et
    // l'écraser ferait disparaître le critère de recherche sans bruit. C'est
    // aussi la clé que le repli retire.
    let clePays = null;
    if (country && country !== "INTL") {
      const up = String(country).toUpperCase();
      // Une pièce livrable dans le pays du client (pays de l'annonce ou pays
      // desservi) — la pièce importée voyage, la pièce en stock aussi.
      filter.$and = [{ $or: [{ country: up }, { "shipping.countries": up }] }];
      clePays = "$and";
    }

    // Repli mondial : aucune pièce livrable dans le pays du visiteur → l'offre
    // internationale entière (voir utils/repliMondial.js).
    Object.assign(filter, await appliquerRegleDemo(SparePart, filter));
    const { resultat: parts } = await avecRepliMondial(filter, clePays, (f) =>
      SparePart.find(f)
        .sort({ noteMoyenne: -1, createdAt: -1 })
        .limit(500)
        .populate("owner", "firstName")
        .lean(),
      // Une pièce est « du pays » si elle y est stockée OU livrable : c'est la
      // même définition que la clause ci-dessus, sans les pièces sans pays.
      (p) => {
        const up = String(country).toUpperCase();
        return p.country === up || (p.shipping?.countries || []).includes(up);
      });
    // Lot F3a (01/01/2027) : pièces mis en avant d'abord (« Pièces à la une »), puis rang de
    // formule (Premium, Pro, Fondateur), puis l'ordre habituel (note, date).
    const classees = classerCatalogue(parts, await rangsParProprietaire())
      .map((p) => ({ ...p, sponsorise: estSponsorise(p) }));
    cacheSet(cacheKey, classees);
    compterAffichages("piece", classees);
    res.json(classees);
  } catch (err) {
    logger.error("getParts:", err);
    res.status(500).json({ message: "Erreur récupération des pièces." });
  }
};

export const getPartById = async (req, res) => {
  try {
    const part = await SparePart.findById(req.params.id).populate("owner", "firstName");
    if (!part) return res.status(404).json({ message: "Pièce introuvable." });
    const isAdmin = agitEnAdmin(req, "catalogue");
    const isOwner = req.user && part.owner?._id?.toString() === req.user._id?.toString();
    if (part.status !== "approved" && !isAdmin && !isOwner) {
      return res.status(404).json({ message: "Pièce introuvable." });
    }
    if (!isOwner && !isAdmin) SparePart.updateOne({ _id: part._id }, { $inc: { vues: 1 } }).catch(() => {});
    // Fiche (garantie, retour, état) et règle d'annulation applicable, montrées
    // AVANT la commande — même source que la commande.
    const m = await modalitesPourReservation({ type: "piece", annonce: part, ownerId: part.owner?._id, montantTotal: null }).catch(() => null);
    const pol = m?.politiqueAnnulation;
    res.json({
      part,
      annulation: pol ? { libelle: pol.libelle, code: pol.code } : null,
      bonASavoir: textes(lignesFichePiece(part)),
      bonASavoirDetail: details(lignesFichePiece(part)),
      delaiReponse: part.owner?._id ? await delaiReponsePartenaire(part.owner._id).catch(() => null) : null,
    });
  } catch (err) {
    logger.error("getPartById:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// Devis de livraison — même calcul que la commande (services/partShipping.js).
export const quoteShipping = async (req, res) => {
  try {
    const part = await SparePart.findById(req.params.id).lean();
    if (!part || part.status !== "approved") return res.status(404).json({ message: "Pièce introuvable." });
    const quantity = Math.max(1, Math.min(MAX_PART_QUANTITY, Math.floor(Number(req.query.quantity) || 1)));
    const lat = req.query.lat != null && req.query.lat !== "" ? Number(req.query.lat) : null;
    const lng = req.query.lng != null && req.query.lng !== "" ? Number(req.query.lng) : null;
    // Le pays de destination choisit la zone tarifaire. Le client le fournit
    // avant même son adresse exacte : c'est ce qui rend le devis utile sur la
    // fiche, quand il compare encore.
    const destCountry = String(req.query.country || "").trim().toUpperCase().slice(0, 2) || null;
    const livraison = await calculerLivraisonPiece(part, { quantity, clientLat: lat, clientLng: lng, destCountry });
    // Montants dans la devise de la pièce (lot 4a). Les clés …USD sont
    // conservées pour les applications déjà installées ; `devise` dit
    // dans quelle devise elles sont exprimées.
    const devise = devisePiece(part);
    const importFees = fraisImportationPiece(part);
    const sousTotal = arrondirLocal(part.price * quantity, devise);
    const total = livraison.fee == null ? null : arrondirLocal(sousTotal + importFees + livraison.fee, devise);
    const acompte = part.saleMode === "import" && part.importInfo?.depositPercent > 0
      ? arrondirLocal((sousTotal + importFees) * (part.importInfo.depositPercent / 100), devise)
      : 0;
    res.json({
      quantity, devise, sousTotal, importFees, total, acompte,
      shipping: livraison,
    });
  } catch (err) {
    logger.error("quoteShipping:", err);
    res.status(500).json({ message: "Erreur de calcul." });
  }
};

// ── Mes annonces (partenaire) ─────────────────────────────────────────────
export const getMyParts = async (req, res) => {
  try {
    const parts = await SparePart.find({ owner: req.user._id }).sort({ createdAt: -1 });
    res.json({ parts });
  } catch (err) {
    logger.error("getMyParts:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Modifier (propriétaire ou admin) ──────────────────────────────────────
export const updatePart = async (req, res) => {
  try {
    const part = await SparePart.findById(req.params.id);
    if (!part) return res.status(404).json({ message: "Pièce introuvable." });
    const isOwner = part.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) return res.status(403).json({ message: "Accès refusé." });

    const { error, data } = await normaliserChamps(req.body, { partial: true });
    if (error) return res.status(400).json({ message: error });
    const fiche = normaliserFichePiece(req.body, { exiger: Number(req.body.fichePiece) >= VERSION_FICHE_PIECE, existant: part });
    if (fiche.erreurs.length) {
      return res.status(400).json({ code: "FICHE_PIECE_INCOMPLETE", message: fiche.erreurs[0], erreurs: fiche.erreurs });
    }

    const nextImages = req.body.images !== undefined ? req.body.images : part.images;
    if (!Array.isArray(nextImages) || nextImages.length === 0) return res.status(400).json({ message: "Au moins une photo est requise." });
    const imagesError = validatePartImages([...nextImages, req.body.thumbnail].filter(Boolean));
    if (imagesError) return res.status(400).json({ message: imagesError });
    if (req.body.images !== undefined) data.images = await uploadBase64Images(nextImages, FOLDERS.parts);
    if (req.body.thumbnail !== undefined) {
      data.thumbnail = req.body.thumbnail ? (await uploadBase64Images([req.body.thumbnail], FOLDERS.parts))[0] : (data.images?.[0] || part.images[0] || null);
    }
    if (req.body.businessId !== undefined) {
      if (req.body.businessId === null || req.body.businessId === "") {
        data.business = null;
      } else {
        const business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: part.owner }).lean() : null);
        if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
        data.business = business._id;
      }
    }
    const saleMode = data.saleMode || part.saleMode;
    const origin = data.importInfo?.originCountry ?? part.importInfo?.originCountry;
    if (saleMode === "import" && !origin) return res.status(400).json({ message: "Pays d'origine requis pour une vente importation." });

    const refusSeuil = await refusSeuilAlerte(req.user, data.seuilStockBas, part.seuilStockBas);
    if (refusSeuil) return res.status(403).json(refusSeuil);
    const refusZones = await refusZonesLivraison(req.user, data.shipping?.zones);
    if (refusZones) return res.status(403).json(refusZones);

    // Montants dans la devise du pays de la pièce (lot 4a) : une ancienne
    // pièce encore en USD est d'abord convertie en entier, puis la saisie s'y
    // applique — jamais un mélange de deux devises sur une même annonce.
    let montants = data;
    try {
      const cible = await deviseDuPays(part.country || null);
      const conversion = await conversionPiece(part.toObject(), cible);
      if (conversion) part.set(conversion);
      montants = await normaliserSaisiePiece(data, req.body, cible);
    } catch (e) {
      if (e.code !== "TAUX_INDISPONIBLE") throw e;
      // Sans taux, rien n'est converti. Une saisie en USD (ancien format) sur
      // une ancienne pièce en USD reste cohérente ; toute autre combinaison
      // mélangerait deux devises sur la même annonce : refusée.
      const deviseSaisie = req.body.prixDevise ? String(req.body.prixDevise).toUpperCase() : "USD";
      if (deviseSaisie !== devisePiece(part)) {
        return res.status(409).json({ code: "TAUX_INDISPONIBLE", message: `Taux de change indisponible pour ${e.devise} : modification des prix impossible pour le moment.` });
      }
      montants = data;
    }
    Object.assign(part, montants, fiche.champs);
    await part.save();
    // Un réassort saisi à la main doit réarmer l'alerte, sinon la rupture
    // suivante passerait sous silence.
    if (data.stock !== undefined || data.seuilStockBas !== undefined) await rearmerAlerteStock(part._id);
    res.json({ part });
  } catch (err) {
    logger.error("updatePart:", err);
    if (err.name === "ValidationError") return res.status(400).json({ message: "Données invalides : " + err.message });
    res.status(500).json({ message: "Erreur mise à jour." });
  }
};

export const deletePart = async (req, res) => {
  try {
    const part = await SparePart.findById(req.params.id);
    if (!part) return res.status(404).json({ message: "Pièce introuvable." });
    const isOwner = part.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) return res.status(403).json({ message: "Accès refusé." });
    // Une annonce déjà vendue au moins une fois est archivée, jamais effacée :
    // les commandes passées y font référence (Booking.part).
    if (part.ventes > 0) {
      part.status = "archived"; part.available = false;
      await part.save();
      return res.json({ message: "Annonce archivée (des commandes y font référence).", archived: true });
    }
    await part.deleteOne();
    res.json({ message: "Annonce supprimée." });
  } catch (err) {
    logger.error("deletePart:", err);
    res.status(500).json({ message: "Erreur suppression." });
  }
};

// ── Admin ─────────────────────────────────────────────────────────────────
export const getPendingParts = async (req, res) => {
  try {
    const { status = "pending" } = req.query;
    const filter = status && status !== "all" ? { status } : {};
    const parts = await SparePart.find(filter)
      .sort({ createdAt: status === "pending" ? 1 : -1 })
      .limit(500)
      .populate("owner", "firstName lastName email");
    res.json({ parts });
  } catch (err) {
    logger.error("getPendingParts:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

export const updatePartStatus = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    if (!["approved", "rejected", "pending", "archived"].includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }
    const part = await SparePart.findByIdAndUpdate(
      req.params.id, { status, rejectionReason: rejectionReason || null, updatedAt: new Date() }, { returnDocument: "after" }
    ).populate("owner", "_id firstName");
    if (!part) return res.status(404).json({ message: "Pièce introuvable." });
    // Le catalogue public est mis en cache : publication ou retrait immédiats.
    cacheClear();

    const notifData = status === "approved"
      ? { type: "listing_approved", titre: "✅ Pièce approuvée", message: `Votre annonce « ${part.title} » est en ligne dans la rubrique Pièces détachées.`, lien: "/vendor/dashboard" }
      : status === "rejected"
        ? { type: "listing_rejected", titre: "❌ Pièce rejetée", message: `Votre annonce « ${part.title} » a été rejetée. ${rejectionReason || ""}`.trim(), lien: "/vendor/dashboard" }
        : null;
    if (notifData) {
      const notifDoc = await Notification.create({ user: part.owner._id, ...notifData });
      if (global._io) global._io.to(`user_${part.owner._id}`).emit("notification_new", { _id: notifDoc._id, ...notifData, lu: false, createdAt: notifDoc.createdAt });
    }
    logAction(req, `part_${status}`, "SparePart", part._id, { title: part.title, rejectionReason }).catch(() => {});
    res.json({ part });
  } catch (err) {
    logger.error("updatePartStatus:", err);
    res.status(500).json({ message: "Erreur mise à jour statut." });
  }
};

export const bulkDeleteParts = async (req, res) => {
  try {
    const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).filter((id) => mongoose.Types.ObjectId.isValid(id)).slice(0, 200);
    if (!ids.length) return res.status(400).json({ message: "Aucune annonce sélectionnée." });
    const filter = { _id: { $in: ids } };
    if (!agitEnAdmin(req, "catalogue")) filter.owner = req.user._id;
    const vendues = await SparePart.updateMany({ ...filter, ventes: { $gt: 0 } }, { $set: { status: "archived", available: false } });
    const r = await SparePart.deleteMany({ ...filter, ventes: { $not: { $gt: 0 } } });
    res.json({ deleted: r.deletedCount, archived: vendues.modifiedCount });
  } catch (err) {
    logger.error("bulkDeleteParts:", err);
    res.status(500).json({ message: "Erreur suppression." });
  }
};

// ── Import en masse (CSV / XLSX) — même convention que l'import de flotte ──
// (vehicleImportController : fichier en base64 + nom, parseUploadedFile pour
// CSV « ; » ou « , » et .xlsx). Traitement synchrone, borné à
// MAX_IMPORT_ROWS lignes : chaque ligne passe par la même normalisation que
// le formulaire (normaliserChamps) et le même quota ; les lignes refusées sont
// rapportées une à une, jamais avalées.
const MAX_IMPORT_ROWS = 500;
const COLONNES = {
  title: ["titre", "title", "designation", "désignation", "nom"],
  category: ["categorie", "catégorie", "category"],
  brand: ["fabricant", "marque_piece", "marque piece", "brand"],
  reference: ["reference", "référence", "ref", "oem"],
  condition: ["etat", "état", "condition"],
  price: ["prix", "price", "prix_unitaire"],
  currency: ["devise", "currency"],
  stock: ["stock", "quantite", "quantité", "qty"],
  minOrderQty: ["qte_min", "quantite_min", "min_order", "minimum"],
  seuilStockBas: ["seuil_alerte", "seuil_stock", "alerte_stock", "low_stock"],
  saleMode: ["mode", "mode_vente", "sale_mode", "vente"],
  originCountry: ["pays_origine", "origine", "origin", "origin_country"],
  leadTimeDays: ["delai_jours", "délai", "delai", "lead_time"],
  importFees: ["frais_import", "frais_importation", "import_fees"],
  depositPercent: ["acompte", "acompte_pct", "deposit"],
  shippingMode: ["livraison", "shipping", "mode_livraison"],
  forfait: ["forfait_livraison", "forfait", "shipping_fee"],
  freeAbove: ["offerte_des", "livraison_offerte_des", "free_above"],
  deliveryDaysMin: ["delai_min", "delivery_min"],
  deliveryDaysMax: ["delai_max", "delivery_max"],
  compatibility: ["compatibilite", "compatibilité", "vehicules", "véhicules", "compatibility"],
  images: ["photos", "images", "photo", "image"],
  description: ["description", "details", "détails"],
  ville: ["ville", "city"],
  weightKg: ["poids", "poids_kg", "weight"],
};
const normHeader = (h) => String(h || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function lireLigne(row) {
  const parNom = {};
  for (const [k, v] of Object.entries(row)) parNom[normHeader(k)] = v;
  const val = (cle) => {
    for (const alias of COLONNES[cle]) { const v = parNom[normHeader(alias)]; if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim(); }
    return undefined;
  };
  return val;
}
const CATEGORIE_ALIAS = Object.fromEntries(Object.entries(PART_CATEGORY_LABELS).map(([k, l]) => [normHeader(l), k]));
function resoudreCategorie(v) {
  if (!v) return "AUTRE";
  const up = normHeader(v).toUpperCase().replace(/[^A-Z]+/g, "_");
  if (PART_CATEGORIES.includes(up)) return up;
  const parLibelle = CATEGORIE_ALIAS[normHeader(v)];
  if (parLibelle) return parLibelle;
  const debut = PART_CATEGORIES.find((c) => normHeader(c).startsWith(normHeader(v).slice(0, 4)));
  return debut || null;
}
// « Volkswagen Golf 2004-2012 ; Seat Leon » → compatibility[]
function parseCompatibilite(texte) {
  if (!texte) return [];
  return String(texte).split(/[;|\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 30).map((s) => {
    const m = s.match(/^(\S+)\s*(.*?)\s*(?:(\d{4})\s*[-–à]\s*(\d{4}))?$/);
    if (!m) return { marque: s };
    return { marque: m[1], modele: m[2] || null, anneeDebut: m[3] ? Number(m[3]) : null, anneeFin: m[4] ? Number(m[4]) : null };
  });
}

// Ligne refusée → ce que le fichier contenait (lot I3, 31/12/2026), sous les
// noms de l'état du formulaire de pièce (PartSubmit.jsx), jamais de photo.
// Un prix dans une autre devise que celle du pays n'est pas repris : le
// formulaire saisit dans la devise du pays, sans conversion.
const CHAMPS_BROUILLON_PIECE = ["title", "description", "brand", "reference", "originCountry", "leadTimeDays", "importFees",
  "depositPercent", "price", "stock", "minOrderQty", "weightKg", "forfait", "freeAbove", "deliveryDaysMin", "deliveryDaysMax", "ville"];
export function brouillonDeLignePiece(val, { category = null, deviseCible = null } = {}) {
  const b = {};
  for (const k of CHAMPS_BROUILLON_PIECE) {
    const v = val(k);
    if (v !== undefined) b[k] = String(v).slice(0, 2000);
  }
  const devise = val("currency") ? String(val("currency")).trim().toUpperCase() : null;
  if (devise && deviseCible && devise !== deviseCible) { delete b.price; delete b.importFees; delete b.forfait; delete b.freeAbove; }
  if (category) b.category = category;
  const etat = val("condition");
  if (etat) b.condition = /occas/i.test(etat) ? "occasion" : /recond/i.test(etat) ? "reconditionne" : "neuf";
  const mode = val("saleMode");
  if (mode) b.saleMode = /import/i.test(mode) ? "import" : "direct";
  const livraison = val("shippingMode");
  if (livraison) b.shippingMode = /gratuit|free/i.test(livraison) ? "gratuit" : /distance|km/i.test(livraison) ? "distance" : "forfait";
  const compat = parseCompatibilite(val("compatibility"));
  if (compat.length) b.compatibility = compat;
  return Object.keys(b).length ? b : null;
}

export const importParts = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) return res.status(403).json({ message: "Réservé aux partenaires." });
    const refus = refusDePublication(req.user, "importer des pièces");
    if (refus) return refuserPublication(req, res, "SparePart (import de catalogue)", refus);
    const refusSecteur = refusDePerimetre(req.user, "pieces", "importer des pièces");
    if (refusSecteur) return refuserPublication(req, res, "SparePart (import de catalogue)", refusSecteur);
    const suspendu = await dossierSuspendu(req.user._id);
    if (suspendu) return refuserPublication(req, res, "SparePart (import de catalogue)", suspendu);

    const { fileBase64, fileName = "pieces.csv", dryRun = false } = req.body;
    if (!fileBase64 || typeof fileBase64 !== "string") return res.status(400).json({ message: "Fichier requis (CSV ou XLSX)." });
    const base64Data = fileBase64.includes(",") ? fileBase64.split(",").pop() : fileBase64;
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length > 5 * 1024 * 1024) return res.status(400).json({ message: "Fichier trop volumineux (5 Mo maximum)." });
    const { parseUploadedFile } = await import("../services/vehicleImportService.js");
    let rows;
    try { rows = await parseUploadedFile(buffer, fileName); }
    catch (e) { return res.status(400).json({ message: e.message }); }
    if (!rows.length) return res.status(400).json({ message: "Aucune ligne trouvée dans le fichier." });
    if (rows.length > MAX_IMPORT_ROWS) return res.status(400).json({ message: `Maximum ${MAX_IMPORT_ROWS} lignes par import (${rows.length} trouvées).` });

    let business = null;
    if (req.body.businessId && mongoose.Types.ObjectId.isValid(req.body.businessId)) {
      business = await PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).lean();
    }

    // Le seuil d'alerte de stock est un outil de palier : un import en masse ne
    // doit pas servir de porte dérobée. Résolu UNE fois pour tout le fichier
    // — le plan ne change pas au milieu d'un import — plutôt qu'à chaque
    // ligne, ce qui ferait une requête d'abonnement par référence.
    const seuilAutorise = (await outilOuvert(req.user, "alerteStockBas")).ouvert;

    // Devise du pays des pièces importées (lot 4a) : un fichier sans colonne
    // « currency » est lu dans cette devise, comme l'import de flotte.
    const paysImport = business?.country || req.user.country || null;
    const deviseCible = await deviseDuPays(paysImport);

    const erreurs = [];
    const prets = [];
    for (const [i, row] of rows.entries()) {
      const ligne = i + 2; // en-tête = ligne 1
      const val = lireLigne(row);
      const category = resoudreCategorie(val("category"));
      const refuser = (message) => erreurs.push({ ligne, message, titre: val("title") || null, brouillon: brouillonDeLignePiece(val, { category, deviseCible }) });
      if (!category) { refuser(`Catégorie inconnue « ${val("category")} »`); continue; }
      const images = String(val("images") || "").split(/[|;\s]+/).map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u)).slice(0, 8);
      if (!images.length) { refuser("Au moins une URL de photo (http) est requise"); continue; }
      const mode = /import/i.test(val("saleMode") || "") ? "import" : "direct";
      const shippingMode = /gratuit|free/i.test(val("shippingMode") || "") ? "gratuit" : /distance|km/i.test(val("shippingMode") || "") ? "distance" : "forfait";
      const condition = /occas/i.test(val("condition") || "") ? "occasion" : /recond/i.test(val("condition") || "") ? "reconditionne" : "neuf";
      const body = {
        category, title: val("title"), description: val("description"), brand: val("brand"), reference: val("reference"), condition,
        compatibility: parseCompatibilite(val("compatibility")), compatibilityText: null,
        saleMode: mode,
        importInfo: mode === "import" ? { originCountry: val("originCountry"), leadTimeDays: val("leadTimeDays") || 21, fees: val("importFees") || 0, customsIncluded: true, depositPercent: val("depositPercent") ?? 50 } : undefined,
        price: val("price"),
        stock: val("stock"), minOrderQty: val("minOrderQty") || 1, weightKg: val("weightKg"),
      seuilStockBas: seuilAutorise ? val("seuilStockBas") : undefined,
        shipping: { mode: shippingMode, forfait: val("forfait") || 0, freeAbove: val("freeAbove") || null, deliveryDaysMin: val("deliveryDaysMin") || 1, deliveryDaysMax: val("deliveryDaysMax") || 5, countries: [] },
        ville: val("ville") || business?.ville || "",
      };
      const { error, data: champs } = await normaliserChamps(body);
      if (error) { refuser(error); continue; }
      // Montants du fichier dans la devise indiquée (sinon celle du pays),
      // enregistrés dans la devise du pays — converti seulement si elle diffère.
      const deviseLigne = val("currency") ? String(val("currency")).trim().toUpperCase() : deviseCible;
      let data;
      try {
        data = await normaliserSaisiePiece(champs, { prixDevise: deviseLigne }, deviseCible);
      } catch (e) {
        if (e.code !== "TAUX_INDISPONIBLE") throw e;
        // Sans taux du jour : une ligne en USD garde l'ancien format, lu comme
        // tel (comme l'import de flotte) ; une autre devise ne peut pas être
        // enregistrée sans être étiquetée faussement — ligne refusée.
        if (deviseLigne !== "USD") { refuser(`Devise inconnue ou sans taux « ${deviseLigne} »`); continue; }
        data = champs;
      }
      if (data.saleMode === "import" && !data.importInfo?.originCountry) { refuser("Pays d'origine requis pour une importation"); continue; }
      prets.push({ ...data, images, thumbnail: images[0], owner: req.user._id, business: business?._id || null, country: paysImport, status: "approved", publieAutoLe: new Date() });
    }

    // Quota du plan : le lot entier doit tenir (voir services/quotaAnnonces.js).
    if (prets.length && !agitEnAdmin(req, "catalogue")) {
      const refusQuota = await refusDeQuota(req.user, "pieces");
      if (refusQuota) return res.status(403).json({ ...refusQuota, erreurs });
    }
    if (dryRun) return res.json({ dryRun: true, lignes: rows.length, valides: prets.length, erreurs });

    const created = prets.length ? await SparePart.insertMany(prets, { ordered: false }) : [];
    if (created.length) {
      cacheClear();
      notifyAdmins("system", "🔩 Import de pièces détachées publié",
        `${req.user.firstName || ""} ${req.user.lastName || ""} a importé ${created.length} pièce(s), publiées directement. Vous pouvez retirer celles qui ne respectent pas les règles.`,
        "/admin?tab=pieces").catch((e) => logger.error("notifyAdmins (non bloquant) :", e.message));
    }
    res.status(201).json({ lignes: rows.length, crees: created.length, erreurs });
  } catch (err) {
    logger.error("importParts:", err);
    res.status(500).json({ message: "Erreur lors de l'import." });
  }
};
