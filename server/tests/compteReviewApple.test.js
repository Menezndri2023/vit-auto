import { describe, it, expect } from "vitest";
import { retirerCompteReviewPartenaire, EMAIL_REVIEW_PARTENAIRE } from "../services/compteReviewApple.js";
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import { createUser, createVehicleDoc, createDriverDoc } from "./helpers/fixtures.js";

// 14/12/2026 : le compte de revue Apple restait public après la revue (même
// effet que creerCompteReviewApple.mjs --retirer, appliqué au démarrage).
describe("Retrait du compte partenaire de revue Apple", () => {
  it("archive ses annonces, le repasse en compte de test, ne touche à personne d'autre", async () => {
    const review = await createUser({ role: "partenaire", email: EMAIL_REVIEW_PARTENAIRE, isTestAccount: false });
    const autre = await createUser({ role: "partenaire" });
    const v = await createVehicleDoc({ owner: review._id });
    const d = await createDriverDoc({ owner: review._id, status: "approved" });
    const vAutre = await createVehicleDoc({ owner: autre._id });

    const r = await retirerCompteReviewPartenaire();
    expect(r).toEqual({ trouve: true, vehicules: 1, chauffeurs: 1 });
    expect((await User.findById(review._id).lean()).isTestAccount).toBe(true);
    expect((await Vehicle.findById(v._id).lean()).status).toBe("archived");
    expect((await Driver.findById(d._id).lean()).status).toBe("archived");
    expect((await Vehicle.findById(vAutre._id).lean()).status).toBe("approved");
    expect((await User.findById(autre._id).lean()).isTestAccount).not.toBe(true);
  });
  it("sans compte de revue : rien à faire", async () => {
    expect(await retirerCompteReviewPartenaire()).toEqual({ trouve: false, vehicules: 0, chauffeurs: 0 });
  });
});
