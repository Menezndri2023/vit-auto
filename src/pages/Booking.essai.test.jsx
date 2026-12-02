import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import Booking from "./Booking";

// Revue visuelle 2026-12-02 : une demande d'essai (véhicule en vente) passait
// par l'étape « Options » de la location (GPS, siège enfant… tarifés à la
// journée). Le serveur ne compte ces options que pour une location : elles
// s'affichaient puis disparaissaient sans prévenir. Libellés de location
// (« Prise en charge », « cette réservation ») remplacés pour l'essai.
const enVente = {
  _id: "6b109604e864b2c3ce2a2279", title: "Mercedes Classe C 2022", mode: "Acheter", price: 19000,
  currency: "MAD", country: "MA", ville: "Casablanca", status: "approved", images: [],
};

describe("Demande d'essai", () => {
  it("pas d'étape Options, libellés propres à l'essai", async () => {
    const client = utilisateurTest("client", { kycStatus: "VERIFIE" });
    connecter(client);
    localStorage.setItem("vit-auto-catalogue-v1", JSON.stringify({ at: Date.now(), vehicles: [{ ...enVente, id: enVente._id }] }));
    simulerApi({ user: client, routes: { "/api/vehicles?": { vehicles: [enVente], pages: 1 } } });
    const { container } = renderPage(<Booking />, { route: `/booking/${enVente._id}`, path: "/booking/:id" });
    await screen.findByText("Date & coordonnées", {}, { timeout: 4000 });
    const etapes = container.textContent;
    expect(etapes).not.toMatch(/Options/);
    expect(etapes).not.toMatch(/Prise en charge/);
    expect(etapes).toMatch(/Documents à préparer pour cet essai/);
    expect(etapes).not.toMatch(/Contrat digital/);
  });
});
