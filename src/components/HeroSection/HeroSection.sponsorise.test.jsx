import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import HeroSection from "./HeroSection.jsx";
import { I18nProvider } from "../../context/I18nContext";

// Badge « Sponsorisé » sur le carrousel de l'accueil (lot F3b, 02/01/2027) :
// une annonce présente au titre d'une mise en avant payée est signalée.
const etat = vi.hoisted(() => ({ items: [] }));
vi.mock("../../hooks/useSpotlight", () => ({ useSpotlight: () => ({ items: etat.items, repliMondial: false }) }));
vi.mock("../../context/CurrencyContext", () => ({
  useCurrency: () => ({ fmt: (n) => `${n}`, fmtPinned: (n) => `${n}`, formatLiteral: (m, d) => `${m} ${d}`, rateFromUSD: () => 1 }),
}));
vi.mock("../SearchBar/SearchBar", () => ({ default: () => null }));

const item = (origine) => ({ id: "v1", titre: "Dacia Logan", type: "location", prix: 300, devise: "MAD", deviseAffichage: "MAD", ville: "Casablanca", origine });
const ouvrir = () => render(<MemoryRouter><I18nProvider><HeroSection /></I18nProvider></MemoryRouter>);

beforeEach(() => {
  globalThis.fetch = vi.fn(async () => ({ ok: false, json: async () => null }));
});

describe("Carrousel de l'accueil — badge « Sponsorisé »", () => {
  it("affiché pour une annonce mise en avant (origine « boost »)", async () => {
    etat.items = [item("boost")];
    const { container } = ouvrir();
    await screen.findByText("Dacia Logan");
    expect(container.querySelector("[data-sponsorise]")?.textContent).toBe("Sponsorisé");
  });

  it("absent pour une annonce retenue au mérite ou par abonnement", async () => {
    for (const origine of ["merite", "abonnement", "epingle"]) {
      etat.items = [item(origine)];
      const { container, unmount } = ouvrir();
      await screen.findByText("Dacia Logan");
      expect(container.querySelector("[data-sponsorise]"), origine).toBeNull();
      unmount();
    }
  });
});
