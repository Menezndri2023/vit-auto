import { describe, it, expect, vi } from "vitest";

// Remboursement d'une pièce annulée par le client (règle commune, 2026-12-13).
// L'état de règlement est simulé : seul le calcul de la règle est testé ici.
vi.mock("../services/payment/reglement.js", () => ({
  etatReglement: async (b) => ({ regle: b._regle, totalDu: b.montantTotal, encaisse: b._regle }),
}));
const { calculerRemboursement, casAnnulation } = await import("../services/payment/annulation.js");
const { POLITIQUE_COMMUNE_PIECE } = await import("../services/payment/modalites.js");

const pol = JSON.parse(JSON.stringify(POLITIQUE_COMMUNE_PIECE));
const commande = (extra = {}) => ({
  type: "piece", devise: "MAD", montantTotal: 1000, _regle: 500,
  piece: { saleMode: "import" },
  modalitesPaiement: { mode: "acompte", acomptePct: 50, acompteMontant: 500, politiqueAnnulation: pol },
  ...extra,
});

describe("Annulation d'une pièce — règle commune", () => {
  it("avant toute commande au fournisseur : remboursement intégral", async () => {
    const p = await calculerRemboursement({ booking: commande(), cas: "client", statutAvant: "confirmed" });
    expect(p).toMatchObject({ montant: 500, pct: 100, aDecider: false });
  });

  it("pièce importée déjà commandée chez le fournisseur : l'acompte reste au vendeur", async () => {
    const p = await calculerRemboursement({ booking: commande({ _regle: 600 }), cas: "client", statutAvant: "preparing" });
    expect(p.montant).toBe(100);
    expect(p.explication).toMatch(/l'acompte reste au vendeur/);
  });

  it("pièce en stock en préparation : remboursement intégral", async () => {
    const p = await calculerRemboursement({ booking: commande({ piece: { saleMode: "direct" } }), cas: "client", statutAvant: "preparing" });
    expect(p.montant).toBe(500);
  });

  it("expédiée : prestation commencée, aucun remboursement par l'annulation", async () => {
    const b = commande();
    expect(casAnnulation({ booking: b, par: "client", statutAvant: "in_progress" })).toBe("prestation_commencee");
    expect(casAnnulation({ booking: b, par: "client", statutAvant: "preparing" })).toBe("client");
    expect((await calculerRemboursement({ booking: b, cas: "prestation_commencee" })).montant).toBe(0);
  });

  it("annulation par le vendeur : remboursement intégral, acompte compris", async () => {
    const p = await calculerRemboursement({ booking: commande(), cas: "partenaire", statutAvant: "preparing" });
    expect(p.montant).toBe(500);
  });

  it("modèle de l'admin sans règle d'expédition : décision de l'équipe", async () => {
    const autre = { code: "souple", libelle: "Souple", client: [{ heuresAvantDebutMin: 24, remboursementPct: 100 }] };
    const b = commande({ modalitesPaiement: { mode: "integral", politiqueAnnulation: autre } });
    expect((await calculerRemboursement({ booking: b, cas: "client", statutAvant: "confirmed" })).aDecider).toBe(true);
  });
});
