import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import IEClientDashboard from "./IEClientDashboard";
import IEAssignedTransactions from "./IEAssignedTransactions";

// Transactions import-export de l'acheteur et dossiers confiés au transitaire,
// dans la langue de l'interface (28/12/2026).
const tx = (id, status, extra = {}) => ({
  _id: id, status, createdAt: "2026-12-01T00:00:00.000Z", destCountry: "MA",
  listing: { title: "Toyota Land Cruiser", make: "Toyota", model: "LC", year: 2021, sourceCountry: "AE", price: 450000, currency: "MAD" },
  partner: { firstName: "Rachid", lastName: "Amrani" }, client: { firstName: "Omar", lastName: "Benali" }, ...extra,
});
const client = [tx("6aa00000000000000000c001", "offer_sent"), tx("6aa00000000000000000c002", "in_transit")];
const assignes = [tx("6aa00000000000000000c003", "in_escrow", { documents: { inspectionDocs: { status: "en_attente" } } })];

const ouvrir = (Page, route, api, lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  const u = utilisateurTest("client");
  connecter(u);
  simulerApi({ user: u, routes: api });
  renderPage(<Page />, { route });
};

describe("Transactions import-export — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("acheteur en arabe : en-tête, alerte, filtres, statuts et compteur traduits", async () => {
    const erreurs = surveillerErreurs();
    ouvrir(IEClientDashboard, "/import-export/dashboard", { "/api/import-export/transactions/mine": { transactions: client, total: 2 } }, "ar");
    expect(await screen.findByText("تم استلام العرض", { exact: false }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("معاملات الاستيراد الخاصة بي")).toBeTruthy();
    expect(screen.getByText("1 إجراء مطلوب")).toBeTruthy();
    expect(screen.getByRole("button", { name: "العروض المستلمة" })).toBeTruthy();
    expect(screen.getByText("في الطريق", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("2 معاملات")).toBeTruthy();
    expect(screen.getByText("إجراء مطلوب")).toBeTruthy();
    expect(screen.queryByText(/Mes transactions|Offre reçue|Toutes/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("transitaire en arabe : titre, statut propre à la page, inspection et client traduits", async () => {
    ouvrir(IEAssignedTransactions, "/import-export/assigned", { "/api/import-export/transactions/assigned": { transactions: assignes, total: 1 } }, "ar");
    expect(await screen.findByText("الملفات المسندة إليّ", {}, { timeout: 4000 })).toBeTruthy();
    expect(await screen.findByText("تم تأكيد الدفع — للتحضير", { exact: false })).toBeTruthy();
    expect(screen.getByText("الفحص مطلوب")).toBeTruthy();
    expect(screen.getByText("Omar Benali (العميل)")).toBeTruthy();
    expect(screen.getByText("1 ملف")).toBeTruthy();
  });

  it("en français : textes identiques à ceux d'avant la traduction", async () => {
    ouvrir(IEClientDashboard, "/import-export/dashboard", { "/api/import-export/transactions/mine": { transactions: client, total: 2 } });
    expect(await screen.findByText("Offre reçue", { exact: false }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Mes transactions import")).toBeTruthy();
    expect(screen.getByText("1 action requise")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Offres reçues" })).toBeTruthy();
    expect(screen.getByText("2 transactions")).toBeTruthy();
    // Texte normalisé par Testing Library (espaces insécables → espace simple).
    expect(screen.getAllByText("450 000 MAD")).toHaveLength(2);
  });
});
