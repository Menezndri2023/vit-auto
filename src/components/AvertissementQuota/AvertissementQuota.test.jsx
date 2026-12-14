import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../../test/renderPage";
import AvertissementQuota from "./AvertissementQuota";

// Audit du 14/12/2026 : l'état du quota s'affiche dès l'ouverture du
// formulaire, avec les chiffres du serveur — au lieu d'un refus à l'envoi.
const secteurs = (loueur, quota) => ({
  "/api/partner-sectors/me": { secteurs: [{ secteur: "loueur", label: "Location", actives: loueur, quota }, { secteur: "vendeur", label: "Vente", actives: 1, quota }] },
});

describe("Encadré de quota d'annonces", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });

  it("quota atteint : chiffres du serveur, annonces conservées, liens Mes annonces et Espace Pro", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    simulerApi({ user: p, routes: secteurs(55, 5) });
    renderPage(<AvertissementQuota secteur="loueur" />);
    const encadre = await screen.findByTestId("avertissement-quota");
    expect(encadre.textContent).toMatch(/Quota atteint — Location : 55 annonces actives pour 5 autorisées/);
    expect(encadre.textContent).toMatch(/Vos annonces en ligne restent publiées/);
    expect(screen.getByRole("link", { name: "Mes annonces" }).getAttribute("href")).toBe("/vendor/dashboard?tab=annonces");
    expect(screen.getByRole("link", { name: "Voir l'Espace Pro" }).getAttribute("href")).toBe("/plans");
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("sous le quota ou sans secteur : rien", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    const { appels } = simulerApi({ user: p, routes: secteurs(3, 5) });
    renderPage(<>
      <AvertissementQuota secteur="loueur" />
      <AvertissementQuota secteur="vendeur" />
      <AvertissementQuota secteur={undefined} />
    </>);
    await waitFor(() => expect(appels.filter((u) => u.includes("/api/partner-sectors/me")).length).toBe(2));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("avertissement-quota")).toBeNull();
  });

  it("admin (ou non-titulaire) : aucun appel à l'API réservée aux partenaires — 403 relevé par la garde avant push du 14/12", async () => {
    const a = utilisateurTest("admin");
    connecter(a);
    const { appels } = simulerApi({ user: a, routes: secteurs(55, 5) });
    renderPage(<AvertissementQuota secteur="loueur" />);
    await new Promise((r) => setTimeout(r, 300));
    expect(appels.filter((u) => u.includes("/api/partner-sectors/me"))).toEqual([]);
    expect(screen.queryByTestId("avertissement-quota")).toBeNull();
  });
});
