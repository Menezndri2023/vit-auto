import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";

// « Utiliser ma position GPS » de la barre de recherche (2026-12-16) : la VILLE
// seule va dans le champ — « Casablanca, Maroc » ou « Localisé » ne
// correspondaient à aucune annonce du catalogue — et un échec s'affiche.
const geo = vi.hoisted(() => ({ succes: true, ville: "Casablanca" }));
vi.mock("../../utils/geo.js", async (orig) => ({
  ...(await orig()),
  getCurrentPosition: (ok, ko) => (geo.succes
    ? ok({ coords: { latitude: 33.5731, longitude: -7.5898, accuracy: 20 } })
    : ko({ code: 1 })),
  reverseGeocode: async () => (geo.ville ? { city: geo.ville, country: "Maroc", address: "Bd X" } : null),
}));

import SearchBar from "./SearchBar";

const champ = () => screen.getByPlaceholderText("Ville, quartier...");
const bouton = () => screen.getByRole("button", { name: "Utiliser ma position GPS" });

beforeEach(() => { geo.succes = true; geo.ville = "Casablanca"; simulerApi(); });

describe("Barre de recherche : utiliser ma position", () => {
  it("inscrit la ville seule, celle que le catalogue sait trouver", async () => {
    renderPage(<SearchBar />);
    fireEvent.click(bouton());
    await waitFor(() => expect(champ().value).toBe("Casablanca"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("position refusée : message clair, champ laissé vide (plus de « Localisé »)", async () => {
    geo.succes = false;
    renderPage(<SearchBar />);
    fireEvent.click(bouton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/Localisation refusée/);
    expect(champ().value).toBe("");
  });

  it("ville introuvable : invite à la saisir", async () => {
    geo.ville = null;
    renderPage(<SearchBar />);
    fireEvent.click(bouton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/ville n'a pas pu être déterminée/);
    expect(champ().value).toBe("");
  });
});
