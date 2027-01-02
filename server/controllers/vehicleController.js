import logger from "../utils/logger.js";
import mongoose from "mongoose";
import Vehicle from "../models/Vehicle.js";
import { idsVitrine, jourDeRotation } from "../services/spotlightEngine.js";
import { clauseHorsComptesDeTest, idsPartenairesInjoignables } from "../utils/comptesDeTest.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import { PAYS_NATIONAL } from "../constants/paysNational.js";
import { synchroniserDisponibilites } from "../services/disponibiliteVehicules.js";
import { appliquerRegleDemo } from "../services/demo/regleDemo.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import Booking from "../models/Booking.js";
import PartnerVerification from "../models/PartnerVerification.js";
import Subscription from "../models/Subscription.js";
import { rangDeClassement } from "../services/fondateur.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import MediaCredit from "../models/MediaCredit.js";
import { refusDePublication, identiteVerifieeDe } from "../utils/publishingGate.js";
import { refusDePerimetre } from "../utils/perimetre.js";
import { refusDeQuota } from "../services/quotaAnnonces.js";
import { secteurPourTypeVehicule } from "../constants/partnerTaxonomy.js";
import Review from "../models/Review.js";
import { resolveRentalOptions } from "../services/rentalOptions.js";
import ImportExportListing from "../models/ImportExportListing.js";
import VehicleMaintenanceLog from "../models/VehicleMaintenanceLog.js";
import { syncVehicleAvailability } from "./bookingController.js";
import { dispatch } from "../queue/index.js";
import { scoreAnnonce, buildVehicleWhitelist, limitVehicleImages , DELAI_PUBLICATION_MS } from "../services/vehicleScoring.js";
import { logAction } from "../middleware/auditLog.js";
import { cacheGet, cacheSet, buildCacheKey, cacheClear } from "../utils/catalogCache.js";
import { validateImageDataUri } from "../utils/imageValidation.js";
import { ensureImporterProfile, PROFIL_EXPORT_BLOQUE } from "../utils/ensureImporterProfile.js";
import { COUNTRY_CODE_TO_NAME } from "../utils/countries.js";
import { isIncotermCompatible } from "../constants/incoterms.js";
import { getActiveRates, getActiveCountries } from "../services/currencyEngine.js";
import { annonceEnUSD, deviseDeLAnnonce, deviseDesPrix, normaliserSaisiePrix, conversionVersDevise, facteurEntre } from "../utils/prixAnnonce.js";
import { normaliserFicheLocation, VERSION_FICHE_LOCATION, lignesConditionsLocation, POLITIQUES_CARBURANT } from "../utils/ficheLocation.js";
import { normaliserFicheVente, VERSION_FICHE_VENTE, lignesFicheVente } from "../utils/ficheVente.js";
import { textes, details } from "../utils/bonASavoir.js";
import { normaliserOffreFinancement, VERSION_FICHE_LEASING, PRODUITS_FINANCEMENT } from "../utils/ficheLeasing.js";
import { arrondirLocal, symboleDevise } from "../utils/montantLocal.js";
import { uploadBase64Images } from "../config/imagekit.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { refuserPublication } from "../utils/maintenanceWatchdog.js";
import { apercuModalitesLignes, modalitesPourReservation, textesEtDetails } from "../services/payment/modalites.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { delaiReponsePartenaire } from "../services/delaiReponse.js";
import { tournerSponsorises, compterAffichages } from "../services/miseEnAvant.js";
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Retire le contact direct de l'annonceur (Vehicle.contactTel, saisi par le
// partenaire à la publication) des réponses publiques — même politique que le
// téléphone du compte partenaire (owner.phone) : aucun canal de contact
// direct partenaire ne doit être exposé au client, l'appel passe par le
// service client centralisé (voir src/utils/customerServiceContact.js).
function hidePartnerDirectContact(vehicle) {
  if (vehicle && typeof vehicle === "object") delete vehicle.contactTel;
  return vehicle;
}

const MAX_VEHICLE_IMAGE_BYTES = 6 * 1024 * 1024; // cohérent avec KYC/profil
const MAX_IMAGE_URL_LENGTH    = 2048;

// Nombre de photos par annonce. Était à 8, et surtout appliqué par une
// TRONCATURE SILENCIEUSE (`images.slice(0, 8)`) : un partenaire qui déposait
// douze photos de son véhicule en perdait quatre sans le moindre message, et
// découvrait l'amputation — s'il la découvrait — sur son annonce publiée.
// Une annonce automobile vit de ses photos : intérieur, coffre, tableau de
// bord, pneus, défauts… huit ne suffisent pas à présenter un véhicule
// honnêtement, et le manque se paie en confiance.
//
// Le plafond monte donc à 20 et devient EXPLICITE : au-delà, la requête est
// refusée avec un message clair plutôt que rognée en douce. Il reste borné —
// le corps d'une requête est limité à 20 Mo (server.js) et chaque image à
// 6 Mo décodés — pour qu'une annonce ne puisse pas rendre le catalogue
// inutilisable sur une connexion mobile.
const MAX_VEHICLE_IMAGES = 20;

// `images` n'était jamais validé côté serveur (seule la longueur du tableau
// l'était) : un partenaire authentifié pouvait soumettre un blob base64 énorme
// ou une chaîne arbitraire directement dans ce champ, indépendamment du flux
// prévu (compression client + upload ImageKit). Chaque entrée doit être soit
// une data URI image valide (magic bytes + taille, comme KYC), soit une URL
// http(s) de longueur raisonnable.
function validateVehicleImages(images) {
  if (!Array.isArray(images)) return null;
  for (const img of images) {
    if (typeof img !== "string" || !img) continue;
    if (img.startsWith("data:")) {
      const check = validateImageDataUri(img, MAX_VEHICLE_IMAGE_BYTES);
      if (!check.ok) return check.message;
    } else if (!/^https?:\/\//i.test(img) || img.length > MAX_IMAGE_URL_LENGTH) {
      return "Image invalide : URL http(s) ou image encodée attendue.";
    }
  }
  return null;
}

// ── Fiche leasing / crédit complète (2026-12-13) — utils/ficheLeasing.js ────
// Exigée du formulaire actuel (ficheLeasing: 2) pour chaque offre activée ;
// seulement contrôlée pour l'ancien format. Les montants (déjà ramenés dans la
// devise de l'annonce par normaliserSaisie) ne sont pas réécrits ici : seuls
// l'organisme et le kilométrage, sans devise, sont recopiés nettoyés.
function controlerOffresFinancement(body, cible) {
  const exiger = Number(body.ficheLeasing) >= VERSION_FICHE_LEASING;
  const erreurs = [];
  for (const produit of PRODUITS_FINANCEMENT) {
    const r = normaliserOffreFinancement(produit, body[produit], { exiger });
    erreurs.push(...r.erreurs);
    if (cible[produit] && typeof cible[produit] === "object") {
      if ("organisme" in r.champs) cible[produit].organisme = r.champs.organisme;
      if ("kmAnnuel" in r.champs) cible[produit].kmAnnuel = r.champs.kmAnnuel;
    }
  }
  return erreurs.length ? { code: "FICHE_LEASING_INCOMPLETE", message: erreurs[0], erreurs } : null;
}

// Badge « Identité vérifiée » (décision de l'exploitant, 14/12/2026) : affiché
// sur une annonce SEULEMENT si l'identité du partenaire est réellement
// vérifiée. Le public reçoit ce booléen, jamais le statut KYC lui-même.
// Badge « Entreprise vérifiée » (21/12/2026) : registre de commerce contrôlé
// par l'équipe — booléen seul, jamais le reste de la validation partenaire.
function proprietairePublic(o) {
  if (!o || typeof o !== "object") return o;
  // Référentiel unique (utils/referentielStatuts.js) : l'ancien badge
  // bronze/argent/or/vérifié n'est plus jamais renvoyé ni lu.
  const { kycStatus, identity, validationPartenaire, isFounder, certificationBadge: _ancien, ...reste } = o;
  return { ...reste, identiteVerifiee: identiteVerifieeDe({ kycStatus, identity }), entrepriseVerifiee: validationPartenaire?.entrepriseVerifiee === true, fondateur: isFounder === true };
}

// ── Créer une annonce véhicule (partenaire) ───────────────────────────────────
export const createVehicle = async (req, res) => {
  try {
    if (!["partenaire", "admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "Réservé aux partenaires." });
    }

    // ── Type de vendeur (particulier vs professionnel/entreprise) ─────────
    // Normalement déjà fixé à l'inscription (voir Register.jsx/authController.js).
    // Ce champ n'est JAMAIS relu depuis req.body une fois qu'il est déjà défini
    // sur le compte — sinon un partenaire "entreprise" pourrait déclarer
    // "particulier" à chaque annonce pour contourner la certification complète.
    // Le corps de la requête ne sert qu'à amorcer les comptes plus anciens (créés
    // avant ce champ, ou promus "partenaire" via applyToProgram) une seule fois.
    const SELLER_TYPES = ["particulier", "professionnel", "entreprise"];
    if (!req.user.sellerType && SELLER_TYPES.includes(req.body.typePubliant)) {
      req.user.sellerType = req.body.typePubliant;
      await req.user.save();
    }

    // ── Vérification requise avant publication ─────────────────────────────
    // Un particulier vendant son propre véhicule ne doit pas franchir le même mur
    // que les entreprises (RCCM, IBAN, documents export — voir PartnerCertification.js) :
    // pour lui, la vérification d'identité KYC (pièce + selfie + face-match, déjà
    // disponible via /kyc) suffit à publier — code KYC_REQUIRED, redirection
    // frontend vers /kyc (voir VendorSubmit.jsx). Un professionnel/une entreprise
    // (ou un compte sans type renseigné) reste soumis à la certification partenaire
    // complète, sauf Founding Partner déjà vérifié — code CERTIFICATION_REQUIRED,
    // redirection vers /partner-onboarding.
    const refus = refusDePublication(req.user, "publier une annonce");
    if (refus) return refuserPublication(req, res, "Vehicle", refus);

    // ── Périmètre et quota du secteur ──────────────────────────────────────
    // Une annonce « location » relève du secteur Location, une annonce
    // « vente » du secteur Vente : un compte qui ne couvre pas ce secteur ne
    // publie pas ici (le dashboard le lui cache déjà, le serveur le refuse
    // aussi). Puis le quota du plan, compté par secteur — voir quotaAnnonces.js.
    const secteur = secteurPourTypeVehicule(req.body.type);
    if (secteur) {
      const refusSecteur = refusDePerimetre(req.user, secteur, "publier une annonce de ce type");
      if (refusSecteur) return refuserPublication(req, res, "Vehicle", refusSecteur);
      const refusQuota = await refusDeQuota(req.user, secteur);
      if (refusQuota) return refuserPublication(req, res, "Vehicle", refusQuota);
    }

    // ── Suspension/rejet Vérification Partenaire ────────────────────────────
    // La garde de publication (ci-dessus) et PartnerVerification étaient deux
    // systèmes distincts qui ne communiquaient jamais entre eux : un
    // admin suspendant/rejetant un dossier via l'onglet "Vérification
    // Partenaires" (adminUpdateStatus) ne faisait qu'envoyer une notification —
    // rien n'empêchait réellement le partenaire de continuer à publier.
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

    // ── Détection doublon (même marque + modèle + année + propriétaire) ────
    const dupMarque = req.body.marque;
    const dupModele = req.body.modele;
    const dupAnnee  = req.body.annee;
    if (dupMarque && dupModele && dupAnnee) {
      const existing = await Vehicle.findOne({
        owner:  req.user._id,
        marque: new RegExp(`^${escapeRegex(String(dupMarque))}$`, "i"),
        modele: new RegExp(`^${escapeRegex(String(dupModele))}$`, "i"),
        annee:  Number(dupAnnee),
        status: { $ne: "rejected" },
      });
      if (existing) {
        return res.status(409).json({
          message: `Vous avez déjà une annonce pour ce véhicule (${dupMarque} ${dupModele} ${dupAnnee}). Modifiez l'annonce existante.`,
          existingId: existing._id,
        });
      }
    }

    // ── Entreprise du partenaire (facultatif) ───────────────────────────────
    // Un partenaire multi-entités choisit dans le formulaire l'entreprise
    // concernée (voir VendorSubmit.jsx) — son pays prime alors sur celui, unique,
    // du compte User. Toujours revérifié en base (jamais fait confiance à un
    // country envoyé directement dans le body, cf commentaire sur Vehicle.country).
    let business = null;
    if (req.body.businessId) {
      business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: req.user._id }).lean() : null);
      if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
    }

    // ── Limite photos — refus explicite, jamais de troncature silencieuse ──
    if (Array.isArray(req.body.images) && req.body.images.length > MAX_VEHICLE_IMAGES) {
      return res.status(400).json({
        message: `Trop de photos : ${req.body.images.length} envoyées, ${MAX_VEHICLE_IMAGES} au maximum.`,
      });
    }
    const imagesError = validateVehicleImages([...(req.body.images || []), req.body.thumbnail].filter(Boolean));
    if (imagesError) return res.status(400).json({ message: imagesError });

    // ── Devise d'affichage (facultative) ────────────────────────────────────
    // null = pas de préférence, chaque visiteur voit sa propre devise détectée
    // par IP (comportement par défaut) — une valeur doit être une devise
    // active réelle (ExchangeRate), jamais acceptée telle quelle (un code
    // inventé casserait silencieusement l'affichage catalogue pour tous les
    // visiteurs, voir PriceTag `pinnedCurrency`).
    if (req.body.currency) {
      const activeRates = await getActiveRates();
      if (!activeRates.some((r) => r.code === req.body.currency)) {
        return res.status(400).json({ message: "Devise d'affichage invalide." });
      }
    }

    // ── Montants dans la devise de l'annonce (2026-12-03) ──────────────────
    // Devise du pays de l'annonce ; le montant tapé fait foi (voir
    // utils/prixAnnonce.js normaliserSaisiePrix).
    const deviseCible = await deviseDeLAnnonce({ country: business?.country || req.user.country || null });
    // Sans taux du jour pour cette devise (rare), la publication n'est jamais
    // bloquée : l'annonce garde l'ancien enregistrement en USD (prixDevise
    // vide), lu comme tel partout, et sera convertie à sa prochaine modification.
    let prixNormalises = null;
    try {
      prixNormalises = await normaliserSaisiePrix(req.body, deviseCible);
    } catch (err) {
      if (err.code !== "TAUX_INDISPONIBLE") throw err;
      logger.warn(`createVehicle : ${err.message} — annonce enregistrée en USD.`);
    }

    // ── Validation automatique ──────────────────────────────────────────────
    // Contrôles de complétude (aucun seuil sur le montant) sur les montants ramenés au pivot.
    const validation = scoreAnnonce(prixNormalises
      ? await annonceEnUSD({ ...req.body, ...prixNormalises, prixDevise: deviseCible }).catch(() => req.body)
      : req.body);

    // Extraire uniquement les champs légitimes du formulaire (pas de mass assignment sur stats/owner)
    const whitelisted = prixNormalises
      ? { ...buildVehicleWhitelist(req.body), ...prixNormalises, prixDevise: deviseCible, currency: deviseCible, priceEntryCurrency: deviseCible }
      : buildVehicleWhitelist(req.body);

    // ── Fiche location complète (2026-12-12) ────────────────────────────────
    // Kilométrage, carburant, assurance, âge et permis, livraison : exigés du
    // formulaire actuel (ficheLocation: 2), seulement contrôlés pour l'ancien
    // format (application mobile installée). Voir utils/ficheLocation.js.
    if ((req.body.type || "vente") === "location") {
      const exiger = Number(req.body.ficheLocation) >= VERSION_FICHE_LOCATION;
      const { champs, erreurs } = normaliserFicheLocation(req.body, { exiger });
      if (erreurs.length) {
        return res.status(400).json({ code: "FICHE_LOCATION_INCOMPLETE", message: erreurs[0], erreurs });
      }
      Object.assign(whitelisted, champs);
    }

    // ── Fiche vente complète (2026-12-12) ───────────────────────────────────
    // Statut administratif, historique, technique, commercial, kilométrage
    // sauf neuf : exigés du formulaire actuel (ficheVente: 2). Voir utils/ficheVente.js.
    if ((req.body.type || "vente") === "vente") {
      const exiger = Number(req.body.ficheVente) >= VERSION_FICHE_VENTE;
      const { champs, erreurs } = normaliserFicheVente(req.body, { exiger });
      if (erreurs.length) {
        return res.status(400).json({ code: "FICHE_VENTE_INCOMPLETE", message: erreurs[0], erreurs });
      }
      Object.assign(whitelisted, champs);
      const refusFinancement = controlerOffresFinancement(req.body, whitelisted);
      if (refusFinancement) return res.status(400).json(refusFinancement);
    }

    // Convertit les photos base64 en URLs ImageKit hébergées avant stockage
    // (voir uploadBase64Images) — jamais bloquant si ImageKit est indisponible.
    if (whitelisted.images?.length) whitelisted.images = await uploadBase64Images(whitelisted.images);
    if (whitelisted.thumbnail) {
      const [uploadedThumb] = await uploadBase64Images([whitelisted.thumbnail]);
      whitelisted.thumbnail = uploadedThumb;
    }

    // Classement prioritaire : une annonce publiée par un partenaire déjà
    // abonné doit en bénéficier immédiatement, sans attendre le prochain
    // changement d'abonnement (qui seul propage le rang aux annonces
    // existantes — voir subscriptionController.syncOwnerPlanOnVehicles).
    // Aucun plafond ni seuil sur les montants : le partenaire fixe librement
    // tarif et caution (exploitant, 2026-09-17 et 2026-12-06 — voir
    // constants/plausibilitePrix.js).

    const abonnement = await Subscription.findOne({ vendor: req.user._id }).lean();
    const planActif = abonnement?.planDetails?.isActive
      && abonnement?.planDetails?.endDate
      && new Date(abonnement.planDetails.endDate) > new Date();

    // Fondateur en cours = au moins le rang Pro (Offre Partenaire Fondateur, 2026-12-11).
    const rang = await rangDeClassement(req.user._id, planActif ? abonnement.plan : "free", planActif ? abonnement.planDetails.endDate : null);

    // ── Publication directe (exploitant, 16/12 puis 23/12/2026) ─────────────
    // Le partenaire a passé refusDePublication (dossier vérifié selon son
    // entité) : une annonce complète, sans erreur critique, est en ligne tout
    // de suite, comme les activités et les pièces. Elle attendait jusqu'ici
    // 72 h (pré-approbation du 24/09) — un loueur vérifié voyait ses annonces
    // « en cours d'examen » et l'administrateur les validait à la main.
    // L'administrateur est prévenu et peut la retirer après coup. Une annonce
    // incomplète reste en attente d'un administrateur, comme avant.
    if (validation.preApprouvee) validation.status = "approved";

    const vehicle = await Vehicle.create({
      ...whitelisted,
      // Champs serveur — jamais depuis req.body
      owner:              req.user._id,
      ownerPlanRank:      rang.ownerPlanRank,
      ownerPlanUntil:     rang.ownerPlanUntil,
      business:           business?._id || null,
      country:            business?.country || req.user.country || null,
      status:             validation.status,
      available:          validation.status === "approved",
      // Plus de publication datée à la création (voir ci-dessus) ;
      // utils/publicationPlanifiee.js publie encore celles déjà programmées.
      publicationPlanifieeA: null,
      validationScore:    validation.score,
      validationErrors:   validation.errors,
      validationWarnings: validation.warnings,
      autoValidated:      true,
      rejectionReason:    validation.status === "rejected"
        ? validation.errors.join(". ")
        : null,
      vues:        0,
      noteMoyenne: 0,
      nombreAvis:  0,
    });

    // ── Notification contextuelle (non bloquante) ────────────────────────────
    try {
      const notifMap = {
        approved: {
          type:    "listing_approved",
          titre:   "✅ Annonce approuvée et publiée !",
          message: `Votre annonce "${vehicle.title}" est maintenant visible dans le catalogue. Score : ${validation.score}/100.`,
        },
        rejected: {
          type:    "listing_rejected",
          titre:   "❌ Annonce non conforme",
          message: `Votre annonce "${vehicle.title}" a été rejetée. Problèmes : ${validation.errors.slice(0, 2).join(", ")}.`,
        },
        pending: {
          type:    "system",
          titre:   "⏳ Annonce en cours d'examen",
          message: `Votre annonce "${vehicle.title}" est en cours de vérification. Score actuel : ${validation.score}/100.`,
          // Le partenaire vient lui-même de la déposer : l'information reste
          // dans l'application, sans e-mail (45 envoyés en une semaine).
          skipEmail: true,
        },
      };
      const notifData = notifMap[validation.status];
      const notifDoc = await Notification.create({ user: req.user._id, lien: "/vendor/dashboard", ...notifData });
      // Bug réel corrigé (audit) : jamais d'émission socket temps réel ici —
      // le partenaire ne voyait le résultat de la modération qu'au prochain
      // polling (jusqu'à 20s, voir NotificationContext.jsx).
      if (global._io) {
        global._io.to(`user_${req.user._id}`).emit("notification_new", {
          _id: notifDoc._id, ...notifData, lien: "/vendor/dashboard", lu: false, createdAt: notifDoc.createdAt,
        });
      }
    } catch (notifErr) {
      logger.error("Notification (non bloquant) :", notifErr.message);
    }

    // ── Notifier les admins si validation manuelle requise (non bloquant) ───
    // Bug réel corrigé (audit) : createVehicle ne notifiait jamais les admins
    // d'une nouvelle annonce en attente — ils ne la découvraient qu'en
    // rechargeant manuellement l'onglet Annonces & Validations.
    // Publiée : l'administrateur est informé (il peut la retirer), sans tâche
    // à faire. Incomplète : elle attend une validation manuelle.
    if (validation.status === "approved") {
      cacheClear();
      notifyAdmins(
        "new_vehicle",
        "🚗 Nouvelle annonce publiée",
        `"${vehicle.title}" publiée par ${req.user.firstName || ""} ${req.user.lastName || ""} est en ligne (${validation.score}/100). Vous pouvez la retirer si elle ne respecte pas les règles.`,
        "/admin?tab=catalogue",
      ).catch((err) => logger.error("notifyAdmins createVehicle (non bloquant) :", err.message));
    } else if (validation.status === "pending") {
      notifyAdmins(
        "new_vehicle",
        "🚗 Nouvelle annonce à valider",
        `"${vehicle.title}" publiée par ${req.user.firstName || ""} ${req.user.lastName || ""} est incomplète et attend une validation manuelle. Score : ${validation.score}/100.`,
        "/admin?tab=catalogue",
      ).catch((err) => logger.error("notifyAdmins createVehicle (non bloquant) :", err.message));
    }

    // Calcul du score AI en arrière-plan
    dispatch.vehicleCreated(vehicle._id.toString()).catch(nonBloquant("vehicleController"));

    res.status(201).json({ vehicle, validation });
  } catch (err) {
    logger.error("createVehicle:", err);
    res.status(400).json({ message: "Erreur création véhicule." });
  }
};

// ── Tous les véhicules approuvés (public) avec pagination ────────────────────
export const getVehicles = async (req, res) => {
  try {
    const {
      type, ville, carburant, transmission, minPrice, maxPrice,
      vehicleType, search, owner, country, dureeLocation,
      lat, lng, radiusKm = 50,
      page  = 1,
      limit = 20,
      status,    // admin uniquement
      featured,  // "true" = uniquement les annonces mises en avant par un admin (carousel/vedette)
    } = req.query;

    const isAdmin = agitEnAdmin(req, "catalogue");
    const clientLat = parseFloat(lat);
    const clientLng = parseFloat(lng);
    const hasGeo = !isAdmin && Number.isFinite(clientLat) && Number.isFinite(clientLng);

    // Cache mémoire (public, non-géolocalisé uniquement — voir utils/catalogCache.js) :
    // le catalogue est haute-lecture, une fraîcheur de quelques secondes est
    // largement acceptable et évite de re-taper Mongo à chaque requête identique.
    const cacheKey = !isAdmin && !hasGeo
      ? buildCacheKey("vehicles", { type, ville, carburant, transmission, minPrice, maxPrice, vehicleType, search, owner, country, dureeLocation, page, limit, featured, jourVitrine: featured === "true" ? jourDeRotation() : null })
      : null;
    if (cacheKey) {
      const cached = cacheGet(cacheKey);
      if (cached) { compterAffichages("vehicule", cached.vehicles); return res.json(cached); }
    }

    let filter;
    if (isAdmin && status && status !== "all") {
      filter = { status };                            // admin filtre par statut précis
    } else if (isAdmin) {
      filter = {};                                    // admin sans filtre = tous les statuts
    } else {
      filter = { status: "approved", available: true }; // public = approuvés seulement
    }

    if (type)         filter.type = type;
    if (vehicleType)  filter.vehicleType = vehicleType;
    if (ville)        filter.ville = new RegExp(escapeRegex(String(ville).slice(0, 100)), "i");
    if (carburant)    filter.carburant = carburant;
    if (transmission) filter.transmission = transmission;
    // Un véhicule "les_deux" (défaut) reste visible sous les deux filtres —
    // seul un véhicule explicitement limité à une durée est exclu de l'autre.
    if (dureeLocation && ["courte", "longue"].includes(dureeLocation)) {
      filter.rentalDurationType = { $in: [dureeLocation, "les_deux"] };
    }
    if (search) {
      const raw = String(search).trim().slice(0, 100);
      const rx  = new RegExp(escapeRegex(raw), "i");
      // Une recherche porte aussi sur le LIEU, pas seulement sur le véhicule :
      // un visiteur qui tape "Paris" ou "France" cherche des annonces là-bas.
      // Le pays est stocké en code ISO-2 ("FR"), jamais en clair — on résout
      // donc d'abord le nom tapé vers le ou les codes correspondants.
      const countryCodes = (await getActiveCountries())
        .filter((c) => rx.test(c.name) || c.code.toLowerCase() === raw.toLowerCase())
        .map((c) => c.code);
      filter.$or = [
        { title:  rx },
        { marque: rx },
        { modele: rx },
        { ville:   rx },
        { adresse: rx },
        ...(countryCodes.length ? [{ country: { $in: countryCodes } }] : []),
      ];
    }
    if (minPrice || maxPrice) {
      // Bornes reçues en USD (pivot de calcul) ; chaque annonce est comparée
      // dans SA devise (2026-12-03), au taux du jour. Une annonce pas encore
      // convertie (prixDevise vide) est en USD.
      const borne = (t) => {
        const b = {};
        if (minPrice) b.$gte = Number(minPrice) * t;
        if (maxPrice) b.$lte = Number(maxPrice) * t;
        return b;
      };
      const taux = (await getActiveRates()).filter((r) => r.code !== "USD" && r.rateFromUSD > 0);
      (filter.$and ||= []).push({ $or: [
        { prixDevise: { $in: [null, "", "USD"] }, pricePerDay: borne(1) },
        ...taux.map((r) => ({ prixDevise: r.code, pricePerDay: borne(r.rateFromUSD) })),
      ] });
    }
    // Filtre par propriétaire (showroom public partenaire) — validé ObjectId uniquement
    // Demander un partenaire précis et recevoir TOUT le catalogue serait le
    // pire des deux mondes : la vitrine partagée d'un partenaire afficherait
    // les annonces de ses concurrents. C'est pourtant ce qui se passait — un
    // `owner` illisible était ignoré en silence, et l'ancienne écriture rendait
    // les 405 annonces du catalogue (mesuré le 2026-09-24).
    //
    // Un filtre demandé mais incompréhensible doit donc ne RIEN rendre : c'est
    // la seule réponse qui ne trompe personne.
    if (owner !== undefined && String(owner).trim() !== "") {
      if (!/^[0-9a-f]{24}$/i.test(String(owner).trim())) {
        return res.json({ vehicles: [], total: 0, page: 1, pages: 0, filtreProprietaireInvalide: true });
      }
      // ObjectId et NON la chaîne : la liste passe par `Vehicle.aggregate`
      // (tri par boost puis par plan), et dans un `$match` d'agrégation
      // Mongoose NE CONVERTIT RIEN. Une chaîne hexadécimale n'y apparie aucun
      // ObjectId — `countDocuments` castait, lui, d'où un total juste et une
      // liste vide, sans erreur. Exactement le piège que spotlightEngine.js
      // documente déjà pour ses identifiants de vitrine.
      filter.owner = new mongoose.Types.ObjectId(String(owner).trim());
    }

    // Mise en avant (carousel d'accueil/"Véhicules en vedette") — STRICTEMENT
    // réservé aux annonces qu'un admin a explicitement marquées `featured`
    // (voir toggleFeatured, AdminPanel.jsx) : jamais dérivé de available/
    // boostLevel seuls, pour garantir qu'aucune annonce n'apparaisse dans ces
    // emplacements sans validation admin explicite.
    if (featured === "true") {
      // Une SEULE composition fait autorité : celle du moteur de mise en avant
      // (services/spotlightEngine.js), qui mêle épinglage administrateur,
      // boosts achetés, places d'abonnement et mérite. Cette route historique
      // ne servait que la coche admin ; la laisser diverger des nouvelles
      // sections aurait affiché deux vitrines contradictoires sur la même page.
      //
      // Le pays et le type sont transmis : la vitrine d'un visiteur ivoirien
      // doit montrer des annonces visibles en Côte d'Ivoire, et une vitrine de
      // location ne doit pas se remplir de véhicules à vendre.
      //
      // Composé en `$and` et non en `$or` direct : le filtre pays plus bas
      // utilise DÉJÀ `filter.$or`, et l'écraser ici ferait disparaître
      // silencieusement la restriction de pays.
      const ids = await idsVitrine("vedette", { country, type });
      // Aucun candidat : on retombe sur la coche admin seule plutôt que sur un
      // `$in: []`, qui viderait la section sans raison visible.
      filter.$and = [...(filter.$and || []), ids.length ? { _id: { $in: ids } } : { featured: true }];
    }

    // Filtre pays (International/"INTL" ou absent = aucune restriction). Les
    // annonces sans pays renseigné (créées avant cette fonctionnalité) restent
    // toujours visibles, quel que soit le pays demandé — jamais de régression
    // de visibilité pour les annonces existantes.
    //
    // Une RECHERCHE explicite le désactive : quand un visiteur tape "Paris" ou
    // "France", il demande CES annonces-là, pas celles de son propre pays.
    // Sans cette exception, chercher une ville ou un pays étranger ne
    // renvoyait jamais rien — le filtre pays s'appliquant d'abord, il vidait
    // le résultat avant même que la recherche ne soit évaluée.
    //
    // Strict depuis le 2026-10-09 (règle de l'exploitant) : le pays demandé et
    // lui seul — une annonce sans pays n'appartient à aucun et n'apparaît
    // qu'en vue « International ».
    if (country && country !== "INTL" && !search) {
      filter.country = String(country).toUpperCase();
    }

    // Comptes de test masqués du catalogue PUBLIC uniquement : un
    // administrateur doit continuer à les voir, sinon il ne pourrait plus les
    // administrer. Composé en `$and` — `filter.$or` sert déjà au filtre pays.
    if (!isAdmin) {
      const horsTest = await clauseHorsComptesDeTest("owner");
      if (horsTest) filter.$and = [...(filter.$and || []), horsTest];
    }

    // Démonstrations : visibles seulement sans annonce réelle pour ces critères.
    if (!isAdmin) filter = await appliquerRegleDemo(Vehicle, filter);

    const maxLimit  = isAdmin ? 500 : 100;
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), maxLimit);
    // `Number(undefined)` vaut NaN, et `Math.max(NaN, 1)` vaut NaN : sans page
    // demandée, `skip` valait NaN et la requête ne rendait AUCUNE annonce —
    // alors que `total` restait juste, ce qui rendait le défaut invisible côté
    // client (« 2 résultats » affichés, liste vide). Le front passe toujours
    // une page, d'où des années sans que cela se voie ; la vitrine partenaire,
    // elle, n'en passait pas.
    // `Number("abc")` vaut NaN et `Number("1e9999")` vaut Infinity ; dans les
    // deux cas `$skip` recevait une valeur non entière et l'agrégation
    // échouait — `GET /api/vehicles?page=abc` rendait HTTP 500 en production
    // (vérifié le 2026-09-24). Une page illisible vaut la première : le
    // catalogue ne doit pas tomber parce qu'une URL a été mal recopiée.
    const pageBrute = Math.trunc(Number(page));
    const pageDemandee = Number.isFinite(pageBrute) && pageBrute >= 1 ? pageBrute : 1;
    const skip  = (pageDemandee - 1) * safeLimit;

    let vehicles, total;
    if (hasGeo) {
      // Recherche "près de moi" : $geoNear doit être le premier stage du pipeline,
      // trie nativement par distance croissante — on lui passe le même filtre
      // (statut/pays/prix/etc.) via son option `query`. Les véhicules sans
      // coordonnées (donc sans `location`) sont naturellement exclus par $geoNear.
      const safeRadiusKm = Math.min(Math.max(Number(radiusKm) || 50, 1), 500);
      const [result] = await Vehicle.aggregate([
        {
          $geoNear: {
            near:          { type: "Point", coordinates: [clientLng, clientLat] },
            distanceField: "distanceKm",
            distanceMultiplier: 0.001,
            maxDistance:   safeRadiusKm * 1000,
            spherical:     true,
            query:         filter,
          },
        },
        {
          $facet: {
            data:  [{ $skip: skip }, { $limit: safeLimit }],
            count: [{ $count: "total" }],
          },
        },
      ]);
      vehicles = result?.data || [];
      total    = result?.count?.[0]?.total || 0;

      // populate() n'existe pas en aggregation — hydrater owner/business manuellement.
      // business.isConcessionnaire doit être disponible en LISTE comme en détail
      // (getVehicleById le peuple déjà) — sinon le badge "Concessionnaire" reste
      // incohérent selon le point d'entrée. Bug latent trouvé en audit (2026-07).
      const User = (await import("../models/User.js")).default;
      const PartnerBusinessModel = (await import("../models/PartnerBusiness.js")).default;
      const ownerIds = [...new Set(vehicles.map((v) => v.owner?.toString()).filter(Boolean))];
      const businessIds = [...new Set(vehicles.map((v) => v.business?.toString()).filter(Boolean))];
      const [owners, businesses] = await Promise.all([
        User.find({ _id: { $in: ownerIds } }).select("firstName ville isFounder kycStatus identity.status validationPartenaire.entrepriseVerifiee").lean(),
        businessIds.length ? PartnerBusinessModel.find({ _id: { $in: businessIds } }).select("companyName isConcessionnaire").lean() : [],
      ]);
      const ownerMap = Object.fromEntries(owners.map((o) => [o._id.toString(), proprietairePublic(o)]));
      const businessMap = Object.fromEntries(businesses.map((b) => [b._id.toString(), b]));
      vehicles = vehicles.map((v) => hidePartnerDirectContact(limitVehicleImages({
        ...v,
        owner: ownerMap[v.owner?.toString()] || v.owner,
        business: businessMap[v.business?.toString()] || v.business,
        distanceKm: Math.round(v.distanceKm * 10) / 10,
      })));
    } else {
      // Mise en avant payante (boost) : les annonces dont la mise en avant est
      // ENCORE VALIDE remontent en tête, les autres restent triées par date.
      // Le produit était vendu (prix réel, paiement confirmé par un admin) mais
      // n'avait strictement aucun effet : boostLevel/sponsoredUntil n'étaient
      // lus nulle part et le catalogue triait uniquement par createdAt.
      // La comparaison se fait à la volée sur la date d'expiration : aucune
      // tâche planifiée n'est nécessaire pour "éteindre" un boost échu — ce qui
      // compte, puisque les planificateurs en mémoire ne tournent pas quand le
      // service est en veille.
      const now = new Date();
      [vehicles, total] = await Promise.all([
        Vehicle.aggregate([
          { $match: filter },
          { $addFields: {
              _sponsored: { $cond: [{ $gt: ["$sponsoredUntil", now] }, { $ifNull: ["$boostLevel", 1] }, 0] },
              // Classement prioritaire lié à l'abonnement — vendu sur la page
              // Tarifs depuis l'origine, sans aucun effet jusqu'ici : seules
              // les mises en avant ACHETÉES pesaient sur le tri. Le rang est
              // recopié sur l'annonce (voir Vehicle.ownerPlanRank) pour éviter
              // une jointure vers les abonnements sur tout le catalogue avant
              // pagination. Un abonnement échu retombe à 0 sans tâche planifiée.
              _plan: { $cond: [{ $gt: ["$ownerPlanUntil", now] }, { $ifNull: ["$ownerPlanRank", 0] }, 0] },
          } },
          // Le boost payé à l'unité reste DEVANT l'abonnement : sinon
          // l'abonnement dévaloriserait le produit le plus cher.
          // Vue internationale (aucun pays demandé) : le Maroc, marché
          // national, passe devant (2026-11-29) ; vue d'un pays : sans effet.
          { $addFields: { _national: { $cond: [{ $eq: ["$country", PAYS_NATIONAL] }, 1, 0] } } },
          { $sort: { _national: -1, _sponsored: -1, _plan: -1, createdAt: -1 } },
          { $skip: skip },
          { $limit: safeLimit },
          { $lookup: { from: "users", localField: "owner", foreignField: "_id", as: "owner",
              // identiteVerifiee : seul état public de la vérification (le
              // statut KYC lui-même n'est jamais renvoyé) — décision du 14/12.
              pipeline: [{ $project: { firstName: 1, ville: 1, fondateur: { $eq: ["$isFounder", true] }, identiteVerifiee: { $or: [{ $eq: ["$kycStatus", "VERIFIE"] }, { $eq: ["$identity.status", "verified"] }] }, entrepriseVerifiee: { $eq: ["$validationPartenaire.entrepriseVerifiee", true] } } }] } },
          { $lookup: { from: "partnerbusinesses", localField: "business", foreignField: "_id", as: "business",
              pipeline: [{ $project: { companyName: 1, isConcessionnaire: 1 } }] } },
          { $addFields: {
              owner:    { $arrayElemAt: ["$owner", 0] },
              business: { $arrayElemAt: ["$business", 0] },
          } },
          // Badge « Sponsorisé » (lot F3a) : la publicité est signalée au client.
          { $addFields: { sponsorise: { $gt: ["$_sponsored", 0] } } },
          { $unset: ["_sponsored", "_plan"] },
        ]),
        Vehicle.countDocuments(filter),
      ]);
      // Rotation horaire entre annonces mises en avant de même niveau (lot F3b).
      vehicles = tournerSponsorises(vehicles.map((v) => hidePartnerDirectContact(limitVehicleImages(v))));
    }
    // Plus de repli mondial (2026-10-09) : un pays sans offre reçoit une liste
    // vide, que le site présente comme telle avec le bouton « voir
    // l'international ».
    const payload = { vehicles, total, page: pageDemandee, pages: Math.ceil(total / safeLimit) };
    if (cacheKey) cacheSet(cacheKey, payload);
    compterAffichages("vehicule", vehicles);
    res.json(payload);
  } catch (err) {
    logger.error("getVehicles:", err);
    res.status(500).json({ message: "Erreur récupération véhicules." });
  }
};

// ── Détail d'un véhicule par ID (public) ─────────────────────────────────────
export const getVehicleById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Véhicule introuvable." });
    }
    const ownerFields = agitEnAdmin(req, "catalogue")
      ? "firstName lastName email phone profilePhoto role isActive kycStatus identity.status isFounder createdAt ville partnerRating validationPartenaire.statut validationPartenaire.entrepriseVerifiee"
      : "firstName lastName country ville isFounder partnerRating kycStatus identity.status validationPartenaire.entrepriseVerifiee";
    const vehicle = await Vehicle.findById(id)
      .populate("owner", ownerFields)
      .populate("business", "companyName isConcessionnaire")
      .lean();
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });
    // Masquer les véhicules non approuvés aux non-admins
    if (vehicle.status !== "approved" && !agitEnAdmin(req, "catalogue") && vehicle.owner?._id?.toString() !== req.user?._id?.toString()) {
      return res.status(404).json({ message: "Véhicule introuvable." });
    }
    const isOwnerViewing = vehicle.owner?._id?.toString() === req.user?._id?.toString();
    // Loueur injoignable (décision du 2026-12-08) : masqué du catalogue, il
    // l'est aussi par lien direct. La fiche restait ouverte avec « Réserver »,
    // et la réservation répondait « Véhicule introuvable » (constaté le
    // 14/12/2026 sur les captures App Store). Le propriétaire et l'admin la
    // voient toujours ; elle revient dès que le loueur est joignable.
    if (!agitEnAdmin(req, "catalogue") && !isOwnerViewing && vehicle.owner?._id) {
      const injoignables = await idsPartenairesInjoignables();
      if (injoignables.some((x) => String(x) === String(vehicle.owner._id))) {
        return res.status(404).json({ message: "Véhicule introuvable." });
      }
    }
    if (!agitEnAdmin(req, "catalogue") && !isOwnerViewing) hidePartnerDirectContact(vehicle);
    if (vehicle.owner && typeof vehicle.owner === "object") {
      vehicle.owner = agitEnAdmin(req, "catalogue")
        ? { ...vehicle.owner, identiteVerifiee: identiteVerifieeDe(vehicle.owner), entrepriseVerifiee: vehicle.owner.validationPartenaire?.entrepriseVerifiee === true }
        : proprietairePublic(vehicle.owner);
    }

    // ── Compteur de vues ────────────────────────────────────────────────────
    // `Vehicle.vues` existait depuis toujours, déclaré au schéma et initialisé
    // à zéro à la création — mais RIEN ne l'incrémentait : 333 annonces
    // publiées, 0 vue enregistrée. Le champ était affiché au partenaire comme
    // une donnée réelle.
    //
    // Ni le propriétaire ni un administrateur ne sont comptés : un partenaire
    // qui relit sa propre annonce gonflerait son audience, et la statistique ne
    // vaudrait plus rien pour décider d'un prix ou d'une photo.
    //
    // Volontairement détaché de la réponse : la consultation d'une annonce ne
    // doit jamais attendre l'écriture d'un compteur, ni échouer avec elle.
    if (vehicle.status === "approved" && !isOwnerViewing && !agitEnAdmin(req, "catalogue")) {
      Vehicle.updateOne({ _id: id }, { $inc: { vues: 1 } })
        .catch((err) => logger.warn("compteur de vues (non bloquant) :", err.message));
    }

    // Règle d'annulation applicable, montrée AVANT la réservation (2026-12-12) :
    // celle choisie par le loueur, sinon la règle commune de la location.
    // Même source que la réservation (entité de l'annonce, sinon entité par défaut).
    let annulation = null;
    let lignesBAS = [];
    if (vehicle.type === "location") {
      const m = await modalitesPourReservation({ type: "location", annonce: vehicle, ownerId: vehicle.owner?._id, montantTotal: null }).catch(() => null);
      const pol = m?.politiqueAnnulation;
      annulation = pol ? { libelle: pol.libelle, code: pol.code } : null;
      // Conditions de la fiche, mêmes libellés partout (utils/ficheLocation.js).
      // Symbole affiché partout ailleurs (DH, €, FCFA), jamais le code ISO.
      lignesBAS = lignesConditionsLocation(vehicle, vehicle.prixDevise ? symboleDevise(vehicle.prixDevise) : "");
    }

    // Fiche vente : ce que l'acheteur doit savoir, et les créneaux d'essai du
    // vendeur (la demande d'essai ne propose que des moments possibles).
    let essaiCreneaux = null;
    if (vehicle.type === "vente") {
      lignesBAS = lignesFicheVente(vehicle);
      essaiCreneaux = vehicle.essaiCreneaux?.jours?.length ? vehicle.essaiCreneaux : null;
    }

    // Délai de réponse médian du partenaire (tous métiers) — null tant qu'il
    // n'a pas assez de réponses mesurées (services/delaiReponse.js).
    const delaiReponse = vehicle.owner?._id ? await delaiReponsePartenaire(vehicle.owner._id).catch(() => null) : null;
    // `bonASavoirDetail` : codes traduisibles, même ordre (utils/bonASavoir.js).
    res.json({ vehicle, annulation, bonASavoir: textes(lignesBAS), bonASavoirDetail: details(lignesBAS), essaiCreneaux, delaiReponse });
  } catch (err) {
    logger.error("getVehicleById:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Crédits des photos d'une annonce ──────────────────────────────────────────
// Les annonces dépourvues de photo réelle sont illustrées par des clichés de
// référence issus de Wikimedia Commons, rapatriés sur notre CDN. La plupart sont
// sous CC BY ou CC BY-SA : citer l'auteur et la licence à côté de l'image n'est
// pas une politesse, c'est la condition de la licence — et c'est nous qui la
// portons depuis que nous hébergeons les fichiers.
//
// Point d'accès SÉPARÉ plutôt qu'un champ ajouté à getVehicleById : la fiche
// détail affiche souvent un véhicule venu du contexte catalogue, sans repasser
// par l'API. Un seul chemin, qui marche dans les deux cas.
export const getVehicleImageCredits = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id).select("images thumbnail").lean();
    if (!vehicle) return res.json({ credits: [] });

    const affichees = [...(vehicle.images || []), vehicle.thumbnail].filter(Boolean);
    if (!affichees.length) return res.json({ credits: [] });

    // `attributionRequired: false` (CC0, domaine public) n'est pas renvoyé :
    // encombrer la page d'un crédit qui n'est pas dû dessert la lisibilité.
    const credits = await MediaCredit
      .find({ hostedUrl: { $in: affichees }, attributionRequired: true })
      .select("hostedUrl author licence licenceUrl sourceName filePage -_id")
      .lean();

    res.json({ credits });
  } catch (err) {
    // Jamais bloquant : une fiche d'annonce ne doit pas tomber parce qu'un
    // crédit est introuvable.
    logger.warn("getVehicleImageCredits (non bloquant) :", err.message);
    res.json({ credits: [] });
  }
};

// ── Mes annonces (partenaire connecté) ────────────────────────────────────────
export const getMyVehicles = async (req, res) => {
  try {
    const vehicles = await Vehicle.find({ owner: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ vehicles: vehicles.map((v) => limitVehicleImages(v)) });
  } catch (err) {
    logger.error("getMyVehicles:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Annonces en attente (admin) ───────────────────────────────────────────────
export const getPendingVehicles = async (req, res) => {
  try {
    const vehicles = await Vehicle.find({ status: "pending" })
      .sort({ createdAt: 1 })
      .populate("owner", "firstName lastName email phone")
      .lean();
    res.json({ vehicles: vehicles.map((v) => limitVehicleImages(v)) });
  } catch (err) {
    logger.error("getPendingVehicles:", err);
    res.status(500).json({ message: "Erreur récupération." });
  }
};

// ── Approuver / rejeter une annonce (admin) ───────────────────────────────────
// ── Bloquer (ou débloquer) une publication programmée ──────────────────────
// Le pendant de la pré-approbation : l'administrateur n'a plus à valider chaque
// annonce, mais il doit pouvoir en arrêter une avant qu'elle ne paraisse. Sans
// ce geste, la « fenêtre de blocage » n'existerait que sur le papier.
export const bloquerPublication = async (req, res) => {
  try {
    const bloquer = req.body?.bloquer !== false;
    const motif = typeof req.body?.motif === "string" ? req.body.motif.slice(0, 300) : null;
    if (bloquer && !motif) {
      return res.status(400).json({ message: "Un motif est requis pour bloquer une publication." });
    }

    const vehicle = await Vehicle.findById(req.params.id).select("status publicationPlanifieeA publicationBloqueeA title owner");
    if (!vehicle) return res.status(404).json({ message: "Annonce introuvable." });
    if (vehicle.status === "approved") {
      return res.status(409).json({ message: "Annonce déjà publiée — utiliser le changement de statut." });
    }

    if (bloquer) {
      vehicle.publicationPlanifieeA = null;
      vehicle.publicationBloqueeA = new Date();
      vehicle.publicationBloqueePar = req.user._id;
      vehicle.publicationBloqueeMotif = motif;
    } else {
      // Débloquer ne republie pas sur-le-champ : on redonne la fenêtre entière,
      // pour qu'un déblocage par erreur reste rattrapable.
      vehicle.publicationBloqueeA = null;
      vehicle.publicationBloqueePar = null;
      vehicle.publicationBloqueeMotif = null;
      vehicle.publicationPlanifieeA = new Date(Date.now() + DELAI_PUBLICATION_MS);
    }
    await vehicle.save();

    Notification.create({
      user: vehicle.owner,
      type: bloquer ? "listing_rejected" : "info",
      titre: bloquer ? "Annonce en attente de correction" : "Publication reprogrammée",
      message: bloquer
        ? `"${vehicle.title}" ne sera pas publiée en l'état : ${motif}`
        : `"${vehicle.title}" paraîtra le ${vehicle.publicationPlanifieeA.toLocaleString("fr-FR")}.`,
      lien: "/vendor/dashboard?tab=annonces",
    }).catch(nonBloquant("bloquerPublication"));

    res.json({
      message: bloquer ? "Publication bloquée." : "Publication reprogrammée.",
      publicationPlanifieeA: vehicle.publicationPlanifieeA,
      publicationBloqueeA: vehicle.publicationBloqueeA,
    });
  } catch (err) {
    logger.error("bloquerPublication:", err);
    res.status(500).json({ message: "Erreur lors du blocage." });
  }
};

export const updateVehicleStatus = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    const allowed = ["approved", "rejected", "pending"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Statut invalide." });
    }

    const vehicle = await Vehicle.findByIdAndUpdate(
      req.params.id,
      [{
        $set: {
          status,
          rejectionReason: rejectionReason || null,
          // La pause manuelle du partenaire (mise en entretien, voir
          // manuallyPaused) était écrasée : réapprouver une annonce la remettait
          // en location alors que le partenaire l'avait explicitement retirée.
          // syncAllAvailability respecte pourtant déjà ce drapeau.
          available: status === "approved"
            ? { $ne: ["$manuallyPaused", true] }
            : false,
          // Une décision explicite prime sur la publication programmée : sans
          // cela, une annonce remise en « pending » par un administrateur
          // reparaissait d'elle-même au tour suivant du planificateur.
          publicationPlanifieeA: null,
        },
      }],
      { returnDocument: "after" }
    ).populate("owner", "_id firstName");

    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const vehStatusNotif = {
      type:    status === "approved" ? "listing_approved" : "listing_rejected",
      titre:   status === "approved" ? "Annonce approuvée ✅" : "Annonce rejetée ❌",
      message: status === "approved"
        ? `Votre annonce "${vehicle.title}" est maintenant en ligne.`
        : `Votre annonce "${vehicle.title}" a été rejetée. ${rejectionReason || ""}`,
      lien: "/vendor/dashboard",
    };
    const vehNotifDoc = await Notification.create({ user: vehicle.owner._id, ...vehStatusNotif });
    // Bug réel corrigé (audit) : même angle mort, aucune émission temps réel
    // à l'approbation/rejet admin d'une annonce.
    if (global._io) {
      global._io.to(`user_${vehicle.owner._id}`).emit("notification_new", {
        _id: vehNotifDoc._id, ...vehStatusNotif, lu: false, createdAt: vehNotifDoc.createdAt,
      });
    }

    res.json({ vehicle });
  } catch (err) {
    logger.error("updateVehicleStatus:", err);
    res.status(500).json({ message: "Erreur mise à jour statut." });
  }
};

// ── PATCH /api/vehicles/:id/lifecycle — transitions PARTENAIRE (pas de modération) ──
// Distinct de updateVehicleStatus (admin uniquement, approuver/rejeter) : un
// partenaire peut mettre une annonce en brouillon, la marquer vendue ou
// l'archiver sans jamais passer par un admin — et sans devoir la SUPPRIMER
// définitivement (DELETE /:id reste possible mais casse l'historique des
// réservations liées, une annonce supprimée n'étant plus jamais consultable).
export const updateVehicleLifecycle = async (req, res) => {
  try {
    const { status } = req.body;
    const OWNER_ALLOWED = ["draft", "sold", "archived", "pending"];
    if (!OWNER_ALLOWED.includes(status)) {
      return res.status(400).json({ message: `Statut invalide. Valeurs acceptées : ${OWNER_ALLOWED.join(", ")}.` });
    }

    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    // "pending" = remise en vente depuis un brouillon : redemande une revue
    // admin (cohérent avec la modération normale, jamais republiée directement
    // "approved" par le partenaire lui-même).
    if (status === "pending" && !["draft", "archived"].includes(vehicle.status)) {
      return res.status(400).json({ message: "Seule une annonce en brouillon ou archivée peut être remise en vente." });
    }

    vehicle.status = status;
    vehicle.available = false; // approbation admin requise avant de redevenir visible/réservable
    vehicle.statusHistory.push({ status, changedAt: new Date(), changedBy: req.user._id });
    await vehicle.save();

    res.json({ vehicle });
  } catch (err) {
    logger.error("updateVehicleLifecycle:", err);
    res.status(500).json({ message: "Erreur mise à jour du statut." });
  }
};

// ── Modifier une annonce (propriétaire ou admin) ──────────────────────────────
export const updateVehicle = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    // Whitelist des champs modifiables (évite le mass assignment sur owner, stats, etc.)
    const EDITABLE = [
      "title", "marque", "modele", "annee", "couleur", "kilometrage", "etat",
      "vehicleType", "carburant", "transmission", "nombrePlaces", "nombrePortes",
      "climatisation", "withDriver", "pricePerDay", "priceForSale", "caution",
      "rentalDurationType",
      "leasing", "credit", "ageMin", "permisRequis", "assuranceOptionnelle", "dureeMinLocation", "instantBook",
      "conditionsLocation", "conditionsVente",
      "fuelPolicy", "cancellationPolicy", "insuranceIncluded",
      "contactNom", "contactTel", "ville", "adresse", "coordonnees", "country",
      "images", "thumbnail", "description", "available", "type", "currency",
      // Montant exact saisi (voir Vehicle.js / buildVehicleWhitelist) — évite
      // la perte de précision de l'aller-retour de conversion via l'USD stocké.
      "pricePerDayEntered", "priceForSaleEntered", "cautionEntered", "priceEntryCurrency",
      "pricePerMonth", "pricePerMonthEntered", "pricePerWeek", "pricePerWeekEntered",
      // Fiche location complète (2026-12-12) — contrôlée plus bas (ficheLocation.js).
      "kmIllimite", "kmParJour", "permisAnneesMin",
      "livraisonActive", "livraisonRayonVilleKm", "livraisonRayonMaxKm",
      "prixKmSup", "prixKmSupEntered", "franchise", "franchiseEntered",
      "livraisonForfait", "livraisonForfaitEntered", "livraisonPrixKm", "livraisonPrixKmEntered",
    ];
    // Champs réservés admin
    const ADMIN_ONLY = ["featured", "sponsoredUntil", "boostLevel"];
    // Même règle qu'à la création : refus explicite plutôt que troncature. Une
    // modification qui rognait les photos en silence était le pire des deux
    // cas — le partenaire venait justement d'en ajouter.
    if (Array.isArray(req.body.images) && req.body.images.length > MAX_VEHICLE_IMAGES) {
      return res.status(400).json({
        message: `Trop de photos : ${req.body.images.length} envoyées, ${MAX_VEHICLE_IMAGES} au maximum.`,
      });
    }
    if (req.body.images || req.body.thumbnail) {
      const imagesError = validateVehicleImages([...(req.body.images || []), req.body.thumbnail].filter(Boolean));
      if (imagesError) return res.status(400).json({ message: imagesError });
    }
    // Convertit les photos base64 en URLs ImageKit hébergées avant stockage
    // (voir createVehicle / uploadBase64Images) — jamais bloquant si ImageKit
    // est indisponible.
    if (req.body.images?.length) req.body.images = await uploadBase64Images(req.body.images);
    if (req.body.thumbnail) {
      const [uploadedThumb] = await uploadBase64Images([req.body.thumbnail]);
      req.body.thumbnail = uploadedThumb;
    }
    // null = revenir à "devise du visiteur" (comportement par défaut) — voir
    // createVehicle pour le même principe et la même raison de validation.
    if (req.body.currency) {
      const activeRates = await getActiveRates();
      if (!activeRates.some((r) => r.code === req.body.currency)) {
        return res.status(400).json({ message: "Devise d'affichage invalide." });
      }
    }

    const safeUpdate = {};
    for (const key of EDITABLE) {
      if (req.body[key] !== undefined) safeUpdate[key] = req.body[key];
    }
    // Admin peut aussi modifier les champs réservés
    if (agitEnAdmin(req, "catalogue")) {
      for (const key of ADMIN_ONLY) {
        if (req.body[key] !== undefined) safeUpdate[key] = req.body[key];
      }
    }
    // Montants : aucun plafond à la modification non plus (voir createVehicle).
    //
    // Le montant exact saisi (pricePerDayEntered/priceForSaleEntered, voir
    // Vehicle.js) devient obsolète dès que le prix change SANS être fourni en
    // même temps — sinon l'affichage garderait l'ancien montant "exact",
    // désormais incohérent avec le nouveau prix (ex: modification du prix
    // depuis l'admin, qui n'envoie pas ce champ).
    if (safeUpdate.pricePerDay !== undefined && req.body.pricePerDayEntered === undefined) {
      safeUpdate.pricePerDayEntered = null;
    }
    if (safeUpdate.priceForSale !== undefined && req.body.priceForSaleEntered === undefined) {
      safeUpdate.priceForSaleEntered = null;
    }
    if (safeUpdate.pricePerMonth !== undefined && req.body.pricePerMonthEntered === undefined) {
      safeUpdate.pricePerMonthEntered = null;
    }
    if (safeUpdate.pricePerWeek !== undefined && req.body.pricePerWeekEntered === undefined) {
      safeUpdate.pricePerWeekEntered = null;
    }
    if (safeUpdate.caution !== undefined && req.body.cautionEntered === undefined) {
      safeUpdate.cautionEntered = null;
    }

    // Fiche location : mêmes contrôles qu'à la création (exigés seulement du
    // formulaire actuel). Les valeurs normalisées remplacent celles reçues.
    if ((req.body.type || vehicle.type) === "location") {
      const exiger = Number(req.body.ficheLocation) >= VERSION_FICHE_LOCATION;
      const { champs, erreurs } = normaliserFicheLocation(req.body, { exiger });
      if (erreurs.length) {
        return res.status(400).json({ code: "FICHE_LOCATION_INCOMPLETE", message: erreurs[0], erreurs });
      }
      Object.assign(safeUpdate, champs);
    }
    if ((req.body.type || vehicle.type) === "vente") {
      const exiger = Number(req.body.ficheVente) >= VERSION_FICHE_VENTE;
      const { champs, erreurs } = normaliserFicheVente(req.body, { exiger, etat: vehicle.etat });
      if (erreurs.length) {
        return res.status(400).json({ code: "FICHE_VENTE_INCOMPLETE", message: erreurs[0], erreurs });
      }
      Object.assign(safeUpdate, champs);
      const refusFinancement = controlerOffresFinancement(req.body, safeUpdate);
      if (refusFinancement) return res.status(400).json(refusFinancement);
    }

    // Rattacher/détacher l'annonce à une entreprise (voir createVehicle) — juste
    // une étiquette d'organisation, ne modifie jamais country/ville/adresse
    // (déjà éditables directement ci-dessus, source de vérité de l'annonce).
    if (req.body.businessId !== undefined) {
      if (req.body.businessId === null) {
        safeUpdate.business = null;
      } else {
        const business = await (mongoose.Types.ObjectId.isValid(req.body.businessId) ? PartnerBusiness.findOne({ _id: req.body.businessId, owner: vehicle.owner }).lean() : null);
        if (!business) return res.status(400).json({ message: "Entreprise introuvable." });
        safeUpdate.business = business._id;
      }
    }

    // Le score/erreurs/avertissements de validation sont TOUJOURS recalculés
    // après une édition, quel que soit l'auteur (partenaire OU admin) — purement
    // informationnel, n'affecte jamais à lui seul le statut/la disponibilité.
    // Bug réel corrigé (audit) : une édition ADMIN (ex: corriger le téléphone/
    // prix/ville manquants signalés par la Prévisualisation) ne recalculait
    // RIEN — validationErrors/Warnings restaient figés sur leur toute première
    // valeur pour toujours, affichant des erreurs "téléphone manquant" ou "prix
    // manquant" alors que l'admin venait justement de les renseigner, donnant
    // l'impression trompeuse que la modification n'avait pas été prise en
    // compte alors que les champs eux-mêmes étaient bien enregistrés.
    // ── Montants dans la devise de l'annonce (2026-12-03) ──────────────────
    // Devise du pays (après un éventuel changement de pays). Une annonce encore
    // dans une autre devise (USD d'avant la conversion, ou ancien pays) est
    // d'abord entièrement convertie, puis les montants reçus s'appliquent —
    // jamais un mélange de devises sur une même annonce.
    const deviseCible = await deviseDeLAnnonce({ country: safeUpdate.country !== undefined ? safeUpdate.country : vehicle.country });
    let prixNormalises = {}, conversion = null;
    try {
      prixNormalises = await normaliserSaisiePrix(req.body, deviseCible);
      conversion = vehicle.prixDevise && deviseDesPrix(vehicle) === deviseCible
        ? null
        : await conversionVersDevise(vehicle.toObject(), deviseCible);
    } catch (err) {
      if (err.code !== "TAUX_INDISPONIBLE") throw err;
      // Annonce encore en USD : ancien enregistrement conservé (lu comme tel).
      // Annonce déjà dans sa devise : refus plutôt qu'un montant mal converti.
      if (vehicle.prixDevise) return res.status(503).json({ code: err.code, message: `${err.message} Réessayez dans quelques minutes.` });
      prixNormalises = {}; conversion = null;
    }
    if (conversion) {
      for (const [cle, valeur] of Object.entries(conversion)) {
        const racine = cle.split(".")[0];
        if (racine in prixNormalises) continue; // le montant reçu prime
        if (cle !== racine && racine in safeUpdate) continue; // objet leasing/crédit reçu entier
        safeUpdate[cle] = valeur;
      }
    }
    Object.assign(safeUpdate, prixNormalises);
    if (conversion || Object.keys(prixNormalises).length || (vehicle.prixDevise && (safeUpdate.currency !== undefined || safeUpdate.priceEntryCurrency !== undefined))) {
      safeUpdate.prixDevise = deviseCible;
      safeUpdate.currency = deviseCible;
      safeUpdate.priceEntryCurrency = deviseCible;
    }

    // Contrôles de complétude (aucun seuil sur le montant) sur les montants ramenés au pivot.
    const validation = scoreAnnonce(await annonceEnUSD({ ...vehicle.toObject(), ...safeUpdate }).catch(() => ({ ...vehicle.toObject(), ...safeUpdate })));
    safeUpdate.validationScore    = validation.score;
    safeUpdate.validationErrors   = validation.errors;
    safeUpdate.validationWarnings = validation.warnings;

    // Changer le STATUT/la DISPONIBILITÉ reste en revanche strictement limité
    // au partenaire propriétaire, et SEULEMENT si l'annonce est encore dans le
    // cycle de modération (pending/approved/rejected). Bug réel corrigé
    // (audit) : sans ce garde, corriger la moindre coquille (kilométrage,
    // description...) sur une annonce déjà marquée "sold"/"draft"/"archived"
    // (via updateVehicleLifecycle) la faisait recalculer un statut "approved"
    // et repasser available:true — un véhicule DÉJÀ VENDU redevenait
    // réservable au catalogue public. Faire ressortir une annonce de
    // draft/archived reste exclusivement le rôle de updateVehicleLifecycle
    // ("Remettre en vente"), jamais d'une simple édition — et un admin ne doit
    // jamais approuver/rejeter silencieusement via une simple édition non plus,
    // ces actions ayant leurs propres boutons dédiés.
    const MODERATION_CYCLE = ["pending", "approved", "rejected"];
    if (isOwner && !agitEnAdmin(req, "catalogue")) {
      if (MODERATION_CYCLE.includes(vehicle.status)) {
        // Même règle qu'à la création (23/12/2026) : complète → en ligne. Sans
        // cela, corriger une annonce PUBLIÉE la renvoyait « en attente », sans
        // date, hors du catalogue jusqu'à une validation manuelle. Une annonce
        // rejetée ou bloquée par un administrateur repasse, elle, par lui.
        if (validation.preApprouvee && vehicle.status !== "rejected" && !vehicle.publicationBloqueeA) {
          validation.status = "approved";
          cacheClear();
        }
        safeUpdate.status    = validation.status;
        // Un partenaire peut mettre en pause (available:false) une annonce déjà
        // approuvée sans repasser par le cycle de modération — mais ne peut
        // jamais forcer available:true si la validation ne le permet pas.
        safeUpdate.available = validation.status === "approved" && req.body.available !== false;
        safeUpdate.rejectionReason = validation.status === "rejected"
          ? validation.errors.join(". ")
          : null;
      } else {
        // draft/sold/archived : ni status ni available ne doivent bouger ici,
        // quoi que le client ait pu envoyer (available est dans EDITABLE pour
        // le cas ci-dessus, mais n'a pas de sens hors cycle de modération).
        delete safeUpdate.available;
      }
    }
    // Édition admin : status jamais recalculé implicitement (voir plus haut) —
    // mais `available` reste un champ EDITABLE normal, l'admin garde son
    // action existante de mise en pause/réactivation manuelle d'une annonce.

    const updated = await Vehicle.findByIdAndUpdate(req.params.id, safeUpdate, { returnDocument: "after", runValidators: true });
    res.json({ vehicle: updated });
  } catch (err) {
    logger.error("updateVehicle:", err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Données invalides : " + err.message });
    }
    res.status(500).json({ message: "Erreur mise à jour." });
  }
};

// ── Conversion d'une annonce véhicule (location/vente) en annonce export ────
// Deux modèles Mongo distincts (Vehicle / ImportExportListing) — impossible de
// simplement changer un champ `type`. On crée une nouvelle ImportExportListing
// à partir des données du véhicule (soumise à modération comme toute annonce
// export) et on archive le véhicule d'origine (jamais supprimé : conserve
// l'historique des réservations déjà passées dessus).
const VEHICLE_FUEL_TO_IE = { Essence: "essence", Diesel: "diesel", Hybride: "hybride", "Électrique": "electrique", GPL: "gpl" };
const VEHICLE_TRANS_TO_IE = { Automatique: "automatique", Manuelle: "manuelle" };
const VEHICLE_ETAT_TO_IE = { "Neuf": "neuf", "Comme neuf": "occasion", "Bon état": "occasion", "À réparer": "occasion" };

export const convertVehicleToExport = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isAdmin = agitEnAdmin(req, "catalogue");
    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!isAdmin && !isOwner) return res.status(403).json({ message: "Accès refusé." });

    // Mêmes garde-fous que la création directe d'une annonce export (voir
    // importExportController.createListing) — cette conversion est une autre
    // porte d'entrée vers le même système, elle ne doit pas le contourner.
    const ownerUser = isOwner ? req.user : await User.findById(vehicle.owner);
    // Même règle de publication que partout ailleurs (2026-12-11) : l'Offre
    // Partenaire est facultative, l'export n'en dépend plus.
    const refusPublication = refusDePublication(ownerUser, "publier une annonce d'export");
    if (refusPublication) return res.status(403).json(refusPublication);
    // Secteur Import / Export du propriétaire, et son quota — la conversion
    // crée une annonce export comme le ferait createListing.
    const refusSecteur = refusDePerimetre(ownerUser, "exportateur", "publier une annonce d'export");
    if (refusSecteur) return res.status(403).json(refusSecteur);
    const refusQuota = await refusDeQuota(ownerUser, "exportateur");
    if (refusQuota) return res.status(403).json(refusQuota);
    const suspendedVerif = await PartnerVerification.findOne({
      userId: ownerUser._id,
      status: { $in: ["suspendu", "rejete"] },
    }).select("status").lean();
    if (suspendedVerif) {
      return res.status(403).json({
        code: "PARTNER_SUSPENDED",
        message: "Dossier partenaire suspendu ou rejeté — impossible de publier une annonce export.",
      });
    }

    const { price, currency, availableIn, sourceCity, incoterm } = req.body;
    if (!price || Number(price) <= 0) {
      return res.status(400).json({ message: "Un prix d'export est requis." });
    }
    if (!Array.isArray(availableIn) || availableIn.length === 0) {
      return res.status(400).json({ message: "Indiquez au moins un pays de destination (livraison disponible vers)." });
    }
    if (incoterm && !isIncotermCompatible(incoterm, null)) {
      return res.status(400).json({ message: "Incoterm invalide." });
    }

    const importerProfile = await ensureImporterProfile(ownerUser);
    if (!importerProfile) return res.status(403).json(PROFIL_EXPORT_BLOQUE);
    const listing = await ImportExportListing.create({
      partner: vehicle.owner,
      importerProfile: importerProfile._id,
      convertedFromVehicle: vehicle._id,
      title: vehicle.title,
      make: vehicle.marque, model: vehicle.modele, year: vehicle.annee || new Date().getFullYear(),
      mileage: vehicle.kilometrage || 0,
      fuelType: VEHICLE_FUEL_TO_IE[vehicle.carburant] || "autre",
      transmission: VEHICLE_TRANS_TO_IE[vehicle.transmission] || "automatique",
      bodyType: vehicle.vehicleType || "",
      color: vehicle.couleur || "",
      condition: VEHICLE_ETAT_TO_IE[vehicle.etat] || "occasion",
      description: vehicle.description || "",
      sourceCountry: COUNTRY_CODE_TO_NAME[vehicle.country] || vehicle.ville || vehicle.country || "Côte d'Ivoire",
      sourceCity: sourceCity || vehicle.ville || "",
      availableIn,
      price: Number(price),
      currency: currency || "XOF",
      photos: vehicle.images || [],
      mainPhoto: vehicle.thumbnail || vehicle.images?.[0] || null,
      incoterm: incoterm || null,
      status: "pending",
    });

    vehicle.status = "archived";
    vehicle.available = false;
    vehicle.statusHistory.push({ status: "archived", changedBy: req.user._id });
    await vehicle.save();

    res.json({ listing, vehicle });
  } catch (err) {
    logger.error("convertVehicleToExport:", err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Données invalides : " + err.message });
    }
    res.status(500).json({ message: "Erreur lors de la conversion." });
  }
};

// ── Promotions partenaire (paliers configurables) ─────────────────────────────
// Endpoint dédié, séparé de updateVehicle : une promotion ne doit jamais
// déclencher une re-validation/re-modération de l'annonce. Remplace l'annonce
// entière des règles à chaque appel (le partenaire soumet la liste complète
// depuis le formulaire), comme le faisait l'ancien champ `promotion` unique.
const MAX_PROMOTION_RULES = 20;

export const updatePromotion = async (req, res) => {
  try {
    let vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const rawRules = Array.isArray(req.body.rules) ? req.body.rules : [];
    if (rawRules.length > MAX_PROMOTION_RULES) {
      return res.status(400).json({ message: `Maximum ${MAX_PROMOTION_RULES} règles de promotion par véhicule.` });
    }

    // Remise à montant fixe : dans la devise de l'annonce (2026-12-03). Le
    // montant reçu est lu dans la devise que le formulaire a affichée
    // (body.prixDevise, à défaut celle où l'annonce est enregistrée) — une
    // annonce encore en USD est d'abord convertie entièrement.
    let deviseCible = await deviseDeLAnnonce(vehicle);
    let facteurFixe;
    try {
      facteurFixe = await facteurEntre(req.body.prixDevise || deviseDesPrix(vehicle), deviseCible);
      if (!vehicle.prixDevise || deviseDesPrix(vehicle) !== deviseCible) {
        const conversion = await conversionVersDevise(vehicle.toObject(), deviseCible);
        if (conversion) {
          for (const [cle, valeur] of Object.entries(conversion)) if (cle !== "promotions") vehicle.set(cle, valeur);
        }
      }
    } catch (err) {
      if (err.code !== "TAUX_INDISPONIBLE") throw err;
      if (vehicle.prixDevise) return res.status(503).json({ code: err.code, message: `${err.message} Réessayez dans quelques minutes.` });
      // Annonce encore en USD, sans taux : remises gardées telles quelles.
      vehicle = await Vehicle.findById(vehicle._id);
      deviseCible = "USD"; facteurFixe = 1;
    }

    const rules = [];
    for (const [i, r] of rawRules.entries()) {
      const type = r?.type === "fixed" ? "fixed" : r?.type === "percent" ? "percent" : null;
      if (!type) {
        return res.status(400).json({ message: `Règle ${i + 1} : type invalide (pourcentage ou montant fixe).` });
      }
      const value = Number(r.value);
      if (!Number.isFinite(value) || value <= 0 || (type === "percent" && value > 90)) {
        return res.status(400).json({
          message: type === "percent"
            ? `Règle ${i + 1} : le pourcentage de remise doit être compris entre 1 et 90.`
            : `Règle ${i + 1} : le montant fixe de remise doit être positif.`,
        });
      }
      const minDays = Math.max(1, Math.round(Number(r.minDays) || 1));
      const startDate = r.startDate || null;
      const endDate   = r.endDate   || null;
      if (startDate && endDate && new Date(endDate) <= new Date(startDate)) {
        return res.status(400).json({ message: `Règle ${i + 1} : la date de fin doit être postérieure à la date de début.` });
      }
      rules.push({
        type,
        value: type === "fixed" ? arrondirLocal(value * facteurFixe, deviseCible) : value,
        minDays,
        label:     (r.label || "").slice(0, 60),
        active:    r.active !== false,
        startDate,
        endDate,
      });
    }

    vehicle.promotions = rules;
    await vehicle.save();

    res.json({ vehicle });
  } catch (err) {
    logger.error("updatePromotion:", err);
    res.status(500).json({ message: "Erreur mise à jour de la promotion." });
  }
};

// ── Tarification saisonnière (Vehicle.seasonalRates) ──────────────────────────
// Endpoint dédié, même principe que updatePromotion ci-dessus : remplace
// l'ensemble des règles à chaque appel, jamais mêlé à updateVehicle (une
// règle saisonnière ne doit jamais déclencher une re-modération de l'annonce).
// Accessible au propriétaire ET à l'admin (demande explicite : le partenaire
// doit pouvoir ajuster ses propres saisons, mais l'admin doit pouvoir
// intervenir aussi — ex. correction en masse pour plusieurs partenaires).
const MAX_SEASONAL_RULES = 12;

export const updateSeasonalRates = async (req, res) => {
  try {
    let vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const rawRules = Array.isArray(req.body.rules) ? req.body.rules : [];
    if (rawRules.length > MAX_SEASONAL_RULES) {
      return res.status(400).json({ message: `Maximum ${MAX_SEASONAL_RULES} périodes saisonnières par véhicule.` });
    }

    // Montants dans la devise de l'annonce (2026-12-03) : une annonce encore
    // en USD est d'abord convertie entièrement ; chaque tarif reçu est ramené
    // à cette devise (le montant tapé fait foi, un montant seul est lu dans
    // body.prixDevise, à défaut en USD — ancien format).
    let deviseCible = await deviseDeLAnnonce(vehicle);
    let facteurBrut;
    const facteursSaisie = {};
    try {
      if (!vehicle.prixDevise || deviseDesPrix(vehicle) !== deviseCible) {
        const conversion = await conversionVersDevise(vehicle.toObject(), deviseCible);
        if (conversion) {
          for (const [cle, valeur] of Object.entries(conversion)) if (cle !== "seasonalRates") vehicle.set(cle, valeur);
        }
      }
      facteurBrut = await facteurEntre(req.body.prixDevise || "USD", deviseCible);
      for (const r of rawRules) {
        const d = r?.priceEntryCurrency ? String(r.priceEntryCurrency).toUpperCase() : null;
        if (d && !(d in facteursSaisie)) facteursSaisie[d] = await facteurEntre(d, deviseCible);
      }
    } catch (err) {
      if (err.code !== "TAUX_INDISPONIBLE") throw err;
      if (vehicle.prixDevise) return res.status(503).json({ code: err.code, message: `${err.message} Réessayez dans quelques minutes.` });
      // Annonce encore en USD, sans taux : tarifs reçus gardés en USD (ancien format).
      vehicle = await Vehicle.findById(vehicle._id);
      deviseCible = "USD"; facteurBrut = 1;
      for (const r of rawRules) if (r?.priceEntryCurrency) facteursSaisie[String(r.priceEntryCurrency).toUpperCase()] = null;
    }

    const rules = [];
    for (const [i, r] of rawRules.entries()) {
      const startMonth = Math.round(Number(r.startMonth));
      const startDay   = Math.round(Number(r.startDay));
      const endMonth   = Math.round(Number(r.endMonth));
      const endDay     = Math.round(Number(r.endDay));
      for (const [label, m, d] of [["début", startMonth, startDay], ["fin", endMonth, endDay]]) {
        if (!Number.isFinite(m) || m < 1 || m > 12 || !Number.isFinite(d) || d < 1 || d > 31) {
          return res.status(400).json({ message: `Période ${i + 1} : date de ${label} invalide.` });
        }
      }
      const dSaisie = r.priceEntryCurrency ? String(r.priceEntryCurrency).toUpperCase() : null;
      const tape = r.pricePerDayEntered != null && r.pricePerDayEntered !== "" ? Number(r.pricePerDayEntered) : null;
      const pricePerDay = dSaisie && Number.isFinite(tape) && tape > 0 && facteursSaisie[dSaisie] != null
        ? arrondirLocal(tape * facteursSaisie[dSaisie], deviseCible)
        : arrondirLocal(Number(r.pricePerDay) * facteurBrut, deviseCible);
      if (!Number.isFinite(pricePerDay) || pricePerDay <= 0) {
        return res.status(400).json({ message: `Période ${i + 1} : prix/jour invalide.` });
      }
      rules.push({
        label: (r.label || "").slice(0, 60),
        startMonth, startDay, endMonth, endDay,
        pricePerDay,
        pricePerDayEntered: deviseCible === "USD" ? (Number.isFinite(tape) ? tape : null) : pricePerDay,
        priceEntryCurrency: deviseCible === "USD" ? (dSaisie || null) : deviseCible,
        active: r.active !== false,
      });
    }

    vehicle.seasonalRates = rules;
    await vehicle.save();

    res.json({ vehicle });
  } catch (err) {
    logger.error("updateSeasonalRates:", err);
    res.status(500).json({ message: "Erreur mise à jour de la tarification saisonnière." });
  }
};

// ── Journal d'entretien/incident/dommage ──────────────────────────────────────
// Aucune trace n'existait jusqu'ici de l'entretien d'un véhicule ni des
// dommages constatés au retour d'une location (Vehicle n'a qu'un simple
// kilometrage) — bug/manque réel trouvé en audit.
export const addMaintenanceLog = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const { type, date, kilometrage, description, cost, photos, bookingId } = req.body;
    if (!["entretien", "incident", "dommage"].includes(type)) {
      return res.status(400).json({ message: "Type invalide (entretien, incident ou dommage)." });
    }
    if (!String(description || "").trim()) {
      return res.status(400).json({ message: "Une description est requise." });
    }

    const log = await VehicleMaintenanceLog.create({
      vehicle:     vehicle._id,
      owner:       vehicle.owner,
      type,
      date:        date || new Date(),
      kilometrage: Number.isFinite(Number(kilometrage)) ? Number(kilometrage) : null,
      description: String(description).trim(),
      cost:        Number(cost) || 0,
      photos:      Array.isArray(photos) ? photos.slice(0, 8) : [],
      booking:     mongoose.Types.ObjectId.isValid(bookingId) ? bookingId : null,
      createdBy:   req.user._id,
    });

    res.status(201).json({ log });
  } catch (err) {
    logger.error("addMaintenanceLog:", err);
    res.status(500).json({ message: "Erreur lors de l'ajout au journal." });
  }
};

export const getMaintenanceLogs = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id).select("owner");
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const logs = await VehicleMaintenanceLog.find({ vehicle: vehicle._id }).sort({ date: -1 });
    res.json({ logs });
  } catch (err) {
    logger.error("getMaintenanceLogs:", err);
    res.status(500).json({ message: "Erreur récupération du journal." });
  }
};

export const deleteMaintenanceLog = async (req, res) => {
  try {
    const log = await VehicleMaintenanceLog.findById(req.params.logId);
    if (!log) return res.status(404).json({ message: "Entrée introuvable." });

    const isOwner = log.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    await log.deleteOne();
    res.json({ message: "Entrée supprimée." });
  } catch (err) {
    logger.error("deleteMaintenanceLog:", err);
    res.status(500).json({ message: "Erreur suppression." });
  }
};

// ── Supprimer une annonce (propriétaire ou admin) ─────────────────────────────
export const deleteVehicle = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    await vehicle.deleteOne();
    // Journal d'audit global — uniquement quand un admin supprime l'annonce d'un
    // autre utilisateur (suppression par le propriétaire lui-même = action normale)
    if (agitEnAdmin(req, "catalogue") && !isOwner) {
      await logAction(req, "vehicle.admin_delete", "Vehicle", req.params.id, {
        before: { title: vehicle.title, owner: vehicle.owner },
      });
    }
    res.json({ message: "Annonce supprimée." });
  } catch (err) {
    logger.error("deleteVehicle:", err);
    res.status(500).json({ message: "Erreur suppression." });
  }
};

// ── Supprimer plusieurs annonces à la fois (sélection multiple) ──────────────
// Un partenaire ne peut supprimer QUE ses propres annonces, même s'il envoie
// des IDs d'autres partenaires (filtre `owner` silencieusement les IDs hors
// périmètre plutôt que de renvoyer une erreur — le compte réellement supprimé
// dans la réponse reste toujours exact et sûr). L'admin peut tout supprimer.
const MAX_BULK_DELETE = 100;
export const bulkDeleteVehicles = async (req, res) => {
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

    const toDelete = await Vehicle.find(filter).select("_id title owner").lean();
    if (toDelete.length === 0) {
      return res.status(404).json({ message: "Aucune annonce trouvée ou accès refusé." });
    }

    const deletedIds = toDelete.map((v) => v._id.toString());
    await Vehicle.deleteMany({ _id: { $in: deletedIds } });

    if (agitEnAdmin(req, "catalogue")) {
      await logAction(req, "vehicle.admin_bulk_delete", "Vehicle", null, {
        before: { count: deletedIds.length, ids: deletedIds, titles: toDelete.map((v) => v.title) },
      });
    }

    res.json({ message: `${deletedIds.length} annonce(s) supprimée(s).`, deletedCount: deletedIds.length, deletedIds });
  } catch (err) {
    logger.error("bulkDeleteVehicles:", err);
    res.status(500).json({ message: "Erreur suppression multiple." });
  }
};

// ── Actions en masse sur une sélection de véhicules : ajustement de prix
// (pourcentage) et/ou pause/reprise manuelle de disponibilité ────────────────
// Jusqu'ici la sélection multiple (voir bulkDeleteVehicles) ne permettait QUE
// la suppression — aucun moyen de mettre plusieurs véhicules en promo/pause/
// ajustement tarifaire d'un coup. Même filtrage silencieux par `owner` que
// bulkDeleteVehicles : un partenaire ne peut agir que sur ses propres annonces.
export const bulkUpdateVehicles = async (req, res) => {
  try {
    const { ids, priceAdjustPercent, manuallyPaused } = req.body;
    // Conditions de location en lot (audit commercial du 2026-12-06, 1.2) :
    // un loueur renseigne en une fois la caution, la réservation instantanée
    // ou la durée minimale de toute sa flotte. Montants libres (décision du
    // partenaire) ; ne s'appliquent qu'aux annonces de LOCATION.
    const { caution, cautionDevise, instantBook, dureeMinLocation } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Liste d'identifiants requise." });
    }
    if (ids.length > MAX_BULK_DELETE) {
      return res.status(400).json({ message: `Maximum ${MAX_BULK_DELETE} annonces à la fois.` });
    }
    if ([priceAdjustPercent, manuallyPaused, caution, instantBook, dureeMinLocation].every((x) => x === undefined)) {
      return res.status(400).json({ message: "Aucune action fournie." });
    }
    const montantCaution = caution !== undefined ? Number(caution) : null;
    if (montantCaution !== null && (!Number.isFinite(montantCaution) || montantCaution < 0)) {
      return res.status(400).json({ message: "Montant de caution invalide." });
    }
    // La caution est saisie dans une devise : elle ne s'applique qu'aux
    // annonces tenues dans cette même devise (aucune conversion).
    const deviseCaution = montantCaution !== null ? String(cautionDevise || "").toUpperCase() : null;
    if (montantCaution !== null && !/^[A-Z]{3}$/.test(deviseCaution)) {
      return res.status(400).json({ message: "Devise de la caution requise." });
    }
    const dureeMin = dureeMinLocation !== undefined ? Number(dureeMinLocation) : null;
    if (dureeMin !== null && (!Number.isInteger(dureeMin) || dureeMin < 1 || dureeMin > 365)) {
      return res.status(400).json({ message: "Durée minimale invalide (1 à 365 jours)." });
    }
    const conditionsLocation = montantCaution !== null || instantBook !== undefined || dureeMin !== null;
    const pct = priceAdjustPercent !== undefined ? Number(priceAdjustPercent) : null;
    if (pct !== null && (!Number.isFinite(pct) || pct <= -100 || pct > 500)) {
      return res.status(400).json({ message: "Pourcentage d'ajustement invalide." });
    }

    const validIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
    const filter = { _id: { $in: validIds } };
    if (!agitEnAdmin(req, "catalogue")) filter.owner = req.user._id;

    const vehicles = await Vehicle.find(filter).select("_id type pricePerDay priceForSale prixDevise caution instantBook dureeMinLocation");
    if (vehicles.length === 0) {
      return res.status(404).json({ message: "Aucune annonce trouvée ou accès refusé." });
    }

    const ignorees = { vente: 0, autreDevise: 0 };
    let modifiees = 0;
    for (const vehicle of vehicles) {
      const location = vehicle.type === "location";
      if (conditionsLocation && !location) ignorees.vente += 1;
      if (location) {
        if (montantCaution !== null) {
          if (deviseDesPrix(vehicle) === deviseCaution) vehicle.caution = montantCaution;
          else ignorees.autreDevise += 1;
        }
        if (instantBook !== undefined) vehicle.instantBook = !!instantBook;
        if (dureeMin !== null) vehicle.dureeMinLocation = dureeMin;
      }
      if (vehicle.isModified()) modifiees += 1;
      if (pct !== null) {
        const factor = 1 + pct / 100;
        // Le montant exact saisi par le partenaire (pricePerDayEntered, voir
        // Vehicle.js) devient obsolète dès qu'un ajustement automatique change
        // le prix réel — sans ce nettoyage, l'affichage continuerait de
        // montrer l'ancien montant "exact" (plus rond mais désormais faux)
        // au lieu du nouveau prix ajusté.
        // Arrondi dans la devise de l'annonce (dirham, franc CFA, centime
        // d'euro — 2026-12-03) ; le montant saisi suit le nouveau prix.
        const devise = deviseDesPrix(vehicle);
        const ajuste = (m) => Math.max(1, devise === "USD" ? Math.round(m * factor) : arrondirLocal(m * factor, devise));
        if (vehicle.pricePerDay)  { vehicle.pricePerDay  = ajuste(vehicle.pricePerDay);  vehicle.pricePerDayEntered  = vehicle.prixDevise ? vehicle.pricePerDay : null; }
        if (vehicle.priceForSale) { vehicle.priceForSale = ajuste(vehicle.priceForSale); vehicle.priceForSaleEntered = vehicle.prixDevise ? vehicle.priceForSale : null; }
      }
      if (manuallyPaused !== undefined) vehicle.manuallyPaused = !!manuallyPaused;
      await vehicle.save();
      if (manuallyPaused !== undefined) await syncVehicleAvailability(vehicle._id);
    }

    if (!conditionsLocation) {
      return res.json({ message: `${vehicles.length} annonce(s) mise(s) à jour.`, updatedCount: vehicles.length });
    }
    const details = [
      ignorees.vente && `${ignorees.vente} annonce(s) de vente non concernée(s)`,
      ignorees.autreDevise && `caution non appliquée à ${ignorees.autreDevise} annonce(s) tenue(s) dans une autre devise`,
    ].filter(Boolean);
    res.json({
      message: `${modifiees} annonce(s) mise(s) à jour.${details.length ? ` ${details.join(" ; ")}.` : ""}`,
      updatedCount: modifiees,
      ignorees,
    });
  } catch (err) {
    logger.error("bulkUpdateVehicles:", err);
    res.status(500).json({ message: "Erreur mise à jour multiple." });
  }
};

// ── Transférer une annonce vers un autre compte/entreprise/ville/pays
// (admin uniquement) ─────────────────────────────────────────────────────────
// Un partenaire peut déjà déplacer ses propres annonces entre SES entreprises/
// villes/pays via updateVehicle (businessId/ville/adresse/country, tous déjà
// dans EDITABLE) — ce qui manquait était la capacité admin de réassigner une
// annonce à un AUTRE compte propriétaire (owner), jamais modifiable jusqu'ici,
// utile pour corriger une annonce mal rattachée à la création ou transférer un
// portefeuille entre partenaires.
export const transferVehicle = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const { ownerId, businessId, country, ville, adresse } = req.body;
    const before = { owner: vehicle.owner, business: vehicle.business, country: vehicle.country, ville: vehicle.ville, adresse: vehicle.adresse };
    const update = {};

    let resolvedOwnerId = vehicle.owner;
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
    if (adresse !== undefined) update.adresse = adresse || undefined;

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ message: "Aucun changement fourni (ownerId, businessId, country, ville ou adresse)." });
    }

    const updated = await Vehicle.findByIdAndUpdate(req.params.id, update, { returnDocument: "after", runValidators: true });
    await logAction(req, "vehicle.admin_transfer", "Vehicle", req.params.id, { before, after: update });

    res.json({ vehicle: updated });
  } catch (err) {
    logger.error("transferVehicle:", err);
    res.status(500).json({ message: "Erreur lors du transfert." });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// CHIFFRES PUBLICS — GET /api/vehicles/public-stats
// ══════════════════════════════════════════════════════════════════════════════
// La page d'accueil, la page « Pourquoi VIT AUTO » et l'appel à l'action final
// annonçaient « 3 500+ véhicules », « 20+ pays », « 50 000+ utilisateurs
// satisfaits sur 5 continents » et « 4,9/5 sur 2 400+ avis vérifiés » — tous
// écrits en dur. Les chiffres réels au moment de ce constat : 138 véhicules
// publiés, 3 pays, 29 comptes, 0 avis. Un écart d'un à trois ordres de
// grandeur, sur des allégations commerciales chiffrées.
//
// Le risque n'est pas seulement réglementaire (« avis vérifiés » est une
// mention encadrée) : un partenaire ou un investisseur qui recoupe une seule de
// ces valeurs cesse de croire toutes les autres, y compris les vraies.
//
// Ces compteurs disent donc la vérité, et grandissent d'eux-mêmes. Cache court
// en mémoire : ces valeurs bougent lentement et la page d'accueil est la plus
// sollicitée du site.
let statsCache = { at: 0, data: null };

// Vide le cache des statistiques publiques. Il vit dans le processus, pas dans
// la base : sans purge, deux tests successifs lisent la réponse mémorisée du
// premier alors que la base, elle, est bien réinitialisée entre chaque.
export function resetPublicStatsCache() {
  statsCache = { at: 0, data: null };
}
const PUBLIC_STATS_TTL_MS = 5 * 60 * 1000;

export const getPublicStats = async (req, res) => {
  try {
    if (statsCache.data && Date.now() - statsCache.at < PUBLIC_STATS_TTL_MS) {
      return res.json(statsCache.data);
    }

    // Le compteur ne portait que sur Vehicle et ignorait les annonces
    // Import/Export : il annonçait 137 véhicules quand la plateforme en
    // proposait 348. « Tous pays confondus » veut dire tout le catalogue.
    //
    // `available` est désormais exigé, pas seulement `approved` : le libellé
    // affiché est « Véhicules disponibles ». Sans ce filtre, un véhicule
    // réservé ou mis en pause par son partenaire resterait compté comme
    // disponible dès la première réservation.
    // Ni les comptes de test ni les démonstrations ne comptent dans les chiffres publics.
    const horsTestOwner = { ...((await clauseHorsComptesDeTest("owner")) || {}), demo: { $ne: true } };
    const [vehicles, ieListings, paysVehicules, paysIE, notes, paysChauffeurs, paysActivites, paysPieces] = await Promise.all([
      Vehicle.countDocuments({ status: "approved", available: true, ...horsTestOwner }),
      ImportExportListing.countDocuments({ status: "approved" }),
      Vehicle.distinct("country", { status: "approved", available: true, ...horsTestOwner }),
      ImportExportListing.distinct("sourceCountry", { status: "approved" }),
      Review.aggregate([
        { $match: { visible: true, targetType: { $in: ["vehicle", "driver", "partner"] } } },
        { $group: { _id: null, moyenne: { $avg: "$note" }, total: { $sum: 1 } } },
      ]),
      Driver.distinct("country", { status: "approved", ...horsTestOwner }),
      Activity.distinct("country", { status: "approved", available: true, ...horsTestOwner }),
      SparePart.distinct("country", { status: "approved", available: true, ...horsTestOwner }),
    ]);

    // Les deux collections ne stockent pas le pays de la même façon : Vehicle
    // en code ISO ("MA"), ImportExportListing en nom libre ("Maroc"). Les
    // additionner tels quels compterait deux fois le même pays — on ramène donc
    // tout au code avant de dédupliquer. Un nom hors table reste compté sous sa
    // propre forme : mieux vaut un pays de plus qu'un pays oublié.
    const nomVersCode = Object.fromEntries(
      Object.entries(COUNTRY_CODE_TO_NAME).map(([code, nom]) => [nom.toLowerCase(), code])
    );
    const pays = new Set([
      ...paysVehicules.filter(Boolean).map((c) => String(c).toUpperCase()),
      ...paysIE.filter(Boolean).map((n) => nomVersCode[String(n).toLowerCase()] || String(n).toUpperCase()),
    ]);

    const agg = notes[0] || null;
    const data = {
      // Total réellement proposé sur la plateforme, catalogue classique ET
      // import/export réunis. `vehicles`/`ieListings` restent exposés à part
      // pour que l'interface puisse détailler si elle le souhaite.
      vehicles: vehicles + ieListings,
      catalogueVehicles: vehicles,
      ieListings,
      countries: pays.size,
      // Pays où au moins une offre locale est publiée (véhicule, chauffeur,
      // activité, pièce ; l'Import/Export, international par nature, n'en fait
      // pas partie). Un visiteur d'un autre pays voit la vue internationale,
      // Maroc en tête, au lieu d'un catalogue vide (exploitant, 2026-11-29).
      paysCouverts: [...new Set([...paysVehicules, ...paysChauffeurs, ...paysActivites, ...paysPieces]
        .filter(Boolean).map((c) => String(c).toUpperCase()))].sort(),
      // `null` tant qu'il n'y a pas d'avis : l'interface masque alors la
      // statistique au lieu d'afficher un 0/5 ou une moyenne sur deux avis.
      rating:      agg?.total ? Math.round(agg.moyenne * 10) / 10 : null,
      reviewCount: agg?.total || 0,
    };

    statsCache = { at: Date.now(), data };
    res.json(data);
  } catch (err) {
    logger.error("getPublicStats:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// CONDITIONS DE LOCATION DU PARTENAIRE — GET /api/vehicles/:id/rental-conditions
// ══════════════════════════════════════════════════════════════════════════════
// Les conditions particulières du partenaire (exigences de documents, âge
// minimum, ancienneté de permis, texte libre) ne quittaient JAMAIS le serveur :
// elles n'alimentaient que le moteur d'éligibilité, au moment de valider une
// réservation. Le client remplissait donc tout son parcours pour se voir
// éventuellement refuser à la dernière étape, sans avoir jamais pu lire les
// conditions qu'on lui opposait.
//
// Cette route les expose AVANT la réservation, avec les options réellement
// proposées par ce partenaire et à son tarif (voir services/rentalOptions.js).
// Publique : ces conditions s'adressent à un visiteur qui hésite encore, pas
// seulement à un client déjà inscrit. Rien d'identifiant n'y transite — ni
// coordonnées, ni identité du partenaire, conformément à la politique du projet
// (aucun contact direct partenaire exposé).
export const getVehicleRentalConditions = async (req, res) => {
  try {
    const { id } = req.params;
    const vehicle = await Vehicle.findById(id)
      .select("business owner country dureeMinLocation permisRequis ageMin fuelPolicy cancellationPolicy prixDevise kmIllimite kmParJour prixKmSup insuranceIncluded franchise permisAnneesMin livraisonActive livraisonForfait livraisonRayonVilleKm livraisonPrixKm livraisonRayonMaxKm")
      .lean();
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });
    // Modalités de paiement et politique d'annulation choisies par le
    // partenaire (lot 2, 2026-11-28) : présentées AVANT la confirmation.
    const modalites = textesEtDetails(await apercuModalitesLignes({ type: "location", annonce: vehicle, ownerId: vehicle.owner }).catch(() => null));

    const business = vehicle.business
      ? await PartnerBusiness.findById(vehicle.business).select("rentalPolicy").lean()
      : null;
    const policy = business?.rentalPolicy || null;

    // Prix des options dans la devise du pays de l'annonce (lot 3b-2).
    const options = await resolveRentalOptions(policy, vehicle.country || "MA");
    // Fiche location (2026-12-12), carburant et âge affichés à part.
    const lignesBAS = lignesConditionsLocation({ ...vehicle, fuelPolicy: null, ageMin: null }, vehicle.prixDevise ? symboleDevise(vehicle.prixDevise) : "");

    res.json({
      // Seules les options réellement proposées sont renvoyées : le parcours
      // ne doit pas afficher une case que la réservation refusera ensuite.
      options: options.filter((o) => o.offered).map(({ id: optId, label, pricePerDay, unit, devise }) => ({
        id: optId, label, pricePerDay, unit, devise,
      })),
      conditions: {
        minimumAge:                   policy?.minimumAge ?? vehicle.ageMin ?? null,
        minimumLicenseYears:          policy?.minimumLicenseYears ?? vehicle.permisAnneesMin ?? null,
        identityDocumentRequired:     policy?.identityDocumentRequired ?? null,
        drivingLicenseRequired:       policy?.drivingLicenseRequired ?? null,
        internationalLicenseRequired: policy?.internationalLicenseRequired ?? null,
        depositRequired:              policy?.depositRequired ?? null,
        maxDeliveryRadiusKm:          policy?.maxDeliveryRadiusKm ?? null,
        additionalRequirements:       policy?.additionalRequirements || null,
        minimumRentalDays:            vehicle.dureeMinLocation || null,
        // Conditions propres à l'ANNONCE (et non à l'entité partenaire). Elles
        // n'étaient affichées que sur la fiche du véhicule — or les CGV
        // (article 6) affirment qu'elles sont « affichées à l'étape de
        // réservation ». Un client arrivant par « Réserver à nouveau » ou par
        // le panier ne les voyait donc jamais, tout en y étant lié.
        // Code de la fiche actuelle → libellé lisible ; ancien texte libre tel quel.
        fuelPolicy:                   POLITIQUES_CARBURANT[vehicle.fuelPolicy] || vehicle.fuelPolicy || null,
        cancellationPolicy:           vehicle.cancellationPolicy || null,
        // Fiche location complète (2026-12-12) : kilométrage, assurance, livraison…
        bonASavoir:                   textes(lignesBAS),
        bonASavoirDetail:             details(lignesBAS),
        livraisonActive:              vehicle.livraisonActive ?? null,
        modalitesPaiement: modalites?.textes ?? null,
        modalitesPaiementDetail: modalites?.detail ?? null,
      },
    });
  } catch (err) {
    logger.error("getVehicleRentalConditions:", err);
    res.status(500).json({ message: "Erreur lors du chargement des conditions." });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// DISPONIBILITÉ AUTOMATIQUE — Vérifie si un véhicule est occupé aujourd'hui
// Appelée par GET /api/vehicles/:id/availability
// ══════════════════════════════════════════════════════════════════════════════
export const getVehicleAvailability = async (req, res) => {
  try {
    const { id } = req.params;
    const { startDate, endDate } = req.query;

    const vehicle = await Vehicle.findById(id).select("title type available owner manuallyPaused status");
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeStatuses = [
      "pending", "confirmed", "preparing", "ready", "in_progress",
      "client_arrived", "transaction_concluded", "waiting_client_validation",
    ];

    // Vérifier s'il y a un conflit sur la plage demandée (ou aujourd'hui si pas de dates)
    const start = startDate ? new Date(startDate) : today;
    const end   = endDate   ? new Date(endDate)   : new Date(today.getTime() + 86400000);

    const conflict = await Booking.findOne({
      vehicle: id,
      status:  { $in: activeStatuses },
      "location.startDate": { $lt: end },
      "location.endDate":   { $gt: start },
    }).select("reference status location.startDate location.endDate -_id");

    const isOccupied = !!conflict;
    // Une pause manuelle (voir bulkUpdateVehicles) prime toujours sur le calcul
    // par occupation — sans quoi cette synchro repasserait silencieusement le
    // véhicule "disponible" dès qu'aucune réservation active ne le couvre.
    const shouldBeAvailable = !vehicle.manuallyPaused && !isOccupied;

    // Synchroniser le champ available si nécessaire. Route PUBLIQUE et non
    // authentifiée : elle ne doit jamais repasser "disponible" une annonce
    // non approuvée (dépubliée par un refus KYC / une suspension partenaire —
    // voir unpublishPartnerListings), sinon un simple appel suffisait à
    // remettre en location le parc d'un partenaire suspendu.
    if (vehicle.type === "location" && vehicle.status === "approved" && vehicle.available !== shouldBeAvailable) {
      await Vehicle.findByIdAndUpdate(id, { available: shouldBeAvailable });
    }

    res.json({
      vehicleId:   id,
      available:   shouldBeAvailable,
      isOccupied,
      conflict:    conflict ? {
        reference:  conflict.reference,
        status:     conflict.status,
        startDate:  conflict.location?.startDate,
        endDate:    conflict.location?.endDate,
      } : null,
      checkedRange: { start, end },
    });
  } catch (err) {
    logger.error("getVehicleAvailability:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// SYNCHRONISATION GLOBALE — Met à jour la disponibilité de tous les véhicules
// Appelée par POST /api/vehicles/sync-availability (admin)
// ══════════════════════════════════════════════════════════════════════════════
export const syncAllAvailability = async (req, res) => {
  try {
    // Même calcul que le planificateur horaire (services/disponibiliteVehicules.js).
    const r = await synchroniserDisponibilites();
    res.json({ message: `Synchronisation terminée : ${r.updated} véhicule(s) mis à jour.`, ...r });
  } catch (err) {
    logger.error("syncAllAvailability:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Rattrapage des vignettes manquantes (admin) ───────────────────────────────
// Les véhicules publiés avant l'ajout du champ `thumbnail` (voir
// vehicleScoring.limitVehicleImages) retombent sur leur première photo pleine
// résolution dans les vues liste. Réutilisable à volonté — les imports en
// masse (vehicleImportService.js) utilisent des URLs déjà légères et n'ont pas
// besoin de ce traitement, seules les photos base64 (publication manuelle) le
// nécessitent.
// Bug réel corrigé (audit résilience) : requête sans .limit() + décodage/
// redimensionnement Jimp (pur JS, gourmand en mémoire) séquentiel pour CHAQUE
// véhicule, dans le contexte d'une seule requête HTTP. Sur une base avec
// beaucoup d'annonces legacy en base64 (exactement le cas que ce rattrapage
// sert à traiter), ça peut charger plusieurs centaines de Mo d'un coup — avec
// --max-old-space-size=400 (Dockerfile, plan gratuit Render), un OOM kill
// silencieux est possible. Plafonné par lot ; l'admin relance simplement le
// bouton pour traiter le lot suivant (le filtre thumbnail:null exclut déjà
// ceux traités).
const BACKFILL_BATCH_SIZE = 40;

export const backfillThumbnails = async (req, res) => {
  try {
    const { generateThumbnailFromDataUri } = await import("../utils/imageThumbnail.js");
    const vehicles = await Vehicle.find({
      thumbnail: null,
      images: { $exists: true, $ne: [] },
    }).select("images").limit(BACKFILL_BATCH_SIZE);
    const remaining = await Vehicle.countDocuments({ thumbnail: null, images: { $exists: true, $ne: [] } });

    let updated = 0, skipped = 0;
    for (const v of vehicles) {
      const cover = v.images[0];
      if (!cover) { skipped++; continue; }
      try {
        if (cover.startsWith("data:")) {
          v.thumbnail = await generateThumbnailFromDataUri(cover);
        } else {
          // Déjà une URL (import en masse / ImageKit) — légère par nature, pas besoin de recompression.
          v.thumbnail = cover;
        }
        if (v.thumbnail) { await v.save(); updated++; } else { skipped++; }
      } catch (e) {
        logger.error("backfillThumbnails — véhicule ignoré:", { vehicleId: v._id, error: e.message });
        skipped++;
      }
    }

    const stillRemaining = Math.max(remaining - vehicles.length, 0);
    res.json({
      message: `Lot traité : ${updated} vignette(s) générée(s), ${skipped} ignorée(s).` + (stillRemaining > 0 ? ` ${stillRemaining} véhicule(s) restant(s) — relancez pour continuer.` : " Terminé."),
      total: vehicles.length, updated, skipped, remaining: stillRemaining,
    });
  } catch (err) {
    logger.error("backfillThumbnails:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Génération automatique de description (rattrapage, admin) ────────────
// Même pattern que backfillThumbnails ci-dessus (par lot, bouton relançable) —
// certaines annonces (import en masse, saisie rapide partenaire) n'ont jamais
// de description ; ce rattrapage est optionnel et ne touche jamais une
// description déjà saisie (filtre description vide/absente uniquement).
export const backfillDescriptions = async (req, res) => {
  try {
    const { generateVehicleDescription } = await import("../utils/vehicleDescription.js");
    const filter = { $or: [{ description: null }, { description: "" }, { description: { $exists: false } }] };
    const vehicles = await Vehicle.find(filter).limit(BACKFILL_BATCH_SIZE);
    const remaining = await Vehicle.countDocuments(filter);

    let updated = 0;
    for (const v of vehicles) {
      v.description = generateVehicleDescription(v);
      await v.save();
      updated++;
    }

    const stillRemaining = Math.max(remaining - vehicles.length, 0);
    res.json({
      message: `Lot traité : ${updated} description(s) générée(s).` + (stillRemaining > 0 ? ` ${stillRemaining} véhicule(s) restant(s) — relancez pour continuer.` : " Terminé."),
      total: vehicles.length, updated, remaining: stillRemaining,
    });
  } catch (err) {
    logger.error("backfillDescriptions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Génération de description pour une seule annonce (admin ou propriétaire) ──
// Action ponctuelle depuis la modale d'édition — n'écrase jamais une
// description déjà présente sauf si `force: true` est explicitement envoyé
// (ex. l'utilisateur veut régénérer après avoir modifié marque/modèle).
export const generateDescription = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) return res.status(404).json({ message: "Véhicule introuvable." });
    const isOwner = vehicle.owner.toString() === req.user._id.toString();
    if (!agitEnAdmin(req, "catalogue") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (vehicle.description && !req.body?.force) {
      return res.status(409).json({ message: "Cette annonce a déjà une description. Utilisez force=true pour la régénérer." });
    }
    const { generateVehicleDescription } = await import("../utils/vehicleDescription.js");
    vehicle.description = generateVehicleDescription(vehicle);
    await vehicle.save();
    res.json({ message: "Description générée.", description: vehicle.description });
  } catch (err) {
    logger.error("generateDescription:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
