import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createUser } from "./helpers/fixtures.js";
import PricingConfig from "../models/PricingConfig.js";

// Simulation par poste (14/12/2026) : l'écran d'invitation de l'Offre
// Partenaire, tenu par le poste « Opérations & conformité » (domaine
// partners), cite les taux de commission EN VIGUEUR. La grille lui était
// refusée (Finance seule) : le message affichait des taux écrits en dur.
// Lecture ouverte à partners ; modification toujours réservée à la Finance.
let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });

describe("Grille de prix : lecture par poste", () => {
  it("Partenaires lit la grille mais ne la modifie pas ; Support n'y a pas accès ; devises réservées à la Finance", async () => {
    await PricingConfig.create({
      key: "global",
      commissions: { standard: { vente: 0.03, location: 0.15, chauffeur: 0.10, import_export: 0.03, leasing: 0.05 }, premium: { vente: 0.02, location: 0.12, chauffeur: 0.08, import_export: 0.02, leasing: 0.04 } },
      foundingPartner: { durationMonths: 12, entreprise: { location: 0.10, vente: 0.015, import_export: 0.015 }, particulier: { location: 0.10, vente: 0.02, import_export: null } },
    });
    const operations = await createUser({ role: "admin", adminScope: ["bookings", "catalogue", "partners", "moderation", "kyc", "users"] });
    const support = await createUser({ role: "admin", adminScope: ["support", "moderation"] });
    const finance = await createUser({ role: "admin", adminScope: ["finance"] });
    const get = (u, url) => request(app).get(url).set("Authorization", `Bearer ${jeton(u)}`);

    const lue = await get(operations, "/api/admin/business-config/pricing");
    expect(lue.status).toBe(200);
    expect(lue.body.config?.commissions).toBeTruthy();

    const modif = await request(app).patch("/api/admin/business-config/pricing/serviceFee")
      .set("Authorization", `Bearer ${jeton(operations)}`).send({ percent: 0.5 });
    expect(modif.status).toBe(403);

    expect((await get(support, "/api/admin/business-config/pricing")).status).toBe(403);
    expect((await get(operations, "/api/admin/business-config/exchange-rates")).status).toBe(403);
    expect((await get(finance, "/api/admin/business-config/pricing")).status).toBe(200);
  });
});
