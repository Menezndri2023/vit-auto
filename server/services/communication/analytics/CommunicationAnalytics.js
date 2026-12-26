import mongoose from "mongoose";
import logger from "../../../utils/logger.js";

async function getLog() {
  return (await import("../../../models/CommunicationLog.js")).default;
}

// ── Tracking ouvertures email ─────────────────────────────────────────────────
export async function trackOpen(trackingId) {
  if (!trackingId) return;
  try {
    const Log = await getLog();
    await Log.updateOne(
      { trackingId, openedAt: null },
      { $set: { openedAt: new Date(), status: "delivered" }, $inc: { openCount: 1 } }
    );
    logger.debug("[Analytics] Email ouvert", { trackingId });
  } catch (err) {
    logger.error("[Analytics] trackOpen error", { error: err.message });
  }
}

// ── Tracking clics email ──────────────────────────────────────────────────────
export async function trackClick(trackingId, url) {
  if (!trackingId) return;
  try {
    const Log = await getLog();
    await Log.updateOne(
      { trackingId },
      { $set: { clickedAt: new Date(), clickedUrl: url }, $inc: { clickCount: 1 } }
    );
    logger.debug("[Analytics] Lien cliqué", { trackingId, url });
  } catch (err) {
    logger.error("[Analytics] trackClick error", { error: err.message });
  }
}

// ── Enregistrer un envoi ──────────────────────────────────────────────────────
export async function logSend({
  userId, to, channel, template, subject, preview,
  provider, messageId, status, errorMessage, trackingId,
  context = {}, tags = [], priority = "normal",
}) {
  try {
    const Log = await getLog();
    await Log.create({
      userId: userId || null,
      to: Array.isArray(to) ? to.join(", ") : to,
      channel, template, subject,
      preview: preview ? String(preview).slice(0, 100) : null,
      provider: provider || "console",
      messageId: messageId || null,
      status: status || "sent",
      errorMessage: errorMessage || null,
      // `undefined`, jamais `null` : l'index unique est `sparse`, ce qui
      // n'exclut que le champ ABSENT — un `null` explicite est indexé, et le
      // deuxième SMS/WhatsApp/push (sans trackingId, réservé à l'e-mail)
      // échouait en E11000, donc n'était jamais journalisé.
      trackingId: trackingId || undefined,
      context, tags, priority,
      sentAt: new Date(),
    });
  } catch (err) {
    logger.error("[Analytics] logSend error", { error: err.message });
  }
}

// ── Statistiques globales ─────────────────────────────────────────────────────
export async function getStats({ from, to: toDate, channel, template } = {}) {
  try {
    const Log = await getLog();
    const match = {};
    if (from || toDate) {
      match.createdAt = {};
      if (from)    match.createdAt.$gte = new Date(from);
      if (toDate)  match.createdAt.$lte = new Date(toDate);
    }
    if (channel)  match.channel  = channel;
    if (template) match.template = template;

    const [byChannel, byStatus, byProvider, openRateAgg, clickRateAgg] = await Promise.all([
      Log.aggregate([{ $match: match }, { $group: { _id: "$channel",  count: { $sum: 1 } } }]),
      Log.aggregate([{ $match: match }, { $group: { _id: "$status",   count: { $sum: 1 } } }]),
      Log.aggregate([{ $match: match }, { $group: { _id: "$provider", count: { $sum: 1 } } }]),
      Log.aggregate([
        { $match: { ...match, channel: "email" } },
        { $group: { _id: null, total: { $sum: 1 }, opened: { $sum: { $cond: [{ $ne: ["$openedAt", null] }, 1, 0] } } } },
      ]),
      Log.aggregate([
        { $match: { ...match, channel: "email" } },
        { $group: { _id: null, total: { $sum: 1 }, clicked: { $sum: { $cond: [{ $ne: ["$clickedAt", null] }, 1, 0] } } } },
      ]),
    ]);

    const openAgg  = openRateAgg[0]  || { total: 0, opened:  0 };
    const clickAgg = clickRateAgg[0] || { total: 0, clicked: 0 };

    return {
      byChannel:  Object.fromEntries(byChannel.map((x)  => [x._id, x.count])),
      byStatus:   Object.fromEntries(byStatus.map((x)   => [x._id, x.count])),
      byProvider: Object.fromEntries(byProvider.map((x) => [x._id, x.count])),
      email: {
        openRate:  openAgg.total  ? Math.round((openAgg.opened   / openAgg.total)  * 100) : 0,
        clickRate: clickAgg.total ? Math.round((clickAgg.clicked / clickAgg.total) * 100) : 0,
        totalSent:   openAgg.total,
        totalOpened: openAgg.opened,
        totalClicked: clickAgg.clicked,
      },
    };
  } catch (err) {
    logger.error("[Analytics] getStats error", { error: err.message });
    return null;
  }
}

// ── Envois récents en échec/bounce (admin) ────────────────────────────────────
// Contrairement à getStats (agrégats), ceci donne la liste exploitable :
// à qui renvoyer manuellement un document LOI/Accord non délivré, par exemple.
export async function getRecentFailures(limit = 50) {
  try {
    const Log = await getLog();
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    return Log.find({ status: { $in: ["failed", "bounced", "complained"] } })
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .select("to channel template subject status errorMessage createdAt userId")
      .populate("userId", "firstName lastName email")
      .lean();
  } catch (err) {
    logger.error("[Analytics] getRecentFailures error", { error: err.message });
    return [];
  }
}

// Tous les envois e-mail récents, quel que soit leur statut (20/12/2026) : la
// liste des échecs seule ne permettait pas de voir qu'une campagne était bien
// arrivée. Filtres : campagne (« recrutement » aujourd'hui, « clients » plus
// tard), métier du prospect, échecs seulement. Renvoie aussi un résumé chiffré
// du filtre (envoyés, remis, ouverts, rejetés).
export const CAMPAGNES = { recrutement: "Recrutement partenaires" };

export async function getRecentSends({ limit = 100, type = "", campagne = "", metier = "", statut = "" } = {}) {
  try {
    const Log = await getLog();
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300);
    const filtre = { channel: "email" };
    const camp = campagne || (type === "campagne" ? "recrutement" : "");
    if (camp === "recrutement") filtre.template = /^crm_recrutement_/;
    // Campagne créée dans l'admin (CRM lot 4) : identifiant contrôlé par la route.
    else if (camp) filtre["context.campagne"] = camp;
    if (statut === "echecs" || type === "echecs") filtre.status = { $in: ["failed", "bounced", "complained"] };
    if (metier) {
      // Les premiers envois (19-20/12) ne portaient pas le métier : retrouvé
      // par la fiche CRM du destinataire.
      const PartnerCrm = (await import("../../../models/PartnerCrm.js")).default;
      const fiches = await PartnerCrm.find({ secteur: metier }).select("_id").limit(0).lean().catch(() => []);
      filtre.$or = [{ "context.metier": metier }, { "context.crmId": { $in: fiches.map((f) => String(f._id)) } }];
    }
    const [envois, compte] = await Promise.all([
      Log.find(filtre)
        .sort({ createdAt: -1 })
        .limit(safeLimit)
        .select("to template subject status errorMessage createdAt deliveredAt openedAt clickedAt context.metier context.campagne context.crmId")
        .lean(),
      Log.aggregate([
        { $match: filtre },
        { $group: {
          _id: null,
          total: { $sum: 1 },
          remis: { $sum: { $cond: [{ $in: ["$status", ["delivered"]] }, 1, 0] } },
          ouverts: { $sum: { $cond: [{ $ne: ["$openedAt", null] }, 1, 0] } },
          rejetes: { $sum: { $cond: [{ $in: ["$status", ["bounced", "complained", "failed"]] }, 1, 0] } },
        } },
      ]),
    ]);
    // Complète le métier des anciens envois à partir de la fiche CRM.
    const sansMetier = [...new Set(envois.filter((e) => e.context?.crmId && !e.context?.metier).map((e) => e.context.crmId))]
      .filter((id) => mongoose.isValidObjectId(id));
    if (sansMetier.length) {
      const PartnerCrm = (await import("../../../models/PartnerCrm.js")).default;
      const fiches = await PartnerCrm.find({ _id: { $in: sansMetier } }).select("secteur").lean();
      const parId = new Map(fiches.map((f) => [String(f._id), f.secteur]));
      for (const e of envois) {
        if (e.context?.crmId && !e.context.metier && parId.has(e.context.crmId)) e.context.metier = parId.get(e.context.crmId);
      }
    }
    for (const e of envois) if (e.context) delete e.context.crmId;
    const { _id, ...resume } = compte[0] || { _id: null, total: 0, remis: 0, ouverts: 0, rejetes: 0 };
    return { envois, resume };
  } catch (err) {
    logger.error("[Analytics] getRecentSends error", { error: err.message });
    return { envois: [], resume: { total: 0, remis: 0, ouverts: 0, rejetes: 0 } };
  }
}

// ── Top templates les plus utilisés ──────────────────────────────────────────
export async function getTopTemplates(limit = 10) {
  try {
    const Log = await getLog();
    return Log.aggregate([
      { $match: { template: { $ne: null } } },
      { $group: { _id: "$template", count: { $sum: 1 }, channel: { $first: "$channel" } } },
      { $sort:  { count: -1 } },
      { $limit: limit },
    ]);
  } catch (err) {
    logger.error("[Analytics] getTopTemplates error", { error: err.message });
    return [];
  }
}
