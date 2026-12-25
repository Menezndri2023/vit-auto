import mongoose from "mongoose";
import { boutonsDemandeEmail } from "../services/reponseParEmail.js";
import logger from "../utils/logger.js";
import { codeDePays } from "../utils/countries.js";
import IETransaction       from "../models/IETransaction.js";
import ImportExportListing  from "../models/ImportExportListing.js";
import InspectionReport     from "../models/InspectionReport.js";
import User                 from "../models/User.js";
import PartnerOnboarding    from "../models/PartnerOnboarding.js";
import { pickInspectionFields } from "./inspectionController.js";
import Notification         from "../models/Notification.js";
import Chat                 from "../models/Chat.js";
import { dispatch, enqueue } from "../queue/index.js";
import { QUEUE_NAMES } from "../queue/definitions.js";
import { stripeProvider } from "../services/payment/gateway.js";
import { resolveCommissionRate } from "../services/pricingEngine.js";
import CommissionLedger from "../models/CommissionLedger.js";
import { computeImportCostForListing, ventilerDevis } from "../services/importCostEngine.js";
import { creerDossierDepuisTransaction, MESSAGE_NON_CONFORME } from "../services/dossierImportService.js";
import DossierImport from "../models/DossierImport.js";
import { captureException } from "../config/sentry.js";
import { generateGenericReceiptPDF } from "../utils/pdfGenerator.js";
import { validateDocumentDataUri } from "../utils/imageValidation.js";
import { recordIEPartnerPayout } from "../utils/commissionLedger.js";
import { SEQUESTRE_IE_ACTIF, SEQUESTRE_SUSPENDU_MESSAGE } from "../config/featureFlags.js";
import { isMalformedObjectId } from "../utils/objectId.js";
import { csvCell } from "../utils/csv.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { ouvrirLitige, LitigeError } from "../services/litigeService.js";
import { creerConditionsInitiales, etatConditions } from "../services/conditionsLiberationService.js";
import { uploadDocument, signedDocumentUrl, FOLDERS } from "../config/imagekit.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
const MAX_EXPORT_DOC_BYTES = 8 * 1024 * 1024; // 8 Mo — cohérent avec les autres documents (CV, KYC)

// Commission VIT AUTO sur une vente de véhicule Import/Export : taux de la
// VENTE DE VÉHICULES (2 %, grille officielle du 2026-10-30 — Vehicle Trade).
// Le 3 % « import_export » ne s'y ajoute pas et ne la remplace pas. Calculée
// une seule fois (libération des fonds, ou clôture en règlement direct).
// Base = la part EXPORTATEUR du paiement (voir IETransaction.ventilation).
// Achat direct : prix du véhicule seul ; le reste (logistique, droits et
// taxes, frais VIT AUTO) ne lui appartient pas. Réservation négociée : son
// offre finale est son prix, la part exportateur est donc le montant payé.
export const CLE_COMMISSION_VENTE_VEHICULE_IE = "vente";

export async function computeIeCommission(tx) {
  const rate = await resolveCommissionRate(CLE_COMMISSION_VENTE_VEHICULE_IE, tx.partner);
  // Achat direct antérieur à la ventilation : la part exportateur est le
  // prix du véhicule de l'offre (le reste du total n'a jamais été à lui).
  const base = tx.ventilation?.exportateur
    ?? (tx.directPurchase ? tx.finalOffer?.vehiclePrice : null)
    ?? tx.payment.amount ?? 0;
  const amount = Math.round(base * rate * 100) / 100;
  return { rate, amount, base, payoutAmount: Math.round((base - amount) * 100) / 100 };
}

const MANUAL_PAYMENT_METHODS = ["virement", "mobile_money", "crypto", "lc"];
const LC_REQUIRED_DOCS = ["commercialInvoice", "billOfLading", "originCertificate", "inspectionDocs"];

// ── Helpers ────────────────────────────────────────────────────────────────

const pushHistory = (tx, status, userId, note = null) => {
  tx.statusHistory.push({ status, changedAt: new Date(), changedBy: userId, note });
};

// Séquestre suspendu : toute action d'encaissement, de vérification de fonds
// ou de déblocage répond 503, sans rien écrire. `sequestreActif` est relu à
// chaque appel (et non figé à l'import) pour que les tests puissent l'ouvrir.
export const etatSequestre = { actif: SEQUESTRE_IE_ACTIF };
const refuserSiSequestreSuspendu = (res) => {
  if (etatSequestre.actif) return false;
  res.status(503).json({ code: "SEQUESTRE_SUSPENDU", message: SEQUESTRE_SUSPENDU_MESSAGE });
  return true;
};

// Bug réel corrigé (audit) : ces deux helpers ne créaient qu'un document
// Notification en base, sans jamais émettre l'event socket "notification_new"
// (contrairement à l'équivalent dans bookingController.js) — chaque
// vérification de paiement, résolution de litige ou étape franchie sur une
// transaction Import/Export restait invisible jusqu'à 20s de polling côté
// client/partenaire/admin (voir NotificationContext.jsx).
const notify = async (userId, type, titre, message, lien, { boutonsEmail } = {}) => {
  if (!userId) return;
  const notif = await Notification.create({ user: userId, type, titre, message, lien, ...(boutonsEmail?.length ? { boutonsEmail } : {}) }).catch(() => null);
  if (notif && global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", {
      _id: notif._id, type, titre, message, lien, lu: false, createdAt: notif.createdAt,
    });
  }
};

const notifyAdmins = async (type, titre, message, lien) => {
  const admins = await User.find({ role: "admin", isActive: true }).limit(0).select("_id");
  if (!admins.length) return;
  const docs = await Notification.insertMany(admins.map((a) => ({ user: a._id, type, titre, message, lien })));
  if (global._io) {
    for (const doc of docs) {
      global._io.to(`user_${doc.user}`).emit("notification_new", {
        _id: doc._id, type, titre, message, lien, lu: false, createdAt: doc.createdAt,
      });
    }
  }
};

// ── Assignation transitaire (restructuration Import/Export, 2026-09) ───────
// Un transitaire "actif" = Founding Partner dont l'onboarding est allé
// jusqu'au bout (PartnerOnboarding.status "actif") avec partnerType
// "transitaire_logistique" — jamais un simple compte "partenaire" au hasard.
// country est dénormalisé sur PartnerOnboarding depuis User.country à la
// candidature (voir applyToProgram), donc interrogeable directement ici sans
// jointure supplémentaire.
async function findActiveTransitaires(country) {
  const filter = { partnerType: "transitaire_logistique", status: "actif" };
  // La destination d'une transaction est le NOM du pays (« Maroc », valeur de
  // listing.availableIn), le pays d'un transitaire son CODE (« MA », copié de
  // User.country) : comparés tels quels, ils ne se rencontraient jamais et
  // aucun transitaire n'était assigné automatiquement (audit 2026-11-30).
  if (country) filter.country = { $in: [...new Set([country, codeDePays(country)].filter(Boolean))] };
  return PartnerOnboarding.find(filter).select("userId country").populate("userId", "firstName lastName email phone").lean();
}

// Répartition simple par charge (jamais un vrai algorithme de matching) :
// le transitaire actif pour ce pays avec le moins de dossiers en cours reçoit
// la mission — évite de toujours saturer le même, sans complexité inutile.
async function autoAssignTransitaire(tx) {
  const candidates = await findActiveTransitaires(tx.destCountry);
  if (!candidates.length) return null;

  const activeCounts = await IETransaction.aggregate([
    { $match: {
      "assignment.assignedTo": { $in: candidates.map((c) => c.userId._id) },
      status: { $nin: ["completed", "cancelled", "disputed"] },
    } },
    { $group: { _id: "$assignment.assignedTo", count: { $sum: 1 } } },
  ]);
  const countByUser = Object.fromEntries(activeCounts.map((a) => [a._id.toString(), a.count]));
  candidates.sort((a, b) => (countByUser[a.userId._id.toString()] || 0) - (countByUser[b.userId._id.toString()] || 0));
  const chosen = candidates[0];

  return {
    mode: "transitaire",
    assignedTo: chosen.userId._id,
    assignedToName: `${chosen.userId.firstName || ""} ${chosen.userId.lastName || ""}`.trim(),
    assignedBy: null,
    autoAssigned: true,
    assignedAt: new Date(),
  };
}

// Si l'annonce avait déjà un rapport d'inspection publié AVANT l'achat (voir
// createInspectionReport/getInspectionReport), la transaction n'a jamais
// besoin d'en redemander un — on le marque "fourni" dès la création, avec un
// lien vers l'annonce (où le rapport complet reste consultable). Sinon,
// "en_attente" par défaut (voir docStatusSchema) déclenchera la demande au
// partenaire à la sécurisation des fonds (onEscrowSecured) et bloquera
// l'expédition tant qu'il n'est pas fourni (voir markShipped).
async function buildInitialInspectionDoc(listingId) {
  const report = await InspectionReport.findOne({ listing: listingId, status: "published" }).select("_id createdAt").lean();
  if (!report) return undefined;
  return { status: "fourni", url: `/import-export/listings/${listingId}`, uploadedAt: report.createdAt };
}

// Déclenché une seule fois, dès que le paiement est réglé : fonds sécurisés
// (in_escrow) ou, en règlement direct, réception confirmée par le vendeur —
// avant même la préparation de l'export, comme demandé : le client sait dès
// ce moment qui gère son dossier, et le partenaire sait s'il doit encore
// fournir un rapport d'inspection (voir markShipped, qui l'exige avant
// l'expédition). Appelée depuis les deux points d'entrée en escrow
// (completeIEEscrowPayment, confirmEscrowPayment) — jamais bloquante : une
// erreur ici ne doit jamais faire échouer la confirmation du paiement déjà
// sécurisé.
async function onEscrowSecured(tx) {
  try {
    if (tx.documents.inspectionDocs?.status === "en_attente") {
      await notify(tx.partner, "warning", "Rapport d'inspection requis",
        "Avant l'expédition, fournissez un rapport d'inspection du véhicule (état réel constaté) — obligatoire pour cette transaction.",
        "/importer-dashboard");
    }

    // Un dossier déjà confié (assignation manuelle par un admin) n'est jamais
    // réattribué automatiquement.
    if (tx.assignment?.assignedTo) return;
    const assignment = await autoAssignTransitaire(tx);
    if (assignment) {
      const { assignedToName, ...toSave } = assignment;
      await IETransaction.findByIdAndUpdate(tx._id, { $set: { assignment: toSave } });
      // Le transitaire auto-assigné n'était prévenu par RIEN : seule
      // l'assignation MANUELLE (assignTransaction) le notifiait. Son dossier
      // apparaissait dans son espace sans qu'il ait aucune raison d'aller
      // regarder, alors que l'écran lui promet « Vous serez notifié dès qu'une
      // transaction vous sera confiée ».
      await notify(toSave.assignedTo, "info", "Nouveau dossier Import/Export assigné",
        `Transaction ${tx._id} (destination : ${tx.destCountry || "—"}) vous est confiée automatiquement.`,
        "/import-export/assigned");
      await notifyAdmins("ie_transitaire_assigned", "🚚 Transitaire assigné automatiquement",
        `${assignedToName || "Transitaire"} pris en charge pour la transaction ${tx._id} — réassignable si besoin.`,
        "/admin?tab=import_export");
      await notify(tx.client, "info", "Votre dossier est pris en charge",
        `${assignedToName || "Notre équipe"} s'occupe désormais de la logistique de votre import.`,
        `/import-export/transaction/${tx._id}`);
    } else {
      await notifyAdmins("ie_needs_assignment", "📦 Transaction à assigner",
        `Aucun transitaire actif pour ${tx.destCountry || "cette destination"} — assignez un agent ou un transitaire manuellement pour la transaction ${tx._id}.`,
        "/admin?tab=import_export");
    }
  } catch (err) {
    logger.error("onEscrowSecured:", err);
  }
}

// ── Valider et parser une date — retourne null si invalide ────────────────
const parseDate = (d) => {
  if (!d) return null;
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? null : dt;
};

// ── Créer un chat lié à la transaction ────────────────────────────────────
const createTransactionChat = async (clientId, partnerId) => {
  const chat = await Chat.create({
    participants: [clientId, partnerId],
    type: "client_partner",
    lastMessage: "Conversation liée à une transaction import/export",
    lastMessageAt: new Date(),
    messages: [],
  });
  return chat._id;
};

// ── Profil de paiement du partenaire — purement informatif ────────────────
// Aucune méthode de paiement n'est jamais bloquée : ceci ne sert qu'à afficher
// une recommandation côté client (badge "Nouveau partenaire"/"Vérifié"/"Grand
// compte"), le client et le partenaire restant libres de choisir n'importe
// quelle option proposée.
const getPartnerPaymentProfile = async (partnerId) => {
  const [partner, completedCount] = await Promise.all([
    User.findById(partnerId).select("isFounder importerProfile.badgeLevel"),
    IETransaction.countDocuments({ partner: partnerId, status: { $in: ["completed", "funds_released"] } }),
  ]);

  let level = "nouveau";
  if (partner?.isFounder) {
    level = "grand_compte";
  } else if (completedCount >= 1 || ["gold", "platinum"].includes(partner?.importerProfile?.badgeLevel)) {
    level = "verifie";
  }

  const RECOMMENDATIONS = {
    nouveau:      { label: "Nouveau partenaire",  recommended: ["lc", "virement"] },
    verifie:      { label: "Partenaire vérifié",  recommended: ["virement", "carte"] },
    grand_compte: { label: "Grand compte / Partenaire Fondateur", recommended: ["virement", "carte", "lc"] },
  };

  return { level, completedCount, ...RECOMMENDATIONS[level] };
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 4 — RÉSERVATION GRATUITE
// POST /api/import-export/transactions
// ═══════════════════════════════════════════════════════════════════════════

export const createReservation = async (req, res) => {
  try {
    const { listingId, destCountry, destCity, notes } = req.body;

    if (!listingId) return res.status(400).json({ message: "listingId requis." });
    // Sans ce contrôle, un listingId malformé lève un CastError → 500.
    if (isMalformedObjectId(listingId)) return res.status(400).json({ message: "listingId invalide." });

    const listing = await ImportExportListing.findOne({ _id: listingId, status: "approved" });
    if (!listing) return res.status(404).json({ message: "Annonce introuvable ou non disponible." });

    // Éviter que le partenaire réserve sa propre annonce
    if (listing.partner.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: "Vous ne pouvez pas réserver votre propre annonce." });
    }

    // Vérifier qu'il n'y a pas déjà une réservation active pour ce client
    const existing = await IETransaction.findOne({
      listing: listingId,
      client:  req.user._id,
      status:  { $nin: ["cancelled", "completed"] },
    });
    if (existing) {
      return res.status(409).json({ message: "Vous avez déjà une réservation active sur cette annonce.", txId: existing._id });
    }

    // Devis du coût total d'importation (estimation) — voir Import Cost Engine.
    // Silencieux si aucun barème n'est configuré pour ce pays (pas encore un
    // motif de blocage de la réservation, seulement une estimation manquante).
    let costEstimate = { available: false };
    if (destCountry) {
      let est = null;
      try {
        est = await computeImportCostForListing(listing, { destCountry, destCity, incoterm: req.body.incoterm });
      } catch (e) { logger.error("createReservation costEstimate:", e); }
      // Importation INTERDITE vers ce pays (limite d'âge légale) : réserver
      // engagerait l'acheteur sur un véhicule refusé au port (audit 2026-11-30).
      if (est?.importAllowed === false) {
        return res.status(409).json({ code: "IMPORT_INTERDIT", message: est.message });
      }
      if (est?.available) {
        costEstimate = {
          available: true, breakdown: est.breakdown, totalServices: est.totalServices,
          grandTotal: est.grandTotal, currency: est.currency, prixVendeur: est.prixVendeur || null, computedAt: est.computedAt,
        };
      }
    }

    // Créer le chat (après les refus : pas de conversation pour une
    // réservation qui n'aura pas lieu).
    const chatId = await createTransactionChat(req.user._id, listing.partner, null);

    const inspectionDocs = await buildInitialInspectionDoc(listingId);
    const tx = await IETransaction.create({
      listing: listingId,
      client:  req.user._id,
      partner: listing.partner,
      incoterm: listing.incoterm || null,
      destCountry: destCountry || null,
      destCity:    destCity    || null,
      notes:       notes       || null,
      status: "reserved",
      chat:   chatId,
      costEstimate,
      ...(inspectionDocs ? { documents: { inspectionDocs } } : {}),
      statusHistory: [{
        status: "reserved", changedAt: new Date(), changedBy: req.user._id, note: "Réservation initiale",
      }],
    });

    // Mettre à jour le chat avec l'ID de la transaction (pas possible avant création)
    // On ne stocke pas l'ID de transaction dans le chat pour garder Chat générique

    // Incrémenter inquiries sur l'annonce
    await ImportExportListing.findByIdAndUpdate(listingId, { $inc: { inquiries: 1 } });

    // Notifier le partenaire
    const client = req.user;
    await notify(
      listing.partner,
      "ie_reservation",
      "Nouvelle réservation !",
      `${client.firstName} ${client.lastName} a réservé votre annonce "${listing.title}".`,
      `/importer-dashboard`,
      // Accepter / Refuser depuis l'e-mail (22/12/2026, services/reponseParEmail.js).
      { boutonsEmail: tx.directPurchase ? [] : boutonsDemandeEmail("import_export", tx._id, listing.partner) },
    );
    dispatch.nouvelleDemandePartenaire(listing.partner, {
      demande:   "une réservation import/export",
      detail:    `${client.firstName} ${client.lastName} réserve « ${listing.title} »`,
      reference: tx._id.toString().slice(-8).toUpperCase(),
    }).catch(nonBloquant("ieTransactionController"));

    // Notifier le client — email "reservation_created" (template déjà prêt côté
    // CommunicationService/email.worker mais jamais réellement déclenché avant
    // ceci) + notification interne, incluant le devis d'importation s'il a pu
    // être calculé (voir Import Cost Engine ci-dessus).
    const estimateNote = costEstimate.available
      ? ` Devis estimatif : ${costEstimate.grandTotal.toLocaleString("fr-FR")} ${costEstimate.currency}.`
      : "";
    await notify(
      client._id,
      "ie_reservation",
      "Réservation envoyée !",
      `Votre demande pour "${listing.title}" a été transmise au fournisseur.${estimateNote}`,
      `/import-export/transaction/${tx._id}`
    );
    if (client.email) {
      await enqueue(QUEUE_NAMES.EMAIL, "ie_reservation_created", {
        type: "reservation_created",
        to:   client.email,
        userId: client._id.toString(),
        data: {
          firstName:   client.firstName,
          reservation: { reference: tx._id.toString(), createdAt: tx.createdAt, status: tx.status },
          vehicleName: listing.title,
          destCountry: destCountry || null,
          dashboardUrl: `${(process.env.APP_URL || process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "")}/import-export/transaction/${tx._id}`,
        },
      }).catch((e) => logger.error("enqueue ie_reservation_created:", e));
    }

    // Dossier d'import du client : suivi de bout en bout (« Mes importations »).
    await creerDossierDepuisTransaction(tx, listing).catch(nonBloquant("ieTransactionController"));

    res.status(201).json({
      message: "Réservation effectuée avec succès. Le fournisseur va confirmer la disponibilité sous peu.",
      transaction: tx,
    });
  } catch (err) {
    logger.error("createReservation:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ACHAT DIRECT — au prix affiché de l'annonce, sans négociation
// POST /api/import-export/transactions/direct-purchase
// ═══════════════════════════════════════════════════════════════════════════
// Le pipeline standard (createReservation → confirmReservation → discussion →
// inspection → sendFinalOffer → acceptOffer) force TOUJOURS une négociation
// avant tout paiement — aucun chemin ne permettait d'acheter directement au
// prix affiché de l'annonce (listing.price), contrairement à un véhicule
// classique en vente. Cet endpoint saute directement à "payment_pending" avec
// `finalOffer` déjà rempli à partir du devis réel Import Cost Engine (jamais
// le prix brut de l'annonce seul — les frais d'export/transport/douane font
// partie intégrante du montant réellement dû). Le prix est TOUJOURS
// recalculé ici, jamais accepté depuis le corps de la requête.
export const createDirectPurchase = async (req, res) => {
  try {
    const { listingId, destCountry, destCity, notes } = req.body;

    if (!listingId) return res.status(400).json({ message: "listingId requis." });
    if (isMalformedObjectId(listingId)) return res.status(400).json({ message: "listingId invalide." });
    if (!destCountry) return res.status(400).json({ message: "Pays de destination requis pour un achat direct." });

    const listing = await ImportExportListing.findOne({ _id: listingId, status: "approved" });
    if (!listing) return res.status(404).json({ message: "Annonce introuvable ou non disponible." });
    if ((listing.stockQty || 0) <= 0) {
      return res.status(409).json({ message: "Cette annonce n'est plus en stock." });
    }

    if (listing.partner.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: "Vous ne pouvez pas acheter votre propre annonce." });
    }

    const existing = await IETransaction.findOne({
      listing: listingId,
      client:  req.user._id,
      status:  { $nin: ["cancelled", "completed"] },
    });
    if (existing) {
      return res.status(409).json({ message: "Vous avez déjà une transaction active sur cette annonce.", txId: existing._id });
    }

    // Devis réel (jamais optionnel ici, contrairement à createReservation) —
    // sans barème configuré pour cette destination, impossible de fixer un
    // montant ferme : on redirige vers la réservation classique (négociation)
    // plutôt que de facturer un prix incomplet (véhicule seul, sans transport/
    // douane/assurance).
    const est = await computeImportCostForListing(listing, { destCountry, destCity, incoterm: req.body.incoterm });
    // Le refus pour limite d'âge disait « aucun barème configuré » : faux, et
    // il renvoyait vers une réservation tout aussi impossible.
    if (est.importAllowed === false) {
      return res.status(409).json({ code: "IMPORT_INTERDIT", message: est.message });
    }
    if (!est.available) {
      return res.status(400).json({
        message: "Achat direct indisponible pour cette destination (aucun barème configuré) — utilisez \"Réserver\" pour négocier directement avec le fournisseur.",
      });
    }

    // Transmission directe (exploitant, 13/12/2026) : l'achat est approuvé
    // d'office (validatedBy null = sans décision humaine) et l'exportateur est
    // prévenu tout de suite. La validation admin préalable (audit 2026-08)
    // est levée ; l'admin garde l'annulation et le contrôle du paiement.
    const now = new Date();
    const inspectionDocs = await buildInitialInspectionDoc(listingId);
    const tx = await IETransaction.create({
      listing: listingId,
      client:  req.user._id,
      partner: listing.partner,
      incoterm: est.incotermRetenu || listing.incoterm || null,
      destCountry, destCity: destCity || null,
      notes:    notes || null,
      status:   "payment_pending",
      ventilation: ventilerDevis(est),
      directPurchase: true,
      adminValidation: { status: "approved", validatedBy: null, validatedAt: now },
      ...(inspectionDocs ? { documents: { inspectionDocs } } : {}),
      costEstimate: {
        available: true, breakdown: est.breakdown, totalServices: est.totalServices,
        grandTotal: est.grandTotal, currency: est.currency, prixVendeur: est.prixVendeur || null, computedAt: est.computedAt,
      },
      // Répartition dans les 4 champs existants de finalOffer (vehiclePrice/
      // exportFees/shippingCost/insurance) — la somme reste exactement
      // est.grandTotal, seul le regroupement des lignes du devis diffère.
      // Seuls les postes RESTANT À CHARGE de l'acheteur (selon l'Incoterm) :
      // la somme des 4 lignes vaut exactement est.grandTotal.
      finalOffer: {
        vehiclePrice: est.breakdown.vehiclePrice,
        shippingCost: (est.borneByBuyer.inlandTransport ? est.breakdown.inlandTransport : 0)
                    + (est.borneByBuyer.seaFreight ? est.breakdown.seaFreight : 0)
                    + (est.borneByBuyer.delivery ? est.breakdown.delivery : 0),
        insurance:    est.borneByBuyer.insurance ? est.breakdown.insurance : 0,
        exportFees:   (est.borneByBuyer.portFees ? est.breakdown.portFees : 0)
                    + (est.borneByBuyer.customs ? est.breakdown.customs : 0)
                    + est.breakdown.commission,
        totalAmount:  est.grandTotal,
        currency:     est.currency,
        notes:        "Achat direct — prix affiché de l'annonce accepté sans négociation.",
        sentAt:       now,
        acceptedAt:   now,
      },
      statusHistory: [
        { status: "reserved",        changedAt: now, changedBy: req.user._id, note: "Achat direct initié." },
        { status: "payment_pending", changedAt: now, changedBy: req.user._id, note: `Prix accepté sans négociation : ${est.grandTotal.toLocaleString("fr-FR")} ${est.currency}.` },
      ],
    });

    await ImportExportListing.findByIdAndUpdate(listingId, { $inc: { inquiries: 1 } });
    await creerConditionsInitiales(tx).catch((err) => logger.error("creerConditionsInitiales (achat direct):", err.message));

    // Transmis directement : chat ouvert, exportateur et client prévenus. Plus
    // d'alerte « achat à valider » aux admins : il n'y a rien à valider.
    await ouvrirAchatDirect(tx, listing.title);

    // Dossier d'import du client : suivi de bout en bout (« Mes importations »).
    await creerDossierDepuisTransaction(tx, listing).catch(nonBloquant("ieTransactionController"));

    res.status(201).json({
      message: "Achat direct transmis à l'exportateur. Vous pouvez procéder au paiement.",
      transaction: tx,
    });
  } catch (err) {
    logger.error("createDirectPurchase:", err);
    captureException(err, { controller: "ieTransactionController.createDirectPurchase" });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/import-export/transactions/admin/pending-validation (admin) ───
// Gate admin obligatoire (audit 2026-08) — file d'attente des achats directs
// jamais encore vus par un admin.
export const getPendingDirectPurchases = async (req, res) => {
  try {
    const transactions = await IETransaction.find({ directPurchase: true, "adminValidation.status": "pending" })
      .populate("listing", "title make model price currency")
      .populate("client",  "firstName lastName email phone")
      .populate("partner", "firstName lastName")
      .sort({ createdAt: 1 })
      .limit(300)
      .lean();

    res.json({ transactions });
  } catch (err) {
    logger.error("getPendingDirectPurchases:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Ouvre un achat direct approuvé : chat client ↔ exportateur, notification de
// l'exportateur sur les trois canaux (application, e-mail, WhatsApp) et du
// client. Depuis le 13/12/2026 (exploitant) l'achat direct est transmis
// DIRECTEMENT à l'exportateur à sa création ; la route admin ci-dessous ne
// sert plus qu'aux achats déjà en attente avant ce changement.
async function ouvrirAchatDirect(tx, titre, { parAdmin = false } = {}) {
  const chatId = await createTransactionChat(tx.client, tx.partner, tx._id);
  tx.chat = chatId;
  await tx.save();

  await notify(tx.partner, "ie_direct_purchase_approved", "🛒 Achat direct !",
    `Un client a acheté directement votre annonce "${titre || ""}" au prix affiché. En attente de paiement.`,
    `/importer-dashboard`);
  dispatch.nouvelleDemandePartenaire(tx.partner, {
    demande:   "un achat direct",
    detail:    `« ${titre || "votre annonce"} » au prix affiché — règlement en attente`,
    reference: tx._id.toString().slice(-8).toUpperCase(),
  }).catch(nonBloquant("ieTransactionController"));
  await notify(tx.client, "ie_direct_purchase_approved",
    parAdmin ? "Achat direct validé !" : "Achat direct transmis",
    parAdmin
      ? `Votre achat pour "${titre || ""}" est validé — vous pouvez procéder au paiement.`
      : `Votre achat pour "${titre || ""}" est transmis à l'exportateur — vous pouvez procéder au paiement.`,
    `/import-export/transaction/${tx._id}`);
}

// ── PATCH /api/import-export/transactions/:id/admin-validate-direct (admin) ─
// Approuve/refuse un achat direct — c'est seulement à cette étape que le chat
// client↔partenaire est créé et que le partenaire est notifié (voir
// createDirectPurchase, qui ne fait plus ni l'un ni l'autre).
export const adminValidateDirectPurchase = async (req, res) => {
  try {
    const { decision, refusalReason } = req.body;
    if (!["approved", "rejected"].includes(decision)) {
      return res.status(400).json({ message: "Décision invalide." });
    }
    const tx = await IETransaction.findById(req.params.id).populate("listing", "title");
    if (!tx) return res.status(404).json({ message: "Transaction introuvable." });
    if (!tx.directPurchase) return res.status(400).json({ message: "Cette transaction n'est pas un achat direct." });
    if (tx.adminValidation.status !== "pending") {
      return res.status(409).json({ message: "Cette demande a déjà été traitée." });
    }

    tx.adminValidation.status      = decision;
    tx.adminValidation.validatedBy = req.user._id;
    tx.adminValidation.validatedAt = new Date();

    if (decision === "rejected") {
      tx.adminValidation.refusalReason = refusalReason || null;
      tx.status = "cancelled";
      pushHistory(tx, "cancelled", req.user._id, refusalReason || "Achat direct refusé lors de la validation initiale.");
      await tx.save();

      await notify(tx.client, "ie_direct_purchase_rejected", "❌ Achat direct refusé",
        `Votre achat pour "${tx.listing?.title || ""}" n'a pas pu être validé.${refusalReason ? ` Motif : ${refusalReason}` : ""}`,
        `/import-export/transaction/${tx._id}`);
      return res.json({ transaction: tx });
    }

    await ouvrirAchatDirect(tx, tx.listing?.title, { parAdmin: true });
    res.json({ transaction: tx });
  } catch (err) {
    logger.error("adminValidateDirectPurchase:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 5 — CONFIRMATION DU FOURNISSEUR
// PATCH /api/import-export/transactions/:id/confirm
// ═══════════════════════════════════════════════════════════════════════════

export const confirmReservation = async (req, res) => {
  try {
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      partner: req.user._id,
      status: "reserved",
    }).populate("client", "firstName email").populate("listing", "title");
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou déjà traitée." });

    tx.status = "confirmed";
    pushHistory(tx, "confirmed", req.user._id, "Fournisseur confirme disponibilité, prix et informations.");
    await tx.save();

    await notify(
      tx.client._id,
      "success",
      "Réservation confirmée !",
      "Le fournisseur a confirmé la disponibilité du véhicule. Vous pouvez maintenant échanger directement.",
      `/import-export/transaction/${tx._id}`
    );
    if (tx.client.email) {
      await enqueue(QUEUE_NAMES.EMAIL, "ie_reservation_confirmed", {
        type: "reservation_confirmed",
        to:   tx.client.email,
        userId: tx.client._id.toString(),
        data: {
          firstName:   tx.client.firstName,
          reservation: { reference: tx._id.toString() },
          vehicleName: tx.listing?.title,
          partnerName: `${req.user.firstName} ${req.user.lastName}`,
          nextSteps:   "Vous pouvez maintenant échanger directement avec le fournisseur et demander une inspection indépendante si besoin.",
          dashboardUrl: `${(process.env.APP_URL || process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "")}/import-export/transaction/${tx._id}`,
        },
      }).catch((e) => logger.error("enqueue ie_reservation_confirmed:", e));
    }

    res.json({ message: "Réservation confirmée.", transaction: tx });
  } catch (err) {
    logger.error("confirmReservation:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 7 — DEMANDE D'INSPECTION INDÉPENDANTE (client)
// PATCH /api/import-export/transactions/:id/request-inspection
// ═══════════════════════════════════════════════════════════════════════════

export const requestIndependentInspection = async (req, res) => {
  try {
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      client: req.user._id,
      status: { $in: ["confirmed", "in_discussion"] },
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou statut incompatible." });

    tx.independentInspection.requested   = true;
    tx.independentInspection.requestedAt = new Date();
    tx.status = "inspection_requested";
    pushHistory(tx, "inspection_requested", req.user._id, "Client demande une inspection indépendante VIT AUTO.");
    await tx.save();

    // Notifier les admins pour assignation
    await notifyAdmins(
      "ie_inspection",
      "Demande d'inspection indépendante",
      `Transaction ${tx._id} — ${req.user.firstName} ${req.user.lastName} demande une contre-expertise.`,
      `/admin`
    );
    // Notifier le partenaire
    await notify(tx.partner, "info", "Inspection indépendante demandée", "Le client a demandé une inspection indépendante VIT AUTO.", `/importer-dashboard`);

    res.json({ message: "Demande d'inspection envoyée à VIT AUTO.", transaction: tx });
  } catch (err) {
    logger.error("requestIndependentInspection:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/transactions/:id/complete-inspection  — admin
export const completeIndependentInspection = async (req, res) => {
  try {
    const { reportNotes } = req.body;
    const tx = await IETransaction.findOne({ _id: req.params.id, status: "inspection_requested" });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable." });

    tx.independentInspection.completedAt   = new Date();
    tx.independentInspection.assignedTo    = req.user._id;
    tx.independentInspection.reportNotes   = reportNotes || null;
    tx.status = "inspection_done";
    pushHistory(tx, "inspection_done", req.user._id, "Inspection indépendante complétée.");
    await tx.save();

    await notify(tx.client,  "success", "Rapport d'inspection disponible", "L'inspection indépendante est terminée. Consultez le rapport dans votre espace.", `/import-export/transaction/${tx._id}`);
    await notify(tx.partner, "info",    "Inspection terminée", "L'inspection indépendante du véhicule est terminée.", `/importer-dashboard`);

    res.json({ message: "Inspection complétée.", transaction: tx });
  } catch (err) {
    logger.error("completeIndependentInspection:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 8 — OFFRE FINALE DU FOURNISSEUR
// POST /api/import-export/transactions/:id/final-offer
// ═══════════════════════════════════════════════════════════════════════════

export const sendFinalOffer = async (req, res) => {
  try {
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      partner: req.user._id,
      status: { $in: ["confirmed", "in_discussion", "inspection_done"] },
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou statut incompatible." });

    const { vehiclePrice, exportFees, shippingCost, insurance, currency, estimatedDelay, notes } = req.body;

    if (!vehiclePrice) return res.status(400).json({ message: "Prix du véhicule requis." });

    const total = Number(vehiclePrice) + Number(exportFees || 0) + Number(shippingCost || 0) + Number(insurance || 0);
    // Sans devise envoyée : celle de l'annonce (l'exportateur cote dans sa
    // devise), jamais l'euro imposé par défaut (lot 4c).
    const deviseOffre = (typeof currency === "string" && currency.trim())
      ? currency.trim().toUpperCase()
      : ((await ImportExportListing.findById(tx.listing).select("currency").lean())?.currency || tx.costEstimate?.prixVendeur?.devise || "USD");

    tx.finalOffer = {
      vehiclePrice:   Number(vehiclePrice),
      exportFees:     Number(exportFees || 0),
      shippingCost:   Number(shippingCost || 0),
      insurance:      Number(insurance || 0),
      totalAmount:    total,
      currency:       deviseOffre,
      estimatedDelay: estimatedDelay || null,
      notes:          notes || null,
      sentAt:         new Date(),
      acceptedAt:     null,
    };
    tx.status = "offer_sent";
    pushHistory(tx, "offer_sent", req.user._id, `Offre finale envoyée : ${total} ${deviseOffre}`);
    await tx.save();

    await notify(
      tx.client,
      "ie_offer",
      "Offre finale reçue !",
      `Le fournisseur vous a envoyé une offre finale de ${total.toLocaleString("fr-FR")} ${deviseOffre}. Consultez-la pour valider.`,
      `/import-export/transaction/${tx._id}`
    );

    res.json({ message: "Offre finale envoyée.", transaction: tx });
  } catch (err) {
    logger.error("sendFinalOffer:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// CLIENT ACCEPTE L'OFFRE
// PATCH /api/import-export/transactions/:id/accept-offer
// ═══════════════════════════════════════════════════════════════════════════

export const acceptOffer = async (req, res) => {
  try {
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      client: req.user._id,
      status: "offer_sent",
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou offre non disponible." });

    tx.finalOffer.acceptedAt = new Date();
    tx.status = "payment_pending";
    pushHistory(tx, "payment_pending", req.user._id, "Client a accepté l'offre finale. Paiement en attente.");
    await tx.save();
    // Conditions v1 à accepter par les deux parties avant toute déclaration de règlement.
    await creerConditionsInitiales(tx).catch((err) => logger.error("creerConditionsInitiales (acceptOffer):", err.message));

    await notify(tx.partner, "success", "Offre acceptée !", "Le client a accepté votre offre finale. En attente du paiement.", `/importer-dashboard`);

    res.json({ message: "Offre acceptée. Procédez au paiement.", transaction: tx });
  } catch (err) {
    logger.error("acceptOffer:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 9 — PAIEMENT ESCROW
// POST /api/import-export/transactions/:id/pay
// ═══════════════════════════════════════════════════════════════════════════

// Le paiement était auparavant entièrement auto-déclaré par le client : il
// choisissait "Carte bancaire"/"Mobile Money"/"Cryptomonnaie" dans un menu,
// tapait une référence arbitraire, et le statut passait DIRECTEMENT à
// "in_escrow" — sans la moindre vérification qu'un centime ait réellement
// changé de mains. Corrigé en deux volets : "carte" passe désormais par un
// vrai Stripe Checkout (webhook-confirmé, voir stripeWebhook dans
// paymentController.js) ; toute autre méthode (ou carte sans compte Stripe
// configuré) ne fait plus que déclarer une INTENTION de paiement — un admin
// doit vérifier la réception réelle des fonds (confirmEscrowPayment) avant
// que l'entiercement ne soit considéré comme sécurisé.
export const payEscrow = async (req, res) => {
  try {
    if (refuserSiSequestreSuspendu(res)) return;
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      client: req.user._id,
      status: "payment_pending",
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou paiement non attendu." });
    // Gate admin obligatoire (audit 2026-08) : un achat direct reste à
    // "payment_pending" dès sa création (voir createDirectPurchase) — c'est ce
    // contrôle, et non le statut, qui bloque réellement le paiement tant
    // qu'un admin ne l'a pas approuvé.
    if (tx.directPurchase && tx.adminValidation?.status !== "approved") {
      return res.status(409).json({ message: "Cet achat est en attente de validation par notre équipe." });
    }

    const { method, transactionRef, lcReference, installment } = req.body;
    if (!method) return res.status(400).json({ message: "Moyen de paiement requis." });

    if (method === "carte" && stripeProvider.isConfigured()) {
      const base = (process.env.APP_URL || process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
      const { checkoutUrl, providerRef } = await stripeProvider.createCheckout({
        payment: { _id: tx._id, amount: tx.finalOffer.totalAmount, devise: tx.finalOffer.currency },
        booking: { _id: tx._id, reference: `IE-${tx._id.toString().slice(-8).toUpperCase()}` },
        successUrl: `${base}/import-export/transaction/${tx._id}`,
        cancelUrl:  `${base}/import-export/transaction/${tx._id}`,
      });
      tx.payment.method          = method;
      tx.payment.currency        = tx.finalOffer.currency;
      tx.payment.amount          = tx.finalOffer.totalAmount;
      tx.payment.stripeSessionId = providerRef;
      await tx.save();
      return res.json({ message: "Redirection vers le paiement sécurisé.", checkoutUrl });
    }

    if (method === "lc" && !lcReference) {
      return res.status(400).json({ message: "Référence de la Lettre de Crédit (fournie par la banque du client) requise." });
    }

    // Acompte + solde (toute méthode manuelle) : le montant déclaré ici n'est
    // que l'acompte ; le solde est déclaré séparément via payInstallmentBalance
    // une fois l'acompte vérifié par VIT AUTO.
    const installmentEnabled = MANUAL_PAYMENT_METHODS.includes(method) && installment?.enabled === true;
    const depositPercent = installmentEnabled
      ? Math.min(Math.max(Number(installment.depositPercent) || 30, 1), 99)
      : null;
    const totalAmount = tx.finalOffer.totalAmount;
    const declaredAmount = installmentEnabled
      ? Math.round(totalAmount * depositPercent / 100)
      : totalAmount;

    tx.payment.method         = method;
    tx.payment.currency       = tx.finalOffer.currency;
    tx.payment.amount         = totalAmount;
    tx.payment.transactionRef = transactionRef || null;
    tx.payment.submittedAt    = new Date();

    if (method === "lc") {
      tx.payment.lc.reference = lcReference;
      tx.payment.lc.openedAt  = new Date();
    }

    if (installmentEnabled) {
      tx.payment.installment.enabled              = true;
      tx.payment.installment.depositPercent        = depositPercent;
      tx.payment.installment.depositAmount         = declaredAmount;
      tx.payment.installment.depositTransactionRef = transactionRef || null;
      tx.payment.installment.depositSubmittedAt    = new Date();
    }

    tx.status = "payment_submitted";
    const note = installmentEnabled
      ? `Acompte de ${depositPercent}% (${declaredAmount} ${tx.payment.currency}) déclaré via ${method} — en attente de vérification VIT AUTO.`
      : method === "lc"
        ? `Lettre de Crédit ouverte (réf. ${lcReference}) — documents d'export à fournir avant tout déblocage de fonds.`
        : `Paiement déclaré via ${method} — en attente de vérification VIT AUTO.`;
    pushHistory(tx, "payment_submitted", req.user._id, note);
    await tx.save();

    await notifyAdmins(
      "ie_payment",
      method === "lc" ? "Lettre de Crédit ouverte — à vérifier" : "Paiement à vérifier",
      `Transaction ${tx._id} — ${declaredAmount} ${tx.payment.currency} déclaré via ${method}${installmentEnabled ? " (acompte)" : ""}, en attente de confirmation.`,
      `/admin`
    );
    await notify(tx.partner, "info", "Paiement en cours de vérification", "Le client a déclaré son paiement — VIT AUTO vérifie la réception des fonds avant de sécuriser l'entiercement.", `/importer-dashboard`);

    res.json({ message: note, transaction: tx });
  } catch (err) {
    logger.error("payEscrow:", err);
    captureException(err, { controller: "ieTransactionController.payEscrow", txId: req.params.id });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Commission d'une vente réglée en direct : même grille et même assiette
// (part exportateur) que computeIeCommission ; sans paiement enregistré, la
// part exportateur d'une offre négociée est son montant total.
async function commissionReglementDirect(tx) {
  const base = tx.ventilation?.exportateur
    ?? (tx.directPurchase ? tx.finalOffer?.vehiclePrice : tx.finalOffer?.totalAmount) ?? 0;
  const rate = await resolveCommissionRate(CLE_COMMISSION_VENTE_VEHICULE_IE, tx.partner);
  return { rate, base, amount: Math.round(base * rate * 100) / 100 };
}

// Ligne « commission due » au registre, idempotente par transaction : facturée
// à l'exportateur comme les autres commissions, jamais prélevée sur des fonds.
async function enregistrerCommissionDue(tx, c) {
  if (!(c.amount > 0)) return;
  try {
    await CommissionLedger.findOneAndUpdate(
      { transactionId: tx._id.toString(), transactionType: "import_export" },
      { $setOnInsert: {
        transactionId: tx._id.toString(), transactionType: "import_export", partnerId: tx.partner,
        grossAmount: c.base, commissionRate: Math.round(c.rate * 10000) / 100, commissionAmount: c.amount,
        currency: tx.finalOffer?.currency || tx.payment?.currency || "USD", type: "platform_fee", status: "pending",
        notes: `Vente export ${tx._id} — règlement direct, commission due par l'exportateur`,
      } },
      { upsert: true, setDefaultsOnInsert: true },
    );
  } catch (err) {
    logger.error("enregistrerCommissionDue (non bloquant) :", err.message);
  }
}

// ── Règlement direct (séquestre suspendu, 2026-10-30) ───────────────────────
// POST /api/import-export/transactions/:id/reglement-direct
// Règle de l'exploitant (2026-10-31), trois étapes dans cet ordre :
//   1. terms_accepted    — la version EN VIGUEUR des conditions est acceptée par
//                          l'acheteur ET le vendeur (sinon : 409) ;
//   2. payment_declared  — l'acheteur déclare son règlement (preuve facultative),
//                          sous cette version, enregistrée avec la déclaration ;
//   3. payment_confirmed — le vendeur confirme la réception (sa déclaration), ce
//                          qui ouvre la préparation de l'export.
// Une déclaration de l'acheteur n'est jamais une preuve de réception par le
// vendeur, et VIT AUTO ne reçoit ni ne vérifie aucun fonds — les messages le disent.
const MAX_PREUVE_OCTETS = 8 * 1024 * 1024;

export const declarerReglementDirect = async (req, res) => {
  try {
    if (etatSequestre.actif) return res.status(409).json({ message: "Le paiement passe par le séquestre pour cette transaction." });
    const tx = await IETransaction.findOne({ _id: req.params.id, status: "payment_pending" });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou règlement non attendu." });
    if (tx.directPurchase && tx.adminValidation?.status !== "approved") {
      return res.status(409).json({ message: "Cet achat est en attente de validation par notre équipe." });
    }
    const estClient = String(tx.client) === String(req.user._id);
    const estExportateur = String(tx.partner) === String(req.user._id);
    if (!estClient && !estExportateur) return res.status(403).json({ message: "Accès refusé." });
    const note = String(req.body?.note || "").trim().slice(0, 1000) || null;

    if (estClient) {
      // Les acceptations font foi (pas l'état mémorisé) : la version en vigueur
      // doit être acceptée par les deux parties au moment de la déclaration.
      const cond = await etatConditions(tx._id);
      if (!cond.courante || !cond.accepteeParLesDeux) {
        return res.status(409).json({
          code: "CONDITIONS_NON_ACCEPTEES",
          message: "Les conditions de la transaction doivent d'abord être acceptées par l'acheteur et par le vendeur (bloc « Conditions »). Vous pourrez ensuite déclarer votre règlement.",
        });
      }
      if (tx.reglementDirect.etat === "payment_confirmed") {
        return res.status(409).json({ message: "Le vendeur a déjà confirmé la réception du règlement." });
      }
      const preuve = req.body?.preuve;
      if (preuve?.fichier) {
        const check = validateDocumentDataUri(preuve.fichier, MAX_PREUVE_OCTETS);
        if (!check.ok) return res.status(400).json({ message: `Preuve : ${check.message}` });
        const envoi = await uploadDocument(preuve.fichier, `${FOLDERS.docs}/reglements`, `reglement_${String(tx._id).slice(-8)}_${Date.now()}`);
        if (!envoi?.url) return res.status(503).json({ code: "DEPOT_INDISPONIBLE", message: "Dépôt de la preuve indisponible pour le moment : réessayez, ou déclarez sans preuve." });
        tx.reglementDirect.preuveAcheteur = { nom: String(preuve.nom || "Preuve de règlement").trim().slice(0, 200), url: envoi.url, type: check.detectedType || null, le: new Date() };
      }
      tx.reglementDirect.declareParAcheteurLe = new Date();
      tx.reglementDirect.referenceAcheteur = String(req.body?.reference || "").trim().slice(0, 200) || null;
      tx.reglementDirect.noteAcheteur = note;
      tx.reglementDirect.conditionsDeclaration = { id: cond.courante._id, version: cond.courante.version, hash: cond.courante.hash };
      tx.reglementDirect.etat = "payment_declared";
      pushHistory(tx, tx.status, req.user._id, `Règlement direct déclaré par l'acheteur (conditions version ${cond.courante.version} acceptées par les deux parties) — réception à confirmer par le vendeur. VIT AUTO n'a ni reçu ni vérifié ce paiement.`);
      await tx.save();
      await notify(tx.partner, "info", "Règlement déclaré par l'acheteur", "L'acheteur déclare vous avoir réglé directement. Vérifiez la réception sur votre compte, puis confirmez-la pour lancer la préparation de l'export.", "/importer-dashboard");
      return res.json({ message: "Règlement déclaré. Le vendeur doit maintenant confirmer l'avoir reçu.", transaction: tx });
    }

    // Vendeur : la confirmation suit OBLIGATOIREMENT la déclaration de l'acheteur.
    if (tx.reglementDirect.etat !== "payment_declared") {
      return res.status(409).json({
        code: "REGLEMENT_NON_DECLARE",
        message: "L'acheteur n'a pas encore déclaré son règlement : la réception ne peut être confirmée qu'après sa déclaration.",
      });
    }
    tx.reglementDirect.confirmeParExportateurLe = new Date();
    tx.reglementDirect.noteExportateur = note;
    // Déclaration DU VENDEUR, pas la confirmation d'un tiers ni d'un prestataire.
    tx.reglementDirect.etat = "payment_confirmed";
    tx.status = "preparing";
    pushHistory(tx, "preparing", req.user._id, "Réception du règlement confirmée par le vendeur (déclaration du vendeur — aucun fonds détenu ni vérifié par VIT AUTO).");
    await tx.save();
    await notify(tx.client, "info", "Réception confirmée par le vendeur", "Le vendeur déclare avoir reçu votre règlement et prépare l'export.", `/import-export/transaction/${tx._id}`);
    // Audit 2026-11-30 : ce circuit (le seul actif depuis la suspension du
    // séquestre) passait en préparation SANS l'étape qui suit un paiement
    // réglé — aucun transitaire assigné, aucun admin prévenu, et
    // l'exportateur n'apprenait l'obligation du rapport d'inspection qu'au
    // blocage de l'expédition. Même étape, au même moment du parcours.
    await onEscrowSecured(tx);
    res.json({ message: "Réception du règlement confirmée. Préparation de l'export ouverte.", transaction: tx });
  } catch (err) {
    logger.error("declarerReglementDirect:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Déclaration du règlement du solde (méthodes avec acompte + solde) ──────
// POST /api/import-export/transactions/:id/pay-balance
export const payInstallmentBalance = async (req, res) => {
  try {
    if (refuserSiSequestreSuspendu(res)) return;
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      client: req.user._id,
      status: "payment_submitted",
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou statut incompatible." });

    const inst = tx.payment.installment;
    if (!inst?.enabled) {
      return res.status(400).json({ message: "Cette transaction ne fait pas l'objet d'un paiement en 2 fois (acompte + solde)." });
    }
    if (!inst.depositPaidAt) {
      return res.status(409).json({ message: "L'acompte n'a pas encore été vérifié par VIT AUTO — le solde ne peut pas encore être déclaré." });
    }
    if (inst.balanceSubmittedAt) {
      return res.status(409).json({ message: "Le règlement du solde a déjà été déclaré." });
    }

    const { transactionRef } = req.body;
    const balanceAmount = Math.max((tx.payment.amount || 0) - (inst.depositAmount || 0), 0);

    inst.balanceAmount         = balanceAmount;
    inst.balanceTransactionRef = transactionRef || null;
    inst.balanceSubmittedAt    = new Date();
    pushHistory(tx, "payment_submitted", req.user._id, `Solde de ${balanceAmount} ${tx.payment.currency} déclaré — en attente de vérification VIT AUTO.`);
    await tx.save();

    await notifyAdmins("ie_payment", "Solde à vérifier", `Transaction ${tx._id} — solde de ${balanceAmount} ${tx.payment.currency} déclaré.`, `/admin`);
    await notify(tx.partner, "info", "Solde déclaré", "Le client a déclaré le règlement du solde — VIT AUTO vérifie la réception des fonds.", `/importer-dashboard`);

    res.json({ message: "Solde déclaré. VIT AUTO vérifie la réception des fonds avant de sécuriser l'entiercement.", transaction: tx });
  } catch (err) {
    logger.error("payInstallmentBalance:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Appelée par le webhook Stripe (paymentController.js) une fois le paiement
// carte réellement confirmé — jamais par une déclaration client.
export async function completeIEEscrowPayment(tx, providerRef) {
  // Un paiement Stripe arrivé alors que le séquestre est suspendu (session
  // ouverte avant la suspension) n'est JAMAIS transformé en « fonds sécurisés » :
  // il est tracé et signalé pour traitement manuel (remboursement à décider).
  if (!etatSequestre.actif) {
    logger.error(`[Séquestre suspendu] Paiement Stripe reçu pour la transaction IE ${tx._id} (${providerRef}) — non traité, à régulariser à la main.`);
    captureException(new Error("Paiement Stripe IE reçu pendant la suspension du séquestre"), { txId: String(tx._id), providerRef });
    await IETransaction.updateOne({ _id: tx._id }, { $push: { statusHistory: { status: tx.status, changedAt: new Date(), changedBy: null,
      note: `Paiement carte signalé par Stripe (${providerRef}) alors que le séquestre est suspendu : non pris en compte, à régulariser par l'équipe.` } } });
    await notifyAdmins("ie_payment", "⚠️ Paiement reçu pendant la suspension du séquestre", `Transaction ${tx._id} — paiement Stripe ${providerRef} à régulariser (remboursement ou décision).`, "/admin");
    return;
  }
  // Transition atomique (bug réel corrigé en audit, même classe que
  // paymentController.completePayment) : appelée par le webhook Stripe, deux
  // livraisons concurrentes du même événement pouvaient toutes deux passer le
  // contrôle de statut avant qu'aucune n'ait écrit, doublant les notifications
  // "fonds sécurisés" au partenaire/client.
  const updated = await IETransaction.findOneAndUpdate(
    { _id: tx._id, status: { $in: ["payment_pending", "payment_submitted"] } },
    {
      $set: {
        "payment.paidAt": new Date(),
        "payment.escrowRef": `ESCROW-${tx._id.toString().slice(-8).toUpperCase()}-${Date.now()}`,
        ...(providerRef ? { "payment.transactionRef": providerRef } : {}),
        status: "in_escrow",
      },
      $push: { statusHistory: { status: "in_escrow", changedAt: new Date(), changedBy: null, note: "Paiement carte confirmé par Stripe — entiercement sécurisé." } },
    },
    { returnDocument: "after" }
  );
  if (!updated) return;

  await notify(updated.partner, "success", "Fonds sécurisés en entiercement !", `Le paiement de ${updated.payment.amount?.toLocaleString("fr-FR")} ${updated.payment.currency} est confirmé et sécurisé. Procédez à la préparation de l'export.`, `/importer-dashboard`);
  await notify(updated.client, "success", "Paiement confirmé", "Votre paiement carte a été confirmé et sécurisé en entiercement.", `/import-export/transaction/${updated._id}`);
  await onEscrowSecured(updated);
}

// ── Admin : vérifier/rejeter un paiement manuel déclaré (virement, mobile
// money, crypto, ou carte sans Stripe configuré) ──────────────────────────
// PATCH /api/import-export/transactions/:id/verify-payment
export const confirmEscrowPayment = async (req, res) => {
  try {
    if (refuserSiSequestreSuspendu(res)) return;
    const tx = await IETransaction.findOne({ _id: req.params.id, status: "payment_submitted" });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou aucun paiement à vérifier." });

    const inst = tx.payment.installment;

    // Acompte + solde : la première confirmation ne valide que l'acompte —
    // l'entiercement n'est sécurisé qu'une fois le solde également vérifié.
    if (inst?.enabled && !inst.depositPaidAt) {
      inst.depositPaidAt     = new Date();
      inst.depositVerifiedBy = req.user._id;
      pushHistory(tx, "payment_submitted", req.user._id, `Acompte de ${inst.depositAmount} ${tx.payment.currency} vérifié — solde attendu avant sécurisation de l'entiercement.`);
      await tx.save();

      await notify(tx.client, "success", "Acompte vérifié", "VIT AUTO a vérifié votre acompte. Merci de régler le solde restant avant l'expédition du véhicule.", `/import-export/transaction/${tx._id}`);
      await notify(tx.partner, "info", "Acompte vérifié", `L'acompte de la transaction ${tx._id} est vérifié — solde du client attendu.`, `/importer-dashboard`);

      return res.json({ message: "Acompte vérifié. Le solde doit être réglé et vérifié avant la sécurisation complète de l'entiercement.", transaction: tx });
    }
    if (inst?.enabled && !inst.balanceSubmittedAt) {
      return res.status(409).json({ message: "Le client n'a pas encore déclaré le règlement du solde." });
    }

    // Lettre de Crédit : les documents d'export clés doivent être conformes
    // avant tout déblocage de fonds — condition réelle d'une LC bancaire.
    if (tx.payment.method === "lc") {
      const docsValid = LC_REQUIRED_DOCS.every((key) => tx.documents[key]?.status === "valide");
      if (!docsValid) {
        return res.status(409).json({ message: "Documents d'export non encore validés — la Lettre de Crédit ne peut libérer les fonds avant conformité documentaire (facture commerciale, connaissement, certificat d'origine, rapport d'inspection)." });
      }
      tx.payment.lc.documentsValidatedAt = new Date();
      tx.payment.lc.validatedBy          = req.user._id;
    }

    if (inst?.enabled) {
      inst.balancePaidAt     = new Date();
      inst.balanceVerifiedBy = req.user._id;
    }

    tx.payment.paidAt     = new Date();
    tx.payment.verifiedBy = req.user._id;
    tx.payment.escrowRef  = `ESCROW-${tx._id.toString().slice(-8).toUpperCase()}-${Date.now()}`;
    tx.status = "in_escrow";
    pushHistory(tx, "in_escrow", req.user._id, "Réception des fonds vérifiée par VIT AUTO — entiercement sécurisé.");
    await tx.save();

    await notify(tx.partner, "success", "Fonds sécurisés en entiercement !", `Le paiement de ${tx.payment.amount?.toLocaleString("fr-FR")} ${tx.payment.currency} est vérifié et sécurisé. Procédez à la préparation de l'export.`, `/importer-dashboard`);
    await notify(tx.client, "success", "Paiement confirmé", "Votre paiement a été vérifié et sécurisé en entiercement.", `/import-export/transaction/${tx._id}`);
    await onEscrowSecured(tx);

    res.json({ message: "Paiement vérifié — entiercement sécurisé.", transaction: tx });
  } catch (err) {
    logger.error("confirmEscrowPayment:", err);
    captureException(err, { controller: "ieTransactionController.confirmEscrowPayment", txId: req.params.id });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/transactions/:id/reject-payment
export const rejectEscrowPayment = async (req, res) => {
  try {
    const { reason } = req.body;
    const tx = await IETransaction.findOne({ _id: req.params.id, status: "payment_submitted" });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou aucun paiement à vérifier." });

    // Un acompte déjà vérifié représente des fonds déjà reçus et confirmés —
    // le rejet global (retour à "payment_pending") effacerait cette
    // confirmation sans annuler réellement la réception des fonds. Ce cas
    // relève d'un litige, pas d'un simple rejet de déclaration non vérifiée.
    if (tx.payment.installment?.enabled && tx.payment.installment?.depositPaidAt) {
      return res.status(409).json({ message: "L'acompte de cette transaction a déjà été vérifié — ouvrez un litige plutôt que de rejeter le paiement dans son ensemble." });
    }

    tx.status = "payment_pending";
    pushHistory(tx, "payment_pending", req.user._id, `Paiement déclaré non confirmé${reason ? " : " + reason : ""} — le client doit soumettre une nouvelle preuve.`);
    await tx.save();

    await notify(tx.client, "error", "Paiement non confirmé", `VIT AUTO n'a pas pu vérifier votre paiement${reason ? ` (${reason})` : ""}. Merci de le soumettre à nouveau ou de nous contacter.`, `/import-export/transaction/${tx._id}`);

    res.json({ message: "Paiement rejeté — le client a été notifié.", transaction: tx });
  } catch (err) {
    logger.error("rejectEscrowPayment:", err);
    captureException(err, { controller: "ieTransactionController.rejectEscrowPayment", txId: req.params.id });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 10 — DOCUMENTS D'EXPORT
// PATCH /api/import-export/transactions/:id/documents
// ═══════════════════════════════════════════════════════════════════════════

export const updateDocuments = async (req, res) => {
  try {
    // "in_escrow" (avant le tout premier document renseigné) ET "preparing" (les
    // suivants) doivent être acceptés — sinon seule la toute première mise à jour
    // de document réussit : elle fait déjà basculer le statut vers "preparing",
    // ce qui bloquerait ensuite tous les documents restants avec un 404.
    // "payment_submitted" est également accepté : une Lettre de Crédit exige que
    // les documents d'export soient fournis et validés AVANT le déblocage des
    // fonds (voir confirmEscrowPayment) — donc avant même l'entrée en escrow.
    const isAdmin = agitEnAdmin(req, "import_export", "transitaire");
    // "shipped"/"in_transit"/"delivered" acceptés : des documents arrivent
    // légitimement APRÈS l'embarquement (connaissement définitif, certificat
    // d'origine visé, documents de dédouanement à destination). L'interface les
    // proposait déjà à ces statuts, mais le serveur répondait « Transaction
    // introuvable » — message trompeur sur une transaction bien existante.
    const filter = {
      _id: req.params.id,
      status: { $in: ["payment_submitted", "in_escrow", "preparing", "shipped", "in_transit", "delivered"] },
    };
    // Le transitaire/agent assigné (restructuration logistique 2026-09) peut
    // préparer les documents d'export au même titre que le partenaire — c'est
    // précisément son rôle une fois la mission confiée (voir onEscrowSecured/
    // assignTransaction). Toujours soumis à la même règle "valide" réservée à
    // l'admin, quelques lignes plus bas.
    if (!isAdmin) filter.$or = [{ partner: req.user._id }, { "assignment.assignedTo": req.user._id }];

    const tx = await IETransaction.findOne(filter);
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou statut incompatible." });

    const { documents } = req.body;
    if (!documents || typeof documents !== "object") {
      return res.status(400).json({ message: "Données documents invalides." });
    }

    const allowed = ["commercialInvoice", "customsDocs", "originCertificate", "billOfLading", "inspectionDocs", "transportBooking"];
    for (const key of allowed) {
      if (documents[key]) {
        const incoming = { ...documents[key] };
        // Seul un admin VIT AUTO peut valider un document ("valide") — une
        // conformité indépendante est requise, en particulier pour la Lettre
        // de Crédit (voir confirmEscrowPayment) : le partenaire ne peut pas
        // s'auto-valider.
        if (incoming.status === "valide" && !isAdmin) delete incoming.status;
        // `url` existait sur le schéma mais n'était jamais réellement rempli
        // par aucune UI — le partenaire ne pouvait que déclarer un statut
        // ("fourni"), jamais fournir le fichier lui-même (facture, connaissement,
        // certificat...). Manque réel trouvé en audit.
        if (incoming.url !== undefined) {
          const check = validateDocumentDataUri(incoming.url, MAX_EXPORT_DOC_BYTES);
          if (!check.ok) return res.status(400).json({ message: `${key} : ${check.message}` });
        }
        // Déclarer « fourni » sans joindre le moindre fichier était possible :
        // le rapport d'inspection exigé avant embarquement (markShipped) devenait
        // alors purement déclaratif, contrôlé par la partie qu'il doit contrôler.
        // Un document ne peut être marqué « fourni » que s'il porte réellement
        // un fichier (celui de cette requête, ou un déjà enregistré).
        if (incoming.status === "fourni") {
          const existingUrl = tx.documents[key]?.url;
          if (!incoming.url && !existingUrl) {
            return res.status(400).json({
              message: `${key} : joignez le document avant de le marquer comme fourni.`,
              code: "DOCUMENT_FILE_REQUIRED",
            });
          }
        }
        tx.documents[key] = { ...tx.documents[key].toObject?.() || {}, ...incoming };
      }
    }

    // Passer en "preparing" si ce n'est pas déjà le cas
    if (tx.status === "in_escrow") {
      tx.status = "preparing";
      pushHistory(tx, "preparing", req.user._id, "Préparation des documents d'export démarrée.");
    }

    await tx.save();

    await notify(tx.client, "info", "Documents en préparation", "Le fournisseur prépare les documents d'export. Vous pouvez suivre l'avancement.", `/import-export/transaction/${tx._id}`);

    res.json({ message: "Documents mis à jour.", transaction: tx });
  } catch (err) {
    logger.error("updateDocuments:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 11 — EXPÉDITION
// PATCH /api/import-export/transactions/:id/ship
// ═══════════════════════════════════════════════════════════════════════════

export const markShipped = async (req, res) => {
  try {
    // Le transitaire/agent assigné peut expédier au même titre que le
    // partenaire (restructuration logistique 2026-09) — voir updateDocuments.
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      $or: [{ partner: req.user._id }, { "assignment.assignedTo": req.user._id }],
      status: { $in: ["in_escrow", "preparing"] },
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou statut incompatible." });

    // Rapport d'inspection obligatoire avant embarquement (restructuration
    // 2026-09) — soit déjà fourni via l'annonce avant achat (voir
    // buildInitialInspectionDoc), soit demandé au partenaire à la sécurisation
    // des fonds (voir onEscrowSecured) : dans les deux cas, le véhicule ne
    // doit jamais partir sans qu'on sache dans quel état il est réellement.
    if (!["fourni", "valide"].includes(tx.documents.inspectionDocs?.status)) {
      return res.status(409).json({
        message: "Rapport d'inspection requis avant l'expédition — fournissez-le via la mise à jour des documents (étape Documents d'export).",
        code: "INSPECTION_REQUIRED",
      });
    }

    const { carrier, trackingNumber, shippingType, departureDate, estimatedArrival, currentStatus } = req.body;

    tx.shipping = {
      carrier:          carrier || null,
      trackingNumber:   trackingNumber || null,
      shippingType:     shippingType   || null,
      departureDate:    parseDate(departureDate),
      estimatedArrival: parseDate(estimatedArrival),
      currentStatus:    currentStatus  || "Départ du port d'origine",
      shippedAt:        new Date(),
    };
    tx.status = "shipped";
    pushHistory(tx, "shipped", req.user._id, `Véhicule expédié. ${carrier ? "Transporteur : " + carrier : ""} ${trackingNumber ? "N° suivi : " + trackingNumber : ""}`);
    await tx.save();

    await notify(tx.client, "success", "Véhicule expédié !", `Votre véhicule est en route ! ${trackingNumber ? "N° de suivi : " + trackingNumber : "Suivez l'acheminement dans votre espace."}`, `/import-export/transaction/${tx._id}`);

    res.json({ message: "Expédition enregistrée.", transaction: tx });
  } catch (err) {
    logger.error("markShipped:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/transactions/:id/tracking — partenaire met à jour le tracking
export const updateTracking = async (req, res) => {
  try {
    // Voir markShipped — même ouverture au transitaire/agent assigné.
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      $or: [{ partner: req.user._id }, { "assignment.assignedTo": req.user._id }],
      status: { $in: ["shipped", "in_transit"] },
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable." });

    const { currentStatus, estimatedArrival } = req.body;
    if (currentStatus) tx.shipping.currentStatus = currentStatus;
    if (estimatedArrival) tx.shipping.estimatedArrival = parseDate(estimatedArrival) || tx.shipping.estimatedArrival;
    tx.status = "in_transit";
    pushHistory(tx, "in_transit", req.user._id, `Mise à jour suivi : ${currentStatus || ""}`);
    await tx.save();

    await notify(tx.client, "info", "Mise à jour transport", `Statut : ${currentStatus || "En transit"}`, `/import-export/transaction/${tx._id}`);

    res.json({ message: "Tracking mis à jour.", transaction: tx });
  } catch (err) {
    logger.error("updateTracking:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 12 — CONFIRMATION DE LIVRAISON (client)
// PATCH /api/import-export/transactions/:id/deliver
// ═══════════════════════════════════════════════════════════════════════════

export const confirmDelivery = async (req, res) => {
  try {
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      client: req.user._id,
      status: { $in: ["shipped", "in_transit"] },
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou statut incompatible." });

    const { deliveryNotes } = req.body;

    tx.deliveredAt           = new Date();
    tx.deliveryConfirmedAt   = new Date();
    tx.deliveryNotes         = deliveryNotes || null;
    tx.status = "delivered";
    pushHistory(tx, "delivered", req.user._id, deliveryNotes || "Client confirme la réception du véhicule.");
    // Exportateur déjà payé à l'embarquement : la transaction passe
    // directement à l'étape des évaluations.
    if (tx.payment?.releasedAt) {
      tx.status = "funds_released";
      pushHistory(tx, "funds_released", req.user._id, "Livraison confirmée — exportateur déjà payé à l'embarquement.");
    }
    await tx.save();

    if (!etatSequestre.actif) {
      // Règlement direct : rien à libérer. La livraison confirmée clôt la
      // transaction (avis ouverts), sans aucun mouvement de fonds.
      tx.status = "completed";
      pushHistory(tx, "completed", req.user._id, "Livraison confirmée — règlement direct entre les parties, aucun fonds détenu par VIT AUTO.");
      // La commission de vente du véhicule (grille : 2 %) reste due par l'exportateur ;
      // seule sa perception change — elle n'est plus retenue sur un versement.
      const c = await commissionReglementDirect(tx);
      tx.payment.commission = { rate: c.rate, amount: c.amount, payoutAmount: null, computedAt: new Date() };
      await tx.save();
      await enregistrerCommissionDue(tx, c);
      await notify(tx.partner, "success", "Livraison confirmée", "Le client a confirmé la réception du véhicule. La transaction est clôturée.", `/importer-dashboard`);
      return res.json({ message: "Livraison confirmée. La transaction est clôturée.", transaction: tx });
    }
    await notify(tx.partner, "success", "Livraison confirmée !", "Le client a confirmé la réception du véhicule. Libération des fonds en cours.", `/importer-dashboard`);
    await notifyAdmins("ie_delivery", "Livraison confirmée", `Transaction ${tx._id} — Libération des fonds à valider.`, `/admin`);

    // Étape 13 : vérification escrow automatique en arrière-plan
    dispatch.ieStepTransition(tx._id.toString(), 13, req.user._id.toString(), "Livraison confirmée par le client")
      .catch(nonBloquant("ieTransactionController"));

    res.json({ message: "Livraison confirmée. Les fonds vont être libérés.", transaction: tx });
  } catch (err) {
    logger.error("confirmDelivery:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 13 — LIBÉRATION DES FONDS (admin ou client)
// PATCH /api/import-export/transactions/:id/release-funds
// ═══════════════════════════════════════════════════════════════════════════

export const releaseFunds = async (req, res) => {
  try {
    if (refuserSiSequestreSuspendu(res)) return;
    // Règle de l'exploitant (2026-10-07) : l'exportateur est payé à
    // l'EMBARQUEMENT — son travail s'arrête au chargement — par l'admin seul,
    // une fois le connaissement validé. Le client ne libère plus les fonds.
    if (!agitEnAdmin(req, "import_export", "transitaire")) {
      return res.status(403).json({ message: "Seul VIT AUTO libère les fonds au fournisseur." });
    }
    const STATUTS_VERSABLES = ["shipped", "in_transit", "delivered"];
    const existing = await IETransaction.findOne({
      _id: req.params.id,
      status: { $in: STATUTS_VERSABLES },
      "payment.releasedAt": null,
    });
    if (!existing) return res.status(404).json({ message: "Transaction introuvable, statut incompatible ou fonds déjà libérés." });
    if (existing.status !== "delivered" && existing.documents?.billOfLading?.status !== "valide") {
      return res.status(400).json({ message: "Validez d'abord le connaissement (B/L) : l'exportateur est payé à l'embarquement." });
    }
    // Étape 3 : jamais de versement sur un véhicule que l'inspecteur a refusé.
    const dossierLie = await DossierImport.findOne({ "source.transaction": existing._id }).select("inspection.verdict").lean();
    if (dossierLie?.inspection?.verdict === "non_conforme") {
      return res.status(409).json({ message: MESSAGE_NON_CONFORME });
    }

    const { rate, amount, payoutAmount } = await computeIeCommission(existing);
    const note = `Part exportateur versée par l'admin${existing.status === "delivered" ? "" : " à l'embarquement"} — commission VIT AUTO ${(rate * 100).toFixed(0)}% (${amount.toLocaleString("fr-FR")} ${existing.payment.currency}).`;
    const nouveauStatut = existing.status === "delivered" ? "funds_released" : existing.status;

    // Transition atomique "delivered" → "funds_released" : le statut fait
    // partie du filtre de l'update lui-même, jamais d'un simple findOne+save
    // (bug réel corrigé en audit) — deux requêtes concurrentes (double clic,
    // requête rejouée) pouvaient toutes deux passer le contrôle de statut
    // ci-dessus avant qu'aucune n'ait sauvegardé, dupliquant l'historique/la
    // notification de libération de fonds. Ici, seule la première requête
    // matche encore status:"delivered" au moment de l'écriture.
    const tx = await IETransaction.findOneAndUpdate(
      { _id: req.params.id, status: existing.status, "payment.releasedAt": null },
      {
        $set: {
          "payment.commission": { rate, amount, payoutAmount, computedAt: new Date() },
          "payment.releasedAt": new Date(),
          status: nouveauStatut,
        },
        $push: { statusHistory: { status: nouveauStatut, changedAt: new Date(), changedBy: req.user._id, note } },
      },
      { returnDocument: "after" }
    );
    if (!tx) return res.status(409).json({ message: "Les fonds ont déjà été libérés entre-temps." });
    await recordIEPartnerPayout(tx);
    // Vente définitive : l'annonce sort du stock ici, sans attendre que les
    // deux parties aient laissé un avis (voir settleListingStock).
    await settleListingStock(tx._id, tx.listing);

    await notify(tx.partner, "success", "Fonds libérés !", `${payoutAmount.toLocaleString("fr-FR")} ${tx.payment.currency} ont été versés sur votre compte (commission VIT AUTO ${(rate * 100).toFixed(0)}% déduite de votre part de ${(tx.ventilation?.exportateur ?? tx.payment.amount)?.toLocaleString("fr-FR")} ${tx.payment.currency}).`, `/importer-dashboard`);
    await notify(tx.client,  "info",    "Fonds libérés", tx.status === "funds_released" ? "Les fonds ont été versés au fournisseur. N'oubliez pas de laisser votre évaluation." : "Votre véhicule est embarqué : le fournisseur a été payé. VIT AUTO suit la suite de l'acheminement.", `/import-export/transaction/${tx._id}`);

    // Étape 14 : invitation évaluation planifiée à 24h (seulement une fois livré)
    if (tx.status === "funds_released") {
      dispatch.ieStepTransition(tx._id.toString(), 14, req.user._id.toString(), "Fonds libérés — transaction finalisée")
        .catch(nonBloquant("ieTransactionController"));
    }

    res.json({ message: "Fonds libérés avec succès.", transaction: tx });
  } catch (err) {
    logger.error("releaseFunds:", err);
    captureException(err, { controller: "ieTransactionController.releaseFunds", txId: req.params.id });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAPE 14 — ÉVALUATIONS MUTUELLES
// POST /api/import-export/transactions/:id/review
// ═══════════════════════════════════════════════════════════════════════════

export const addReview = async (req, res) => {
  try {
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      status: { $in: ["funds_released", "completed"] },
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou non éligible à l'évaluation." });

    const { rating, comment } = req.body;
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ message: "Note entre 1 et 5 requise." });
    }

    const isClient  = tx.client.toString()  === req.user._id.toString();
    const isPartner = tx.partner.toString() === req.user._id.toString();
    if (!isClient && !isPartner) return res.status(403).json({ message: "Accès refusé." });

    if (isClient) {
      if (tx.clientReview.rating) return res.status(409).json({ message: "Vous avez déjà laissé une évaluation." });
      tx.clientReview = { rating: Number(rating), comment: comment || null, createdAt: new Date() };
      await notify(tx.partner, "success", "Nouvelle évaluation !", `${req.user.firstName} vous a laissé une note de ${rating}/5.`, `/importer-dashboard`);
    } else {
      if (tx.partnerReview.rating) return res.status(409).json({ message: "Vous avez déjà laissé une évaluation." });
      tx.partnerReview = { rating: Number(rating), comment: comment || null, createdAt: new Date() };
      await notify(tx.client, "success", "Nouvelle évaluation !", `Le fournisseur vous a laissé une note de ${rating}/5.`, `/import-export/transaction/${tx._id}`);
    }

    // Si les deux ont évalué → transaction complète
    if (tx.clientReview.rating && tx.partnerReview.rating) {
      tx.status = "completed";
      pushHistory(tx, "completed", req.user._id, "Transaction complète — les deux parties ont évalué.");
      await settleListingStock(tx._id, tx.listing);
    }

    await tx.save();
    res.json({ message: "Évaluation enregistrée.", transaction: tx });
  } catch (err) {
    logger.error("addReview:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Sortie de stock d'une annonce vendue ─────────────────────────────────────
// Deux bugs réels corrigés ici :
//  1. `{ available: false }` n'existait PAS au schéma ImportExportListing
//     (Mongoose `strict` l'ignorait silencieusement) — un véhicule vendu restait
//     donc publié et achetable. Le schéma a un vrai statut "sold" : on l'utilise.
//  2. La sortie de stock n'avait lieu que si le client ET le partenaire avaient
//     laissé un avis. Un partenaire qui n'évalue jamais laissait la voiture
//     achetable indéfiniment — deux clients pouvaient acheter le même véhicule
//     physique. Elle a lieu désormais dès que la vente est définitive
//     (libération des fonds), l'indicateur `stockSettled` garantissant qu'elle
//     ne s'applique qu'une fois par transaction.
async function settleListingStock(txId, listingId) {
  if (!listingId) return;
  const claimed = await IETransaction.findOneAndUpdate(
    { _id: txId, stockSettled: { $ne: true } },
    { $set: { stockSettled: true } }
  );
  if (!claimed) return; // déjà décompté par un autre chemin
  const updated = await ImportExportListing.findByIdAndUpdate(
    listingId,
    [{ $set: { stockQty: { $max: [{ $subtract: ["$stockQty", 1] }, 0] } } }],
    { returnDocument: "after" }
  );
  if (updated && (updated.stockQty || 0) <= 0 && updated.status === "approved") {
    await ImportExportListing.findByIdAndUpdate(listingId, { status: "sold" });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// LITIGE
// POST /api/import-export/transactions/:id/dispute
// ═══════════════════════════════════════════════════════════════════════════

// Ancienne route conservée pour les écrans qui l'appellent encore : elle ouvre
// désormais un Litige (models/Litige.js) SANS toucher au statut — elle passait
// la transaction en « disputed », effaçant son état commercial (2026-10-31).
export const openDispute = async (req, res) => {
  try {
    const tx = await IETransaction.findById(req.params.id);
    if (!tx) return res.status(404).json({ message: "Transaction introuvable." });
    const isParticipant = [tx.client.toString(), tx.partner.toString()].includes(req.user._id.toString());
    if (!isParticipant) return res.status(403).json({ message: "Accès refusé." });

    const { motif, description, reason } = req.body || {};
    const litige = await ouvrirLitige(tx, req.user, { motif: motif || "autre", description: description || reason });
    const transaction = await IETransaction.findById(tx._id);
    res.json({ message: `Réclamation ${litige.reference} ouverte. L'équipe VIT AUTO l'instruit avec les deux parties.`, litige, transaction });
  } catch (err) {
    if (err instanceof LitigeError) return res.status(err.status).json({ message: err.message, ...(err.code ? { code: err.code } : {}) });
    logger.error("openDispute:", err);
    captureException(err, { controller: "ieTransactionController.openDispute", txId: req.params.id });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/transactions/:id/dispute/resolve  — admin
export const resolveDispute = async (req, res) => {
  try {
    const existing = await IETransaction.findOne({ _id: req.params.id, status: "disputed" });
    if (!existing) return res.status(404).json({ message: "Transaction introuvable." });

    const { resolution, releaseToPartner } = req.body;
    // Trancher reste possible ; « libérer les fonds » non, puisqu'aucun fonds
    // n'est détenu tant que le séquestre est suspendu.
    if (releaseToPartner && refuserSiSequestreSuspendu(res)) return;

    // Transition atomique "disputed" → statut final : le statut source fait
    // partie du filtre de l'update lui-même, jamais d'un simple findOne+save
    // (bug réel corrigé en audit, même classe que releaseFunds ci-dessus).
    // Sur une transaction IE à plusieurs milliers de dollars, deux admins qui
    // résolvent le même litige presque simultanément avec des décisions
    // différentes (l'un "libérer", l'autre "annuler") voyaient tous deux
    // status:"disputed" avant qu'aucun n'ait écrit — le dernier save()
    // écrasait silencieusement l'autre, créant potentiellement une entrée
    // CommissionLedger "à verser" pour une transaction finalement annulée.
    // Chemins pointés OBLIGATOIRES ici : `$set: { dispute }` remplace le
    // sous-document ENTIER, effaçant opened/openedAt/openedBy et surtout
    // `reason` — le motif du litige disparaissait de la base au moment précis
    // où l'admin le tranchait, alors que c'est la pièce qui justifie le
    // versement (l'écran admin affichait « — » juste après la décision).
    const disputeResolutionFields = {
      "dispute.resolution": resolution || null,
      "dispute.resolvedAt": new Date(),
      "dispute.resolvedBy": req.user._id,
    };

    // On ne libère que ce qui a été REÇU : un litige peut être ouvert dès
    // « payment_submitted », avant toute vérification du paiement. Libérer
    // alors créait un reversement et une commission sur de l'argent jamais
    // encaissé (audit du 2026-10-05).
    if (releaseToPartner && !existing.payment?.paidAt) {
      return res.status(409).json({ message: "Paiement du client non confirmé : impossible de libérer des fonds jamais reçus. Annulez la transaction ou vérifiez d'abord le paiement.", code: "FUNDS_NOT_RECEIVED" });
    }

    let update;
    if (releaseToPartner) {
      const { rate, amount, payoutAmount } = await computeIeCommission(existing);
      update = {
        $set: {
          ...disputeResolutionFields,
          "payment.commission": { rate, amount, payoutAmount, computedAt: new Date() },
          "payment.releasedAt": new Date(),
          status: "funds_released",
        },
        $push: { statusHistory: { status: "funds_released", changedAt: new Date(), changedBy: req.user._id, note: `Litige résolu — fonds libérés au fournisseur (commission VIT AUTO ${(rate * 100).toFixed(0)}%). ${resolution || ""}` } },
      };
    } else {
      update = {
        $set: { ...disputeResolutionFields, status: "cancelled" },
        $push: { statusHistory: { status: "cancelled", changedAt: new Date(), changedBy: req.user._id, note: `Litige résolu — transaction annulée. ${resolution || ""}` } },
      };
    }

    const tx = await IETransaction.findOneAndUpdate({ _id: req.params.id, status: "disputed" }, update, { returnDocument: "after" });
    if (!tx) return res.status(409).json({ message: "Ce litige a déjà été résolu entre-temps." });
    if (releaseToPartner) await recordIEPartnerPayout(tx);
    // Annulation avec des fonds DÉJÀ encaissés : ils doivent être rendus au client.
    if (!releaseToPartner && existing.payment?.paidAt) {
      notifyAdmins("warning", "💸 Litige import/export annulé — remboursement à faire",
        `Transaction ${tx.reference || tx._id} annulée alors que le paiement du client a été reçu : remboursement à effectuer.`,
        "/admin?tab=escrow").catch(() => {});
    }

    await notify(tx.client,  releaseToPartner ? "info" : "success", "Litige résolu", `VIT AUTO a tranché : ${resolution || ""}`, `/import-export/transaction/${tx._id}`);
    await notify(tx.partner, releaseToPartner ? "success" : "error", "Litige résolu", `VIT AUTO a tranché : ${resolution || ""}`, `/importer-dashboard`);

    res.json({ message: "Litige résolu.", transaction: tx });
  } catch (err) {
    logger.error("resolveDispute:", err);
    captureException(err, { controller: "ieTransactionController.resolveDispute", txId: req.params.id });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// ANNULATION (client ou partenaire, étapes précoces uniquement)
// PATCH /api/import-export/transactions/:id/cancel
// ═══════════════════════════════════════════════════════════════════════════

export const cancelTransaction = async (req, res) => {
  try {
    // "payment_pending" et "payment_submitted" ajoutés : ces deux états étaient
    // des IMPASSES ABSOLUES. Un client qui déclarait un virement puis
    // abandonnait (ou dont l'acompte était rejeté par l'admin) laissait la
    // transaction gelée à vie : annulation refusée (404), litige refusé (404),
    // et il ne pouvait même plus racheter l'annonce ("vous avez déjà une
    // transaction active"). Aucune sortie n'existait, pas même pour l'admin.
    // Un acompte DÉJÀ VÉRIFIÉ (in_escrow et au-delà) reste exclu : à ce stade
    // des fonds réels sont séquestrés, la voie est le litige.
    const cancellableStatuses = [
      "reserved", "confirmed", "in_discussion", "inspection_requested", "inspection_done", "offer_sent",
      "payment_pending", "payment_submitted",
    ];
    const tx = await IETransaction.findOne({
      _id: req.params.id,
      status: { $in: cancellableStatuses },
    });
    if (!tx) return res.status(404).json({ message: "Transaction introuvable ou annulation impossible à ce stade." });

    const isParticipant = [tx.client.toString(), tx.partner.toString()].includes(req.user._id.toString());
    const isAdmin       = agitEnAdmin(req, "import_export", "transitaire");
    if (!isParticipant && !isAdmin) return res.status(403).json({ message: "Accès refusé." });

    const { reason } = req.body;
    const etaitReservee = tx.status === "reserved";
    tx.status = "cancelled";
    pushHistory(tx, "cancelled", req.user._id, reason || "Annulation sans motif.");
    await tx.save();

    const otherParty = tx.client.toString() === req.user._id.toString() ? tx.partner : tx.client;
    const lien = `/import-export/transaction/${tx._id}`;
    // Le fournisseur REFUSE une réservation (lot D4, 22/12/2026) : le client
    // le sait par les trois canaux — application, e-mail garanti (type
    // transaction, même rappels coupés) et WhatsApp (modèle approuvé
    // suivi_demande_client, le texte libre est refusé hors fenêtre de 24 h).
    if (etaitReservee && String(tx.partner) === String(req.user._id)) {
      const message = `Le fournisseur ne peut pas donner suite à votre réservation.${reason ? ` Motif : ${reason}` : ""} Vous pouvez réserver un autre véhicule sur VIT AUTO.`;
      await notify(tx.client, "ie_reservation", "Réservation refusée par le fournisseur", message, lien);
      const client = await User.findById(tx.client).select("firstName phone country").lean().catch(() => null);
      if (client?.phone) {
        const { messageSuiviClient } = await import("../services/salesLeadNotifier.js");
        const m = messageSuiviClient(
          { client: { firstName: client.firstName, country: client.country, userId: tx.client }, reference: String(tx._id).slice(-8).toUpperCase() },
          message, client.phone,
        );
        // Bouton « Voir ma demande » : vers la transaction, pas vers un essai.
        m.components[1].parameters[0].text = lien.replace(/^\//, "");
        enqueue(QUEUE_NAMES.WHATSAPP, "ie_reservation_refusee_wa", m).catch(nonBloquant("cancelTransaction"));
      }
    } else {
      await notify(otherParty, "error", "Transaction annulée", `La transaction a été annulée.${reason ? " Motif : " + reason : ""}`, lien);
    }

    res.json({ message: "Transaction annulée.", transaction: tx });
  } catch (err) {
    logger.error("cancelTransaction:", err);
    captureException(err, { controller: "ieTransactionController.cancelTransaction", txId: req.params.id });
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// CONSULTATION
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/import-export/transactions/:id
export const getTransactionById = async (req, res) => {
  try {
    const tx = await IETransaction.findById(req.params.id)
      .populate("listing", "title make model year mainPhoto photos vin price currency sourceCountry")
      // kycStatus/kycScore/kycBadge (jamais les données biométriques brutes) : même
      // niveau d'exposition que getPartnerBookings — contrairement au flux Booking
      // (location/essai), l'exportateur ne voyait ici que nom/téléphone/email de
      // l'acheteur, sans aucune indication de vérification d'identité.
      .populate("client",  "firstName lastName email profilePhoto phone kycStatus kycScore kycBadge")
      .populate("partner", "firstName lastName email profilePhoto phone business")
      .populate("independentInspection.assignedTo", "firstName lastName")
      .populate("assignment.assignedTo", "firstName lastName email phone");

    if (!tx) return res.status(404).json({ message: "Transaction introuvable." });

    const isAdmin       = agitEnAdmin(req, "import_export", "transitaire");
    const isPartner     = tx.partner._id.toString() === req.user._id.toString();
    const isClient      = tx.client._id.toString()  === req.user._id.toString();
    // Transitaire/agent assigné (restructuration logistique 2026-09) — accède
    // au dossier au même titre que le partenaire pour les actions de
    // logistique (documents, expédition), voir updateDocuments/markShipped/
    // updateTracking et le rôle "assignee" côté front (IETransactionTracking.jsx).
    const isAssignee    = tx.assignment?.assignedTo?._id?.toString() === req.user._id.toString();
    if (!isClient && !isPartner && !isAdmin && !isAssignee) return res.status(403).json({ message: "Accès refusé." });
    // Gate admin obligatoire (audit 2026-08) : le partenaire ne doit pas voir
    // un achat direct tant qu'un admin ne l'a pas validé (le client, lui,
    // garde toujours accès à sa propre demande).
    if (isPartner && !isAdmin && tx.directPurchase && tx.adminValidation?.status !== "approved") {
      return res.status(403).json({ message: "Accès refusé." });
    }

    const paymentProfile = await getPartnerPaymentProfile(tx.partner._id);

    // Preuve de règlement : dossier PRIVÉ, lue par URL signée (jamais stockée).
    const transaction = tx.toObject();
    if (transaction.reglementDirect?.preuveAcheteur?.url) {
      transaction.reglementDirect.preuveAcheteur.url = signedDocumentUrl(transaction.reglementDirect.preuveAcheteur.url);
    }
    res.json({ transaction, paymentProfile });
  } catch (err) {
    logger.error("getTransactionById:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/transactions/:id/receipt — justificatif PDF d'un paiement RÉEL :
// - payé via VIT AUTO (séquestre, ou paiement en ligne une fois activé) → reçu de paiement ;
// - réglé en direct, réception DÉCLARÉE par l'exportateur (séquestre fermé, 2026-10-30) →
//   attestation de règlement : bénéficiaire = l'exportateur, VIT AUTO n'a rien encaissé.
// Aucun document tant que le paiement n'est pas confirmé (une simple déclaration de
// l'acheteur ne suffit pas).
export const getTransactionReceipt = async (req, res) => {
  try {
    const tx = await IETransaction.findById(req.params.id)
      .populate("listing", "title make model year")
      .populate("client", "firstName lastName email")
      .populate("partner", "firstName lastName business.companyName");
    if (!tx) return res.status(404).json({ message: "Transaction introuvable." });

    const moi = req.user._id.toString();
    const isClient = tx.client._id.toString() === moi;
    const isPartner = tx.partner?._id?.toString() === moi;
    if (!isClient && !isPartner && !agitEnAdmin(req, "import_export", "transitaire")) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    const reglementDirect = !tx.payment?.paidAt && tx.reglementDirect?.confirmeParExportateurLe;
    if (!tx.payment?.paidAt && !reglementDirect) {
      return res.status(409).json({ message: tx.reglementDirect?.declareParAcheteurLe
        ? "Règlement déclaré par l'acheteur, réception pas encore déclarée par l'exportateur : l'attestation sera disponible après sa déclaration."
        : "Aucun paiement confirmé pour cette transaction." });
    }

    const commun = {
      reference:   `VIT-IE-${tx._id.toString().slice(-8).toUpperCase()}`,
      title:       `Import/Export — ${tx.listing?.title || `${tx.listing?.make || ""} ${tx.listing?.model || ""}`.trim()}`,
      clientName:  `${tx.client.firstName} ${tx.client.lastName}`,
      clientEmail: tx.client.email,
    };
    if (reglementDirect) {
      const exportateur = tx.partner?.business?.companyName || `${tx.partner?.firstName || ""} ${tx.partner?.lastName || ""}`.trim() || "l'exportateur";
      return generateGenericReceiptPDF({
        ...commun,
        titreDocument:   "ATTESTATION DE RÈGLEMENT",
        amount:          tx.payment?.amount ?? tx.finalOffer?.totalAmount,
        currency:        tx.payment?.amount != null ? tx.payment.currency : (tx.finalOffer?.currency || tx.payment?.currency),
        paidAt:          tx.reglementDirect.confirmeParExportateurLe,
        method:          "Règlement direct à l'exportateur",
        referencePayeur: tx.reglementDirect.referenceAcheteur,
        beneficiaire:    exportateur,
        description:     "Règlement déclaré par l'acheteur ; réception déclarée par l'exportateur",
        mention:         `VIT AUTO n'a ni reçu ni détenu ces fonds : le règlement a été effectué directement auprès de ${exportateur}, qui en a déclaré la réception le ${new Date(tx.reglementDirect.confirmeParExportateurLe).toLocaleDateString("fr-FR")}. Ce document reprend ces déclarations des parties, que VIT AUTO n'a pas vérifiées ; il ne vaut ni facture ni reçu d'encaissement de VIT AUTO.`,
      }, res);
    }

    generateGenericReceiptPDF({
      ...commun,
      amount:      tx.payment.amount,
      currency:    tx.payment.currency,
      paidAt:      tx.payment.paidAt,
      method:      tx.payment.method || "Paiement en ligne",
      description: tx.payment.installment?.enabled ? "Acompte + solde (paiement échelonné)" : "Paiement intégral",
    }, res);
  } catch (err) {
    logger.error("getTransactionReceipt:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/transactions/mine  (client)
export const getClientTransactions = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const safePage  = Math.max(Number(page), 1);
    const filter = { client: req.user._id };
    if (status) filter.status = status;

    const [transactions, total] = await Promise.all([
      IETransaction.find(filter)
        .populate("listing", "title make model year mainPhoto price currency sourceCountry")
        // Fuite PII/fiscale corrigée (audit sécurité 2026-09) : `business` renvoyait
      // le sous-document COMPLET — companyName, mais aussi RCCM, numéro fiscal et
      // adresse du siège — et `phone` le contact direct du partenaire, sur une
      // route PUBLIQUE. En itérant sur les annonces, on reconstituait l'annuaire
      // fiscal et téléphonique de tous les exportateurs. Le projet applique déjà
      // cette restriction ailleurs (usersController.getPublicProfile, pmsController) :
      // seul le nom commercial et le logo ont vocation à être publics.
      .populate("partner", "firstName lastName profilePhoto business.companyName business.logo")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      IETransaction.countDocuments(filter),
    ]);

    res.json({ transactions, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getClientTransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/transactions/partner  (partenaire)
export const getPartnerTransactions = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const safePage  = Math.max(Number(page), 1);
    // Gate admin obligatoire (audit 2026-08) : un achat direct non encore
    // approuvé par un admin n'est jamais visible du partenaire — les
    // transactions négociées classiques (directPurchase: false) ne sont pas
    // concernées (adminValidation.status y reste "approved" par défaut/migration).
    const filter = {
      partner: req.user._id,
      $or: [{ directPurchase: { $ne: true } }, { "adminValidation.status": "approved" }],
    };
    if (status) filter.status = status;

    const [transactions, total] = await Promise.all([
      IETransaction.find(filter)
        .populate("listing", "title make model year mainPhoto price currency sourceCountry")
        // Voir le commentaire de getTransactionById — même parité KYC que Booking.
        .populate("client",  "firstName lastName profilePhoto email phone kycStatus kycScore kycBadge")
        .populate("assignment.assignedTo", "firstName lastName email phone")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      IETransaction.countDocuments(filter),
    ]);

    res.json({ transactions, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getPartnerTransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/transactions/partner/analytics
// Un exportateur transigeant en plusieurs devises (EUR, USD...) n'avait aucun
// total agrégé — seulement chaque transaction affichée isolément dans sa
// propre devise. Manque réel trouvé en audit.
export const getPartnerIEAnalytics = async (req, res) => {
  try {
    const agg = await IETransaction.aggregate([
      { $match: { partner: req.user._id } },
      {
        $group: {
          _id:             "$payment.currency",
          count:           { $sum: 1 },
          totalAmount:     { $sum: { $ifNull: ["$payment.amount", 0] } },
          totalCommission: { $sum: { $ifNull: ["$payment.commission.amount", 0] } },
          totalPayout:     { $sum: { $ifNull: ["$payment.commission.payoutAmount", 0] } },
          inEscrow:        { $sum: { $cond: [{ $eq: ["$status", "in_escrow"] }, { $ifNull: ["$payment.amount", 0] }, 0] } },
          disputed:        { $sum: { $cond: [{ $eq: ["$status", "disputed"] }, { $ifNull: ["$payment.amount", 0] }, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const byCurrency = agg
      .filter((g) => g._id)
      .map((g) => ({
        currency:        g._id,
        count:           g.count,
        totalAmount:     g.totalAmount,
        totalCommission: g.totalCommission,
        totalPayout:     g.totalPayout,
        inEscrow:        g.inEscrow,
        disputed:        g.disputed,
      }));

    res.json({ byCurrency });
  } catch (err) {
    logger.error("getPartnerIEAnalytics:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/transactions/partner/export — CSV comptable partenaire
// (même manque que exportPartnerBookings côté location/vente : aucun export
// n'existait pour les transactions Import/Export d'un exportateur.)
export const exportPartnerIETransactions = async (req, res) => {
  try {
    const transactions = await IETransaction.find({ partner: req.user._id })
      .sort({ createdAt: -1 })
      .limit(5000)
      .populate("listing", "title make model year")
      .lean();

    const rows = [
      "Reference,Annonce,Statut,Montant,Devise,Commission,Net verse,Methode,Date",
      ...transactions.map((t) => [
        t._id,
        t.listing?.title || `${t.listing?.make || ""} ${t.listing?.model || ""}`.trim(),
        t.status,
        t.payment?.amount || 0,
        t.payment?.currency || "EUR",
        t.payment?.commission?.amount || 0,
        t.payment?.commission?.payoutAmount || 0,
        t.payment?.method || "",
        t.createdAt?.toISOString().slice(0, 10) || "",
      ].map(csvCell).join(",")),
    ].join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="mes-transactions-export-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send("﻿" + rows);
  } catch (err) {
    logger.error("exportPartnerIETransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/transactions  — admin
export const getAllTransactions = async (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 500);
    const safePage  = Math.max(Number(page), 1);
    const filter = {};
    if (status) filter.status = status;

    const [transactions, total] = await Promise.all([
      IETransaction.find(filter)
        .populate("listing", "title make model year mainPhoto price currency")
        .populate("client",  "firstName lastName email kycStatus kycScore kycBadge")
        .populate("partner", "firstName lastName email business")
        .populate("assignment.assignedTo", "firstName lastName email")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      IETransaction.countDocuments(filter),
    ]);

    res.json({ transactions, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getAllTransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// LOGISTIQUE — ASSIGNATION TRANSITAIRE/AGENT (restructuration 2026-09)
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/import-export/transactions/assigned (transitaire ou agent) —
// dossiers confiés à l'utilisateur connecté (voir assignment.assignedTo).
// Distinct de getPartnerTransactions (le vendeur de l'annonce) : un
// transitaire externe n'est jamais le partenaire de la transaction.
export const getAssignedTransactions = async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const safePage  = Math.max(Number(page), 1);
    const filter = { "assignment.assignedTo": req.user._id };
    if (status) filter.status = status;

    const [transactions, total] = await Promise.all([
      IETransaction.find(filter)
        .populate("listing", "title make model year mainPhoto price currency sourceCountry")
        .populate("client",  "firstName lastName email phone")
        .populate("partner", "firstName lastName email phone")
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      IETransaction.countDocuments(filter),
    ]);

    res.json({ transactions, total, pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getAssignedTransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/transitaires?country=CI (admin) — pour le sélecteur
// de réassignation manuelle, filtré par pays de destination de la transaction.
export const getTransitairesList = async (req, res) => {
  try {
    const { country } = req.query;
    const list = await findActiveTransitaires(country || null);
    res.json({
      transitaires: list.map((t) => ({
        userId: t.userId._id, firstName: t.userId.firstName, lastName: t.userId.lastName,
        email: t.userId.email, phone: t.userId.phone, country: t.country,
      })),
    });
  } catch (err) {
    logger.error("getTransitairesList:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/agents (admin) — équipe interne VIT AUTO pouvant
// être choisie comme "agent dédié" plutôt qu'un transitaire externe.
export const getInternalAgents = async (req, res) => {
  try {
    const agents = await User.find({ role: "admin", isActive: true }).select("firstName lastName email").lean();
    res.json({ agents });
  } catch (err) {
    logger.error("getInternalAgents:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PATCH /api/import-export/transactions/:id/assign (admin) — assignation
// manuelle initiale ou réassignation (toujours possible, même après une
// auto-assignation — voir onEscrowSecured).
export const assignTransaction = async (req, res) => {
  try {
    const { mode, assignedTo, note } = req.body;
    if (!["agent", "transitaire"].includes(mode)) {
      return res.status(400).json({ message: "mode doit être 'agent' ou 'transitaire'." });
    }
    if (!mongoose.Types.ObjectId.isValid(assignedTo)) {
      return res.status(400).json({ message: "assignedTo invalide." });
    }
    const tx = await IETransaction.findById(req.params.id);
    if (!tx) return res.status(404).json({ message: "Transaction introuvable." });

    const assignee = await User.findById(assignedTo).select("firstName lastName role isActive");
    if (!assignee) return res.status(404).json({ message: "Utilisateur introuvable." });

    // Faille corrigée (audit sécurité 2026-09) : SEULE l'existence du compte
    // était vérifiée. Or le statut d'assigné ouvre la lecture complète du
    // dossier — e-mail, téléphone et statut KYC du client, e-mail, téléphone et
    // données d'entreprise du fournisseur — et l'écriture des documents, de
    // l'expédition et du suivi. On pouvait donc y désigner n'importe qui,
    // y compris un partenaire CONCURRENT ou un simple client.
    if (assignee.isActive === false) {
      return res.status(400).json({ message: "Ce compte est désactivé." });
    }
    if (mode === "agent") {
      // Agent interne = compte administrateur (voir getInternalAgents).
      if (assignee.role !== "admin") {
        return res.status(400).json({ message: "Un agent interne doit être un compte administrateur." });
      }
    } else {
      // Transitaire = partenaire dont le dossier « transitaire_logistique » est
      // actif — exactement la population proposée par le sélecteur
      // (findActiveTransitaires).
      const habilite = await PartnerOnboarding.exists({
        userId: assignedTo, partnerType: "transitaire_logistique", status: "actif",
      });
      if (!habilite) {
        return res.status(400).json({
          message: "Ce compte n'est pas un transitaire habilité (dossier « transitaire_logistique » actif requis).",
        });
      }
    }

    if (tx.assignment?.assignedTo) {
      tx.assignmentHistory.push({
        mode: tx.assignment.mode, assignedTo: tx.assignment.assignedTo, assignedBy: tx.assignment.assignedBy,
        autoAssigned: tx.assignment.autoAssigned, assignedAt: tx.assignment.assignedAt, note: "Réassigné",
      });
    }
    tx.assignment = { mode, assignedTo, assignedBy: req.user._id, autoAssigned: false, assignedAt: new Date() };
    await tx.save();

    const assigneeName = `${assignee.firstName || ""} ${assignee.lastName || ""}`.trim();
    await notify(assignedTo, "info", "Nouveau dossier Import/Export assigné",
      `Transaction ${tx._id} (destination : ${tx.destCountry || "—"}) vous est confiée.${note ? ` Note : ${note}` : ""}`,
      "/import-export/assigned");
    await notify(tx.client, "info", "Votre dossier a été réassigné",
      `${assigneeName} s'occupe désormais de la logistique de votre import.`,
      `/import-export/transaction/${tx._id}`);

    res.json({ message: "Transaction assignée.", transaction: tx });
  } catch (err) {
    logger.error("assignTransaction:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// RAPPORT D'INSPECTION FOURNISSEUR
// ═══════════════════════════════════════════════════════════════════════════

// POST /api/import-export/listings/:id/inspection-report
export const createInspectionReport = async (req, res) => {
  try {
    const listing = await ImportExportListing.findOne({
      _id: req.params.id,
      partner: req.user._id,
    });
    if (!listing) return res.status(404).json({ message: "Annonce introuvable." });

    // Un seul rapport par annonce
    const existing = await InspectionReport.findOne({ listing: req.params.id });
    if (existing) {
      Object.assign(existing, {
        // Liste blanche partagée (voir inspectionController) : empêche la
        // pollution de prototype via `__proto__` et l'auto-attestation
        // antidatée en pilotant `status`/`createdAt`/`inspectionDate`.
        ...pickInspectionFields(req.body),
        partner: req.user._id,
        listing: req.params.id,
        updatedAt: new Date(),
      });
      await existing.save();
      await ImportExportListing.findByIdAndUpdate(req.params.id, { inspectionReport: existing._id });
      return res.json({ message: "Rapport d'inspection mis à jour.", report: existing });
    }

    // req.body EN PREMIER : listing/partner doivent toujours venir de l'URL/l'utilisateur
    // authentifié, jamais du client, sinon un partenaire pourrait rattacher son rapport
    // à l'annonce d'un concurrent (spoofing d'ownership).
    const report = await InspectionReport.create({
      ...pickInspectionFields(req.body),
      listing: req.params.id,
      partner: req.user._id,
    });

    await ImportExportListing.findByIdAndUpdate(req.params.id, { inspectionReport: report._id });

    res.status(201).json({ message: "Rapport d'inspection publié.", report });
  } catch (err) {
    logger.error("createInspectionReport:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/import-export/listings/:id/inspection-report
export const getInspectionReport = async (req, res) => {
  try {
    const report = await InspectionReport.findOne({ listing: req.params.id, status: "published" })
      // Fuite PII/fiscale corrigée (audit sécurité 2026-09) : `business` renvoyait
      // le sous-document COMPLET — companyName, mais aussi RCCM, numéro fiscal et
      // adresse du siège — et `phone` le contact direct du partenaire, sur une
      // route PUBLIQUE. En itérant sur les annonces, on reconstituait l'annuaire
      // fiscal et téléphonique de tous les exportateurs. Le projet applique déjà
      // cette restriction ailleurs (usersController.getPublicProfile, pmsController) :
      // seul le nom commercial et le logo ont vocation à être publics.
      .populate("partner", "firstName lastName profilePhoto business.companyName business.logo");
    res.json({ report: report || null });
  } catch (err) {
    logger.error("getInspectionReport:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// LIEN DU RESPONSABLE DU DOSSIER (lot import-export, 25/12/2026)
// POST /api/import-export/transactions/:id/lien-mission
// Voir services/importExport/missionDossier.js.
// ═══════════════════════════════════════════════════════════════════════════
export const emettreLienDossier = async (req, res) => {
  try {
    const { emettreLienDossier: emettre } = await import("../services/importExport/missionDossier.js");
    res.json(await emettre({ transactionId: req.params.id, user: req.user, intervenant: req.body?.intervenant }));
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ message: err.message, ...(err.code ? { code: err.code } : {}) });
    logger.error("emettreLienDossier:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
