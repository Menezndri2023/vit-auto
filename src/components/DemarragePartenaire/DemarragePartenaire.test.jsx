import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { simulerApi } from "../../test/renderPage";
import DemarragePartenaire from "./DemarragePartenaire";
import { lienPublication } from "../../constants/espacePartenaire";

// 2026-12-10 (exploitant) : les vérifications et l'offre partenaire doivent
// disparaître après soumission ; la publication dépend du métier.

const rendre = ({ validation = { statut: "a_completer", manquants: [] }, onboardings = [], user, nb = 0, offreOuverte = true }) => {
  simulerApi({ routes: { "/api/users/me/validation": { validation }, "/api/partner-onboarding/my/all": { onboardings },
    "/api/partner-onboarding/availability": { available: offreOuverte } } });
  return render(<MemoryRouter><DemarragePartenaire token="t" user={user} nbAnnonces={nb} /></MemoryRouter>);
};

describe("Démarrer comme partenaire", () => {
  it("chauffeur : « Publier votre profil chauffeur », jamais « Importer ma flotte » ; l'offre Fondateur est facultative", async () => {
    rendre({ user: { role: "partenaire", partnerActivity: "chauffeur" } });
    expect(await screen.findByText("Publier votre profil chauffeur")).toBeTruthy();
    expect(screen.queryByText("Importer ma flotte")).toBeNull();
    expect(screen.getByText("Publier mon profil").getAttribute("href")).toBe("/vendor?type=chauffeur");
    expect(screen.getByText("Offre Partenaire Fondateur (facultatif)")).toBeTruthy();
    expect(screen.getByText(/1 étape sur 2/)).toBeTruthy();
  });

  it("pièces transmises et profil envoyé : la carte disparaît, même sans dossier Fondateur", async () => {
    const { container } = rendre({ validation: { statut: "valide", manquants: [] }, user: { role: "partenaire", partnerActivity: "chauffeur" }, nb: 1 });
    await new Promise((r) => setTimeout(r, 30));
    expect(container.textContent).toBe("");
  });

  it("dossier Fondateur soumis : l'offre n'est plus proposée ; signature attendue : seule l'action demandée reste", async () => {
    rendre({ user: { role: "partenaire", partnerActivity: "loueur" }, onboardings: [{ status: "soumis" }] });
    expect(await screen.findByText("Mettre votre flotte en ligne")).toBeTruthy();
    expect(screen.queryByText(/Offre Partenaire/)).toBeNull();
  });

  it("signature attendue alors que tout le reste est fait : la carte reste, avec l'action à faire", async () => {
    rendre({ validation: { statut: "valide", manquants: [] }, user: { role: "partenaire", partnerActivity: "loueur" }, onboardings: [{ status: "loi_envoyee" }], nb: 3 });
    expect(await screen.findByText("Offre Partenaire Fondateur : action requise")).toBeTruthy();
    expect(screen.getByText(/lettre d'intention vous attend/)).toBeTruthy();
  });

  it("offre terminée (date de fin ou interrupteur) : elle n'est plus proposée", async () => {
    rendre({ user: { role: "partenaire", partnerActivity: "loueur" }, offreOuverte: false });
    expect(await screen.findByText("Mettre votre flotte en ligne")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/Offre Partenaire/)).toBeNull();
  });

  it("page de publication selon le métier", () => {
    expect(lienPublication({ partnerActivity: "chauffeur" })).toBe("/vendor?type=chauffeur");
    expect(lienPublication({ partnerActivity: "loisirs" })).toBe("/vendor/submit-activity");
    expect(lienPublication({ partnerActivity: "pieces" })).toBe("/vendor/submit-part");
    expect(lienPublication({ partnerActivity: "exportateur" })).toBe("/importer-dashboard");
    expect(lienPublication({ partnerActivity: "chauffeur", partnerActivities: ["loueur"] })).toBe("/vendor");
  });
});
