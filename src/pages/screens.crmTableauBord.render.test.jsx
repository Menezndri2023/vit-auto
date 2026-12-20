import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import CrmTableauBord from "./admin/sections/CrmTableauBord.jsx";

// CRM — tableau de bord commercial (lot 1, 20/12/2026).
const ligne = (cle, total, contactes, interesses, inscrits) => ({
  cle, total, avecEmail: Math.round(total / 3), contactes, interesses, inscrits, abandonnes: 0,
  tauxReponse: contactes ? Math.round((interesses / contactes) * 1000) / 10 : 0,
  tauxConversion: contactes ? Math.round((inscrits / contactes) * 1000) / 10 : 0,
});
const DONNEES = {
  filtre: { metier: "", ville: "" },
  entonnoir: [
    { cle: "prospects", libelle: "Prospects", nombre: 370, taux: 100 },
    { cle: "contactes", libelle: "Contactés", nombre: 20, taux: 5.4 },
    { cle: "interesses", libelle: "Ont répondu (intéressés)", nombre: 2, taux: 10 },
    { cle: "inscrits", libelle: "Inscrits", nombre: 1, taux: 50 },
    { cle: "actifs", libelle: "Actifs", nombre: 0, taux: 0 },
  ],
  abandonnes: 1, tauxReponse: 10, tauxConversion: 5,
  parMetier: [ligne("Location de voitures", 364, 20, 2, 1), ligne("Vente de véhicules", 4, 0, 0, 0)],
  parVille: [ligne("Marrakech", 120, 12, 1, 1), ligne("Casablanca", 110, 8, 1, 0)],
  villesTotal: 2,
  activite: { aRelancerAujourdhui: 3, echanges7j: 5, echanges30j: 9, sansEmailNiContact: 250 },
  campagne: { envoyes: 20, presentations: 20, relances: 0, remis: 18, ouverts: 6, rejetes: 1, desinscrits: 0, tauxOuverture: 33.3 },
};

describe("Admin — CRM, tableau de bord commercial", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("entonnoir, indicateurs, campagne, tableaux par métier et ville ; les filtres relancent le calcul", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/api/partner-crm/admin/tableau-bord": DONNEES } });
    renderPage(<CrmTableauBord headers={{}} />);
    const entonnoir = await screen.findByRole("list", { name: "Entonnoir de prospection" });
    const etapes = within(entonnoir).getAllByRole("listitem").map((li) => li.textContent);
    expect(etapes).toEqual(["Prospects370", "Contactés20 · 5,4 %", "Ont répondu (intéressés)2 · 10 %", "Inscrits1 · 50 %", "Actifs0 · 0 %"]);
    expect(screen.getByText("À relancer aujourd'hui").nextSibling.textContent).toBe("3");
    expect(screen.getByText("Ouverts").parentElement.textContent).toBe("Ouverts633,3 % des remis");

    const metiers = screen.getByRole("table", { name: "Résultats par métier" });
    const loueurs = within(metiers).getByRole("row", { name: /Location de voitures/ });
    expect([...loueurs.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["364", "121", "20", "2", "1", "0", "10 %", "5 %"]);
    // Aucun contact : pas de taux inventé.
    const vente = within(metiers).getByRole("row", { name: /Vente de véhicules/ });
    expect(vente.querySelectorAll("td")[6].textContent).toBe("—");

    fireEvent.change(screen.getByLabelText("Métier"), { target: { value: "Location de voitures" } });
    fireEvent.change(screen.getByLabelText("Ville"), { target: { value: "Marrakech" } });
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/api/partner-crm/admin/tableau-bord?metier=Location+de+voitures&ville=Marrakech"))).toBe(true));
    // Les listes de filtres restent complètes une fois filtré.
    expect(screen.getByLabelText("Ville").querySelectorAll("option")).toHaveLength(3);
  });

  it("API indisponible : message et « Réessayer », pas d'écran muet", async () => {
    simulerApi();
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    renderPage(<CrmTableauBord headers={{}} />);
    const alerte = await screen.findByRole("alert");
    expect(alerte.textContent).toMatch(/indisponible \(500\)/);
    expect(within(alerte).getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });
});
