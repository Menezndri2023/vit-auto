import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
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
    // Location : 10 % (Offre Partenaire · Espace Pro), 15 % pour l'Espace Gratuit (en vigueur, sans date à venir).
    expect(screen.getAllByText(/^Espace Gratuit$/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/01\/07\/2027/);
    expect(screen.getAllByText("15 %").length).toBeGreaterThan(0);
  });

  it("partenaire déjà inscrit : le bouton de l'offre mène à son dossier, pas à l'inscription", async () => {
    const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE" });
    connecter(p);
    simulerApi({ user: p, routes: { "/api/partner-onboarding/availability": { available: true, finInscriptions: "2027-06-30T23:59:59Z" } } });
    renderPage(<Partenaires />, { route: "/partenaires", path: "/partenaires" });
    const lien = await screen.findByRole("link", { name: /Rejoindre l'Offre Partenaire/ }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/partner-onboarding");
  });

  it("visiteur : le bouton de l'offre mène à l'inscription", async () => {
    ouvrir(true);
    await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
    const bloc = document.getElementById("offre-fondateur");
    expect(bloc.querySelector('a[href="/register?role=partenaire&from=partenaires"]')).not.toBeNull();
    expect(bloc.querySelector('a[href="/partner-onboarding"]')).toBeNull();
  });

  it("fermée : le bloc et le bouton d'accès à l'offre disparaissent", async () => {
    ouvrir(false);
    await waitFor(() => expect(document.getElementById("offre-fondateur")).toBeNull(), ATTENTE);
    expect(screen.queryByText(/Voir l'Offre Partenaire/)).toBeNull();
  });
});
