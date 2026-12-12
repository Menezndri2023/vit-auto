import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import { _reinitialiserCacheOffre } from "../../hooks/useOffrePartenaire";
import MaFormule from "./MaFormule";

// 2026-12-12 : un partenaire gratuit déjà vérifié n'avait plus aucun accès à
// l'Offre Partenaire. La carte « Ma formule » le lui donne tant qu'elle est ouverte.
const ATTENTE = { timeout: 5000 };

function afficher(statut, available) {
  simulerApi({ routes: { "/api/partner-onboarding/availability": { available, finInscriptions: "2027-06-30T23:59:59Z" } } });
  renderPage(<MaFormule statut={statut} plan={statut === "abonne" ? "business" : undefined} />, { route: "/vendor/dashboard", path: "/vendor/dashboard" });
}

describe("Carte « Ma formule » — accès à l'Offre Partenaire", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("gratuit, offre ouverte : lien vers le dossier de l'offre", async () => {
    afficher("gratuit", true);
    const lien = await screen.findByRole("link", { name: /Rejoindre l'Offre Partenaire/ }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/partner-onboarding");
    expect(screen.getByRole("link", { name: /Passer à l'Espace Pro/ })).toBeInTheDocument();
  });

  it("gratuit, offre fermée : plus de lien", async () => {
    afficher("gratuit", false);
    await waitFor(() => expect(screen.queryByRole("link", { name: /Rejoindre l'Offre Partenaire/ })).toBeNull(), ATTENTE);
    // Laisse la réponse arriver avant de conclure.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("link", { name: /Rejoindre l'Offre Partenaire/ })).toBeNull();
  });

  it("abonné ou fondateur : jamais proposé", async () => {
    afficher("abonne", true);
    await screen.findByRole("link", { name: /Voir la formule Premium/ }, ATTENTE);
    expect(screen.queryByRole("link", { name: /Rejoindre l'Offre Partenaire/ })).toBeNull();
  });
});
