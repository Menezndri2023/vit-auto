import { describe, it, expect } from "vitest";
import { libelleTotal, joursEntre } from "./libelleTotal";

// Audit 2026-12-16 : « Total réglé » s'affichait pour toute réservation,
// annulée ou refusée comprise — VIT AUTO n'encaisse rien.
describe("libellé du total d'une réservation", () => {
  it("annulée : non dû", () => expect(libelleTotal({ status: "cancelled" })).toMatch(/non dû/));
  it("financement refusé : non dû", () => expect(libelleTotal({ status: "pending", financingDecision: "refuse" })).toMatch(/non dû — demande refusée/));
  it("en cours : à régler au partenaire, jamais « réglé »", () => {
    for (const status of ["pending", "confirmed", "ready", "in_progress"]) {
      expect(libelleTotal({ status })).toBe("Total à régler au partenaire");
    }
  });
  it("terminée : total de la prestation", () => expect(libelleTotal({ status: "completed" })).toBe("Total de la prestation"));
  it("pièce : livreur", () => {
    expect(libelleTotal({ status: "confirmed" }, true)).toBe("Total à régler au livreur");
    expect(libelleTotal({ status: "completed" }, true)).toBe("Total payé au livreur");
  });
});

describe("jours d'une location d'après ses dates", () => {
  it("01/12 → 04/12 = 3 jours (et non 0)", () => expect(joursEntre("2027-12-01T10:00:00Z", "2027-12-04T10:00:00Z")).toBe(3));
  it("même jour = 1 jour", () => expect(joursEntre("2027-12-01T08:00:00Z", "2027-12-01T18:00:00Z")).toBe(1));
  it("dates absentes ou inversées : null", () => {
    expect(joursEntre(null, null)).toBeNull();
    expect(joursEntre("2027-12-04", "2027-12-01")).toBeNull();
  });
});
