import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import { useCurrency } from "./CurrencyContext";

// 2026-12-06, mesuré en production : un « US » mémorisé (détection erronée
// derrière le relais Vercel) affichait l'international à chaque rechargement,
// avant que la vraie détection (« MA ») ne recharge tout. Le pays provisoire
// est désormais le Maroc, sauf si le dernier pays détecté a des offres.
function Sonde() {
  const { catalogCountry, paysPret } = useCurrency();
  return <output data-testid="pays">{paysPret ? catalogCountry : "attente"}</output>;
}

function geoEnAttente() {
  const { fetchSimule } = simulerApi({ routes: { "/api/vehicles/public-stats": { paysCouverts: ["FR", "MA"] } } });
  const base = fetchSimule.getMockImplementation();
  fetchSimule.mockImplementation((input, ...rest) => {
    const url = typeof input === "string" ? input : input?.url || "";
    if (url.includes("/api/geo/my-country") || url.includes("ipapi.co")) return new Promise(() => {});
    return base(input, ...rest);
  });
}

describe("pays provisoire pendant la détection", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it("un « US » mémorisé n'impose plus l'international : Maroc d'abord", async () => {
    localStorage.setItem("vit_pays_detecte", "US");
    geoEnAttente();
    renderPage(<Sonde />);
    expect((await screen.findByText("MA")).textContent).toBe("MA");
  });

  it("un pays mémorisé qui a des offres est repris (visiteur de France)", async () => {
    localStorage.setItem("vit_pays_detecte", "FR");
    geoEnAttente();
    renderPage(<Sonde />);
    expect((await screen.findByText("FR")).textContent).toBe("FR");
  });
});
