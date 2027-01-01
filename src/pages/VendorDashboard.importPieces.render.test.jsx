import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";
import { clePrefill } from "../utils/brouillonImport";

// Import de catalogue de pièces (lot I3, 31/12/2026) : la ligne refusée garde
// un bouton « Publier cette ligne » qui ouvre le formulaire de pièce pré-rempli.
const naviguer = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (origine) => ({ ...(await origine()), useNavigate: () => naviguer }));

afterEach(() => { oublierOutils(); naviguer.mockClear(); try { localStorage.clear(); } catch { /* stockage indisponible */ } });

const REPONSE = {
  lignes: 2, crees: 1,
  erreurs: [
    { ligne: 3, titre: "Disque de frein", message: "Au moins une URL de photo (http) est requise", brouillon: { title: "Disque de frein", category: "FREINAGE", price: "300" } },
    { ligne: 4, message: "Fichier illisible" },
  ],
};

describe("Mon espace — import de pièces", () => {
  it("la ligne refusée ouvre le formulaire de pièce pré-rempli", async () => {
    const u = utilisateurTest("partenaire", { id: "u-pieces", kycStatus: "VERIFIE", partnerActivity: "pieces", activity: "pieces", country: "MA" });
    try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
    connecter(u);
    simulerApi({ user: u, routes: {
      "/api/parts/import": REPONSE,
      "/api/parts/mine": { parts: [] },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
    } });
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard?tab=annonces", path: "/vendor/dashboard" });
    const champ = await screen.findByLabelText("Importer un fichier", undefined, { timeout: 8000 });
    fireEvent.change(champ, { target: { files: [new File(["titre;categorie\nDisque;Freinage"], "pieces.csv", { type: "text/csv" })] } });
    expect(await screen.findByText(/Ligne 3 : Au moins une URL de photo/, undefined, { timeout: 8000 })).toBeTruthy();
    // Une seule ligne a un brouillon : un seul bouton.
    const boutons = screen.getAllByRole("button", { name: "Publier cette ligne" });
    expect(boutons).toHaveLength(1);
    fireEvent.click(boutons[0]);
    await waitFor(() => expect(JSON.parse(localStorage.getItem(clePrefill("piece", "u-pieces")))).toMatchObject({ title: "Disque de frein", category: "FREINAGE" }));
    expect(naviguer).toHaveBeenCalledWith("/vendor/submit-part");
  }, 30000);
});
