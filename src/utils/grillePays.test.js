import { describe, it, expect } from "vitest";
import { grilleDuPays, grilleDeDevise } from "./grillePays";
import { arrondiDevise } from "./arrondiConverti";

const G = {
  MA: { devise: "MAD", abonnements: { business: 199 } },
  FR: { devise: "EUR", abonnements: { business: 19 } },
  CI: { devise: "XOF", abonnements: { business: 12000 } },
};

describe("grilleDuPays (front)", () => {
  it("prend la grille du pays, telle quelle", () => {
    expect(grilleDuPays(G, "fr")).toMatchObject({ pays: "FR", devise: "EUR", abonnements: { business: 19 } });
  });
  it("pays sans grille : un pays de même devise (Sénégal → FCFA de la Côte d'Ivoire)", () => {
    expect(grilleDuPays(G, "SN", "XOF")).toMatchObject({ pays: "CI", devise: "XOF", abonnements: { business: 12000 } });
  });
  it("sinon le Maroc, en DH", () => {
    expect(grilleDuPays(G, "KE", "KES")).toMatchObject({ pays: "MA", devise: "MAD" });
  });
  it("grilles pas encore chargées : grille de repli du pays (miroir de GRILLES_PAYS_DEPART)", () => {
    expect(grilleDuPays(undefined, "FR", "EUR")).toMatchObject({ pays: "FR", devise: "EUR", abonnements: { business: 19 } });
    expect(grilleDuPays(undefined, "KE", "KES")).toMatchObject({ pays: "MA", abonnements: { business: 199 } });
  });
});

describe("grilleDeDevise — options de location et fidélité (lot 3b-2)", () => {
  it("grille du pays si elle a la devise, sinon un pays de même devise", () => {
    expect(grilleDeDevise(undefined, "MAD", "MA")).toMatchObject({ pays: "MA", options: { gps: 167 }, fidelite: { uniteParPoint: 10 } });
    expect(grilleDeDevise(undefined, "XOF", "SN")).toMatchObject({ pays: "CI", fidelite: { uniteParPoint: 600 } });
  });
  it("annonce encore en USD ou devise sans grille : rien (pas de conversion)", () => {
    expect(grilleDeDevise(undefined, "USD", "MA")).toBeNull();
    expect(grilleDeDevise(undefined, "KES", "KE")).toBeNull();
  });
});

describe("arrondiDevise", () => {
  it("à l'unité en DH et en FCFA, au centime en euros", () => {
    expect(arrondiDevise(166.6, "MAD")).toBe(167);
    expect(arrondiDevise(6999.5, "XOF")).toBe(7000);
    expect(arrondiDevise(10.555, "EUR")).toBe(10.56);
  });
});
