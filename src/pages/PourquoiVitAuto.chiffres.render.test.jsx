import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import PourquoiVitAuto from "./PourquoiVitAuto";

// 26/12/2026 : les chiffres de « Pourquoi VIT AUTO » viennent du même décompte
// que l'accueil — plus de « 28 pays couverts » (pays paramétrés) ni de
// « 15 devises acceptées » (contraire à la règle zéro conversion).
describe("Pourquoi VIT AUTO — chiffres", () => {
  it("pays couverts = décompte réel, aucune tuile « devises acceptées »", async () => {
    simulerApi({ routes: { "/api/vehicles/public-stats": { vehicles: 611, countries: 3 } } });
    renderPage(<PourquoiVitAuto />, { route: "/pourquoi", path: "/pourquoi" });
    expect(await screen.findByText("611", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.queryByText("28")).toBeNull();
    expect(screen.queryByText(/devises acceptées/)).toBeNull();
    expect(screen.getByText("langues")).toBeTruthy();
  });
});
