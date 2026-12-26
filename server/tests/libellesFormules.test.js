// Noms des formules (26/12/2026) : une seule table côté serveur, identique à
// celle du site — on n'affiche que Gratuit / Pro / Premium, jamais l'ancien
// « Essentiel » ni un identifiant technique.
import { describe, it, expect } from "vitest";
import { LIBELLE_PLAN as SERVEUR } from "../constants/planFeatures.js";
import { LIBELLE_PLAN as SITE } from "../../src/constants/planFeatures.js";

describe("libellés des formules", () => {
  it("la table du serveur est identique à celle du site", () => {
    expect(SERVEUR).toEqual(SITE);
  });

  it("chaque formule vendue porte un nom commercial", () => {
    expect(SERVEUR.free).toBe("Gratuit");
    expect(SERVEUR.business).toBe("Pro");
    expect(SERVEUR.individuel_plus).toBe("Pro");
    expect(SERVEUR.exportateur).toBe("Premium");
  });

  it("aucun ancien nom ni identifiant technique n'est affiché", () => {
    for (const nom of Object.values(SERVEUR)) {
      expect(nom).not.toMatch(/Essentiel|Business|Exportateur|individuel_plus/);
    }
  });
});
