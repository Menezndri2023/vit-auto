import { describe, it, expect } from "vitest";
import { signAgreement } from "../controllers/partnerOnboardingController.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import User from "../models/User.js";
import { createUser, makeTestPartnerBusiness } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

async function createOnboardingReadyToSign(partner, overrides = {}) {
  const business = await makeTestPartnerBusiness(partner._id);
  return PartnerOnboarding.create({
    userId: partner._id,
    businessId: business._id,
    status: "accord_envoye",
    companyInfo: { legalName: "Test SARL", registrationCountry: "CI" },
    agreement: { content: "Contenu de l'accord de test" },
    commissions: { location: 8, vente: 5, chauffeur: 10 },
    ...overrides,
  });
}

describe("partnerOnboardingController.signAgreement — cascade Founding Partner", () => {
  it("refuse une signature sans nom de signataire", async () => {
    const partner = await createUser({ role: "partenaire" });
    await createOnboardingReadyToSign(partner);
    const { req, res } = mockReqRes({ user: partner, body: {} });
    await signAgreement(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("refuse la signature si l'accord n'a pas encore été envoyé", async () => {
    const partner = await createUser({ role: "partenaire" });
    await createOnboardingReadyToSign(partner, { status: "loi_signee" });
    const { req, res } = mockReqRes({ user: partner, body: { signerName: "Jean Dupont" } });
    await signAgreement(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("signer l'accord active isFounder et la cascade Certification/Vérification/Importateur — SANS vérifier l'identité d'office", async () => {
    const partner = await createUser({ role: "partenaire", kycStatus: "EN_ATTENTE", certificationBadge: "none" });
    await createOnboardingReadyToSign(partner);
    await ImporterPartnerProfile.create({ userId: partner._id, companyName: "Test SARL", status: "pending" });

    const { req, res } = mockReqRes({ user: partner, body: { signerName: "Jean Dupont", signerPosition: "Gérant" } });
    await signAgreement(req, res);

    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.status).not.toHaveBeenCalledWith(404);
    expect(res.body.success).toBe(true);

    // 1. isFounder + commissions verrouillées
    const updatedDoc = await PartnerOnboarding.findOne({ userId: partner._id });
    expect(updatedDoc.status).toBe("accord_signe");
    expect(updatedDoc.isFoundingPartner).toBe(true);
    expect(updatedDoc.commissions.lockedAt).toBeTruthy();

    const updatedUser = await User.findById(partner._id);
    expect(updatedUser.isFounder).toBe(true);

    // 2. Identité : PAS vérifiée d'office (exploitant, 14/12/2026 — l'Offre
    //    Partenaire est temporaire, la vérification obligatoire pour tous).
    expect(updatedUser.kycStatus).toBe("EN_ATTENTE");

    // 3. Certification : badge "fondateur" ; niveau 2 (identité) non approuvé
    const cert = await PartnerCertification.findOne({ userId: partner._id });
    expect(cert.certificationBadge).toBe("fondateur");
    for (const n of [1, 3, 4, 5, 6, 7]) expect(cert[`level${n}`].status).toBe("approved");
    expect(cert.level2.status).not.toBe("approved");
    expect(updatedUser.certificationBadge).toBe("fondateur");

    // 4. Vérification Partenaire : représentant non identifié tant que le KYC
    //    ne l'est pas — dossier pas « verifie »
    const pv = await PartnerVerification.findOne({ userId: partner._id });
    expect(pv.criteria.repIdentified?.verified).not.toBe(true);
    expect(pv.status).not.toBe("verifie");
    expect(pv.trustScore).toBe(82);

    // 5. Profil Importateur existant basculé "verified"
    const importer = await ImporterPartnerProfile.findOne({ userId: partner._id });
    expect(importer.status).toBe("verified");
    expect(importer.badgeLevel).toBe("gold");
  });

  it("identité DÉJÀ vérifiée avant la signature : cascade complète (niveau 2, représentant, dossier vérifié)", async () => {
    const partner = await createUser({ role: "partenaire", kycStatus: "VERIFIE", certificationBadge: "none" });
    await createOnboardingReadyToSign(partner);
    const { req, res } = mockReqRes({ user: partner, body: { signerName: "Jean Dupont", signerPosition: "Gérant" } });
    await signAgreement(req, res);
    expect(res.body.success).toBe(true);
    const cert = await PartnerCertification.findOne({ userId: partner._id });
    for (let n = 1; n <= 7; n++) expect(cert[`level${n}`].status).toBe("approved");
    const pv = await PartnerVerification.findOne({ userId: partner._id });
    expect(pv.status).toBe("verifie");
    expect(pv.trustScore).toBe(100);
    expect((await User.findById(partner._id).lean()).kycStatus).toBe("VERIFIE");
  });

  it("émet la notification d'activation avec celebrate:true (animation de félicitations)", async () => {
    const partner = await createUser({ role: "partenaire" });
    await createOnboardingReadyToSign(partner);
    const emitted = [];
    global._io = { to: (room) => ({ emit: (event, payload) => emitted.push({ room, event, payload }) }) };
    try {
      const { req, res } = mockReqRes({ user: partner, body: { signerName: "Jean Dupont" } });
      await signAgreement(req, res);

      expect(emitted).toHaveLength(1);
      expect(emitted[0].room).toBe(`user_${partner._id}`);
      expect(emitted[0].payload.celebrate).toBe(true);
      expect(emitted[0].payload.titre).toMatch(/Offre Partenaire Fondateur/);
    } finally {
      delete global._io;
    }
  });

  it("un badge de niveau 8 attribué avant la signature ne masque pas le badge 'fondateur' gagné par la cascade", async () => {
    const partner = await createUser({ role: "partenaire" });
    await createOnboardingReadyToSign(partner);
    await PartnerCertification.create({
      userId: partner._id,
      level8: { badgeAwarded: "verifie", status: "approved" }, // badge inférieur attribué avant la cascade
    });

    const { req, res } = mockReqRes({ user: partner, body: { signerName: "Jean Dupont" } });
    await signAgreement(req, res);

    const cert = await PartnerCertification.findOne({ userId: partner._id });
    expect(cert.certificationBadge).toBe("fondateur");
    expect(cert.level8.badgeAwarded).toBe("fondateur");
  });
});
