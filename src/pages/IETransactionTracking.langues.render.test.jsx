import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import IETransactionTracking from "./IETransactionTracking";

// Suivi Import/Export traduit (28/12/2026) : étapes, panneau d'action,
// récapitulatif financier, interlocuteur et historique suivent la langue ;
// l'historique affiche le nom de l'étape au lieu du code technique.
const client = utilisateurTest("client");
const TX = {
  _id: "tx1", status: "payment_pending", client: { _id: client._id }, partner: { _id: "p1", firstName: "Karim", lastName: "Alaoui" },
  listing: { title: "Toyota Hilux 2021", make: "Toyota", model: "Hilux", year: 2021, sourceCountry: "Émirats Arabes Unis" },
  finalOffer: { vehiclePrice: 21500, exportFees: 500, shippingCost: 2000, totalAmount: 24000, currency: "EUR" },
  statusHistory: [{ status: "reserved", changedAt: "2026-12-20T10:00:00Z" }], documents: {}, reglementDirect: { etat: "none" },
  createdAt: "2026-12-20T10:00:00Z",
};
const ROUTES = {
  "/api/pricing/config": { sequestreIeActif: false },
  "/api/import-export/transactions/tx1/conditions": { courante: null, acceptations: {}, accepteeParLesDeux: false, versions: [] },
  "/api/import-export/transactions/tx1/litiges": { litiges: [] },
  "/api/import-export/transactions/tx1": { transaction: TX },
};

function monter(lang) {
  localStorage.setItem("vit_lang", lang);
  connecter(client);
  simulerApi({ user: client, routes: ROUTES });
  renderPage(<IETransactionTracking />, { route: "/import-export/transaction/tx1", path: "/import-export/transaction/:id" });
}

afterEach(() => localStorage.clear());

describe("Suivi Import/Export — langues", () => {
  it("en arabe : étapes, règlement direct, récapitulatif et historique traduits", async () => {
    monter("ar");
    expect(await screen.findByText("الدفع المباشر مع المصدّر")).toBeTruthy();
    expect(screen.getAllByText(/الدفع المطلوب/).length).toBeGreaterThan(0);
    expect(screen.getByText("الملخص المالي")).toBeTruthy();
    expect(screen.getByText("محاورك")).toBeTruthy();
    fireEvent.click(screen.getByText(/السجل \(1\)/));
    expect(screen.getAllByText("الحجز").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Règlement direct avec|Récapitulatif financier|Votre interlocuteur|reserved/)).toBeNull();
  });

  it("en français : textes inchangés, étape nommée dans l'historique", async () => {
    monter("fr");
    expect(await screen.findByText("Règlement direct avec l'exportateur")).toBeTruthy();
    expect(screen.getByText("Récapitulatif financier")).toBeTruthy();
    expect(screen.getByText("Votre interlocuteur")).toBeTruthy();
    fireEvent.click(screen.getByText(/Historique \(1\)/));
    expect(screen.getAllByText("Réservation").length).toBeGreaterThan(0);
    expect(screen.queryByText("reserved")).toBeNull();
  });
});
