import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import ImporterDashboard, { ListingForm } from "./ImporterDashboard";

// Tableau de bord exportateur traduit (28/12/2026) : formulaire d'annonce,
// messages de contrôle, menus, statuts et compteurs suivent la langue
// choisie ; les valeurs enregistrées restent inchangées.
const p = utilisateurTest("partenaire");
const ROUTES = {
  "/api/import-export/importer-profile": { profile: { status: "verified", companyName: "Atlas Export" } },
  "/api/import-export/listings/mine": { listings: [{ _id: "l1", title: "Land Cruiser V8", make: "Toyota", model: "Land Cruiser", year: 2022, condition: "occasion", status: "approved", price: 31000, currency: "MAD", views: 4, inquiries: 1, createdAt: "2026-12-20T10:00:00Z" }] },
};

function monter(lang, ui) {
  localStorage.setItem("vit_lang", lang);
  connecter(p);
  simulerApi({ user: p, routes: ROUTES });
  renderPage(ui);
}

afterEach(() => localStorage.clear());

describe("Tableau de bord exportateur — langues", () => {
  it("en arabe : formulaire en étapes et message de contrôle traduits", async () => {
    monter("ar", <ListingForm token="t" onClose={() => {}} onSaved={() => {}} />);
    expect(await screen.findByText("إعلان استيراد/تصدير جديد")).toBeTruthy();
    expect(screen.getByText(/المركبة/, { selector: "p" })).toBeTruthy();
    expect(screen.getByText("عنوان الإعلان *")).toBeTruthy();
    expect(screen.getByText("العلامة *")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "التالي ←" }));
    expect(screen.getByText("أدخل عنوان الإعلان.")).toBeTruthy();
    expect(screen.queryByText(/Étape 1 sur 4|Indiquez le titre|Titre de l'annonce/)).toBeNull();
  });

  it("en arabe : menus, statut et annonces traduits", async () => {
    monter("ar", <ImporterDashboard />);
    expect(await screen.findByText("إعلاناتي")).toBeTruthy();
    fireEvent.click(screen.getByText("إعلاناتي"));
    expect(await screen.findByText("إعلانات الاستيراد/التصدير الخاصة بي")).toBeTruthy();
    expect(screen.getAllByText(/منشورة/).length).toBeGreaterThan(0);
    expect(screen.getByText("4 مشاهدة")).toBeTruthy();
    expect(screen.queryByText(/Mes annonces|Publiée|vues/)).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    monter("fr", <ImporterDashboard />);
    expect(await screen.findByText("Mes annonces")).toBeTruthy();
    fireEvent.click(screen.getByText("Mes annonces"));
    expect(await screen.findByText("Mes annonces Import/Export")).toBeTruthy();
    expect(screen.getByText("4 vues")).toBeTruthy();
    expect(screen.getByText("1 demandes")).toBeTruthy();
  });
});
