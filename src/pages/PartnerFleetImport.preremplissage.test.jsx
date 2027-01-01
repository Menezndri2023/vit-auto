import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerFleetImport from "./PartnerFleetImport";
import { clePrefill } from "../utils/brouillonImport";

const naviguer = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (origine) => ({ ...(await origine()), useNavigate: () => naviguer }));

// Import de flotte → publication pré-remplie (lot I1, 31/12/2026) : l'annonce
// créée incomplète s'ouvre dans sa fenêtre de modification ; la ligne refusée
// remplit le brouillon du formulaire de publication.
const APERCU = {
  totalRows: 2,
  detectedHeaders: ["Marque", "Type"],
  suggestion: { marque: "Marque", type: "Type" },
  columns: [{ key: "marque", label: "Marque", required: false }, { key: "type", label: "TypeAnnonce", required: true }],
};
const LOT = {
  _id: "lot1", status: "completed_with_errors", totalRows: 2, incompleteCount: 1,
  results: [
    { rowIndex: 1, status: "created", vehicleId: "veh123", vehicleLabel: "Dacia Logan 2021", errors: [], warnings: [], missingKeyFields: ["adresse"] },
    { rowIndex: 2, status: "error", vehicleLabel: "Kia Picanto 2022", errors: ["Type d'annonce manquant ou invalide"], warnings: [],
      brouillon: { marque: "Kia", modele: "Picanto", annee: 2022, pricePerDay: 250, ville: "Rabat" } },
  ],
};

async function jusquAuxResultats(p, { lot = LOT, route, attendu = "Kia Picanto 2022" } = {}) {
  connecter(p);
  const { fetchSimule } = simulerApi({ user: p, routes: {
    "/api/partner/businesses": { businesses: [] },
    "/api/subscriptions/outils": {},
    "/api/vehicles/import/preview": APERCU,
    "/api/vehicles/import/lot1": { batch: lot },
    "/api/vehicles/import": { batchId: "lot1", totalRows: 2 },
  } });
  globalThis.fetch = vi.fn(async (...args) => ({ ...(await fetchSimule(...args)), headers: new Headers({ "content-type": "application/json" }) }));
  renderPage(<PartnerFleetImport />, route ? { route, path: "/vendor/import" } : undefined);
  // Session chargée par /api/auth/me : l'écran export attend de savoir que
  // le partenaire peut publier avant d'afficher les méthodes d'import.
  await waitFor(() => expect(screen.queryByText("Vérification requise")).toBeNull(), { timeout: 5000 });
  fireEvent.click(screen.getAllByRole("button")[1]);
  fireEvent.change(screen.getByPlaceholderText("https://docs.google.com/spreadsheets/d/..."), { target: { value: "https://docs.google.com/spreadsheets/d/abc" } });
  fireEvent.click(screen.getAllByRole("button").at(-1));
  fireEvent.click(await screen.findByRole("button", { name: /Importer 2/ }, { timeout: 5000 }));
  await screen.findByText(attendu, undefined, { timeout: 8000 });
}

describe("Import de flotte — publication pré-remplie", () => {
  afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); naviguer.mockClear(); });

  it("« Compléter » ouvre la fenêtre de modification ; « Publier cette ligne » remplit le brouillon de publication", async () => {
    const p = utilisateurTest("partenaire");
    await jusquAuxResultats(p);
    expect(screen.getByRole("link", { name: "Compléter" })).toHaveAttribute("href", "/vendor/dashboard?modifier=vehicule:veh123");

    const uid = p.id || p._id;
    localStorage.setItem(`vit_vendor_draft_v1_${uid}`, JSON.stringify({ vehicle: { marque: "Ancien" } }));
    const confirmer = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Publier cette ligne" }));
    expect(confirmer).toHaveBeenCalled();
    // Refus : le brouillon en cours n'est pas écrasé.
    expect(JSON.parse(localStorage.getItem(`vit_vendor_draft_v1_${uid}`)).vehicle.marque).toBe("Ancien");

    confirmer.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Publier cette ligne" }));
    const d = JSON.parse(localStorage.getItem(`vit_vendor_draft_v1_${uid}`));
    expect(d).toMatchObject({ formatSaisie: 2, formatEtapes: 3, step: 1, priceEntryPerDay: "250" });
    expect(d.vehicle).toMatchObject({ marque: "Kia", modele: "Picanto", annee: 2022, ville: "Rabat" });
    expect(d.adType).toBeUndefined(); // le type reste à choisir dans le formulaire
    // Le formulaire de publication (/vendor), pas la liste des annonces.
    expect(naviguer).toHaveBeenCalledWith("/vendor");
  }, 30000);

  // Lot I3 (31/12) : une annonce export refusée ouvre le formulaire d'annonce
  // export pré-rempli (Publier › Import/Export).
  it("export : « Publier cette ligne » prépare le formulaire d'annonce export", async () => {
    const p = utilisateurTest("partenaire", { isFounder: true, peutPublier: true });
    const lotExport = { ...LOT, results: [
      { rowIndex: 1, status: "error", vehicleLabel: "Peugeot 3008 2021", errors: ["Champs obligatoires manquants"], warnings: [],
        brouillon: { title: "Peugeot 3008 GT", make: "Peugeot", model: "3008", year: 2021, sourceCountry: "FR" } },
    ] };
    await jusquAuxResultats(p, { lot: lotExport, route: "/vendor/import?type=export", attendu: "Peugeot 3008 2021" });
    expect(screen.queryByRole("link", { name: "Compléter" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Publier cette ligne" }));
    expect(JSON.parse(localStorage.getItem(clePrefill("export", p.id || p._id)))).toMatchObject({ title: "Peugeot 3008 GT", make: "Peugeot", year: 2021 });
    expect(naviguer).toHaveBeenCalledWith("/vendor/publish?tab=import-export");
  }, 30000);
});
