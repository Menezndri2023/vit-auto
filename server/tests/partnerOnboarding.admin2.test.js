import { describe, it, expect } from "vitest";
import {
  adminList, adminGetOne, adminUpdateCRM, downloadLOIPDF, downloadAgreementPDF,
} from "../controllers/partnerOnboardingController.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import User from "../models/User.js";
import { createUser, makeTestPartnerBusiness } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

describe("adminList", () => {
  it("filtre par statut et par recherche sur la raison sociale", async () => {
    const p1 = await createUser({ role: "partenaire" });
    const p2 = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({ userId: p1._id, status: "soumis", companyInfo: { legalName: "Alpha Motors" } });
    await PartnerOnboarding.create({ userId: p2._id, status: "actif", companyInfo: { legalName: "Beta Cars" } });

    const { req, res } = mockReqRes({ query: { status: "soumis" } });
    await adminList(req, res);
    expect(res.body.total).toBe(1);
    expect(res.body.onboardings[0].companyInfo.legalName).toBe("Alpha Motors");

    const { req: req2, res: res2 } = mockReqRes({ query: { search: "alpha" } });
    await adminList(req2, res2);
    expect(res2.body.total).toBe(1);
  });

  it("ignore un statut hors énumération plutôt que de planter", async () => {
    const partner = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({ userId: partner._id, status: "soumis" });
    const { req, res } = mockReqRes({ query: { status: "not_a_status" } });
    await adminList(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.total).toBe(1); // filtre ignoré, pas de crash
  });
});

describe("adminGetOne", () => {
  it("404 pour un dossier inexistant", async () => {
    const { req, res } = mockReqRes({ params: { id: "000000000000000000000000" } });
    await adminGetOne(req, res);
    expect(res.statusCode).toBe(404);
  });

  it("renvoie le dossier avec l'utilisateur peuplé", async () => {
    const partner = await createUser({ role: "partenaire" });
    const doc = await PartnerOnboarding.create({ userId: partner._id, status: "soumis" });
    const { req, res } = mockReqRes({ params: { id: doc._id.toString() } });
    await adminGetOne(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.onboarding.userId._id.toString()).toBe(partner._id.toString());
  });
});

describe("adminUpdateCRM", () => {
  it("400 si aucun champ CRM valide n'est fourni", async () => {
    const partner = await createUser({ role: "partenaire" });
    const admin = await createUser({ role: "admin" });
    const doc = await PartnerOnboarding.create({ userId: partner._id, status: "soumis" });
    const { req, res } = mockReqRes({ user: admin, params: { id: doc._id.toString() }, body: { crmStatus: "not_valid" } });
    await adminUpdateCRM(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("met à jour les champs CRM valides", async () => {
    const partner = await createUser({ role: "partenaire" });
    const admin = await createUser({ role: "admin" });
    const doc = await PartnerOnboarding.create({ userId: partner._id, status: "soumis" });
    const { req, res } = mockReqRes({
      user: admin, params: { id: doc._id.toString() },
      body: { crmStatus: "verified", priority: "high", internalNotes: "Contact prévu" },
    });
    await adminUpdateCRM(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.adminCRM.crmStatus).toBe("verified");
    expect(res.body.adminCRM.priority).toBe("high");
  });
});

describe("downloadLOIPDF / downloadAgreementPDF", () => {
  it("404 si le document n'est pas encore disponible", async () => {
    const partner = await createUser({ role: "partenaire" });
    const business = await makeTestPartnerBusiness(partner._id);
    await PartnerOnboarding.create({ userId: partner._id, businessId: business._id, status: "soumis" });
    const { req, res } = mockReqRes({ user: { id: partner._id } });
    await downloadLOIPDF(req, res);
    expect(res.statusCode).toBe(404);
  });

  it("génère un PDF quand le contenu de la LOI existe", async () => {
    const partner = await createUser({ role: "partenaire" });
    const business = await makeTestPartnerBusiness(partner._id);
    await PartnerOnboarding.create({
      userId: partner._id, businessId: business._id, status: "loi_envoyee", referenceNumber: "VA-FP-TEST-001",
      loi: { content: "Contenu LOI de test" },
    });
    const res = { setHeader: () => {}, send: (buf) => { res.sentBuffer = buf; res.statusCode = res.statusCode || 200; } };
    const req = { user: { id: partner._id } };
    await downloadLOIPDF(req, res);
    expect(Buffer.isBuffer(res.sentBuffer)).toBe(true);
    expect(res.sentBuffer.length).toBeGreaterThan(0);
  });

  it("404 si l'accord n'est pas encore disponible", async () => {
    const partner = await createUser({ role: "partenaire" });
    const business = await makeTestPartnerBusiness(partner._id);
    await PartnerOnboarding.create({ userId: partner._id, businessId: business._id, status: "loi_signee" });
    const { req, res } = mockReqRes({ user: { id: partner._id } });
    await downloadAgreementPDF(req, res);
    expect(res.statusCode).toBe(404);
  });
});
