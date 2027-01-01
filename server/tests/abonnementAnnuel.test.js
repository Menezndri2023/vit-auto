import { describe, it, expect } from "vitest";
import { activatePlan, MOIS_FACTURES_PAR_AN } from "../controllers/subscriptionController.js";
import Subscription from "../models/Subscription.js";
import CommissionLedger from "../models/CommissionLedger.js";
import { MOIS_FACTURES } from "../constants/subscriptionPlans.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Durées d'abonnement (exploitant, 01/01/2027) : 1, 6 ou 12 mois — 6 mois au
// prix de 5, 12 mois au prix de 10 (« 2 mois offerts », 17/12/2026). La formule
// s'ouvre à la commande pour la durée choisie ; le montant part au registre.

async function commander(user, corps) {
  const { req, res } = mockReqRes({ user, body: { planTier: "business", ...corps } });
  await activatePlan(req, res);
  return res;
}

const jours = (d) => (new Date(d) - Date.now()) / 864e5;

describe("Durées d'abonnement", () => {
  it("1, 6 et 12 mois : 1, 5 et 10 mois facturés, dans la devise du pays", async () => {
    expect(MOIS_FACTURES_PAR_AN).toBe(10);
    expect(MOIS_FACTURES).toEqual({ 1: 1, 6: 5, 12: 10 });
    const r = {};
    for (const duree of [1, 6, 12]) {
      const p = await createUser({ role: "partenaire", country: "MA" });
      r[duree] = await commander(p, { dureeMois: duree });
      expect(r[duree].statusCode).toBe(201);
      const sub = await Subscription.findOne({ vendor: p._id });
      expect(sub.paymentHistory[0].dureeMois).toBe(duree);
      const ligne = await CommissionLedger.findOne({ transactionType: "subscription", partnerId: p._id }).lean();
      expect(ligne.commissionAmount).toBe(r[duree].body.commande.montant);
      expect(ligne.libelle).toBe(`Abonnement Pro — ${duree} mois`);
    }
    expect(r[6].body.commande.montant).toBe(r[1].body.commande.montant * 5);
    expect(r[12].body.commande.montant).toBe(r[1].body.commande.montant * 10);
    expect(new Set([r[1], r[6], r[12]].map((x) => x.body.commande.devise)).size).toBe(1);
  });

  it("ouvre la formule pour la durée choisie ; l'ancien « periodicite: annuel » vaut 12 mois", async () => {
    const attendus = [[{ dureeMois: 1 }, 27, 32], [{ dureeMois: 6 }, 178, 186], [{ periodicite: "annuel" }, 360, 370]];
    for (const [corps, min, max] of attendus) {
      const p = await createUser({ role: "partenaire", country: "MA" });
      expect((await commander(p, corps)).statusCode).toBe(201);
      const sub = await Subscription.findOne({ vendor: p._id }).lean();
      expect(sub.planDetails.isActive).toBe(true);
      expect(jours(sub.planDetails.endDate)).toBeGreaterThan(min);
      expect(jours(sub.planDetails.endDate)).toBeLessThan(max);
    }
  });

  it("refuse une autre durée", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const res = await commander(p, { dureeMois: 3 });
    expect(res.statusCode).toBe(400);
    expect(await CommissionLedger.countDocuments({ partnerId: p._id })).toBe(0);
  });
});
