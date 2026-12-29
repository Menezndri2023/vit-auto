import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../../../test/renderPage";
import SanteSystemeSection from "./SanteSystemeSection.jsx";

// Santé système (29/12/2026) : les tâches automatiques du serveur — relances,
// facturation, campagnes — n'étaient visibles nulle part.
describe("Santé système — tâches automatiques", () => {
  it("affiche chaque tâche, son état et le message d'erreur ; compte celles à surveiller", () => {
    const systemHealth = {
      status: "healthy", uptime: 3600, services: {},
      tachesAutomatiques: [
        { nom: "facturationMensuelle", libelle: "Facturation mensuelle des commissions", etat: "erreur", messageErreur: "Base injoignable", dernierPassage: "2026-12-29T10:00:00.000Z", dernierSucces: null },
        { nom: "relancesFactures", libelle: "Relances des factures impayées", etat: "en_retard", dernierPassage: "2026-12-27T10:00:00.000Z", dernierSucces: "2026-12-27T10:00:01.000Z" },
        { nom: "litigeRelances", libelle: "Relances des litiges (72 h)", etat: "ok", dernierPassage: "2026-12-29T10:00:00.000Z", dernierSucces: "2026-12-29T10:00:01.000Z" },
      ],
    };
    renderPage(<SanteSystemeSection headers={{}} loadSystemHealth={vi.fn()} systemHealth={systemHealth} systemHealthLoading={false} />);
    const bloc = screen.getByTestId("taches-automatiques");
    expect(within(bloc).getByText("2 tâches à surveiller sur 3.")).toBeTruthy();
    expect(within(bloc).getByText("Erreur au dernier passage")).toBeTruthy();
    expect(within(bloc).getByText("Base injoignable")).toBeTruthy();
    expect(within(bloc).getByText("Arrêtée depuis plus de 26 h")).toBeTruthy();
    expect(within(bloc).getByText("Relances des litiges (72 h)")).toBeTruthy();
    expect(within(bloc).getByText("non mesurée")).toBeTruthy();
  });
});
