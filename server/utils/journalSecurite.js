import AuditLog from "../models/AuditLog.js";
import logger from "./logger.js";

// ── Journal de sécurité (durcissement du 2026-12-29) ─────────────────────────
// Les tentatives d'intrusion étaient détectées (force brute, injection NoSQL,
// rejeu de jeton, fraude d'identité, paiement incohérent) mais n'allaient que
// dans les journaux techniques du serveur : l'administration ne les voyait
// nulle part, et personne n'était prévenu quand un compte ADMINISTRATEUR était
// visé. Chaque évènement est désormais :
//   1. écrit au journal d'audit (action « securite.<type> », purge à 1 an) ;
//   2. résumé dans l'onglet Santé système (resumeSecurite) ;
//   3. signalé immédiatement aux administrateurs (application + e-mail, type
//      « system » = alerte immédiate) quand il vise un compte administrateur
//      ou qu'il est grave en lui-même — au plus une alerte par heure et par
//      couple (évènement, compte), jamais une rafale.
// Jamais bloquant : une panne d'écriture ne gêne aucune requête.

export const LIBELLES_SECURITE = {
  force_brute:          "Force brute : compte verrouillé (tentatives depuis plusieurs adresses)",
  verrou_appareil:      "Trop de mots de passe faux depuis un même appareil",
  code_2fa_refuse:      "Code de double authentification faux",
  verrou_2fa:           "Double authentification : compte verrouillé après des codes faux",
  rejeu_jeton:          "Jeton de session réutilisé (vol probable) : sessions fermées",
  injection_nosql:      "Tentative d'injection dans la base de données bloquée",
  fraude_identite:      "Numéro de pièce d'identité suspect",
  paiement_incoherent:  "Notification de paiement au montant inattendu",
  webhook_rejete:       "Notification de paiement non authentifiée rejetée",
  connexion_admin_nouvelle_adresse: "Connexion administrateur depuis une nouvelle adresse",
};

// Graves en eux-mêmes, quel que soit le compte visé.
const TOUJOURS_ALERTER = new Set(["rejeu_jeton", "webhook_rejete"]);
// Ne déclenchent jamais d'alerte (bruit de fond d'Internet, ou simple trace).
// « paiement_incoherent » : déjà signalé par paymentController (alerte dédiée).
const JAMAIS_ALERTER = new Set(["injection_nosql", "code_2fa_refuse", "verrou_appareil", "fraude_identite", "paiement_incoherent"]);
const FENETRE_ALERTE_MS = 60 * 60 * 1000;

const ipDe = (req) => req?.ip || req?.headers?.["x-forwarded-for"] || null;

/**
 * @param {string} type — clé de LIBELLES_SECURITE
 * @param {{ req?: object, user?: object, details?: object }} o
 */
// Bruit de fond : un robot qui envoie des opérateurs « $ » à la chaîne
// n'écrit qu'une entrée par minute et par adresse.
const dernierParIp = new Map();
function tropFrequent(type, req) {
  if (type !== "injection_nosql") return false;
  const cle = ipDe(req) || "?";
  const maintenant = Date.now();
  if (maintenant - (dernierParIp.get(cle) || 0) < 60_000) return true;
  dernierParIp.set(cle, maintenant);
  if (dernierParIp.size > 5000) dernierParIp.clear();
  return false;
}

export async function noterEvenementSecurite(type, { req = null, user = null, details = null } = {}) {
  try {
    if (tropFrequent(type, req)) return;
    const cible = user || req?.user || null;
    logger.warn(`[SECURITY] ${LIBELLES_SECURITE[type] || type}`, { userId: cible?._id?.toString?.(), ip: ipDe(req), ...(details || {}) });
    await AuditLog.create({
      userId: cible?._id ?? null,
      userRole: cible?.role ?? "anonymous",
      userEmail: cible?.email ?? null,
      action: `securite.${type}`,
      resource: "Securite",
      resourceId: cible?._id?.toString?.() ?? null,
      changes: { before: null, after: details || null },
      ip: ipDe(req),
      userAgent: req?.headers?.["user-agent"] || null,
      method: req?.method || null,
      path: req?.originalUrl || null,
      success: false,
    });

    const viseAdmin = cible?.role === "admin";
    if (JAMAIS_ALERTER.has(type) || (!viseAdmin && !TOUJOURS_ALERTER.has(type))) return;
    const recent = await AuditLog.countDocuments({
      action: `securite.alerte.${type}`, resourceId: cible?._id?.toString?.() ?? null,
      createdAt: { $gte: new Date(Date.now() - FENETRE_ALERTE_MS) },
    });
    if (recent) return;
    await AuditLog.create({ action: `securite.alerte.${type}`, resource: "Securite", resourceId: cible?._id?.toString?.() ?? null, ip: ipDe(req), success: true });
    const { notifyAdmins } = await import("./notifyAdmins.js");
    const qui = cible ? ` — compte ${viseAdmin ? "administrateur " : ""}${cible.email || cible._id}` : "";
    await notifyAdmins(
      "system",
      `🔐 Alerte sécurité : ${LIBELLES_SECURITE[type] || type}`,
      `${LIBELLES_SECURITE[type] || type}${qui}${ipDe(req) ? ` (adresse ${ipDe(req)})` : ""}. Détail dans Santé système → Sécurité.${viseAdmin ? " Si ce n'était pas vous : changez le mot de passe et activez la double authentification." : ""}`,
      "/admin?tab=system_health",
    );
  } catch (err) {
    logger.error("noterEvenementSecurite (non bloquant) :", err.message);
  }
}

// Connexion réussie d'un administrateur : alerte si l'adresse n'a servi à
// aucune connexion de ce compte depuis 90 jours. Les autres rôles : rien.
export async function noterConnexion(req, user) {
  try {
    if (user?.role !== "admin") return;
    const ip = ipDe(req);
    const deja = ip && await AuditLog.exists({
      action: "securite.connexion_admin", userId: user._id, ip,
      createdAt: { $gte: new Date(Date.now() - 90 * 86_400_000) },
    });
    await AuditLog.create({
      userId: user._id, userRole: "admin", userEmail: user.email || null,
      action: "securite.connexion_admin", resource: "Securite", resourceId: user._id.toString(),
      ip, userAgent: req?.headers?.["user-agent"] || null, method: req?.method || null, path: req?.originalUrl || null, success: true,
    });
    if (!deja) await noterEvenementSecurite("connexion_admin_nouvelle_adresse", { req, user });
  } catch (err) {
    logger.error("noterConnexion (non bloquant) :", err.message);
  }
}

// Résumé pour l'onglet Santé système : évènements des 7 derniers jours par
// type, et les 30 derniers (jamais les alertes elles-mêmes ni les connexions
// ordinaires).
export async function resumeSecurite({ jours = 7 } = {}) {
  const depuis = new Date(Date.now() - jours * 86_400_000);
  const filtre = { resource: "Securite", action: { $regex: /^securite\.(?!alerte\.|connexion_admin$)/ }, createdAt: { $gte: depuis } };
  const [parType, derniers] = await Promise.all([
    AuditLog.aggregate([{ $match: filtre }, { $group: { _id: "$action", n: { $sum: 1 }, dernier: { $max: "$createdAt" } } }, { $sort: { n: -1 } }]),
    AuditLog.find(filtre).sort({ createdAt: -1 }).limit(30).select("action userEmail userRole ip path createdAt").lean(),
  ]);
  const libelle = (a) => { const t = a.replace(/^securite\./, ""); return LIBELLES_SECURITE[t] || t; };
  return {
    jours,
    total: parType.reduce((s, x) => s + x.n, 0),
    parType: parType.map((x) => ({ type: x._id.replace(/^securite\./, ""), libelle: libelle(x._id), nombre: x.n, dernier: x.dernier })),
    derniers: derniers.map((e) => ({ type: e.action.replace(/^securite\./, ""), libelle: libelle(e.action), compte: e.userEmail || null, role: e.userRole, ip: e.ip, chemin: e.path, le: e.createdAt })),
  };
}
