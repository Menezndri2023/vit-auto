import { describe, it, expect } from "vitest";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { GRILLES_COMMISSION_REPLI } from "../../src/constants/grillesCommission.js";

// Les pages Tarifs et Partenaires affichent ce repli avant la réponse de
// /api/pricing/config : il doit annoncer exactement les taux du serveur
// (grille des fondateurs et abonnés, grille de l'Espace Gratuit et sa date).
describe("Grilles de commission — miroir front ↔ serveur", () => {
  it("standard, premium, gratuit et date d'effet identiques", () => {
    const c = DEFAULT_PRICING_CONFIG.commissions;
    expect(GRILLES_COMMISSION_REPLI.standard).toEqual(c.standard);
    expect(GRILLES_COMMISSION_REPLI.premium).toEqual(c.premium);
    expect(GRILLES_COMMISSION_REPLI.gratuit).toEqual(c.gratuit);
    expect(new Date(GRILLES_COMMISSION_REPLI.gratuitDepuis).toISOString()).toBe(new Date(c.gratuitDepuis).toISOString());
    expect(new Date(GRILLES_COMMISSION_REPLI.gratuitAnciensDepuis).toISOString()).toBe(new Date(c.gratuitAnciensDepuis).toISOString());
  });
});
