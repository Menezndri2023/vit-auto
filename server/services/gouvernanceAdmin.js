// ═══════════════════════════════════════════════════════════════════════════
// Gouvernance admin — inactivité des comptes administrateurs (2026-11-30)
// ═══════════════════════════════════════════════════════════════════════════
// Règle de l'exploitant :
//   - un administrateur à ACCÈS DÉLÉGUÉ (poste Opérations, Support, Finance,
//     Import/Export, Lecture seule…) inactif depuis 90 jours est SUSPENDU :
//     isActive=false et toutes ses sessions coupées (tokenVersion+1). Jamais
//     supprimé — son historique reste dans le journal d'audit, un
//     administrateur Direction peut le réactiver ;
//   - un administrateur DIRECTION n'est jamais suspendu automatiquement (le
//     compte de secours doit rester utilisable même s'il sert rarement) : au-delà
//     de 60 jours sans activité, les admins sont prévenus, au plus une fois tous
//     les 30 jours.
// Activité = adminDerniereActivite (écrite par middleware/auth.js), à défaut
// lastLogin, à défaut la date de création.
import User from "../models/User.js";
import AuditLog from "../models/AuditLog.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { isGeneralAdmin } from "../constants/adminScopes.js";
import logger from "../utils/logger.js";

const JOUR = 86400000;
export const SUSPENSION_DELEGUE_JOURS = 90;
export const RAPPEL_DIRECTION_JOURS = 60;
const RAPPEL_INTERVALLE_JOURS = 30;

const derniereActivite = (u) => u.adminDerniereActivite || u.lastLogin || u.createdAt;
const nomDe = (u) => [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || String(u._id);

export async function controlerInactiviteAdmins(maintenant = new Date()) {
  const admins = await User.find({ role: "admin", isActive: true })
    .select("firstName lastName email adminScope adminDerniereActivite adminRappelInactivite lastLogin createdAt role")
    .lean();
  const suspendus = [];
  const rappeles = [];

  for (const a of admins) {
    const jours = Math.floor((maintenant - new Date(derniereActivite(a))) / JOUR);
    if (isGeneralAdmin(a)) {
      if (jours < RAPPEL_DIRECTION_JOURS) continue;
      const dernierRappel = a.adminRappelInactivite ? new Date(a.adminRappelInactivite) : null;
      if (dernierRappel && maintenant - dernierRappel < RAPPEL_INTERVALLE_JOURS * JOUR) continue;
      await User.updateOne({ _id: a._id }, { $set: { adminRappelInactivite: maintenant } });
      await notifyAdmins(
        "dossier_admin",
        "Compte Direction inutilisé",
        `Le compte Direction ${nomDe(a)} n'a pas servi depuis ${jours} jours. Connectez-vous-y pour vérifier qu'il reste utilisable (mot de passe, double authentification).`,
        "/admin?tab=roles"
      );
      rappeles.push(a._id);
      continue;
    }
    if (jours < SUSPENSION_DELEGUE_JOURS) continue;
    // Écriture conditionnelle : un admin réactivé entre-temps n'est pas touché.
    const r = await User.updateOne(
      { _id: a._id, isActive: true, role: "admin" },
      { $set: { isActive: false }, $inc: { tokenVersion: 1 } }
    );
    if (!r.modifiedCount) continue;
    suspendus.push(a._id);
    await AuditLog.create({
      userId: null, userRole: "system", userEmail: null,
      action: "admin.suspension_inactivite", resource: "User", resourceId: String(a._id),
      changes: { before: { isActive: true }, after: { isActive: false, joursInactif: jours } },
      method: "SYSTEM", path: "gouvernanceAdmin", success: true,
    }).catch(nonBloquant("gouvernanceAdmin.audit"));
    await notifyAdmins(
      "dossier_admin",
      "Accès admin suspendu (inactivité)",
      `${nomDe(a)} n'a pas utilisé son accès depuis ${jours} jours : il est suspendu. Un administrateur Direction peut le réactiver depuis Rôles & Permissions.`,
      "/admin?tab=roles"
    );
  }
  if (suspendus.length || rappeles.length) {
    logger.info(`gouvernanceAdmin : ${suspendus.length} suspendu(s), ${rappeles.length} rappel(s) Direction`);
  }
  return { suspendus, rappeles };
}

let _interval = null;
export function startGouvernanceAdmin() {
  if (_interval) return;
  const cycle = () => avecVerrou("gouvernanceAdmin", 2 * 60 * 1000, () => controlerInactiviteAdmins()).catch(nonBloquant("gouvernanceAdmin"));
  setTimeout(cycle, 6 * 60 * 1000);
  _interval = setInterval(cycle, 12 * 60 * 60 * 1000);
}
