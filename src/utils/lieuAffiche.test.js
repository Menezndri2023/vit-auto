import { describe, it, expect } from "vitest";
import { lieuAffiche } from "./lieuAffiche";

describe("lieuAffiche", () => {
  it("ne répète pas la ville déjà présente dans l'adresse", () => {
    expect(lieuAffiche("Marrakech", "100 rue mohamed al beqal, N 7 Marrakech")).toBe("100 rue mohamed al beqal, N 7 Marrakech");
    expect(lieuAffiche("Fès", "12 avenue Hassan II, Fes")).toBe("12 avenue Hassan II, Fes");
  });
  it("ajoute la ville quand l'adresse ne la cite pas", () => {
    expect(lieuAffiche("Rabat", "Agdal, rue Oued Fès")).toBe("Rabat, Agdal, rue Oued Fès");
  });
  it("ville seule ou adresse seule", () => {
    expect(lieuAffiche("Tanger", "")).toBe("Tanger");
    expect(lieuAffiche("", "Maarif")).toBe("Maarif");
    expect(lieuAffiche("", "")).toBe("");
  });
});
