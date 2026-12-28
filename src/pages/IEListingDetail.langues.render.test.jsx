import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import IEListingDetail from "./IEListingDetail";

// Fiche annonce Import/Export traduite (28/12/2026) : caractéristiques,
// transport et Incoterm, colonne latérale et réservation suivent la langue
// choisie ; les valeurs de l'annonce restent celles saisies.
const L = {
  _id: "6b1096040000000000000c02", title: "Toyota Hilux 2021 Dubaï", make: "Toyota", model: "Hilux", year: 2021,
  status: "approved", stockQty: 1, price: 21500, currency: "USD", sourceCountry: "Émirats Arabes Unis",
  fuelType: "diesel", transmission: "manuelle", condition: "occasion", shippingType: "maritime",
  availableIn: ["Côte d'Ivoire"], incoterm: "FOB", portDepart: "Jebel Ali", photos: [], partner: { _id: "p1" },
};

function monter(lang) {
  localStorage.setItem("vit_lang", lang);
  const client = utilisateurTest("client", { firstName: "Salma", lastName: "Bennani" });
  connecter(client);
  simulerApi({ user: client, routes: { [`/api/import-export/listings/${L._id}`]: { listing: L, bonASavoir: [] } } });
  renderPage(<IEListingDetail />, { route: `/import-export/listings/${L._id}`, path: "/import-export/listings/:id" });
}

afterEach(() => localStorage.clear());

describe("Fiche annonce Import/Export — langues", () => {
  it("en arabe : caractéristiques, transport, Incoterm et réservation traduits", async () => {
    monter("ar");
    expect(await screen.findByText("المواصفات")).toBeTruthy();
    expect(screen.getByText("يدوي")).toBeTruthy();
    expect(screen.getByText("كيف يعمل ذلك؟")).toBeTruthy();
    fireEvent.click(screen.getByText("🚢 النقل"));
    expect(screen.getByText("معلومات النقل")).toBeTruthy();
    expect(screen.getByText(/FOB — التسليم على ظهر السفينة/)).toBeTruthy();
    expect(screen.getAllByText("البائع").length).toBeGreaterThan(0);
    expect(screen.getAllByText("المشتري").length).toBeGreaterThan(0);
    expect(screen.queryByText("Vendeur")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /احجز مجانًا/ }));
    expect(screen.getByText("احجز هذه المركبة")).toBeTruthy();
    expect(screen.queryByText(/Caractéristiques|Informations de transport|Réserver ce véhicule|Comment ça marche/)).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    monter("fr");
    expect(await screen.findByText("Caractéristiques")).toBeTruthy();
    expect(screen.getByText("Manuelle")).toBeTruthy();
    fireEvent.click(screen.getByText("🚢 Transport"));
    expect(screen.getByText("Informations de transport")).toBeTruthy();
    expect(screen.getByText(/FOB — Franco à bord/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Réserver gratuitement/ }));
    expect(screen.getByText("Réserver ce véhicule")).toBeTruthy();
  });
});
