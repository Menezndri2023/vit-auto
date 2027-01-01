import { describe, it, expect } from "vitest";
import { envoyerRappelsFormules, texteRappel } from "../services/rappelsFormules.js";
import Subscription from "../models/Subscription.js";
import Notification, { TYPES_TRANSACTION } from "../models/Notification.js";
import { createUser, rendreFondateur } from "./helpers/fixtures.js";

// Rappels d'échéance des formules (exploitant, 01/01/2027) : J-7 et J-3 pour
// les formules et essais, « terminée » sans renouvellement, J-30 pour l'Offre
// Partenaire Fondateur. Chacun une seule fois.
const JOUR = 864e5;

async function abonne(plan, { finDans, essai = false, isActive = true, suspendue = null } = {}) {
  const p = await createUser({ role: "partenaire", country: "MA" });
  await Subscription.create({
    vendor: p._id, plan,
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
