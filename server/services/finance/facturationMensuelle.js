// ── Génération automatique des factures de commission du mois écoulé ──────
//
// Jusqu'au 2026-12-08, les factures mensuelles n'existaient que si un
// administrateur pensait à cliquer « Générer » (POST /api/invoices/generate-all).
// Rien ne partait sinon, et les relances (relancesFactures.js) n'avaient rien
// à relancer.
//
// Ce planificateur appelle EXACTEMENT la même fonction que le bouton — aucun
// taux, aucune assiette, aucun calcul ne change — pour le mois écoulé et le
// précédent. Il tourne au démarrage puis toutes les 6 h : l'instance gratuite
// de Render s'endort, un rendez-vous fixe « le 1er à minuit » serait souvent
// manqué ; un rattrapage à chaque réveil ne l'est jamais. La génération est
// idempotente (une facture par partenaire, entité et mois ; une réservation
// facturée n'est plus reprise), et le verrou empêche deux instances de la
// lancer en même temps.
//
// Désactivable sans redéploiement : FACTURATION_MENSUELLE_AUTO=false.
import logger from "../../utils/logger.js";
import { avecVerrou } from "../../utils/schedulerLock.js";
import { nonBloquant } from "../../utils/nonBloquant.js";
import { genererFacturesMensuelles } from "../../controllers/invoiceController.js";
import { moisAvecReste } from "./facturationCommissions.js";
import { suspendreFormulesImpayees } from "./facturationFormules.js";

export const facturationAutoActive = () =>
  String(process.env.FACTURATION_MENSUELLE_AUTO ?? "true").toLowerCase() !== "false";

// Les deux mois clos les plus récents, du plus ancien au plus récent.
// Calcul en UTC — c'est le fuseau de l'instance (Render), celui que la
// génération utilise pour borner le mois.
export function moisClos(maintenant = new Date()) {
  const out = [];
  for (let k = 2; k >= 1; k--) {
    const d = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - k, 1));
    out.push({ month: d.getUTCMonth() + 1, year: d.getUTCFullYear() });
  }
  return out;
}

export async function genererFacturesEchues(maintenant = new Date()) {
  if (!facturationAutoActive()) return { generated: 0, desactive: true };
  let generated = 0;
  // Les deux derniers mois clos, plus tout mois plus ancien qui a encore
  // quelque chose à facturer (13/12/2026) : un oubli n'est plus définitif.
  const vus = new Set();
  const aTraiter = [...await moisAvecReste(maintenant), ...moisClos(maintenant)]
    .filter(({ month, year }) => !vus.has(`${year}-${month}`) && vus.add(`${year}-${month}`))
    .sort((a, b) => a.year - b.year || a.month - b.month);
  for (const { month, year } of aTraiter) {
    const r = await genererFacturesMensuelles(month, year);
    generated += r.generated;
    if (r.generated) logger.info(`[facturationMensuelle] ${r.generated} facture(s) émise(s) pour ${String(month).padStart(2, "0")}/${year}`);
  }
  return { generated };
}

let _interval = null;
export function startFacturationMensuelleScheduler() {
  if (_interval || !facturationAutoActive()) return;
  // Suspension des formules pour facture impayée (01/01/2027) dans le même
  // cycle : elle lit l'état des factures que cette génération tient à jour.
  const cycle = () => avecVerrou("facturationMensuelle", 30 * 60 * 1000, async () => {
    await genererFacturesEchues();
    await suspendreFormulesImpayees();
  }).catch(nonBloquant("facturationMensuelle"));
  setTimeout(cycle, 4 * 60 * 1000);
  _interval = setInterval(cycle, 6 * 3600 * 1000);
}
