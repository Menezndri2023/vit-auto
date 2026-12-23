import { describe, it, expect, vi, beforeEach } from "vitest";

// Décision de l'exploitant (13/12/2026) : vérification d'identité exigée de
// TOUS les partenaires, chauffeurs compris. Un partenaire DÉJÀ validé n'est
// pas rétrogradé ni dépublié : la pièce lui est DEMANDÉE (application, e-mail,
// WhatsApp), 3 relances au plus.
const envois = vi.hoisted(() => ({ emails: [], whatsapp: [] }));
vi.mock("../queue/index.js", async (orig) => {
  const vrai = await orig();
  return {
    ...vrai,
    dispatch: {
      ...vrai.dispatch,
      partnerDocumentsMissing: vi.fn(async (to, userId, data) => { envois.emails.push({ to, userId, data }); }),
      nouvelleDemandePartenaire: vi.fn(async (partnerId, args) => { envois.whatsapp.push({ partnerId: String(partnerId), ...args }); }),
    },
  };
});

const { default: User } = await import("../models/User.js");
const { default: Notification } = await import("../models/Notification.js");
const { evaluerPartenaire } = await import("../services/validationPartenaire.js");
const { checkAndSendPartnerReminders, relancerValidation } = await import("../utils/partnerReminders.js");
const { refusDePublication } = await import("../utils/publishingGate.js");
const { partnerDocumentsMissingTemplate } = await import("../config/email.js");
const { createUser, createDriverDoc } = await import("./helpers/fixtures.js");

const IL_Y_A_10_JOURS = new Date(Date.now() - 10 * 864e5);
beforeEach(() => { envois.emails.length = 0; envois.whatsapp.length = 0; });

// Le chauffeur réel du 13/12 : validé (ancienne règle), fiche publiée, aucune
// vérification d'identité.
async function chauffeurDejaValide() {
  const u = await createUser({
    role: "partenaire", partnerActivity: "chauffeur", entityType: "particulier", sellerType: "particulier",
    emailVerified: true, phone: "+212600000777", createdAt: IL_Y_A_10_JOURS,
    validationPartenaire: { statut: "valide", mode: "auto", valideLe: IL_Y_A_10_JOURS },
  });
  const fiche = await createDriverDoc({ owner: u._id, status: "approved", cv: "https://ik.example/cv.pdf", licenseDocument: { frontImage: "https://ik.example/permis.jpg" } });
  return { u, fiche };
}

describe("identité pour tous — partenaire déjà validé", () => {
  it("reste validé (publication ouverte, fiche en ligne) ; l'identité lui est demandée", async () => {
    const { u, fiche } = await chauffeurDejaValide();
    const r = await evaluerPartenaire(u._id);
    expect(r).toMatchObject({ statut: "valide", manquants: ["identite"] });
    const apres = await User.findById(u._id).lean();
    expect(apres.validationPartenaire).toMatchObject({ statut: "valide", mode: "auto", manquants: ["identite"] });
    expect(refusDePublication(apres)).toBeNull();
    const Driver = (await import("../models/Driver.js")).default;
    expect((await Driver.findById(fiche._id).lean()).status).toBe("approved");
  });

  it("demande sur les trois canaux, avec « compte actif », au plus trois fois", async () => {
    const { u } = await chauffeurDejaValide();
    for (let i = 0; i < 5; i++) {
      await checkAndSendPartnerReminders();
      await User.updateOne({ _id: u._id }, { $set: { "validationPartenaire.relances.derniere": IL_Y_A_10_JOURS } });
    }
    const notifs = await Notification.find({ user: u._id, type: "dossier_partenaire" }).lean();
    expect(notifs).toHaveLength(3);
    expect(notifs[0].titre).toBe("📋 Pièce demandée — votre compte reste actif");
    expect(notifs[0].message).toContain("Pièce d'identité et selfie");
    expect(notifs[0].message).toContain("Votre compte reste actif et vos offres restent en ligne");
    expect(notifs[0].lien).toBe("/kyc");
    const mails = envois.emails.filter((e) => e.userId === String(u._id));
    expect(mails).toHaveLength(3);
    expect(mails[0].data).toMatchObject({ compteActif: true, missingDocs: ["Pièce d'identité et selfie (vérification d'identité)"] });
    const wa = envois.whatsapp.filter((w) => w.partnerId === String(u._id));
    expect(wa).toHaveLength(3);
    expect(wa[0]).toMatchObject({ demande: "une pièce à compléter dans votre dossier", reference: "Mon dossier" });
    expect(wa[0].detail).toContain("votre compte reste actif");
    expect((await User.findById(u._id).lean()).validationPartenaire.statut).toBe("valide");
  });

  it("une fois l'identité vérifiée : plus rien n'est demandé", async () => {
    const { u } = await chauffeurDejaValide();
    await User.updateOne({ _id: u._id }, { $set: { kycStatus: "VERIFIE" } });
    expect((await evaluerPartenaire(u._id)).manquants).toEqual([]);
    await checkAndSendPartnerReminders();
    expect(await Notification.exists({ user: u._id, type: "dossier_partenaire" })).toBeNull();
    expect(envois.whatsapp).toHaveLength(0);
  });

  it("relance manuelle de l'admin : possible pour un validé à qui une pièce manque", async () => {
    const { u } = await chauffeurDejaValide();
    const r = await relancerValidation(u._id);
    expect(r.missingDocs).toEqual(["Pièce d'identité et selfie (vérification d'identité)"]);
    expect(envois.whatsapp).toHaveLength(1);
  });
});

describe("identité pour tous — nouveau partenaire", () => {
  it("un chauffeur nouveau n'est validé qu'avec son identité vérifiée ; sans elle, relance classique (sans WhatsApp)", async () => {
    const u = await createUser({ role: "partenaire", partnerActivity: "chauffeur", entityType: "particulier", emailVerified: true, createdAt: IL_Y_A_10_JOURS });
    await createDriverDoc({ owner: u._id, status: "pending", cv: "https://ik.example/cv.pdf", licenseDocument: { frontImage: "https://ik.example/permis.jpg" } });
    expect(await evaluerPartenaire(u._id)).toMatchObject({ statut: "a_completer", manquants: ["identite"] });
    await checkAndSendPartnerReminders();
    const n = await Notification.findOne({ user: u._id, type: "dossier_partenaire" }).lean();
    expect(n.titre).toBe("📋 Dossier partenaire incomplet");
    expect(envois.emails.find((e) => e.userId === String(u._id)).data.compteActif).toBe(false);
    expect(envois.whatsapp).toHaveLength(0);
    await User.updateOne({ _id: u._id }, { $set: { kycStatus: "VERIFIE" } });
    expect((await evaluerPartenaire(u._id)).statut).toBe("valide");
  });

  // 23/12/2026 : trois relances partaient vers notre propre adresse de démonstration.
  it("le compte de démonstration n'est jamais relancé", async () => {
    const u = await createUser({ role: "partenaire", email: "demonstration@vit-auto.com", emailVerified: true, createdAt: IL_Y_A_10_JOURS });
    await checkAndSendPartnerReminders();
    expect(await Notification.exists({ user: u._id, type: "dossier_partenaire" })).toBeNull();
    expect(envois.emails.filter((e) => e.userId === String(u._id))).toHaveLength(0);
  });

  it("e-mail : la variante « compte actif » ne parle pas de dossier en attente", () => {
    const actif = partnerDocumentsMissingTemplate("Isaac", null, ["Pièce d'identité et selfie"], "/kyc", true);
    expect(actif).toContain("Votre compte reste actif et vos offres restent en ligne");
    expect(actif).toContain("Pièce demandée pour votre dossier");
    expect(actif).not.toContain("en attente de vérification");
    const classique = partnerDocumentsMissingTemplate("Isaac", null, ["CV"], "/vendor", false);
    expect(classique).toContain("en attente de vérification");
  });
});
