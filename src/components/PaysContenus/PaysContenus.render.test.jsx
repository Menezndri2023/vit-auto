import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../../test/renderPage";
import PaysContenus from "./PaysContenus";

// Règle de l'exploitant (2026-11-29) : « National (Maroc) avant tout, et
// affichage international pour les autres pays qui consultent et qui n'ont
// pas encore de contenu ». Le pays couvert ou non vient du serveur
// (GET /api/vehicles/public-stats → paysCouverts).

const routes = (pays) => ({
  "/api/vehicles/public-stats": { paysCouverts: ["FR", "MA"] },
  "/api/geo/my-country": { country: pays },
});

describe("Pays des contenus — Maroc d'abord, international ailleurs", () => {
  let erreurs;
  beforeEach(() => {
    erreurs = surveillerErreurs();
    try { sessionStorage.clear(); localStorage.clear(); } catch { /* rien */ }
  });

  it("visiteur d'un pays sans partenaire : vue internationale et explication", async () => {
    simulerApi({ routes: routes("SN") });
    renderPage(<PaysContenus />);
    expect(await screen.findByText(/Pas encore de partenaire en Sénégal|Pas encore de partenaire en/)).toBeTruthy();
    expect(screen.getByRole("combobox").value).toBe("INTL");
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("visiteur au Maroc : offres du Maroc, aucun bandeau de repli", async () => {
    simulerApi({ routes: routes("MA") });
    renderPage(<PaysContenus />);
    const choix = await screen.findByRole("combobox");
    await screen.findByDisplayValue(/Maroc/);
    expect(choix.value).toBe("MA");
    expect(screen.queryByText(/Pas encore de partenaire/)).toBeNull();
  });
});
