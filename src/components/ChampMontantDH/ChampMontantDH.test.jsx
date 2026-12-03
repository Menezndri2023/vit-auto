import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import ChampMontantDH from "./ChampMontantDH";
import { usdVersDh, dhVersUsd } from "./conversionDh";

const DEVISES = { currencies: [{ code: "USD", symbol: "$", name: "Dollar", rateFromUSD: 1 }, { code: "MAD", symbol: "DH", name: "Dirham", rateFromUSD: 10 }] };

describe("Saisie en dirhams d'un montant stocké en USD", () => {
  it("conversions : 350 DH ↔ 35 USD, vide reste vide", () => {
    expect(dhVersUsd("350", 10)).toBe(35);
    expect(usdVersDh(35, 10)).toBe("350");
    expect(dhVersUsd("", 10)).toBe("");
    expect(usdVersDh("", 10)).toBe("");
    // aller-retour exact au même taux
    expect(usdVersDh(dhVersUsd("349.5", 10.0728), 10.0728)).toBe("349.5");
  });

  it("affiche en DH une valeur USD existante et renvoie de l'USD à la frappe", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    const recu = vi.fn();
    function Formulaire() {
      const [usd, setUsd] = useState(12);
      return <ChampMontantDH aria-label="montant" valeurUSD={usd} onChangeUSD={(v) => { setUsd(v); recu(v); }} />;
    }
    renderPage(<Formulaire />);
    const champ = screen.getByLabelText("montant");
    await waitFor(() => expect(champ.value).toBe("120"));
    fireEvent.change(champ, { target: { value: "450" } });
    expect(recu).toHaveBeenLastCalledWith(45);
    expect(champ.value).toBe("450");
  });
});

describe("Montant tapé avant l'arrivée du taux du jour", () => {
  it("le montant en DH fait foi : l'USD est recalculé au taux du jour", async () => {
    let reponse;
    const attente = new Promise((r) => { reponse = r; });
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("/api/pricing/currencies")) { await attente; return { ok: true, status: 200, json: async () => DEVISES }; }
      return { ok: false, status: 401, json: async () => ({}) };
    });
    const recu = vi.fn();
    function Formulaire() {
      const [usd, setUsd] = useState("");
      return <ChampMontantDH aria-label="montant" valeurUSD={usd} onChangeUSD={(v) => { setUsd(v); recu(v); }} />;
    }
    renderPage(<Formulaire />);
    const champ = screen.getByLabelText("montant");
    fireEvent.change(champ, { target: { value: "500" } }); // taux de secours
    reponse();                                              // taux du jour : 10
    await waitFor(() => expect(recu).toHaveBeenLastCalledWith(50));
    expect(champ.value).toBe("500");
  });
});
