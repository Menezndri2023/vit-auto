import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../context/I18nContext";

// Publication d'une pièce et d'une activité traduites (lot E, 28/12/2026) :
// étapes, champs, navigation et messages de contrôle suivent la langue
// choisie ; en français, les textes restent mot pour mot ceux d'avant.

// Objets stables, comme les vrais contextes (voir PartSubmit.fichePiece.test.jsx).
const ctx = vi.hoisted(() => ({
  auth: { token: "t", user: { country: "MA", firstName: "Casa" } },
  vehicles: { addPart: () => Promise.resolve({ status: "pending" }), addActivity: () => Promise.resolve({ status: "pending" }) },
  currency: { COUNTRIES_CONFIG: [{ code: "MA", currency: "MAD" }, { code: "FR", currency: "EUR" }], currencyCode: "EUR" },
  toast: { success: () => {}, error: () => {} },
}));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ctx.auth }));
vi.mock("../context/VehicleContext", () => ({ useVehicles: () => ctx.vehicles }));
vi.mock("../context/CurrencyContext", () => ({ useCurrency: () => ctx.currency }));
vi.mock("../context/ToastContext", () => ({ useToast: () => ctx.toast }));
vi.mock("../utils/apiClient", () => ({ api: { get: () => Promise.resolve({ businesses: [] }) } }));

const { default: PartSubmit } = await import("./PartSubmit.jsx");
const { default: ActivitySubmit } = await import("./ActivitySubmit.jsx");

function monter(lang, page) {
  localStorage.setItem("vit_lang", lang);
  render(<I18nProvider><MemoryRouter>{page}</MemoryRouter></I18nProvider>);
}

afterEach(() => { cleanup(); localStorage.clear(); });

describe("Publication d'une pièce et d'une activité — langues", () => {
  it("pièce en arabe : étape, champs, navigation et contrôle traduits", async () => {
    monter("ar", <PartSubmit />);
    expect(await screen.findByText("الخطوة 1 من 4 — القطعة")).toBeTruthy();
    expect(screen.getByText("نشر قطعة غيار")).toBeTruthy();
    expect(screen.getByText("الفئة *")).toBeTruthy();
    expect(screen.getByText("الحالة")).toBeTruthy();
    expect(screen.getByRole("option", { name: "مستعملة" })).toBeTruthy();
    expect(screen.queryByText(/Étape|Catégorie|Publier une pièce/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(await screen.findByText("العنوان مطلوب")).toBeTruthy();
    expect(screen.getByText("أدخل المرجع (OEM / الصانع) أو مركبة متوافقة واحدة على الأقل.")).toBeTruthy();
  });

  it("activité en arabe : étape, types, navigation et contrôle traduits", async () => {
    monter("ar", <ActivitySubmit />);
    expect(await screen.findByText("الخطوة 1 من 4 — النشاط")).toBeTruthy();
    expect(screen.getByText("نوع النشاط")).toBeTruthy();
    expect(screen.getByText("دراجة رباعية")).toBeTruthy();
    expect(screen.getByText("ركوب الأمواج")).toBeTruthy();
    expect(screen.queryByText(/Étape|Type d'activité|Suivant/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(await screen.findByText("العنوان مطلوب")).toBeTruthy();
  });

  it("en français : textes inchangés", async () => {
    monter("fr", <PartSubmit />);
    expect(await screen.findByText("Étape 1 sur 4 — La pièce")).toBeTruthy();
    expect(screen.getByText("Publier une pièce détachée")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Suivant →" })).toBeTruthy();
    cleanup();
    monter("fr", <ActivitySubmit />);
    expect(await screen.findByText("Étape 1 sur 4 — L'activité")).toBeTruthy();
    expect(screen.getByText("Quad")).toBeTruthy();
  });
});
