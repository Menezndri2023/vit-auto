// ── Relance des réclamations restées sans réponse (exploitant, 2026-12-13) ──
//
// Réservations et logistique : la partie mise en cause a 72 h pour répondre
// (Litige.echeanceReponse, posée à l'ouverture) ; l'Import/Export garde le
// délai de ses conditions acceptées. Échéance passée sans message ni pièce de
// cette partie : UNE relance (application, e-mail, et WhatsApp si c'est le
// partenaire) + une alerte à l'équipe. Aucune décision automatique : l'état du
// litige, la transaction et l'argent ne sont jamais touchés — l'équipe tranche.
//
// Tourne au démarrage puis toutes les heures (l'instance Render s'endort : on
// rattrape à chaque réveil). La relance est réservée par une écriture atomique
// (relanceEnvoyeeLe null → date) : jamais deux relances, même à deux instances.
import Litige from "../models/Litige.js";
import logger from "../utils/logger.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import { relancerLitige } from "./litigeService.js";

// Tant que l'équipe n'a pas pris le dossier en main.
const ETATS_RELANCABLES = ["opened", "evidence_requested"];

export async function relancerLitigesEchus(maintenant = new Date()) {
  const echus = await Litige.find({
    ouvert: true, etat: { $in: ETATS_RELANCABLES },
    echeanceReponse: { $ne: null, $lte: maintenant }, relanceEnvoyeeLe: null,
  }).select("_id").lean();
  let relances = 0;
  for (const { _id } of echus) {
    if (await relancerLitige(_id, maintenant).catch(nonBloquant("litigeRelances"))) relances += 1;
  }
  if (relances) logger.info(`[litigeRelances] ${relances} réclamation(s) relancée(s)`);
  return { relances };
}

let _interval = null;
export function startLitigeRelancesScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("litigeRelances", 15 * 60 * 1000, () => relancerLitigesEchus())
    .catch(nonBloquant("litigeRelances"));
  setTimeout(cycle, 5 * 60 * 1000);
  _interval = setInterval(cycle, 3600 * 1000);
}
