import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import Catalogue from "./Catalogue";

// Affichage par tranches (26/12/2026) : les 335 véhicules du Maroc étaient
// rendus d'un coup (près de 100 000 px sur téléphone). 24 d'abord, puis
// « Afficher plus » ; les filtres portent toujours sur toute la liste.
const loc = (i) => ({
  _id: `v${i}`, id: `v${i}`, title: `Voiture ${String(i).padStart(2, "0")}`, type: "location", mode: "Louer",
  pricePerDay: 300 + i, prixDevise: "MAD", country: "MA", ville: "Casablanca",
  images: [`https://ik.imagekit.io/vitauto/v${i}.jpg`], status: "approved", available: true,
});
const ANNONCES = Array.from({ length: 30 }, (_, i) => loc(i + 1));
const cartes = (container) => [...container.querySelectorAll("main h3")].filter((h) => /^Voiture \d+/.test(h.textContent));

describe("Catalogue — affichage par tranches", () => {
  let erreurs;
  beforeEach(() => {
    erreurs = surveillerErreurs();
    try { sessionStorage.setItem("vit_pays_choisi", "MA"); } catch { /* stockage indisponible */ }
    simulerApi({ routes: { "/api/vehicles": { vehicles: ANNONCES, total: 30, pages: 1 } } });
  });

  it("24 véhicules d'abord, puis tous après « Afficher plus »", async () => {
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?mode=Louer", path: "/catalogue" });
    // Requête par texte et délai large : sous la charge du contrôle avant envoi
    // (176 fichiers en parallèle), la requête par rôle dépassait 1 s.
    const libelle = await screen.findByText(/Afficher 6 véhicules de plus/, {}, { timeout: 8000 });
    const bouton = libelle.closest("button");
    expect(bouton).toBeTruthy();
    expect(cartes(container)).toHaveLength(24);
    expect(screen.getByText("24 sur 30 véhicules affichés")).toBeTruthy();
    fireEvent.click(bouton);
    expect(cartes(container)).toHaveLength(30);
    expect(screen.queryByText(/Afficher .* véhicules de plus/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("la recherche porte sur toute la liste, pas seulement la tranche affichée", async () => {
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?mode=Louer&location=Voiture%2030", path: "/catalogue" });
    await waitFor(() => expect(cartes(container).map((h) => h.textContent)).toEqual(["Voiture 30"]), { timeout: 5000 });
  });

  it("liens « location par ville » en mode Location, absents en mode Achat", async () => {
    const { container, unmount } = renderPage(<Catalogue />, { route: "/catalogue?mode=Louer", path: "/catalogue" });
    await waitFor(() => expect(container.querySelector('a[href="/location-voiture/casablanca"]')).toBeTruthy(), { timeout: 5000 });
    unmount();
    const r2 = renderPage(<Catalogue />, { route: "/catalogue?mode=Acheter", path: "/catalogue" });
    await waitFor(() => expect(r2.container.querySelector("main")).toBeTruthy(), { timeout: 5000 });
    expect(r2.container.querySelector('a[href^="/location-voiture/"]')).toBeNull();
  });
});
