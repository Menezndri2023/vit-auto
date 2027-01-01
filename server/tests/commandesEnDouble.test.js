import { describe, it, expect } from "vitest";
import { activatePlan, purchaseBoost } from "../controllers/subscriptionController.js";
import Subscription from "../models/Subscription.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Double clic (audit du circuit d'argent, 28/12/2026) : en production, quatre
// commandes d'abonnement identiques étaient nées en quelques secondes. La même
// commande passée il y a moins de 10 minutes est renvoyée. Depuis le
// 01/01/2027, la commande est active tout de suite (201) et facturée sur la
// facture mensuelle ; le second clic renvoie la même (200).

async function appeler(fn, user, body) {
  const { req, res } = mockReqRes({ user, body });
  await fn(req, res);
  return res;
}

describe("Commandes payantes en double", () => {
  it("abonnement : deux clics → une seule commande, même référence", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const a = await appeler(activatePlan, p, { planTier: "business", paymentMethod: "virement" });
    const b = await appeler(activatePlan, p, { planTier: "business", paymentMethod: "virement" });
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(200);
    expect(b.body.dejaEnregistree).toBe(true);
    expect(b.body.commande.reference).toBe(a.body.commande.reference);
    expect((await Subscription.findOne({ vendor: p._id })).paymentHistory).toHaveLength(1);
  });

  it("abonnement : une AUTRE commande (annuelle) reste possible", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await appeler(activatePlan, p, { planTier: "business", paymentMethod: "virement" });
    const annuel = await appeler(activatePlan, p, { planTier: "business", paymentMethod: "virement", periodicite: "annuel" });
    expect(annuel.body.dejaEnregistree).toBeUndefined();
    expect((await Subscription.findOne({ vendor: p._id })).paymentHistory).toHaveLength(2);
  });

  it("abonnement : une commande de plus de 10 minutes ne bloque pas une nouvelle commande", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await appeler(activatePlan, p, { planTier: "business", paymentMethod: "virement" });
    await Subscription.updateOne({ vendor: p._id }, { $set: { "paymentHistory.0.paidAt": new Date(Date.now() - 11 * 60 * 1000) } });
    await appeler(activatePlan, p, { planTier: "business", paymentMethod: "virement" });
    expect((await Subscription.findOne({ vendor: p._id })).paymentHistory).toHaveLength(2);
  });

  it("mise en avant payante : deux clics → une seule commande", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const v = await createVehicleDoc({ owner: p._id });
    const a = await appeler(purchaseBoost, p, { vehicleId: String(v._id), tier: "une_15", paymentMethod: "virement" });
    const b = await appeler(purchaseBoost, p, { vehicleId: String(v._id), tier: "une_15", paymentMethod: "virement" });
    expect(a.statusCode).toBe(201);
    expect(b.body.dejaEnregistree).toBe(true);
    expect(b.body.commande.reference).toBe(a.body.commande.reference);
    expect((await Subscription.findOne({ vendor: p._id })).boosts).toHaveLength(1);
  });
});
