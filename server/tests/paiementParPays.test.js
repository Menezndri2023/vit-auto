import { describe, it, expect, afterEach } from "vitest";
import { methodesEnLigneParPays, etatPrestataires } from "../services/payment/gateway.js";

// Prestataires autorisés par pays (2026-12-02) : la table était enregistrée
// mais l'interface ne la lisait pas — elle sert maintenant à n'afficher que
// les moyens en ligne réellement acceptés dans le pays de l'annonce.
const ENV = { ...process.env };
afterEach(() => { process.env = { ...ENV }; });

const config = (parPays) => ({ activationPaiement: { parPays } });

describe("methodesEnLigneParPays", () => {
  it("production, Stripe branché : carte permise là où Stripe est coché, refusée là où seul ChariPay l'est", () => {
    process.env.NODE_ENV = "production";
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    delete process.env.PAYMENTS_SIMULATION;
    const r = methodesEnLigneParPays(config({ FR: ["stripe"], MA: ["charipay"] }));
    expect(r.FR).toEqual(["card"]);
    expect(r.MA).toEqual([]);
  });

  it("production sans aucune clé : aucun moyen en ligne, même coché", () => {
    process.env.NODE_ENV = "production";
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.PAYMENTS_SIMULATION;
    expect(methodesEnLigneParPays(config({ SN: ["wave", "orange_money"] })).SN).toEqual([]);
  });

  it("table stockée en Map (document Mongoose) comme en objet", () => {
    process.env.NODE_ENV = "production";
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    expect(methodesEnLigneParPays(config(new Map([["FR", ["stripe"]]]))).FR).toEqual(["card"]);
  });

  it("pays non listé : absent du résultat (aucune restriction)", () => {
    expect(methodesEnLigneParPays(config({ FR: ["stripe"] })).MA).toBeUndefined();
    expect(methodesEnLigneParPays({})).toEqual({});
  });
});

describe("etatPrestataires", () => {
  it("ChariPay signalé « pas encore intégré » (null), les autres selon leurs clés", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    const e = etatPrestataires();
    expect(e.charipay).toBeNull();
    expect(e.stripe).toBe(true);
    expect(typeof e.wave).toBe("boolean");
  });
});
