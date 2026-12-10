import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { simulerApi } from "../../../test/renderPage";
import MonPosteSection from "./MonPosteSection";

const il = (h) => new Date(Date.now() - h * 3600e3).toISOString();

describe("Mon poste (écran)", () => {
  it("affiche le poste, la file avec ancienneté et retard, et ouvre l'onglet à traiter", async () => {
    simulerApi({ routes: { "/api/admin/mon-poste": {
      poste: { cle: "support", label: "Support client", desc: "Conversations, tickets." },
      files: [
        { cle: "assistance", libelle: "Demandes d'assistance ouvertes", tab: "assistance", n: 3, enRetard: 1, delaiH: 24, urgent: true, plusAncien: il(30) },
        { cle: "signalements", libelle: "Signalements à traiter", tab: "reports", n: 0, enRetard: 0, delaiH: 48, plusAncien: null },
      ],
    } } });
    const setActiveTab = vi.fn();
    render(<MonPosteSection headers={{}} setActiveTab={setActiveTab} user={{ firstName: "Nadia" }} />);
    expect(await screen.findByText(/Bonjour, Nadia — Support client/)).toBeTruthy();
    expect(screen.getByText("3 dossiers à traiter")).toBeTruthy();
    expect(screen.getByText(/Plus ancien : 30 h · délai cible 24 h/)).toBeTruthy();
    expect(screen.queryByText("Signalements à traiter")).toBeNull();
    expect(screen.queryByText("Charge par poste")).toBeNull();
    fireEvent.click(screen.getByText("Demandes d'assistance ouvertes"));
    expect(setActiveTab).toHaveBeenCalledWith("assistance");
  });

  it("Direction : tableau de charge, poste sans titulaire signalé", async () => {
    simulerApi({ routes: { "/api/admin/mon-poste": {
      poste: { cle: "direction", label: "Direction" }, files: [],
      charge: [{ cle: "finance", label: "Finance", n: 2, enRetard: 0, titulaires: [] }],
    } } });
    render(<MonPosteSection headers={{}} setActiveTab={() => {}} user={{}} />);
    expect(await screen.findByText("Charge par poste")).toBeTruthy();
    expect(screen.getByText("Aucun — couvert par la Direction")).toBeTruthy();
  });
});
