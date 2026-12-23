import { describe, it, expect } from "vitest";
import { etatSuivi, etapesSuivi, titreSuivi } from "./suiviReservation";

describe("etatSuivi", () => {
  it.each([
    ["pending", 1], ["confirmed", 2], ["ready", 2], ["in_progress", 3],
    ["driver_arrived", 3], ["waiting_client_validation", 3], ["completed", 4],
  ])("%s → étape %i", (status, etape) => {
    expect(etatSuivi({ status, type: "location" }).etape).toBe(etape);
  });

  it("annulations : motif selon qui annule", () => {
    expect(etatSuivi({ status: "cancelled", cancelledBy: "client" }).message).toBe("Vous avez annulé cette demande.");
    expect(etatSuivi({ status: "cancelled", cancelledBy: "partenaire", type: "piece" }).message).toBe("Le vendeur n'a pas pu donner suite à votre demande.");
    expect(etatSuivi({ status: "cancelled", cancelReasonCode: "partner_no_response", type: "chauffeur" }).message).toMatch(/le chauffeur n'a pas répondu dans les 2 heures/);
    expect(etatSuivi({ status: "disputed" }).issue).toBe("litige");
  });

  it("libellés de frise propres à chaque service", () => {
    expect(etapesSuivi("piece").map((e) => e.label)).toEqual(["Envoyée", "Acceptée", "En livraison", "Livrée"]);
    expect(etapesSuivi("activite")[2].label).toBe("Le jour J");
    expect(etapesSuivi("inconnu")[2].label).toBe("En cours");
  });

  it("titre : véhicule, chauffeur, activité, pièce", () => {
    expect(titreSuivi({ vehicle: { marque: "Kia", modele: "Sportage" } })).toBe("Kia Sportage");
    expect(titreSuivi({ driver: { firstName: "Youssef", lastName: "A." } })).toBe("Youssef A.");
    expect(titreSuivi({ part: { title: "Alternateur" } })).toBe("Alternateur");
    expect(titreSuivi({ type: "essai" })).toBe("Demande d'essai");
  });
});
