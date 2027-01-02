import { describe, it, expect } from "vitest";
import { resumesComptes, complementFicheCompte, typeDeCompte, natureEntite } from "../services/ficheCompte.js";
import { getUsers, getDossierPartenaire } from "../controllers/usersController.js";
import Subscription from "../models/Subscription.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import Booking from "../models/Booking.js";
import Invoice from "../models/Invoice.js";
import CommissionLedger from "../models/CommissionLedger.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Fiche du compte (02/01/2027) : distinguer chaque compte dans l'administration
// — type, entités, métiers, formule — et tout savoir d'un compte.
const JOUR = 864e5;
async function appeler(fn, { user, params = {}, query = {} } = {}) {
  const { req, res } = mockReqRes({ user, params, query });
  await fn(req, res);
  return res;
}
const abonner = (user, plan, extra = {}) => Subscription.create({
  vendor: user._id, plan,
  planDetails: { isActive: true, startDate: new Date(Date.now() - 10 * JOUR), endDate: new Date(Date.now() + 20 * JOUR), isTrial: false, ...extra },
  renouvellementAuto: true,
});

describe("Type de compte", () => {
  it("client, partenaire société / indépendant, administrateur et son poste", () => {
    expect(typeDeCompte({ role: "client" })).toEqual({ code: "client", libelle: "Client", detail: null });
    expect(typeDeCompte({ role: "partenaire", entityType: "entreprise" }).detail).toBe("Société");
    expect(typeDeCompte({ role: "partenaire", entityType: "particulier" }).detail).toBe("Indépendant");
    expect(typeDeCompte({ role: "partenaire" }).detail).toBe("Entité non précisée");
    expect(typeDeCompte({ role: "admin", adminScope: ["super_admin"] }).detail).toMatch(/Direction/);
    expect(typeDeCompte({ role: "admin", adminScope: ["finance"] }).libelle).toBe("Administrateur");
    expect(natureEntite({ sellerType: "concessionnaire" })).toBe("societe");
  });
});

describe("Liste des comptes : résumé par compte", () => {
  it("formule effective, essai, suspension, entreprises, métiers, compte de test — en un seul appel", async () => {
    const pro = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "loueur" });
    const gratuit = await createUser({ role: "partenaire", entityType: "particulier" });
    const premium = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client" });
    const test = await createUser({ role: "client", email: "qa@example.com" });
    await abonner(pro, "business");
    await abonner(premium, "exportateur", { isTrial: true });
    await Subscription.updateOne({ vendor: premium._id }, { $set: { "planDetails.suspendueImpaye": { facture: pro._id, reference: "FACT-X" } } });
    await PartnerBusiness.create({ owner: pro._id, companyName: "Casa Loc", country: "MA", ville: "Casablanca" });
    await PartnerBusiness.create({ owner: pro._id, companyName: "Rabat Loc", country: "MA", ville: "Casablanca" });

    const admin = await createUser({ role: "admin", adminScope: ["users"] });
    const res = await appeler(getUsers, { user: admin, query: { limit: 50 } });
    expect(res.statusCode).toBe(200);
    const r = (u) => res.body.users.find((x) => String(x._id) === String(u._id)).resume;
    expect(r(pro)).toMatchObject({ type: { detail: "Société" }, formule: { code: "business", libelle: "Pro", fondateur: false, essai: false }, entreprises: 2 });
    expect(r(pro).metiers.length).toBeGreaterThan(0);
    expect(r(gratuit)).toMatchObject({ type: { detail: "Indépendant" }, formule: { code: "free", libelle: "Gratuit" }, entreprises: 0 });
    expect(r(premium).formule).toMatchObject({ code: "exportateur", libelle: "Premium", essai: true, suspendueImpaye: true });
    expect(r(client)).toMatchObject({ type: { code: "client" }, formule: null, compteTest: false });
    expect(r(test).compteTest).toBe(true);
  });

  it("aucun compte : aucune requête superflue, résultat vide", async () => {
    expect((await resumesComptes([])).size).toBe(0);
  });
});

describe("Fiche du compte", () => {
  it("partenaire : sécurité, formule (période, reconduction), mises en avant, finances, commandes de client", async () => {
    const p = await createUser({ role: "partenaire", lastLogin: new Date("2027-01-01T09:00:00Z"), emailVerified: true, twoFactor: { enabled: true } });
    await abonner(p, "business", {});
    await Subscription.updateOne({ vendor: p._id }, {
      $set: { creditsUne: 3, boosts: [{ tier: "une_7", cible: "chauffeur", isActive: true, startDate: new Date(), endDate: new Date(Date.now() + 5 * JOUR) }, { tier: "7d", isActive: false, endDate: new Date(Date.now() - JOUR) }] },
    });
    await Invoice.create({ reference: "FACT-FC-1", partner: p._id, month: 12, year: 2026, devise: "MAD", totalCommission: 250, status: "pending", lines: [] });
    await CommissionLedger.create({ transactionId: "fc-1", transactionType: "boost", partnerId: p._id, grossAmount: 49, commissionRate: 100, commissionAmount: 49, currency: "MAD", type: "platform_fee", status: "pending" });
    const v = await createVehicleDoc({ owner: (await createUser({ role: "partenaire" }))._id });
    await Booking.create({
      type: "location", vehicle: v._id, client: p._id, status: "completed", paidAt: new Date(),
      clientInfo: { firstName: "P", lastName: "Q", email: "p@vitauto-fixtures.fr", passportNumber: "P1234567" },
      montantTotal: 900, devise: "MAD",
    });

    const f = await complementFicheCompte(p._id);
    expect(f.type.code).toBe("partenaire");
    expect(f.securite).toMatchObject({ emailVerifie: true, doubleAuthentification: true, connexionPar: "E-mail et mot de passe" });
    expect(new Date(f.securite.derniereConnexion).toISOString()).toBe("2027-01-01T09:00:00.000Z");
    expect(f.formule).toMatchObject({ code: "business", libelle: "Pro", abonnement: { code: "business", essai: false, renouvellementAuto: true } });
    expect(f.formule.misesEnAvant.enCours).toHaveLength(1);
    expect(f.formule.misesEnAvant.enCours[0]).toMatchObject({ palier: "une_7", cible: "chauffeur" });
    expect(f.formule.misesEnAvant.creditsPack).toBe(3);
    expect(f.finances.soldes).toEqual([{ devise: "MAD", solde: 250, facture: 250, regle: 0 }]);
    expect(f.finances.aFacturer).toEqual([{ devise: "MAD", montant: 49 }]);
    expect(f.client).toMatchObject({ reservations: 1, terminees: 1, depenses: [{ devise: "MAD", montant: 900, commandes: 1 }] });
  });

  it("client : pas de formule ; dossier renvoyé avec la fiche ; finances masquées hors poste Finance", async () => {
    const c = await createUser({ role: "client", loyaltyPoints: 120 });
    const f = await complementFicheCompte(c._id);
    expect(f.formule).toBeNull();
    expect(f.client.pointsFidelite).toBe(120);

    const p = await createUser({ role: "partenaire" });
    await Invoice.create({ reference: "FACT-FC-2", partner: p._id, month: 11, year: 2026, devise: "MAD", totalCommission: 80, status: "pending", lines: [] });
    const comptes = await createUser({ role: "admin", adminScope: ["users"] });
    const vu = await appeler(getDossierPartenaire, { user: comptes, params: { id: String(p._id) } });
    expect(vu.statusCode).toBe(200);
    expect(vu.body.dossier.fiche.type.code).toBe("partenaire");
    expect(vu.body.dossier.fiche.finances).toBeNull();
    const finance = await createUser({ role: "admin", adminScope: ["finance"] });
    const vuFinance = await appeler(getDossierPartenaire, { user: finance, params: { id: String(p._id) } });
    expect(vuFinance.body.dossier.fiche.finances.soldes[0].solde).toBe(80);
    // Le poste Finance ne voit pas les pièces d'identité pour autant.
    expect(vuFinance.body.dossier.pieces.every((x) => x.visible === false || x.source !== "kyc")).toBe(true);
  });

  it("route : le poste Finance peut ouvrir la fiche", async () => {
    const routes = (await import("../routes/users.js")).default.stack.filter((l) => l.route?.path === "/:id/dossier");
    expect(routes).toHaveLength(1);
    const src = routes[0].route.stack.map((s) => s.name).join(",");
    expect(src).toBeTruthy();
    const { readFileSync } = await import("fs");
    expect(readFileSync(new URL("../routes/users.js", import.meta.url), "utf8")).toMatch(/requireAnyAdminScope\([^)]*"finance"\)[^\n]*getDossierPartenaire/);
  });
});
