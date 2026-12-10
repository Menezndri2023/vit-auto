import logger from "../utils/logger.js";
import InsuranceRequest from "../models/InsuranceRequest.js";
import Notification from "../models/Notification.js";
import { getServiceConfig } from "../services/pricingEngine.js";
import { arrondirLocal } from "../utils/montantLocal.js";
import { deviseDuPaysConnu } from "../utils/deviseImport.js";
import { generateGenericReceiptPDF } from "../utils/pdfGenerator.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { signalerNonBloquant } from "../utils/nonBloquant.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
async function notify(userId, titre, message, lien = "/insurance-request") {
  try {
    // `lien` renseigné : sans lui, un clic sur la notification dans la cloche
    // ne produisait rien (NotificationBell ne navigue que si `lien` existe).
    const notif = await Notification.create({ user: userId, titre, message, type: "system", lien });
    // "notification_new" (pas "notification") : c'est le seul événement écouté
    // côté client (NotificationContext.jsx) — payload complet requis, le
    // dédoublonnage frontend compare payload._id (bug réel trouvé en audit :
    // ce helper émettait le mauvais nom d'événement avec un payload partiel).
    if (global._io) {
      global._io.to(`user_${userId}`).emit("notification_new", {
        _id: notif._id, type: "system", titre, message, lien, lu: false, createdAt: notif.createdAt,
      });
    }
  } catch (err) { signalerNonBloquant("insuranceController", err); }
}

// ── POST /api/insurance ─────────────────────────────────────────────────────
export const createRequest = async (req, res) => {
  try {
    const { type, vehicle, vehicleInfo, coveragePeriodMonths, notes } = req.body;
    if (!["auto", "location", "import_export"].includes(type)) {
      return res.status(400).json({ message: "Type d'assurance invalide." });
    }
    const request = await InsuranceRequest.create({
      client: req.user._id,
      type,
      vehicle: vehicle || null,
      vehicleInfo: (vehicleInfo || "").slice(0, 300),
      coveragePeriodMonths: Number(coveragePeriodMonths) || 12,
      notes: (notes || "").slice(0, 1000),
      // Prime à venir dans la devise du pays du client (lot 5b-2), jamais USD par défaut.
      devise: await deviseDuPaysConnu(req.user?.country),
    });

    // ── Notifier les admins (non bloquant) ───────────────────────────────
    // Bug réel corrigé (audit) : aucune notification admin n'existait à la
    // création d'une demande d'assurance — même angle mort que
    // serviceRequestController.createRequest.
    notifyAdmins(
      "system",
      "🛡️ Nouvelle demande d'assurance",
      `${req.user.firstName || ""} ${req.user.lastName || ""} a soumis une demande d'assurance (${type}).`,
      "/admin?tab=assurance",
    ).catch((err) => logger.error("notifyAdmins createInsuranceRequest (non bloquant) :", err.message));

    res.status(201).json({ request });
  } catch (err) {
    logger.error("createInsuranceRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/insurance/mine ──────────────────────────────────────────────────
export const getMyRequests = async (req, res) => {
  try {
    const requests = await InsuranceRequest.find({ client: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ requests });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/insurance/admin/list ────────────────────────────────────────────
export const getAllRequests = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};
    if (status) filter.status = status;
    const requests = await InsuranceRequest.find(filter)
      .populate("client",  "firstName lastName email phone")
      .populate("vehicle", "title marque modele")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json({ requests });
  } catch (err) {
    logger.error("getAllInsuranceRequests:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/insurance/:id/decision (admin) ────────────────────────────────
export const setDecision = async (req, res) => {
  try {
    const { status, premium, devise, note } = req.body;
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Décision invalide." });
    }
    const request = await InsuranceRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Demande introuvable." });
    // Une décision déjà payée ne doit jamais être rejouée — même raison que
    // serviceRequestController.setDecision.
    if (request.isPaid) {
      return res.status(409).json({ message: "Cette demande est déjà payée — décision non modifiable." });
    }

    request.status       = status;
    request.premium       = status === "approved" ? (Number(premium) || null) : null;
    request.devise         = devise || request.devise;
    if (status === "approved" && request.premium) {
      const svc = await getServiceConfig("assurance");
      request.commission = svc?.enabled
        // Commission dans la devise de la prime : seul le taux s'applique —
        // l'ancien frais fixe en dollars est supprimé (lot 5b-1, 2026-12-04).
        ? { rate: svc.commissionRate || 0, amount: arrondirLocal(request.premium * (svc.commissionRate || 0), request.devise || "MAD") }
        : { rate: null, amount: null };
    } else {
      request.commission = { rate: null, amount: null };
    }
    request.decisionNote  = note || null;
    request.decisionAt    = new Date();
    request.decisionBy    = req.user._id;
    await request.save();

    const label = status === "approved" ? "✅ Assurance approuvée" : "❌ Demande d'assurance refusée";
    const premiumMsg = status === "approved" && request.premium ? ` Prime proposée : ${Number(request.premium).toLocaleString("fr-FR")} ${request.devise}.` : "";
    await notify(request.client, label, `Votre demande d'assurance a été traitée.${premiumMsg}${note ? ` Note : ${note}` : ""}`);

    res.json({ success: true, request });
  } catch (err) {
    logger.error("setInsuranceDecision:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/insurance/:id/receipt — reçu PDF de la prime payée ─────────────
// Aucun reçu n'existait pour un paiement d'assurance (contrairement aux
// bookings, voir generateReceiptPDF) — manque réel trouvé en audit.
export const getRequestReceipt = async (req, res) => {
  try {
    const request = await InsuranceRequest.findById(req.params.id).populate("client", "firstName lastName email");
    if (!request) return res.status(404).json({ message: "Demande introuvable." });
    if (!agitEnAdmin(req, "finance") && request.client._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!request.isPaid) return res.status(409).json({ message: "Cette prime n'a pas encore été payée." });

    generateGenericReceiptPDF({
      reference:   `VIT-ASS-${request._id.toString().slice(-8).toUpperCase()}`,
      title:       `Assurance — ${request.type === "auto" ? "Automobile" : request.type === "location" ? "Location" : "Import/Export"}`,
      clientName:  `${request.client.firstName} ${request.client.lastName}`,
      clientEmail: request.client.email,
      amount:      request.premium,
      currency:    request.devise,
      paidAt:      request.paidAt,
      method:      "Paiement en ligne",
    }, res);
  } catch (err) {
    logger.error("getInsuranceReceipt:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
