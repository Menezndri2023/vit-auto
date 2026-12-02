import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import CurrencySelector from "./CurrencySelector";
import PriceTag from "../PriceTag/PriceTag";
import { ordonnerDevises } from "./ordonnerDevises";

const DEVISES = { currencies: [
  { code: "USD", symbol: "$", name: "Dollar américain", rateFromUSD: 1 },
  { code: "EUR", symbol: "€", name: "Euro", rateFromUSD: 0.9 },
  { code: "AED", symbol: "AED", name: "Dirham émirati", rateFromUSD: 3.67 },
  { code: "MAD", symbol: "DH", name: "Dirham marocain", rateFromUSD: 10 },
] };

// Décision de l'exploitant (2026-12-02) : MAD par défaut pour tous les
// visiteurs, quel que soit le pays détecté ; seul le sélecteur change la devise.
describe("Devise d'affichage : MAD par défaut, sélecteur mémorisé", () => {
  beforeEach(() => { localStorage.clear(); });

  it("un visiteur détecté en France voit les prix en dirhams", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "FR" } } });
    renderPage(<PriceTag amountUSD={30} />);
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toMatch(/^300DH/));
  });

  it("une ancienne devise détectée automatiquement (EUR, sans choix manuel) est ignorée", async () => {
    localStorage.setItem("vit_currency", "EUR");
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<PriceTag amountUSD={30} />);
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toMatch(/^300DH/));
  });

  it("choisir l'euro au sélecteur convertit les prix et le choix est mémorisé", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<><CurrencySelector /><PriceTag amountUSD={30} /></>);
    fireEvent.click(await screen.findByRole("button", { name: /MAD/ }));
    fireEvent.click(await screen.findByRole("option", { name: /Euro/ }));
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toMatch(/27,00€/));
    expect(localStorage.getItem("vit_currency")).toBe("EUR");
    expect(localStorage.getItem("vit_currency_manual")).toBe("true");
  });

  it("annonce figée en dirhams : le choix du visiteur l'emporte, le prix réel en DH reste affiché", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<><CurrencySelector /><PriceTag amountUSD={30} pinnedCurrency="MAD" /></>);
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toMatch(/300DH/));
    fireEvent.click(await screen.findByRole("button", { name: /MAD/ }));
    fireEvent.click(await screen.findByRole("option", { name: /Euro/ }));
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toMatch(/27,00€réel:300DH/));
  });

  it("ordre du menu : dirham en tête, puis EUR, USD, puis les autres", () => {
    expect(ordonnerDevises(DEVISES.currencies).map((c) => c.code)).toEqual(["MAD", "EUR", "USD", "AED"]);
  });
});
