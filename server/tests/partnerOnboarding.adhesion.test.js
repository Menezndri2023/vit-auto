// Adhésion en ligne à l'Offre Partenaire Fondateur (exploitant, 23/12/2026) :
// un partenaire VÉRIFIÉ signe l'accord en ligne, l'offre est active aussitôt ;
// l'équipe est prévenue et peut la retirer après coup.
import { describe, it, expect } from "vitest";
import crypto from "crypto";
import {
  etatAdhesion, apercuAdhesion, adhererOffre, adminRetirerOffre,
} from "../controllers/partnerOnboardingController.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PricingConfig from "../models/PricingConfig.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { fondateurActif } from "../services/fondateur.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

const partenaireVerifie = (o = {}) => createUser({
  role: "partenaire", kycStatus: "VERIFIE", validationPartenaire: { statut: "valide" },
  sellerType: "particulier", partnerActivity: "loueur", country: "MA", ...o,
});
const signer = async (user, body = {}) => {
  const { req, res } = mockReqRes({ user, body: { accepte: true, signataire: "Amine Test", ...body } });
  await adhererOffre(req, res);
  return res;
};

describe("Adhésion en ligne à l'Offre Partenaire Fondateur", () => {
  it("refuse un partenaire non vérifié, sans rien créer", async () => {
    const p = await createUser({ role: "partenaire", partnerActivity: "loueur" });
    const res = await signer(p);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe("PARTENAIRE_NON_VERIFIE");
    expect(await PartnerOnboarding.exists({ userId: p._id })).toBeNull();
  });

  it("exige la case cochée, un nom de signataire et, pour une entreprise, sa raison sociale", async () => {
    const p = await partenaireVerifie();
    expect((await signer(p, { accepte: false })).body.code).toBe("ACCEPTATION_REQUISE");
    expect((await signer(p, { signataire: " " })).body.code).toBe("SIGNATAIRE_REQUIS");
    const e = await partenaireVerifie({ sellerType: "entreprise" });
    const res = await signer(e, { legalEntityType: "entreprise", raisonSociale: "" });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("RAISON_SOCIALE_REQUISE");
  });

  it("l'aperçu donne le texte exact de l'accord sans rien enregistrer", async () => {
    const p = await partenaireVerifie();
    const { req, res } = mockReqRes({ user: p, body: { activity: "loueur", legalEntityType: "particulier" } });
    await apercuAdhesion(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.texte.length).toBeGreaterThan(200);
    // Pas encore de référence avant la signature : jamais « undefined » dans le texte lu.
    expect(res.body.texte).not.toMatch(/undefined|null/);
    expect(res.body.texte).toMatch(/attribuée à la signature|assigned on signature/);
    expect(await PartnerOnboarding.exists({ userId: p._id })).toBeNull();
  });

  it("signer active l'offre aussitôt : accord horodaté et empreinte, badge, Espace Pro, équipe prévenue", async () => {
    const admin = await createUser({ role: "admin", isActive: true });
    const p = await partenaireVerifie();
    const res = await signer(p, { fonction: "Gérant" });
    expect(res.statusCode, JSON.stringify(res.body)).toBe(201);

    const doc = await PartnerOnboarding.findOne({ userId: p._id }).lean();
    expect(doc.status).toBe("actif");
    expect(doc.isFoundingPartner).toBe(true);
    expect(doc.commissions.lockedAt).toBeTruthy();
    expect(doc.agreement.signerName).toBe("Amine Test");
    expect(doc.agreement.signerPosition).toBe("Gérant");
    expect(doc.agreement.signatureIp).toBe("127.0.0.1");
    expect(doc.agreement.documentHash).toBe(crypto.createHash("sha256").update(doc.agreement.content).digest("hex"));
    expect(doc.agreement.content).toContain(doc.referenceNumber);
    expect(doc.legalAcceptance.accepted).toBe(true);

    expect((await User.findById(p._id).lean()).isFounder).toBe(true);
    expect(await fondateurActif(p._id)).toBe(true);
    expect(new Date(res.body.finOffre).getTime()).toBeGreaterThan(Date.now());
    expect(await Notification.exists({ user: admin._id, titre: "Nouveau Partenaire Fondateur" })).toBeTruthy();
    expect(await Notification.exists({ user: p._id, titre: "Bienvenue parmi les Partenaires Fondateurs" })).toBeTruthy();

    const { req, res: etat } = mockReqRes({ user: p });
    await etatAdhesion(req, etat);
    expect(etat.body).toMatchObject({ offreOuverte: true, partenaireVerifie: true, fondateur: true, retire: false });
    expect(etat.body.dossier.signataire).toBe("Amine Test");
  });

  it("un second envoi (double appui) ne re-signe pas", async () => {
    const p = await partenaireVerifie();
    await signer(p);
    const avant = (await PartnerOnboarding.findOne({ userId: p._id }).lean()).agreement.signedAt;
    const res = await signer(p, { signataire: "Autre Nom" });
    expect(res.statusCode).toBe(200);
    expect(res.body.deja).toBe(true);
    const apres = await PartnerOnboarding.findOne({ userId: p._id }).lean();
    expect(apres.agreement.signedAt.getTime()).toBe(avant.getTime());
    expect(apres.agreement.signerName).toBe("Amine Test");
    expect(await PartnerOnboarding.countDocuments({ userId: p._id })).toBe(1);
  });

  it("une entreprise signe avec sa raison sociale, reprise dans l'accord", async () => {
    const p = await partenaireVerifie({ sellerType: "entreprise" });
    const res = await signer(p, { legalEntityType: "entreprise", raisonSociale: "Atlas Location SARL" });
    expect(res.statusCode).toBe(201);
    const doc = await PartnerOnboarding.findOne({ userId: p._id }).lean();
    expect(doc.companyInfo.legalName).toBe("Atlas Location SARL");
    expect(doc.agreement.content).toContain("Atlas Location SARL");
  });

  it("offre fermée : plus d'adhésion", async () => {
    await PricingConfig.updateOne({ key: "global" }, { $set: { "offreFondateur.ouverte": false } }, { upsert: true });
    try {
      const p = await partenaireVerifie();
      const res = await signer(p);
      expect(res.statusCode).toBe(403);
      expect(res.body.code).toBe("OFFRE_FERMEE");
    } finally {
      await PricingConfig.updateOne({ key: "global" }, { $set: { "offreFondateur.ouverte": true } });
    }
  });

  it("l'équipe retire l'offre (motif obligatoire) : avantages et badge cessent, pas de nouvelle signature", async () => {
    const admin = await createUser({ role: "admin" });
    const p = await partenaireVerifie();
    await signer(p);
    const doc = await PartnerOnboarding.findOne({ userId: p._id });

    const sansMotif = mockReqRes({ user: admin, params: { id: String(doc._id) }, body: {} });
    await adminRetirerOffre(sansMotif.req, sansMotif.res);
    expect(sansMotif.res.statusCode).toBe(400);

    const { req, res } = mockReqRes({ user: admin, params: { id: String(doc._id) }, body: { motif: "Annonces trompeuses" } });
    await adminRetirerOffre(req, res);
    expect(res.statusCode).toBe(200);

    const apres = await PartnerOnboarding.findById(doc._id).lean();
    expect(apres.status).toBe("retire");
    expect(apres.isFoundingPartner).toBe(false);
    expect(apres.retrait.motif).toBe("Annonces trompeuses");
    expect((await User.findById(p._id).lean()).isFounder).toBe(false);
    expect(await fondateurActif(p._id)).toBe(false);
    expect(await Notification.exists({ user: p._id, titre: "Offre Partenaire Fondateur retirée" })).toBeTruthy();

    const encore = await signer(p);
    expect(encore.statusCode).toBe(403);
    expect(encore.body.code).toBe("OFFRE_RETIREE");

    const deuxieme = mockReqRes({ user: admin, params: { id: String(doc._id) }, body: { motif: "x" } });
    await adminRetirerOffre(deuxieme.req, deuxieme.res);
    expect(deuxieme.res.statusCode).toBe(409);
  });
});
