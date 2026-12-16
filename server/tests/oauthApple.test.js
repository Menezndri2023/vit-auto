import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";

// « Se connecter avec Apple » (app iOS, 2026-12-15) et connexion Google native :
// la vérification du jeton Apple est simulée (testée à part dans
// verifierJetonApple.test.js) ; la logique de compte est la même que Google.
process.env.GOOGLE_OAUTH_CLIENT_ID ||= "test-google-client-id.apps.googleusercontent.com";

const mockVerifierApple = vi.fn();
vi.mock("../utils/verifierJetonApple.js", () => ({ verifierJetonApple: (...a) => mockVerifierApple(...a) }));

const mockVerifyIdToken = vi.fn();
vi.mock("google-auth-library", () => ({
  OAuth2Client: vi.fn().mockImplementation(function OAuth2ClientMock() {
    return { verifyIdToken: mockVerifyIdToken };
  }),
}));

let app, User, createUser;
beforeAll(async () => {
  ({ default: app } = await import("../server.js"));
  ({ default: User } = await import("../models/User.js"));
  ({ createUser } = await import("./helpers/fixtures.js"));
});

beforeEach(() => { mockVerifierApple.mockReset(); mockVerifyIdToken.mockReset(); });

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const identiteApple = (o = {}) => ({ sub: `apple-${unique()}`, email: `a.${unique()}@privaterelay.appleid.com`, emailVerifie: true, ...o });
const appeler = (body) => request(app).post("/api/auth/oauth/apple").send({ identityToken: "faux-jeton-apple", ...body });
const inscription = { majeur: true, country: "MA", consentements: { cgu: true, transfert: true } };

describe("POST /api/auth/oauth/apple", () => {
  it("crée un compte à l'inscription, avec le nom transmis par l'app", async () => {
    const id = identiteApple();
    mockVerifierApple.mockResolvedValueOnce(id);
    const res = await appeler({ ...inscription, firstName: "Salma", lastName: "Idrissi" });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    const u = await User.findOne({ email: id.email });
    expect(u.appleId).toBe(id.sub);
    expect(u.authProvider).toBe("apple");
    expect(u.emailVerified).toBe(true);
    expect(u.firstName).toBe("Salma");
    expect(u.lastName).toBe("Idrissi");
    expect(u.country).toBe("MA");
    expect(u.googleId).toBeNull();
  });

  it("crée le compte même quand Apple ne transmet aucun nom (était une erreur 500)", async () => {
    const id = identiteApple();
    mockVerifierApple.mockResolvedValueOnce(id);
    const res = await appeler(inscription);
    expect(res.status).toBe(200);
    const u = await User.findOne({ email: id.email });
    expect(u.firstName).toBe("Utilisateur");
    expect(u.lastName).toBe("-");
  });

  it("sans compte ni déclaration de majorité (page de connexion) : OAUTH_NO_ACCOUNT", async () => {
    mockVerifierApple.mockResolvedValueOnce(identiteApple());
    const res = await appeler({});
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("OAUTH_NO_ACCOUNT");
  });

  it("reconnecte par appleId même sans e-mail ni nom (connexions suivantes)", async () => {
    const sub = `apple-${unique()}`;
    const existant = await createUser({ email: `lie.${unique()}@example.test`, appleId: sub, authProvider: "apple" });
    mockVerifierApple.mockResolvedValueOnce({ sub, email: null, emailVerifie: false });
    const res = await appeler({});
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(existant.email);
  });

  it("lie un compte existant trouvé par e-mail vérifié par Apple", async () => {
    const existant = await createUser({ email: `exist.${unique()}@example.test`, emailVerified: false });
    const id = identiteApple({ email: existant.email });
    mockVerifierApple.mockResolvedValueOnce(id);
    const res = await appeler({});
    expect(res.status).toBe(200);
    const lie = await User.findById(existant._id);
    expect(lie.appleId).toBe(id.sub);
    expect(lie.emailVerified).toBe(true);
    expect(await User.countDocuments({ email: existant.email })).toBe(1);
  });

  it("e-mail NON vérifié par Apple : ni liaison au compte existant, ni doublon (409)", async () => {
    const existant = await createUser({ email: `cible.${unique()}@example.test` });
    mockVerifierApple.mockResolvedValueOnce(identiteApple({ email: existant.email, emailVerifie: false }));
    const res = await appeler(inscription);
    expect(res.status).toBe(409);
    const intact = await User.findById(existant._id);
    expect(intact.appleId).toBeNull();
    expect(await User.countDocuments({ email: existant.email })).toBe(1);
  });

  it("nouvel utilisateur sans e-mail : 400", async () => {
    mockVerifierApple.mockResolvedValueOnce(identiteApple({ email: null, emailVerifie: false }));
    const res = await appeler(inscription);
    expect(res.status).toBe(400);
  });

  it("jeton refusé : 401", async () => {
    mockVerifierApple.mockRejectedValueOnce(new Error("signature"));
    const res = await appeler({});
    expect(res.status).toBe(401);
  });

  it("jeton manquant : refusé par la validation", async () => {
    const res = await request(app).post("/api/auth/oauth/apple").send({});
    expect(res.status).toBe(422); // middleware validate : 422 pour un corps invalide
    expect(mockVerifierApple).not.toHaveBeenCalled();
  });

  it("refuse un mineur à la création", async () => {
    mockVerifierApple.mockResolvedValueOnce(identiteApple());
    const res = await appeler({ birthDate: new Date(Date.now() - 10 * 365.25 * 86400000).toISOString(), country: "MA" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("MINOR_NOT_ALLOWED");
  });

  it("compte bloqué : 403", async () => {
    const sub = `apple-${unique()}`;
    await createUser({ email: `bloque.${unique()}@example.test`, appleId: sub, isActive: false });
    mockVerifierApple.mockResolvedValueOnce({ sub, email: null, emailVerifie: false });
    const res = await appeler({});
    expect(res.status).toBe(403);
  });

  it("2FA active : challenge sans jeton de session", async () => {
    const sub = `apple-${unique()}`;
    await createUser({ email: `deux.${unique()}@example.test`, appleId: sub, twoFactor: { enabled: true, secret: "ABCDEFGH" } });
    mockVerifierApple.mockResolvedValueOnce({ sub, email: null, emailVerifie: false });
    const res = await appeler({});
    expect(res.body.requiresTwoFactor).toBe(true);
    expect(res.body.token).toBeUndefined();
  });

  it("partenaire : activité et type de compte exigés", async () => {
    mockVerifierApple.mockResolvedValueOnce(identiteApple());
    const res = await appeler({ ...inscription, role: "partenaire" });
    expect(res.status).toBe(400);
  });
});

describe("Connexion Google native (app iOS)", () => {
  it("le jeton est vérifié pour le client web ET le client iOS", async () => {
    mockVerifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({ sub: `g-${unique()}`, email: `g.${unique()}@example.test`, given_name: "A" }),
    });
    await request(app).post("/api/auth/oauth/google").send({ credential: "faux-jeton-google", ...inscription });
    const { audience } = mockVerifyIdToken.mock.calls[0][0];
    expect(audience).toEqual([
      process.env.GOOGLE_OAUTH_CLIENT_ID,
      "31768918035-hjssj587ktm8b09ou9ksvjofeae6mpmp.apps.googleusercontent.com",
    ]);
  });
});
