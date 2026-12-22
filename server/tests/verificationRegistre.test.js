import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PDFDocument } from "pdf-lib";

// Lot C2 (22/12/2026) : vérification automatique du registre de commerce.
// Le registre officiel français est SIMULÉ (aucun appel réseau en test).
const reg = await import("../services/verificationRegistre.js");
const { deposerMaPiece, adminToggleCriterion, adminDecisionRegistre } = await import("../controllers/partnerVerificationController.js");
const { default: PartnerVerification } = await import("../models/PartnerVerification.js");
const { default: Notification } = await import("../models/Notification.js");
const { evaluerPartenaire } = await import("../services/validationPartenaire.js");
const { createUser } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const SIREN = "552081317"; // clé de Luhn valide

async function pdfDataUri({ producteur = "Infogreffe" } = {}) {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.setProducer(producteur);
  pdf.setCreationDate(new Date("2026-12-01T10:00:00Z"));
  pdf.setModificationDate(new Date("2026-12-01T10:00:00Z"));
  return "data:application/pdf;base64," + Buffer.from(await pdf.save({ updateFieldAppearances: false })).toString("base64");
}

// Réponse de recherche-entreprises.api.gouv.fr (forme réelle, relevée le 22/12/2026).
const reponseOfficielle = ({ etat = "A", nom = "VIT LOCATION", dirigeants } = {}) => ({
  results: [{
    siren: SIREN, nom_complet: `${nom} (VL)`, nom_raison_sociale: nom, sigle: "VL", etat_administratif: etat,
    date_creation: "2019-03-01", date_fermeture: etat === "A" ? null : "2025-01-01",
    siege: { libelle_commune: "NICE" }, complements: { est_entrepreneur_individuel: false },
    dirigeants: dirigeants || [{ nom: "MARTIN", prenoms: "CLAIRE ANNE", qualite: "Gérant", date_de_naissance: "1985-06", type_dirigeant: "personne physique" }],
  }],
});
let reponse;
const fetchSimule = vi.fn(async () => (reponse instanceof Error ? Promise.reject(reponse) : { ok: true, status: 200, json: async () => reponse }));

beforeEach(() => { reponse = reponseOfficielle(); fetchSimule.mockClear(); vi.stubGlobal("fetch", fetchSimule); });
afterEach(() => { vi.unstubAllGlobals(); });

const partenaireFR = (extra = {}) => createUser({
  role: "partenaire", entityType: "entreprise", sellerType: "entreprise", partnerActivity: "loueur", country: "FR",
  firstName: "Claire", lastName: "Martin", kycStatus: "VERIFIE", emailVerified: true,
  kycOcrData: { firstName: "CLAIRE", lastName: "MARTIN", birthDate: new Date("1985-06-14T00:00:00Z") },
  ...extra,
});

async function deposer(user, numeros, fichier) {
  const { req, res } = mockReqRes({ user, body: { code: "registre", fichier: fichier || await pdfDataUri(), numeros } });
  await deposerMaPiece(req, res);
  return res;
}

// La vérification part en arrière-plan : on attend son verdict.
async function verdict(userId) {
  for (let i = 0; i < 100; i++) {
    const pv = await PartnerVerification.findOne({ userId }).lean();
    const s = pv?.registre?.verification?.statut;
    if (s && s !== "en_cours") return pv;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error("vérification jamais terminée");
}
const ctrl = (pv, code) => pv.registre.verification.controles.find((c) => c.code === code);

describe("Vérification du registre — briques", () => {
  it("SIREN : clé de Luhn ; SIRET ramené au SIREN", () => {
    expect(reg.sirenValide(SIREN)).toBe(true);
    expect(reg.sirenValide("552081318")).toBe(false);
    expect(reg.sirenValide("12345")).toBe(false);
    expect(reg.normaliserNumeros({ siren: "552 081 317 00011" }).siren).toBe(SIREN);
  });

  it("ICE : 15 chiffres et clé de contrôle (divisible par 97)", () => {
    expect(reg.iceValide("001561191000066")).toBe(true);   // exemple officiel python-stdnum
    expect(reg.iceValide("001561191000067")).toBe(false);
    expect(reg.iceValide("00156119100006")).toBe(false);
  });

  it("numéros exigés selon le pays", () => {
    expect(reg.numerosManquants("FR", reg.normaliserNumeros({ denomination: "X" }))).toMatch(/SIREN/);
    expect(reg.numerosManquants("MA", reg.normaliserNumeros({ denomination: "X", rc: "12345" }))).toMatch(/ICE/);
    expect(reg.numerosManquants("MA", reg.normaliserNumeros({ denomination: "X", rc: "12345", ice: "001561191000066" }))).toBeNull();
    expect(reg.numerosManquants("FR", reg.normaliserNumeros({ siren: SIREN }))).toMatch(/dénomination/);
  });

  it("dénominations et personnes comparées sans accents ni forme juridique", () => {
    expect(reg.memeDenomination("Vit Location SARL", "VIT LOCATION")).toBe(true);
    expect(reg.memeDenomination("Électricité de France", "ELECTRICITE DE FRANCE")).toBe(true);
    expect(reg.memeDenomination("Garage du Port", "VIT LOCATION")).toBe(false);
    const d = { nom: "MARTIN", prenoms: "CLAIRE ANNE", naissance: "1985-06" };
    expect(reg.memePersonne({ nom: "Martin", prenom: "Claire", naissance: new Date("1985-06-14") }, d)).toEqual({ ok: true, naissance: true });
    expect(reg.memePersonne({ nom: "Martin", prenom: "Claire", naissance: new Date("1990-01-01") }, d).ok).toBe(false);
    expect(reg.memePersonne({ nom: "Martin", prenom: "Paul" }, d).ok).toBe(false);
  });

  it("registre officiel injoignable : erreur rendue, jamais levée", async () => {
    const r = await reg.consulterRegistreFR(SIREN, async () => { throw new Error("ECONNRESET"); });
    expect(r.erreur).toMatch(/injoignable/);
  });
});

describe("Vérification du registre — dépôt et décision automatique", () => {
  it("dépôt sans numéro refusé, avec un message clair", async () => {
    const p = await partenaireFR();
    const res = await deposer(p, { denomination: "VIT LOCATION" });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("REGISTRE_NUMERO_REQUIS");
    expect(await PartnerVerification.exists({ userId: p._id })).toBeFalsy();
  });

  it("France, tout concorde : badge attribué automatiquement, partenaire et admin prévenus", async () => {
    const p = await partenaireFR();
    const admin = await createUser({ role: "admin" });
    const res = await deposer(p, { siren: SIREN, denomination: "Vit Location SARL" });
    expect(res.statusCode).toBe(200);
    const pv = await verdict(p._id);
    expect(fetchSimule).toHaveBeenCalledWith(expect.stringContaining(`q=${SIREN}`), expect.anything());
    expect(pv.registre.verification.statut).toBe("auto_valide");
    expect(pv.registre.verification.controles.filter((c) => c.ok === false)).toEqual([]);
    expect(ctrl(pv, "representant").detail).toMatch(/date de naissance concordante/);
    expect(pv.criteria.businessLicense.verified).toBe(true);
    expect(pv.criteria.businessLicense.verifiedBy).toBeNull();
    const ev = await evaluerPartenaire(p._id);
    expect(ev.entrepriseVerifiee).toBe(true);
    expect(ev.registre).toEqual({ statut: "auto_valide", motif: null });
    // Prévenus juste après l'enregistrement du verdict.
    await vi.waitFor(async () => {
      expect(await Notification.exists({ user: p._id, message: /badge « Entreprise vérifiée »/ })).toBeTruthy();
      expect(await Notification.exists({ user: admin._id, titre: /attribué automatiquement/ })).toBeTruthy();
    }, { timeout: 3000 });
  });

  it("le déposant n'est pas dirigeant : pas de badge, file de l'admin", async () => {
    reponse = reponseOfficielle({ dirigeants: [{ nom: "DURAND", prenoms: "PAUL", type_dirigeant: "personne physique" }] });
    const p = await partenaireFR();
    const admin = await createUser({ role: "admin" });
    await deposer(p, { siren: SIREN, denomination: "VIT LOCATION" });
    const pv = await verdict(p._id);
    expect(pv.registre.verification.statut).toBe("a_controler");
    expect(ctrl(pv, "representant").ok).toBe(false);
    expect(pv.criteria.businessLicense.verified).not.toBe(true);
    expect((await evaluerPartenaire(p._id)).entrepriseVerifiee).toBe(false);
    await vi.waitFor(async () => {
      expect(await Notification.exists({ user: admin._id, titre: "Registre de commerce à contrôler", message: /dirigeant/ })).toBeTruthy();
    }, { timeout: 3000 });
  });

  it("entreprise fermée, dénomination différente, identité non vérifiée : chacun en rouge", async () => {
    reponse = reponseOfficielle({ etat: "C", nom: "GARAGE DU PORT" });
    const p = await partenaireFR({ kycStatus: "EN_ATTENTE" });
    await deposer(p, { siren: SIREN, denomination: "VIT LOCATION" });
    const pv = await verdict(p._id);
    expect(pv.registre.verification.statut).toBe("a_controler");
    expect(ctrl(pv, "officiel").ok).toBe(false);
    expect(ctrl(pv, "denomination").ok).toBe(false);
    expect(ctrl(pv, "identite").ok).toBe(false);
  });

  it("PDF passé par un logiciel de retouche : pas de badge automatique", async () => {
    const p = await partenaireFR();
    await deposer(p, { siren: SIREN, denomination: "VIT LOCATION" }, await pdfDataUri({ producteur: "Adobe Photoshop 25.0" }));
    const pv = await verdict(p._id);
    expect(ctrl(pv, "retouche").ok).toBe(false);
    expect(pv.registre.verification.statut).toBe("a_controler");
  });

  it("numéro absent de la lecture du document : pas de badge automatique", async () => {
    const p = await partenaireFR();
    const { req, res } = mockReqRes({ user: p, body: { code: "registre", fichier: await pdfDataUri(), numeros: { siren: SIREN, denomination: "VIT LOCATION" }, texteLu: "EXTRAIT KBIS RCS NICE 999 888 777" } });
    await deposerMaPiece(req, res);
    const pv = await verdict(p._id);
    expect(ctrl(pv, "lecture").ok).toBe(false);
    expect(pv.registre.verification.statut).toBe("a_controler");
  });

  it("registre officiel injoignable : file de l'admin, puis relance qui aboutit", async () => {
    reponse = new Error("ECONNRESET");
    const p = await partenaireFR();
    const admin = await createUser({ role: "admin" });
    await deposer(p, { siren: SIREN, denomination: "VIT LOCATION" });
    let pv = await verdict(p._id);
    expect(pv.registre.verification.statut).toBe("a_controler");
    expect(ctrl(pv, "officiel").ok).toBeNull();

    reponse = reponseOfficielle();
    const { req, res } = mockReqRes({ user: admin, params: { userId: String(p._id) }, body: { decision: "relancer" } });
    await adminDecisionRegistre(req, res);
    expect(res.statusCode).toBe(200);
    pv = await PartnerVerification.findOne({ userId: p._id }).lean();
    expect(pv.registre.verification.statut).toBe("auto_valide");
  });

  it("même SIREN déjà déclaré par un autre compte : doublon signalé", async () => {
    const a = await partenaireFR();
    await deposer(a, { siren: SIREN, denomination: "VIT LOCATION" });
    await verdict(a._id);
    const b = await partenaireFR({ firstName: "Paul", lastName: "Durand", kycOcrData: { firstName: "PAUL", lastName: "DURAND" } });
    await deposer(b, { siren: SIREN, denomination: "VIT LOCATION" });
    const pv = await verdict(b._id);
    expect(ctrl(pv, "doublon").ok).toBe(false);
    expect(pv.registre.verification.statut).toBe("a_controler");
  });

  it("Maroc : contrôles préparés, décision de l'admin (pas de registre officiel ouvert)", async () => {
    const p = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "loueur", country: "MA", kycStatus: "VERIFIE" });
    const res = await deposer(p, { rc: "123456", tribunal: "Casablanca", ice: "00123456700008", denomination: "ATLAS CARS" });
    expect(res.statusCode).toBe(200);
    const pv = await verdict(p._id);
    expect(fetchSimule).not.toHaveBeenCalled();
    expect(pv.registre.verification.statut).toBe("a_controler");
    expect(ctrl(pv, "format").ok).toBe(false); // ICE à 14 chiffres
    expect(ctrl(pv, "format").detail).toMatch(/15 chiffres/);
    expect(ctrl(pv, "officiel")).toBeUndefined();
    expect(pv.criteria.businessLicense.verified).not.toBe(true);
  });
});

describe("Vérification du registre — ICE mal recopié", () => {
  it("Maroc : ICE à 15 chiffres mais clé fausse → format en rouge, motif clair", async () => {
    const p = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "loueur", country: "MA", kycStatus: "VERIFIE" });
    await deposer(p, { rc: "123456", ice: "001561191000067", denomination: "ATLAS CARS" });
    const pv = await verdict(p._id);
    expect(ctrl(pv, "format").ok).toBe(false);
    expect(ctrl(pv, "format").detail).toMatch(/clé de contrôle incorrecte/);
  });

  it("Maroc : RC et ICE valides → format au vert, décision de l'admin", async () => {
    const p = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "loueur", country: "MA", kycStatus: "VERIFIE" });
    await deposer(p, { rc: "123456", ice: "001561191000066", denomination: "ATLAS CARS" });
    const pv = await verdict(p._id);
    expect(ctrl(pv, "format").ok).toBe(true);
    expect(pv.registre.verification.statut).toBe("a_controler");
  });
});

describe("Vérification du registre — l'admin garde la main", () => {
  it("badge automatique retiré par l'équipe : jamais réattribué par la machine", async () => {
    const p = await partenaireFR();
    const admin = await createUser({ role: "admin" });
    await deposer(p, { siren: SIREN, denomination: "VIT LOCATION" });
    expect((await verdict(p._id)).registre.verification.statut).toBe("auto_valide");

    const t = mockReqRes({ user: admin, params: { userId: String(p._id) }, body: { criterion: "businessLicense", verified: false, note: "Activité sans rapport avec l'automobile" } });
    await adminToggleCriterion(t.req, t.res);
    expect(t.res.statusCode).toBe(200);
    let pv = await PartnerVerification.findOne({ userId: p._id }).lean();
    expect(pv.registre.verification.statut).toBe("refuse");
    expect(pv.registre.verification.revoqueParAdmin).toBe(true);
    expect((await evaluerPartenaire(p._id)).entrepriseVerifiee).toBe(false);

    await reg.verifierRegistre(p._id);
    pv = await PartnerVerification.findOne({ userId: p._id }).lean();
    expect(pv.registre.verification.statut).toBe("a_controler");
    expect(ctrl(pv, "decision_admin").ok).toBe(false);
    expect(pv.criteria.businessLicense.verified).toBe(false);
  });

  it("nouveau document demandé : motif obligatoire, ancien retiré, partenaire prévenu, redépôt possible", async () => {
    const p = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "loueur", country: "MA", kycStatus: "VERIFIE" });
    const admin = await createUser({ role: "admin" });
    await deposer(p, { rc: "123456", ice: "001561191000066", denomination: "ATLAS CARS" });
    await verdict(p._id);

    let m = mockReqRes({ user: admin, params: { userId: String(p._id) }, body: { decision: "nouveau_document" } });
    await adminDecisionRegistre(m.req, m.res);
    expect(m.res.statusCode).toBe(400);

    m = mockReqRes({ user: admin, params: { userId: String(p._id) }, body: { decision: "nouveau_document", motif: "Document illisible" } });
    await adminDecisionRegistre(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    const pv = await PartnerVerification.findOne({ userId: p._id }).lean();
    expect(pv.documents.rccmDoc).toBeNull();
    const ev = await evaluerPartenaire(p._id);
    expect(ev.facultatifs.find((f) => f.code === "registre").fournie).toBe(false);
    expect(ev.registre).toEqual({ statut: "nouveau_document", motif: "Document illisible" });
    expect(await Notification.exists({ user: p._id, message: /Document illisible/ })).toBeTruthy();

    expect((await deposer(p, { rc: "123456", ice: "001561191000066", denomination: "ATLAS CARS" })).statusCode).toBe(200);
    expect((await verdict(p._id)).registre.verification.statut).toBe("a_controler");
  });

  it("validation par l'équipe : badge affiché", async () => {
    const p = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "loueur", country: "MA", kycStatus: "VERIFIE" });
    const admin = await createUser({ role: "admin" });
    await deposer(p, { rc: "123456", ice: "001561191000066", denomination: "ATLAS CARS" });
    await verdict(p._id);
    const m = mockReqRes({ user: admin, params: { userId: String(p._id) }, body: { decision: "valider" } });
    await adminDecisionRegistre(m.req, m.res);
    expect(m.res.statusCode).toBe(200);
    const pv = await PartnerVerification.findOne({ userId: p._id }).lean();
    expect(pv.registre.verification.statut).toBe("valide_admin");
    expect(pv.criteria.businessLicense.verified).toBe(true);
    expect((await evaluerPartenaire(p._id)).entrepriseVerifiee).toBe(true);
  });
});
