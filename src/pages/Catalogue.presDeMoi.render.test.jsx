import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";

// « Près de moi » (2026-12-16) : 402 annonces sur 458 n'ont pas de point GPS
// en production — elles disparaissaient toutes de la liste. Celles de la ville
// du visiteur suivent désormais les annonces localisées, avec la mention
// « adresse exacte non indiquée » ; aucun point n'est inventé, et les autres
// villes restent exclues.
vi.mock("../utils/geo", async (orig) => {
  const reel = await orig();
  return {
    ...reel,
    getCurrentPosition: (ok) => ok({ coords: { latitude: 33.5731, longitude: -7.5898 } }),
    reverseGeocode: async () => ({ city: "Casablanca", address: "Rue 79" }),
  };
});
const { default: Catalogue } = await import("./Catalogue");

const vehicule = (id, titre, ville, coordonnees) => ({
  _id: id, id, title: titre, titre, type: "location", mode: "Louer",
  pricePerDay: 60, prix: 60, country: "MA", ville, coordonnees,
  images: [`https://ik.imagekit.io/vitauto/${id}.jpg`], status: "approved", available: true,
});

describe("Catalogue — « Près de moi »", () => {
  it("localisées d'abord, puis la ville du visiteur sans point GPS ; les autres villes exclues", async () => {
    try { sessionStorage.setItem("vit_pays_choisi", "MA"); } catch { /* stockage indisponible */ }
    simulerApi({
      routes: {
        "/api/vehicles": {
          vehicles: [
            vehicule("a", "Dacia sans GPS", "casablanca", undefined),
            vehicule("b", "Kia localisée", "Casablanca", { lat: 33.58, lng: -7.6 }),
            vehicule("c", "Renault Rabat", "Rabat", undefined),
          ],
          total: 3, pages: 1,
        },
      },
    });
    const { container } = renderPage(<Catalogue />, { route: "/catalogue" });
    expect(await screen.findByText(/Renault Rabat/)).toBeTruthy();

    const bouton = screen.getAllByRole("button", { name: /Près de moi/i })[0];
    fireEvent.click(bouton);

    const puce = await screen.findByText(/puis 1 à Casablanca, adresse exacte non indiquée/);
    expect(puce.textContent).toMatch(/1 annonce\(s\) localisée\(s\)/);
    expect(container.textContent).not.toMatch(/Renault Rabat/);
    const titres = [...container.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titres.indexOf("Kia localisée")).toBeGreaterThanOrEqual(0);
    expect(titres.indexOf("Kia localisée")).toBeLessThan(titres.indexOf("Dacia sans GPS"));
    const carteDacia = screen.getByText("Dacia sans GPS").closest("div").parentElement;
    expect(within(carteDacia).getByText(/adresse exacte non indiquée/)).toBeTruthy();
  });
});
