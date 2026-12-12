import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import { _reinitialiserCacheOffre } from "../hooks/useOffrePartenaire";
import Partenaires from "./Partenaires";

// 2026-12-11 : l'Offre Partenaire est facultative, ouverte jusqu'à sa date de
// fin (interrupteur de l'admin général) ; fermée, elle n'est plus proposée.
const ATTENTE = { timeout: 5000 };

function ouvrir(available) {
  simulerApi({ routes: { "/api/partner-onboarding/availability": { available, finInscriptions: "2027-06-30T23:59:59Z" } } });
  renderPage(<Partenaires />, { route: "/partenaires", path: "/partenaires" });
}

describe("Page Partenaires — Offre Partenaire", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("ouverte : présentée comme facultative, avec sa date de fin et la grille de l'Espace Gratuit", async () => {
    ouvrir(true);
    await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU 30 juin 2027/i, undefined, ATTENTE);
    expect(screen.queryByText(/1ʳᵉ ÉTAPE/)).toBeNull();
    // Location : 10 % (Offre Partenaire · Espace Pro), 15 % pour l'Espace Gratuit dès le 01/07/2027.
    expect(screen.getAllByText(/Espace Gratuit dès le 01\/07\/2027/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("15 %").length).toBeGreaterThan(0);
  });

  it("fermée : le bloc et le bouton d'accès à l'offre disparaissent", async () => {
    ouvrir(false);
    await waitFor(() => expect(document.getElementById("offre-fondateur")).toBeNull(), ATTENTE);
    expect(screen.queryByText(/Voir l'Offre Partenaire/)).toBeNull();
  });
});
