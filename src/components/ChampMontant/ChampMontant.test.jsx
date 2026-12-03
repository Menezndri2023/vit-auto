import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, utilisateurTest } from "../../test/renderPage";
import ChampMontant from "./ChampMontant";
import { usdVersLocal, localVersUsd } from "./conversionMontant";

const DEVISES = { currencies: [
  { code: "USD", symbol: "$", name: "Dollar", rateFromUSD: 1 },
  { code: "MAD", symbol: "DH", name: "Dirham", rateFromUSD: 10 },
  { code: "EUR", symbol: "€", name: "Euro", rateFromUSD: 0.9 },
] };

describe("Saisie dans la devise locale d'un montant stocké en USD", () => {
  it("conversions : 350 DH ↔ 35 USD, vide reste vide", () => {
    expect(localVersUsd("350", 10)).toBe(35);
    expect(usdVersLocal(35, 10)).toBe("350");
    expect(localVersUsd("", 10)).toBe("");
    expect(usdVersLocal("", 10)).toBe("");
    // aller-retour exact au même taux
    expect(usdVersLocal(localVersUsd("349.5", 10.0728), 10.0728)).toBe("349.5");
  });

  it("sans partenaire connu : en dirhams ; affiche une valeur USD existante et renvoie de l'USD", async () => {
    simulerApi({ routes: { "/api/pricing/currencies": DEVISES } });
    const recu = vi.fn();
    function Formulaire() {
      const [usd, setUsd] = useState(12);
      return <ChampMontant aria-label="montant" valeurUSD={usd} onChangeUSD={(v) => { setUsd(v); recu(v); }} />;
    }
    renderPage(<Formulaire />);
    const champ = screen.getByLabelText("montant");
    await waitFor(() => expect(champ.value).toBe("120"));
    fireEvent.change(champ, { target: { value: "450" } });
    expect(recu).toHaveBeenLastCalledWith(45);
    expect(champ.value).toBe("450");
  });

  it("partenaire de France : saisie en euros (90 € ↔ 100 USD)", async () => {
    localStorage.setItem("vit-auto-token", "jeton-de-test");
    simulerApi({ user: utilisateurTest("partenaire", { country: "FR" }), routes: { "/api/pricing/currencies": DEVISES } });
    const recu = vi.fn();
    function Formulaire() {
      const [usd, setUsd] = useState(100);
      return <ChampMontant aria-label="montant" valeurUSD={usd} onChangeUSD={(v) => { setUsd(v); recu(v); }} />;
    }
    renderPage(<Formulaire />);
    const champ = screen.getByLabelText("montant");
    await waitFor(() => expect(champ.value).toBe("90"));
    fireEvent.change(champ, { target: { value: "45" } });
    expect(recu).toHaveBeenLastCalledWith(50);
  });
});

describe("Montant tapé avant l'arrivée du taux du jour", () => {
  it("le montant tapé fait foi : l'USD est recalculé au taux du jour", async () => {
    let reponse;
    const attente = new Promise((r) => { reponse = r; });
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("/api/pricing/currencies")) { await attente; return { ok: true, status: 200, json: async () => DEVISES }; }
      return { ok: false, status: 401, json: async () => ({}) };
    });
    const recu = vi.fn();
    function Formulaire() {
      const [usd, setUsd] = useState("");
      return <ChampMontant aria-label="montant" valeurUSD={usd} onChangeUSD={(v) => { setUsd(v); recu(v); }} />;
    }
    renderPage(<Formulaire />);
    const champ = screen.getByLabelText("montant");
    fireEvent.change(champ, { target: { value: "500" } }); // taux de secours
    reponse();                                              // taux du jour : 10
    await waitFor(() => expect(recu).toHaveBeenLastCalledWith(50));
    expect(champ.value).toBe("500");
  });
});
