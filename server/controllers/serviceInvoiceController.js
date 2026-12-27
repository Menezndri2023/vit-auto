import logger from "../utils/logger.js";
import ServiceInvoice from "../models/ServiceInvoice.js";
import Payment from "../models/Payment.js";
import Notification from "../models/Notification.js";

// ── Émettre la facture de prestation au partenaire (appelé depuis
// bookingController dès qu'une commande passe à "completed", aux 5 endroits
// qui déclenchent déjà schedulePostServiceSurvey) — non bloquant, jamais
// appelé directement en HTTP. Idempotent : Booking.review-like, une seule
// facture par commande (index unique sur `booking`).
export async function issueServiceInvoice(booking) {
  try {
    let ownerId = booking.vehicle?.owner?._id || booking.vehicle?.owner || booking.driver?.owner?._id || booking.driver?.owner
      || booking.activity?.owner?._id || booking.activity?.owner || booking.part?.owner?._id || booking.part?.owner;
    // Activité ou pièce non peuplée par l'appelant : on retrouve le vendeur.
    // Avant le 2026-10-05, aucune facture de prestation n'était émise pour les
    // loisirs et les pièces (propriétaire cherché sur véhicule/chauffeur seuls).
    if (!ownerId && (booking.activity || booking.part)) {
      const { default: Modele } = booking.activity ? await import("../models/Activity.js") : await import("../models/SparePart.js");
      const ref = booking.activity?._id || booking.activity || booking.part?._id || booking.part;
      ownerId = (await Modele.findById(ref).select("owner").lean())?.owner || null;
    }
    if (!ownerId) return;

    const existing = await ServiceInvoice.findOne({ booking: booking._id }).select("_id").lean();
    if (existing) return; // déjà émise (relance possible du même statut "completed")

    // Résolution du moyen de paiement réellement utilisé — priorité au
    // règlement manuel enregistré par le partenaire (transaction.paymentMethod,
    // couvre notamment les espèces), sinon le Payment en ligne lié.
    let paymentMethod = booking.transaction?.paymentMethod || null;
    if (!paymentMethod && booking.payment) {
      const pay = await Payment.findById(booking.payment).select("method").lean();
      paymentMethod = pay?.method || null;
    }

    const grossAmount = booking.transaction?.finalAmount ?? booking.montantTotal ?? 0;
    const year = new Date().getFullYear();
    // Compteur atomique amorcé sur le plus grand numéro (28/12/2026) : le
    // « nombre + 1 » pouvait redonner un numéro pris et faire échouer le
    // récapitulatif (index unique) — le partenaire ne le recevait pas.
    const { prochainNumero, formatReference } = await import("../utils/sequence.js");
    const { plusGrandNumero } = await import("../services/finance/facturationCommissions.js");
    const reference = formatReference("VIT-SRV", year, await prochainNumero(`recap-${year}`, () => plusGrandNumero(ServiceInvoice, `VIT-SRV-${year}`)));

    const invoice = await ServiceInvoice.create({
      booking:          booking._id,
      reference,
      partner:          ownerId,
      serviceType:      booking.type,
      bookingReference: booking.reference,
      grossAmount,
      commissionRate:   booking.commissionRate || 0,
      commissionAmount: booking.commissionAmount || 0,
      netPayout:        booking.partnerPayout ?? Math.max(grossAmount - (booking.commissionAmount || 0), 0),
      currency:         booking.devise || "USD",
      paymentMethod,
      serviceCompletedAt: new Date(),
      sentAt: new Date(),
    });

    const svcInvoiceNotif = {
      type: "invoice_available",
      titre: "🧾 Récapitulatif de prestation disponible",
      message: `Récapitulatif ${reference} pour la commande ${booking.reference || ""} — commission due à VIT AUTO : ${Number(invoice.commissionAmount || 0).toLocaleString("fr-FR")} ${invoice.currency}, reportée sur votre facture mensuelle.`,
      lien: "/vendor/dashboard?tab=finances",
    };
    const svcInvoiceNotifDoc = await Notification.create({ user: ownerId, ...svcInvoiceNotif }).catch(() => null);
    if (svcInvoiceNotifDoc && global._io) {
      global._io.to(`user_${ownerId}`).emit("notification_new", {
        _id: svcInvoiceNotifDoc._id, ...svcInvoiceNotif, lu: false, createdAt: svcInvoiceNotifDoc.createdAt,
      });
    }
  } catch (err) {
    logger.error("issueServiceInvoice (non bloquant):", err.message);
  }
}

// ── Mes factures de prestation (partenaire) ──────────────────────────────────
export const getMyServiceInvoices = async (req, res) => {
  try {
    const invoices = await ServiceInvoice.find({ partner: req.user._id })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json({ invoices });
  } catch (err) {
    logger.error("getMyServiceInvoices:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Toutes les factures de prestation (admin) ────────────────────────────────
export const getAllServiceInvoices = async (req, res) => {
  try {
    const { page = 1, limit = 30, partnerId } = req.query;
    const filter = {};
    if (partnerId) filter.partner = partnerId;
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const skip = (Math.max(Number(page), 1) - 1) * safeLimit;

    const [invoices, total] = await Promise.all([
      ServiceInvoice.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .populate("partner", "firstName lastName email")
        .lean(),
      ServiceInvoice.countDocuments(filter),
    ]);

    res.json({ invoices, total, page: Number(page), pages: Math.ceil(total / safeLimit) });
  } catch (err) {
    logger.error("getAllServiceInvoices:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
