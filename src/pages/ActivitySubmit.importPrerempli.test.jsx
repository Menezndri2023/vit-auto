import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../context/I18nContext";
import { ecrirePrefillActivite, clePrefillActivite } from "../utils/brouillonImport";
import { MODELE_IMPORT_ACTIVITES } from "../constants/importActivites";
import { MODELE_IMPORT_ACTIVITES as MODELE_SERVEUR } from "../../server/services/importActivites.js";

// Import d'activités par fichier (lot I2, 31/12/2026) : une ligne incomplète
// ouvre le formulaire d'activité pré-rempli, lu une seule fois.
const ctx = vi.hoisted(() => ({
  auth: { token: "t", user: { id: "u-act", country: "MA", firstName: "Sofian" } },
  vehicles: { addActivity: () => Promise.resolve({ status: "approved" }) },
  currency: { COUNTRIES_CONFIG: [{ code: "MA", currency: "MAD" }], currencyCode: "MAD" },
  toast: { success: vi.fn(), error: () => {} },
}));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ctx.auth }));
vi.mock("../context/VehicleContext", () => ({ useVehicles: () => ctx.vehicles }));
vi.mock("../context/CurrencyContext", () => ({ useCurrency: () => ctx.currency }));
vi.mock("../context/ToastContext", () => ({ useToast: () => ctx.toast }));
vi.mock("../utils/apiClient", () => ({ api: { get: () => Promise.resolve({ businesses: [] }) } }));

const { default: ActivitySubmit } = await import("./ActivitySubmit.jsx");
const monter = () => render(<MemoryRouter><I18nProvider><ActivitySubmit /></I18nProvider></MemoryRouter>);

describe("Formulaire d'activité pré-rempli depuis un import", () => {
  beforeEach(() => { localStorage.clear(); ctx.toast.success.mockClear(); });

  it("le modèle téléchargé est exactement celui que le serveur lit", () => {
    expect(MODELE_IMPORT_ACTIVITES).toBe(MODELE_SERVEUR);
  });

  it("reprend la ligne du fichier, puis efface la reprise", () => {
    expect(ecrirePrefillActivite("u-act", {
      activityType: "JETSKI", title: "Jet ski 30 min", price: 600, priceUnit: "per_session", ville: "Tanger",
      ageMin: 16, inclus: { equipement: true, transport: false }, debutantAccepte: true,
    })).toBe(true);
    monter();
    expect(screen.getByDisplayValue("Jet ski 30 min")).toBeTruthy();
    expect(screen.getByDisplayValue("Tanger")).toBeTruthy();
    expect(ctx.toast.success).toHaveBeenCalledWith(expect.stringMatching(/Ligne de votre fichier reprise/));
    expect(localStorage.getItem(clePrefillActivite("u-act"))).toBeNull();

    // Étape « Bon à savoir » : âge et inclus repris du fichier.
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));
    expect(document.querySelector("#act-age").value).toBe("16");
    expect(within(screen.getByRole("radiogroup", { name: "Équipement" })).getByLabelText("Inclus")).toBeChecked();
  });

  it("sans reprise : formulaire vide, aucun message", () => {
    monter();
    expect(screen.queryByDisplayValue("Jet ski 30 min")).toBeNull();
    expect(ctx.toast.success).not.toHaveBeenCalled();
  });
});
