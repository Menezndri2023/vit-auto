import { describe, it, expect, vi } from "vitest";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

// Durcissement de sécurité du 2026-12-29 : chaque test reproduit une attaque
// et échoue sur l'ancien code.

const envoisEmail = vi.fn().mockResolvedValue({ ok: true });
vi.mock("../services/communication/CommunicationService.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, sendViaEmail: (...a) => envoisEmail(...a), sendViaSms: vi.fn().mockResolvedValue({ ok: true }) };
});

const { authenticate, optionalAuth } = await import("../middleware/auth.js");
const { login, verify2FA } = await import("../controllers/authController.js");
const { createQuote } = await import("../controllers/pmsController.js");
const { registerSchema } = await import("../validators/auth.validators.js");
const { validate } = await import("../middleware/validate.js");
const { resumeSecurite } = await import("../utils/journalSecurite.js");
const { default: User } = await import("../models/User.js");
const { default: AuditLog } = await import("../models/AuditLog.js");
const { default: Notification } = await import("../models/Notification.js");
const { createUser } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const PASSWORD = "Cheval-Bleu-Riviere-42";
const avecMotDePasse = (o = {}) => async () => createUser({ password: await bcrypt.hash(PASSWORD, 4), emailVerified: true, ...o });

describe("jetons : usage restreint et algorithme imposé", () => {
  it("le jeton de défi 2FA n'ouvre PAS de session sur les routes en authentification facultative", async () => {
    const victime = await createUser({ role: "partenaire" });
    const defi = jwt.sign({ id: victime._id, purpose: "2fa_challenge", tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "10m" });
    const req = { headers: { authorization: `Bearer ${defi}` } };
    const next = vi.fn();
    await optionalAuth(req, {}, next);
    expect(next).toHaveBeenCalled();
    expect(req.user, "le défi 2FA ne doit valoir aucune session").toBeUndefined();
  });

  it("un jeton signé avec un autre algorithme que HS256 est refusé", async () => {
    const user = await createUser();
    const jeton = jwt.sign({ id: user._id, tokenVersion: 0 }, process.env.JWT_SECRET, { algorithm: "HS512", expiresIn: "10m" });
    const { req, res } = mockReqRes();
    req.headers.authorization = `Bearer ${jeton}`;
    const next = vi.fn();
    await authenticate(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });
});

describe("mots de passe trop courants", () => {
  it("refusés à l'inscription, avec un message lisible par le site", async () => {
    for (const m of ["azerty123", "12345678", "Password123", "VitAuto123", "aaaaaaaa"]) {
      expect(registerSchema.safeParse({ firstName: "A", lastName: "B", email: "a@b.fr", password: m }).success, m).toBe(false);
    }
    expect(registerSchema.safeParse({ firstName: "A", lastName: "B", email: "a@b.fr", password: PASSWORD }).success).toBe(true);
    const { req, res } = mockReqRes({ body: { firstName: "A", lastName: "B", email: "a@b.fr", password: "azerty123" } });
    validate(registerSchema)(req, res, vi.fn());
    expect(res.statusCode).toBe(422);
    expect(res.body.message).toMatch(/trop courant/);
  });
});

describe("double authentification : compteur d'échecs par compte", () => {
  it("5 codes faux verrouillent le compte, même avec le bon code ensuite", async () => {
    const user = await avecMotDePasse({ twoFactor: { enabled: true, secret: "JBSWY3DPEHPK3PXP" } })();
    const defi = () => jwt.sign({ id: user._id, purpose: "2fa_challenge", tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "10m" });
    const statuts = [];
    for (let i = 0; i < 6; i++) {
      const { req, res } = mockReqRes({ body: { challengeToken: defi(), token: "000000" } });
      await verify2FA(req, res);
      statuts.push(res.statusCode);
    }
    expect(statuts).toEqual([401, 401, 401, 401, 429, 429]);
    const relu = await User.findById(user._id).select("lockUntil");
    expect(relu.lockUntil > new Date()).toBe(true);
    expect(await AuditLog.countDocuments({ action: "securite.verrou_2fa", userId: user._id })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "securite.code_2fa_refuse", userId: user._id })).toBe(4);
  });
});

describe("journal de sécurité et alertes", () => {
  it("connexion d'un administrateur depuis une nouvelle adresse : alerte une fois, pas à la connexion suivante", async () => {
    const admin = await avecMotDePasse({ role: "admin" })();
    const autreAdmin = await createUser({ role: "admin" });
    const connexion = async () => {
      const { req, res } = mockReqRes({ body: { identifier: admin.email, password: PASSWORD } });
      req.ip = "203.0.113.7";
      await login(req, res);
      return res;
    };
    expect((await connexion()).statusCode).toBe(200);
    expect((await connexion()).statusCode).toBe(200);
    const alertes = await Notification.find({ user: autreAdmin._id, titre: /Alerte sécurité/ }).lean();
    expect(alertes).toHaveLength(1);
    expect(alertes[0].type).toBe("system");
    expect(alertes[0].message).toContain(admin.email);
    expect(alertes[0].message).toContain("203.0.113.7");
  });

  it("force brute sur un compte administrateur : verrou, journal et alerte ; sur un client : journal sans alerte", async () => {
    const admin = await avecMotDePasse({ role: "admin" })();
    const client = await avecMotDePasse({ role: "client" })();
    const veille = await createUser({ role: "admin" });
    for (const cible of [admin, client]) {
      for (let i = 0; i < 30; i++) {                                 // verrou global à 30 échecs
        const { req, res } = mockReqRes({ body: { identifier: cible.email, password: "faux-mot-de-passe" } });
        req.ip = `198.51.100.${i}`;                                  // une adresse différente à chaque essai
        await login(req, res);
      }
    }
    expect(await AuditLog.countDocuments({ action: "securite.force_brute", userId: admin._id })).toBeGreaterThan(0);
    expect(await AuditLog.countDocuments({ action: "securite.force_brute", userId: client._id })).toBeGreaterThan(0);
    const alertes = await Notification.find({ user: veille._id, titre: /Force brute/ }).lean();
    expect(alertes).toHaveLength(1);                                  // une seule, pour l'administrateur
    expect(alertes[0].message).toContain(admin.email);

    const resume = await resumeSecurite();
    expect(resume.parType.find((t) => t.type === "force_brute").nombre).toBeGreaterThanOrEqual(2);
    expect(resume.derniers.some((e) => e.type === "connexion_admin")).toBe(false);
  });
});

describe("e-mails : aucun HTML saisi par un tiers", () => {
  it("le devis envoyé à un acheteur échappe le nom saisi (pas de faux lien dans un e-mail VIT AUTO)", async () => {
    const partenaire = await createUser({ role: "partenaire", firstName: "<a href=\"https://pirate.example\">Vérifiez votre compte</a>" });
    const { req, res } = mockReqRes({ user: partenaire, body: {
      status: "envoye", currency: "MAD",
      buyer: { name: "<img src=x onerror=alert(1)>", email: "acheteur@exemple.fr" },
      lines: [{ description: "Véhicule", quantity: 1, unitPrice: 1000 }],
    } });
    await createQuote(req, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBeLessThan(300);
    const html = envoisEmail.mock.calls.at(-1)?.[0]?.html || "";
    expect(html).toContain("&lt;img src=x");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain('<a href="https://pirate.example"');
  });
});
