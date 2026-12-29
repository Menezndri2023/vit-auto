import logger from "../utils/logger.js";
import { dispatch } from "../queue/index.js";
import mongoose from "mongoose";
import DriverEmployment from "../models/DriverEmployment.js";
import Driver from "../models/Driver.js";
import Notification from "../models/Notification.js";
import { generateEmploymentContractPDF } from "../utils/pdfGenerator.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { deviseDuPaysConnu } from "../utils/deviseImport.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
// ── Notifier un utilisateur (même schéma que bookingController.notify) ──────
async function notify(userId, type, titre, message, lien = "/dashboard") {
  if (!userId) return;
  const notif = await Notification.create({ user: userId, type, titre, message, lien }).catch(() => null);
  if (notif && global._io) {
    global._io.to(`user_${userId}`).emit("notification_new", {
      _id: notif._id, type, titre, message, lien, lu: false, createdAt: notif.createdAt,
    });
  }
}

// ── Créer une demande d'embauche CDD/CDI (client authentifié) ───────────────
export const createEmploymentRequest = async (req, res) => {
  try {
    const {
      driverId, contractType, startDate, endDate,
      proposedSalary, currency, workSchedule, missionDescription,
      country, ville,
    } = req.body;

    if (!driverId || !mongoose.Types.ObjectId.isValid(driverId)) {
      return res.status(400).json({ message: "Chauffeur invalide." });
    }
    if (!["cdd", "cdi"].includes(contractType)) {
      return res.status(400).json({ message: "Type de contrat invalide (cdd ou cdi)." });
    }
    if (!startDate || isNaN(new Date(startDate).getTime())) {
      return res.status(400).json({ message: "Date de début invalide." });
    }
    if (contractType === "cdd" && (!endDate || isNaN(new Date(endDate).getTime()))) {
      return res.status(400).json({ message: "Date de fin requise pour un CDD." });
    }
    if (!proposedSalary || Number(proposedSalary) <= 0) {
      return res.status(400).json({ message: "Salaire proposé requis (> 0)." });
    }

    const driver = await Driver.findById(driverId).select("owner firstName lastName status proposeEmploi");
    if (!driver || driver.status !== "approved") {
      return res.status(404).json({ message: "Profil chauffeur introuvable ou non disponible." });
    }
    // Embauche : seulement un chauffeur que son partenaire propose à l'embauche
    // (exploitant, 24/12/2026) — c'est ce choix qui rend son CV obligatoire.
    if (!driver.proposeEmploi) {
      return res.status(400).json({ code: "EMBAUCHE_NON_PROPOSEE", message: "Ce chauffeur n'est pas proposé à l'embauche. Vous pouvez le réserver pour une course, une journée ou au mois." });
    }

    const request = await DriverEmployment.create({
      driver: driver._id,
      employer: req.user._id,
      employerInfo: {
        firstName: req.user.firstName,
        lastName:  req.user.lastName,
        email:     req.user.email,
        phone:     req.user.phone,
      },
      contractType,
      startDate,
      endDate: contractType === "cdd" ? endDate : null,
      proposedSalary,
      // Devise choisie, sinon celle du pays de l'employeur (lot 5b-2).
      currency: currency ? String(currency).toUpperCase() : await deviseDuPaysConnu(country || req.user?.country),
      workSchedule,
      missionDescription,
      location: { country: country || null, ville: ville || null },
      status: "pending",
      // Transmission DIRECTE au partenaire (décision de l'exploitant,
      // 2026-09-14 : aucun service n'attend plus une validation admin). La
      // revue admin reste possible a posteriori (adminReviewEmploymentRequest
      // pour rejeter, processEmploymentRequest pour le contrat).
      adminReview: { status: "forwarded", reviewedBy: null, reviewedAt: new Date() },
    });

    await notify(
      driver.owner,
      "employment_request",
      "💼 Nouvelle proposition d'embauche",
      `${req.user.firstName} ${req.user.lastName} propose un contrat ${contractType.toUpperCase()} à ${driver.firstName} ${driver.lastName}.`,
      "/vendor/dashboard"
    );
    dispatch.nouvelleDemandePartenaire(driver.owner, {
      demande:   "une proposition d'embauche",
      detail:    `${req.user.firstName} ${req.user.lastName} propose un contrat ${contractType.toUpperCase()} à ${driver.firstName} ${driver.lastName}`,
      reference: request._id.toString().slice(-8).toUpperCase(),
    }).catch(nonBloquant("driverEmploymentController"));
    notifyAdmins(
      "system",
      "💼 Nouvelle demande d'embauche (transmise au partenaire)",
      `${req.user.firstName} ${req.user.lastName} propose un contrat ${contractType.toUpperCase()} à ${driver.firstName} ${driver.lastName}.`,
      "/admin?tab=chauffeurs"
    ).catch(nonBloquant("driverEmploymentController"));

    res.status(201).json({ request });
  } catch (err) {
    logger.error("createEmploymentRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Mes demandes envoyées (client) ───────────────────────────────────────────
export const getMyEmploymentRequests = async (req, res) => {
  try {
    const requests = await DriverEmployment.find({ employer: req.user._id })
      .sort({ createdAt: -1 })
      .populate("driver", "firstName lastName profilePhoto title zone");
    res.json({ requests });
  } catch (err) {
    logger.error("getMyEmploymentRequests:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Demandes reçues pour mes chauffeurs (partenaire) ─────────────────────────
// N'inclut que les demandes transmises par l'admin (voir adminReview ci-dessus
// / adminForwardEmploymentRequest) — un partenaire ne voit jamais une demande
// encore en attente de validation admin, ni une demande rejetée par l'admin
// avant transmission.
export const getReceivedEmploymentRequests = async (req, res) => {
  try {
    const myDriverIds = await Driver.find({ owner: req.user._id }).limit(0).select("_id").lean();
    const requests = await DriverEmployment.find({
      driver: { $in: myDriverIds.map((d) => d._id) },
      "adminReview.status": "forwarded",
    })
      .sort({ createdAt: -1 })
      .populate("driver", "firstName lastName profilePhoto title")
      .populate("employer", "firstName lastName email phone");
    res.json({ requests });
  } catch (err) {
    logger.error("getReceivedEmploymentRequests:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Accepter / refuser une demande (partenaire propriétaire du chauffeur) ───
export const respondToEmploymentRequest = async (req, res) => {
  try {
    const { action, reason } = req.body; // action: "accept" | "decline"
    if (!["accept", "decline"].includes(action)) {
      return res.status(400).json({ message: "Action invalide (accept ou decline)." });
    }

    const request = await DriverEmployment.findById(req.params.id).populate("driver", "owner firstName lastName");
    if (!request) return res.status(404).json({ message: "Demande introuvable." });

    const ownerId = request.driver?.owner?.toString();
    if (!agitEnAdmin(req, "catalogue") && ownerId !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (request.status !== "pending") {
      return res.status(409).json({ message: "Cette demande a déjà été traitée." });
    }
    if (request.adminReview?.status !== "forwarded") {
      return res.status(409).json({ message: "Cette demande n'a pas encore été transmise par l'administration." });
    }

    request.status = action === "accept" ? "accepted" : "declined";
    request.declineReason = action === "decline" ? (reason || null) : null;
    request.respondedAt = new Date();
    await request.save();

    // Réponse à la proposition du client : type de transaction, l'e-mail part
    // même s'il a coupé « Rappels par e-mail » (voir TYPES_TRANSACTION).
    await notify(
      request.employer,
      "employment_response",
      action === "accept" ? "✅ Embauche acceptée" : "❌ Embauche refusée",
      action === "accept"
        ? `${request.driver.firstName} ${request.driver.lastName} a accepté votre proposition ${request.contractType.toUpperCase()}. Téléchargez le récapitulatif depuis votre tableau de bord.`
        : `${request.driver.firstName} ${request.driver.lastName} a décliné votre proposition. ${reason || ""}`,
      "/dashboard"
    );

    res.json({ request });
  } catch (err) {
    logger.error("respondToEmploymentRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Annuler une demande (client, tant qu'elle est en attente) ────────────────
export const cancelEmploymentRequest = async (req, res) => {
  try {
    const request = await DriverEmployment.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Demande introuvable." });
    if (request.employer.toString() !== req.user._id.toString() && !agitEnAdmin(req, "catalogue")) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (request.status !== "pending") {
      return res.status(409).json({ message: "Seule une demande en attente peut être annulée." });
    }
    request.status = "cancelled";
    await request.save();
    res.json({ request });
  } catch (err) {
    logger.error("cancelEmploymentRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Liste complète (admin, supervision) ──────────────────────────────────────
export const adminListEmploymentRequests = async (req, res) => {
  try {
    const { status, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const skip = (Math.max(Number(page), 1) - 1) * safeLimit;

    const [requests, total] = await Promise.all([
      DriverEmployment.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .populate("driver", "firstName lastName")
        .populate("employer", "firstName lastName email")
        .lean(),
      DriverEmployment.countDocuments(filter),
    ]);

    res.json({ requests, total, page: Number(page), pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("adminListEmploymentRequests:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Transmettre / rejeter une demande (admin, avant qu'elle n'atteigne le
// partenaire) ─────────────────────────────────────────────────────────────
// "forward" : la demande devient visible côté partenaire (voir
// getReceivedEmploymentRequests) et lui est notifiée comme une proposition de
// mission CDD/CDI — jamais avant ce point. "reject" : l'admin met fin à la
// demande de son propre chef, le partenaire n'en a jamais connaissance.
export const adminReviewEmploymentRequest = async (req, res) => {
  try {
    const { action, reason } = req.body; // action: "forward" | "reject"
    if (!["forward", "reject"].includes(action)) {
      return res.status(400).json({ message: "Action invalide (forward ou reject)." });
    }

    const request = await DriverEmployment.findById(req.params.id)
      .populate("driver", "owner firstName lastName")
      .populate("employer", "firstName lastName");
    if (!request) return res.status(404).json({ message: "Demande introuvable." });
    // Depuis la transmission directe (2026-09-14) une demande naît
    // « forwarded » : « forward » n'a plus rien à faire, mais un admin peut
    // encore retirer (« reject ») une demande tant que le partenaire n'y a
    // pas répondu.
    if (action === "forward" && request.adminReview?.status !== "pending") {
      return res.status(409).json({ message: "Cette demande a déjà été transmise au partenaire." });
    }
    if (action === "reject" && (request.adminReview?.status === "rejected" || request.status !== "pending")) {
      return res.status(409).json({ message: "Cette demande a déjà été traitée." });
    }

    request.adminReview.reviewedBy = req.user._id;
    request.adminReview.reviewedAt = new Date();

    if (action === "forward") {
      request.adminReview.status = "forwarded";
      await request.save();

      await notify(
        request.driver.owner,
        "system",
        "💼 Nouvelle proposition d'embauche",
        `${request.employer.firstName} ${request.employer.lastName} propose un contrat ${request.contractType.toUpperCase()} à ${request.driver.firstName} ${request.driver.lastName}.`,
        "/vendor/dashboard"
      );
    } else {
      request.adminReview.status = "rejected";
      request.adminReview.rejectionReason = reason?.trim() || null;
      request.status = "declined";
      request.declineReason = reason?.trim() || "Demande non retenue par l'administration.";
      request.respondedAt = new Date();
      await request.save();

      await notify(
        request.employer._id,
        "employment_response",
        "❌ Proposition d'embauche non retenue",
        `Votre proposition ${request.contractType.toUpperCase()} pour ${request.driver.firstName} ${request.driver.lastName} n'a pas été retenue par l'administration.${reason ? ` Motif : ${reason}` : ""}`,
        "/dashboard"
      );
    }

    res.json({ request });
  } catch (err) {
    logger.error("adminReviewEmploymentRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Télécharger le récapitulatif PDF (employeur, propriétaire du chauffeur ou admin) ─
export const downloadEmploymentContractPdf = async (req, res) => {
  try {
    const request = await DriverEmployment.findById(req.params.id)
      .populate("driver", "owner firstName lastName phone")
      .populate("employer", "firstName lastName");
    if (!request) return res.status(404).json({ message: "Demande introuvable." });

    const uid = req.user._id.toString();
    const isEmployer = request.employer?._id?.toString() === uid;
    const isDriverOwner = request.driver?.owner?.toString() === uid;
    if (!isEmployer && !isDriverOwner && !agitEnAdmin(req, "catalogue")) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    generateEmploymentContractPDF(request, res);
  } catch (err) {
    logger.error("downloadEmploymentContractPdf:", err);
    res.status(500).json({ message: "Erreur génération PDF." });
  }
};

// ── Traiter une demande acceptée (admin) : formaliser le contrat (clauses
// personnalisables) et l'envoyer automatiquement au partenaire ─────────────
// Distinct de respondToEmploymentRequest (décision accepter/refuser, côté
// partenaire) : ici l'admin finalise le document une fois l'accord de
// principe donné, avant transmission officielle.
export const processEmploymentRequest = async (req, res) => {
  try {
    const { contractConditions } = req.body;

    const request = await DriverEmployment.findById(req.params.id)
      .populate("driver", "owner firstName lastName")
      .populate("employer", "firstName lastName email");
    if (!request) return res.status(404).json({ message: "Demande introuvable." });
    if (request.status !== "accepted") {
      return res.status(409).json({ message: "Seule une demande acceptée par le chauffeur peut être traitée." });
    }

    request.contractConditions = contractConditions?.trim() || null;
    request.processedBy = req.user._id;
    request.processedAt = new Date();
    request.contractSentAt = new Date();
    await request.save();

    const driverOwnerId = request.driver?.owner;
    if (driverOwnerId) {
      await notify(
        driverOwnerId,
        "system",
        "📄 Contrat d'embauche disponible",
        `L'administration a finalisé le contrat ${request.contractType.toUpperCase()} pour ${request.driver.firstName} ${request.driver.lastName}. Téléchargez-le depuis votre tableau de bord.`,
        "/vendor/dashboard"
      );
    }

    res.json({ request });
  } catch (err) {
    logger.error("processEmploymentRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
