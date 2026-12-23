import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import { ListingForm } from "./ImporterDashboard";

// Publication exportateur en 4 étapes (lot 4a, 23/12/2026) : « Suivant » ne
// contrôle que l'étape affichée ; l'aperçu et « Publier » à la dernière.
const saisir = (el, v) => fireEvent.change(el, { target: { value: v } });
const parPlaceholder = (t) => screen.getByPlaceholderText(t);

describe("Annonce import-export — 4 étapes", () => {
  it("véhicule → export → prix → aperçu, puis publication avec la fiche complète", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    const { fetchSimule } = simulerApi({ user: p, routes: { "/api/import-export/listings": { listing: { _id: "n1" } } } });
    const onSaved = vi.fn();
    renderPage(<ListingForm token="t" onClose={() => {}} onSaved={onSaved} />);

    expect(await screen.findByText("Étape 1 sur 4 — Le véhicule")).toBeTruthy();
    expect(document.getElementById("ie-incoterm")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));
    expect(screen.getByText("Indiquez le titre de l'annonce.")).toBeTruthy();
    expect(screen.getByText("Étape 1 sur 4 — Le véhicule")).toBeTruthy();

    saisir(parPlaceholder("Toyota Land Cruiser V8 Import Dubaï"), "Land Cruiser V8 Dubaï");
    saisir(parPlaceholder("Émirats Arabes Unis"), "Émirats Arabes Unis");
    saisir(parPlaceholder("Toyota"), "Toyota");
    saisir(parPlaceholder("Land Cruiser"), "Land Cruiser");
    saisir(document.getElementById("ie-mileage"), "42000");
    saisir(document.getElementById("ie-vin"), "JTMHV05J604123456");
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));

    expect(screen.getByText("Étape 2 sur 4 — Export")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));
    expect(screen.getByText(/Choisissez la règle de vente \(Incoterm\)/)).toBeTruthy();
    saisir(document.getElementById("ie-transport"), "maritime");
    saisir(document.getElementById("ie-incoterm"), "CIF");
    saisir(document.getElementById("ie-ports-arrivee"), "Casablanca");
    saisir(document.getElementById("ie-delai"), "30-45 jours");
    saisir(document.getElementById("ie-documents"), "Facture");
    const dest = parPlaceholder("Maroc, France…");
    saisir(dest, "Maroc");
    fireEvent.keyDown(dest, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));

    expect(screen.getByText("Étape 3 sur 4 — Prix et paiement")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));
    expect(screen.getByText("Indiquez le prix.")).toBeTruthy();
    saisir(parPlaceholder("25000"), "31000");
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));

    expect(screen.getByText("Étape 4 sur 4 — Photos et aperçu")).toBeTruthy();
    const apercu = screen.getByTestId("apercu-annonce-ie").textContent;
    expect(apercu).toContain("Land Cruiser V8 Dubaï");
    expect(apercu).toContain("CIF → Casablanca");
    expect(apercu).toContain("Livraison vers : Maroc");
    fireEvent.click(screen.getByRole("button", { name: "Publier l'annonce →" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const envoi = fetchSimule.mock.calls.find(([u, o]) => u === "/api/import-export/listings" && o?.method === "POST");
    const corps = JSON.parse(envoi[1].body);
    expect(corps).toMatchObject({ title: "Land Cruiser V8 Dubaï", incoterm: "CIF", shippingType: "maritime", price: "31000", availableIn: ["Maroc"], exportDocumentsAvailable: ["Facture"], vin: "JTMHV05J604123456" });
    expect(corps.ficheIE).toBeTruthy();
  });

  it("modification : « Enregistrer » disponible dès la 1re étape", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    simulerApi({ user: p });
    renderPage(<ListingForm token="t" onClose={() => {}} onSaved={() => {}} listing={{ _id: "a1", title: "Land Cruiser", photos: [] }} />);
    expect(await screen.findByText("Étape 1 sur 4 — Le véhicule")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enregistrer les modifications" })).toBeTruthy();
  });
});
