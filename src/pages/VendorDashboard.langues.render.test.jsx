import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";

// 27/12/2026 : le tableau de bord partenaire (en-tête, onglets, tableau de
// bord, commandes, annonces) restait en français pour un partenaire qui
// utilisait le site en arabe.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { oublierOutils(); try { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); } catch { /* idem */ } });

const VEHICULE = {
  _id: "v1", title: "Dacia Logan", marque: "Dacia", modele: "Logan", vehicleType: "SUV", status: "approved", type: "location",
  carburant: "Diesel", transmission: "Manuelle", pricePerDay: 300, prixDevise: "MAD", city: "Rabat", images: [],
};

const ouvrir = (tab, vehicles = []) => {
  choisirLangue("ar");
  const u = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel", country: "MA" });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
  connecter(u);
  simulerApi({ user: u, routes: {
    "/api/vehicles/mine": { vehicles },
    "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
  } });
  const route = `/ar/vendor/dashboard${tab ? `?tab=${tab}` : ""}`;
  return renderPage(<VendorDashboard />, { route, path: "/ar/vendor/dashboard" });
};

const ATTENTE = { timeout: 5000 };

describe("Tableau de bord partenaire — traduit en arabe", () => {
  it("en-tête, onglets et tableau de bord", async () => {
    const { container } = ouvrir();
    expect(await screen.findByText("الطلبات الأخيرة", {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).toMatch(/فضاء الشريك/);
    expect(container.textContent).toMatch(/لوحة التحكم/);
    expect(container.textContent).toMatch(/لا توجد طلبات حاليًا\./);
    expect(container.textContent).not.toMatch(/Espace partenaire|Tableau de bord|Commandes récentes|Aucune commande pour le moment|Actualiser/);
  });

  it("onglet commandes : filtres et état vide", async () => {
    const { container } = ouvrir("commandes");
    expect(await screen.findByText("لا توجد طلبات", {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).not.toMatch(/Aucune commande|Toutes|Rechercher/);
  });

  it("onglet annonces : carte du véhicule et actions", async () => {
    const { container } = ouvrir("annonces", [VEHICULE]);
    expect(await screen.findByText(/مركباتي \(1\)/, {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).toMatch(/Dacia Logan/);
    expect(container.textContent).toMatch(/استئجار/);
    expect(container.textContent).toMatch(/ديزل/);
    expect(container.textContent).not.toMatch(/Mes véhicules|Modifier|Supprimer|Booster|Validée|par jour|Louer|Voiture|Véhicule/);
  });
});
