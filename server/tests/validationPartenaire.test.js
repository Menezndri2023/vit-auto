import { describe, it, expect, vi } from "vitest";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import { documentsExiges, documentsFacultatifs, evaluerPartenaire } from "../services/validationPartenaire.js";
import { checkAndSendPartnerReminders } from "../utils/partnerReminders.js";
import { refusDePublication } from "../utils/publishingGate.js";
import { createUser, createDriverDoc, createVehicleDoc } from "./helpers/fixtures.js";
import { partnerDocumentsMissingTemplate } from "../config/email.js";

// Règle de l'exploitant (2026-10-09) : les pièces exigées dépendent du métier
// et de l'entité du partenaire ; réunies (et le contact confirmé), le
// partenaire est validé et ne reçoit plus aucune relance de documents.
// 13/12/2026 : identité pour TOUS les partenaires, chauffeurs compris (selon
// l'entité), le chauffeur fournit en plus son permis et son CV.
// 31/12/2026 : vérifications allégées — CV jamais exigé, une société ne fait
// vérifier que l'identité de son gérant (permis de ses chauffeurs facultatif).
// 21/12/2026 : registre de commerce facultatif pour PUBLIER, obligatoire pour
// le badge « Entreprise vérifiée » (contrôlé par l'équipe).
const IL_Y_A_10_JOURS = new Date(Date.now() - 10 * 864e5);

describe("documents exigés selon le métier et l'entité", () => {
  it("chauffeur indépendant : identité + permis ; société : identité du gérant seule ; jamais de CV (31/12)", () => {
    expect(documentsExiges({ partnerActivity: "chauffeur", entityType: "particulier" })).toEqual(["contact", "identite", "permis"]);
    expect(documentsExiges({ partnerActivity: "chauffeur", entityType: "professionnel" })).toEqual(["contact", "identite", "permis"]);
    expect(documentsExiges({ partnerActivity: "chauffeur", entityType: "entreprise" })).toEqual(["contact", "identite_representant"]);
    expect(documentsExiges({ partnerActivity: "chauffeur", entityType: "concessionnaire" })).toEqual(["contact", "identite_representant"]);
    expect(documentsExiges({ partnerActivity: "chauffeur", sellerType: "entreprise" })).toEqual(["contact", "identite_representant"]);
    expect(documentsExiges({ partnerActivity: "chauffeur" })).toEqual(["contact", "identite", "permis"]);   // entité non précisée
    // Fiches au mois ou à l'embauche : le CV n'est plus exigé (31/12).
    expect(documentsExiges({ partnerActivity: "chauffeur" }, [{ tarifMois: 6000 }])).toEqual(["contact", "identite", "permis"]);
    expect(documentsExiges({ partnerActivity: "chauffeur", entityType: "entreprise" }, [{ proposeEmploi: true }])).toEqual(["contact", "identite_representant"]);
  });
  it("particulier et professionnel : identité ; entreprise : représentant ; le registre n'est JAMAIS exigé (21/12)", () => {
    expect(documentsExiges({ partnerActivity: "loueur", entityType: "particulier" })).toEqual(["contact", "identite"]);
    expect(documentsExiges({ partnerActivity: "vendeur", entityType: "professionnel" })).toEqual(["contact", "identite"]);
    expect(documentsExiges({ partnerActivity: "loisirs", entityType: "entreprise" })).toEqual(["contact", "identite_representant"]);
    expect(documentsExiges({ partnerActivity: "exportateur", entityType: "concessionnaire" })).toEqual(["contact", "identite_representant"]);
  });
  it("registre proposé comme pièce facultative aux professionnels, entreprises et concessionnaires seulement", () => {
    expect(documentsFacultatifs({ entityType: "particulier" })).toEqual([]);
    expect(documentsFacultatifs({ partnerActivity: "chauffeur" })).toEqual([]);
    for (const entityType of ["professionnel", "entreprise", "concessionnaire"]) {
      expect(documentsFacultatifs({ entityType })).toEqual(["registre"]);
    }
  });
  it("plusieurs métiers : les exigences se cumulent", () => {
    expect(documentsExiges({ partnerActivity: "loueur", partnerActivities: ["chauffeur"], entityType: "particulier" })).toEqual(["contact", "identite", "permis"]);
  });
});

describe("validation automatique", () => {
  it("une entreprise devient validée avec la seule identité de son représentant, SANS registre, et publie (21/12)", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "loueur", entityType: "entreprise", sellerType: "entreprise", emailVerified: true, certificationBadge: "none" });
    expect((await evaluerPartenaire(u._id)).manquants).toEqual(["identite_representant"]);
    await User.updateOne({ _id: u._id }, { $set: { kycStatus: "VERIFIE" } });
    const r = await evaluerPartenaire(u._id);
    expect(r.statut).toBe("valide");
    expect(r.facultatifs).toEqual([{ code: "registre", fournie: false }]);
    expect(r.entrepriseVerifiee).toBe(false);
    const apres = await User.findById(u._id);
    expect(apres.validationPartenaire.mode).toBe("auto");
    expect(refusDePublication(apres)).toBeNull();
    // Le changement de KYC relance aussi l'évaluation en tâche de fond (hook du
    // modèle User) : c'est elle qui peut écrire le message — on l'attend.
    await vi.waitFor(async () => expect(await Notification.exists({ user: u._id, titre: "✅ Compte partenaire validé" })).toBeTruthy(), { timeout: 3000 });
  });

  it("entreprise : une photo de pièce déposée au dossier ne valide plus le représentant (23/12)", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "loueur", entityType: "entreprise", sellerType: "entreprise", emailVerified: true, certificationBadge: "none" });
    await PartnerVerification.create({ userId: u._id, companyName: "Loc Test", companyType: "loueur", country: "MA", documents: { repIdDoc: "https://ik.example/piece.jpg" } });
    await PartnerCertification.create({ userId: u._id, level2: { idFrontDoc: { data: "https://ik.example/recto.jpg" }, selfieDoc: { data: "https://ik.example/selfie.jpg" } } });
    const r = await evaluerPartenaire(u._id);
    expect(r.statut).toBe("a_completer");
    expect(r.manquants).toEqual(["identite_representant"]);
    expect(refusDePublication(await User.findById(u._id))?.code).toBe("CERTIFICATION_REQUIRED");
  });

  it("entreprise déjà validée sans identité vérifiée : reste validée (elle publie) et la vérification lui est demandée", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "loueur", entityType: "entreprise", sellerType: "entreprise", emailVerified: true, certificationBadge: "none",
      validationPartenaire: { statut: "valide", mode: "auto", valideLe: new Date() } });
    const r = await evaluerPartenaire(u._id);
    expect(r.statut).toBe("valide");
    expect(r.manquants).toEqual(["identite_representant"]);
    expect(refusDePublication(await User.findById(u._id))).toBeNull();
  });

  it("badge « Entreprise vérifiée » : jamais au simple dépôt du registre, seulement une fois contrôlé par l'équipe", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "vendeur", entityType: "professionnel", sellerType: "professionnel", emailVerified: true, kycStatus: "VERIFIE" });
    await PartnerCertification.create({ userId: u._id, level1: { registrationDoc: { data: "https://ik.example/rccm.pdf" } } });
    const depose = await evaluerPartenaire(u._id);
    expect(depose.statut).toBe("valide");
    expect(depose.facultatifs).toEqual([{ code: "registre", fournie: true }]);
    expect(depose.entrepriseVerifiee).toBe(false);

    // L'admin coche le critère « licence commerciale » : le hook du dossier réévalue.
    await PartnerVerification.create({ userId: u._id, companyName: "Garage Test", companyType: "concessionnaire", country: "MA", criteria: { businessLicense: { verified: true } } });
    await vi.waitFor(async () => expect((await User.findById(u._id).lean()).validationPartenaire.entrepriseVerifiee).toBe(true), { timeout: 3000 });

    // Dossier suspendu : le badge tombe.
    await PartnerVerification.updateOne({ userId: u._id }, { $set: { status: "suspendu" } });
    expect((await evaluerPartenaire(u._id)).entrepriseVerifiee).toBe(false);
  });

  it("compte validé avec identité + permis + CV : la fiche chauffeur est PUBLIÉE directement (16/12), sauf celles retenues ou retirées par l'admin", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "chauffeur", entityType: "particulier", emailVerified: false, kycStatus: "VERIFIE" });
    const pieces = { cv: "https://ik.example/cv.pdf", licenseDocument: { frontImage: "https://ik.example/permis.jpg" } };
    const enAttente = await createDriverDoc({ owner: u._id, status: "pending", ...pieces });
    const retenue = await createDriverDoc({ owner: u._id, status: "pending", retenuParAdmin: true, ...pieces });
    const rejetee = await createDriverDoc({ owner: u._id, status: "rejected", ...pieces });
    expect((await evaluerPartenaire(u._id)).manquants).toEqual(["contact"]);
    const Driver = (await import("../models/Driver.js")).default;
    // Dossier incomplet (contact non confirmé) : rien n'est publié.
    expect((await Driver.findById(enAttente._id).lean()).status).toBe("pending");
    await User.updateOne({ _id: u._id }, { $set: { emailVerified: true } });
    expect((await evaluerPartenaire(u._id)).statut).toBe("valide");
    const publiee = await Driver.findById(enAttente._id).lean();
    expect(publiee.status).toBe("approved");
    expect(publiee.publieAutoLe).toBeInstanceOf(Date);
    expect((await Driver.findById(retenue._id).lean()).status).toBe("pending");
    expect((await Driver.findById(rejetee._id).lean()).status).toBe("rejected");
    const msg = await Notification.findOne({ user: u._id, titre: "✅ Compte partenaire validé" }).lean();
    expect(msg?.message).toContain("votre profil chauffeur est en ligne");
  });

  it("société de transport : identité du gérant seule, fiche SANS permis, CV, photo ni papiers publiée (31/12, vérifications allégées)", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "chauffeur", entityType: "entreprise", sellerType: "entreprise", emailVerified: true });
    const Driver = (await import("../models/Driver.js")).default;
    const fiche = await createDriverDoc({ owner: u._id, status: "pending", firstName: "Karim", lastName: "Salarié",
      cv: null, profilePhoto: null, proposeEmploi: true, licenseDocument: { frontImage: null } });
    expect((await evaluerPartenaire(u._id)).manquants).toEqual(["identite_representant"]);
    expect((await Driver.findById(fiche._id).lean()).status).toBe("pending");
    await User.updateOne({ _id: u._id }, { $set: { kycStatus: "VERIFIE" } });
    const r = await evaluerPartenaire(u._id);
    expect(r.statut).toBe("valide");
    expect(r.exiges).toEqual(["contact", "identite_representant"]);
    expect((await Driver.findById(fiche._id).lean()).status).toBe("approved");
  });

  it("chauffeur indépendant : le permis reste exigé, la fiche sans permis n'est pas publiée", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "chauffeur", entityType: "particulier", emailVerified: true, kycStatus: "VERIFIE" });
    const Driver = (await import("../models/Driver.js")).default;
    const fiche = await createDriverDoc({ owner: u._id, status: "pending", cv: null, licenseDocument: { frontImage: null } });
    const r = await evaluerPartenaire(u._id);
    expect(r.statut).toBe("a_completer");
    expect(r.manquants).toEqual(["permis"]);
    expect((await Driver.findById(fiche._id).lean()).status).toBe("pending");
  });
});

describe("relances de documents", () => {
  it("une seule relance, avec les pièces propres au partenaire, sans doublon d'e-mail ; aucune au partenaire validé et complet", async () => {
    const chauffeur = await createUser({ role: "partenaire", partnerActivity: "chauffeur", entityType: "particulier", emailVerified: true, createdAt: IL_Y_A_10_JOURS });
    const valide = await createUser({ role: "partenaire", isFounder: true, partnerActivity: "loueur", entityType: "particulier", emailVerified: true, kycStatus: "VERIFIE", createdAt: IL_Y_A_10_JOURS });
    const test = await createUser({ role: "partenaire", isTestAccount: true, partnerActivity: "loueur", entityType: "particulier", createdAt: IL_Y_A_10_JOURS });
    await checkAndSendPartnerReminders();

    const notifs = await Notification.find({ user: chauffeur._id, type: "dossier_partenaire" }).lean();
    expect(notifs).toHaveLength(1);
    expect(notifs[0].message).toContain("Permis de conduire");
    // Sans fiche proposée au mois ou à l'embauche, le CV n'est pas réclamé (24/12/2026).
    expect(notifs[0].message).not.toContain("CV");
    expect(notifs[0].message).toContain("Pièce d'identité et selfie");   // identité pour tous (13/12)
    expect(notifs[0].message).not.toMatch(/registre|RCCM|représentant/i);
    expect(notifs[0].skipEmail).toBe(true);   // l'e-mail dédié part seul, pas en double
    expect(await Notification.exists({ user: valide._id, type: "dossier_partenaire" })).toBeNull();
    expect(await Notification.exists({ user: test._id, type: "dossier_partenaire" })).toBeNull();
  });

  it("badge « Entreprise vérifiée » : UNE seule relance au professionnel validé sans registre, 3 jours après sa validation, jamais au particulier ni à qui l'a déposé (21/12)", async () => {
    const pro = await createUser({ role: "partenaire", partnerActivity: "loueur", entityType: "entreprise", sellerType: "entreprise", emailVerified: true, kycStatus: "VERIFIE", createdAt: IL_Y_A_10_JOURS });
    const recent = await createUser({ role: "partenaire", partnerActivity: "loueur", entityType: "professionnel", sellerType: "professionnel", emailVerified: true, kycStatus: "VERIFIE" });
    const avecRegistre = await createUser({ role: "partenaire", partnerActivity: "vendeur", entityType: "professionnel", sellerType: "professionnel", emailVerified: true, kycStatus: "VERIFIE", createdAt: IL_Y_A_10_JOURS });
    await PartnerCertification.create({ userId: avecRegistre._id, level1: { registrationDoc: { data: "https://ik.example/rccm.pdf" } } });
    const particulier = await createUser({ role: "partenaire", partnerActivity: "loueur", entityType: "particulier", emailVerified: true, kycStatus: "VERIFIE", createdAt: IL_Y_A_10_JOURS });
    // Validés il y a 10 jours (le récent : aujourd'hui).
    await evaluerPartenaire(pro._id); await evaluerPartenaire(avecRegistre._id); await evaluerPartenaire(particulier._id); await evaluerPartenaire(recent._id);
    await User.updateMany({ _id: { $in: [pro._id, avecRegistre._id, particulier._id] } }, { $set: { "validationPartenaire.valideLe": IL_Y_A_10_JOURS } });

    // Mise en service le 21/12/2026 : rien avant 3 jours après cette date.
    process.env.RELANCE_BADGE_DEBUT = new Date().toISOString();
    await checkAndSendPartnerReminders();
    expect(await Notification.exists({ user: pro._id, titre: /Entreprise vérifiée/ })).toBeNull();
    process.env.RELANCE_BADGE_DEBUT = IL_Y_A_10_JOURS.toISOString();
    for (let i = 0; i < 3; i++) await checkAndSendPartnerReminders();
    delete process.env.RELANCE_BADGE_DEBUT;

    const notifs = await Notification.find({ user: pro._id }).lean();
    const badge = notifs.filter((n) => /Entreprise vérifiée/.test(n.titre));
    expect(badge).toHaveLength(1);
    expect(badge[0].message).toMatch(/registre de commerce/);
    expect(badge[0].message).not.toMatch(/facultati/i);
    expect(badge[0].lien).toBe("/vendor/dossier");
    expect((await User.findById(pro._id).lean()).validationPartenaire.relanceBadge).toBeInstanceOf(Date);
    for (const u of [recent, avecRegistre, particulier]) {
      expect(await Notification.exists({ user: u._id, titre: /Entreprise vérifiée/ })).toBeNull();
    }
  });

  it("première annonce : UNE relance au partenaire validé qui n'a rien publié, 3 jours après sa validation, bouton de son métier (lot C, 21/12)", async () => {
    const opts = { role: "partenaire", entityType: "particulier", sellerType: "particulier", emailVerified: true, kycStatus: "VERIFIE", createdAt: IL_Y_A_10_JOURS };
    const loisirs = await createUser({ ...opts, partnerActivity: "loisirs" });
    const avecAnnonce = await createUser({ ...opts, partnerActivity: "loueur" });
    await createVehicleDoc({ owner: avecAnnonce._id });
    const recent = await createUser({ ...opts, partnerActivity: "loueur", createdAt: new Date() });
    const incomplet = await createUser({ ...opts, partnerActivity: "chauffeur", kycStatus: "EN_ATTENTE" });
    for (const u of [loisirs, avecAnnonce, recent, incomplet]) await evaluerPartenaire(u._id);
    await User.updateMany({ _id: { $in: [loisirs._id, avecAnnonce._id] } }, { $set: { "validationPartenaire.valideLe": IL_Y_A_10_JOURS } });

    // Jamais avant 3 jours après la mise en service.
    process.env.RELANCE_PREMIERE_ANNONCE_DEBUT = new Date().toISOString();
    await checkAndSendPartnerReminders();
    expect(await Notification.exists({ user: loisirs._id, titre: /première annonce/ })).toBeNull();
    process.env.RELANCE_PREMIERE_ANNONCE_DEBUT = IL_Y_A_10_JOURS.toISOString();
    for (let i = 0; i < 3; i++) await checkAndSendPartnerReminders();
    delete process.env.RELANCE_PREMIERE_ANNONCE_DEBUT;

    const relances = await Notification.find({ user: loisirs._id, titre: /première annonce/ }).lean();
    expect(relances).toHaveLength(1);
    expect(relances[0].type).toBe("system");
    expect(relances[0].lien).toBe("/vendor/submit-activity");
    expect(relances[0].message).toMatch(/votre première activité/);
    expect(relances[0].skipEmail).toBe(true);
    expect((await User.findById(loisirs._id).lean()).validationPartenaire.relancePremiereAnnonce).toBeInstanceOf(Date);
    for (const u of [avecAnnonce, recent, incomplet]) {
      expect(await Notification.exists({ user: u._id, titre: /première annonce/ })).toBeNull();
    }

    // E-mail : invitation avec le bouton du métier, nom échappé.
    const html = partnerDocumentsMissingTemplate("<b>Awa</b>", null, [], "/vendor/submit-activity", false, false, { libelle: "votre première activité", bouton: "Publier une activité" });
    expect(html).toMatch(/Votre compte est prêt/);
    expect(html).toMatch(/Publier une activité →/);
    expect(html).toContain("/vendor/submit-activity");
    expect(html).not.toContain("<b>Awa</b>");
  });

  it("trois relances au plus pour la même liste de pièces ; le compteur repart quand la liste change", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "chauffeur", entityType: "particulier", emailVerified: true, createdAt: IL_Y_A_10_JOURS });
    for (let i = 0; i < 5; i++) {
      await checkAndSendPartnerReminders();
      await User.updateOne({ _id: u._id }, { $set: { "validationPartenaire.relances.derniere": IL_Y_A_10_JOURS } });
    }
    expect(await Notification.countDocuments({ user: u._id, type: "dossier_partenaire" })).toBe(3);

    await User.updateOne({ _id: u._id }, { $set: { kycStatus: "VERIFIE" } });   // il reste le permis
    await checkAndSendPartnerReminders();
    const derniere = await Notification.findOne({ user: u._id, type: "dossier_partenaire" }).sort({ createdAt: -1 }).lean();
    expect(await Notification.countDocuments({ user: u._id, type: "dossier_partenaire" })).toBe(4);
    expect(derniere.message).toContain("Permis de conduire");
    expect(derniere.message).not.toContain("Pièce d'identité");
    expect(derniere.message).not.toMatch(/registre/i);   // facultatif : jamais relancé
  });
});
