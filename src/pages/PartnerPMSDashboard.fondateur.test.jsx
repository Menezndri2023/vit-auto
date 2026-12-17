import { describe, it, expect } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerPMSDashboard from "./PartnerPMSDashboard";
import { _reinitialiserCacheOffre } from "../hooks/useOffrePartenaire";

// 2026-12-10 : la rubrique « Founding Partner » des outils avancés est
// réservée aux participants ; un partenaire gratuit sans dossier y voyait un
// faux dossier « Brouillon ». Par lien direct, il reçoit une invitation.
const ATTENTE = { timeout: 5000 };

function ouvrir({ dossiers, route = "/partner-pms", offreOuverte = true }) {
  _reinitialiserCacheOffre();
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE" });
  connecter(p);
  // PartnerRoute attend l'utilisateur en production ; posé d'emblée ici (voir
  // CompteVerifie.validation.test.jsx), sans quoi le PMS redirige.
  try { localStorage.setItem("vit-auto-user", JSON.stringify(p)); } catch { /* indisponible */ }
  // Ordre important : « /my/all » avant « /my » (correspondance par inclusion).
  simulerApi({ user: p, routes: {
    "/api/partner-onboarding/availability": { available: offreOuverte, finInscriptions: "2027-06-30T23:59:59Z" },
    "/api/partner-onboarding/my/all": { onboardings: dossiers },
    "/api/partner-onboarding/my": dossiers.length ? { onboarding: dossiers[0] } : { notStarted: true },
  } });
  renderPage(<PartnerPMSDashboard />, { route, path: "/partner-pms" });
}

describe("Outils avancés — rubrique partenaire fondateur", () => {
  it("absente du menu pour un partenaire sans dossier", async () => {
    ouvrir({ dossiers: [] });
    await waitFor(() => expect(screen.getAllByText("Mon Showroom").length).toBeGreaterThan(0), ATTENTE);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Partenaire Fondateur")).toBeNull();
  });

  it("présente pour un partenaire qui a un dossier", async () => {
    ouvrir({ dossiers: [{ _id: "d1", status: "soumis" }] });
    await waitFor(() => expect(screen.getAllByText("Partenaire Fondateur").length).toBeGreaterThan(0), ATTENTE);
  });

  it("par lien direct sans dossier : invitation à découvrir l'offre, pas de faux brouillon", async () => {
    ouvrir({ dossiers: [], route: "/partner-pms?section=onboarding" });
    const lien = await screen.findByRole("link", { name: /Découvrir l'Offre Partenaire/ }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/partner-onboarding");
    expect(screen.queryByText(/Brouillon/)).toBeNull();
  });

  it("offre fermée : plus d'invitation, renvoi vers les formules", async () => {
    ouvrir({ dossiers: [], route: "/partner-pms?section=onboarding", offreOuverte: false });
    await screen.findByText(/L'Offre Partenaire Fondateur est terminée/, undefined, ATTENTE);
    expect(screen.queryByRole("link", { name: /Découvrir l'Offre Partenaire/ })).toBeNull();
    expect(screen.getByRole("link", { name: /voir les formules/ }).getAttribute("href")).toBe("/plans");
  });
});
