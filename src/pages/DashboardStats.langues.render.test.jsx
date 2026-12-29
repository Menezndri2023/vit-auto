import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import DashboardStats from "./DashboardStats";

// Page des statistiques dans la langue de l'interface, montants dans la devise
// de chaque réservation, sans conversion (29/12/2026).
const ilYa = (j) => new Date(Date.now() - j * 86_400_000).toISOString();
const resa = (id, status, montantTotal, extra = {}) => ({
  _id: id, status, montantTotal, devise: "MAD", createdAt: ilYa(2),
  vehicle: { _id: "6aa00000000000000000f0v1", title: "Dacia Duster" }, ...extra,
});
const bookings = [
  resa("6aa00000000000000000f001", "completed", 3000),
  resa("6aa00000000000000000f002", "completed", 5000),
  resa("6aa00000000000000000f003", "cancelled", 1000),
];

const ouvrir = (lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  const u = utilisateurTest("admin");
  connecter(u);
  localStorage.setItem("vit-auto-user", JSON.stringify(u));
  simulerApi({ user: u, routes: { "/api/bookings/mine": { bookings } } });
  renderPage(<DashboardStats />, { route: "/stats" });
};

describe("Statistiques — langues et devise", () => {
  afterEach(() => { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); });

  it("en arabe : en-tête, indicateurs, graphiques et liens traduits", async () => {
    const erreurs = surveillerErreurs();
    ouvrir("ar");
    expect(await screen.findByText("الإحصائيات العامة", {}, { timeout: 4000 })).toBeTruthy();
    expect(await screen.findByText("2 منتهية", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByRole("button", { name: "30 يومًا" })).toBeTruthy();
    expect(screen.getByText("الإيرادات الشهرية")).toBeTruthy();
    expect(screen.getAllByText("منتهية").length).toBeGreaterThan(0);
    expect(screen.getByText("3 حجوزات")).toBeTruthy();
    expect(screen.getByText("عرض الكتالوج")).toBeTruthy();
    expect(screen.queryByText(/Statistiques globales|Revenus mensuels|terminées|Voir le catalogue/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("en français : textes identiques, revenus et panier moyen dans la devise des réservations", async () => {
    ouvrir();
    expect(await screen.findByText("Statistiques globales", {}, { timeout: 4000 })).toBeTruthy();
    expect(await screen.findByText("2 terminées", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Vue d'ensemble de la plateforme VIT AUTO.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "30 jours" })).toBeTruthy();
    expect(screen.getByText("Revenus sur la période")).toBeTruthy();
    // 3 000 + 5 000 DH terminées : 8 000 DH, panier moyen 4 000 DH (avant : lus
    // comme des dollars et convertis).
    const revenus = screen.getByText("Revenus sur la période").previousSibling.textContent;
    expect(revenus.replace(/\s/g, " ")).toMatch(/^8[ .]000([,.]00)? (DH|MAD)$/);
    expect(screen.getByText(/^Panier moyen :/).textContent.replace(/\s/g, " ")).toMatch(/4[ .]000([,.]00)? (DH|MAD)/);
    expect(screen.getByText("3 réservations")).toBeTruthy();
    expect(screen.getByText("Annulations :", { exact: false })).toBeTruthy();
    expect(screen.getByText("Voir le catalogue")).toBeTruthy();
  });
});
