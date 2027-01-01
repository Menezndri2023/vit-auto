import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";

// Lot I1 (31/12/2026) : « Compléter » depuis le résultat d'un import de flotte
// ouvre /vendor/dashboard?modifier=vehicule:<id> — la fenêtre de modification
// de cette annonce s'ouvre directement, remplie depuis l'annonce complète.
afterEach(() => { oublierOutils(); try { localStorage.clear(); } catch { /* stockage indisponible */ } });

const VEHICULE = {
  _id: "v9", title: "Kia Picanto", marque: "Kia", modele: "Picanto", vehicleType: "Citadine", status: "pending", type: "location",
  carburant: "Essence", transmission: "Manuelle", pricePerDay: 250, prixDevise: "MAD", ville: "Rabat", adresse: "", images: [], promotions: [],
};

describe("Mon espace — ?modifier=vehicule:<id>", () => {
  it("ouvre la fenêtre de modification du véhicule importé", async () => {
    const u = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel", country: "MA" });
    try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
    connecter(u);
    simulerApi({ user: u, routes: {
      "/api/vehicles/mine": { vehicles: [] },
      "/api/vehicles/v9": { vehicle: VEHICULE },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
    } });
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard?modifier=vehicule:v9", path: "/vendor/dashboard" });
    expect(await screen.findByRole("heading", { name: /Modifier — Kia Picanto/ }, { timeout: 8000 })).toBeTruthy();
  }, 30000);
});
