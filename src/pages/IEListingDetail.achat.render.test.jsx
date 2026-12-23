import { describe, it, expect } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import IEListingDetail from "./IEListingDetail";

// Achat import-export en 3 étapes (lot 4b, 23/12/2026) : destination → vos
// informations (celles du compte) → récapitulatif avec le délai de 72 h.
const L = {
  _id: "6b1096040000000000000c01", title: "Toyota Hilux 2021 Dubaï", make: "Toyota", model: "Hilux", year: 2021,
  status: "approved", stockQty: 1, price: 21500, currency: "USD", sourceCountry: "Émirats Arabes Unis",
  availableIn: ["Côte d'Ivoire"], incoterm: "FOB", portDepart: "Jebel Ali", photos: [], partner: { _id: "p1" },
};

describe("Réserver une annonce import-export — 3 étapes", () => {
  it("destination → vos informations pré-remplies → récapitulatif (72 h) → réservation envoyée", async () => {
    const client = utilisateurTest("client", { firstName: "Salma", lastName: "Bennani", email: "salma@example.test", phone: "+212600000000" });
    connecter(client);
    const { fetchSimule } = simulerApi({ user: client, routes: {
      "/api/import-export/transactions": { transaction: { _id: "t1" } },
      [`/api/import-export/listings/${L._id}`]: { listing: L, bonASavoir: [] },
    } });
    renderPage(<IEListingDetail />, { route: `/import-export/listings/${L._id}`, path: "/import-export/listings/:id" });

    fireEvent.click(await screen.findByRole("button", { name: /Réserver gratuitement/ }));
    expect(screen.getByText("Étape 1 sur 3 — Destination")).toBeTruthy();
    const suivant = screen.getByRole("button", { name: "Suivant →" });
    expect(suivant.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Ex : Maroc, France…"), { target: { value: "Maroc" } });
    fireEvent.change(screen.getAllByPlaceholderText("Ex : Casablanca, Marrakech…")[0], { target: { value: "Casablanca" } });
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));

    expect(screen.getByText("Étape 2 sur 3 — Vos informations")).toBeTruthy();
    const infos = screen.getByTestId("vos-informations-ie").textContent;
    expect(infos).toContain("Salma Bennani");
    expect(infos).toContain("salma@example.test");
    fireEvent.change(screen.getByPlaceholderText("Précisez vos attentes, questions sur le véhicule…"), { target: { value: "Livraison au port de Casablanca." } });
    fireEvent.click(screen.getByRole("button", { name: "Voir le récapitulatif →" }));

    const recap = screen.getByTestId("recapitulatif-ie").textContent;
    expect(recap).toContain("Toyota Hilux 2021 Dubaï");
    expect(recap).toContain("Destination : Casablanca, Maroc");
    expect(recap).toContain("Message : Livraison au port de Casablanca.");
    expect(screen.getByTestId("delai-reponse").textContent).toMatch(/72 heures pour confirmer/);
    fireEvent.click(screen.getByRole("button", { name: /Confirmer la réservation gratuite/ }));

    await waitFor(() => expect(fetchSimule.mock.calls.some(([u, o]) => u === "/api/import-export/transactions" && o?.method === "POST")).toBe(true));
    const [, o] = fetchSimule.mock.calls.find(([u, o2]) => u === "/api/import-export/transactions" && o2?.method === "POST");
    expect(JSON.parse(o.body)).toEqual({ listingId: L._id, destCountry: "Maroc", destCity: "Casablanca", notes: "Livraison au port de Casablanca." });
  });
});
