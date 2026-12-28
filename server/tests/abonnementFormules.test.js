import { describe, it, expect } from "vitest";
import { activatePlan, activerPlanPaye } from "../controllers/subscriptionController.js";
import { verdictsOutils } from "../services/planAccess.js";
import { sommesDuesDuPartenaire } from "../services/finance/reglementsVitAuto.js";
import Subscription from "../models/Subscription.js";
import Notification from "../models/Notification.js";
import { createUser, rendreFondateur } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Demande d'abonnement aux formules normales, hors Offre Fondateur (28/12/2026).
const JOUR = 864e5;

async function commander(user, corps = {}) {
  const { req, res } = mockReqRes({ user, body: { planTier: "business", paymentMethod: "virement", ...corps } });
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

async function confirmerDerniere(user) {
  const sub = await Subscription.findOne({ vendor: user._id });
  expect((await activerPlanPaye(sub, sub.paymentHistory.at(-1))).ok).toBe(true);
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
    expect((await commander(f, { planTier: "exportateur" })).statusCode).toBe(202);
  });

  it("renouvellement de la même formule : s'ajoute à la fin en cours, aucun jour perdu", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await abonner(p, "business", 10);
    const avant = (await Subscription.findOne({ vendor: p._id }).lean()).planDetails;
    expect((await commander(p)).statusCode).toBe(202);
    const apres = (await confirmerDerniere(p)).planDetails;
    const attendu = new Date(avant.endDate); attendu.setMonth(attendu.getMonth() + 1);
    expect(new Date(apres.endDate).getTime()).toBe(attendu.getTime());
    expect(new Date(apres.startDate).getTime()).toBe(new Date(avant.startDate).getTime());
  });

  it("changement de formule (Pro → Premium) : démarre aujourd'hui", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await abonner(p, "business", 10);
    await commander(p, { planTier: "exportateur" });
    const apres = await confirmerDerniere(p);
    expect(apres.plan).toBe("exportateur");
    const jours = (new Date(apres.planDetails.endDate) - Date.now()) / JOUR;
    expect(jours).toBeGreaterThan(27);
    expect(jours).toBeLessThan(32);
  });

  it("formule expirée : repart d'aujourd'hui", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await abonner(p, "business", -5);
    await commander(p);
    const jours = (new Date((await confirmerDerniere(p)).planDetails.endDate) - Date.now()) / JOUR;
    expect(jours).toBeLessThan(32);
  });

  it("notifications : nom commercial de la formule, jamais le code technique", async () => {
    const admin = await createUser({ role: "admin" });
    const p = await createUser({ role: "partenaire", country: "MA" });
    await commander(p);
    const alerte = await Notification.findOne({ user: admin._id }).lean();
    expect(alerte.message).toMatch(/« Pro »/);
    expect(alerte.message).not.toMatch(/business/);
    await confirmerDerniere(p);
    const actif = await Notification.findOne({ user: p._id, titre: /plan est actif/ }).lean();
    expect(actif.message).toMatch(/^Le plan « Pro » est actif/);
  });

  it("Finances : commande annuelle signalée « 12 mois », total restant par devise", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const r = await commander(p, { periodicite: "annuel" });
    const { dues, totalResteParDevise } = await sommesDuesDuPartenaire(p._id);
    const ligne = dues.find((d) => d.type === "abonnement");
    expect(ligne.libelle).toBe("Abonnement Pro — 12 mois");
    expect(totalResteParDevise).toEqual({ [r.body.commande.devise]: r.body.commande.montant });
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
