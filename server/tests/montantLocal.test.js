import { describe, it, expect } from "vitest";
import { formaterMontant, deviseDuPays, usdEnDevise, symboleDevise } from "../utils/montantLocal.js";
import ExchangeRate from "../models/ExchangeRate.js";
import CountryConfig from "../models/CountryConfig.js";

// Montants des messages aux clients et partenaires dans la devise du pays
// (décision de l'exploitant, 2026-12-03). Affichage seulement.
const TAUX = [
  { code: "MAD", name: "Dirham marocain", symbol: "DH", rateFromUSD: 10, active: true },
  { code: "EUR", name: "Euro", symbol: "€", rateFromUSD: 0.9, active: true },
  { code: "XOF", name: "Franc CFA", symbol: "FCFA", rateFromUSD: 600, active: true },
];
const PAYS = [
  { code: "MA", name: "Maroc", defaultCurrency: "MAD", active: true },
  { code: "FR", name: "France", defaultCurrency: "EUR", active: true },
  { code: "CI", name: "Côte d'Ivoire", defaultCurrency: "XOF", active: true },
];

describe("montantLocal", () => {
  it("symboles et arrondi propres à chaque devise", () => {
    expect(symboleDevise("MAD")).toBe("DH");
    expect(symboleDevise("xof")).toBe("FCFA");
    expect(formaterMontant(1250.4, "MAD")).toBe("1 250 DH");
    expect(formaterMontant(12.5, "EUR")).toBe("12,5 €");
    expect(formaterMontant(50000.7, "XOF")).toBe("50 001 FCFA");
  });

  it("devise du pays, dirham à défaut", async () => {
    await CountryConfig.insertMany(PAYS);
    expect(await deviseDuPays("FR")).toBe("EUR");
    expect(await deviseDuPays("ci")).toBe("XOF");
    expect(await deviseDuPays("ZZ")).toBe("MAD");
    expect(await deviseDuPays(null)).toBe("MAD");
  });

  it("USD interne écrit au taux du jour ; sans taux, reste en USD", async () => {
    await ExchangeRate.insertMany(TAUX);
    expect(await usdEnDevise(100, "MAD")).toBe("1 000 DH");
    expect(await usdEnDevise(100, "EUR")).toBe("90 €");
    expect(await usdEnDevise(100, "XOF")).toBe("60 000 FCFA");
    expect(await usdEnDevise(100, "GBP")).toBe("100 USD");
  });
});
