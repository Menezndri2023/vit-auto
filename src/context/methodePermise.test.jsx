import { describe, it, expect, beforeEach } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import { useCurrency } from "./CurrencyContext";

function Sonde({ out }) {
  const { methodePermise, COUNTRIES_CONFIG } = useCurrency();
  out.pret = COUNTRIES_CONFIG.some((c) => c.code === "MA" && c.methodesEnLigne);
  out.f = methodePermise;
  return null;
}

// Prestataires par pays (2026-12-02) : l'interface ne propose plus un moyen en
// ligne que le serveur refuserait dans le pays de l'annonce.
describe("methodePermise — moyens du pays et prestataires autorisés", () => {
  beforeEach(() => localStorage.clear());

  it("Maroc avec seul ChariPay coché : ni carte ni Wave ; espèces toujours ; pays non listé libre", async () => {
    simulerApi({ routes: { "/api/pricing/countries": { countries: [
      { code: "MA", name: "Maroc", currency: "MAD", paymentMethods: [], methodesEnLigne: [] },
      { code: "SN", name: "Sénégal", currency: "XOF", paymentMethods: ["cash", "wave"], methodesEnLigne: null },
    ] } } });
    const out = {};
    renderPage(<Sonde out={out} />);
    await waitFor(() => expect(out.pret).toBe(true));
    expect(out.f("card", "MA")).toBe(false);
    expect(out.f("wave", "MA")).toBe(false);
    expect(out.f("cash", "MA")).toBe(true);
    expect(out.f("wave", "SN")).toBe(true);
    expect(out.f("card", "SN")).toBe(false); // absent des moyens du pays
    expect(out.f("card", "FR")).toBe(true);  // pays non configuré : aucune restriction
  });
});
