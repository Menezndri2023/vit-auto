import AuditLog from "../models/AuditLog.js";
import logger from "../utils/logger.js";

// ── Log une action sensible (usage manuel dans les controllers) ──────────────
// Exemple : await logAction(req, "kyc.approve", "KycSubmission", id, { before, after })
export async function logAction(req, action, resource, resourceId = null, changes = {}) {
  try {
    await AuditLog.create({
      userId:    req.user?._id ?? null,
      userRole:  req.user?.role ?? "anonymous",
      userEmail: req.user?.email ?? null,
      action,
      resource,
      resourceId: resourceId?.toString?.() ?? null,
      changes: {
        before: changes.before ?? null,
        after:  changes.after  ?? null,
      },
      // `headers?.` : un contrôleur appelé hors requête HTTP (invokeController,
      // scripts d'exploitation) n'a pas d'en-têtes — l'entrée était perdue.
      ip:        req.ip || req.headers?.["x-forwarded-for"] || null,
      userAgent: req.headers?.["user-agent"] || null,
      method:    req.method,
      path:      req.originalUrl,
      success:   true,
    });
  } catch (err) {
    // L'audit log ne doit jamais bloquer une requête
    logger.error("AuditLog erreur", { action, resource, error: err.message });
  }
}

// ── Refus tracés (2026-12-01) ────────────────────────────────────────────────
// Placé EN TÊTE d'une route sensible : toute réponse d'échec (4xx/5xx), quelle
// que soit l'étape qui refuse (authentification, permission, double
// validation, contrôleur), est écrite au journal d'audit avec son code et son
// message, success:false. Cas réel : l'exploitant confirmait la nomination d'un
// administrateur, « rien ne se passait », et aucun journal ne disait pourquoi.
// L'écriture est ATTENDUE avant l'envoi de la réponse (jamais lancée sans
// attendre — voir le piège du 2026-11-30 dans middleware/auth.js).
export function auditerRefus(action, resource) {
  return (req, res, next) => {
    const envoyer = res.json.bind(res);
    res.json = (corps) => {
      if (res.statusCode < 400) return envoyer(corps);
      AuditLog.create({
        userId: req.user?._id ?? null,
        userRole: req.user?.role ?? "anonymous",
        userEmail: req.user?.email ?? null,
        action: `${action}.refus`,
        resource,
        resourceId: req.params?.id ?? null,
        changes: { before: null, after: { demande: req.body ?? null } },
        ip: req.ip || null,
        userAgent: req.headers?.["user-agent"] || null,
        method: req.method,
        path: req.originalUrl,
        success: false,
        errorMessage: `${res.statusCode} ${String(corps?.message || corps?.code || "").slice(0, 300)}`,
      })
        .catch((err) => logger.error("AuditLog refus", { action, error: err.message }))
        .finally(() => envoyer(corps));
      return res;
    };
    next();
  };
}

// ── Middleware Express automatique sur les routes sensibles ──────────────────
// Exemple : router.delete("/:id", authenticate, auditMiddleware("user.delete", "User"), controller)
export function auditMiddleware(action, resource) {
  return async (req, res, next) => {
    const originalJson = res.json.bind(res);

    res.json = function (body) {
      const success = res.statusCode < 400;
      AuditLog.create({
        userId:    req.user?._id ?? null,
        userRole:  req.user?.role ?? "anonymous",
        userEmail: req.user?.email ?? null,
        action,
        resource,
        resourceId: req.params?.id ?? null,
        ip:        req.ip || req.headers["x-forwarded-for"] || null,
        userAgent: req.headers["user-agent"] || null,
        method:    req.method,
        path:      req.originalUrl,
        success,
        errorMessage: success ? null : body?.message ?? null,
      }).catch(() => {});
      return originalJson(body);
    };

    next();
  };
}

// ── Décisions de modération (statistiques Direction, 2026-12-10) ────────────
// Les fiches chauffeur, annonces, activités et pièces ne gardaient pas la date
// de la décision de l'administrateur : impossible de mesurer le délai de
// validation. Posé sur les routes PATCH /:id/status, ce relais journalise la
// décision (approuvée / refusée) une fois la réponse envoyée avec succès —
// sans toucher aux contrôleurs, sans jamais bloquer la requête.
export const journaliserModeration = (resource) => (req, res, next) => {
  res.on("finish", () => {
    const statut = req.body?.status;
    if (res.statusCode < 300 && ["approved", "rejected"].includes(statut)) {
      logAction(req, "moderation.decision", resource, req.params.id, { after: { status: statut } });
    }
  });
  next();
};
