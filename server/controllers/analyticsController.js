import logger from "../utils/logger.js";
import Booking from "../models/Booking.js";
import IETransaction from "../models/IETransaction.js";
import User from "../models/User.js";
import { arrondirLocal, DEVISE_PAR_DEFAUT } from "../utils/montantLocal.js";
import { idsComptesDeTest, CLAUSE_HORS_STATISTIQUES } from "../utils/comptesDeTest.js";

// ── GET /api/analytics/admin ────────────────────────────────────────────────
// Vue "Analytics Avancé" de l'admin — construite entièrement à partir des
// données déjà collectées (Booking/IETransaction/User), aucune nouvelle
// collecte requise. Fenêtre glissante de 12 mois pour les tendances.
export const getAnalytics = async (req, res) => {
  try {
    const now   = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 11, 1); // 12 mois glissants
    // Comptes de test exclus (29/12/2026), comme la Direction et la Vue
    // d'ensemble : la courbe des inscriptions comptait les 12 comptes de test
    // et les administrateurs (46 « nouveaux comptes » pour 31 clients et
    // partenaires réels), les réservations de test entraient dans les tendances.
    const test = await idsComptesDeTest();
    const horsTest = test.length ? { client: { $nin: test } } : {};

    const [monthlyBookings, byCurrency, byType, byCountry, monthlyUsers, ieByStatus, ieMonthly] = await Promise.all([
      // Tendance mensuelle réservations : volume (toutes réservations créées,
      // reflète l'activité commerciale) + CA/commission (réservations
      // "completed" UNIQUEMENT — jamais pending/cancelled/disputed, sinon le
      // CA affiché ici divergeait du panneau "par devise" ci-dessous, qui lui
      // filtre déjà correctement sur "completed" ; bug réel corrigé en audit).
      Booking.aggregate([
        { $match: { ...horsTest, createdAt: { $gte: since } } },
        { $group: {
          // Lot 3b-2 (zéro conversion) : jamais de CA additionné entre devises.
          _id:        { y: { $year: "$createdAt" }, m: { $month: "$createdAt" }, devise: { $ifNull: ["$devise", "USD"] } },
          count:      { $sum: 1 },
          revenue:    { $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$montantTotal", 0] } },
          commission: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$commissionAmount", 0] } },
        } },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
      // Répartition par devise (commandes terminées uniquement — CA réel)
      Booking.aggregate([
        { $match: { ...horsTest, status: "completed" } },
        { $group: { _id: { $ifNull: ["$devise", "USD"] }, total: { $sum: "$montantTotal" }, count: { $sum: 1 } } },
        { $sort: { total: -1 } },
      ]),
      // Répartition par type de service
      Booking.aggregate([
        { $match: { ...horsTest, status: "completed" } },
        { $group: { _id: { type: "$type", devise: { $ifNull: ["$devise", "USD"] } }, total: { $sum: "$montantTotal" }, commission: { $sum: "$commissionAmount" }, count: { $sum: 1 } } },
        { $sort: { total: -1 } },
      ]),
      // Répartition par pays du CLIENT (d'où viennent nos utilisateurs actifs)
      Booking.aggregate([
        { $match: { status: "completed", client: { $ne: null, ...(test.length ? { $nin: test } : {}) } } },
        { $lookup: { from: "users", localField: "client", foreignField: "_id", as: "clientUser" } },
        { $unwind: "$clientUser" },
        { $group: { _id: { pays: { $ifNull: ["$clientUser.country", "—"] }, devise: { $ifNull: ["$devise", "USD"] } }, total: { $sum: "$montantTotal" }, count: { $sum: 1 } } },
        { $sort: { total: -1 } },
        { $limit: 15 },
      ]),
      // Croissance utilisateurs (nouveaux comptes / mois)
      User.aggregate([
        { $match: { ...CLAUSE_HORS_STATISTIQUES, role: { $in: ["client", "partenaire"] }, createdAt: { $gte: since } } },
        { $group: {
          _id:   { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
          count: { $sum: 1 },
        } },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
      // Import/Export — répartition par statut (volume actuel du pipeline)
      IETransaction.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 }, total: { $sum: "$finalOffer.totalAmount" } } },
      ]),
      // Import/Export — tendance mensuelle des transactions créées
      IETransaction.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: {
          _id:   { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
          count: { $sum: 1 },
        } },
        { $sort: { "_id.y": 1, "_id.m": 1 } },
      ]),
    ]);

    const monthKey = (y, m) => `${y}-${String(m).padStart(2, "0")}`;
    const fmtMonthly = (rows) => rows.map((r) => ({ month: monthKey(r._id.y, r._id.m), ...r, _id: undefined }));

    // Devise principale = celle du plus grand CA terminé (à défaut, la plus
    // fréquente) : la courbe de CA est dans cette devise, chaque autre devise
    // a la sienne (revenueParDevise). Le volume, lui, compte tout.
    const parMois = new Map();
    const revenueParDevise = {};
    for (const r of monthlyBookings) {
      const k = monthKey(r._id.y, r._id.m);
      const m = parMois.get(k) || { month: k, count: 0 };
      m.count += r.count;
      parMois.set(k, m);
      if (r.revenue || r.commission) (revenueParDevise[r._id.devise] ||= []).push({ month: k, revenue: arrondirLocal(r.revenue, r._id.devise), commission: arrondirLocal(r.commission, r._id.devise) });
    }
    const devise = byCurrency[0]?._id || Object.keys(revenueParDevise)[0] || DEVISE_PAR_DEFAUT;
    const duPrincipal = new Map((revenueParDevise[devise] || []).map((r) => [r.month, r]));
    const monthlyBookingsDevise = [...parMois.values()].map((m) => ({
      ...m, revenue: duPrincipal.get(m.month)?.revenue || 0, commission: duPrincipal.get(m.month)?.commission || 0, devise,
    }));

    res.json({
      period: { since, until: now },
      devise,
      monthlyBookings: monthlyBookingsDevise,
      revenueParDevise,
      monthlyUsers:    fmtMonthly(monthlyUsers),
      ieMonthly:       fmtMonthly(ieMonthly),
      byCurrency:      byCurrency.map((r) => ({ currency: r._id || "USD", total: arrondirLocal(r.total, r._id || "USD"), count: r.count })),
      // Une ligne par (type, devise) et (pays, devise) : jamais de somme entre devises.
      byType:          byType.map((r) => ({ type: r._id.type || "—", devise: r._id.devise, total: arrondirLocal(r.total, r._id.devise), commission: arrondirLocal(r.commission, r._id.devise), count: r.count })),
      byCountry:       byCountry.map((r) => ({ country: r._id.pays || "—", devise: r._id.devise, total: arrondirLocal(r.total, r._id.devise), count: r.count })),
      ieByStatus:      ieByStatus.map((r) => ({ status: r._id, count: r.count, total: r.total || 0 })),
    });
  } catch (err) {
    logger.error("getAnalytics:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
