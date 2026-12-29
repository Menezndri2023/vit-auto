import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../../test/renderPage";

import AdminSalesLeads from "./AdminSalesLeads";

// Onglet d'administration « Leads vente » dans la langue de l'interface (29/12/2026).
const ID = "6aa00000000000000000d001";
const lead = {
  _id: ID, reference: "VL-2026-0042", status: "SALE_PENDING", requestType: "test_drive", createdAt: "2026-12-01T10:00:00.000Z",
  client: { firstName: "Omar", lastName: "Benali", city: "Casablanca", phone: "+212600000000", userId: "u1" },
  partner: { firstName: "Rachid", lastName: "Amrani", email: "p@example.test" },
  listingSnapshot: { title: "Dacia Duster", price: 180000, currency: "MAD", ville: "Rabat" },
  qualification: { level: 2 }, requested: { date: "2026-12-05T00:00:00.000Z", slot: "morning" },
  sla: { responseTimeMs: 90 * 60000 },
  sale: { finalPrice: 175000, currency: "MAD", soldAt: "2026-12-10T00:00:00.000Z" },
  commission: { rate: 0.02, amount: 3500, devise: "MAD", dueWithinAttribution: true },
  attribution: { windowDays: 90, expiresAt: "2027-03-01T00:00:00.000Z" },
  history: [{ timestamp: "2026-12-01T10:00:00.000Z", actorType: "client", action: "created" }, { timestamp: "2026-12-10T10:00:00.000Z", actorType: "partner", action: "status_changed", from: "NEGOTIATION", to: "SALE_PENDING" }],
};
const funnel = {
  funnel: [{ key: "leads", label: "Leads", count: 3 }, { key: "sales", label: "Ventes", count: 1 }],
  stats: { conversionRate: 33, avgResponseMs: 90 * 60000, parDevise: [] }, pendingQualification: 1, pendingSales: 1,
};

const ouvrir = (lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  const u = utilisateurTest("admin");
  connecter(u);
  simulerApi({ user: u, routes: { "/api/sales-leads/admin/funnel": funnel, "/api/sales-leads/admin?": { leads: [lead] }, [`/api/sales-leads/${ID}`]: { lead } } });
  renderPage(<AdminSalesLeads />, { route: `/admin?lead=${ID}`, path: "/admin" });
};

describe("Leads vente (administration) — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : en-tête, entonnoir, indicateurs, tableau, fiche et actions traduits", async () => {
    const erreurs = surveillerErreurs();
    ouvrir("ar");
    expect(await screen.findByText("بيع صرّح به الشريك", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("طلبات التجربة (البيع)")).toBeTruthy();
    expect(await screen.findByText("في انتظار التأهيل", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("المبيعات")).toBeTruthy();
    expect(screen.getAllByText("1 س 30").length).toBeGreaterThan(0);
    expect(await screen.findByRole("columnheader", { name: "المركبة" }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByRole("button", { name: "تأكيد البيع" })).toBeTruthy();
    expect(screen.getByText("السجل الكامل")).toBeTruthy();
    expect(screen.getByText(/تجربة · المستوى 2 — مهم/)).toBeTruthy();
    expect(screen.getByText(/العمولة 2 % = /)).toBeTruthy();
    expect(screen.queryByText(/Demandes d'essai|Historique complet|Confirmer la vente|Ventes à confirmer|Niv\. 2/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("en français : textes identiques à ceux d'avant la traduction", async () => {
    ouvrir();
    expect(await screen.findByText("Vente déclarée par le partenaire", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Demandes d'essai (vente)")).toBeTruthy();
    expect(await screen.findByText("Ventes à confirmer", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Ventes")).toBeTruthy();
    expect(screen.getAllByText("1 h 30").length).toBeGreaterThan(0);
    expect(await screen.findByRole("columnheader", { name: "Véhicule" }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirmer la vente" })).toBeTruthy();
    expect(screen.getByText("Historique complet")).toBeTruthy();
    expect(screen.getByText(/VL-2026-0042 · Essai · Niv\. 2 — important/)).toBeTruthy();
    expect(screen.getByText(/Commission 2 % = .* · dans la fenêtre d'attribution/)).toBeTruthy();
    expect(screen.getByText(/90 jours · expire le /)).toBeTruthy();
  });
});
