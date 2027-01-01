import { describe, it, expect, vi, beforeEach } from "vitest";
import { dispatch } from "../queue/index.js";
import { envoyerRappelsFormules, reconduireFormules, texteRappel } from "../services/rappelsFormules.js";
import { activatePlan, changerRenouvellement } from "../controllers/subscriptionController.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import Subscription from "../models/Subscription.js";
import Invoice from "../models/Invoice.js";
import CommissionLedger from "../models/CommissionLedger.js";
import Notification, { TYPES_TRANSACTION } from "../models/Notification.js";
import { createUser, rendreFondateur } from "./helpers/fixtures.js";

// Rappels d'échéance des formules (exploitant, 01/01/2027) : J-7 et J-3 pour
// les formules et essais, « terminée » sans renouvellement, J-30 pour l'Offre
// Partenaire Fondateur. Chacun une seule fois.
const JOUR = 864e5;

let wa;
beforeEach(() => { wa = vi.spyOn(dispatch, "rappelFormulePartenaire").mockResolvedValue(); wa.mockClear(); });
// Appels WhatsApp adressés à CE partenaire (la base garde ceux des tests précédents).
const waDe = (p) => wa.mock.calls.filter(([id]) => String(id) === String(p._id));

async function abonne(plan, { finDans, essai = false, isActive = true, suspendue = null, auto = false, duree = 1 } = {}) {
  const p = await createUser({ role: "partenaire", country: "MA", firstName: "Karim" });
  await Subscription.create({
    vendor: p._id, plan, renouvellementAuto: auto,
    paymentHistory: [{ planTier: plan === "free" ? undefined : plan, amount: 199, devise: "MAD", status: "facture", dureeMois: duree, facturation: "facture_mensuelle", paidAt: new Date(Date.now() - 30 * JOUR) }],
    planDetails: {
      isActive, isTrial: essai, startDate: new Date(Date.now() - 30 * JOUR), endDate: new Date(Date.now() + finDans * JOUR),
      ...(suspendue ? { suspendueImpaye: { facture: suspendue, reference: "F-1", le: new Date() } } : {}),
    },
  });
  return p;
}
const rappels = (p) => Notification.find({ user: p._id, type: "formule_echeance" }).lean();

describe("Rappels d'échéance des formules", () => {
  it("le type part toujours par e-mail (même rappels coupés)", () => {
    expect(TYPES_TRANSACTION.has("formule_echeance")).toBe(true);
  });

  it("J-7 : un rappel avec le bouton de renouvellement, une seule fois", async () => {
    const p = await abonne("business", { finDans: 6.5 });
    await envoyerRappelsFormules();
    await envoyerRappelsFormules();
    const n = await rappels(p);
    expect(n).toHaveLength(1);
    expect(n[0].titre).toMatch(/^Votre formule Pro se termine le \d{2}\/\d{2}\/\d{4}$/);
    expect(n[0].message).toMatch(/dans 7 jours/);
    expect(n[0].message).toMatch(/Renouveler ma formule/);
    expect(n[0].lien).toBe("/plans");
  });

  it("J-3 après J-7 : deux rappels en tout ; à 2 jours sans J-7 envoyé, seul le J-3 part", async () => {
    const p = await abonne("exportateur", { finDans: 6.5 });
    await envoyerRappelsFormules();
    await envoyerRappelsFormules(new Date(Date.now() + 4 * JOUR));
    const n = await rappels(p);
    expect(n.map((x) => x.message.match(/dans (\d+) jours?/)[1]).sort()).toEqual(["3", "7"]);

    const q = await abonne("business", { finDans: 1.5 });
    await envoyerRappelsFormules();
    const m = await rappels(q);
    expect(m).toHaveLength(1);
    expect(m[0].message).toMatch(/dans 2 jours/);
  });

  it("rien à plus de 7 jours, ni pour une formule gratuite", async () => {
    const p = await abonne("business", { finDans: 10 });
    const f = await abonne("free", { finDans: 2 });
    await envoyerRappelsFormules();
    expect(await rappels(p)).toHaveLength(0);
    expect(await rappels(f)).toHaveLength(0);
  });

  it("essai : le rappel dit « essai » et propose de choisir la formule", async () => {
    const p = await abonne("business", { finDans: 2.5, essai: true });
    await envoyerRappelsFormules();
    const [n] = await rappels(p);
    expect(n.titre).toMatch(/^Votre essai Pro se termine le/);
    expect(n.message).toMatch(/choisissez la formule Pro/);
  });

  it("renouvelée (nouvelle date de fin) : les rappels de la nouvelle période repartent", async () => {
    const p = await abonne("business", { finDans: 5 });
    await envoyerRappelsFormules();
    await Subscription.updateOne({ vendor: p._id }, { $set: { "planDetails.endDate": new Date(Date.now() + 36 * JOUR) } });
    await envoyerRappelsFormules(new Date(Date.now() + 30 * JOUR));
    expect(await rappels(p)).toHaveLength(2);
  });

  it("terminée sans renouvellement : un message une fois ; pas pour une formule retirée ou suspendue", async () => {
    const p = await abonne("business", { finDans: -1 });
    await envoyerRappelsFormules();
    await envoyerRappelsFormules();
    const n = await rappels(p);
    expect(n).toHaveLength(1);
    expect(n[0].titre).toBe("Votre formule Pro est terminée");
    expect(n[0].message).toMatch(/Vos annonces restent en ligne/);

    const retiree = await abonne("business", { finDans: -1, isActive: false });
    const suspendue = await abonne("business", { finDans: -1, suspendue: retiree._id });
    const ancienne = await abonne("business", { finDans: -5 });
    await envoyerRappelsFormules();
    expect(await rappels(retiree)).toHaveLength(0);
    expect(await rappels(suspendue)).toHaveLength(0);
    expect(await rappels(ancienne)).toHaveLength(0);
  });

  it("Offre Fondateur : J-30 une fois, pas plus tôt, pas si le relais est déjà commandé", async () => {
    const duree = 12 * 30.4375;
    const bientot = await createUser({ role: "partenaire", country: "MA" });
    await rendreFondateur(bientot, { signeLe: new Date(Date.now() - (duree - 20) * JOUR) });
    const tot = await createUser({ role: "partenaire", country: "MA" });
    await rendreFondateur(tot, { signeLe: new Date(Date.now() - (duree - 45) * JOUR) });
    const relais = await createUser({ role: "partenaire", country: "MA" });
    await rendreFondateur(relais, { signeLe: new Date(Date.now() - (duree - 20) * JOUR) });
    await Subscription.create({ vendor: relais._id, plan: "business", planDetails: { isActive: true, startDate: new Date(Date.now() + 20 * JOUR), endDate: new Date(Date.now() + 50 * JOUR) } });

    await envoyerRappelsFormules();
    await envoyerRappelsFormules();
    const n = await rappels(bientot);
    expect(n).toHaveLength(1);
    expect(n[0].titre).toMatch(/^Votre Offre Partenaire Fondateur se termine le/);
    expect(n[0].message).toMatch(/dans 20 jours/);
    expect(n[0].message).toMatch(/prendra le relais/);
    expect(await rappels(tot)).toHaveLength(0);
    expect(await rappels(relais)).toHaveLength(0);
  });

  it("pluriel juste à un jour", () => {
    const { message } = texteRappel("j3", { plan: "business", fin: new Date(), joursRestants: 1 });
    expect(message).toMatch(/dans 1 jour\)/);
  });
});

// Reconduction automatique (exploitant, 01/01/2027) : la formule payée repart
// pour la même durée, sauf arrêt par le partenaire ou facture échue impayée.
const factureEchue = (partner) => Invoice.create({
  reference: `FACT-TEST-${Math.random().toString(36).slice(2, 8)}`,
  partner: partner._id, month: 11, year: 2026, devise: "MAD",
  lines: [{ serviceType: "abonnement", bookingRef: "VA-ABO-TEST", commissionAmount: 199, montantTransaction: 199, devise: "MAD" }],
  totalCommission: 199, status: "pending", dueDate: new Date(Date.now() - 2 * JOUR),
});

describe("Reconduction automatique des formules", () => {
  it("à la fin : repart pour la même durée, ajoutée à la fin, inscrite au registre, partenaire prévenu", async () => {
    const p = await abonne("business", { finDans: 0.2, auto: true, duree: 6 });
    const avant = (await Subscription.findOne({ vendor: p._id }).lean()).planDetails.endDate;
    const r = await reconduireFormules();
    expect(r.reconduites).toBe(1);
    const sub = await Subscription.findOne({ vendor: p._id }).lean();
    const attendu = new Date(avant); attendu.setMonth(attendu.getMonth() + 6);
    expect(new Date(sub.planDetails.endDate).getTime()).toBe(attendu.getTime());
    const cmd = sub.paymentHistory.at(-1);
    expect(cmd).toMatchObject({ method: "reconduction", status: "facture", dureeMois: 6, amount: 199 * 5, devise: "MAD" });
    const ligne = await CommissionLedger.findOne({ partnerId: p._id, transactionType: "subscription" }).lean();
    expect(ligne.commissionAmount).toBe(995);
    expect(ligne.libelle).toBe("Abonnement Pro — 6 mois");
    const [n] = await Notification.find({ user: p._id, titre: "Votre formule Pro est renouvelée" }).lean();
    expect(n.message).toMatch(/pour 6 mois/);
    // Une seule fois, et plus de message « terminée ».
    expect((await reconduireFormules()).reconduites).toBe(0);
    await envoyerRappelsFormules(new Date(new Date(avant).getTime() + JOUR));
    expect(await Notification.countDocuments({ user: p._id, titre: /terminée/ })).toBe(0);
  });

  it("pas de reconduction : renouvellement arrêté, essai, facture échue impayée, trop tôt", async () => {
    const arretee = await abonne("business", { finDans: 0.2, auto: false });
    const essai = await abonne("business", { finDans: 0.2, auto: true, essai: true });
    const impaye = await abonne("business", { finDans: 0.2, auto: true });
    await factureEchue(impaye);
    const tot = await abonne("business", { finDans: 3, auto: true });
    const r = await reconduireFormules();
    expect(r).toEqual({ reconduites: 0, bloquees: 1 });
    for (const p of [arretee, essai, impaye, tot]) {
      expect((await Subscription.findOne({ vendor: p._id }).lean()).paymentHistory).toHaveLength(1);
    }
  });

  it("rappel J-7 d'une formule reconduite : « se renouvelle », sans WhatsApp", async () => {
    const p = await abonne("business", { finDans: 6.5, auto: true });
    await envoyerRappelsFormules();
    const [n] = await rappels(p);
    expect(n.titre).toMatch(/^Votre formule Pro se renouvelle le/);
    expect(n.message).toMatch(/pour 1 mois \(199/);
    expect(n.message).toMatch(/Rien à faire pour la garder/);
    expect(waDe(p)).toHaveLength(0);
  });

  it("rappel d'une formule qui s'arrête : WhatsApp avec le modèle approuvé (prénom, formule, date)", async () => {
    const p = await abonne("exportateur", { finDans: 2.5, auto: false });
    await envoyerRappelsFormules();
    expect(waDe(p)).toHaveLength(1);
    const [, { formule, date }] = waDe(p)[0];
    expect(formule).toBe("Premium");
    expect(date).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
  });

  it("reconduction bloquée par un impayé : le rappel le dit et part aussi sur WhatsApp", async () => {
    const p = await abonne("business", { finDans: 2.5, auto: true });
    const f = await factureEchue(p);
    await envoyerRappelsFormules();
    const [n] = await rappels(p);
    expect(n.message).toMatch(new RegExp(`ne peut pas être renouvelée tant que la facture ${f.reference}`));
    expect(waDe(p)).toHaveLength(1);
  });

  it("commande : renouvellement automatique activé ; le partenaire l'arrête puis le réactive", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const { req, res } = mockReqRes({ user: p, body: { planTier: "business" } });
    await activatePlan(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.message).toMatch(/se renouvelle automatiquement/);
    expect((await Subscription.findOne({ vendor: p._id }).lean()).renouvellementAuto).toBe(true);

    const arret = mockReqRes({ user: p, body: { actif: false } });
    await changerRenouvellement(arret.req, arret.res);
    expect(arret.res.body.message).toMatch(/s'arrêtera le/);
    expect((await Subscription.findOne({ vendor: p._id }).lean()).renouvellementAuto).toBe(false);
    const reprise = mockReqRes({ user: p, body: { actif: true } });
    await changerRenouvellement(reprise.req, reprise.res);
    expect(reprise.res.body.renouvellementAuto).toBe(true);
  });

  it("changer le renouvellement sans formule payée : refus", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const { req, res } = mockReqRes({ user: p, body: { actif: false } });
    await changerRenouvellement(req, res);
    expect(res.statusCode).toBe(409);
    const e = await abonne("business", { finDans: 5, essai: true });
    const r2 = mockReqRes({ user: e, body: { actif: true } });
    await changerRenouvellement(r2.req, r2.res);
    expect(r2.res.statusCode).toBe(409);
  });
});
