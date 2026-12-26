// Formules (26/12/2026) : une seule définition, identique côté site et côté
// serveur — noms (Gratuit / Pro / Premium, jamais l'ancien « Essentiel »),
// outils, quotas, accès d'équipe et délais de support.
import { describe, it, expect } from "vitest";
import * as serveur from "../constants/planFeatures.js";
import * as site from "../../src/constants/planFeatures.js";

const SERVEUR = serveur.LIBELLE_PLAN, SITE = site.LIBELLE_PLAN;

describe("définition des formules", () => {
  it("la table des noms du serveur est identique à celle du site", () => {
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

  it("site et serveur définissent les formules de la même façon (outils, quotas, accès, support)", () => {
    for (const cle of ["FEATURE_MIN_PLAN", "PLAN_QUOTA_ANNONCES", "PLAN_SECTEURS", "PLAN_SEATS", "PLAN_SUPPORT_SLA_HOURS"]) {
      expect(site[cle], cle).toEqual(serveur[cle]);
    }
  });

  it("chaque outil présenté sur la page des formules est verrouillé par le serveur", () => {
    for (const parPalier of Object.values(site.OUTILS_PAR_SECTEUR)) {
      for (const outils of Object.values(parPalier)) {
        for (const o of outils) if (o.feature) expect(serveur.FEATURE_MIN_PLAN, o.feature).toHaveProperty(o.feature);
      }
    }
  });
});
