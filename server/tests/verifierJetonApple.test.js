// Vérification du jeton « Se connecter avec Apple » (utils/verifierJetonApple.js) —
// avec une vraie paire de clés RSA générée ici, injectée à la place des clés
// publiques d'Apple (aucun appel réseau).
import { describe, it, expect, beforeEach } from "vitest";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { verifierJetonApple, _viderCacheApple } from "../utils/verifierJetonApple.js";

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "cle-test", alg: "RS256", use: "sig" };
const autre = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });

const signer = (charge = {}, { kid = "cle-test", cle = privateKey, ...options } = {}) =>
  jwt.sign(
    { sub: "000123.abc", email: "Client@PrivateRelay.AppleID.com", email_verified: "true", ...charge },
    cle,
    { algorithm: "RS256", keyid: kid, issuer: "https://appleid.apple.com", audience: "com.vitauto.app", expiresIn: "5m", ...options },
  );

const lireCles = async () => [jwk];

beforeEach(() => { _viderCacheApple(); delete process.env.APPLE_BUNDLE_ID; });

describe("verifierJetonApple", () => {
  it("accepte un jeton signé par Apple pour l'app et renvoie l'identité", async () => {
    const r = await verifierJetonApple(signer(), { lireCles });
    expect(r).toEqual({ sub: "000123.abc", email: "client@privaterelay.appleid.com", emailVerifie: true });
  });

  it("refuse un jeton destiné à une autre app", async () => {
    await expect(verifierJetonApple(signer({}, { audience: "com.autre.app" }), { lireCles })).rejects.toThrow();
  });

  it("accepte une audience configurée par APPLE_BUNDLE_ID", async () => {
    process.env.APPLE_BUNDLE_ID = "com.vitauto.app, com.vitauto.beta";
    const r = await verifierJetonApple(signer({}, { audience: "com.vitauto.beta" }), { lireCles });
    expect(r.sub).toBe("000123.abc");
  });

  it("refuse un autre émetteur", async () => {
    await expect(verifierJetonApple(signer({}, { issuer: "https://faux.example" }), { lireCles })).rejects.toThrow();
  });

  it("refuse un jeton expiré", async () => {
    await expect(verifierJetonApple(signer({}, { expiresIn: -10 }), { lireCles })).rejects.toThrow();
  });

  it("refuse une signature d'une autre clé portant le même kid", async () => {
    await expect(verifierJetonApple(signer({}, { cle: autre.privateKey }), { lireCles })).rejects.toThrow();
  });

  it("relit les clés une fois si le kid est inconnu (rotation Apple), puis refuse", async () => {
    const appels = [];
    const lecture = async (forcer = false) => { appels.push(forcer); return [jwk]; };
    await expect(verifierJetonApple(signer({}, { kid: "inconnue" }), { lireCles: lecture })).rejects.toThrow(/inconnue/);
    expect(appels).toEqual([false, true]);
  });

  it("refuse un jeton HS256 (algorithme imposé)", async () => {
    const hs = jwt.sign({ sub: "x" }, "secret", { algorithm: "HS256", keyid: "cle-test" });
    await expect(verifierJetonApple(hs, { lireCles })).rejects.toThrow();
  });

  it("e-mail absent : identité sans adresse, non vérifiée", async () => {
    const r = await verifierJetonApple(signer({ email: undefined, email_verified: undefined }), { lireCles });
    expect(r).toEqual({ sub: "000123.abc", email: null, emailVerifie: false });
  });
});
