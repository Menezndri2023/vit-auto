/* global process */
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";
import { ongletsDuPartenaire, TOUS_LES_ONGLETS, ONGLETS_PAR_METIER } from "../constants/espacePartenaire";
import { ACTIVITIES } from "../constants/partnerTaxonomy";
import MaFormuleCompte from "../components/MaFormule/MaFormuleCompte.jsx";

// Lot B (2026-12-10) : un espace partenaire par métier. Un chauffeur voyait
// « Mes opportunités » (la vente) et « Mes entreprises » ; il voit désormais
// ses missions, ses profils chauffeur et ses disponibilités.

const ATTENTE = { timeout: 5000 };
beforeEach(() => oublierOutils());

describe("configuration des onglets par métier", () => {
  it("chaque métier de la taxonomie a ses onglets, tous connus du tableau de bord", () => {
    const rendus = new Set([...fs.readFileSync(path.join(process.cwd(), "src/pages/VendorDashboard.jsx"), "utf8")
      .matchAll(/activeTab === "([a-z_]+)" && /g)].map((m) => m[1]));
    expect(new Set(TOUS_LES_ONGLETS)).toEqual(rendus);
    for (const m of ACTIVITIES) {
      expect(ONGLETS_PAR_METIER[m], m).toBeDefined();
      for (const id of ONGLETS_PAR_METIER[m]) expect(TOUS_LES_ONGLETS, `${m}:${id}`).toContain(id);
    }
  });

  it("chauffeur seul : ni opportunités, ni entreprises ; libellés du métier", () => {
    const { visibles, libelles } = ongletsDuPartenaire({ partnerActivity: "chauffeur" });
    expect(visibles.has("opportunites")).toBe(false);
    expect(visibles.has("entreprises")).toBe(false);
    expect(libelles).toMatchObject({ commandes: "Missions", calendrier: "Disponibilités" });
  });

  it("plusieurs métiers : réunion des onglets, libellés génériques", () => {
    const { visibles, libelles } = ongletsDuPartenaire({ partnerActivity: "chauffeur", partnerActivities: ["vendeur"] });
    expect(visibles.has("opportunites")).toBe(true);
    expect(visibles.has("calendrier")).toBe(true);
    expect(libelles).toEqual({});
  });

  it("compte historique sans métier : tout reste visible", () => {
    expect(ongletsDuPartenaire({}).visibles).toEqual(new Set(TOUS_LES_ONGLETS));
  });
});

const ouvrir = (extra, route = "/vendor/dashboard") => {
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", ...extra });
  connecter(p);
  simulerApi({ user: p, routes: {
    "/api/vehicles/mine": { vehicles: [] },
    "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
  } });
  renderPage(<VendorDashboard />, { route, path: "/vendor/dashboard" });
};
const nav = async () => {
  await waitFor(() => expect(screen.getAllByRole("button", { name: /Finances/ }).length).toBeGreaterThan(0), ATTENTE);
  return screen.getAllByRole("button", { name: /Finances/ })[0].closest("nav");
};

describe("tableau de bord rendu selon le métier", () => {
  it("chauffeur : Missions, Mes profils chauffeur, Disponibilités ; pas d'opportunités", async () => {
    ouvrir({ partnerActivity: "chauffeur", activity: "chauffeur", sellerType: "particulier" });
    const n = within(await nav());
    expect(n.getByRole("button", { name: /Missions/ })).toBeInTheDocument();
    expect(n.getByRole("button", { name: /Mes profils chauffeur/ })).toBeInTheDocument();
    expect(n.getByRole("button", { name: /Disponibilités/ })).toBeInTheDocument();
    expect(n.queryByRole("button", { name: /opportunités|Demandes d'essai/ })).toBeNull();
  });

  it("vendeur : Demandes d'essai, Mes véhicules ; pas de calendrier", async () => {
    ouvrir({ partnerActivity: "vendeur", activity: "vendeur", sellerType: "professionnel" });
    const n = within(await nav());
    expect(n.getByRole("button", { name: /Demandes d'essai/ })).toBeInTheDocument();
    expect(n.getByRole("button", { name: /Mes véhicules/ })).toBeInTheDocument();
    expect(n.queryByRole("button", { name: /Calendrier/ })).toBeNull();
  });

  it("un lien vers un onglet hors métier l'ouvre quand même (notification)", async () => {
    ouvrir({ partnerActivity: "chauffeur", activity: "chauffeur", sellerType: "particulier" }, "/vendor/dashboard?tab=opportunites");
    const n = within(await nav());
    expect(n.getByRole("button", { name: /Mes opportunités/ })).toBeInTheDocument();
  });

  it("un onglet inconnu (ancien ?tab=leads) ouvre le tableau de bord", async () => {
    ouvrir({ partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel" }, "/vendor/dashboard?tab=leads");
    const n = within(await nav());
    await waitFor(() => expect(n.getByRole("button", { name: /Tableau de bord/ }).className).toMatch(/Active/i), ATTENTE);
  });
});

// Lot C (2026-12-10) : statut lisible et outils avancés selon le métier.
describe("statut du compte et Outils Pro", () => {
  it("un fondateur voit « Offre Partenaire Fondateur » et la date de fin de l'Espace Pro offert", async () => {
    const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel", isFounder: true });
    connecter(p);
    simulerApi({ user: p, routes: {
      "/api/vehicles/mine": { vehicles: [] },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
      "/api/subscriptions/outils": { plan: null, statut: "fondateur", fondateurJusquau: "2027-06-30T12:00:00.000Z", outils: { promotions: { ouvert: true, raison: "fondateur" } } },
    } });
    // « Ma formule » vit dans Mon compte (lot 3, 23/12/2026).
    renderPage(<MaFormuleCompte />, { route: "/profile?onglet=formule", path: "/profile" });
    await waitFor(() => expect(screen.getByText(/Espace Pro offert jusqu'au 30\/06\/2027/)).toBeInTheDocument(), ATTENTE);
    expect(screen.getAllByText("Offre Partenaire Fondateur").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /Passer à l'Espace Pro/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Mes outils Pro/ })).toBeInTheDocument();
  });

  // Carte « Ma formule » (lot C, 2026-12-11) : un gratuit en préavis voit ses
  // taux d'aujourd'hui ET ceux de la fin du préavis, seulement pour son métier.
  it("un loueur gratuit en préavis voit sa commission d'aujourd'hui et celle du 01/07/2027", async () => {
    const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel" });
    connecter(p);
    simulerApi({ user: p, routes: {
      "/api/vehicles/mine": { vehicles: [] },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
      "/api/subscriptions/outils": { plan: null, statut: "gratuit", outils: {} },
      "/api/subscriptions/me": { subscription: { plan: "free" }, includedBoosts: { total: 0, restants: 0 }, pricing: { plans: { business: { montant: 199, devise: "MAD" } } },
        commissions: { actuelle: { location: 0.1, chauffeur: 0.1, essai: 0.02 }, future: { location: 0.15, chauffeur: 0.15, essai: 0.03 }, aPartirDu: "2027-07-01T00:00:00.000Z" } },
    } });
    renderPage(<MaFormuleCompte />, { route: "/profile?onglet=formule", path: "/profile" });
    const carte = await waitFor(() => { const c = document.querySelector("[data-ma-formule=gratuit]"); expect(c).not.toBeNull(); return c; }, ATTENTE);
    await waitFor(() => expect(carte.textContent).toMatch(/À partir du 01\/07\/2027/), ATTENTE);
    expect(carte.textContent).toMatch(/Location\s*10 %/);
    expect(carte.textContent).toMatch(/Location\s*15 %/);
    expect(carte.textContent).not.toMatch(/Chauffeur/); // métier du partenaire seulement
    expect(carte.textContent).toMatch(/5 annonces/);
    // 199 DH ÷ 5 points d'écart (location) = 3 980 DH.
    expect(carte.textContent).toMatch(/Le Pro \(199 DH par mois\) se rembourse dès 3\s980 DH de locations par mois/);
    expect(screen.getByRole("link", { name: /Passer à l'Espace Pro/ })).toBeInTheDocument();
  });

  // « Ma formule » à un seul endroit, Mon compte (exploitant 31/12/2026) :
  // ni carte ni lien en double dans l'espace partenaire.
  it("Mon espace n'affiche ni la carte « Ma formule » ni de lien en double", async () => {
    const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur", activity: "loueur", sellerType: "professionnel" });
    connecter(p);
    simulerApi({ user: p, routes: {
      "/api/vehicles/mine": { vehicles: [] },
      "/api/bookings/partner/analytics": { monthlyRevenue: [], occupancy: [], topVehicles: [], topClients: [] },
      "/api/subscriptions/me": { subscription: { plan: "free" }, includedBoosts: { total: 0, restants: 0 }, commissions: { actuelle: { location: 0.15 } } },
    } });
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard", path: "/vendor/dashboard" });
    await screen.findByRole("link", { name: /Outils Pro/ }, ATTENTE);
    expect(screen.queryByRole("link", { name: /Ma formule/ })).toBeNull();
    expect(document.querySelector("[data-ma-formule]")).toBeNull();
  });

  it("outils avancés : un chauffeur n'a ni devis ni prospects ; un loueur a tout", async () => {
    const { outilsAvancesDuPartenaire } = await import("../constants/espacePartenaire");
    const chauffeur = outilsAvancesDuPartenaire({ partnerActivity: "chauffeur" }).map((o) => o.section);
    expect(chauffeur).toEqual(expect.arrayContaining(["showroom", "analytics", "performance"]));
    expect(chauffeur).not.toContain("quotes");
    expect(chauffeur).not.toContain("leads");
    expect(outilsAvancesDuPartenaire({ partnerActivity: "loueur" })).toHaveLength(7);
  });
});
