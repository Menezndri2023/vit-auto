import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerFleetImport from "./PartnerFleetImport";

// Import de flotte du partenaire (28/12/2026) : dans la langue choisie ; les
// en-têtes du fichier du partenaire et les messages du serveur restent tels quels.
const APERCU = {
  totalRows: 3,
  detectedHeaders: ["Marque auto", "Prix"],
  suggestion: { marque: "Marque auto" },
  columns: [
    { key: "marque", label: "Marque", required: true },
    { key: "pricePerDay", label: "PrixParJour", required: false },
  ],
};

function monter(lang) {
  localStorage.setItem("vit_lang", lang);
  const p = utilisateurTest("partenaire");
  connecter(p);
  const { fetchSimule } = simulerApi({ user: p, routes: {
    "/api/partner/businesses": { businesses: [] },
    "/api/subscriptions/outils": {},
    "/api/vehicles/import/preview": APERCU,
  } });
  // apiClient lit le type de contenu : réponses simulées complétées d'en-têtes.
  globalThis.fetch = vi.fn(async (...args) => ({ ...(await fetchSimule(...args)), headers: new Headers({ "content-type": "application/json" }) }));
  renderPage(<PartnerFleetImport />);
}

async function versCorrespondance() {
  fireEvent.click(screen.getAllByRole("button")[1]);
  fireEvent.change(screen.getByPlaceholderText("https://docs.google.com/spreadsheets/d/..."), { target: { value: "https://docs.google.com/spreadsheets/d/abc" } });
  fireEvent.click(screen.getAllByRole("button").at(-1));
}

describe("Import de flotte — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : choix de la méthode traduit", () => {
    monter("ar");
    expect(screen.getByText("استيراد أسطولي")).toBeTruthy();
    expect(screen.getByText("ملف Excel / CSV")).toBeTruthy();
    expect(screen.getByText("جدول Google")).toBeTruthy();
    expect(screen.getByText("قريبًا")).toBeTruthy();
    expect(screen.queryByText("Importer ma flotte")).toBeNull();
    expect(screen.queryByText(/Téléchargez notre template/)).toBeNull();
  });

  it("en arabe : correspondance des colonnes traduite, en-têtes du fichier inchangés", async () => {
    monter("ar");
    await versCorrespondance();
    expect(await screen.findByText("راجع مطابقة الأعمدة")).toBeTruthy();
    expect(screen.getByText(/تم رصد 3 مركبة/)).toBeTruthy();
    expect(screen.getByText("العلامة *")).toBeTruthy();
    expect(screen.getByText("السعر لليوم")).toBeTruthy();
    expect(screen.getAllByRole("option", { name: "Marque auto" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "استيراد 3 مركبة ←" })).toBeTruthy();
    expect(screen.queryByText(/Vérifiez la correspondance/)).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    monter("fr");
    expect(screen.getByText("Importer ma flotte")).toBeTruthy();
    expect(screen.getByText("Téléchargez notre template, remplissez votre inventaire et importez-le.")).toBeTruthy();
    await versCorrespondance();
    expect(await screen.findByText("Vérifiez la correspondance des colonnes")).toBeTruthy();
    expect(screen.getByText("Marque *")).toBeTruthy();
    expect(screen.getByText("PrixParJour")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Importer 3 véhicule(s) →" })).toBeTruthy();
  });
});
