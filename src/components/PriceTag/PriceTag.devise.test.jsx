import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import PriceTag from "./PriceTag";

// Annonces Import/Export : prix saisi dans la devise de l'annonce (EUR, AED…).
// La conversion passait encore par l'ancien pivot XOF alors que fmt() attend
// des USD depuis la migration : le prix affiché était multiplié par le taux
// XOF (≈ 600).
const DEVISES = { currencies: [
  { code: "USD", symbol: "$", name: "Dollar", rateFromUSD: 1 },
  { code: "EUR", symbol: "€", name: "Euro", rateFromUSD: 0.9 },
  { code: "XOF", symbol: "FCFA", name: "Franc CFA", rateFromUSD: 600 },
  { code: "MAD", symbol: "DH", name: "Dirham", rateFromUSD: 10 },
] };

describe("Prix d'une annonce saisie dans une autre devise que l'USD", () => {
  beforeEach(() => { localStorage.clear(); });

  it("visiteur en MAD : 18 000 € → 200 000 DH (18 000 / 0,9 × 10), jamais multiplié par le taux XOF", async () => {
    localStorage.setItem("vit_currency", "MAD");
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<PriceTag amount={18000} sourceCurrency="EUR" />);
    // fr-MA groupe les milliers par un point (« 200.000 DH ») : convention marocaine.
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toMatch(/^200\.000DH/));
    expect(screen.getByText(/réel/).textContent.replace(/\s/g, "")).toMatch(/18000,00€|18000€/);
  });
});

describe("Format des montants hors Intl (MAD, XOF)", () => {
  it("pas de décimale isolée : centimes seulement sous 1 000, et alors toujours deux", async () => {
    const { formaterMontant } = await import("../../context/CurrencyContext");
    expect(formaterMontant(188430.6, "fr-MA")).toBe("188.431");
    expect(formaterMontant(347.1, "fr-MA")).toBe("347,10");
    expect(formaterMontant(350, "fr-MA")).toBe("350");
    expect(formaterMontant(1250000, "fr-CI").replace(/\s/g, " ")).toBe("1 250 000");
  });
});

// Audit 2026-11-30 : prix saisi par le partenaire en dirham, visiteur dans une
// autre devise. Le « réel » est le prix du partenaire, jamais l'USD de stockage.
describe("Prix saisi en dirham, visiteur dans une autre devise", () => {
  beforeEach(() => { localStorage.clear(); });

  it("visiteur en euros : 300 DH → 27 € (300 / 10 × 0,9), réel : 300 DH — pas « réel : 30 $ »", async () => {
    // Visiteur détecté en France : la devise du pays, l'euro (règle du 2026-12-03).
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "FR" } } });
    renderPage(<PriceTag amountUSD={30.25} enteredAmount={300} enteredCurrency="MAD" suffix=" / jour" />);
    await waitFor(() => expect(screen.getByText(/réel/).textContent.replace(/\s/g, "")).toMatch(/300DH/));
    expect(document.body.textContent.replace(/\s/g, "")).toMatch(/^27,00€/);
    expect(document.body.textContent).not.toMatch(/\$/);
  });

  it("visiteur au Maroc : le prix saisi tel quel, sans aller-retour par l'USD (350, jamais 349,99)", async () => {
    localStorage.setItem("vit_currency", "MAD");
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<PriceTag amountUSD={34.999} enteredAmount={350} enteredCurrency="MAD" />);
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toBe("350DH"));
  });

  it("devise figée MAD, prix stocké en USD : converti sans centimes (450,28 → 450 DH), comme le récapitulatif de réservation", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<PriceTag amountUSD={45.028} pinnedCurrency="MAD" />);
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toBe("450DH"));
  });

  it("annonce en USD vue en dirham : montant converti sans centimes (99,17 → 99 DH)", async () => {
    const { arrondiConverti } = await import("../../utils/arrondiConverti");
    expect(arrondiConverti(99.174, "MAD")).toBe(99);
    expect(arrondiConverti(30.254, "USD")).toBe(30.25);
    expect(arrondiConverti(2974.83, "EUR")).toBe(2975);
  });
});

// Lot 2 (2026-12-03) : les annonces de véhicule sont ENREGISTRÉES dans leur
// devise (Vehicle.prixDevise). Le montant reçu est le prix réel, plus un USD.
describe("Prix d'annonce enregistré dans sa devise (devisePrix)", () => {
  beforeEach(() => { localStorage.clear(); });

  it("visiteur au Maroc : 300 DH enregistrés → « 300 DH », jamais 3 000 DH", async () => {
    localStorage.setItem("vit_currency", "MAD");
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<PriceTag amountUSD={300} devisePrix="MAD" pinnedCurrency="MAD" />);
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toBe("300DH"));
  });

  it("visiteur en France : 300 DH → 27 € avec le prix réel en dirhams", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES, "/api/geo/my-country": { country: "FR" } } });
    renderPage(<PriceTag amountUSD={300} devisePrix="MAD" suffix=" / jour" />);
    await waitFor(() => expect(screen.getByText(/réel/).textContent.replace(/\s/g, "")).toMatch(/300DH/));
    expect(document.body.textContent.replace(/\s/g, "")).toMatch(/^27,00€/);
  });

  it("annonce pas encore convertie (sans devisePrix) : montant lu en USD comme avant", async () => {
    localStorage.setItem("vit_currency", "MAD");
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    renderPage(<PriceTag amountUSD={30} pinnedCurrency="MAD" />);
    await waitFor(() => expect(document.body.textContent.replace(/\s/g, "")).toBe("300DH"));
  });
});
