import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";

// 27/12/2026 : la fenêtre « Gérer » d'une commande (statuts, étapes du
// parcours, actions, décomposition financière) restait en français pour un
// partenaire qui utilisait le site en arabe. En français, rien ne change.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { oublierOutils(); try { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); } catch { /* idem */ } });

const COMMANDE = {
  _id: "64f000000000000000000001", reference: "VIT-LOC-2026-000123", type: "location", status: "confirmed",
  devise: "MAD", montantTotal: 1200, createdAt: "2026-12-20T10:00:00.000Z",
  vehicle: { _id: "64f0000000000000000000a1", title: "Dacia Logan", type: "location" },
  clientInfo: { firstName: "Samir", lastName: "Benali", kycStatus: "VERIFIE" },
  location: { startDate: "2026-12-28T09:00:00.000Z", endDate: "2026-12-30T09:00:00.000Z", days: 2, pickupMethod: "agence" },
};

const ouvrirFenetre = async (langue, bouton) => {
  choisirLangue(langue);
  const u = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel", country: "MA" });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
  connecter(u);
  simulerApi({ user: u, routes: {
    "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
    "/api/bookings/partner/stats": {},
    "/detail": {},
    "/api/bookings/partner": { bookings: [COMMANDE] },
    "/api/vehicles/mine": { vehicles: [] },
  } });
  const base = langue === "fr" ? "" : `/${langue}`;
  const vue = renderPage(<VendorDashboard />, { route: `${base}/vendor/dashboard?tab=commandes`, path: `${base}/vendor/dashboard` });
  fireEvent.click(await screen.findByRole("button", { name: bouton }, { timeout: 5000 }));
  return vue;
};

describe("Fenêtre « Gérer » d'une commande", () => {
  it("en arabe : parcours, actions et montants traduits", async () => {
    const { container } = await ouvrirFenetre("ar", /إدارة/);
    expect(await screen.findByText("التفصيل المالي")).toBeTruthy();
    const texte = container.textContent;
    expect(texte).toMatch(/تأجير · في الوكالة/);
    expect(texte).toMatch(/ما يجب فعله قبل تسليم المركبة/);
    expect(texte).toMatch(/المركبة جاهزة في الوكالة ←/);
    expect(texte).toMatch(/التحقق من الهوية: موثَّق/);
    expect(texte).not.toMatch(/Détails de la commande|Décomposition financière|À faire avant|Véhicule prêt|Location · À l'agence|Annuler la commande|Client & Identité|KYC Vérifié|Suivi de la commande/);
  });

  it("en français : textes inchangés", async () => {
    const { container } = await ouvrirFenetre("fr", /Gérer/);
    expect(await screen.findByText("Décomposition financière")).toBeTruthy();
    const texte = container.textContent;
    expect(texte).toMatch(/Location · À l'agence — Suivi de la commande/);
    expect(texte).toMatch(/Véhicule prêt à l'agence →/);
    expect(texte).toMatch(/Réservation confirmée — préparez le véhicule/);
    expect(texte).toMatch(/KYC Vérifié · 0\/100/);
    expect(texte).toMatch(/✕ Annuler la commande/);
  });
});
