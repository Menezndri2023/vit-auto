import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import Catalogue from "./Catalogue";

// Filtre « prix max » dans la devise du pays (2026-12-17, zéro conversion) :
// aucun défaut qui masque des annonces ; une annonce dans une autre devise
// n'est jamais convertie, elle reste visible.
const loc = (id, titre, pricePerDay, prixDevise = "MAD") => ({
  _id: id, id, title: titre, titre, type: "location", mode: "Louer",
  pricePerDay, prixDevise, country: "MA", ville: "Casablanca",
  images: [`https://ik.imagekit.io/vitauto/${id}.jpg`], status: "approved", available: true,
});
const ANNONCES = [loc("a", "Kia Picanto", 300), loc("b", "Range Rover", 2900), loc("c", "Ancienne annonce", 900, null)];

describe("Catalogue — prix max dans la devise du pays", () => {
  let erreurs;
  beforeEach(() => {
    erreurs = surveillerErreurs();
    try { sessionStorage.setItem("vit_pays_choisi", "MA"); } catch { /* stockage indisponible */ }
    simulerApi({ routes: { "/api/vehicles": { vehicles: ANNONCES, total: 3, pages: 1 } } });
  });

  it("par défaut, rien n'est masqué ; le curseur va jusqu'au prix le plus élevé", async () => {
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?mode=Louer", path: "/catalogue" });
    expect(await screen.findByText(/Range Rover/)).toBeTruthy();
    expect(container.textContent).toMatch(/Kia Picanto/);
    expect(container.textContent).toMatch(/Ancienne annonce/);
    const curseur = container.querySelector('aside input[type="range"]');
    expect(curseur.getAttribute("max")).toBe("2900");
    expect(curseur.value).toBe("2900");
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("?prixMax=1000 masque seulement les annonces en DH au-dessus", async () => {
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?mode=Louer&prixMax=1000", path: "/catalogue" });
    expect(await screen.findByText(/Kia Picanto/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/Range Rover/);
    expect(container.textContent).toMatch(/Ancienne annonce/); // USD : non comparée
    expect(container.querySelector('aside input[type="range"]').value).toBe("1000");
  });
});
