import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import MesAlertes from "./MesAlertes";
import DesabonnementAlerte from "./DesabonnementAlerte";

// Alertes de recherche (lot 4, 2026-12-17).
const ALERTE = { id: "6ad000000000000000000001", libelle: "Location · SUV · Marrakech", actif: true, dernierEnvoi: null,
  criteres: { mode: "Louer", lieu: "Marrakech", vehicleType: "SUV" },
  // Lien fourni par le serveur (lienCatalogue), seule source de vérité.
  lien: "/catalogue?mode=Louer&location=Marrakech&type=SUV&prixMax=500" };

describe("Alertes de recherche — écrans", () => {
  let erreurs;
  beforeEach(() => {
    erreurs = surveillerErreurs();
    localStorage.setItem("vit-auto-token", "jeton-de-test");
    localStorage.setItem("vit-auto-refresh", "r");
    localStorage.setItem("vit-auto-user", JSON.stringify(utilisateurTest("client")));
  });

  it("Mes alertes : liste, lien vers le catalogue, suppression", async () => {
    const { appels } = simulerApi({ user: utilisateurTest("client"), routes: { "/api/alertes": { alertes: [ALERTE] } } });
    renderPage(<MesAlertes />, { route: "/alertes" });
    expect(await screen.findByText("Location · SUV · Marrakech")).toBeTruthy();
    // Le lien arrive au rendu suivant la carte : l'attendre (instable sous charge sinon).
    expect((await screen.findByRole("link", { name: "Voir les annonces" }, { timeout: 5000 })).getAttribute("href")).toBe("/catalogue?mode=Louer&location=Marrakech&type=SUV&prixMax=500");
    fireEvent.click(await screen.findByRole("button", { name: /Supprimer l'alerte/ }, { timeout: 5000 }));
    await screen.findByText(/Aucune alerte/);
    expect(appels.some((u) => u === `/api/alertes/${ALERTE.id}`)).toBe(true);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("Désabonnement : un clic suffit", async () => {
    simulerApi({ routes: { "/api/alertes/desabonner/": { message: "Vous ne recevrez plus l'alerte « Achat »." } } });
    renderPage(<DesabonnementAlerte />, { route: "/alertes/desabonner/" + "a".repeat(48), path: "/alertes/desabonner/:jeton" });
    expect(await screen.findByText(/Vous ne recevrez plus l'alerte/)).toBeTruthy();
  });
});
