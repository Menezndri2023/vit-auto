import logger from "../utils/logger.js";
import { arrondirLocal, formaterMontant } from "../utils/montantLocal.js";
import mongoose from "mongoose";
import Invoice from "../models/Invoice.js";
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver  from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import User    from "../models/User.js";
import Notification from "../models/Notification.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import { dispatch } from "../queue/index.js";
import { nonBloquant } from "../utils/nonBloquant.js";

// Clé de regroupement stable pour un couple (partenaire, entité) — "none" sert
// de bucket pour les véhicules/chauffeurs sans entité assignée (voir
// Invoice.businessId : null est une valeur d'index à part entière, mais ne
// peut pas servir de clé de Map JS de façon fiable mêlée à des ObjectId).
function groupKey(ownerId, businessId) {
  return `${ownerId}::${businessId || "none"}`;
}

// Une facture existe déjà (index unique {partner, businessId, year, month})
// pour cette combinaison — même situation que le check applicatif juste avant
// (race entre deux requêtes concurrentes, ou ancien index legacy encore
// présent en production tant que scripts/migrateInvoiceBusinessIndex.js n'a
// pas été exécuté). Distingue ce cas d'une vraie panne serveur : 409, pas 500.
function isDuplicateInvoiceError(err) {
  return err?.code === 11000;
}

// Envoi de la facture au partenaire : trace dans l'historique des relances
// (référentiel financier v1.0, §5.2 « notification à l'émission »).
function marquerEnvoyee(invoiceId) {
  return Invoice.updateOne({ _id: invoiceId }, { $set: { envoyeeLe: new Date() }, $push: { relances: { type: "emission", numero: 1, envoyeeLe: new Date() } } });
}

// ── Génération référence facture ───────────────────────────────────────────────
async function generateInvoiceReference(year) {
  const pattern = new RegExp(`^FACT-${year}-`);
  const count   = await Invoice.countDocuments({ reference: { $regex: pattern } });
  return `FACT-${year}-${String(count + 1).padStart(6, "0")}`;
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. GÉNÉRER FACTURE MENSUELLE PARTENAIRE (Admin ou auto)
// ═══════════════════════════════════════════════════════════════════════════════
export const generatePartnerInvoice = async (req, res) => {
  try {
    const { partnerId, month, year, businessId } = req.body;

    if (!partnerId || !month || !year) {
      return res.status(400).json({ message: "partnerId, month et year requis." });
    }
    if (!mongoose.Types.ObjectId.isValid(partnerId)) {
      return res.status(400).json({ message: "partnerId invalide." });
    }
    if (businessId && !mongoose.Types.ObjectId.isValid(businessId)) {
      return res.status(400).json({ message: "businessId invalide." });
    }

    // Vérifier que le partnerId correspond à un utilisateur partenaire réel
    const partner = await User.findById(partnerId).select("role isActive email firstName lastName");
    if (!partner || !["partenaire", "admin"].includes(partner.role)) {
      return res.status(404).json({ message: "Partenaire introuvable ou rôle invalide." });
    }
    if (!partner.isActive) {
      return res.status(403).json({ message: "Ce compte partenaire est inactif." });
    }

    // businessId optionnel — s'il est fourni, doit appartenir à ce partenaire
    // (IDOR sinon). S'il est omis, la facture couvre uniquement les
    // véhicules/chauffeurs SANS entité assignée (voir vehicleFilter plus bas) —
    // pas "tous les véhicules du partenaire" comme avant l'introduction du
    // multi-entité, sinon une transaction rattachée à une entité serait
    // facturée deux fois (une fois ici, une fois via sa propre entité).
    if (businessId) {
      const business = await PartnerBusiness.findOne({ _id: businessId, owner: partnerId }).select("_id").lean();
      if (!business) return res.status(400).json({ message: "Entreprise introuvable pour ce partenaire." });
    }

    // Vérifier si une facture existe déjà pour ce partenaire, cette entité et cette période
    const existing = await Invoice.findOne({ partner: partnerId, businessId: businessId || null, month, year });
    if (existing) {
      return res.status(409).json({ message: "Une facture existe déjà pour ce partenaire (et cette entité) sur cette période.", invoice: existing });
    }

    // Récupérer les véhicules et chauffeurs du partenaire, scopés à l'entité
    const vehicleFilter = { owner: partnerId, business: businessId || null };
    const driverFilter  = { owner: partnerId, business: businessId || null };
    // Activités et pièces facturées aussi : avant le 2026-10-05, seules les
    // commandes de véhicules et de chauffeurs entraient dans la facture
    // mensuelle — les commissions loisirs et pièces n'étaient jamais facturées.
    const [myVehicles, myDrivers, myActivities, myParts] = await Promise.all([
      Vehicle.find(vehicleFilter).limit(0).select("_id"),
      Driver.find(driverFilter).limit(0).select("_id"),
      Activity.find({ owner: partnerId, business: businessId || null }).limit(0).select("_id"),
      SparePart.find({ owner: partnerId, business: businessId || null }).limit(0).select("_id"),
    ]);
    const vehicleIds  = myVehicles.map((v) => v._id);
    const driverIds   = myDrivers.map((d) => d._id);
    const activityIds = myActivities.map((a) => a._id);
    const partIds     = myParts.map((p) => p._id);

    // Toutes les commandes terminées du mois, non encore facturées
    const startOfMonth = new Date(year, month - 1, 1);
    const endOfMonth   = new Date(year, month, 1);

    const bookings = await Booking.find({
      $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }, { activity: { $in: activityIds } }, { part: { $in: partIds } }],
      status:    "completed",
      invoiced:  false,
      paidAt:    { $gte: startOfMonth, $lt: endOfMonth },
    }).limit(0).select("reference type transaction montantTotal commissionAmount commissionRate devise paidAt"); // facturation : jamais tronquée

    if (bookings.length === 0) {
      return res.status(404).json({ message: "Aucune transaction facturée à générer pour cette période." });
    }

    // Construire les lignes de facture
    const lines = bookings.map((b) => ({
      booking:            b._id,
      bookingRef:         b.reference || b._id.toString(),
      serviceType:        b.type,
      montantTransaction: b.transaction?.finalAmount || b.montantTotal || 0,
      commissionRate:     b.commissionRate || 0,
      commissionAmount:   b.commissionAmount || 0,
      devise:             b.devise || "USD",
      completedAt:        b.paidAt,
    }));

    // Zéro conversion (lot 3b-2) : une facture est dans UNE devise, celle de
    // ses commandes. Des commandes en devises différentes (anciennes
    // commandes en USD, jusqu'à leur reprise au lot 5) ne sont jamais
    // additionnées : la génération est refusée, rien n'est marqué facturé.
    const devisesLignes = [...new Set(lines.map((l) => l.devise))];
    if (devisesLignes.length > 1) {
      return res.status(409).json({ code: "DEVISES_MULTIPLES", devises: devisesLignes, message: `Commandes en plusieurs devises (${devisesLignes.join(", ")}) sur cette période : facture non générée, aucune conversion n'est faite.` });
    }
    const totalCommission = arrondirLocal(lines.reduce((s, l) => s + l.commissionAmount, 0), devisesLignes[0]);

    const reference = await generateInvoiceReference(year);
    const dueDate   = new Date(year, month, 15);  // 15 du mois suivant

    const invoice = await Invoice.create({
      reference,
      partner: partnerId,
      businessId: businessId || null,
      month,
      year,
      lines,
      totalCommission,
      devise: devisesLignes[0],
      status: "pending",
      dueDate,
    });

    // Marquer les commandes comme facturées
    await Booking.updateMany(
      { _id: { $in: bookings.map((b) => b._id) } },
      { invoiced: true, invoice: invoice._id }
    );

    // Notifier le partenaire
    const invoiceNotif = {
      type:    "system",
      titre:   "📄 Nouvelle facture disponible",
      message: `Votre facture ${reference} de ${formaterMontant(totalCommission, invoice.devise)} est disponible. Échéance : ${dueDate.toLocaleDateString("fr-FR")}.`,
      lien:    "/vendor/dashboard",
    };
    const invoiceNotifDoc = await Notification.create({ user: partnerId, ...invoiceNotif }).catch(() => null);
    if (invoiceNotifDoc && global._io) {
      global._io.to(`user_${partnerId}`).emit("notification_new", {
        _id: invoiceNotifDoc._id, ...invoiceNotif, lu: false, createdAt: invoiceNotifDoc.createdAt,
      });
    }

    // Envoi email de la facture PDF en pièce jointe
    if (partner.email) {
      dispatch.partnerInvoiceReady(invoice, partner.email, partnerId, partner.firstName)
        .then(() => marquerEnvoyee(invoice._id))
        .catch(nonBloquant("invoiceController"));
    }

    res.status(201).json({ invoice, message: `Facture ${reference} générée avec ${lines.length} transaction(s).` });
  } catch (err) {
    if (isDuplicateInvoiceError(err)) {
      return res.status(409).json({ message: "Une facture existe déjà pour ce partenaire (et cette entité) sur cette période." });
    }
    logger.error("generatePartnerInvoice:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 2. GÉNÉRER LES FACTURES DE TOUS LES PARTENAIRES (Admin — fin de mois)
// ═══════════════════════════════════════════════════════════════════════════════
export const generateAllMonthlyInvoices = async (req, res) => {
  try {
    const { month, year } = req.body;
    if (!month || !year) return res.status(400).json({ message: "month et year requis." });
    res.json(await genererFacturesMensuelles(Number(month), Number(year)));
  } catch (err) {
    logger.error("generateAllMonthlyInvoices:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Cœur de la génération mensuelle, partagé par le bouton de l'administration
// et par la génération automatique (services/finance/facturationMensuelle.js,
// 2026-12-08). Idempotent : une facture existante pour (partenaire, entité,
// mois) n'est jamais refaite, et une réservation facturée n'est plus reprise.
export async function genererFacturesMensuelles(month, year) {
  const startOfMonth = new Date(year, month - 1, 1);
  const endOfMonth   = new Date(year, month, 1);

  // Trouver tous les partenaires avec des transactions complètes ce mois
  const bookings = await Booking.find({
    status:   "completed",
    invoiced: false,
    paidAt:   { $gte: startOfMonth, $lt: endOfMonth },
  }).limit(0) // facturation : jamais tronquée
    .populate("vehicle",  "owner business")
    .populate("driver",   "owner business")
    .populate("activity", "owner business")
    .populate("part",     "owner business");

  // Grouper par (partenaire, entité) — un partenaire multi-entités reçoit
  // une facture PAR ENTITÉ (voir Invoice.businessId), pas une seule facture
  // mélangeant toutes ses entités. "none" regroupe les véhicules/chauffeurs
  // sans entité assignée, exactement comme l'ancien comportement global
  // pour un partenaire n'utilisant pas le multi-entité.
  const byGroup = new Map();
  for (const b of bookings) {
    const source = b.vehicle || b.driver || b.activity || b.part;
    const ownerId = source?.owner?.toString();
    if (!ownerId) continue;
    const businessId = source?.business?.toString() || null;
    const key = groupKey(ownerId, businessId);
    if (!byGroup.has(key)) byGroup.set(key, { partnerId: ownerId, businessId, bookings: [] });
    byGroup.get(key).bookings.push(b);
  }

  const results = [];
  for (const { partnerId, businessId, bookings: pBookings } of byGroup.values()) {
    const existing = await Invoice.findOne({ partner: partnerId, businessId, month, year });
    if (existing) { results.push({ partnerId, businessId, status: "already_exists", reference: existing.reference }); continue; }

    const lines = pBookings.map((b) => ({
      booking:            b._id,
      bookingRef:         b.reference || b._id.toString(),
      serviceType:        b.type,
      montantTransaction: b.transaction?.finalAmount || b.montantTotal || 0,
      commissionRate:     b.commissionRate || 0,
      commissionAmount:   b.commissionAmount || 0,
      devise:             b.devise || "USD",
      completedAt:        b.paidAt,
    }));

    // Une seule devise par facture (voir generatePartnerInvoice).
    const devisesLignes = [...new Set(lines.map((l) => l.devise))];
    if (devisesLignes.length > 1) {
      results.push({ partnerId, businessId, status: "devises_multiples", devises: devisesLignes });
      continue;
    }
    const totalCommission = arrondirLocal(lines.reduce((s, l) => s + l.commissionAmount, 0), devisesLignes[0]);
    const reference       = await generateInvoiceReference(year);
    const dueDate         = new Date(year, month, 15);

    // Isolé dans son propre try/catch : une erreur sur UN groupe (partenaire,
    // entité) — notamment un doublon E11000 en cas de course avec une autre
    // requête concurrente — ne doit jamais interrompre la génération des
    // factures des autres groupes déjà en file.
    let invoice;
    try {
      invoice = await Invoice.create({
        reference,
        partner: partnerId,
        businessId,
        month,
        year,
        lines,
        totalCommission,
        devise: devisesLignes[0],
        status: "pending",
        dueDate,
      });
    } catch (err) {
      if (isDuplicateInvoiceError(err)) {
        results.push({ partnerId, businessId, status: "already_exists" });
        continue;
      }
      logger.error("generateAllMonthlyInvoices (groupe):", err);
      results.push({ partnerId, businessId, status: "error", message: err.message });
      continue;
    }

    await Booking.updateMany(
      { _id: { $in: pBookings.map((b) => b._id) } },
      { invoiced: true, invoice: invoice._id }
    );

    const batchInvoiceNotif = {
      type:    "system",
      titre:   "📄 Nouvelle facture disponible",
      message: `Votre facture ${reference} de ${formaterMontant(totalCommission, invoice.devise)} est disponible.`,
      lien:    "/vendor/dashboard",
    };
    const batchInvoiceNotifDoc = await Notification.create({ user: partnerId, ...batchInvoiceNotif }).catch(() => null);
    if (batchInvoiceNotifDoc && global._io) {
      global._io.to(`user_${partnerId}`).emit("notification_new", {
        _id: batchInvoiceNotifDoc._id, ...batchInvoiceNotif, lu: false, createdAt: batchInvoiceNotifDoc.createdAt,
      });
    }

    // Envoi email de la facture PDF en pièce jointe
    const partner = await User.findById(partnerId).select("email firstName");
    if (partner?.email) {
      dispatch.partnerInvoiceReady(invoice, partner.email, partnerId, partner.firstName)
        .then(() => marquerEnvoyee(invoice._id))
        .catch(nonBloquant("invoiceController"));
    }

    results.push({ partnerId, businessId, status: "created", reference, totalCommission, lines: lines.length });
  }

  return { generated: results.filter((r) => r.status === "created").length, results };
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. FACTURES DU PARTENAIRE CONNECTÉ
// ═══════════════════════════════════════════════════════════════════════════════
export const getMyInvoices = async (req, res) => {
  try {
    const filter = { partner: req.user._id };
    if (req.query.businessId && mongoose.Types.ObjectId.isValid(req.query.businessId)) {
      filter.businessId = req.query.businessId;
    }
    const invoices = await Invoice.find(filter)
      .sort({ year: -1, month: -1 })
      .populate("businessId", "companyName")
      .lean();
    res.json({ invoices });
  } catch (err) {
    logger.error("getMyInvoices:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 4. TOUTES LES FACTURES (ADMIN)
// ═══════════════════════════════════════════════════════════════════════════════
export const getAllInvoices = async (req, res) => {
  try {
    const { status, year, month, businessId, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (year)   filter.year   = Number(year);
    if (month)  filter.month  = Number(month);
    if (businessId && mongoose.Types.ObjectId.isValid(businessId)) filter.businessId = businessId;

    const [invoices, total] = await Promise.all([
      Invoice.find(filter)
        .sort({ year: -1, month: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(Number(limit))
        .populate("partner", "firstName lastName email phone")
        .populate("businessId", "companyName"),
      Invoice.countDocuments(filter),
    ]);

    // Totaux globaux — le payé est la somme des règlements CONFIRMÉS
    // (Invoice.montantRegle), règlements partiels compris ; le reste à
    // encaisser exclut les factures annulées et contestées. Avant le
    // 2026-11-28, une facture « paid » comptait pour son total et une facture
    // « overdue » n'entrait nulle part.
    const totaux = await Invoice.aggregate([
      { $match: { status: { $ne: "cancelled" } } },
      { $group: {
        _id: null,
        // Réglée = son total ; sinon la part confirmée (règlements partiels).
        paye: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$totalCommission", { $ifNull: ["$montantRegle", 0] }] } },
        reste: { $sum: { $cond: [{ $in: ["$status", ["pending", "partially_paid", "overdue"]] }, { $subtract: ["$totalCommission", { $ifNull: ["$montantRegle", 0] }] }, 0] } },
      } },
    ]);
    const totalPaid    = totaux[0]?.paye || 0;
    const totalPending = totaux[0]?.reste || 0;

    res.json({ invoices, total, pages: Math.ceil(total / limit), totalPaid, totalPending });
  } catch (err) {
    logger.error("getAllInvoices:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 5. MARQUER UNE FACTURE COMME PAYÉE (Admin)
// ═══════════════════════════════════════════════════════════════════════════════
export const markInvoicePaid = async (req, res) => {
  // Historique : ce bouton passait la facture à « payée » sans rien
  // consigner. Il enregistre désormais un règlement (circuit de
  // rapprochement unique, services/finance/reglementsVitAuto.js) pour le
  // reste dû — avec la référence bancaire et la source si l'écran les
  // transmet, sinon en « confirmation par l'administrateur ».
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: "Facture introuvable." });
    const { saisirReglement, chargerCible, etatCible } = await import("../services/finance/reglementsVitAuto.js");
    const cible = await chargerCible({ type: "facture_commission", id });
    if (cible.statut === "paid") return res.status(409).json({ message: "Cette facture est déjà payée." });
    const etat = await etatCible(cible);
    const body = req.body || {};
    const avecReference = Boolean(body.referenceBancaire || body.sourceRapprochement || body.preuve);
    const r = await saisirReglement({
      admin: req.user,
      cible: { type: "facture_commission", id },
      saisie: { montantConfirme: body.montantConfirme ?? etat.reste, deviseConfirmee: body.deviseConfirmee || cible.devise, ...body },
      sansReference: !avecReference,
    });
    if (body.notes) await Invoice.updateOne({ _id: id }, { $set: { notes: String(body.notes).slice(0, 1000) } });
    const invoice = await Invoice.findById(id).populate("partner", "firstName lastName email");
    res.json({ invoice, etat: r.etat, message: invoice.status === "paid" ? "Facture réglée." : `Règlement enregistré. Reste dû : ${r.etat.reste} ${r.etat.devise}.` });
  } catch (err) {
    if (err?.name === "ReglementError") return res.status(err.status).json({ message: err.message, code: err.code });
    logger.error("markInvoicePaid:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 5 bis. CONTESTER, ANNULER OU ROUVRIR UNE FACTURE (Admin)
// ═══════════════════════════════════════════════════════════════════════════════
// Contestée : gelée (ni déclaration ni imputation) jusqu'à décision.
// Annulée : la somme n'est plus exigée ; les commandes restent rattachées à la
// facture (aucune refacturation automatique). Refusée dès qu'un règlement
// confirmé existe : on n'annule pas une facture déjà en partie encaissée.
// Rouvrir : retour au statut calculé d'après les règlements.
export const changerStatutFacture = async (req, res) => {
  try {
    const { id } = req.params;
    const { statut, motif } = req.body || {};
    if (!["disputed", "cancelled", "reouverte"].includes(statut)) return res.status(400).json({ message: "Statut attendu : disputed, cancelled ou reouverte." });
    const m = String(motif || "").trim();
    if (m.length < 5) return res.status(400).json({ message: "Le motif est obligatoire (5 caractères au moins)." });
    const invoice = await Invoice.findById(id);
    if (!invoice) return res.status(404).json({ message: "Facture introuvable." });
    if (invoice.status === "paid") return res.status(409).json({ message: "Facture réglée : elle ne se conteste ni ne s'annule." });
    if (invoice.status === "cancelled") return res.status(409).json({ message: "Facture annulée : décision définitive." });
    if (statut === "cancelled" && (invoice.montantRegle || 0) > 0) {
      return res.status(409).json({ message: "Un règlement est déjà imputé sur cette facture : enregistrez d'abord son remboursement (Finance › Paiements) pour pouvoir l'annuler." });
    }
    const avant = invoice.status;
    if (statut === "reouverte") {
      if (invoice.status !== "disputed") return res.status(409).json({ message: "Seule une facture contestée se rouvre." });
      invoice.status = "pending";
      const { statutFacture } = await import("../services/finance/reglementsVitAuto.js");
      invoice.status = statutFacture(invoice, invoice.montantRegle || 0);
    } else {
      invoice.status = statut;
    }
    invoice.decisionStatut = { statut, motif: m.slice(0, 500), par: req.user._id, le: new Date() };
    await invoice.save();
    const { logAction } = await import("../middleware/auditLog.js");
    await logAction(req, `invoice.${statut}`, "Invoice", invoice._id, { before: avant, after: invoice.status, motif: m });
    const libelles = { disputed: "contestée", cancelled: "annulée", reouverte: "rouverte" };
    await Notification.create({
      user: invoice.partner, type: "invoice_available",
      titre: `Facture ${invoice.reference} ${libelles[statut]}`,
      message: `Votre facture ${invoice.reference} est ${libelles[statut]} : ${m}`,
      lien: "/vendor/dashboard?tab=finances",
    }).catch(() => null);
    res.json({ invoice, message: `Facture ${libelles[statut]}.` });
  } catch (err) {
    logger.error("changerStatutFacture:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 6. TRANSACTIONS PARTENAIRE (pour onglet Transactions)
// ═══════════════════════════════════════════════════════════════════════════════
export const getPartnerTransactions = async (req, res) => {
  try {
    const [myVehicles, myDrivers] = await Promise.all([
      Vehicle.find({ owner: req.user._id }).limit(0).select("_id"),
      Driver.find({ owner: req.user._id }).limit(0).select("_id"),
    ]);
    const vehicleIds = myVehicles.map((v) => v._id);
    const driverIds  = myDrivers.map((d) => d._id);

    const bookings = await Booking.find({
      $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }],
      status: { $in: ["completed", "disputed", "waiting_client_validation", "transaction_concluded", "transaction_not_concluded"] },
    })
      .sort({ updatedAt: -1 })
      .select("reference type status montantTotal commissionAmount commissionRate partnerPayout transaction clientInfo paidAt updatedAt invoiced devise")
      .lean();

    res.json({ transactions: bookings });
  } catch (err) {
    logger.error("getPartnerTransactions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 7. COMMISSIONS ADMIN — vue globale
// ═══════════════════════════════════════════════════════════════════════════════
export const getAdminCommissions = async (req, res) => {
  try {
    const { year, month } = req.query;
    const filter = { status: "completed" };
    if (year || month) {
      const y = year ? Number(year) : new Date().getFullYear();
      const m = month ? Number(month) - 1 : 0;
      const start = month ? new Date(y, m, 1) : new Date(y, 0, 1);
      const end   = month ? new Date(y, m + 1, 1) : new Date(y + 1, 0, 1);
      filter.paidAt = { $gte: start, $lt: end };
    }

    const bookings = await Booking.find(filter)
      .select("reference type commissionAmount commissionRate partnerPayout montantTotal transaction clientInfo paidAt devise invoiced")
      .populate("vehicle",  "title owner")
      .populate("driver",   "firstName lastName owner")
      .populate("activity", "title owner")
      .populate("part",     "title owner")
      .sort({ paidAt: -1 })
      .lean();

    // Totaux par devise (zéro conversion) ; totalCommissions / totalTransactions
    // = devise principale (la plus fréquente), le reste dans parDevise.
    const acc = {};
    for (const b of bookings) {
      const d = b.devise || "USD";
      const e = acc[d] || (acc[d] = { devise: d, count: 0, totalCommissions: 0, totalTransactions: 0 });
      e.count += 1;
      e.totalCommissions += b.commissionAmount || 0;
      e.totalTransactions += b.transaction?.finalAmount || b.montantTotal || 0;
    }
    const parDevise = Object.values(acc).sort((a, b) => b.count - a.count).map((e) => ({
      ...e, totalCommissions: arrondirLocal(e.totalCommissions, e.devise), totalTransactions: arrondirLocal(e.totalTransactions, e.devise),
    }));
    const p0 = parDevise[0] || { totalCommissions: 0, totalTransactions: 0, devise: null };

    res.json({ bookings, totalCommissions: p0.totalCommissions, totalTransactions: p0.totalTransactions, devise: p0.devise, parDevise, count: bookings.length });
  } catch (err) {
    logger.error("getAdminCommissions:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
