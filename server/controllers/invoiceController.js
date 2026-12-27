import logger from "../utils/logger.js";
import { arrondirLocal } from "../utils/montantLocal.js";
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
import { bornesMois, elementsRegistre, emettreFacturesGroupe, regrouper } from "../services/finance/facturationCommissions.js";

// Une facture existe déjà (index unique {partner, businessId, year, month})
// pour cette combinaison — même situation que le check applicatif juste avant
// (race entre deux requêtes concurrentes, ou ancien index legacy encore
// présent en production tant que scripts/migrateInvoiceBusinessIndex.js n'a
// pas été exécuté). Distingue ce cas d'une vraie panne serveur : 409, pas 500.
function isDuplicateInvoiceError(err) {
  return err?.code === 11000;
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
    const { debut, fin } = bornesMois(month, year);
    const bookings = await Booking.find({
      $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }, { activity: { $in: activityIds } }, { part: { $in: partIds } }],
      status:    "completed",
      invoiced:  false,
      paidAt:    { $gte: debut, $lt: fin },
    }).limit(0).select("reference type transaction montantTotal commissionAmount commissionRate devise paidAt"); // facturation : jamais tronquée

    // Commissions de vente et d'import-export du partenaire, de cette entité.
    const registre = (await elementsRegistre({ debut, fin, partnerId }))
      .filter((r) => (r.businessId || null) === (businessId ? String(businessId) : null));

    if (bookings.length === 0 && registre.length === 0) {
      return res.status(404).json({ message: "Aucune transaction facturée à générer pour cette période." });
    }

    // Une facture par devise (exploitant, 13/12/2026) — jamais de conversion.
    const resultats = await emettreFacturesGroupe({ partnerId, businessId: businessId || null, month, year, reservations: bookings, registre });
    const invoices = resultats.filter((r) => r.status === "created").map((r) => r.invoice);
    if (!invoices.length) {
      const erreur = resultats.find((r) => r.status === "error");
      if (erreur) return res.status(500).json({ message: "Erreur serveur." });
      return res.status(409).json({ message: "Une facture existe déjà pour ce partenaire (et cette entité) sur cette période." });
    }
    const nbLignes = invoices.reduce((n, f) => n + f.lines.length, 0);
    res.status(201).json({
      invoice: invoices[0],
      invoices,
      message: invoices.length > 1
        ? `${invoices.length} factures générées (une par devise : ${invoices.map((f) => f.devise).join(", ")}), ${nbLignes} transaction(s).`
        : `Facture ${invoices[0].reference} générée avec ${nbLignes} transaction(s).`,
    });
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
  const { debut, fin } = bornesMois(month, year);

  // Réservations terminées du mois, non encore facturées.
  const bookings = await Booking.find({
    status:   "completed",
    invoiced: false,
    paidAt:   { $gte: debut, $lt: fin },
  }).limit(0) // facturation : jamais tronquée
    .populate("vehicle",  "owner business")
    .populate("driver",   "owner business")
    .populate("activity", "owner business")
    .populate("part",     "owner business");

  // Commissions de vente et d'import-export du registre (13/12/2026).
  const registre = await elementsRegistre({ debut, fin });

  // Une facture par (partenaire, entité) — un partenaire multi-entités reçoit
  // une facture PAR ENTITÉ (voir Invoice.businessId) — et par devise.
  const results = [];
  for (const g of regrouper(bookings, registre)) {
    results.push(...await emettreFacturesGroupe({ ...g, month, year }));
  }
  return { generated: results.filter((r) => r.status === "created").length, results: results.map((r) => { const { invoice: _facture, ...resume } = r; return resume; }) };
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
    // Une ligne par devise (zéro conversion, 2026-12-19) : additionner des DH
    // et des € donnait un total faux, que l'écran convertissait encore.
    const totaux = await Invoice.aggregate([
      { $match: { status: { $ne: "cancelled" } } },
      { $group: {
        _id: { $ifNull: ["$devise", "USD"] },
        n: { $sum: 1 },
        // Réglée = son total ; sinon la part confirmée (règlements partiels).
        paye: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$totalCommission", { $ifNull: ["$montantRegle", 0] }] } },
        reste: { $sum: { $cond: [{ $in: ["$status", ["pending", "partially_paid", "overdue"]] }, { $subtract: ["$totalCommission", { $ifNull: ["$montantRegle", 0] }] }, 0] } },
      } },
    ]);
    const parDevise = totaux
      .sort((x, y) => y.n - x.n)
      .map((t) => ({ devise: t._id, paye: arrondirLocal(t.paye, t._id), reste: arrondirLocal(t.reste, t._id) }));
    // totalPaid / totalPending : devise principale seule (compatibilité).
    const totalPaid    = parDevise[0]?.paye || 0;
    const totalPending = parDevise[0]?.reste || 0;

    res.json({ invoices, total, pages: Math.ceil(total / limit), totalPaid, totalPending, devise: parDevise[0]?.devise || null, parDevise });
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
    const { synchroniserRegistreFacture } = await import("../services/finance/facturationCommissions.js");
    await synchroniserRegistreFacture(invoice);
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
