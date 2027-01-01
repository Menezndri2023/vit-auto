import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";
import { cleBrouillonPublication } from "../utils/brouillonImport";
import { MODELE_IMPORT_CHAUFFEURS } from "../constants/importChauffeurs";
import { MODELE_IMPORT_CHAUFFEURS as MODELE_SERVEUR } from "../../server/services/importChauffeurs.js";

// Import de profils chauffeurs par fichier (lot I4, 01/01/2027) : depuis Mon
// espace, la société importe ses chauffeurs ; la ligne incomplète garde un
// bouton « Publier cette ligne » qui ouvre le formulaire chauffeur pré-rempli.
const naviguer = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (origine) => ({ ...(await origine()), useNavigate: () => naviguer }));

afterEach(() => { oublierOutils(); naviguer.mockClear(); vi.restoreAllMocks(); try { localStorage.clear(); } catch { /* stockage indisponible */ } });

const REPONSE = {
  lignes: 3, creees: 2, publiees: 1,
  aCompleter: [{ ligne: 4, titre: "Karim Idrissi", manques: ["Indiquez au moins un tarif (heure, demi-journée, journée ou mois)"],
    brouillon: { driver: { firstName: "Karim", lastName: "Idrissi", ville: "Rabat" }, tarifEntry: "" } }],
};

describe("Mon espace — import de chauffeurs", () => {
  it("le modèle téléchargé est exactement celui que le serveur lit", () => {
    expect(MODELE_IMPORT_CHAUFFEURS).toBe(MODELE_SERVEUR);
  });

  it("importe le fichier, affiche le résultat et prépare le formulaire chauffeur", async () => {
    const u = utilisateurTest("partenaire", { id: "u-societe", kycStatus: "VERIFIE", partnerActivity: "chauffeur", activity: "chauffeur", entityType: "entreprise", country: "MA" });
    try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
    connecter(u);
    const { appels } = simulerApi({ user: u, routes: {
      "/api/drivers/import": REPONSE,
      "/api/drivers/mine": { drivers: [] },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
    } });
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard?tab=annonces", path: "/vendor/dashboard" });
    const champ = await screen.findByLabelText("Importer des profils chauffeurs par fichier", undefined, { timeout: 8000 });
    fireEvent.change(champ, { target: { files: [new File(["prenom;nom\nKarim;Idrissi"], "chauffeurs.csv", { type: "text/csv" })] } });
    expect(await screen.findByText(/Lignes lues : 3 · profils enregistrés : 2 · publiés : 1/, undefined, { timeout: 8000 })).toBeTruthy();
    expect(appels.some((a) => a.includes("/api/drivers/import"))).toBe(true);
    expect(screen.getByText(/dès que votre dossier sera complet/)).toBeTruthy();
    expect(screen.getByText(/1 ligne à compléter avant publication/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Publier cette ligne" }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(cleBrouillonPublication("u-societe")))).toMatchObject({ adType: "chauffeur", step: 1, driver: { firstName: "Karim", ville: "Rabat" } }));
    expect(naviguer).toHaveBeenCalledWith("/vendor");
  }, 30000);
});
