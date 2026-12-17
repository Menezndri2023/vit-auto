import { describe, it, expect } from "vitest";
import { titreVehicule } from "./titreVehicule";

describe("titreVehicule", () => {
  it("ne répète pas la marque et le modèle déjà dans le titre", () => {
    expect(titreVehicule({ title: "Kia Sportage 2024", marque: "Kia", modele: "Sportage" })).toBe("Kia Sportage 2024");
    expect(titreVehicule({ title: "Volkswagen Touareg 2021", marque: "volkswagen", modele: "TOUAREG" })).toBe("Volkswagen Touareg 2021");
  });
  it("complète un titre qui ne cite pas le modèle", () => {
    expect(titreVehicule({ title: "SUV familial", marque: "Dacia", modele: "Duster" })).toBe("SUV familial Dacia Duster");
    expect(titreVehicule({ title: "Kia 2024", marque: "Kia", modele: "Sportage" })).toBe("Kia 2024 Sportage");
  });
  it("se replie sur la marque/modèle ou « Véhicule »", () => {
    expect(titreVehicule({ marque: "Kia", modele: "Picanto" })).toBe("Kia Picanto");
    expect(titreVehicule({})).toBe("Véhicule");
  });
});
