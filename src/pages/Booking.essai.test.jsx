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
    // Parcours client en 3 étapes (22/12/2026).
    await screen.findByText("Date de l'essai", {}, { timeout: 4000 });
    expect(screen.getByText("Vos informations")).toBeTruthy();
    expect(screen.getByText("Récapitulatif")).toBeTruthy();
    const etapes = container.textContent;
    expect(etapes).not.toMatch(/Options/);
    expect(etapes).not.toMatch(/Prise en charge/);
    expect(etapes).toMatch(/Documents à préparer pour cet essai/);
    expect(etapes).not.toMatch(/Contrat digital/);
  });

  it("location : 3 étapes ; les options se choisissent avec les dates, les coordonnées à l'étape 2", async () => {
    const client = utilisateurTest("client", { kycStatus: "VERIFIE" });
    connecter(client);
    const enLocation = { _id: "6b109604e864b2c3ce2a2280", title: "Dacia Duster", mode: "Louer", pricePerDay: 300, currency: "MAD", country: "MA", ville: "Casablanca", status: "approved", images: [] };
    localStorage.setItem("vit-auto-catalogue-v1", JSON.stringify({ at: Date.now(), vehicles: [{ ...enLocation, id: enLocation._id }] }));
    simulerApi({ user: client, routes: { "/api/vehicles?": { vehicles: [enLocation], pages: 1 } } });
    const { container } = renderPage(<Booking />, { route: `/booking/${enLocation._id}`, path: "/booking/:id" });
    await screen.findByText("Dates et options", {}, { timeout: 4000 });
    expect(screen.getByText("Vos informations")).toBeTruthy();
    expect(screen.getByText("Récapitulatif")).toBeTruthy();
    expect(container.textContent).not.toMatch(/Coordonnées/);
    expect(container.textContent).toMatch(/Options supplémentaires/);
    expect(container.textContent).toMatch(/demandée à l'étape « Vos informations »/);
    expect(screen.getByRole("button", { name: /Suivant/ }).disabled).toBe(true); // dates à choisir
  });

  it("location 2 jours minimum : avant les dates, le total porte sur 2 jours et le dit (26/12)", async () => {
    const client = utilisateurTest("client", { kycStatus: "VERIFIE" });
    connecter(client);
    const v = { _id: "6b109604e864b2c3ce2a2281", title: "Renault Clio", mode: "Louer", pricePerDay: 320, prixDevise: "MAD", currency: "MAD", dureeMinLocation: 2, country: "MA", ville: "Marrakech", status: "approved", images: [] };
    localStorage.setItem("vit-auto-catalogue-v1", JSON.stringify({ at: Date.now(), vehicles: [{ ...v, id: v._id }] }));
    simulerApi({ user: client, routes: { "/api/vehicles?": { vehicles: [v], pages: 1 } } });
    const { container } = renderPage(<Booking />, { route: `/booking/${v._id}`, path: "/booking/:id" });
    await screen.findByText("Total pour 2 jours minimum", {}, { timeout: 4000 });
    const total = container.querySelector("aside [class*=sidebarTotal]").textContent.replace(/\s/g, "");
    expect(total).toMatch(/640/);
  });
});

