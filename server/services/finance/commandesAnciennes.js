// Commandes d'abonnement antérieures au passage en devise du pays (accord de
// l'exploitant du 28/12/2026). Cinq commandes de septembre 2026 (19,99 et
// 49,99, sans devise, jamais réglées) restaient « en attente » : elles
// s'affichaient aux partenaires comme des sommes dues en USD. Elles passent en
// « failed » (même statut qu'une demande rejetée par l'administration).
// Ciblage strict : en attente, SANS devise, passée avant le 1er décembre 2026.
import Subscription from "../../models/Subscription.js";

export const AVANT = new Date(Date.UTC(2026, 11, 1));

// Mise à jour directe (arrayFilters) : charger le document appliquerait le
// défaut « USD » du schéma aux lignes sans devise et l'écrirait en base.
export async function expirerCommandesSansDevise() {
  const cond = { status: "pending", paidAt: { $lt: AVANT }, devise: { $in: [null] } };
  const r = await Subscription.updateMany(
    { paymentHistory: { $elemMatch: cond } },
    { $set: { "paymentHistory.$[c].status": "failed" } },
    { arrayFilters: [{ "c.status": "pending", "c.paidAt": { $lt: AVANT }, "c.devise": { $in: [null] } }], strict: false },
  );
  return r.modifiedCount || 0;
}
