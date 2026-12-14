import mongoose from "mongoose";
import logger from "../utils/logger.js";
import CommissionLedger from "../models/CommissionLedger.js";

// ── GET /api/commission-ledger/mine — partenaire connecté ────────────────────
// Bug réel corrigé (audit) : un partenaire n'avait aucun moyen de savoir ce
// qui lui était réellement dû vs déjà versé — getPartnerStats se contentait
// de sommer partnerPayout sur les commandes "completed", sans jamais
// distinguer un virement réellement exécuté d'un montant encore en attente.
export const getMyPayouts = async (req, res) => {
  try {
    const { status, sens, page = 1, limit = 30 } = req.query;
    const filter = { partnerId: req.user._id };
    if (status) filter.status = status;
    // Deux sens d'argent dans le même registre (audit du 2026-11-06) : les
    // lignes « platform_fee » sont des commissions DUES PAR le partenaire à
    // VIT AUTO (vente via demande d'essai, vente export en règlement direct),
    // les autres des reversements que VIT AUTO lui devrait. Tout était sommé
    // dans « En attente de virement » : une commission de 350 USD à payer se
    // lisait comme 350 USD à recevoir. Même séparation que adminListPayouts.
    if (sens === "reversements") filter.type = { $ne: "platform_fee" };
    else if (sens === "creances") filter.type = "platform_fee";

    const skip = (Number(page) - 1) * Number(limit);
    const [entries, total, sums] = await Promise.all([
      CommissionLedger.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Math.min(Number(limit), 100))
        .lean(),
      CommissionLedger.countDocuments(filter),
      CommissionLedger.aggregate([
        { $match: { partnerId: req.user._id } },
        { $group: { _id: { status: "$status", creance: { $eq: ["$type", "platform_fee"] }, devise: { $ifNull: ["$currency", "USD"] } }, total: { $sum: "$commissionAmount" } } },
      ]),
    ]);

    const vide = () => ({ pending: 0, confirmed: 0, paid: 0, disputed: 0, cancelled: 0 });
    const totals = vide();     // reversements : ce que VIT AUTO doit au partenaire
    const creances = vide();   // commissions dues par le partenaire à VIT AUTO
    // Totaux PAR DEVISE (13/12/2026) : l'écran affichait la somme toutes devises
    // étiquetée « USD » puis convertie — 3 000 DH dus se lisaient « 29 752 DH ».
    // Zéro conversion : chaque devise a son total. `totals`/`creances` restent
    // (somme brute, compatibilité) ; l'écran lit `parDevise`.
    const parDevise = { reversement: {}, creance: {} };
    for (const s of sums) {
      const cible = s._id.creance ? creances : totals;
      if (s._id.status in cible) cible[s._id.status] += s.total;
      const sens = s._id.creance ? "creance" : "reversement";
      const devise = s._id.devise;
      parDevise[sens][devise] = parDevise[sens][devise] || { devise, ...vide() };
      if (s._id.status in parDevise[sens][devise]) parDevise[sens][devise][s._id.status] += s.total;
    }

    res.json({
      entries: entries.map((e) => ({ ...e, sens: e.type === "platform_fee" ? "creance" : "reversement" })),
      total, page: Number(page), limit: Number(limit), totals, creances,
      parDevise: { reversement: Object.values(parDevise.reversement), creance: Object.values(parDevise.creance) },
    });
  } catch (err) {
    logger.error("getMyPayouts:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── GET /api/commission-ledger/admin — liste admin ────────────────────────────
export const adminListPayouts = async (req, res) => {
  try {
    const { status, partnerId, sens, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    // « reversements » : ce que VIT AUTO DOIT aux partenaires. Les lignes
    // « platform_fee » (commission de vente due PAR le partenaire, voir
    // salesLeadService.declareSale) sont des créances : les afficher dans
    // l'onglet Reversements avec « Marquer payé » faisait croire qu'il
    // fallait les verser (audit du 2026-10-05).
    if (sens === "reversements") filter.type = { $ne: "platform_fee" };
    else if (sens === "creances") filter.type = "platform_fee";
    // Un id invalide déclenchait un CastError non intercepté (500 opaque au
    // lieu d'un filtre simplement ignoré/rejeté) — même garde que les autres
    // paramètres businessId de cette session (voir pmsController.safeBusinessFilter).
    if (partnerId) {
      if (!mongoose.Types.ObjectId.isValid(partnerId)) {
        return res.status(400).json({ message: "partnerId invalide." });
      }
      filter.partnerId = partnerId;
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [entries, total] = await Promise.all([
      CommissionLedger.find(filter)
        .populate("partnerId", "firstName lastName email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Math.min(Number(limit), 200))
        .lean(),
      CommissionLedger.countDocuments(filter),
    ]);

    res.json({ entries, total, page: Number(page), limit: Number(limit) });
  } catch (err) {
    logger.error("adminListPayouts:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── PATCH /api/commission-ledger/admin/:id/mark-paid ──────────────────────────
// Ne déclenche AUCUN virement réel (aucune intégration bancaire n'existe côté
// serveur, voir commissionLedger.js) — enregistre seulement qu'un virement a
// été exécuté manuellement en dehors de la plateforme (banque/mobile money),
// même logique que le reste des flux financiers de ce projet (remboursements
// signalés via refund_needed, jamais exécutés automatiquement).
export const adminMarkPaid = async (req, res) => {
  try {
    const { paidViaTxId, notes } = req.body;

    // Transition ATOMIQUE : le statut fait partie du filtre de l'écriture.
    // L'ancien enchaînement findById → test « déjà payé » → save() laissait une
    // fenêtre où deux admins (deux onglets, un double-clic) passaient tous deux
    // le contrôle avant qu'aucun n'ait écrit : les deux recevaient « Reversement
    // marqué comme payé » et deux virements manuels étaient exécutés pour la
    // même ligne. Même correctif que refundService/releaseFunds.
    // Une créance (commission due À VIT AUTO) ne se « verse » pas.
    const ligne = await CommissionLedger.findById(req.params.id).select("type").lean();
    if (ligne?.type === "platform_fee") {
      return res.status(400).json({ message: "Cette ligne est une commission due par le partenaire à VIT AUTO, pas un reversement." });
    }
    const entry = await CommissionLedger.findOneAndUpdate(
      { _id: req.params.id, status: { $ne: "paid" } },
      {
        $set: {
          status:      "paid",
          paidAt:      new Date(),
          paidViaTxId: paidViaTxId || null,
          ...(notes ? { notes } : {}),
        },
      },
      { returnDocument: "after" }
    );

    if (!entry) {
      const exists = await CommissionLedger.exists({ _id: req.params.id });
      return exists
        ? res.status(409).json({ message: "Ce reversement vient d'être marqué comme payé — ne versez pas une seconde fois." })
        : res.status(404).json({ message: "Entrée introuvable." });
    }

    res.json({ entry, message: "Reversement marqué comme payé." });
  } catch (err) {
    logger.error("adminMarkPaid:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
