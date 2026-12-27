import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { simulerApi } from "../../test/renderPage";
import DemarragePartenaire from "./DemarragePartenaire";
import { I18nProvider } from "../../context/I18nContext";
import { lienPublication } from "../../constants/espacePartenaire";

// 2026-12-10 (exploitant) : les vérifications et l'offre partenaire doivent
// disparaître après soumission ; la publication dépend du métier.

const rendre = ({ validation = { statut: "a_completer", manquants: [] }, onboardings = [], user, nb = 0, offreOuverte = true }) => {
  simulerApi({ routes: { "/api/users/me/validation": { validation }, "/api/partner-onboarding/my/all": { onboardings },
    "/api/partner-onboarding/availability": { available: offreOuverte } } });
  return render(<MemoryRouter><DemarragePartenaire token="t" user={user} nbAnnonces={nb} /></MemoryRouter>, { wrapper: I18nProvider });
};

describe("Démarrer comme partenaire", () => {
  it("chauffeur : « Publier votre profil chauffeur », jamais « Importer ma flotte » ; l'offre Fondateur est facultative", async () => {
    rendre({ user: { role: "partenaire", partnerActivity: "chauffeur" } });
    expect(await screen.findByText("Publier votre profil chauffeur")).toBeTruthy();
    expect(screen.queryByText("Importer ma flotte")).toBeNull();
    expect(screen.getByText("Publier mon profil").getAttribute("href")).toBe("/vendor?type=chauffeur");
    expect(screen.getByText("Offre Partenaire Fondateur (facultatif)")).toBeTruthy();
    expect(screen.getByText(/1 étape sur 3/)).toBeTruthy();   // identité ✓, coordonnées, profil
  });

  it("pièces transmises et profil envoyé : la carte disparaît, même sans dossier Fondateur", async () => {
    const { container } = rendre({ validation: { statut: "valide", manquants: [] }, user: { role: "partenaire", partnerActivity: "chauffeur", phone: "+212600000001", business: { city: "Rabat" } }, nb: 2 });
    await new Promise((r) => setTimeout(r, 30));
    expect(container.textContent).toBe("");
  });

  it("déjà fondateur ou offre retirée : l'offre n'est plus proposée", async () => {
    rendre({ user: { role: "partenaire", partnerActivity: "loueur" }, onboardings: [{ status: "actif", isFoundingPartner: true }] });
    expect(await screen.findByText("Mettre votre flotte en ligne")).toBeTruthy();
    expect(screen.queryByText(/Offre Partenaire/)).toBeNull();
  });

  it("offre retirée par l'équipe : plus proposée", async () => {
    rendre({ user: { role: "partenaire", partnerActivity: "loueur" }, onboardings: [{ status: "retire" }] });
    expect(await screen.findByText("Mettre votre flotte en ligne")).toBeTruthy();
    expect(screen.queryByText(/Offre Partenaire/)).toBeNull();
  });

  it("tout le reste fait : la carte disparaît, l'offre facultative ne la retient pas", async () => {
    const { container } = rendre({ validation: { statut: "valide", manquants: [] }, user: { role: "partenaire", partnerActivity: "loueur", phone: "+212600000001", business: { city: "Rabat" } }, nb: 3 });
    await new Promise((r) => setTimeout(r, 30));
    expect(container.textContent).toBe("");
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

  // ── Lot C (21/12/2026) ────────────────────────────────────────────────────
  it("coordonnées : téléphone et ville demandés, lien vers le profil", async () => {
    rendre({ validation: { statut: "valide", manquants: [] }, user: { role: "partenaire", partnerActivity: "loueur", phone: "+212600000001" }, nb: 3 });
    expect(await screen.findByText("Renseigner vos coordonnées")).toBeTruthy();
    expect(screen.getByText(/Ajoutez votre ville/)).toBeTruthy();
    expect(screen.getByText("Compléter mon profil").getAttribute("href")).toBe("/profile");
    expect(screen.getByText(/Vous pouvez déjà publier/)).toBeTruthy();   // identité reçue, compte validé
  });

  it("identité refusée : le partenaire le lit et peut redéposer", async () => {
    rendre({ validation: { statut: "a_completer", manquants: [{ code: "identite", libelle: "Pièce d'identité et selfie", lien: "/kyc" }] },
      user: { role: "partenaire", partnerActivity: "loueur", kycStatus: "REFUSE" } });
    expect(await screen.findByText(/Votre pièce a été refusée/)).toBeTruthy();
    expect(screen.getByText("Déposer une nouvelle pièce").getAttribute("href")).toBe("/kyc");
  });

  it("première annonce en ligne : félicitations une seule fois, avec la suite selon le métier", async () => {
    localStorage.removeItem("vit-premiere-annonce-vue-p1");
    const user = { _id: "p1", role: "partenaire", partnerActivity: "loisirs", phone: "+212600000001", business: { city: "Agadir" } };
    rendre({ validation: { statut: "valide", manquants: [] }, user, nb: 1 });
    expect(await screen.findByText("Votre première annonce est en ligne")).toBeTruthy();
    expect(screen.getByText("Ajouter une autre offre").getAttribute("href")).toBe("/vendor/submit-activity");
    fireEvent.click(screen.getByLabelText("Fermer"));
    expect(screen.queryByTestId("premiere-annonce")).toBeNull();
    expect(localStorage.getItem("vit-premiere-annonce-vue-p1")).toBe("1");
  });
});
