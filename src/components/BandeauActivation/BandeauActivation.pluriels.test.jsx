import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import BandeauActivation from "./BandeauActivation";

// Relevé du 01/01/2027 : « 9 offre(s) en ligne · 2 demande(s) reçue(s),
// 1 traitée(s) » — les pluriels sont désormais accordés au nombre.
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* indisponible */ } });

function ouvrir(total, recues, repondues, lang = "fr") {
  try { localStorage.setItem("vit_lang", lang); } catch { /* indisponible */ }
  const u = utilisateurTest("partenaire");
  connecter(u);
  simulerApi({ user: u, routes: { "/api/users/me/activation": { activation: { statut: "active", offres: { total }, premieresDemandes: { recues, repondues } } } } });
  return renderPage(<BandeauActivation token="jeton-de-test" styles={{}} />, { route: "/vendor/dashboard" });
}

describe("bandeau « Compte activé » — pluriels accordés", () => {
  it("plusieurs : 9 offres en ligne · 2 demandes reçues, 2 traitées", async () => {
    const { container } = ouvrir(9, 2, 2);
    await screen.findByText(/9 offres en ligne/, undefined, { timeout: 5000 });
    expect(container.textContent).toMatch(/9 offres en ligne · 2 demandes reçues, 2 traitées/);
    expect(container.textContent).not.toMatch(/\(s\)/);
  });

  it("un seul : 1 offre en ligne · 1 demande reçue, 1 traitée", async () => {
    const { container } = ouvrir(1, 1, 1);
    await screen.findByText(/1 offre en ligne/, undefined, { timeout: 5000 });
    expect(container.textContent).toMatch(/1 offre en ligne · 1 demande reçue, 1 traitée/);
  });

  it("en arabe : plus de forme entre parenthèses", async () => {
    const { container } = ouvrir(3, 2, 1, "ar");
    await screen.findByText(/3 عروض منشورة/, undefined, { timeout: 5000 });
    expect(container.textContent).not.toMatch(/\(/);
  });
});
