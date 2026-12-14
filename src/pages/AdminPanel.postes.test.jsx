import { describe, it, expect } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest } from "../test/renderPage";
import AdminPanel from "./AdminPanel";

// Simulation par poste (14/12/2026) : un admin restreint qui suivait un lien
// /admin?tab=roles voyait l'écran des rôles se dessiner (vide, le serveur
// refusant les données), et l'écran « Pièces » s'affichait au Support alors
// que le serveur le réserve au catalogue.
describe("Panneau d'administration — écrans hors du poste", () => {
  it("un lien direct vers un écran interdit ramène à « Mon poste » ; « Pièces » absent pour le Support", async () => {
    connecter(utilisateurTest("admin", { adminScope: ["support", "moderation"] }));
    const { container } = renderPage(<AdminPanel />, { route: "/admin?tab=roles", path: "/admin" });
    await waitFor(() => expect(container.querySelectorAll("button[data-onglet]").length, container.textContent.slice(0, 300)).toBeGreaterThan(3), { timeout: 5000 });

    expect(container.querySelector('button[data-onglet="roles"]')).toBeNull();
    expect(container.querySelector('button[data-onglet="mon_poste"][class*="navActive"]')).not.toBeNull();
    expect(container.querySelector('button[data-onglet="annonces"]')).toBeNull();
  });
});
