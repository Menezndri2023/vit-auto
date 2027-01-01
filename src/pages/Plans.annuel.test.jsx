import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import { _reinitialiserCacheOffre } from "../hooks/useOffrePartenaire";
import Plans from "./Plans";

// Lot 4 (exploitant, 2026-12-17) : tarif annuel « 2 mois offerts » et ligne
// de rentabilité datée, calculée sans hypothèse (prix ÷ écart de commission).

describe("Page Tarifs — annuel et rentabilité", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("Annuel : 10 mois facturés pour 12, et seuil de rentabilité du métier affiché", async () => {
    simulerApi();
    renderPage(<Plans />, { route: "/plans", path: "/plans" });

    // Mensuel par défaut : 199 DH/mois pour le Pro, rentable dès 199 ÷ 5 % = 3 980 DH (location).
    const ligne = await screen.findByTestId("rentable-business", {}, { timeout: 5000 });
    expect(ligne.textContent).not.toMatch(/01\/07\/2027/); // grille gratuite en vigueur dès maintenant
    expect(ligne.textContent.replace(/\D/g, "")).toMatch(/3980/);
    expect(screen.queryByText(/facturé en une fois/)).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: /Annuel/ }));
    const carte = screen.getByTestId("rentable-business").closest("[class*=planCard]");
    expect(carte.textContent.replace(/\D/g, "")).toMatch(/1990/);
    expect(carte.textContent).toMatch(/\/an/);
    expect(carte.textContent).toMatch(/facturé en une fois/);
    // 1 990 ÷ 12 ≈ 165,83 DH/mois ÷ 5 % → arrondi à la dizaine supérieure : 3 320 DH.
    expect(screen.getByTestId("rentable-business").textContent.replace(/\D/g, "")).toMatch(/3320/);
    expect(screen.getByRole("radio", { name: /Annuel/ }).textContent).toMatch(/2 mois offerts/);
  });

  // Durées 1, 6, 12 mois (exploitant, 01/01/2027) : 6 mois au prix de 5 ;
  // la formule s'active à la commande, facturée au mois (aucun paiement avant).
  it("6 mois : 5 mois facturés, « 1 mois offert », et la facturation au mois annoncée", async () => {
    simulerApi();
    renderPage(<Plans />, { route: "/plans", path: "/plans" });
    await screen.findByTestId("rentable-business", {}, { timeout: 5000 });
    expect(screen.getByText(/aucun paiement à l'avance/)).toBeInTheDocument();

    const six = screen.getByRole("radio", { name: /6 mois/ });
    expect(six.textContent).toMatch(/1 mois offert/);
    fireEvent.click(six);
    const carte = screen.getByTestId("rentable-business").closest("[class*=planCard]");
    expect(carte.textContent.replace(/\D/g, "")).toMatch(/995/);
    expect(carte.textContent).toMatch(/\/6 mois/);
  });
});
