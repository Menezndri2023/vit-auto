import { describe, it, expect, beforeEach } from "vitest";

// Référentiel financier v1.0 (2026-11-28) — circuit A : sommes dues À VIT
// GLOBAL (factures de commissions, abonnements, mises en avant), réglées par
// virement. Une déclaration n'est jamais une preuve : rien n'est payé ni
// activé avant qu'un administrateur ait constaté le crédit.

const { updatePricingSection } = await import("../controllers/businessConfigController.js");
const { adminApprovePlanPayment } = await import("../controllers/subscriptionController.js");
const { markInvoicePaid, changerStatutFacture, getAllInvoices } = await import("../controllers/invoiceController.js");
const rc = await import("../controllers/reglementController.js");
const { reprendreHistorique, referenceCommande } = await import("../services/finance/reglementsVitAuto.js");
const { relanceDue, traiterFactures } = await import("../services/finance/relancesFactures.js");
const { default: PricingConfig } = await import("../models/PricingConfig.js");
const { default: Invoice } = await import("../models/Invoice.js");
const { default: Subscription } = await import("../models/Subscription.js");
const { default: Vehicle } = await import("../models/Vehicle.js");
const { default: Notification } = await import("../models/Notification.js");
const { default: ReglementVitAuto } = await import("../models/ReglementVitAuto.js");
const { default: DossierImport } = await import("../models/DossierImport.js");
const dossiers = await import("../controllers/dossierImportController.js");
const { DEFAULT_PRICING_CONFIG } = await import("../config/defaultPricingConfig.js");
const { createUser, createVehicleDoc } = await import("./helpers/fixtures.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const JOUR = 86_400_000;
const COORDONNEES = { beneficiaire: "VIT GLOBAL TECHNOLOGIES GROUP SARLAU", banque: "Banque Test", rib: "011 780 0000 1234 5678 9012 34", devises: ["MAD", "USD"], instructions: "Indiquez la référence." };

async function appeler(fn, { user = null, params = {}, body = {}, query = {} } = {}) {
  const { req, res } = mockReqRes({ user, params, body, query });
  await fn(req, res);
  return res;
}

let admin;
beforeEach(async () => {
  await PricingConfig.deleteMany({});
  await PricingConfig.create({ ...DEFAULT_PRICING_CONFIG, key: "global" });
  admin = await createUser({ role: "admin", adminScope: ["super_admin"] });
});

const publierCoordonnees = () => appeler(updatePricingSection, { user: admin, params: { section: "coordonneesBancaires" }, body: COORDONNEES });

async function facture(partner, total = 300, extra = {}) {
  return Invoice.create({ reference: `FACT-2026-${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`, partner: partner._id, month: 10, year: 2026, lines: [], totalCommission: total, devise: "USD", status: "pending", dueDate: new Date(Date.now() + 10 * JOUR), ...extra });
}

const declarer = (user, cible, extra = {}) => appeler(rc.declarer, { user, body: { cible, montant: 100, devise: "USD", dateOperation: new Date().toISOString(), referenceVirement: "VIR-1", ...extra } });

describe("Coordonnées bancaires de VIT GLOBAL", () => {
  it("refuse une saisie incomplète ou illisible, accepte une saisie complète et prévient les administrateurs", async () => {
    let res = await appeler(updatePricingSection, { user: admin, params: { section: "coordonneesBancaires" }, body: { beneficiaire: "VIT GLOBAL", iban: "XX" } });
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/banque/);
    expect(res.body.message).toMatch(/IBAN illisible/);
    expect(res.body.message).toMatch(/devise/);

    res = await publierCoordonnees();
    expect(res.statusCode).toBe(200);
    const cfg = await PricingConfig.findOne({ key: "global" }).lean();
    expect(cfg.coordonneesBancaires).toMatchObject({ beneficiaire: COORDONNEES.beneficiaire, banque: "Banque Test", devises: ["MAD", "USD"] });
    // Notification non bloquante : attendue jusqu'à 3 s (un délai fixe de
    // 50 ms échouait par intermittence sous charge).
    let n = 0;
    for (let i = 0; i < 60 && n === 0; i++) { await new Promise((r) => setTimeout(r, 50)); n = await Notification.countDocuments({ user: admin._id, titre: /Coordonnées bancaires/ }); }
    expect(n).toBe(1);
  });

  it("relances : refuse plus de trois relances et une fréquence sans première relance", async () => {
    const res = await appeler(updatePricingSection, { user: admin, params: { section: "relancesFactures" }, body: { actif: true, frequenceJours: 7, maxRelances: 5 } });
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/entre 1 et 3/);
    expect(res.body.message).toMatch(/première relance avant la fréquence/);
  });
});

describe("Facture de commissions réglée par virement", () => {
  it("sans coordonnées publiées, aucune déclaration n'est possible", async () => {
    const partner = await createUser({ role: "partenaire" });
    const inv = await facture(partner);
    const res = await declarer(partner, { type: "facture_commission", id: String(inv._id) });
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe("COORDONNEES_NON_RENSEIGNEES");
    expect(await ReglementVitAuto.countDocuments()).toBe(0);
  });

  it("déclaré ≠ payé ; confirmé partiellement puis soldé ; jamais deux fois", async () => {
    await publierCoordonnees();
    const partner = await createUser({ role: "partenaire" });
    const autre = await createUser({ role: "partenaire" });
    const inv = await facture(partner, 300);
    const cible = { type: "facture_commission", id: String(inv._id) };

    expect((await declarer(autre, cible)).statusCode).toBe(403);
    expect((await declarer(partner, cible, { devise: "EUR" })).statusCode).toBe(400);
    expect((await declarer(partner, cible, { dateOperation: new Date(Date.now() + 5 * JOUR).toISOString() })).statusCode).toBe(400);

    let res = await declarer(partner, cible, { montant: 100 });
    expect(res.statusCode).toBe(201);
    const declaration = res.body.reglement;
    expect(declaration.statut).toBe("declare");
    expect(declaration.reference).toBe(inv.reference);
    // Déclaré : rien n'est payé.
    let apres = await Invoice.findById(inv._id).lean();
    expect(apres.status).toBe("pending");
    expect(apres.montantRegle).toBe(0);
    expect(res.body.etat).toMatchObject({ du: 300, regle: 0, reste: 300 });
    expect(res.body.etat.enVerification).toHaveLength(1);
    // Même virement déclaré deux fois : refusé.
    expect((await declarer(partner, cible, { montant: 100 })).body.code).toBe("DECLARATION_EN_DOUBLE");

    // Confirmation sans référence ni preuve : refusée.
    res = await appeler(rc.adminConfirmer, { user: admin, params: { id: String(declaration._id) }, body: { montantConfirme: 100, sourceRapprochement: "releve_bancaire" } });
    expect(res.body.code).toBe("PREUVE_REQUISE");
    // Écart non expliqué : refusé.
    res = await appeler(rc.adminConfirmer, { user: admin, params: { id: String(declaration._id) }, body: { montantConfirme: 90, sourceRapprochement: "releve_bancaire", referenceBancaire: "RLV-778" } });
    expect(res.body.code).toBe("ECART_A_EXPLIQUER");

    res = await appeler(rc.adminConfirmer, { user: admin, params: { id: String(declaration._id) }, body: { montantConfirme: 100, sourceRapprochement: "releve_bancaire", referenceBancaire: "RLV-778" } });
    expect(res.statusCode).toBe(200);
    expect(res.body.etat).toMatchObject({ regle: 100, reste: 200 });
    apres = await Invoice.findById(inv._id).lean();
    expect(apres.status).toBe("partially_paid");
    expect(apres.montantRegle).toBe(100);
    const confirme = await ReglementVitAuto.findById(declaration._id).lean();
    expect(String(confirme.verifiePar)).toBe(String(admin._id));
    expect(confirme).toMatchObject({ statut: "confirme", montantImpute: 100, referenceBancaire: "RLV-778", sourceRapprochement: "releve_bancaire", ecart: 0 });

    // Deuxième confirmation de la même déclaration : refusée.
    res = await appeler(rc.adminConfirmer, { user: admin, params: { id: String(declaration._id) }, body: { montantConfirme: 100, sourceRapprochement: "releve_bancaire", referenceBancaire: "RLV-778" } });
    expect(res.statusCode).toBe(409);

    // Imputer plus que le reste : refusé.
    res = await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: 250, sourceRapprochement: "avis_banque", referenceBancaire: "AV-1" } });
    expect(res.body.code).toBe("DEPASSE_LE_DU");

    // Reçu en MAD, dû en USD : taux et source exigés, jamais de conversion silencieuse.
    res = await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: 2000, deviseConfirmee: "MAD", sourceRapprochement: "avis_banque", referenceBancaire: "AV-2" } });
    expect(res.body.code).toBe("CONVERSION_REQUISE");
    res = await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: 2000, deviseConfirmee: "MAD", montantImpute: 200, tauxConversion: 0.1, sourceTaux: "Bank Al-Maghrib du jour", sourceRapprochement: "avis_banque", referenceBancaire: "AV-2" } });
    expect(res.statusCode).toBe(201);
    apres = await Invoice.findById(inv._id).lean();
    expect(apres.status).toBe("paid");
    expect(apres.montantRegle).toBe(300);
    expect(apres.paidAt).toBeTruthy();
    expect(apres.relances.map((r) => r.type)).toContain("paiement_confirme");
    expect(await Notification.countDocuments({ user: partner._id, titre: "Facture réglée" })).toBe(1);

    // Soldée : plus aucune déclaration.
    expect((await declarer(partner, cible, { montant: 5 })).body.code).toBe("DEJA_REGLEE");

    // Totaux de l'administration : payé = règlements, reste = 0.
    res = await appeler(getAllInvoices, { user: admin, query: {} });
    expect(res.body.totalPaid).toBe(300);
    expect(res.body.totalPending).toBe(0);

    // Reçu PDF du règlement : seulement confirmé, seulement le partenaire concerné ou un admin.
    res = await appeler(rc.recuReglement, { user: autre, params: { id: String(declaration._id) } });
    expect(res.statusCode).toBe(403);
  });

  it("rejet motivé : la somme reste due, le partenaire est prévenu", async () => {
    await publierCoordonnees();
    const partner = await createUser({ role: "partenaire" });
    const inv = await facture(partner, 80);
    const res = await declarer(partner, { type: "facture_commission", id: String(inv._id) }, { montant: 80 });
    const id = String(res.body.reglement._id);
    expect((await appeler(rc.adminRejeter, { user: admin, params: { id }, body: { motif: "non" } })).statusCode).toBe(400);
    const r = await appeler(rc.adminRejeter, { user: admin, params: { id }, body: { motif: "Aucun crédit de ce montant sur le relevé du 27/11" } });
    expect(r.statusCode).toBe(200);
    expect((await ReglementVitAuto.findById(id).lean()).statut).toBe("rejete");
    expect((await Invoice.findById(inv._id).lean()).status).toBe("pending");
    expect(await Notification.countDocuments({ user: partner._id, titre: "Virement non retrouvé" })).toBe(1);
  });

  it("contestée : gelée ; annulation refusée dès qu'un règlement est imputé ; « Marquer payée » laisse une trace", async () => {
    await publierCoordonnees();
    const partner = await createUser({ role: "partenaire" });
    const inv = await facture(partner, 120);
    const cible = { type: "facture_commission", id: String(inv._id) };
    let res = await appeler(changerStatutFacture, { user: admin, params: { id: String(inv._id) }, body: { statut: "disputed", motif: "Commande annulée contestée" } });
    expect(res.body.invoice.status).toBe("disputed");
    expect((await declarer(partner, cible)).body.code).toBe("FACTURE_CONTESTEE");
    res = await appeler(changerStatutFacture, { user: admin, params: { id: String(inv._id) }, body: { statut: "reouverte", motif: "Contestation tranchée" } });
    expect(res.body.invoice.status).toBe("pending");

    await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: 20, sourceRapprochement: "releve_bancaire", referenceBancaire: "R-1" } });
    res = await appeler(changerStatutFacture, { user: admin, params: { id: String(inv._id) }, body: { statut: "cancelled", motif: "Geste commercial" } });
    expect(res.statusCode).toBe(409);

    // Ancien bouton : solde le reste, enregistré comme confirmation de l'administrateur.
    res = await appeler(markInvoicePaid, { user: admin, params: { id: String(inv._id) }, body: { paymentMethod: "virement" } });
    expect(res.body.invoice.status).toBe("paid");
    const traces = await ReglementVitAuto.find({ "cible.invoice": inv._id, statut: "confirme" }).lean();
    expect(traces.map((t) => t.montantImpute).sort((a, b) => a - b)).toEqual([20, 100]);
    expect(traces.find((t) => t.montantImpute === 100).sourceRapprochement).toBe("confirmation_admin");
  });
});

// Commande passée AVANT le 01/01/2027 (virement préalable) : le circuit de
// rapprochement reste en place pour les commandes encore en attente ; les
// nouvelles commandes sont activées et facturées au mois (facturationFormules).
async function ancienneCommande(partner, type = "abonnement", vehicule = null) {
  const sub = (await Subscription.findOne({ vendor: partner._id })) || new Subscription({ vendor: partner._id });
  if (type === "abonnement") {
    sub.paymentHistory.push({ planTier: "business", amount: 199, devise: "MAD", method: "virement", paidAt: new Date(), status: "pending", dureeMois: 1 });
  } else {
    sub.boosts.push({ vehicle: vehicule, tier: "7d", isActive: false, montant: 50, devise: "MAD", paidAt: null, demandeeLe: new Date() });
  }
  const ligne = type === "abonnement" ? sub.paymentHistory.at(-1) : sub.boosts.at(-1);
  ligne.reference = referenceCommande(type, ligne);
  await sub.save();
  return { reference: ligne.reference, montant: type === "abonnement" ? 199 : 50, devise: "MAD", id: String(sub._id), entree: String(ligne._id) };
}

describe("Commandes d'avant le 01/01/2027 : activées seulement après confirmation du virement", () => {
  it("abonnement : référence de commande, acompte confirmé sans activation, activation au solde", async () => {
    await publierCoordonnees();
    const partner = await createUser({ role: "partenaire" });
    const commande = await ancienneCommande(partner);
    let res;
    expect(commande.reference).toMatch(/^VA-ABO-\d{4}-[0-9A-F]{8}$/);
    expect(commande.montant).toBeGreaterThan(0);
    const cible = { type: "abonnement", id: commande.id, entree: commande.entree };

    // Prix officiels en dirhams (2026-12-02) : la commande est en MAD et le
    // partenaire vire dans la devise de la commande.
    expect(commande.devise).toBe("MAD");
    res = await declarer(partner, cible, { montant: commande.montant, devise: commande.devise });
    expect(res.statusCode).toBe(201);
    let sub = await Subscription.findById(commande.id).lean();
    expect(sub.planDetails?.isActive ?? false).toBe(false);

    const partiel = Math.round(commande.montant / 2 * 100) / 100;
    res = await appeler(rc.adminConfirmer, { user: admin, params: { id: String(res.body.reglement._id) }, body: { montantConfirme: partiel, referenceBancaire: "RLV-1", sourceRapprochement: "releve_bancaire", noteEcart: "Virement partiel" } });
    expect(res.body.active).toBe(false);
    sub = await Subscription.findById(commande.id).lean();
    expect(sub.planDetails?.isActive ?? false).toBe(false);
    expect(sub.paymentHistory[0].status).toBe("pending");

    res = await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: Math.round((commande.montant - partiel) * 100) / 100, referenceBancaire: "RLV-2", sourceRapprochement: "releve_bancaire" } });
    expect(res.body.active).toBe(true);
    sub = await Subscription.findById(commande.id).lean();
    expect(sub.plan).toBe("business");
    expect(sub.planDetails.isActive).toBe(true);
    expect(sub.paymentHistory[0].status).toBe("completed");

    // Plus rien à confirmer ni à approuver.
    res = await appeler(adminApprovePlanPayment, { user: admin, params: { subscriptionId: commande.id, paymentId: commande.entree } });
    expect(res.statusCode).toBe(409);
  });

  it("mise en avant : la durée part de l'activation ; un rejet n'active rien", async () => {
    await publierCoordonnees();
    const partner = await createUser({ role: "partenaire" });
    const vehicule = await createVehicleDoc({ owner: partner._id });
    const commande = await ancienneCommande(partner, "boost", vehicule._id);
    let res;
    expect(commande.reference).toMatch(/^VA-BST-/);
    const cible = { type: "boost", id: commande.id, entree: commande.entree };

    res = await declarer(partner, cible, { montant: commande.montant });
    await appeler(rc.adminRejeter, { user: admin, params: { id: String(res.body.reglement._id) }, body: { motif: "Virement introuvable sur le relevé" } });
    let sub = await Subscription.findById(commande.id).lean();
    expect(sub.boosts[0].isActive).toBe(false);
    expect((await Vehicle.findById(vehicule._id).lean()).sponsoredUntil ?? null).toBeNull();

    const avant = Date.now();
    res = await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: commande.montant, referenceBancaire: "RLV-9", sourceRapprochement: "releve_bancaire" } });
    expect(res.body.active).toBe(true);
    sub = await Subscription.findById(commande.id).lean();
    expect(sub.boosts[0].isActive).toBe(true);
    expect(new Date(sub.boosts[0].startDate).getTime()).toBeGreaterThanOrEqual(avant);
    expect(new Date(sub.boosts[0].endDate).getTime() - new Date(sub.boosts[0].startDate).getTime()).toBe(7 * JOUR);
    expect(new Date((await Vehicle.findById(vehicule._id).lean()).sponsoredUntil).getTime()).toBeGreaterThan(Date.now());
  });

  it("vue du partenaire et synthèse des revenus propres", async () => {
    const partner = await createUser({ role: "partenaire" });
    await facture(partner, 50);
    await ancienneCommande(partner);
    let res = await appeler(rc.mesSommesDues, { user: partner });
    // Coordonnées non publiées : aucune donnée bancaire exposée.
    expect(res.body.coordonnees).toEqual({ renseignees: false, contact: null });
    expect(res.body.dues.map((d) => d.type).sort()).toEqual(["abonnement", "facture_commission"]);
    expect(res.body.dues.find((d) => d.type === "facture_commission")).toMatchObject({ du: 50, regle: 0, reste: 50 });

    await publierCoordonnees();
    res = await appeler(rc.mesSommesDues, { user: partner });
    expect(res.body.coordonnees).toMatchObject({ renseignees: true, rib: COORDONNEES.rib });

    const inv = await Invoice.findOne({ partner: partner._id });
    await appeler(rc.adminSaisir, { user: admin, body: { cible: { type: "facture_commission", id: String(inv._id) }, montantConfirme: 50, referenceBancaire: "R-5", sourceRapprochement: "releve_bancaire" } });
    res = await appeler(rc.adminSynthese, { user: admin });
    expect(res.body.recus).toEqual([{ type: "facture_commission", devise: "USD", montant: 50, rembourse: 0, nombre: 1 }]);
    expect(res.body.commandesEnAttente.abonnements).toBe(1);
  });
});

describe("Remboursement d'un virement reçu : enregistré à la main, jamais exécuté", () => {
  const rembourser = (id, body) => appeler(rc.adminRembourser, { user: admin, params: { id: String(id) }, body });

  it("trop-perçu rendu : la facture reste réglée ; jamais au-delà du reçu ; référence et motif obligatoires", async () => {
    const partner = await createUser({ role: "partenaire" });
    const inv = await facture(partner, 100);
    const cible = { type: "facture_commission", id: String(inv._id) };
    // Reçu 1 200 MAD pour 100 USD dus : imputé 100, l'excédent est un trop-perçu.
    let res = await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: 1200, deviseConfirmee: "MAD", montantImpute: 100, tauxConversion: 0.1, sourceTaux: "Bank Al-Maghrib", referenceBancaire: "RLV-1", sourceRapprochement: "releve_bancaire" } });
    const id = res.body.reglement._id;

    expect((await rembourser(id, { montant: 200, referenceBancaire: "", motif: "Trop-perçu" })).body.code).toBe("PREUVE_REQUISE");
    expect((await rembourser(id, { montant: 200, referenceBancaire: "VR-1", motif: "" })).statusCode).toBe(400);
    expect((await rembourser(id, { montant: 1300, referenceBancaire: "VR-1", motif: "Trop-perçu" })).body.code).toBe("DEPASSE_LE_RECU");

    res = await rembourser(id, { montant: 200, montantDesimpute: 0, referenceBancaire: "VR-1", motif: "Trop-perçu rendu" });
    expect(res.statusCode).toBe(200);
    expect((await Invoice.findById(inv._id).lean()).status).toBe("paid");
    expect(await Notification.countDocuments({ user: partner._id, titre: "Remboursement effectué" })).toBe(1);
    res = await appeler(rc.adminSynthese, { user: admin });
    expect(res.body.recus).toEqual([{ type: "facture_commission", devise: "MAD", montant: 1000, rembourse: 200, nombre: 1 }]);

    // Le disponible tient compte du déjà-remboursé.
    expect((await rembourser(id, { montant: 1001, referenceBancaire: "VR-2", motif: "Trop-perçu" })).body.code).toBe("DEPASSE_LE_RECU");
  });

  it("règlement annulé : la facture redevient due, puis peut être annulée ; l'abonnement n'est jamais coupé d'office", async () => {
    const partner = await createUser({ role: "partenaire" });
    const inv = await facture(partner, 80);
    const cible = { type: "facture_commission", id: String(inv._id) };
    let res = await appeler(rc.adminSaisir, { user: admin, body: { cible, montantConfirme: 80, referenceBancaire: "RLV-3", sourceRapprochement: "releve_bancaire" } });
    const id = res.body.reglement._id;
    expect((await Invoice.findById(inv._id).lean()).status).toBe("paid");

    expect((await rembourser(id, { montant: 80, montantDesimpute: 90, referenceBancaire: "VR-3", motif: "Erreur de facturation" })).body.code).toBe("DEPASSE_L_IMPUTE");
    res = await rembourser(id, { montant: 80, montantDesimpute: 80, referenceBancaire: "VR-3", motif: "Erreur de facturation" });
    expect(res.statusCode).toBe(200);
    let f = await Invoice.findById(inv._id).lean();
    expect(f).toMatchObject({ status: "pending", montantRegle: 0, paidAt: null });
    res = await appeler(changerStatutFacture, { user: admin, params: { id: String(inv._id) }, body: { statut: "cancelled", motif: "Facture émise par erreur" } });
    expect(res.body.invoice.status).toBe("cancelled");
    // Plus rien à rembourser.
    expect((await rembourser(id, { montant: 1, referenceBancaire: "VR-4", motif: "Encore une fois" })).body.code).toBe("DEPASSE_LE_RECU");

    // Abonnement payé puis remboursé : reste actif, l'administrateur est averti.
    const commande = await ancienneCommande(partner);
    res = await appeler(rc.adminSaisir, { user: admin, body: { cible: { type: "abonnement", id: commande.id, entree: commande.entree }, montantConfirme: commande.montant, referenceBancaire: "RLV-5", sourceRapprochement: "releve_bancaire" } });
    expect(res.body.active).toBe(true);
    res = await rembourser(res.body.reglement._id, { montant: commande.montant, montantDesimpute: commande.montant, referenceBancaire: "VR-5", motif: "Résiliation sous 14 jours" });
    expect(res.body.message).toMatch(/reste actif/);
    expect((await Subscription.findById(commande.id).lean()).planDetails.isActive).toBe(true);
  });

  it("une déclaration non confirmée ne se rembourse pas", async () => {
    await publierCoordonnees();
    const partner = await createUser({ role: "partenaire" });
    const inv = await facture(partner, 100);
    const res = await declarer(partner, { type: "facture_commission", id: String(inv._id) });
    expect((await rembourser(res.body.reglement._id, { montant: 10, referenceBancaire: "VR", motif: "Pas reçu" })).body.code).toBe("NON_CONFIRME");
  });
});

describe("Frais d'accompagnement import : même circuit que les autres revenus propres", () => {
  const dossierClient = async (client, extra = {}) => DossierImport.create({
    reference: `VA-IMP-2026-${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`, client: client._id,
    source: { type: "accompagnement" },
    pack: { code: "Silver", prix: 390, devise: "USD", statut: "a_regler" }, ...extra,
  });

  it("déclaré par le client → rapproché par la finance → dossier « réglé » et étape franchie ; reçu ; Direction", async () => {
    await publierCoordonnees();
    const client = await createUser({ role: "client" });
    const dossier = await dossierClient(client);
    const cible = { type: "frais_import", id: String(dossier._id) };

    // Le client voit la somme due avec ses coordonnées de virement.
    let res = await appeler(rc.mesSommesDues, { user: client });
    expect(res.body.dues.find((d) => d.type === "frais_import")).toMatchObject({ reference: dossier.reference, du: 390, reste: 390 });

    // Ancien point d'entrée du dossier : passe désormais par le circuit unique.
    res = await appeler(dossiers.declarerReglementPack, { user: client, params: { id: String(dossier._id) }, body: { reference: "VIR-IMP-1", montant: 390, devise: "USD" } });
    expect(res.statusCode).toBe(200);
    expect((await DossierImport.findById(dossier._id).lean()).pack.statut).toBe("declare");
    const declare = await ReglementVitAuto.findOne({ "cible.dossier": dossier._id }).lean();
    expect(declare).toMatchObject({ statut: "declare", partenaire: client._id, referenceVirement: "VIR-IMP-1" });

    // Un autre utilisateur ne peut pas déclarer sur ce dossier.
    const autre = await createUser({ role: "client" });
    expect((await declarer(autre, cible)).statusCode).toBe(403);

    res = await appeler(rc.adminConfirmer, { user: admin, params: { id: String(declare._id) }, body: { montantConfirme: 390, referenceBancaire: "RLV-IMP", sourceRapprochement: "releve_bancaire" } });
    expect(res.body.active).toBe(true);
    const d = await DossierImport.findById(dossier._id).lean();
    expect(d.pack.statut).toBe("regle");
    expect(d.etape).toBe("pack_regle");
    expect(await Notification.countDocuments({ user: client._id, lien: `/mes-importations/${dossier._id}` })).toBeGreaterThan(0);

    const recu = await appeler(rc.recuReglement, { user: client, params: { id: String(declare._id) } });
    expect(recu.statusCode).not.toBe(403);
    res = await appeler(rc.adminSynthese, { user: admin });
    expect(res.body.recus).toContainEqual({ type: "frais_import", devise: "USD", montant: 390, rembourse: 0, nombre: 1 });

    const { calculerDirection } = await import("../controllers/directionController.js");
    expect((await calculerDirection()).revenusPropresEncaisses.accompagnementImport).toEqual({ USD: 390 });
  });

  it("confirmation du conseiller (sans référence) : règlement enregistré ; rejet d'une déclaration : dossier de nouveau « à régler »", async () => {
    await publierCoordonnees();
    const client = await createUser({ role: "client" });
    const d1 = await dossierClient(client);
    let res = await appeler(dossiers.confirmerPack, { user: admin, params: { id: String(d1._id) }, body: { statut: "regle" } });
    expect(res.statusCode).toBe(200);
    expect((await DossierImport.findById(d1._id).lean()).pack.statut).toBe("regle");
    expect(await ReglementVitAuto.findOne({ "cible.dossier": d1._id, statut: "confirme" }).lean()).toMatchObject({ sourceRapprochement: "confirmation_admin", montantImpute: 390 });

    const d2 = await dossierClient(client);
    res = await declarer(client, { type: "frais_import", id: String(d2._id) }, { montant: 390 });
    expect((await DossierImport.findById(d2._id).lean()).pack.statut).toBe("declare");
    await appeler(rc.adminRejeter, { user: admin, params: { id: String(res.body.reglement._id) }, body: { motif: "Aucun crédit sur le relevé" } });
    expect((await DossierImport.findById(d2._id).lean()).pack.statut).toBe("a_regler");

    // Reprise : un dossier réglé avant le circuit reçoit son règlement, une fois.
    const d3 = await dossierClient(client, { pack: { code: "Gold", prix: 890, devise: "USD", statut: "regle", regleLe: new Date("2026-10-01") } });
    expect((await reprendreHistorique()).repris).toBe(1);
    expect(await ReglementVitAuto.countDocuments({ "cible.dossier": d3._id, origine: "reprise_historique" })).toBe(1);
  });
});

describe("Reprise de l'historique confirmé avant le circuit de règlement", () => {
  it("factures payées, abonnements et mises en avant payants confirmés : un règlement chacun, une seule fois ; l'offert et l'attente sont ignorés", async () => {
    const partner = await createUser({ role: "partenaire" });
    const payee = await facture(partner, 60, { status: "paid", paidAt: new Date("2026-10-05") });
    await facture(partner, 40); // en attente : rien
    const deja = await facture(partner, 30, { status: "paid" });
    await ReglementVitAuto.create({ cible: { type: "facture_commission", invoice: deja._id }, partenaire: partner._id, reference: deja.reference, origine: "saisie_admin", statut: "confirme", montantConfirme: 30, deviseConfirmee: "USD", montantImpute: 30, deviseDu: "USD", verifieLe: new Date() });
    const sub = await Subscription.create({ vendor: partner._id,
      paymentHistory: [
        { planTier: "business", amount: 49, status: "completed", paidAt: new Date("2026-09-01") },
        { planTier: "business", amount: 49, status: "pending" },
      ],
      boosts: [
        { tier: "7d", montant: 15, devise: "USD", paidAt: new Date("2026-09-10"), isActive: false },
        { tier: "30d", montant: 0, devise: "USD", paidAt: new Date(), isActive: true, promoCode: "INCLUS" },
        { tier: "24h", montant: 5, devise: "USD", paidAt: null },
      ] });

    expect((await reprendreHistorique()).repris).toBe(3);
    const repris = await ReglementVitAuto.find({ origine: "reprise_historique" }).lean();
    expect(repris.map((r) => `${r.cible.type}:${r.montantImpute}`).sort()).toEqual(["abonnement:49", "boost:15", "facture_commission:60"]);
    const f = repris.find((r) => r.cible.type === "facture_commission");
    expect(String(f.cible.invoice)).toBe(String(payee._id));
    expect(f).toMatchObject({ statut: "confirme", sourceRapprochement: "confirmation_admin" });
    expect(new Date(f.verifieLe).toISOString().slice(0, 10)).toBe("2026-10-05");
    expect(repris.find((r) => r.cible.type === "abonnement").reference).toMatch(/^VA-ABO-2026-/);
    expect(String(repris.find((r) => r.cible.type === "boost").cible.entree)).toBe(String(sub.boosts[0]._id));

    // Idempotent, et le partenaire voit son historique (avec reçu).
    expect((await reprendreHistorique()).repris).toBe(0);
    const res = await appeler(rc.mesSommesDues, { user: partner });
    expect(res.body.reglements.filter((r) => r.statut === "confirme")).toHaveLength(4);
  });
});

describe("Relances de factures", () => {
  const reglages = { actif: true, joursAvantEcheance: 3, premiereRelanceJoursApres: 2, frequenceJours: 7, maxRelances: 2 };
  const now = new Date("2026-12-20T10:00:00Z");
  const base = { status: "overdue", totalCommission: 100, montantRegle: 0, relances: [] };

  it("calendrier : rien si désactivé, rappel avant échéance une fois, relances plafonnées", () => {
    expect(relanceDue({ ...base, dueDate: new Date("2026-12-10") }, { ...reglages, actif: false }, now)).toBeNull();
    expect(relanceDue({ ...base, status: "pending", dueDate: new Date("2026-12-22") }, reglages, now)).toEqual({ type: "avant_echeance", numero: 1 });
    expect(relanceDue({ ...base, status: "pending", dueDate: new Date("2026-12-22"), relances: [{ type: "avant_echeance" }] }, reglages, now)).toBeNull();
    expect(relanceDue({ ...base, dueDate: new Date("2026-12-19") }, reglages, now)).toBeNull(); // échue d'un jour, première relance à 2
    expect(relanceDue({ ...base, dueDate: new Date("2026-12-10") }, reglages, now)).toEqual({ type: "retard", numero: 1 });
    expect(relanceDue({ ...base, dueDate: new Date("2026-12-01"), relances: [{ type: "retard", envoyeeLe: new Date("2026-12-15") }] }, reglages, now)).toBeNull();
    expect(relanceDue({ ...base, dueDate: new Date("2026-12-01"), relances: [{ type: "retard", envoyeeLe: new Date("2026-12-12") }] }, reglages, now)).toEqual({ type: "retard", numero: 2 });
    expect(relanceDue({ ...base, dueDate: new Date("2026-12-01"), relances: [{ type: "retard", envoyeeLe: new Date("2026-12-03") }, { type: "retard", envoyeeLe: new Date("2026-12-10") }] }, reglages, now)).toBeNull();
    expect(relanceDue({ ...base, status: "disputed", dueDate: new Date("2026-12-01") }, reglages, now)).toBeNull();
    expect(relanceDue({ ...base, montantRegle: 100, dueDate: new Date("2026-12-01") }, reglages, now)).toBeNull();
  });

  it("chaque jour : retard constaté ; relance envoyée une seule fois, historisée", async () => {
    const partner = await createUser({ role: "partenaire" });
    const inv = await facture(partner, 90, { dueDate: new Date(Date.now() - 5 * JOUR) });
    let r = await traiterFactures();
    expect(r).toMatchObject({ enRetard: 1, relances: 0 }); // relances non activées
    expect((await Invoice.findById(inv._id).lean()).status).toBe("overdue");

    await appeler(updatePricingSection, { user: admin, params: { section: "relancesFactures" }, body: { actif: true, premiereRelanceJoursApres: 2, maxRelances: 1 } });
    r = await traiterFactures();
    expect(r.relances).toBe(1);
    r = await traiterFactures();
    expect(r.relances).toBe(0);
    const apres = await Invoice.findById(inv._id).lean();
    expect(apres.relances.filter((x) => x.type === "retard")).toHaveLength(1);
    expect(await Notification.countDocuments({ user: partner._id, titre: /non réglée/ })).toBe(1);
  });
});
