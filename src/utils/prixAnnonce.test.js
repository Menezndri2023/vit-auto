import { describe, it, expect } from "vitest";
import { annonceEnUSD, deviseDesPrix, montantEnUSD, usdVersDeviseAnnonce } from "./prixAnnonce";

const taux = { MAD: 10, EUR: 0.9 };
const rateFromUSD = (c) => taux[c] || (c === "USD" ? 1 : 0);

describe("prixAnnonce (front)", () => {
  it("devise des montants : prixDevise, USD pour une annonce pas encore convertie", () => {
    expect(deviseDesPrix({ prixDevise: "mad" })).toBe("MAD");
    expect(deviseDesPrix({})).toBe("USD");
  });

  it("annonceEnUSD convertit tous les montants, sans toucher la saisie ni l'annonce", () => {
    const v = { prixDevise: "MAD", pricePerDay: 300, pricePerDayEntered: 300, caution: 5000, leasing: { apportInitial: 20000, mensualite: 3000, duree: 36 }, promotions: [{ type: "fixed", value: 100 }, { type: "percent", value: 15 }], seasonalRates: [{ pricePerDay: 400 }] };
    const u = annonceEnUSD(v, rateFromUSD);
    expect(u).toMatchObject({ pricePerDay: 30, pricePerDayEntered: 300, caution: 500, leasing: { apportInitial: 2000, mensualite: 300, duree: 36 } });
    expect(u.promotions.map((p) => p.value)).toEqual([10, 15]);
    expect(u.seasonalRates[0].pricePerDay).toBe(40);
    expect(v.pricePerDay).toBe(300);
  });

  it("montants isolés : vers et depuis le pivot", () => {
    expect(montantEnUSD({ prixDevise: "EUR" }, 90, rateFromUSD)).toBe(100);
    expect(montantEnUSD({}, 42, rateFromUSD)).toBe(42);
    expect(usdVersDeviseAnnonce({ prixDevise: "MAD" }, 30, rateFromUSD)).toBe(300);
  });
});
