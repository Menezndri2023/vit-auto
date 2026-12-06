import { describe, it, expect } from "vitest";
import { lienAvecCanal, CANAUX_VITRINE } from "./lienCanal";
import { adresseMesuree } from "./mesureAudience";

describe("liens de vitrine marqués par canal", () => {
  it("ajoute source, support et campagne", () => {
    expect(lienAvecCanal("https://vit-auto.com/p/atlas-location", "hotel", "atlas-location"))
      .toBe("https://vit-auto.com/p/atlas-location?utm_source=hotel&utm_medium=vitrine&utm_campaign=atlas-location");
  });
  it("sans canal : l'adresse telle quelle", () => {
    expect(lienAvecCanal("https://vit-auto.com/p/x", "", "x")).toBe("https://vit-auto.com/p/x");
  });
  it("les identifiants de canal sont uniques", () => {
    expect(new Set(CANAUX_VITRINE.map((c) => c.id)).size).toBe(CANAUX_VITRINE.length);
  });
});

describe("mesure d'audience", () => {
  it("garde le canal d'un lien de vitrine", () => {
    const lien = lienAvecCanal("https://vit-auto.com/p/atlas-location", "google_business", "atlas-location");
    expect(adresseMesuree(lien)).toBe(lien);
  });
  it("n'envoie jamais une adresse porteuse d'un jeton", () => {
    for (const p of ["/avis/AbC123", "/sign/tok", "/quote/tok"]) expect(adresseMesuree(`https://vit-auto.com${p}`)).toBeNull();
  });
});
