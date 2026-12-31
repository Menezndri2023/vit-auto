import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, utilisateurTest } from "../test/renderPage";
import Dashboard from "./Dashboard";

// Tableau de bord client traduit (28/12/2026) : en-tête, cartes de
// réservation, frise de suivi et actions suivent la langue choisie ; en
// français, les textes restent mot pour mot ceux d'avant.
const futur = new Date(Date.now() + 10 * 86400000).toISOString();
const futur2 = new Date(Date.now() + 14 * 86400000).toISOString();
const RESA = {
  _id: "6ab000000000000000000001", reference: "VA-1", type: "location", status: "confirmed",
  vehicle: { _id: "6ac000000000000000000001", title: "Kia Sportage 2024", marque: "Kia", modele: "Sportage" },
  location: { startDate: futur, endDate: futur2 }, total: 2000, devise: "MAD", paidWith: "cash",
};

function monter(lang) {
  localStorage.setItem("vit_lang", lang);
  localStorage.setItem("vit-auto-token", "jeton-de-test");
  localStorage.setItem("vit-auto-refresh", "r");
  localStorage.setItem("vit-auto-user", JSON.stringify(utilisateurTest("client")));
  simulerApi({ user: utilisateurTest("client"), routes: { "/api/bookings/mine": { bookings: [RESA] } } });
  renderPage(<Dashboard />, { route: "/dashboard" });
}

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("Tableau de bord client — langues", () => {
  it("en arabe : carte, statut, frise et actions traduits", async () => {
    monter("ar");
    expect(await screen.findByRole("heading", { level: 3, name: "Kia Sportage 2024" })).toBeTruthy();
    expect(screen.getByText("فضاء العميل")).toBeTruthy();
    expect(screen.getByText("🚗 كراء")).toBeTruthy();
    expect(screen.getAllByText("مقبولة").length).toBeGreaterThan(0);
    expect(screen.getByText(/^الخطوة 2 من 6 —/)).toBeTruthy();
    expect(screen.getByText("تم قبول الحجز! الشريك يجهّز مركبتك.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /رسالة إلى الشريك/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /التفاصيل/ }));
    expect(screen.getByText("إيصال حجزي")).toBeTruthy();
    expect(screen.getByRole("button", { name: "إلغاء" })).toBeTruthy();
    expect(screen.queryByText(/Étape|Message au partenaire|Mon reçu de réservation|Réservation acceptée/)).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    monter("fr");
    expect(await screen.findByRole("heading", { level: 3, name: "Kia Sportage 2024" })).toBeTruthy();
    expect(screen.getByText("Espace client")).toBeTruthy();
    expect(screen.getByText("🚗 Location")).toBeTruthy();
    expect(screen.getByText(/^Étape 2 sur 6 —/)).toBeTruthy();
    expect(screen.getByText("Réservation acceptée ! Le partenaire prépare votre véhicule.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Détails/ }));
    expect(screen.getByText("Mon reçu de réservation")).toBeTruthy();
  });
});
