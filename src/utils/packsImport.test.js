import { describe, it, expect } from "vitest";
import { nomPack } from "./packsImport";

describe("nomPack", () => {
  it("donne le nom affiché en français sans traducteur", () => {
    expect(nomPack("Silver")).toBe("Essentiel");
    expect(nomPack("Gold")).toBe("Accompagné");
    expect(nomPack("Platinum")).toBe("Clé en main");
  });
  it("affiche l'ancien Executive sous « Clé en main »", () => {
    expect(nomPack("Executive")).toBe("Clé en main");
  });
  it("utilise la traduction quand elle existe, sinon le français", () => {
    expect(nomPack("Gold", (k) => (k === "ie.pack.Gold" ? "Assisted" : k))).toBe("Assisted");
    expect(nomPack("Silver", (k) => k)).toBe("Essentiel");
  });
  it("laisse un code inconnu tel quel et rend vide sans code", () => {
    expect(nomPack("Autre")).toBe("Autre");
    expect(nomPack(null)).toBe("");
  });
});
