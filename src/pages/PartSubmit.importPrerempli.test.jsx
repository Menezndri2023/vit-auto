import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../context/I18nContext";
import { ecrirePrefill, clePrefill } from "../utils/brouillonImport";

// Import de catalogue de pièces (lot I3, 31/12/2026) : une ligne refusée
// ouvre le formulaire de pièce pré-rempli, lu une seule fois.
const ctx = vi.hoisted(() => ({
  auth: { token: "t", user: { id: "u-piece", country: "MA", firstName: "Karim" } },
  vehicles: { addPart: () => Promise.resolve({ status: "approved" }) },
  currency: { COUNTRIES_CONFIG: [{ code: "MA", currency: "MAD" }], currencyCode: "MAD" },
  toast: { success: vi.fn(), error: () => {} },
}));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ctx.auth }));
vi.mock("../context/VehicleContext", () => ({ useVehicles: () => ctx.vehicles }));
vi.mock("../context/CurrencyContext", () => ({ useCurrency: () => ctx.currency }));
vi.mock("../context/ToastContext", () => ({ useToast: () => ctx.toast }));
vi.mock("../utils/apiClient", () => ({ api: { get: () => Promise.resolve({ businesses: [] }) } }));

const { default: PartSubmit } = await import("./PartSubmit.jsx");
const monter = () => render(<MemoryRouter><I18nProvider><PartSubmit /></I18nProvider></MemoryRouter>);

describe("Formulaire de pièce pré-rempli depuis un import", () => {
  beforeEach(() => { localStorage.clear(); ctx.toast.success.mockClear(); });

  it("reprend la ligne du fichier (détails ouverts, compatibilité), puis efface la reprise", () => {
    expect(ecrirePrefill("piece", "u-piece", {
      title: "Disque de frein", category: "FREINAGE", brand: "Brembo", reference: "09.A", condition: "occasion",
      compatibility: [{ marque: "Renault", modele: "Clio", anneeDebut: 2012, anneeFin: 2019 }], price: "300", ville: "Rabat",
    })).toBe(true);
    monter();
    expect(screen.getByDisplayValue("Disque de frein")).toBeTruthy();
    expect(screen.getByDisplayValue("Brembo")).toBeTruthy(); // section « plus de détails » ouverte
    expect(screen.getByDisplayValue("09.A")).toBeTruthy();
    expect(screen.getByDisplayValue("Renault")).toBeTruthy();
    expect(screen.getByDisplayValue("Clio")).toBeTruthy();
    expect(screen.getByDisplayValue("2019")).toBeTruthy();
    expect(ctx.toast.success).toHaveBeenCalledWith(expect.stringMatching(/Ligne de votre fichier reprise/));
    expect(localStorage.getItem(clePrefill("piece", "u-piece"))).toBeNull();
  });

  it("sans reprise : formulaire vide, aucun message", () => {
    monter();
    expect(screen.queryByDisplayValue("Disque de frein")).toBeNull();
    expect(ctx.toast.success).not.toHaveBeenCalled();
  });

  it("la clé des activités n'a pas changé (reprises déjà écrites lisibles)", () => {
    expect(clePrefill("activite", "u1")).toBe("vit_activity_prefill_v1_u1");
    expect(clePrefill("piece", "u1")).toBe("vit_piece_prefill_v1_u1");
    expect(clePrefill("export", "u1")).toBe("vit_ie_prefill_v1_u1");
  });
});
