import logger from "../utils/logger.js";
import ServiceRequest, { SERVICE_REQUEST_CATEGORIES, SERVICES_SUSPENDUS } from "../models/ServiceRequest.js";
import Notification from "../models/Notification.js";
import { getServiceConfig } from "../services/pricingEngine.js";

const CATEGORIES_LOGISTIQUE = ["transport", "transit", "douanes"];
import { generateGenericReceiptPDF } from "../utils/pdfGenerator.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { signalerNonBloquant } from "../utils/nonBloquant.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import User from "../models/User.js";
import { arrondirLocal, formaterMontant, deviseDuPays } from "../utils/montantLocal.js";
import { deviseDestination } from "../utils/deviseImport.js";

// Devise du pays du client : CountryConfig, sinon table des devises connues
// (CI → FCFA même sans fiche pays), sinon DH (plateforme marocaine d'abord).
const deviseClient = async (pays) => (await deviseDestination(pays).catch(() => null)) || deviseDuPays(pays);
const CATEGORY_LABELS = {
  inspection:      "Inspection indépendante",
  transport:       "Transport international",
  transit:         "Transit",
  douanes:         "Douanes",
  immatriculation: "Immatriculation",
  garantie:        "Garantie",
  financement:     "Financement",
  change_devises:  "Change de devises",
  sequestre:       "Séquestre / Escrow",
};

async function notify(userId, titre, message, lien = "/services") {
  try {
    // `lien` renseigné : sans lui, un clic sur la notification dans la cloche
    // ne produisait rien (NotificationBell ne navigue que si `lien` existe).
    const notif = await Notification.create({ user: userId, titre, message, type: "system", lien });
    // Voir insuranceController.notify — même correctif (mauvais nom d'événement
    // + payload partiel, bug réel trouvé en audit).
    if (global._io) {
      global._io.to(`user_${userId}`).emit("notification_new", {
        _id: notif._id, type: "system", titre, message, lien, lu: false, createdAt: notif.createdAt,
      });
    }
  } catch (err) { signalerNonBloquant("serviceRequestController", err); }
}

// ── POST /api/service-requests ───────────────────────────────────────────────
export const createRequest = async (req, res) => {
  try {
    const { category, vehicle, vehicleInfo, details, notes } = req.body;
    if (!SERVICE_REQUEST_CATEGORIES.includes(category)) {
      return res.status(400).json({ message: `Catégorie invalide. Attendu : ${SERVICE_REQUEST_CATEGORIES.join(", ")}.` });
    }
    if (SERVICES_SUSPENDUS.includes(category)) {
      return res.status(403).json({ message: "Ce service n'est pas disponible : il exige un prestataire agréé, qui n'est pas encore en place.", code: "SERVICE_SUSPENDU" });
    }
    const request = await ServiceRequest.create({
      client: req.user._id,
      category,
      vehicle: vehicle || null,
      vehicleInfo: (vehicleInfo || "").slice(0, 300),
      details: await detailsEnDevise(details, req.user, category),
      notes: (notes || "").slice(0, 1000),
    });

    // ── Notifier les admins (non bloquant) ───────────────────────────────
    // Bug réel corrigé (audit) : aucune notification admin n'existait à la
    // création d'une demande de service — contrairement à tous les autres
    // flux de soumission (véhicule, chauffeur, KYC, certification...), l'admin
    // ne découvrait la demande qu'en rechargeant manuellement l'onglet dédié.
    notifyAdmins(
      "system",
      "🛠️ Nouvelle demande de service",
      `${req.user.firstName || ""} ${req.user.lastName || ""} a soumis une demande "${CATEGORY_LABELS[category] || category}".`,
      "/admin",
    ).catch((err) => logger.error("notifyAdmins createServiceRequest (non bloquant) :", err.message));

    res.status(201).json({ request });
  } catch (err) {
    logger.error("createServiceRequest:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/service-requests/mine ───────────────────────────────────────────
export const getMyRequests = async (req, res) => {
  try {
    const requests = await ServiceRequest.find({ client: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ requests });
  } catch {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Montants saisis par le client (montant à financer, valeur déclarée…) :
// dans la devise de son pays, qui les accompagne (lot 5a, zéro conversion).
async function detailsEnDevise(details, user, category) {
  const d = details && typeof details === "object" && !Array.isArray(details) ? { ...details } : {};
  // Change de devises (suspendu) : sa devise source est saisie par le client.
  if (category === "change_devises") return d;
  delete d.devise;
  if (["amount", "vehicleValue"].some((k) => d[k] !== undefined && d[k] !== "")) d.devise = await deviseClient(user?.country);
  return d;
}

// ── GET /api/service-requests/admin/list ─────────────────────────────────────
export const getAllRequests = async (req, res) => {
  try {
    const { status, category } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (category) filter.category = category;
    const requests = await ServiceRequest.find(filter)
      .populate("client",  "firstName lastName email phone")
      .populate("vehicle", "title marque modele")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    // Devise dans laquelle l'admin saisit le devis : celle du pays du client.
    const clients = await User.find({ _id: { $in: requests.map((r) => r.client?._id).filter(Boolean) } }).select("country").lean();
    const paysDe = new Map(clients.map((u) => [String(u._id), u.country]));
    const devises = new Map();
    for (const r of requests) {
      const pays = paysDe.get(String(r.client?._id)) || null;
      if (!devises.has(pays)) devises.set(pays, await deviseClient(pays));
      r.deviseClient = devises.get(pays);
    }
    res.json({ requests });
  } catch (err) {
    logger.error("getAllServiceRequests:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/service-requests/:id/decision (admin) ─────────────────────────
export const setDecision = async (req, res) => {
  try {
    const { status, quotedAmount, note } = req.body;
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Décision invalide." });
    }
    const request = await ServiceRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Demande introuvable." });
    if (status === "approved" && SERVICES_SUSPENDUS.includes(request.category)) {
      return res.status(409).json({ message: "Service suspendu (activité soumise à agrément) : la demande ne peut qu'être refusée.", code: "SERVICE_SUSPENDU" });
    }
    // Une décision déjà payée ne doit jamais être rejouée — sinon le montant/
    // la commission peuvent être réécrits (voire annulés) après encaissement,
    // sans que completePayment() (qui ne vérifie que isPaid) ne s'en aperçoive.
    if (request.isPaid) {
      return res.status(409).json({ message: "Cette demande est déjà payée — décision non modifiable." });
    }

    request.status = status;
    // Devise du devis : celle du pays du client (lot 5a, zéro conversion).
    const client = await User.findById(request.client).select("country").lean().catch(() => null);
    const devise = await deviseClient(client?.country);
    if (status === "approved") {
      const amount = Number(quotedAmount) || 0;
      request.quotedAmount = amount;
      request.quotedCurrency = devise;
      request.quotedAmountUSD = null;
      const svc = await getServiceConfig(request.category);
      // Logistique (transport, transit, douanes) : mise en relation GRATUITE
      // (exploitant, 2026-10-27, modèle FREE_REFERRAL). Aucune commission ni
      // frais, quel que soit le réglage de PricingConfig.services — un taux
      // saisi par erreur dans l'admin ne doit pas facturer un transport.
      if (CATEGORIES_LOGISTIQUE.includes(request.category)) {
        request.commission = { rate: 0, amount: 0, devise };
      } else if (svc?.enabled) {
        const rate = svc.commissionRate || 0;
        // Seul le taux s'applique au devis dans la devise du client — l'ancien
        // frais fixe en dollars est supprimé (lot 5b-1, 2026-12-04).
        request.commission = { rate, amount: arrondirLocal(amount * rate, devise), devise };
      } else {
        request.commission = { rate: null, amount: null, devise: null };
      }
    } else {
      request.quotedAmount = null;
      request.quotedCurrency = null;
      request.quotedAmountUSD = null;
      request.commission = { rate: null, amount: null, devise: null };
    }
    request.decisionNote = note || null;
    request.decisionAt   = new Date();
    request.decisionBy   = req.user._id;
    await request.save();

    const label = CATEGORY_LABELS[request.category] || request.category;
    const title = status === "approved" ? "✅ Demande approuvée" : "❌ Demande refusée";
    let quoteMsg = "";
    if (status === "approved" && request.quotedAmount) {
      quoteMsg = ` Devis proposé : ${formaterMontant(request.quotedAmount, request.quotedCurrency)}.`;
    }
    await notify(request.client, title, `Votre demande "${label}" a été traitée.${quoteMsg}${note ? ` Note : ${note}` : ""}`);

    res.json({ success: true, request });
  } catch (err) {
    logger.error("setServiceRequestDecision:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/service-requests/:id/receipt — reçu PDF du devis payé ──────────
// Même manque que l'assurance : aucun reçu n'existait pour un devis de
// service payé (inspection, transport, douanes...). Trouvé en audit.
export const getRequestReceipt = async (req, res) => {
  try {
    const request = await ServiceRequest.findById(req.params.id).populate("client", "firstName lastName email");
    if (!request) return res.status(404).json({ message: "Demande introuvable." });
    if (!agitEnAdmin(req, "finance") && request.client._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Accès refusé." });
    }
    if (!request.isPaid) return res.status(409).json({ message: "Ce devis n'a pas encore été payé." });

    generateGenericReceiptPDF({
      reference:   `VIT-SRV-${request._id.toString().slice(-8).toUpperCase()}`,
      title:       `Service — ${CATEGORY_LABELS[request.category] || request.category}`,
      clientName:  `${request.client.firstName} ${request.client.lastName}`,
      clientEmail: request.client.email,
      amount:      request.quotedAmount ?? request.quotedAmountUSD,
      currency:    request.quotedAmount != null ? request.quotedCurrency : "USD",
      paidAt:      request.paidAt,
      method:      "Paiement en ligne",
    }, res);
  } catch (err) {
    logger.error("getServiceRequestReceipt:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
