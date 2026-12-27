import { describe, it, expect, afterEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";

// 27/12/2026 : onglets Clients, Finances et Réservations du tableau de bord
// partenaire traduits ; et régression corrigée : sans ventilation par devise,
// les totaux du registre (reversements, commissions dues) s'affichaient à 0.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { oublierOutils(); try { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); } catch { /* idem */ } });

const ouvrir = (langue, tab, routes = {}) => {
  choisirLangue(langue);
  const u = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel", country: "MA" });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
  connecter(u);
  simulerApi({ user: u, routes: {
    "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
    "/api/vehicles/mine": { vehicles: [] },
    ...routes,
  } });
  const base = langue === "fr" ? "" : `/${langue}`;
  return renderPage(<VendorDashboard />, { route: `${base}/vendor/dashboard?tab=${tab}`, path: `${base}/vendor/dashboard` });
};
const ATTENTE = { timeout: 5000 };

describe("Tableau de bord partenaire — onglets Clients, Finances, Réservations", () => {
  it("clients en arabe", async () => {
    const { container } = ouvrir("ar", "clients");
    expect(await screen.findByText("لا يوجد عملاء حاليًا", {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).toMatch(/القبول التلقائي للعملاء الموثوقين/);
    expect(container.textContent).not.toMatch(/Clientèle|Auto-accepter|Aucun client|Désactivé/);
  });

  it("finances en arabe", async () => {
    const { container } = ouvrir("ar", "finances");
    expect(await screen.findByText("الإيرادات الإجمالية", {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).toMatch(/تصدير طلباتي \(CSV\)/);
    expect(container.textContent).toMatch(/الفواتير الشهرية \(0\)/);
    expect(container.textContent).not.toMatch(/Revenus bruts|Exporter mes commandes|Factures mensuelles|Aucune transaction|Mes contrats/);
  });

  it("finances : totaux du registre affichés sans ventilation par devise (régression)", async () => {
    ouvrir("fr", "finances", { "/api/commission-ledger/mine": {
      totals: { pending: 120, confirmed: 30, paid: 0 }, parDevise: { reversement: [], creance: [] }, creances: null, entries: [],
    } });
    const titre = await screen.findByText("En attente de virement", {}, ATTENTE);
    const valeur = within(titre.parentElement).getByText((_, el) => el?.tagName === "SPAN" && el !== titre && /\d/.test(el.textContent));
    // Ancien registre en USD : 150 USD convertis à l'affichage ; l'ancien code affichait 0.
    expect(Number(valeur.textContent.replace(/\D/g, ""))).toBeGreaterThan(0);
  });

  it("réservations personnelles en arabe", async () => {
    const { container } = ouvrir("ar", "reservations");
    expect(await screen.findByText("حجوزاتي الشخصية", {}, ATTENTE)).toBeTruthy();
    expect(container.textContent).not.toMatch(/Mes réservations personnelles|Actualiser|Réservations que vous avez/);
  });
});
