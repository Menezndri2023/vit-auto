// ═══════════════════════════════════════════════════════════════════════════
// Double validation — « un admin propose, un autre valide »
// ═══════════════════════════════════════════════════════════════════════════
// Décision de l'exploitant (2026-11-30) : quatre actions ne s'exécutent plus
// sur la seule décision d'un administrateur :
//   - modifier la grille de commissions ;
//   - marquer payé un reversement de plus de 10 000 MAD (équivalent) ;
//   - supprimer un compte ;
//   - nommer un administrateur Direction (accès complet).
//
// Fonctionnement : sur la route, `avecDoubleValidation(action, handler, opts)`
// remplace le handler. Au premier appel, l'action n'est PAS exécutée : une
// DemandeValidation est enregistrée (202, code VALIDATION_REQUISE) et les
// autres administrateurs Direction sont prévenus. Quand l'un d'eux approuve
// (POST /api/admin/validations/:id/approuver), le MÊME handler est rejoué via
// invokeController, au nom du demandeur, avec les mêmes paramètres : aucune
// logique métier n'est dupliquée.
//
// Garde-fous :
//   - le demandeur ne peut jamais valider sa propre demande ;
//   - seul un administrateur Direction actif valide ;
//   - une demande expire après 72 h ;
//   - s'il n'existe AUCUN autre administrateur Direction actif, l'action
//     s'exécute directement (sinon la plateforme serait bloquée) et le journal
//     d'audit le note (« sans second validateur ») ;
//   - une demande identique déjà en attente n'est pas dupliquée.
//
// RÈGLE DE L'EXPLOITANT (2026-12-10) — elle remplace « un autre Direction
// valide » : l'ADMIN GÉNÉRAL n'attend l'approbation de personne. Ses actions
// sensibles s'exécutent aussitôt et restent tracées au journal d'audit
// (« …admin_general »). Ce sont les admins DÉLÉGUÉS (Finance, Opérations,
// Support…) qui, pour ces seules actions sensibles, soumettent une demande
// qu'un admin général approuve. Constaté : l'exploitant voulait supprimer un
// compte et attendait la validation d'un second compte Direction qui ne
// s'était jamais connecté.
import DemandeValidation, { ACTIONS_DOUBLE_VALIDATION } from "../models/DemandeValidation.js";
import User from "../models/User.js";
import { invokeController } from "../utils/invokeController.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { logAction } from "../middleware/auditLog.js";
import { isGeneralAdmin } from "../constants/adminScopes.js";
import logger from "../utils/logger.js";

export const DUREE_VALIDITE_MS = 72 * 3600 * 1000;

const handlers = new Map(); // action → handler Express

const FILTRE_DIRECTION = {
  role: "admin",
  isActive: true,
  $or: [{ adminScope: { $size: 0 } }, { adminScope: "super_admin" }],
};

/** Nombre d'administrateurs Direction actifs autres que `userId`. */
export async function autresDirectionActifs(userId) {
  return User.countDocuments({ ...FILTRE_DIRECTION, _id: { $ne: userId } });
}

/**
 * Remplace `handler` sur une route par sa version soumise à double validation.
 * opts.condition(req) → bool | Promise<bool> : la double validation ne
 *   s'applique que si elle renvoie vrai (ex. reversement au-delà du seuil).
 * opts.resume(req) → string | Promise<string> : phrase lisible par le valideur.
 * opts.cible(req) → string : identifiant affiché.
 */
export function avecDoubleValidation(action, handler, opts = {}) {
  if (!ACTIONS_DOUBLE_VALIDATION[action]) throw new Error(`Action inconnue : ${action}`);
  handlers.set(action, handler);
  return async function gardeDoubleValidation(req, res, next) {
    try {
      if (req.validationAccordee) return handler(req, res, next);
      if (opts.condition && !(await opts.condition(req))) return handler(req, res, next);

      // L'admin général agit directement (règle du 2026-12-10), tracé.
      if (isGeneralAdmin(req.user)) {
        await logAction(req, `double_validation.${action}.admin_general`, "DemandeValidation", null, {
          after: { params: req.params, body: req.body },
        });
        return handler(req, res, next);
      }

      // Personne pour valider : on ne bloque pas la plateforme.
      if ((await autresDirectionActifs(req.user._id)) === 0) {
        await logAction(req, `double_validation.${action}.sans_second_validateur`, "DemandeValidation", null, {
          after: { params: req.params, body: req.body },
        });
        return handler(req, res, next);
      }

      const resume = String((opts.resume ? await opts.resume(req) : null) || ACTIONS_DOUBLE_VALIDATION[action]).slice(0, 500);
      const cible = opts.cible ? String(opts.cible(req) ?? "") || null : (req.params?.id || null);

      const existante = await DemandeValidation.findOne({
        action, cible, statut: "en_attente", expireLe: { $gt: new Date() },
      }).lean();
      if (existante) {
        return res.status(202).json({
          code: "VALIDATION_REQUISE",
          demandeId: existante._id,
          message: "Une demande identique attend déjà la validation d'un administrateur général.",
        });
      }

      const demande = await DemandeValidation.create({
        action, resume, cible,
        demandeur: req.user._id,
        requete: {
          params: { ...(req.params || {}) },
          body: req.body || {},
          query: { ...(req.query || {}) },
          chemin: req.originalUrl || null,
          methode: req.method || null,
        },
        expireLe: new Date(Date.now() + DUREE_VALIDITE_MS),
      });
      await logAction(req, `double_validation.${action}.demandee`, "DemandeValidation", demande._id, { after: { resume } });
      const nom = [req.user.firstName, req.user.lastName].filter(Boolean).join(" ") || req.user.email || "Un administrateur";
      await notifyAdmins(
        "dossier_admin",
        "Action à valider",
        `${nom} demande : ${resume}. Un administrateur général doit l'approuver (72 h).`,
        "/admin?tab=validations"
      );
      return res.status(202).json({
        code: "VALIDATION_REQUISE",
        demandeId: demande._id,
        message: "Action enregistrée : elle sera exécutée dès qu'un administrateur général l'aura validée.",
      });
    } catch (err) {
      logger.error("doubleValidation:", err);
      return res.status(500).json({ message: "Erreur serveur." });
    }
  };
}

export class ValidationError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function chargerEnAttente(id) {
  const d = await DemandeValidation.findById(id);
  if (!d) throw new ValidationError(404, "Demande introuvable.");
  if (d.statut === "en_attente" && d.expireLe <= new Date()) {
    d.statut = "expiree";
    await d.save();
  }
  if (d.statut !== "en_attente") throw new ValidationError(409, `Cette demande est déjà ${d.statut.replace("_", " ")}.`);
  return d;
}

function verifierValideur(d, valideur) {
  if (!isGeneralAdmin(valideur)) throw new ValidationError(403, "Seul un administrateur Direction peut valider.");
  if (String(d.demandeur) === String(valideur._id)) {
    throw new ValidationError(403, "Vous ne pouvez pas valider votre propre demande : un administrateur général doit le faire.");
  }
}

/** Approuve et exécute. Renvoie la demande mise à jour. */
export async function approuverDemande(id, valideur, reqValideur) {
  const d = await chargerEnAttente(id);
  verifierValideur(d, valideur);
  const handler = handlers.get(d.action);
  if (!handler) throw new ValidationError(500, "Action non enregistrée sur ce serveur.");

  const demandeur = await User.findById(d.demandeur)
    .select("-password -phoneOtp -passwordResetToken -emailVerificationToken -twoFactor.secret -refreshTokens");
  if (!demandeur || !demandeur.isActive || demandeur.role !== "admin") {
    d.statut = "echec";
    d.resultat = { statusCode: 409, message: "Le demandeur n'est plus administrateur actif." };
    d.valideur = valideur._id; d.decideLe = new Date();
    await d.save();
    return d;
  }

  // Verrou : on passe la demande en « approuvee » AVANT d'exécuter, de façon
  // atomique — deux validations simultanées ne rejouent pas deux fois l'action.
  const pris = await DemandeValidation.findOneAndUpdate(
    { _id: d._id, statut: "en_attente" },
    { $set: { statut: "approuvee", valideur: valideur._id, decideLe: new Date() } },
    { returnDocument: "after" }
  );
  if (!pris) throw new ValidationError(409, "Cette demande vient d'être traitée par un autre administrateur.");

  const { statusCode, body } = await invokeController(handler, {
    params: d.requete.params || {},
    body: d.requete.body || {},
    query: d.requete.query || {},
    user: demandeur,
    extra: {
      method: d.requete.methode,
      originalUrl: d.requete.chemin,
      adminScopeVerifie: true,
      validationAccordee: { id: d._id, valideur: valideur._id },
    },
  });
  pris.resultat = { statusCode, message: body?.message || null };
  if (statusCode >= 400) pris.statut = "echec";
  await pris.save();
  await logAction(reqValideur, `double_validation.${d.action}.${statusCode >= 400 ? "echec" : "approuvee"}`, "DemandeValidation", d._id, {
    after: { statusCode, message: body?.message || null },
  });
  return pris;
}

export async function refuserDemande(id, valideur, motif, reqValideur) {
  const d = await chargerEnAttente(id);
  verifierValideur(d, valideur);
  d.statut = "refusee"; d.valideur = valideur._id; d.decideLe = new Date();
  d.motif = motif ? String(motif).slice(0, 500) : null;
  await d.save();
  await logAction(reqValideur, `double_validation.${d.action}.refusee`, "DemandeValidation", d._id, { after: { motif: d.motif } });
  return d;
}

/** Le demandeur retire sa propre demande. */
export async function annulerDemande(id, user, reqUser) {
  const d = await chargerEnAttente(id);
  if (String(d.demandeur) !== String(user._id)) throw new ValidationError(403, "Seul l'auteur de la demande peut l'annuler.");
  d.statut = "annulee"; d.decideLe = new Date();
  await d.save();
  await logAction(reqUser, `double_validation.${d.action}.annulee`, "DemandeValidation", d._id, {});
  return d;
}
