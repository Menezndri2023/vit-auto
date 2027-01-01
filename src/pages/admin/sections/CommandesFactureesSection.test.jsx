import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CommandesFactureesSection } from "./CommandesFactureesSection.jsx";

vi.mock("../../../context/CurrencyContext", () => ({ useCurrency: () => ({ formatLiteral: (n, d) => `${n} ${d}` }) }));

// Commandes facturées au mois (01/01/2027) : l'administration voit ce qui
// partira sur la prochaine facture et annule, motif obligatoire.
const COMMANDE = { id: "l1", type: "abonnement", reference: "VA-ABO-2027-AAAA1111", libelle: "Abonnement Pro — 6 mois", montant: 995, devise: "MAD", le: "2027-01-01T10:00:00Z", partenaire: { firstName: "Amina", lastName: "B.", email: "amina@exemple.ma" } };

afterEach(() => vi.restoreAllMocks());

describe("Commandes du mois, à facturer", () => {
  it("liste la commande et n'annule qu'avec un motif", async () => {
    const appels = [];
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      appels.push({ url, opts });
      if (opts.method === "PATCH") return { ok: true, status: 200, json: async () => ({ message: "Commande annulée : elle ne sera pas facturée." }) };
      return { ok: true, status: 200, json: async () => ({ commandes: appels.some((a) => a.opts.method === "PATCH") ? [] : [COMMANDE] }) };
    });
    render(<CommandesFactureesSection headers={{ Authorization: "Bearer x" }} />);
    expect(await screen.findByText("Abonnement Pro — 6 mois")).toBeInTheDocument();
    expect(screen.getByText(/995 MAD/)).toBeInTheDocument();
    const bouton = screen.getByRole("button", { name: /Annuler la commande/ });
    expect(bouton).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Motif d'annulation de VA-ABO-2027-AAAA1111/), { target: { value: "Commande passée par erreur" } });
    expect(bouton).not.toBeDisabled();
    fireEvent.click(bouton);
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/ne sera pas facturée/));
    const patch = appels.find((a) => a.opts.method === "PATCH");
    expect(patch.url).toBe("/api/subscriptions/admin/commandes/l1/annuler");
    expect(JSON.parse(patch.opts.body)).toEqual({ motif: "Commande passée par erreur" });
    expect(await screen.findByText("Aucune commande à facturer.")).toBeInTheDocument();
  });
});
