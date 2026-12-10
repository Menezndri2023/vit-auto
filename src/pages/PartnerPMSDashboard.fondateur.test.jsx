import { describe, it, expect } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerPMSDashboard from "./PartnerPMSDashboard";

// 2026-12-10 : la rubrique « Founding Partner » des outils avancés est
// réservée aux participants ; un partenaire gratuit sans dossier y voyait un
// faux dossier « Brouillon ». Par lien direct, il reçoit une invitation.
const ATTENTE = { timeout: 5000 };

function ouvrir({ dossiers, route = "/partner-pms" }) {
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE" });
  connecter(p);
  // PartnerRoute attend l'utilisateur en production ; posé d'emblée ici (voir
  // CompteVerifie.validation.test.jsx), sans quoi le PMS redirige.
  try { localStorage.setItem("vit-auto-user", JSON.stringify(p)); } catch { /* indisponible */ }
  // Ordre important : « /my/all » avant « /my » (correspondance par inclusion).
  simulerApi({ user: p, routes: {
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
    expect(screen.queryByText("Founding Partner")).toBeNull();
  });

  it("présente pour un partenaire qui a un dossier", async () => {
    ouvrir({ dossiers: [{ _id: "d1", status: "soumis" }] });
    await waitFor(() => expect(screen.getAllByText("Founding Partner").length).toBeGreaterThan(0), ATTENTE);
  });

  it("par lien direct sans dossier : invitation à candidater, pas de faux brouillon", async () => {
    ouvrir({ dossiers: [], route: "/partner-pms?section=onboarding" });
    const lien = await screen.findByRole("link", { name: /candidater/ }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/partner-onboarding");
    expect(screen.queryByText(/Brouillon/)).toBeNull();
  });
});
