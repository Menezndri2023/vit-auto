import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createUser } from "./helpers/fixtures.js";
import { contactVerifie } from "../middleware/auth.js";

// Lot B (21/12/2026, décision de l'exploitant) : le client s'inscrit sans
// attendre son code et le saisit à sa PREMIÈRE transaction. Une seule règle
// côté serveur pour toutes les demandes qui engagent un partenaire — avant ce
// lot, seules les réservations la vérifiaient : une demande d'essai, un achat
// import-export ou une demande de transport partaient d'un compte non confirmé.
let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });

const ROUTES = [
  ["réservation", "/api/bookings"],
  ["panier de réservations", "/api/bookings/batch"],
  ["demande d'essai / d'achat", "/api/sales-leads"],
  ["réservation import-export", "/api/import-export/transactions"],
  ["achat direct import-export", "/api/import-export/transactions/direct-purchase"],
  ["demande de transport", "/api/logistique/demandes"],
];

describe("code demandé à la première transaction", () => {
  it("règle : e-mail OU téléphone confirmé", () => {
    expect(contactVerifie(null)).toBe(false);
    expect(contactVerifie({ emailVerified: false, phoneVerified: false })).toBe(false);
    expect(contactVerifie({ emailVerified: true })).toBe(true);
    expect(contactVerifie({ phoneVerified: true })).toBe(true);
  });

  it("compte non confirmé : chaque transaction est refusée avec le code commun", async () => {
    const client = await createUser({ emailVerified: false, phoneVerified: false });
    for (const [nom, route] of ROUTES) {
      const res = await request(app).post(route).set("Authorization", `Bearer ${jeton(client)}`).send({});
      expect(res.status, nom).toBe(403);
      expect(res.body.code, nom).toBe("VERIFICATION_LEVEL_1_REQUIRED");
      expect(res.body.message, nom).toMatch(/code reçu/);
    }
  });

  it("adresse ou numéro confirmé : la règle laisse passer (le contrôleur juge la suite)", async () => {
    const parEmail = await createUser({ emailVerified: true });
    const parSms = await createUser({ email: undefined, phone: "+212600000123", emailVerified: false, phoneVerified: true });
    for (const client of [parEmail, parSms]) {
      for (const [nom, route] of ROUTES) {
        const res = await request(app).post(route).set("Authorization", `Bearer ${jeton(client)}`).send({});
        expect(res.body.code, nom).not.toBe("VERIFICATION_LEVEL_1_REQUIRED");
      }
    }
  });
});
