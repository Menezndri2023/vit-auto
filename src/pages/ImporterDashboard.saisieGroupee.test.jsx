import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage } from "../test/renderPage";
import { SaisieGroupeeLogistique } from "./ImporterDashboard";

// Saisie groupée de l'Incoterm (2026-12-09) : le panneau annonce combien
// d'annonces seront modifiées et envoie l'Incoterm choisi au serveur.

describe("Saisie groupée de l'Incoterm", () => {
  it("annonce le nombre d'annonces visées et envoie l'Incoterm au serveur", async () => {
    const fetchSimule = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ modifiees: 211, ignorees: 0, incoterm: "CIF" }) }));
    globalThis.fetch = fetchSimule;
    const onDone = vi.fn();
    renderPage(<SaisieGroupeeLogistique headers={{ Authorization: "Bearer x" }} sansIncoterm={211} total={219} onClose={() => {}} onDone={onDone} />, { route: "/importer-dashboard" });

    expect(screen.getByRole("button", { name: "Appliquer à 211 annonces" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Seulement les annonces sans Incoterm/));
    expect(screen.getByRole("button", { name: "Appliquer à 219 annonces" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Incoterm de vos prix"), { target: { value: "CIF" } });
    fireEvent.click(screen.getByRole("button", { name: /Appliquer/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ modifiees: 211, ignorees: 0, incoterm: "CIF" }));
    const [, options] = fetchSimule.mock.calls.find(([url]) => url === "/api/import-export/listings/bulk-logistics");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toMatchObject({ incoterm: "CIF", shippingType: "maritime", seulementSansIncoterm: false });
  });
});

describe("Ports nommés par l'Incoterm", () => {
  it("avec CIF, le port d'arrivée est mis en avant ; avec FOB, c'est le port de départ", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    renderPage(<SaisieGroupeeLogistique headers={{}} sansIncoterm={3} total={3} onClose={() => {}} onDone={() => {}} />, { route: "/importer-dashboard" });
    expect(screen.getByLabelText("Port de départ")).toBeTruthy();
    expect(screen.getByLabelText("Ports d'arrivée desservis (facultatif)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Incoterm de vos prix"), { target: { value: "CIF" } });
    expect(screen.getByLabelText("Port de départ (facultatif)")).toBeTruthy();
    expect(screen.getByLabelText(/Ports d'arrivée desservis \(CIF : fret payé jusqu'à ce port\)/)).toBeTruthy();
  });
});
