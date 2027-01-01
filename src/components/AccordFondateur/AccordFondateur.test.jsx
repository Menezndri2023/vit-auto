import { describe, it, expect } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import AccordFondateur from "./AccordFondateur";

// Un seul espace partenaire (01/01/2027) : l'accord Partenaire Fondateur,
// ancienne rubrique de « Ma flotte », se lit dans Mon compte › Ma formule.
// « Ma formule » propose déjà de rejoindre l'offre : l'encart ne s'affiche
// que pour un fondateur (en cours ou retiré).
const ATTENTE = { timeout: 5000 };

function ouvrir(adhesion) {
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE" });
  connecter(p);
  const api = simulerApi({ user: p, routes: {
    "/api/partner-onboarding/adhesion": { offreOuverte: true, partenaireVerifie: true, fondateur: false, retire: false, finOffre: null, dossier: {}, ...adhesion },
  } });
  const rendu = renderPage(<AccordFondateur />, { route: "/profile?onglet=formule", path: "/profile" });
  return { ...rendu, ...api };
}

describe("Accord Partenaire Fondateur dans Mon compte", () => {
  it("fondateur en cours : date de fin et lien vers l'accord signé", async () => {
    ouvrir({ fondateur: true, finOffre: "2027-12-24T12:00:00Z" });
    await screen.findByText(/Votre offre est active jusqu'au 24 décembre 2027/, undefined, ATTENTE);
    expect(screen.getByRole("link", { name: /mon accord signé/ }).getAttribute("href")).toBe("/partner-onboarding");
  });

  it("offre retirée : le motif est affiché", async () => {
    ouvrir({ retire: true, dossier: { motifRetrait: "Annonces non conformes" } });
    await screen.findByText(/Annonces non conformes/, undefined, ATTENTE);
  });

  it("pas encore adhéré : aucun encart (Ma formule propose déjà l'offre)", async () => {
    const { container, appels } = ouvrir({});
    await waitFor(() => expect(appels.some((u) => u.includes("/api/partner-onboarding/adhesion"))).toBe(true), ATTENTE);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).not.toMatch(/Partenaire Fondateur|Découvrir l'offre|Brouillon/);
  });
});
