import { describe, it, expect } from "vitest";

// CRM lot 2 (20/12/2026) : journée de l'équipe (en retard / aujourd'hui / 7 jours),
// file des prospects à appeler, clôture d'une tâche en une fois.
const { journee, compteurTaches, aContacter } = await import("../services/crmTaches.js");
const { ACTION_RELANCE_AUTO } = await import("../services/campagneRecrutement.js");
const { adminSuivi } = await import("../controllers/partnerCrmController.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { createUser } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const MAINTENANT = new Date("2026-12-21T09:00:00Z");
const J = (n, h = 10) => new Date(Date.UTC(2026, 11, 21 + n, h));
const fiche = (n, extra = {}) => PartnerCrm.create({ entreprise: `E${n}`, pays: "MA", ville: "Rabat", secteur: "Chauffeur privé", ...extra });

describe("CRM — tâches et relances", () => {
  it("journée : retards, aujourd'hui (priorité haute d'abord), 7 jours ; abandons, relances automatiques et lointain exclus", async () => {
    const admin = await createUser({ role: "admin" });
    await fiche(1, { prochaineAction: "Appeler", nextFollowUpDate: J(-2) });
    await fiche(2, { prochaineAction: "Rappeler", nextFollowUpDate: J(0, 15), priority: "low" });
    await fiche(3, { prochaineAction: "RDV", nextFollowUpDate: J(0, 8), priority: "high", assignedTo: admin._id });
    await fiche(4, { prochaineAction: "Devis", nextFollowUpDate: J(5) });
    await fiche(5, { prochaineAction: "Trop loin", nextFollowUpDate: J(9) });
    await fiche(6, { statut: "ABANDONNE", prochaineAction: "x", nextFollowUpDate: J(-1) });
    // Relance automatique pas encore partie : pas une tâche ; une fois partie (envoi2At), l'appel en est une.
    await fiche(7, { prochaineAction: ACTION_RELANCE_AUTO, nextFollowUpDate: J(-1), campagne: { envoi1At: J(-6) } });
    await fiche(8, { prochaineAction: "Appeler (pas de réponse aux e-mails)", nextFollowUpDate: J(0), campagne: { envoi1At: J(-9), envoi2At: J(-3) } });

    const j = await journee({ maintenant: MAINTENANT });
    expect(j.enRetard.map((f) => f.entreprise)).toEqual(["E1"]);
    expect(j.aujourdhui.map((f) => f.entreprise)).toEqual(["E3", "E8", "E2"]);
    expect(j.aVenir.map((f) => f.entreprise)).toEqual(["E4"]);
    expect(j.compteurs).toEqual({ enRetard: 1, aujourdhui: 3, aVenir: 1 });
    expect(await compteurTaches({ maintenant: MAINTENANT })).toBe(4);

    const miennes = await journee({ maintenant: MAINTENANT, adminId: admin._id, responsable: "moi" });
    expect(miennes.aujourdhui.map((f) => f.entreprise)).toEqual(["E3"]);
    expect(miennes.aujourdhui[0].assignedTo).toMatchObject({ firstName: admin.firstName });
  });

  it("file à contacter : sans e-mail, avec numéro, jamais contactés ; mobiles puis priorité puis avis", async () => {
    await fiche(1, { contactTel: "+212522000000", canalConseille: "phone", priority: "high", avisGoogle: 900 });
    await fiche(2, { contactTel: "+212661000000", canalConseille: "whatsapp", priority: "low", avisGoogle: 5 });
    await fiche(3, { contactTel: "+212662000000", canalConseille: "whatsapp", priority: "high", avisGoogle: 10 });
    await fiche(4, { contactTel: "+212663000000", canalConseille: "whatsapp", priority: "medium", avisGoogle: 50 });
    await fiche(5, { contactTel: "+212664000000", contactEmail: "a@b.ma" });          // la campagne s'en charge
    await fiche(6, { contactTel: "+212665000000", statut: "CONTACTE" });               // déjà contacté
    await fiche(7, {});                                                               // aucun numéro
    await fiche(9, { contactTel: "+212667000000", prochaineAction: "Appeler", nextFollowUpDate: J(1) }); // tâche déjà prévue
    await fiche(8, { contactTel: "+212666000000", secteur: "Loisirs", canalConseille: "whatsapp" });

    const r = await aContacter({});
    expect(r.fiches.map((f) => f.entreprise)).toEqual(["E3", "E4", "E8", "E2", "E1"]);
    expect(r.total).toBe(5);
    expect(r.parMetier).toEqual([{ metier: "Chauffeur privé", n: 4 }, { metier: "Loisirs", n: 1 }]);
    const loisirs = await aContacter({ metier: "Loisirs" });
    expect(loisirs.fiches.map((f) => f.entreprise)).toEqual(["E8"]);
    expect(loisirs.parMetier).toHaveLength(2); // les compteurs par métier restent complets
    expect((await aContacter({ parPage: 2, page: 3 })).fiches.map((f) => f.entreprise)).toEqual(["E1"]);
  });

  it("clôture : échange au journal, Lead → Contacté, prochaine action remplacée ou effacée, abandon motivé", async () => {
    const admin = await createUser({ role: "admin" });
    const f = await fiche(1, { contactTel: "+212661000000", prochaineAction: "Appeler", nextFollowUpDate: J(0) });

    let { req, res } = mockReqRes({ user: admin, params: { id: String(f._id) }, body: { canal: "whatsapp", resume: "Intéressé, rappeler jeudi", prochaineAction: "Rappeler", nextFollowUpDate: "2026-12-24" } });
    await adminSuivi(req, res);
    expect(res.body).toMatchObject({ success: true, statut: "CONTACTE", prochaineAction: "Rappeler" });
    let d = await PartnerCrm.findById(f._id).lean();
    expect(d.echanges.at(-1)).toMatchObject({ canal: "whatsapp", resume: "Intéressé, rappeler jeudi" });
    expect(d.lastContactChannel).toBe("whatsapp");
    expect(d.statusHistory.at(-1).statut).toBe("CONTACTE");

    ({ req, res } = mockReqRes({ user: admin, params: { id: String(f._id) }, body: { resume: "Rendez-vous fixé", statut: "INTERESSE" } }));
    await adminSuivi(req, res);
    d = await PartnerCrm.findById(f._id).lean();
    expect(d).toMatchObject({ statut: "INTERESSE", prochaineAction: "", nextFollowUpDate: null });

    // Refus : action sans échéance, abandon sans motif, résumé vide.
    for (const body of [{ resume: "x", prochaineAction: "Rappeler" }, { resume: "x", statut: "ABANDONNE" }, { resume: " " }, { resume: "x", canal: "fax" }]) {
      ({ req, res } = mockReqRes({ user: admin, params: { id: String(f._id) }, body }));
      await adminSuivi(req, res);
      expect(res.statusCode).toBe(400);
    }
    ({ req, res } = mockReqRes({ user: admin, params: { id: String(f._id) }, body: { resume: "Pas intéressé", statut: "ABANDONNE", motif: "Travaille déjà avec une autre plateforme", prochaineAction: "x", nextFollowUpDate: "2026-12-30" } }));
    await adminSuivi(req, res);
    d = await PartnerCrm.findById(f._id).lean();
    expect(d).toMatchObject({ statut: "ABANDONNE", motifAbandon: "Travaille déjà avec une autre plateforme", prochaineAction: "", nextFollowUpDate: null });
  });
});
