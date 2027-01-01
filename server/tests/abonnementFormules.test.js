import { describe, it, expect } from "vitest";
import { activatePlan } from "../controllers/subscriptionController.js";
import { verdictsOutils } from "../services/planAccess.js";
import { sommesDuesDuPartenaire } from "../services/finance/reglementsVitAuto.js";
import Subscription from "../models/Subscription.js";
import Notification from "../models/Notification.js";
import CommissionLedger from "../models/CommissionLedger.js";
import { finOffreFondateur } from "../services/fondateur.js";
import { moisDeFacturation } from "../services/finance/facturationFormules.js";
import { createUser, rendreFondateur } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Demande d'abonnement aux formules normales, hors Offre Fondateur (28/12/2026).
// Depuis le 01/01/2027, la commande ACTIVE la formule et son montant part sur
// la facture mensuelle (services/finance/facturationFormules.js).
const JOUR = 864e5;

async function commander(user, corps = {}) {
  const { req, res } = mockReqRes({ user, body: { planTier: "business", ...corps } });
  await activatePlan(req, res);
  return res;
}

async function abonner(user, plan, joursRestants) {
  await Subscription.findOneAndUpdate(
    { vendor: user._id },
    { $set: { vendor: user._id, plan, planDetails: { isActive: true, startDate: new Date(Date.now() - 20 * JOUR), endDate: new Date(Date.now() + joursRestants * JOUR), isTrial: false } } },
    { upsert: true },
  );
}

// La commande active d'elle-même : on relit l'abonnement après la commande.
async function apresCommande(user, corps = {}) {
  expect((await commander(user, corps)).statusCode).toBe(201);
  return Subscription.findOne({ vendor: user._id }).lean();
}

describe("Formules Pro et Premium — demande d'abonnement", () => {
  it("refuse la commande d'un client (non partenaire)", async () => {
    const c = await createUser({ role: "client", country: "MA" });
    const res = await commander(c);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe("RESERVE_PARTENAIRES");
    expect(await Subscription.findOne({ vendor: c._id })).toBeNull();
  });

  it("Fondateur : le Pro, déjà offert, est refusé ; le Premium reste possible", async () => {
    const f = await createUser({ role: "partenaire", country: "MA" });
    await rendreFondateur(f);
    const pro = await commander(f);
    expect(pro.statusCode).toBe(409);
    expect(pro.body.code).toBe("DEJA_OFFERT");
    expect((await commander(f, { planTier: "exportateur" })).statusCode).toBe(201);
  });

  it("Fondateur dans les 30 derniers jours : le Pro se commande et prend le relais à la fin de l'offre", async () => {
    const f = await createUser({ role: "partenaire", country: "MA" });
    // Offre de 12 mois signée il y a 12 mois moins 10 jours : elle finit dans 10 jours.
    await rendreFondateur(f, { signeLe: new Date(Date.now() - (12 * 30.4375 - 10) * JOUR) });
    const finOffre = await finOffreFondateur(f._id);
    const res = await commander(f, { dureeMois: 6 });
    expect(res.statusCode).toBe(201);
    expect(res.body.message).toMatch(/prendra le relais de votre Offre Partenaire Fondateur le/);
    const pd = (await Subscription.findOne({ vendor: f._id }).lean()).planDetails;
    expect(new Date(pd.startDate).getTime()).toBe(finOffre.getTime());
    const attendu = new Date(finOffre); attendu.setMonth(attendu.getMonth() + 6);
    expect(new Date(pd.endDate).getTime()).toBe(attendu.getTime());
    // Facturée le mois où elle démarre, pas le mois de la commande.
    const ligne = await CommissionLedger.findOne({ partnerId: f._id, transactionType: "subscription" }).lean();
    expect(new Date(ligne.createdAt).getTime()).toBe(finOffre.getTime());
    expect(res.body.commande.moisFacture).toBe(moisDeFacturation(finOffre));
  });

  it("Fondateur à plus de 30 jours de la fin : refus qui donne la date d'ouverture du relais", async () => {
    const f = await createUser({ role: "partenaire", country: "MA" });
    await rendreFondateur(f, { signeLe: new Date(Date.now() - 100 * JOUR) });
    const res = await commander(f);
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/Vous pourrez commander la formule Pro à partir du \d{2}\/\d{2}\/\d{4}/);
  });

  it("renouvellement de la même formule : s'ajoute à la fin en cours, aucun jour perdu", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await abonner(p, "business", 10);
    const avant = (await Subscription.findOne({ vendor: p._id }).lean()).planDetails;
    const apres = (await apresCommande(p)).planDetails;
    const attendu = new Date(avant.endDate); attendu.setMonth(attendu.getMonth() + 1);
    expect(new Date(apres.endDate).getTime()).toBe(attendu.getTime());
    expect(new Date(apres.startDate).getTime()).toBe(new Date(avant.startDate).getTime());
  });

  it("changement de formule (Pro → Premium) : démarre aujourd'hui", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await abonner(p, "business", 10);
    const apres = await apresCommande(p, { planTier: "exportateur" });
    expect(apres.plan).toBe("exportateur");
    const jours = (new Date(apres.planDetails.endDate) - Date.now()) / JOUR;
    expect(jours).toBeGreaterThan(27);
    expect(jours).toBeLessThan(32);
  });

  it("formule expirée : repart d'aujourd'hui", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await abonner(p, "business", -5);
    const jours = (new Date((await apresCommande(p)).planDetails.endDate) - Date.now()) / JOUR;
    expect(jours).toBeLessThan(32);
  });

  it("notifications : nom commercial de la formule, jamais le code technique", async () => {
    const admin = await createUser({ role: "admin" });
    const p = await createUser({ role: "partenaire", country: "MA" });
    await commander(p);
    const alerte = await Notification.findOne({ user: admin._id }).lean();
    expect(alerte.message).toMatch(/Abonnement Pro — 1 mois/);
    expect(alerte.message).not.toMatch(/business/);
    const actif = await Notification.findOne({ user: p._id, titre: /plan est actif/ }).lean();
    expect(actif.message).toMatch(/^Le plan « Pro » est actif/);
  });

  it("Finances : la commande apparaît « à facturer », rien à virer avant la facture", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const r = await commander(p, { dureeMois: 12 });
    const { dues, totalResteParDevise, aFacturer } = await sommesDuesDuPartenaire(p._id);
    expect(dues.find((d) => d.type === "abonnement")).toBeUndefined();
    expect(totalResteParDevise).toEqual({});
    expect(aFacturer).toHaveLength(1);
    expect(aFacturer[0]).toMatchObject({ libelle: "Abonnement Pro — 12 mois", montant: r.body.commande.montant, devise: r.body.commande.devise, reference: r.body.commande.reference });
  });

  it("outils : l'abonnement payé en cours et sa date de fin sont renvoyés", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await abonner(p, "exportateur", 12);
    const d = await verdictsOutils(p);
    expect(d.abonnement.plan).toBe("exportateur");
    expect(d.abonnement.essai).toBe(false);
    expect((new Date(d.abonnement.jusquau) - Date.now()) / JOUR).toBeGreaterThan(11);
    const g = await createUser({ role: "partenaire", country: "MA" });
    expect((await verdictsOutils(g)).abonnement).toBeNull();
  });
});
