import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import ContractPage from "./ContractPage";

// Reçu de réservation traduit (30/12/2026) : libellés, dates et montants dans
// la langue de la page ; le texte des conditions, composé par le serveur,
// reste en français (seule version qui fait foi) et la page le dit hors du
// français. En français, les textes restent ceux d'avant.
const CONTRAT = {
  _id: "6ab0000000000000000000c1", contractNumber: "VA-C-001", type: "location", currency: "MAD",
  createdAt: "2026-12-20T10:00:00.000Z", isSigned: false,
  client: { firstName: "Salma", lastName: "Bennani", email: "salma@example.com" },
  vendor: { name: "Atlas Location" },
  vehicle: { name: "Dacia Logan", brand: "Dacia", year: 2024, mileage: 12000 },
  terms: { startDate: "2026-12-22", endDate: "2026-12-25", days: 3, dailyRate: 300, total: 900, caution: 3000 },
  conditions: "Le locataire restitue le véhicule avec le plein.\nLa caution est restituée au retour.",
};

function monter(lang) {
  localStorage.setItem("vit_lang", lang);
  localStorage.setItem("vit-auto-token", "jeton-de-test");
  localStorage.setItem("vit-auto-refresh", "refresh-de-test");
  simulerApi({ user: { _id: "u1", email: "salma@example.com", role: "client" }, routes: { "/api/contracts/": { contract: CONTRAT } } });
  renderPage(<ContractPage />, { route: "/contract/b1", path: "/contract/:bookingId" });
}

afterEach(() => localStorage.clear());

describe("Reçu de réservation — langues", () => {
  it("en arabe : libellés traduits, conditions en français avec la mention", async () => {
    const erreurs = surveillerErreurs();
    monter("ar");
    expect(await screen.findByText("الشروط المالية")).toBeTruthy();
    expect(screen.getByText(/إيصال الحجز — تأجير مركبة/)).toBeTruthy();
    expect(screen.getByText("3 أيام")).toBeTruthy();
    expect(screen.getByText("مبلغ الضمان — يُدفع للشريك، غير مشمول في المجموع")).toBeTruthy();
    expect(screen.getByText("توقيع الإيصال")).toBeTruthy();
    expect(screen.getByRole("note").textContent).toBe("تُعرض الشروط أدناه باللغة الفرنسية، وهي النسخة الوحيدة المعتمدة قانونًا.");
    const ligne = screen.getByText("Le locataire restitue le véhicule avec le plein.");
    expect(ligne.closest("[lang]").getAttribute("lang")).toBe("fr");
    expect(screen.queryByText(/Conditions financières|Signer le reçu|Véhicule concerné/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("en anglais : montants et durée", async () => {
    monter("en");
    expect(await screen.findByText("Financial terms")).toBeTruthy();
    expect(screen.getByText("3 days")).toBeTruthy();
    expect(screen.getByText("Daily rate")).toBeTruthy();
    expect(screen.getByText("300 DH")).toBeTruthy();
  });

  it("en français : textes inchangés, sans mention de traduction", async () => {
    monter("fr");
    expect(await screen.findByText("Conditions financières")).toBeTruthy();
    expect(screen.getByText(/Reçu de réservation — Location de véhicule/)).toBeTruthy();
    expect(screen.getByText("3 jours")).toBeTruthy();
    expect(screen.getByText("Caution — à régler au partenaire, hors total")).toBeTruthy();
    expect(screen.getByText("Signer le reçu")).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent.trim().startsWith("Ce document est un reçu de réservation, établi par VIT AUTO entre les trois parties"))).toBeTruthy();
    expect(screen.queryByRole("note")).toBeNull();
  });
});
