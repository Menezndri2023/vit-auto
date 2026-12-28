import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";

// 28/12/2026 : les fenêtres du tableau de bord partenaire (promotions, mise en
// avant…) restaient en français pour un partenaire qui utilisait le site en arabe.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { oublierOutils(); try { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); } catch { /* idem */ } });

const VEHICULE = {
  _id: "v1", title: "Dacia Logan", marque: "Dacia", modele: "Logan", vehicleType: "SUV", status: "approved", type: "location",
  carburant: "Diesel", transmission: "Manuelle", pricePerDay: 300, prixDevise: "MAD", city: "Rabat", images: [], promotions: [],
};

const ouvrir = (lang) => {
  choisirLangue(lang);
  const u = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel", country: "MA" });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
  connecter(u);
  simulerApi({ user: u, routes: {
    "/api/vehicles/mine": { vehicles: [VEHICULE] },
    "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
  } });
  const base = lang === "fr" ? "" : `/${lang}`;
  return renderPage(<VendorDashboard />, { route: `${base}/vendor/dashboard?tab=annonces`, path: `${base}/vendor/dashboard` });
};
const ATTENTE = { timeout: 5000 };

describe("Fenêtres du tableau de bord partenaire", () => {
  it("en arabe : fenêtre des promotions traduite", async () => {
    const { container } = ouvrir("ar");
    fireEvent.click(await screen.findByText(/عرض ترويجي/, {}, ATTENTE));
    expect(await screen.findByText(/لا توجد قاعدة مضبوطة لهذه المركبة\./, {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).toMatch(/إضافة قاعدة/);
    expect(container.textContent).not.toMatch(/Aucune règle configurée|Ajouter une règle|Configurez autant de règles|Annuler/);
  });

  it("en arabe : fenêtre de mise en avant traduite", async () => {
    const { container } = ouvrir("ar");
    fireEvent.click(await screen.findByText(/تعزيز/, {}, ATTENTE));
    expect(await screen.findByText("تأكيد", {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).not.toMatch(/Choisissez un palier|Code promo|Confirmer|Annuler|7 jours|30 jours/);
  });

  it("en français : textes inchangés", async () => {
    const { container } = ouvrir("fr");
    fireEvent.click(await screen.findByText(/^Promo$/, {}, ATTENTE));
    expect(await screen.findByText("Aucune règle configurée pour ce véhicule.", {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).toMatch(/Configurez autant de règles que vous voulez/);
  });
});
