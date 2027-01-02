import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import TableauFinanceSection from "./TableauFinanceSection.jsx";

vi.mock("../../../context/CurrencyContext", () => ({ useCurrency: () => ({ formatLiteral: (n, d) => `${n} ${d}` }) }));
const telechargements = vi.hoisted(() => []);
vi.mock("../../../utils/downloadAuthFile", () => ({
  downloadAuthFile: async (url, nom, token) => { telechargements.push({ url, nom, token }); return { ok: true }; },
}));

// Tableau de bord financier (lot F4, 02/01/2027) : une carte par devise, jamais
// de total toutes devises ; débiteurs avec relevé PDF.
const mois = Array.from({ length: 12 }, (_, i) => ({ mois: `2026-${String(i + 1).padStart(2, "0")}`, facture: i * 10, encaisse: i * 5 }));
const carte = (devise, extra = {}) => ({
  devise,
  aFacturer: { commissions: 100, abonnements: 199, misesEnAvant: 49, total: 348, lignes: 3 },
  resteDu: { total: 401, enRetard: 100, factures: 3, facturesEnRetard: 1 },
  enVerification: { montant: 300, nombre: 1 },
  moisCourant: { facture: 450, encaisse: 90 },
  periode: { facture: 660, encaisse: 330, encaisseParNature: { factures: 50, abonnements: 0, misesEnAvant: 40, accompagnementImport: 0 } },
  mois, ...extra,
});
const TABLEAU = {
  mois: mois.map((m) => m.mois), formulesSuspendues: 2, exclus: { comptesTest: 4 },
  devises: [carte("MAD"), carte("EUR", { resteDu: { total: 30, enRetard: 0, factures: 1, facturesEnRetard: 0 } })],
  debiteurs: [{ partenaire: { _id: "p1", nom: "Loueur Casa", email: "casa@exemple.ma" }, devise: "MAD", reste: 401, enRetard: 100, factures: 3, joursDeRetard: 19 }],
};

afterEach(() => { vi.restoreAllMocks(); telechargements.length = 0; });

describe("Tableau de bord financier", () => {
  it("une carte par devise avec à facturer, facturé, encaissé, reste dû, retard et vérification", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => TABLEAU }));
    const { container } = render(<TableauFinanceSection headers={{ Authorization: "Bearer jeton" }} />);
    await screen.findByText("Compte en MAD");
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/reglements/admin/tableau", { headers: { Authorization: "Bearer jeton" } });
    const mad = container.querySelector('[data-devise="MAD"]');
    expect(mad.textContent).toMatch(/À facturer348 MAD/);
    expect(mad.textContent).toMatch(/commissions 100 MAD · formules 199 MAD · mises en avant 49 MAD/);
    expect(mad.textContent).toMatch(/Facturé ce mois450 MAD/);
    expect(mad.textContent).toMatch(/Encaissé ce mois90 MAD/);
    expect(mad.textContent).toMatch(/Reste dû401 MAD/);
    expect(mad.textContent).toMatch(/Dont en retard100 MAD/);
    expect(mad.textContent).toMatch(/1 virement déclaré, à rapprocher/);
    expect(mad.querySelectorAll('[role="img"] > div')).toHaveLength(12);
    expect(container.querySelector('[data-devise="EUR"]').textContent).toMatch(/aucune facture échue/);
    // Jamais de total toutes devises confondues.
    expect(container.textContent).not.toMatch(/toutes devises/i);
    expect(screen.getByRole("status").textContent).toMatch(/2 formules suspendues pour facture impayée/);
  });

  it("débiteurs : retard en jours et relevé de compte PDF du partenaire", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => TABLEAU }));
    render(<TableauFinanceSection headers={{ Authorization: "Bearer jeton" }} />);
    expect(await screen.findByText("Loueur Casa")).toBeInTheDocument();
    expect(screen.getByText("100 MAD · 19 j")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Relevé de compte de Loueur Casa (PDF)" }));
    await waitFor(() => expect(telechargements).toHaveLength(1));
    expect(telechargements[0]).toEqual({ url: "/api/reglements/admin/releve/p1/pdf", nom: "releve-loueur-casa.pdf", token: "jeton" });
  });

  it("vide : message clair ; erreur serveur : affichée", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ...TABLEAU, devises: [], debiteurs: [], formulesSuspendues: 0 }) }));
    const { unmount } = render(<TableauFinanceSection headers={{}} />);
    expect(await screen.findByText(/Aucune somme facturée/)).toBeInTheDocument();
    expect(screen.getByText("Aucune facture ouverte.")).toBeInTheDocument();
    unmount();
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({ message: "Accès réservé au poste Finance." }) }));
    render(<TableauFinanceSection headers={{}} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Accès réservé au poste Finance/);
  });
});
