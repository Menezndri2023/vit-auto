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
  { code: "XOF", symbol: "FCFA", name: "Franc CFA", rateFromUSD: 600 },
] };
const sansEspaces = () => document.body.textContent.replace(/\s/g, "");

// Décision de l'exploitant (2026-12-03) : « la devise doit être celle du
// pays : Maroc dirham, Côte d'Ivoire CFA, France euro » ; le sélecteur reste,
// un choix explicite l'emporte.
describe("Devise d'affichage : celle du pays, sélecteur mémorisé", () => {
  beforeEach(() => { localStorage.clear(); });

  it("un visiteur détecté en France voit les prix en euros, sans rappel en dollars", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "FR" } } });
    renderPage(<PriceTag amountUSD={30} />);
    await waitFor(() => expect(sansEspaces()).toMatch(/^27,00€$/));
  });

  it("un visiteur détecté en Côte d'Ivoire voit les prix en FCFA", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "CI" } } });
    renderPage(<PriceTag amountUSD={30} />);
    await waitFor(() => expect(sansEspaces()).toMatch(/^18[\s.]?000FCFA$/));
  });

  it("un visiteur au Maroc, ou dont le pays reste inconnu, voit des dirhams", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "MA" } } });
    renderPage(<PriceTag amountUSD={30} />);
    await waitFor(() => expect(sansEspaces()).toMatch(/^300DH$/));
  });

  it("un choix fait sous l'ancienne règle (MAD pour tous) est oublié une fois", async () => {
    localStorage.setItem("vit_currency", "MAD");
    localStorage.setItem("vit_currency_manual", "true");
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "FR" } } });
    renderPage(<PriceTag amountUSD={30} />);
    await waitFor(() => expect(sansEspaces()).toMatch(/^27,00€$/));
    expect(localStorage.getItem("vit_currency_manual")).toBeNull();
  });

  it("choisir la devise de son pays revient à la règle automatique (rien de mémorisé)", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "MA" } } });
    renderPage(<><CurrencySelector /><PriceTag amountUSD={30} /></>);
    await waitFor(() => expect(sansEspaces()).toMatch(/300DH/));
    fireEvent.click(await screen.findByRole("button", { name: /MAD/ }));
    fireEvent.click(await screen.findByRole("option", { name: /Dirham marocain/ }));
    expect(localStorage.getItem("vit_currency_manual")).toBeNull();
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
    expect(ordonnerDevises(DEVISES.currencies).map((c) => c.code)).toEqual(["MAD", "EUR", "USD", "XOF", "AED"]);
  });
});
