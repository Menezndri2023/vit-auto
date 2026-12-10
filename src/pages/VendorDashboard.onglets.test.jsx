/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import VendorDashboard from "./VendorDashboard";
import { ongletsDuPartenaire, TOUS_LES_ONGLETS, ONGLETS_PAR_METIER } from "../constants/espacePartenaire";
import { ACTIVITIES } from "../constants/partnerTaxonomy";

// Lot B (2026-12-10) : un espace partenaire par métier. Un chauffeur voyait
// « Mes opportunités » (la vente) et « Mes entreprises » ; il voit désormais
// ses missions, ses profils chauffeur et ses disponibilités.

const ATTENTE = { timeout: 5000 };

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
    await waitFor(() => expect(n.getByRole("button", { name: /Dashboard/ }).className).toMatch(/Active/i), ATTENTE);
  });
});
