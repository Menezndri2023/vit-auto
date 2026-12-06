import { describe, it, expect } from "vitest";
import { createVehicle, updateVehicle } from "../controllers/vehicleController.js";
import Vehicle from "../models/Vehicle.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Décision de l'exploitant (2026-09-17) : AUCUN plafond sur les montants. Les
// bornes « d'absurdité » du 2026-09-10 refusaient des publications réelles
// (« dépasse la limite ») ; elles sont retirées. Ces tests garantissent que
// la publication et la modification acceptent n'importe quel montant, et
// qu'aucun seuil ne signale plus un montant inhabituel (exploitant, 2026-12-06).

describe("Montants des annonces — aucun plafond", () => {
  const partenaire = () => createUser({
    role: "partenaire", sellerType: "particulier", kycStatus: "VERIFIE", country: "MA",
  });

  it("publie une location à un tarif journalier et une caution très élevés", async () => {
    const p = await partenaire();
    const { req, res } = mockReqRes({
      user: p,
      body: {
        title: "Bugatti Chiron — location prestige", type: "location", marque: "Bugatti", modele: "Chiron",
        annee: 2024, pricePerDay: 25000, caution: 500000, ville: "Casablanca",
        images: ["https://cdn.example.test/a.jpg"],
      },
    });
    await createVehicle(req, res);
    expect([200, 201], JSON.stringify(res.body)).toContain(res.statusCode);
    const v = await Vehicle.findOne({ title: /Chiron/ }).lean();
    expect(v.pricePerDay).toBe(25000);
    expect(v.caution).toBe(500000);
    // Ni refusé ni signalé : le prix est la décision du partenaire (2026-12-06).
    expect((v.validationWarnings || []).some((w) => /\[MONTANT\]|très élevé/.test(w))).toBe(false);
  });

  it("publie une vente à un prix hors norme", async () => {
    const p = await partenaire();
    const { req, res } = mockReqRes({
      user: p,
      body: {
        title: "Ferrari 250 GTO", type: "vente", marque: "Ferrari", modele: "250 GTO",
        annee: 1962, priceForSale: 48000000, ville: "Casablanca",
        images: ["https://cdn.example.test/a.jpg"],
      },
    });
    await createVehicle(req, res);
    expect([200, 201], JSON.stringify(res.body)).toContain(res.statusCode);
  });

  it("accepte aussi la MODIFICATION vers un montant très élevé", async () => {
    const p = await partenaire();
    const v = await createVehicleDoc({ owner: p._id, type: "location", pricePerDay: 60 });
    const { req, res } = mockReqRes({ user: p, params: { id: String(v._id) }, body: { pricePerDay: 9000, caution: 300000 } });
    await updateVehicle(req, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    const maj = await Vehicle.findById(v._id).lean();
    expect(maj.pricePerDay).toBe(9000);
    expect(maj.caution).toBe(300000);
  });
});

describe("Moteur de validation — aucun seuil de prix (exploitant, 2026-12-06)", () => {
  it("ne signale aucun montant, si élevé soit-il ; seul un prix absent est relevé", async () => {
    const { scoreAnnonce } = await import("../services/vehicleScoring.js");
    const location = scoreAnnonce({ type: "location", pricePerDay: 999999 });
    const vente = scoreAnnonce({ type: "vente", priceForSale: 99999999 });
    for (const r of [location, vente]) {
      expect(r.warnings.some((w) => /\[MONTANT\]|très élevé/.test(w))).toBe(false);
      expect(r.errors).not.toContain("Prix manquant ou invalide");
    }
    expect(scoreAnnonce({ type: "location" }).errors).toContain("Prix manquant ou invalide");
  });
});
