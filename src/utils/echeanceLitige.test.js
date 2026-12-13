import { describe, it, expect } from "vitest";
import { texteEcheance } from "./echeanceLitige";

// Échéance de réponse d'une réclamation (72 h réservations/logistique, 2026-12-13).
describe("texteEcheance", () => {
  const maintenant = new Date("2026-12-13T12:00:00Z");
  it("sans échéance : « non définie »", () => {
    expect(texteEcheance({ echeanceReponse: null, etat: "opened" }, maintenant)).toBe("échéance non définie");
  });
  it("échéance à venir : date ET heure, sans mention de dépassement", () => {
    const t = texteEcheance({ echeanceReponse: "2026-12-16T12:00:00Z", etat: "opened" }, maintenant);
    expect(t).toMatch(/^avant le 16 déc\. 2026/);
    expect(t).toMatch(/\d{2}:\d{2}/);
    expect(t).not.toMatch(/dépassé/);
  });
  it("échéance passée : délai dépassé, puis relance datée", () => {
    const l = { echeanceReponse: "2026-12-10T12:00:00Z", etat: "opened" };
    expect(texteEcheance(l, maintenant)).toMatch(/— délai dépassé$/);
    expect(texteEcheance({ ...l, relanceEnvoyeeLe: "2026-12-10T13:00:00Z" }, maintenant)).toMatch(/délai dépassé, relance envoyée le 10 déc\. 2026/);
  });
  it("réclamation close : plus de mention de dépassement", () => {
    expect(texteEcheance({ echeanceReponse: "2026-12-10T12:00:00Z", etat: "closed" }, maintenant)).not.toMatch(/dépassé/);
  });
});
