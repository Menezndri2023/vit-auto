import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { origineDepuisRequete, libelleOrigine } from "../utils/origineInscription.js";

// Origine d'une inscription (2026-12-16) : la page « Devenir partenaire » pose
// from=partenaires (et recopie les utm_*) sur ses liens ; le compte la garde,
// et le tableau de Direction compte les nouveaux partenaires par origine.
// Passe par l'application entière : le schéma zod supprime toute clé qu'il ne
// déclare pas — c'est ce qui est vérifié ici, pas seulement le contrôleur.
const mockVerifierApple = vi.fn();
vi.mock("../utils/verifierJetonApple.js", () => ({ verifierJetonApple: (...a) => mockVerifierApple(...a) }));

let app, User, calculerSuiviCommercial, createUser;
beforeAll(async () => {
  ({ default: app } = await import("../server.js"));
  ({ default: User } = await import("../models/User.js"));
  ({ calculerSuiviCommercial } = await import("../services/suiviCommercial.js"));
  ({ createUser } = await import("./helpers/fixtures.js"));
});
beforeEach(() => mockVerifierApple.mockReset());

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const partenaire = (extra = {}) => ({
  firstName: "Salma", lastName: "Test", email: `o.${unique()}@example.test`,
  password: "Cheval-Bleu-Riviere-42", consentements: { cgu: true, transfert: true }, majeur: true,
  role: "partenaire", activity: "loueur", entityType: "particulier", country: "MA",
  ...extra,
});
const inscrire = (corps) => request(app).post("/api/auth/register").send(corps);

describe("origineDepuisRequete / libelleOrigine", () => {
  it("nettoie, renomme les clés utm_*, ignore ce qui n'est pas une chaîne", () => {
    expect(origineDepuisRequete({ from: "Partenaires", utm_source: " Face Book ", utm_medium: 12, utm_campaign: { x: 1 } }))
      .toEqual({ from: "partenaires", utmSource: "face-book", utmMedium: null, utmCampaign: null });
    expect(origineDepuisRequete({ from: "x".repeat(500) }).from).toHaveLength(60);
  });

  it("rien d'exploitable → null", () => {
    for (const v of [undefined, null, "partenaires", 42, {}, { from: "", utm_source: "!!!" }]) {
      expect(origineDepuisRequete(v)).toBeNull();
    }
  });

  it("étiquette : page · source, source seule, page seule, sinon « direct »", () => {
    expect(libelleOrigine({ from: "partenaires", utmSource: "facebook" })).toBe("partenaires · facebook");
    expect(libelleOrigine({ from: null, utmSource: "facebook" })).toBe("facebook");
    expect(libelleOrigine({ from: "partenaires", utmSource: null })).toBe("partenaires");
    expect(libelleOrigine(null)).toBe("direct");
  });
});

describe("POST /api/auth/register — origine", () => {
  it("enregistre l'origine envoyée par la page d'inscription", async () => {
    const corps = partenaire({ origine: { from: "partenaires", utm_source: "facebook", utm_campaign: "lancement" } });
    const res = await inscrire(corps);
    expect(res.status).toBe(201);
    const u = await User.findOne({ email: corps.email }).lean();
    expect(u.origineInscription).toEqual({ from: "partenaires", utmSource: "facebook", utmMedium: null, utmCampaign: "lancement" });
  });

  it("une origine mal formée ne bloque jamais l'inscription", async () => {
    for (const origine of ["partenaires", 42, { from: "x".repeat(5000) }, { from: ["a"] }]) {
      const corps = partenaire({ origine });
      const res = await inscrire(corps);
      // Message du serveur joint : un échec intermittent sous charge (31/12) doit dire sa cause.
      expect(res.status, `${JSON.stringify(origine).slice(0, 40)} → ${res.body?.code || ""} ${res.body?.message || ""}`).toBe(201);
    }
  });

  it("sans origine : null sur le compte", async () => {
    const corps = partenaire();
    expect((await inscrire(corps)).status).toBe(201);
    expect((await User.findOne({ email: corps.email }).lean()).origineInscription).toBeNull();
  });
});

describe("POST /api/auth/oauth/apple — origine", () => {
  it("enregistre l'origine à la création du compte", async () => {
    const id = { sub: `apple-${unique()}`, email: `a.${unique()}@privaterelay.appleid.com`, emailVerifie: true };
    mockVerifierApple.mockResolvedValueOnce(id);
    const res = await request(app).post("/api/auth/oauth/apple").send({
      identityToken: "faux-jeton-apple", majeur: true, country: "MA", consentements: { cgu: true, transfert: true },
      role: "partenaire", activity: "loueur", entityType: "particulier",
      origine: { from: "partenaires", utm_source: "instagram" },
    });
    expect(res.status).toBe(200);
    const u = await User.findOne({ email: id.email }).lean();
    expect(u.origineInscription).toMatchObject({ from: "partenaires", utmSource: "instagram" });
  });
});

describe("suivi commercial — nouveaux partenaires par origine", () => {
  it("compte les seuls partenaires des 8 semaines, regroupés par origine, « direct » sans origine", async () => {
    const maintenant = new Date("2031-03-12T12:00:00Z"); // période isolée des autres tests
    const il = (j) => new Date(maintenant - j * 864e5);
    const creer = async (role, origine, j) => {
      const u = await createUser({ role, country: "MA" });
      await User.updateOne({ _id: u._id }, { $set: { createdAt: il(j), origineInscription: origine } });
    };
    await creer("partenaire", { from: "partenaires", utmSource: "facebook" }, 2);
    await creer("partenaire", { from: "partenaires", utmSource: "facebook" }, 10);
    await creer("partenaire", { from: "partenaires" }, 3);
    await creer("partenaire", null, 4);
    await creer("client", { from: "partenaires" }, 1);              // client : non compté
    await creer("partenaire", { from: "partenaires" }, 200);        // hors période

    const { partenairesParOrigine } = await calculerSuiviCommercial({ maintenant });
    expect(partenairesParOrigine).toEqual([
      { origine: "partenaires · facebook", inscriptions: 2 },
      { origine: "direct", inscriptions: 1 },
      { origine: "partenaires", inscriptions: 1 },
    ]);
  });
});
