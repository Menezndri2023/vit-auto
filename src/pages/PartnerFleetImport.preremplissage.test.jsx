import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerFleetImport from "./PartnerFleetImport";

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

async function jusquAuxResultats(p) {
  connecter(p);
  const { fetchSimule } = simulerApi({ user: p, routes: {
    "/api/partner/businesses": { businesses: [] },
    "/api/subscriptions/outils": {},
    "/api/vehicles/import/preview": APERCU,
    "/api/vehicles/import/lot1": { batch: LOT },
    "/api/vehicles/import": { batchId: "lot1", totalRows: 2 },
  } });
  globalThis.fetch = vi.fn(async (...args) => ({ ...(await fetchSimule(...args)), headers: new Headers({ "content-type": "application/json" }) }));
  renderPage(<PartnerFleetImport />);
  fireEvent.click(screen.getAllByRole("button")[1]);
  fireEvent.change(screen.getByPlaceholderText("https://docs.google.com/spreadsheets/d/..."), { target: { value: "https://docs.google.com/spreadsheets/d/abc" } });
  fireEvent.click(screen.getAllByRole("button").at(-1));
  fireEvent.click(await screen.findByRole("button", { name: /Importer 2/ }, { timeout: 5000 }));
  await screen.findByText("Kia Picanto 2022", undefined, { timeout: 8000 });
}

describe("Import de flotte — publication pré-remplie", () => {
  afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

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
  }, 30000);
});
