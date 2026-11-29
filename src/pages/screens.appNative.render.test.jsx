import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";

// Apps iOS/Android (décision de l'exploitant, 2026-11-29) : aucun achat
// d'abonnement ni de mise en avant payante dans l'application — règle des
// boutiques (Apple 3.1.1, Google Play). Le site reste inchangé.
// On simule l'app native au niveau de la règle elle-même : simuler toute la
// plateforme Capacitor déclencherait des greffons natifs absents en test.
vi.mock("../utils/achatsNumeriques", async (orig) => ({ ...(await orig()), achatsNumeriquesPermis: () => false }));

const { renderPage, connecter, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } = await import("../test/renderPage");
const { default: Plans } = await import("./Plans");

describe("Application native — aucun achat numérique", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });

  it("Tarifs : l'app le dit et n'affiche aucun bouton d'achat de plan payant", async () => {
    connecter(utilisateurTest("partenaire"));
    renderPage(<Plans />, { route: "/plans" });
    expect(await screen.findByText(/ne s'achètent pas dans l'application/)).toBeTruthy();
    const achats = screen.queryAllByRole("button").filter((b) => /Choisir|Passer|Activer|Souscrire|Commander/i.test(b.textContent || ""));
    expect(achats.map((b) => b.textContent)).toEqual([]);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });
});
