// ═══════════════════════════════════════════════════════════════════════════
// Relances des factures de commissions (référentiel financier v1.0, §5.2).
//
// Chaque jour :
//   1. une facture non soldée dont l'échéance est passée devient « en retard »
//      (constat, pas une sanction : aucune pénalité, aucune suspension) ;
//   2. SEULEMENT si l'exploitant a activé les relances (PricingConfig
//      .relancesFactures) : rappel avant échéance, première relance après
//      échéance, puis relances suivantes à la fréquence choisie, dans la limite
//      fixée (3 au plus, politique d'envoi du projet).
// Chaque envoi est historisé dans Invoice.relances ; une facture contestée,
// annulée ou réglée n'est jamais relancée ; un compte de test, supprimé ou
// désactivé non plus.
// ═══════════════════════════════════════════════════════════════════════════
import Invoice from "../../models/Invoice.js";
import User from "../../models/User.js";
import Notification from "../../models/Notification.js";
import logger from "../../utils/logger.js";
import { avecVerrou } from "../../utils/schedulerLock.js";
import { nonBloquant } from "../../utils/nonBloquant.js";
import { reglagesRelances } from "./configFinance.js";

const JOUR = 24 * 3600 * 1000;
const OUVERTES = ["pending", "partially_paid", "overdue"];

const reste = (inv) => Math.max(Math.round(((inv.totalCommission || 0) - (inv.montantRegle || 0)) * 100) / 100, 0);

/** Relance due pour cette facture aujourd'hui, ou null. Pure : testable sans base. */
export function relanceDue(inv, reglages, now = new Date()) {
  if (!reglages?.actif || !OUVERTES.includes(inv.status) || !inv.dueDate || reste(inv) <= 0) return null;
  const echeance = new Date(inv.dueDate).getTime();
  const t = now.getTime();
  const historique = inv.relances || [];

  if (t < echeance) {
    const j = reglages.joursAvantEcheance;
    if (j == null || t < echeance - j * JOUR) return null;
    return historique.some((r) => r.type === "avant_echeance") ? null : { type: "avant_echeance", numero: 1 };
  }

  const premiere = reglages.premiereRelanceJoursApres;
  if (premiere == null) return null;
  const retards = historique.filter((r) => r.type === "retard");
  const max = Math.min(reglages.maxRelances ?? 1, 3);
  if (retards.length >= max) return null;
  if (retards.length === 0) return t >= echeance + premiere * JOUR ? { type: "retard", numero: 1 } : null;
  if (reglages.frequenceJours == null) return null;
  const derniere = Math.max(...retards.map((r) => new Date(r.envoyeeLe).getTime()));
  return t >= derniere + reglages.frequenceJours * JOUR ? { type: "retard", numero: retards.length + 1 } : null;
}

function texteRelance(inv, relance) {
  const montant = `${reste(inv)} ${inv.devise || "USD"}`;
  const echeance = new Date(inv.dueDate).toLocaleDateString("fr-FR");
  if (relance.type === "avant_echeance") {
    return { titre: `Rappel : facture ${inv.reference} à régler avant le ${echeance}`, message: `Votre facture ${inv.reference} (reste à régler : ${montant}) arrive à échéance le ${echeance}. Coordonnées de virement et référence à indiquer : Tableau de bord › Factures et règlements.` };
  }
  return { titre: `Facture ${inv.reference} non réglée`, message: `Votre facture ${inv.reference} est échue depuis le ${echeance} ; reste à régler : ${montant}. Si vous avez déjà viré cette somme, déclarez votre virement dans Tableau de bord › Factures et règlements ; sinon, contactez le support en cas de difficulté.` };
}

export async function traiterFactures(now = new Date()) {
  // 1. Retards constatés (indépendant des relances).
  const retard = await Invoice.updateMany(
    { status: { $in: ["pending", "partially_paid"] }, dueDate: { $lt: now } },
    { $set: { status: "overdue" } }
  );

  // 2. Relances, seulement si activées.
  const reglages = await reglagesRelances();
  let envoyees = 0;
  if (reglages.actif) {
    const factures = await Invoice.find({ status: { $in: OUVERTES }, dueDate: { $ne: null } }).limit(0)
      .select("reference partner status dueDate totalCommission montantRegle devise relances").lean();
    const partenaires = new Map((await User.find({ _id: { $in: [...new Set(factures.map((f) => String(f.partner)))] } })
      .select("isTestAccount deletedAt isActive").lean()).map((u) => [String(u._id), u]));
    for (const inv of factures) {
      const u = partenaires.get(String(inv.partner));
      if (!u || u.isTestAccount || u.deletedAt || u.isActive === false) continue;
      const relance = relanceDue(inv, reglages, now);
      if (!relance) continue;
      // Écriture conditionnelle : deux cycles concurrents n'envoient jamais la même relance.
      const garde = relance.type === "avant_echeance"
        ? { "relances.type": { $ne: "avant_echeance" } }
        : { $expr: { $eq: [{ $size: { $filter: { input: { $ifNull: ["$relances", []] }, as: "r", cond: { $eq: ["$$r.type", "retard"] } } } }, relance.numero - 1] } };
      const ok = await Invoice.updateOne({ _id: inv._id, ...garde }, { $push: { relances: { type: relance.type, numero: relance.numero, envoyeeLe: now } } });
      if (!ok.modifiedCount) continue;
      const { titre, message } = texteRelance(inv, relance);
      await Notification.create({ user: inv.partner, type: "invoice_available", titre, message, lien: "/vendor/dashboard?tab=finances" }).catch(nonBloquant("relancesFactures"));
      envoyees++;
    }
  }
  return { enRetard: retard.modifiedCount || 0, relances: envoyees };
}

let _interval = null;
export function startInvoiceReminderScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("relancesFactures", 30 * 60 * 1000, () => traiterFactures())
    .then((r) => { if (r?.result && (r.result.enRetard || r.result.relances)) logger.info(`[relancesFactures] ${r.result.enRetard} facture(s) en retard, ${r.result.relances} relance(s)`); })
    .catch(nonBloquant("relancesFactures"));
  setTimeout(cycle, 7 * 60 * 1000);
  _interval = setInterval(cycle, 24 * 3600 * 1000);
}
