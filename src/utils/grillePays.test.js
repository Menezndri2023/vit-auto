import { describe, it, expect } from "vitest";
import { grilleDuPays } from "./grillePays";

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
  it("grilles pas encore chargées : grille marocaine de repli", () => {
    expect(grilleDuPays(undefined, "FR", "EUR")).toMatchObject({ pays: "MA", abonnements: { business: 199 } });
  });
});
