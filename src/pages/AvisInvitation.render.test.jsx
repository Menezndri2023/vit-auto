import { describe, it, expect } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import AvisInvitation from "./AvisInvitation";
import InviterAvis from "../components/InviterAvis/InviterAvis";
import AvisRessource from "../components/AvisRessource/AvisRessource";

// Avis des clients servis hors du site, invités par le loueur (2026-12-06).
const LOUEUR = { _id: "507f1f77bcf86cd799439011", nom: "Atlas Location", logo: null, ville: "Marrakech" };

describe("Avis sur invitation du loueur", () => {
  it("visiteur : nom du loueur, mention hors site, invitation à se connecter qui revient sur le lien", async () => {
    const erreurs = surveillerErreurs();
    simulerApi({ routes: { "/api/reviews/invitations/abc": { loueur: LOUEUR, statut: "en_attente" } } });
    renderPage(<AvisInvitation />, { route: "/avis/abc", path: "/avis/:jeton" });
    expect(await screen.findByText("Votre avis sur Atlas Location")).toBeTruthy();
    expect(screen.getByText(/Client du loueur, location hors VIT AUTO/)).toBeTruthy();
    expect(screen.getByText("Se connecter pour noter").getAttribute("href")).toBe("/login?redirect=%2Favis%2Fabc");
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("client connecté : choisit une note et publie", async () => {
    localStorage.setItem("vit-auto-token", "jeton-de-test");
    const { fetchSimule } = simulerApi({ user: utilisateurTest("client"), routes: { "/api/reviews/invitations/abc": { loueur: LOUEUR, statut: "en_attente", review: { _id: "r1" } } } });
    renderPage(<AvisInvitation />, { route: "/avis/abc", path: "/avis/:jeton" });
    fireEvent.click(await screen.findByLabelText("4 étoiles sur 5"));
    fireEvent.click(screen.getByText("Publier mon avis"));
    expect(await screen.findByText("Merci pour votre avis")).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([, o]) => o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toEqual({ note: 4, commentaire: "" });
  });

  it("lien déjà utilisé : le dit, sans formulaire", async () => {
    simulerApi({ routes: { "/api/reviews/invitations/abc": { loueur: LOUEUR, statut: "utilisee" } } });
    renderPage(<AvisInvitation />, { route: "/avis/abc", path: "/avis/:jeton" });
    expect(await screen.findByText("Avis déjà déposé")).toBeTruthy();
    expect(screen.queryByText("Publier mon avis")).toBeNull();
  });

  it("loueur : liste de ses liens et de leur statut", async () => {
    simulerApi({ routes: { "/api/reviews/invitations/mine": { invitations: [
      { _id: "i1", repere: "Karim, Clio", statut: "utilisee", createdAt: "2026-12-01", avis: { note: 5 } },
      { _id: "i2", repere: "", statut: "en_attente", createdAt: "2026-12-02" },
    ] } } });
    renderPage(<InviterAvis token="t" />);
    expect(await screen.findByText("2 liens créés, 1 avis reçu.")).toBeTruthy();
    expect(screen.getByText("Karim, Clio")).toBeTruthy();
    expect(screen.getByText("Créer un lien")).toBeTruthy();
  });

  it("liste publique : un avis hors site porte la mention", async () => {
    simulerApi({ routes: { "/api/reviews?targetType=partner": {
      reviews: [{ _id: "r1", note: 5, commentaire: "Très bon accueil", origine: "hors_site", createdAt: "2026-12-05", reviewer: { firstName: "Sara", lastName: "B" } }],
      noteMoyenne: 5, total: 1,
    } } });
    renderPage(<AvisRessource targetType="partner" targetId="p1" />);
    expect(await screen.findByText("Très bon accueil")).toBeTruthy();
    expect(screen.getByText("Client du loueur, location hors VIT AUTO")).toBeTruthy();
  });
});
