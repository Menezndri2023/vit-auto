import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { statutIdentite } from "../utils/statutIdentite.js";
import { createUser } from "./helpers/fixtures.js";

// 14/12/2026 : « en attente » seulement si une pièce a réellement été jointe
// (selfie + au moins une face). Cas réel : numéro seul saisi à l'inscription,
// affiché « en attente » au profil et dans la file de l'admin.
let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
const sansPhoto = { type: "cni", number: "AB123456", frontImage: null, backImage: null, selfie: null, status: "pending", submittedAt: new Date() };
const avecPhotos = { type: "cni", number: "CD654321", frontImage: "chiffre-recto", backImage: null, selfie: "chiffre-selfie", status: "pending", submittedAt: new Date() };

describe("Statut d'identité réel", () => {
  it("règle : selfie + une face = en attente ; sinon non fournie ; champ non chargé = inchangé", () => {
    expect(statutIdentite(avecPhotos)).toBe("pending");
    expect(statutIdentite(sansPhoto)).toBe("not_submitted");
    expect(statutIdentite({ ...avecPhotos, selfie: null })).toBe("not_submitted");
    expect(statutIdentite({ status: "pending" })).toBe("pending"); // photos non chargées : on ne rétrograde pas
    expect(statutIdentite({ ...sansPhoto, status: "verified" })).toBe("verified");
    expect(statutIdentite(undefined)).toBe("not_submitted");
  });

  it("file de l'admin : seul le dossier avec photos y figure", async () => {
    const vide = await createUser({ role: "partenaire", identity: sansPhoto });
    const complet = await createUser({ role: "partenaire", identity: avecPhotos });
    const admin = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const r = await request(app).get("/api/users/pending-identity").set("Authorization", `Bearer ${jeton(admin)}`);
    expect(r.status).toBe(200);
    const ids = r.body.users.map((u) => String(u._id));
    expect(ids).toContain(String(complet._id));
    expect(ids).not.toContain(String(vide._id));
  });

  it("profil (KYC et session) : numéro seul = « non fournie »", async () => {
    const vide = await createUser({ role: "partenaire", identity: sansPhoto });
    const kyc = await request(app).get("/api/kyc/status").set("Authorization", `Bearer ${jeton(vide)}`);
    expect(kyc.status).toBe(200);
    expect(kyc.body.identityStatus).toBe("not_submitted");
    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${jeton(vide)}`);
    expect(me.status).toBe(200);
    expect((me.body.user || me.body).identityStatus).toBe("not_submitted");
  });

  it("soumission d'un numéro sans photo : rien à vérifier, aucune alerte admin", async () => {
    const p = await createUser({ role: "partenaire" });
    await createUser({ role: "admin", adminScope: ["super_admin"] });
    const r = await request(app).post("/api/users/me/identity").set("Authorization", `Bearer ${jeton(p)}`)
      .send({ type: "cni", number: "EF112233" });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("not_submitted");
    expect(r.body.message).toMatch(/Ajoutez une photo de votre pièce et un selfie/);
    const u = await User.findById(p._id).lean();
    expect(u.identity.status).toBe("not_submitted");
    expect(u.identity.number).toBe("EF112233");
    expect(await Notification.countDocuments({ titre: /Nouvelle pièce d'identité soumise/ })).toBe(0);
  });
});
