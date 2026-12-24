import { describe, it, expect } from "vitest";
import { computeTrustScore, computeTrustLevel } from "../models/PartnerVerification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import { adminToggleCriterion, adminUpdateStatus, getMine, adminList } from "../controllers/partnerVerificationController.js";
import { createVehicle } from "../controllers/vehicleController.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

describe("computeTrustScore / computeTrustLevel (logique pure)", () => {
  it("aucun critère vérifié → score 0, niveau non_verifie", () => {
    expect(computeTrustScore({})).toBe(0);
    expect(computeTrustLevel(0)).toBe("non_verifie");
  });

  it("tous les critères vérifiés → score 100 (les poids totalisent exactement 100)", () => {
    const criteria = {
      businessLicense: { verified: true }, repIdentified: { verified: true }, exportCapacity: { verified: true },
      documentsReceived: { verified: true }, addressVerified: { verified: true }, websiteVerified: { verified: true },
      verificationDone: { verified: true },
    };
    expect(computeTrustScore(criteria)).toBe(100);
    expect(computeTrustLevel(100)).toBe("platine");
  });

  it.each([[24, "non_verifie"], [25, "bronze"], [49, "bronze"], [50, "argent"], [74, "argent"], [75, "or"], [94, "or"], [95, "platine"]])(
    "score %i → niveau %s",
    (score, level) => expect(computeTrustLevel(score)).toBe(level)
  );
});

describe("partnerVerificationController.adminToggleCriterion", () => {
  it("refuse un critère inconnu", async () => {
    const partner = await createUser({ role: "partenaire" });
    await PartnerVerification.create({ userId: partner._id, companyName: "Test SARL" });
    const admin = await createUser({ role: "admin" });

    const { req, res } = mockReqRes({ user: admin, params: { userId: partner._id.toString() }, body: { criterion: "n_importe_quoi", verified: true } });
    await adminToggleCriterion(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("valider tous les critères fait automatiquement passer le statut à 'verifie'", async () => {
    const partner = await createUser({ role: "partenaire" });
    await PartnerVerification.create({ userId: partner._id, companyName: "Test SARL", status: "en_cours" });
    const admin = await createUser({ role: "admin" });

    const criteria = ["businessLicense", "repIdentified", "exportCapacity", "documentsReceived", "addressVerified", "websiteVerified", "verificationDone"];
    let lastRes;
    for (const criterion of criteria) {
      const { req, res } = mockReqRes({ user: admin, params: { userId: partner._id.toString() }, body: { criterion, verified: true } });
      await adminToggleCriterion(req, res);
      lastRes = res;
    }

    // Référentiel unique (23/12/2026) : ni score ni niveau dans la réponse.
    expect(lastRes.body.trustScore).toBeUndefined();
    expect(lastRes.body.verification.trustLevel).toBeUndefined();
    const updated = await PartnerVerification.findOne({ userId: partner._id });
    expect(updated.status).toBe("verifie");
  });
});

describe("partnerVerificationController.adminUpdateStatus — boucle jusqu'au blocage réel de publication", () => {
  it("suspendre un partenaire via ce endpoint bloque ensuite vehicleController.createVehicle (PARTNER_SUSPENDED)", async () => {
    const partner = await createUser({ role: "partenaire", sellerType: "particulier", kycStatus: "VERIFIE" }); // identité vérifiée pour isoler du gate KYC/CERTIFICATION
    await PartnerVerification.create({ userId: partner._id, companyName: "Test SARL", status: "en_cours" });
    const admin = await createUser({ role: "admin" });

    const { req, res } = mockReqRes({ user: admin, params: { userId: partner._id.toString() }, body: { status: "suspendu", adminNote: "Documents douteux" } });
    await adminUpdateStatus(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.verification.status).toBe("suspendu");

    // Le partenaire suspendu tente de publier un véhicule — doit être bloqué,
    // alors même que son identité est vérifiée (gate KYC franchi).
    const { req: vReq, res: vRes } = mockReqRes({ user: partner, body: { title: "Toyota Corolla 2020", type: "vente" } });
    await createVehicle(vReq, vRes);
    expect(vRes.status).toHaveBeenCalledWith(403);
    expect(vRes.body.code).toBe("PARTNER_SUSPENDED");
  });

  it("refuse un statut invalide", async () => {
    const partner = await createUser({ role: "partenaire" });
    await PartnerVerification.create({ userId: partner._id, companyName: "Test SARL" });
    const admin = await createUser({ role: "admin" });

    const { req, res } = mockReqRes({ user: admin, params: { userId: partner._id.toString() }, body: { status: "banni" } });
    await adminUpdateStatus(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("getMine — vue de confiance personnelle du partenaire", () => {
  it("répond un état vide (pas d'erreur) si aucun dossier n'a encore été ouvert", async () => {
    const partner = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user: { id: partner._id } });
    await getMine(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.verification).toBeNull();
    expect(res.body.criteriaWeights.businessLicense).toBe(20);
  });

  it("expose ses propres critères, y compris la note d'un critère refusé", async () => {
    const partner = await createUser({ role: "partenaire" });
    const other = await createUser({ role: "partenaire" });
    await PartnerVerification.create({
      userId: other._id, companyName: "Autre SARL",
      criteria: { businessLicense: { verified: false, note: "Document illisible" } },
    });
    await PartnerVerification.create({
      userId: partner._id, companyName: "Test SARL",
      criteria: {
        businessLicense: { verified: true },
        addressVerified:  { verified: false, note: "Adresse introuvable sur la facture fournie" },
      },
      adminNote: "Note interne confidentielle",
    });

    const { req, res } = mockReqRes({ user: { id: partner._id } });
    await getMine(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.verification.companyName).toBe("Test SARL");
    // Référentiel unique (23/12/2026) : le score n'est plus montré au partenaire.
    expect(res.body.verification.trustScore).toBeUndefined();
    expect(res.body.verification.trustLevel).toBeUndefined();
    expect(res.body.verification.criteria.businessLicense.verified).toBe(true);
    expect(res.body.verification.criteria.addressVerified.note).toBe("Adresse introuvable sur la facture fournie");
    // Champs internes admin non exposés au partenaire.
    expect(res.body.verification.adminNote).toBeUndefined();
  });
});

// Bug réel corrigé (audit, même famille que le Founding Partner) : adminList
// ne partait que de PartnerVerification, jamais de User — un partenaire pour
// qui aucun admin n'a encore cliqué "+ Nouveau dossier" (et qui n'est pas
// Founding Partner) était totalement invisible dans cet onglet.
describe("partnerVerificationController.adminList — comptes sans aucun dossier", () => {
  it("inclut un partenaire sans PartnerVerification, marqué noDossier", async () => {
    const partner = await createUser({ role: "partenaire", firstName: "Cheng", lastName: "Chen" });
    const { req, res } = mockReqRes({ query: {} });
    await adminList(req, res);

    expect(res.statusCode).toBe(200);
    const orphan = res.body.verifications.find((v) => String(v._id) === String(partner._id));
    expect(orphan).toBeTruthy();
    expect(orphan.noDossier).toBe(true);
    expect(orphan.companyName).toBe("Cheng Chen");
  });

  it("n'inclut pas un partenaire ayant déjà un dossier", async () => {
    const partner = await createUser({ role: "partenaire" });
    await PartnerVerification.create({ userId: partner._id, companyName: "Test SARL" });
    const { req, res } = mockReqRes({ query: {} });
    await adminList(req, res);

    const orphan = res.body.verifications.find((v) => String(v._id) === String(partner._id) && v.noDossier);
    expect(orphan).toBeUndefined();
  });

  it("ne fusionne pas si un filtre est actif", async () => {
    await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ query: { status: "verifie" } });
    await adminList(req, res);
    expect(res.body.verifications.every((v) => !v.noDossier)).toBe(true);
  });
});
