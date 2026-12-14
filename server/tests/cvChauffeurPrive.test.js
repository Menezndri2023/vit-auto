import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import Booking from "../models/Booking.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";

// Décision de l'exploitant (14/12/2026) : le CV d'un chauffeur n'est plus
// public (il peut porter un téléphone ou une adresse). La fiche publique dit
// seulement qu'il existe ; le document se lit par GET /api/drivers/:id/cv —
// admin, chauffeur lui-même, ou client dont la réservation a été acceptée.
let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
const CV = "https://ik.example/vit-auto/drivers/cv-secret.pdf";

describe("CV chauffeur : accès restreint", () => {
  it("absent des pages publiques ; lisible par l'admin, le chauffeur et le client à réservation acceptée, refusé aux autres", async () => {
    const chauffeur = await createUser({ role: "partenaire", country: "MA" });
    const d = await createDriverDoc({ owner: chauffeur._id, status: "approved", country: "MA", cv: CV });

    for (const url of ["/api/drivers?country=MA", `/api/drivers/${d._id}`]) {
      const r = await request(app).get(url).set("x-country", "MA");
      expect(r.status).toBe(200);
      expect(JSON.stringify(r.body)).not.toContain("cv-secret");
    }
    const pub = await request(app).get(`/api/drivers/${d._id}`);
    expect((pub.body.driver || pub.body).cvFourni).toBe(true);

    const lire = (u) => request(app).get(`/api/drivers/${d._id}/cv`).set("Authorization", `Bearer ${jeton(u)}`);
    expect((await request(app).get(`/api/drivers/${d._id}/cv`)).status).toBe(401);

    const admin = await createUser({ role: "admin" });
    expect((await lire(admin)).body.cv).toBe(CV);
    expect((await lire(chauffeur)).body.cv).toBe(CV);

    const curieux = await createUser({ role: "client", emailVerified: true });
    { const r = await lire(curieux); expect(r.status).toBe(200); expect(r.body).toMatchObject({ cv: null, cvFourni: true, acces: false }); }

    const client = await createUser({ role: "client", emailVerified: true });
    const resa = await Booking.create({ type: "chauffeur", driver: d._id, client: client._id, status: "pending",
      clientInfo: { firstName: "A", lastName: "B", email: "a@vitauto-fixtures.fr", phone: "+212600000999" },
      montantTotal: 100, devise: "MAD", reference: `R-${Date.now()}` });
    expect((await lire(client)).body).toMatchObject({ cv: null, acces: false }); // en attente : pas encore
    await Booking.updateOne({ _id: resa._id }, { $set: { status: "confirmed" } });
    expect((await lire(client)).body.cv).toBe(CV);
    await Booking.updateOne({ _id: resa._id }, { $set: { status: "cancelled" } });
    expect((await lire(client)).body).toMatchObject({ cv: null, acces: false });
  });
});
