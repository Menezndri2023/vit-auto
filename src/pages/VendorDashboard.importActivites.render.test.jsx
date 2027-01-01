import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";
import { clePrefillActivite } from "../utils/brouillonImport";

// Import d'activités par fichier (lot I2, 31/12/2026) : depuis Mon espace, le
// partenaire loisirs importe son fichier ; la ligne incomplète garde un bouton
// « Publier cette ligne » qui ouvre le formulaire pré-rempli.
afterEach(() => { oublierOutils(); try { localStorage.clear(); } catch { /* stockage indisponible */ } });

const REPONSE = {
  lignes: 2, creees: 1,
  aCompleter: [{ ligne: 3, titre: "Jet ski 30 min", manques: ["Indiquez le point de rendez-vous (adresse ou repère)."], brouillon: { activityType: "JETSKI", title: "Jet ski 30 min", price: 600 } }],
};

describe("Mon espace — import d'activités", () => {
  it("importe le fichier, affiche la ligne à compléter et prépare le formulaire", async () => {
    const u = utilisateurTest("partenaire", { id: "u-loisirs", kycStatus: "VERIFIE", partnerActivity: "loisirs", activity: "loisirs", country: "MA" });
    try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
    connecter(u);
    const { appels } = simulerApi({ user: u, routes: {
      "/api/activities/import": REPONSE,
      "/api/activities/mine": { activities: [] },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
    } });
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard?tab=annonces", path: "/vendor/dashboard" });
    const champ = await screen.findByLabelText("Importer des activités par fichier", undefined, { timeout: 8000 });
    fireEvent.change(champ, { target: { files: [new File(["type;titre\nQuad;Balade"], "activites.csv", { type: "text/csv" })] } });
    expect(await screen.findByText(/Lignes lues : 2 · activités publiées : 1/, undefined, { timeout: 8000 })).toBeTruthy();
    expect(appels.some((a) => a.includes("/api/activities/import"))).toBe(true);
    expect(screen.getByText(/1 ligne à compléter avant publication/)).toBeTruthy();
    expect(screen.getByText(/point de rendez-vous/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Publier cette ligne" }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(clePrefillActivite("u-loisirs")))).toMatchObject({ activityType: "JETSKI", title: "Jet ski 30 min" }));
  }, 30000);
});
