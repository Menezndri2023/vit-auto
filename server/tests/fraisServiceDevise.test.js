import { describe, it, expect } from "vitest";
import PricingConfig from "../models/PricingConfig.js";
import { DEFAULT_PRICING_CONFIG, GRILLES_PAYS_DEPART } from "../config/defaultPricingConfig.js";
import { computeServiceFee, computeImportEstimateFee, bornesFrais, validerGrillesPays } from "../services/pricingEngine.js";

// Lot 5b-1 (exploitant, 2026-12-04) : minimum et plafond des frais de service
// et des frais de l'estimateur d'import fixés PAR PAYS, dans la devise locale ;
// le pourcentage reste global. Jamais de bornes en dollars.
const actifs = (grillesPays = GRILLES_PAYS_DEPART) => PricingConfig.collection.insertOne({
  ...DEFAULT_PRICING_CONFIG, key: "global", grillesPays,
  serviceFee: { ...DEFAULT_PRICING_CONFIG.serviceFee, actif: true },
  importEstimateFee: { ...DEFAULT_PRICING_CONFIG.importEstimateFee, actif: true },
});

describe("frais par pays", () => {
  it("bornes des frais de service : Maroc en DH, France en €, Côte d'Ivoire en FCFA", async () => {
    await actifs();
    expect(await computeServiceFee(100, "MAD")).toBe(10);
    expect(await computeServiceFee(100, "EUR")).toBe(1);
    expect(await computeServiceFee(100000000, "XOF")).toBe(15000);
  });

  it("frais de l'estimateur d'import : 3 % borné par la grille du pays", async () => {
    await actifs();
    expect(await computeImportEstimateFee(50000, "MAD")).toBe(3300);      // 1 500 < 3 300
    expect(await computeImportEstimateFee(200000, "MAD")).toBe(6000);     // 3 %
    expect(await computeImportEstimateFee(1000000, "MAD")).toBe(16500);   // plafond
    expect(await computeImportEstimateFee(100000000, "XOF")).toBe(1000000);
  });

  it("devise sans grille : seul le pourcentage s'applique, sans borne en dollars", async () => {
    await actifs();
    expect(bornesFrais(await PricingConfig.findOne({ key: "global" }).lean(), "fraisService", "USD")).toBeNull();
    expect(await computeServiceFee(100, "USD")).toBe(0.5);
  });

  it("une borne saisie par l'admin l'emporte sur la grille de départ", async () => {
    await actifs({ ...GRILLES_PAYS_DEPART, MA: { ...GRILLES_PAYS_DEPART.MA, fraisService: { min: 15, max: 300 } } });
    expect(await computeServiceFee(100, "MAD")).toBe(15);
    expect(await computeServiceFee(1000000, "MAD")).toBe(300);
  });

  it("la validation admin des grilles conserve les bornes", () => {
    const { valeur, erreurs } = validerGrillesPays({ MA: { devise: "MAD", fraisService: { min: 10, max: 250 }, fraisEstimationImport: { min: 3300 } } });
    expect(erreurs).toEqual([]);
    expect(valeur.MA.fraisService).toEqual({ min: 10, max: 250 });
    expect(valeur.MA.fraisEstimationImport).toEqual({ min: 3300, max: null });
  });

  it("frais suspendus : zéro, quelle que soit la grille", async () => {
    expect(await computeServiceFee(100000, "MAD")).toBe(0);
    expect(await computeImportEstimateFee(100000, "MAD")).toBe(0);
  });
});
