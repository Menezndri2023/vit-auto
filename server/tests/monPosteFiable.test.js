import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import { FILES_ADMIN } from "../services/monPoste.js";
import { fermerDossiersOrphelins } from "../services/dossiersCompteSupprime.js";
import { inviterAncienCircuit } from "../services/invitationAdhesionFondateur.js";
import { partnerDocumentsMissingTemplate } from "../config/email.js";
import { deleteUser } from "../controllers/usersController.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// « Mon poste fiable » (exploitant, 24/12/2026) : le poste ne compte que les
// décisions réelles ; les dossiers des comptes supprimés sont fermés ; les
// partenaires de l'ancien circuit Fondateur sont invités à adhérer en ligne.

const compter = (cle) => {
  const f = FILES_ADMIN.find((x) => x.cle === cle);
  return f.modele.countDocuments(f.filtre(new Date()));
};
const verif = (userId, extra = {}) => PartnerVerification.create({ userId, companyName: "Société test", ...extra });

describe("Mon poste fiable", () => {
  it("vérifications : seul un registre « à contrôler » compte, pas un dossier qui attend le partenaire", async () => {
    const a = await createUser({ role: "partenaire" });
    const b = await createUser({ role: "partenaire" });
    await verif(a._id, { status: "en_cours" });
    await verif(b._id, { status: "en_cours", registre: { verification: { statut: "a_controler", le: new Date() } } });
    expect(await compter("verif_partenaires")).toBe(1);
  });

  it("dossiers orphelins : fermés (jamais supprimés), ceux d'un compte existant restent ouverts", async () => {
    const vivant = await createUser({ role: "partenaire" });
    const disparu = new mongoose.Types.ObjectId();
    await verif(vivant._id, { status: "en_attente" });
    await verif(disparu, { status: "en_attente" });
    await PartnerOnboarding.create({ userId: disparu, status: "soumis" });
    await ImporterPartnerProfile.create({ userId: disparu, companyName: "Export test", status: "pending" });

    const r = await fermerDossiersOrphelins();
    expect(r).toEqual({ verifications: 1, fondateurs: 1, exportateurs: 1 });
    expect((await PartnerVerification.findOne({ userId: vivant._id }).lean()).status).toBe("en_attente");
    expect((await PartnerVerification.findOne({ userId: disparu }).lean()).status).toBe("suspendu");
    const fond = await PartnerOnboarding.findOne({ userId: disparu }).lean();
    expect(fond).toMatchObject({ status: "retire", isFoundingPartner: false });
    expect(fond.retrait.motif).toBe("Compte supprimé");
    expect((await ImporterPartnerProfile.findOne({ userId: disparu }).lean()).status).toBe("suspended");
    expect(await compter("exportateurs")).toBe(0);
  });

  it("suppression d'un compte par l'admin : ses dossiers ouverts sont fermés aussitôt", async () => {
    const admin = await createUser({ role: "admin" });
    const p = await createUser({ role: "partenaire" });
    await verif(p._id, { status: "en_cours", registre: { verification: { statut: "a_controler", le: new Date() } } });
    await PartnerOnboarding.create({ userId: p._id, status: "loi_envoyee" });
    expect(await compter("verif_partenaires")).toBe(1);

    const { req, res } = mockReqRes({ user: admin, params: { id: String(p._id) } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(200);
    expect(await compter("verif_partenaires")).toBe(0);
    expect((await PartnerOnboarding.findOne({ userId: p._id }).lean()).status).toBe("retire");
  });

  it("invitation : partenaires de l'ancien circuit invités une fois ; ni Fondateur, ni compte de test, ni simple brouillon", async () => {
    const verifie = await createUser({ role: "partenaire", validationPartenaire: { statut: "valide" } });
    const nonVerifie = await createUser({ role: "partenaire" });
    const fondateur = await createUser({ role: "partenaire", isFounder: true });
    const test = await createUser({ role: "partenaire", isTestAccount: true });
    const brouillon = await createUser({ role: "partenaire" });
    await PartnerOnboarding.create({ userId: verifie._id, status: "soumis" });
    await PartnerOnboarding.create({ userId: nonVerifie._id, status: "loi_envoyee" });
    await PartnerOnboarding.create({ userId: fondateur._id, status: "accord_envoye" });
    await PartnerOnboarding.create({ userId: test._id, status: "soumis" });
    await PartnerOnboarding.create({ userId: brouillon._id, status: "brouillon" });

    const r = await inviterAncienCircuit();
    expect(r).toMatchObject({ invites: 2, ignores: 2, offreFermee: false });
    const notifs = await Notification.find({ user: { $in: [verifie._id, nonVerifie._id, fondateur._id, test._id, brouillon._id] } }).lean();
    expect(notifs.map((n) => String(n.user)).sort()).toEqual([String(verifie._id), String(nonVerifie._id)].sort());
    const nv = notifs.find((n) => String(n.user) === String(nonVerifie._id));
    expect(nv.message).toMatch(/Faites vérifier votre identité/);
    expect(nv.lien).toBe("/partner-onboarding");
    expect(notifs.find((n) => String(n.user) === String(verifie._id)).message).toMatch(/Votre compte est vérifié/);
  });

  it("e-mail d'invitation : ton d'invitation, Espace Pro 12 mois, jamais « documents manquants »", () => {
    const html = partnerDocumentsMissingTemplate("Amina", null, [], "/partner-onboarding", false, false, null, { verifie: false });
    expect(html).toMatch(/se fait désormais entièrement en ligne, en 3 étapes/);
    expect(html).toMatch(/Faites vérifier votre identité/);
    expect(html).toMatch(/Espace Pro offert pendant 12 mois/);
    expect(html).not.toMatch(/manque|incomplet/i);
    const pret = partnerDocumentsMissingTemplate("Amina", null, [], "/partner-onboarding", false, false, null, { verifie: true });
    expect(pret).toMatch(/Adhérer en ligne/);
  });
});
