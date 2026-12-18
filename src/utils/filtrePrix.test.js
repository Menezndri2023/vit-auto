import { describe, it, expect } from "vitest";
import { prixComparable, pasArrondi, bornesPrix, passeFiltrePrix } from "./filtrePrix";

const loc = (pricePerDay, prixDevise = "MAD") => ({ pricePerDay, prixDevise });

describe("filtre prix du catalogue — devise du pays, sans conversion", () => {
  it("compare seulement une annonce dans la devise du pays", () => {
    expect(prixComparable(loc(450), "Louer", "MAD")).toBe(450);
    expect(prixComparable(loc(45, null), "Louer", "MAD")).toBeNull(); // ancienne annonce en USD
    expect(prixComparable(loc(45, "EUR"), "Louer", "MAD")).toBeNull();
    expect(prixComparable({ priceForSale: 180000, prixDevise: "MAD" }, "Acheter", "MAD")).toBe(180000);
  });
  it("aucun filtre par défaut ; une annonce non comparable reste visible", () => {
    expect(passeFiltrePrix(loc(5000), "Louer", "MAD", null)).toBe(true);
    expect(passeFiltrePrix(loc(500), "Louer", "MAD", 400)).toBe(false);
    expect(passeFiltrePrix(loc(400), "Louer", "MAD", 400)).toBe(true);
    expect(passeFiltrePrix(loc(500, null), "Louer", "MAD", 100)).toBe(true);
  });
  it("borne haute = prix le plus élevé arrondi à un pas rond", () => {
    expect(pasArrondi(3000)).toBe(50);
    expect(pasArrondi(250000)).toBe(5000);
    expect(bornesPrix([loc(300), loc(2960), loc(10, null)], "Louer", "MAD")).toEqual({ max: 3000, pas: 50 });
    expect(bornesPrix([loc(10, null)], "Louer", "MAD")).toBeNull();
  });
});
