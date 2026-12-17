import { describe, it, expect } from "vitest";
import { activatePlan, activerPlanPaye, MOIS_FACTURES_PAR_AN } from "../controllers/subscriptionController.js";
import Subscription from "../models/Subscription.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Tarif annuel (exploitant, 2026-12-17) : « 2 mois offerts » — la commande
// facture 10 mois de la grille du pays, et le plan s'ouvre pour 12 mois.

async function commander(user, corps) {
  const { req, res } = mockReqRes({ user, body: { planTier: "business", paymentMethod: "virement", ...corps } });
  await activatePlan(req, res);
  return res;
}

describe("Abonnement annuel", () => {
  it("facture 10 mois pour 12, dans la devise du pays", async () => {
    expect(MOIS_FACTURES_PAR_AN).toBe(10);
    const p = await createUser({ role: "partenaire", country: "MA" });
    const mensuel = await commander(p, {});
    const p2 = await createUser({ role: "partenaire", country: "MA" });
    const annuel = await commander(p2, { periodicite: "annuel" });
    expect(mensuel.statusCode).toBe(202);
    expect(annuel.statusCode).toBe(202);
    expect(annuel.body.commande.devise).toBe(mensuel.body.commande.devise);
    expect(annuel.body.commande.montant).toBe(mensuel.body.commande.montant * 10);
    const sub = await Subscription.findOne({ vendor: p2._id });
    expect(sub.paymentHistory[0].dureeMois).toBe(12);
  });

  it("à la confirmation, ouvre le plan 12 mois (et 1 mois pour une commande mensuelle)", async () => {
    const pa = await createUser({ role: "partenaire", country: "MA" });
    await commander(pa, { periodicite: "annuel" });
    const subA = await Subscription.findOne({ vendor: pa._id });
    expect((await activerPlanPaye(subA, subA.paymentHistory[0])).ok).toBe(true);
    const finA = (await Subscription.findOne({ vendor: pa._id })).planDetails.endDate;
    const joursA = (finA - Date.now()) / 864e5;
    expect(joursA).toBeGreaterThan(360);
    expect(joursA).toBeLessThan(370);

    const pm = await createUser({ role: "partenaire", country: "MA" });
    await commander(pm, {});
    const subM = await Subscription.findOne({ vendor: pm._id });
    await activerPlanPaye(subM, subM.paymentHistory[0]);
    const joursM = ((await Subscription.findOne({ vendor: pm._id })).planDetails.endDate - Date.now()) / 864e5;
    expect(joursM).toBeLessThan(32);
  });
});
