import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import { oublierOutils } from "../../hooks/useOutils";
import VendorDashboard from "../../pages/VendorDashboard";
import VitrinePartage from "../VitrinePartage/VitrinePartage";
import MaFormuleCompte from "../MaFormule/MaFormuleCompte.jsx";

// Découpage des formules (exploitant 31/12/2026) : ce qui passe au Pro se
// présente comme tel — ce que l'outil contient et ce qui l'ouvre —, et
// « Ma formule » ne reste plus jamais sur « Chargement… ».
const ATTENTE = { timeout: 5000 };
const FERME = { ouvert: false, raison: "plan_insuffisant", planRequis: "business" };

// Réponse non-200 pour une adresse, le reste servi par simulerApi.
function repondre(motif, status, corps) {
  const base = globalThis.fetch;
  globalThis.fetch = vi.fn((input, opts) => {
    const url = typeof input === "string" ? input : input?.url || "";
    if (url.includes(motif)) return Promise.resolve({ ok: false, status, json: async () => corps, text: async () => JSON.stringify(corps) });
    return base(input, opts);
  });
}

describe("Découpage des formules — écrans", () => {
  beforeEach(() => { localStorage.clear(); oublierOutils(); });

  it("onglet Clients d'un partenaire gratuit : panneau « Inclus dans le Pro », pas de fichier clients", async () => {
    const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel" });
    connecter(p);
    simulerApi({ user: p, routes: {
      "/api/subscriptions/outils": { plan: "free", statut: "plan", outils: { fichierClients: FERME } },
      "/api/vehicles/mine": { vehicles: [] },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
    } });
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard", path: "/vendor/dashboard" });
    fireEvent.click(await screen.findByRole("button", { name: /Clients/ }, ATTENTE));
    expect(await screen.findByRole("heading", { name: "Fichier clients" }, ATTENTE)).toBeInTheDocument();
    expect(screen.getByText("Inclus dans le Pro")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Découvrir le Pro" }).getAttribute("href")).toBe("/plans");
    expect(screen.getByText(/Vos données sont conservées/)).toBeInTheDocument();
    expect(screen.queryByText("Faire noter mes clients")).toBeNull();
  });

  it("vitrine d'un partenaire gratuit : verrou explicite, sans lien à copier", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    simulerApi({ user: p });
    repondre("/api/partenaires/ma-vitrine", 403, { code: "PLAN_REQUIS", feature: "lienCourtVitrine", planRequis: "business", message: "…" });
    renderPage(<VitrinePartage />);
    expect(await screen.findByText(/sont inclus dans le Pro/, {}, ATTENTE)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Découvrir le Pro" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Copier/ })).toBeNull();
  });

  it("Ma formule : un échec se dit, et « Réessayer » recharge la carte", async () => {
    const p = utilisateurTest("partenaire", { partnerActivity: "loueur" });
    connecter(p);
    simulerApi({ user: p, routes: {
      "/api/subscriptions/outils": { plan: "free", statut: "plan", outils: {} },
      "/api/subscriptions/me": { subscription: { plan: "free" }, includedBoosts: { total: 0, restants: 0 }, commissions: { actuelle: { location: 0.15 } } },
    } });
    const reussite = globalThis.fetch;
    repondre("/api/subscriptions/me", 500, { message: "panne" });
    renderPage(<MaFormuleCompte />, { route: "/profile?onglet=formule", path: "/profile" });
    expect(await screen.findByText(/n'a pas pu être chargée/, {}, ATTENTE)).toBeInTheDocument();
    globalThis.fetch = reussite;
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { name: "Ma formule" }, ATTENTE)).toBeInTheDocument();
  });
});
