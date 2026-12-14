import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import { ListingForm } from "./ImporterDashboard";

// 14/12/2026 : le formulaire import-export était le seul sans l'encart de
// quota affiché dès l'ouverture.
const plein = {
  "/api/partner-sectors/me": { secteurs: [{ secteur: "exportateur", label: "Import / Export", actives: 5, quota: 5 }] },
};
const rien = () => {};

describe("Formulaire d'annonce import-export — quota", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });

  it("nouvelle annonce, quota atteint : encart affiché avec les chiffres du serveur", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    simulerApi({ user: p, routes: plein });
    renderPage(<ListingForm token="t" onClose={rien} onSaved={rien} />);
    const encart = await screen.findByTestId("avertissement-quota");
    expect(encart.textContent).toMatch(/Quota atteint — Import \/ Export : 5 annonces actives pour 5 autorisées/);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("modification d'une annonce existante : pas d'encart, pas d'appel au quota", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    const { appels } = simulerApi({ user: p, routes: plein });
    renderPage(<ListingForm token="t" onClose={rien} onSaved={rien} listing={{ _id: "a1", title: "Land Cruiser", photos: [] }} />);
    await screen.findByText("Modifier l'annonce");
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByTestId("avertissement-quota")).toBeNull();
    expect(appels.filter((u) => u.includes("/api/partner-sectors/me"))).toEqual([]);
  });
});
