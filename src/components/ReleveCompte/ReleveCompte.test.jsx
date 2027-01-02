import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ReleveCompte from "./ReleveCompte.jsx";
import { I18nProvider } from "../../context/I18nContext";

const telechargements = vi.hoisted(() => []);
vi.mock("../../utils/downloadAuthFile", () => ({
  downloadAuthFile: async (url, nom, token) => { telechargements.push({ url, nom, token }); return { ok: true }; },
}));

// Relevé de compte du partenaire (lot F4, 02/01/2027).
const RELEVE = {
  depuis: "2026-02-01T00:00:00.000Z", jusqua: "2027-01-02T23:59:59.999Z",
  devises: [
    { devise: "MAD", soldeOuverture: 0, totalDebit: 420, totalCredit: 200, soldeCloture: 220, lignes: [
      { date: "2026-11-05T12:00:00Z", nature: "facture", reference: "FACT-2026-0001", mois: 10, annee: 2026, entite: null, debit: 300, credit: 0, solde: 300 },
      { date: "2026-11-20T12:00:00Z", nature: "reglement", reference: "FACT-2026-0001", referenceBancaire: "VIR-881", debit: 0, credit: 200, solde: 100 },
      { date: "2026-12-05T12:00:00Z", nature: "facture", reference: "FACT-2026-0002", mois: 11, annee: 2026, entite: "Agence Centre", debit: 120, credit: 0, solde: 220 },
    ] },
    { devise: "EUR", soldeOuverture: 0, totalDebit: 25, totalCredit: 25, soldeCloture: 0, lignes: [] },
  ],
};

afterEach(() => { vi.restoreAllMocks(); telechargements.length = 0; });
const ouvrir = () => render(<I18nProvider><ReleveCompte token="jeton" /></I18nProvider>);

describe("Relevé de compte du partenaire", () => {
  it("mouvements dans l'ordre avec solde courant, un compte par devise, solde dû", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => RELEVE }));
    const { container } = ouvrir();
    await screen.findByText("Compte en DH");
    expect(globalThis.fetch.mock.calls[0][0]).toMatch(/^\/api\/reglements\/releve\?depuis=\d{4}-\d{2}-01&jusqua=\d{4}-\d{2}-\d{2}$/);
    const mad = container.querySelector('[data-compte="MAD"]');
    const lignes = [...mad.querySelectorAll("tbody tr")].map((tr) => tr.textContent);
    expect(lignes[0]).toMatch(/Solde d'ouverture/);
    expect(lignes[1]).toMatch(/Facture octobre 2026/);
    expect(lignes[1]).toMatch(/300 DH/);
    expect(lignes[2]).toMatch(/Règlement reçu — réf\. VIR-881/);
    expect(lignes[2]).toMatch(/100 DH$/);
    expect(lignes[3]).toMatch(/Facture novembre 2026 — Agence Centre/);
    expect(lignes[4]).toMatch(/Totaux de la période/);
    expect(mad.textContent).toMatch(/Solde dû à VIT AUTO220 DH/);
    expect(container.querySelector('[data-compte="EUR"]').textContent).toMatch(/Compte soldé/);
    expect(screen.getByText(/aucun montant n'est converti/)).toBeInTheDocument();
  });

  it("nouvelle période sur « Afficher » ; PDF de la même période", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...RELEVE, devises: [] }) }));
    ouvrir();
    expect(await screen.findByText(/Aucune facture ni aucun règlement/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Du"), { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getByLabelText("Au"), { target: { value: "2026-06-30" } });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Afficher" }));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    expect(globalThis.fetch.mock.calls[1][0]).toBe("/api/reglements/releve?depuis=2026-06-01&jusqua=2026-06-30");
    fireEvent.click(screen.getByRole("button", { name: /Télécharger le PDF/ }));
    await waitFor(() => expect(telechargements).toHaveLength(1));
    expect(telechargements[0]).toEqual({ url: "/api/reglements/releve/pdf?depuis=2026-06-01&jusqua=2026-06-30", nom: "releve-vit-auto-2026-06-30.pdf", token: "jeton" });
  });

  it("réponse sans comptes : message vide, aucun plantage", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    ouvrir();
    expect(await screen.findByText(/Aucune facture ni aucun règlement/)).toBeInTheDocument();
  });

  it("erreur serveur affichée", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ message: "Erreur serveur." }) }));
    ouvrir();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Relevé indisponible : Erreur serveur\./);
  });
});
