import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import { _oublierMesures } from "../utils/mesureEspace";
import VendorDashboard from "./VendorDashboard";
import Partenaires from "./Partenaires";

// Espace partenaire unifié, lot 1 (étape 5, 2026-12-09) : « Mon espace » est
// l'unique point d'entrée. Avant, la page publique /partenaires menait au
// gestionnaire (/partner-pms) sous le nom « Espace pro », alors que le bouton
// « Espace Pro » de Mon espace ouvrait une autre page, et Mon espace n'avait
// aucun lien vers le gestionnaire.

const ATTENTE = { timeout: 5000 };
beforeEach(() => _oublierMesures());

describe("Espace partenaire unifié", () => {
  it("la page publique /partenaires mène à « Mon espace », plus au gestionnaire", async () => {
    simulerApi();
    const { container } = renderPage(<Partenaires />, { route: "/partenaires" });
    await waitFor(() => expect(screen.getAllByRole("link", { name: /espace partenaire/i }).length).toBeGreaterThan(0), ATTENTE);
    expect(container.querySelector('a[href="/partner-pms"]')).toBeNull();
    for (const lien of screen.getAllByRole("link", { name: /espace partenaire/i })) {
      expect(lien.getAttribute("href")).toBe("/vendor/dashboard");
    }
  });

  // Un seul espace partenaire (01/01/2027) : les Outils Pro sont des onglets
  // de Mon espace ; le bouton « Outils Pro » de l'en-tête ouvre le premier.
  it("Mon espace donne accès aux Outils Pro sans changer de page, et mesure la rubrique ouverte", async () => {
    const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", sellerType: "loueur" });
    connecter(p);
    const { fetchSimule } = simulerApi({ user: p });
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard?tab=commandes", path: "/vendor/dashboard" });
    const outils = await screen.findByRole("button", { name: /Outils Pro/ }, ATTENTE);
    expect(document.querySelector('a[href^="/vendor/pro"], a[href^="/partner-pms"]')).toBeNull();
    // Aucune seconde entrée vers les outils (« Passer à l'Espace Pro » de la
    // carte « Ma formule » mène aux formules, /plans — pas aux outils).
    expect(screen.queryAllByRole("link", { name: /Outils avancés|Espace Pro/ }).filter((a) => a.getAttribute("href") !== "/plans")).toHaveLength(0);

    await waitFor(() => {
      const mesure = fetchSimule.mock.calls.find(([url]) => String(url).includes("/api/analytics/espace-partenaire"));
      expect(mesure).toBeTruthy();
      expect(JSON.parse(mesure[1].body)).toEqual({ espace: "mon-espace", rubrique: "commandes" });
    }, ATTENTE);

    fireEvent.click(outils);
    await waitFor(() => {
      const mesures = fetchSimule.mock.calls.filter(([url]) => String(url).includes("/api/analytics/espace-partenaire")).map(([, o]) => JSON.parse(o.body));
      expect(mesures).toContainEqual({ espace: "mon-espace", rubrique: "prospects" });
    }, ATTENTE);
  });
});
