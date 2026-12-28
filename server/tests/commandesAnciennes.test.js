import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import { expirerCommandesSansDevise } from "../services/finance/commandesAnciennes.js";
import { createUser } from "./helpers/fixtures.js";

// Accord de l'exploitant (28/12/2026) : les commandes d'abonnement de
// septembre, sans devise et jamais réglées, ne sont plus des sommes dues.
const col = () => mongoose.connection.db.collection("subscriptions");

describe("Commandes d'abonnement sans devise", () => {
  it("passe en « failed » seulement les commandes en attente, sans devise, d'avant décembre", async () => {
    const p = await createUser({ role: "partenaire" });
    await col().insertOne({ vendor: p._id, plan: "free", paymentHistory: [
      { _id: new mongoose.Types.ObjectId(), planTier: "business", amount: 19.99, method: "card", status: "pending", paidAt: new Date("2026-09-08") },
      { _id: new mongoose.Types.ObjectId(), planTier: "business", amount: 300, devise: "MAD", method: "virement", status: "pending", paidAt: new Date("2026-09-10") },
      { _id: new mongoose.Types.ObjectId(), planTier: "business", amount: 19.99, method: "card", status: "completed", paidAt: new Date("2026-09-09") },
      { _id: new mongoose.Types.ObjectId(), planTier: "business", amount: 300, method: "virement", status: "pending", paidAt: new Date("2026-12-20") },
    ] });
    expect(await expirerCommandesSansDevise()).toBe(1);
    const h = (await col().findOne({ vendor: p._id })).paymentHistory;
    expect(h.map((x) => x.status)).toEqual(["failed", "pending", "completed", "pending"]);
    expect(h[0].devise).toBeUndefined();
  });
});
