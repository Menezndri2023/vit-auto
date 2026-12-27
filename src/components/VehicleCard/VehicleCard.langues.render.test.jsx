import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import VehicleCard from "./VehicleCard";
import BoutonAlerte from "../BoutonAlerte/BoutonAlerte";

// 26/12/2026 : en arabe, les cartes affichaient « Automatique », « Essence »,
// « Citadine » et « ou … / semaine » en français, et le bouton « Créer une
// alerte » aussi.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* idem */ } });

const VOITURE = {
  _id: "v1", id: "v1", title: "Dacia Sandero", type: "Citadine", mode: "Louer", listingType: "location",
  transmission: "Manuelle", fuel: "Essence", seats: 5, pricePerDay: 280, pricePerWeek: 1750, prixDevise: "MAD",
  country: "MA", ville: "Marrakech", images: [], status: "approved", available: true,
};

describe("Carte véhicule et alerte — traduites", () => {
  it("arabe : carrosserie, boîte, carburant, « ou » et semaine traduits", async () => {
    choisirLangue("ar");
    simulerApi();
    const { container } = renderPage(<VehicleCard car={VOITURE} />, { route: "/ar/catalogue" });
    expect(await screen.findByText("سيارة مدينة")).toBeTruthy();
    expect(container.textContent).toMatch(/يدوي/);
    expect(container.textContent).toMatch(/بنزين/);
    expect(container.textContent).toMatch(/أو/);
    expect(container.textContent).toMatch(/أسبوع/);
    expect(container.textContent).not.toMatch(/Citadine|Manuelle|Essence|semaine/);
  });

  it("arabe : « Créer une alerte » traduit", async () => {
    choisirLangue("ar");
    simulerApi();
    renderPage(<BoutonAlerte criteres={{}} />, { route: "/ar/catalogue" });
    expect(await screen.findByRole("button", { name: /إنشاء تنبيه/ })).toBeTruthy();
  });

  it("français : valeurs inchangées", async () => {
    simulerApi();
    const { container } = renderPage(<VehicleCard car={VOITURE} />, { route: "/catalogue" });
    expect(await screen.findByText("Citadine")).toBeTruthy();
    expect(container.textContent).toMatch(/Manuelle/);
    expect(container.textContent).toMatch(/ou/);
  });
});
