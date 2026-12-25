import { describe, it, expect, vi, beforeEach } from "vitest";

// E-mails capturés : on vérifie leur destinataire et leur contenu, rien ne part.
const envoyes = vi.hoisted(() => []);
vi.mock("../config/email.js", async (original) => ({
  ...(await original()),
  sendEmail: vi.fn(async (m) => { envoyes.push(m); return { id: "simule" }; }),
}));

import { appliquerDatesGrilleGratuite, envoyerPreavisGrilleGratuite, preavisGrilleGratuiteSiEcheance, textePreavis } from "../services/preavisGrilleGratuite.js";
import PricingConfig from "../models/PricingConfig.js";
import Notification from "../models/Notification.js";
import { DEFAULT_PRICING_CONFIG } from "../config/defaultPricingConfig.js";
import { createUser, donnerPalier, rendreFondateur } from "./helpers/fixtures.js";

// Grille de l'Espace Gratuit dès maintenant (lot 3, exploitant 23/12/2026) :
// dates posées une fois sur la configuration ; comptes existants à la fin de
// l'Offre Fondateur (01/07/2027), préavis envoyé 30 jours avant, jamais au
// déploiement (exploitant 25/12/2026), aux seuls partenaires dont la
// commission changera.
const JOUR = 24 * 3600 * 1000;
const iso = (d) => new Date(d).toISOString();

async function compteAncien(champs = {}) {
  const u = await createUser({ role: "partenaire", partnerActivity: "loueur", activity: "loueur", ...champs });
  await u.collection.updateOne({ _id: u._id }, { $set: { createdAt: new Date(Date.now() - 20 * JOUR) } });
  return u;
}

beforeEach(() => { envoyes.length = 0; });

describe("Dates de la grille gratuit (migration unique)", () => {
  it("une configuration qui porte encore le 01/07/2027 prend les dates du lot ; préavis jamais sous 30 jours", async () => {
    await PricingConfig.collection.insertOne({ key: "global", commissions: { gratuitDepuis: new Date("2027-07-01T00:00:00Z") } });
    const maintenant = new Date("2026-12-26T10:00:00Z");
    const r = await appliquerDatesGrilleGratuite(maintenant);
    expect(r.modifie).toBe(true);
    const c = (await PricingConfig.findOne({ key: "global" }).lean()).commissions;
    expect(iso(c.gratuitDepuis)).toBe(iso(DEFAULT_PRICING_CONFIG.commissions.gratuitDepuis));
    expect(iso(c.gratuitAnciensDepuis)).toBe(iso(DEFAULT_PRICING_CONFIG.commissions.gratuitAnciensDepuis));

    expect(iso(c.gratuitAnciensDepuis)).toBe("2027-07-01T00:00:00.000Z"); // fin de l'Offre Fondateur

    // Déploiement tardif : la date des comptes anciens recule pour garder 30 jours pleins.
    await PricingConfig.updateOne({ key: "global" }, { $set: { "commissions.gratuitDepuis": new Date("2027-07-01T00:00:00Z") } });
    await appliquerDatesGrilleGratuite(new Date("2027-06-15T10:00:00Z"));
    const c2 = (await PricingConfig.findOne({ key: "global" }).lean()).commissions;
    expect(iso(c2.gratuitAnciensDepuis)).toBe("2027-07-16T00:00:00.000Z");
  });

  it("une date choisie par l'administration n'est pas touchée", async () => {
    await PricingConfig.collection.insertOne({ key: "global", commissions: { gratuitDepuis: new Date("2027-03-01T00:00:00Z") } });
    expect((await appliquerDatesGrilleGratuite()).modifie).toBe(false);
    const c = (await PricingConfig.findOne({ key: "global" }).lean()).commissions;
    expect(iso(c.gratuitDepuis)).toBe("2027-03-01T00:00:00.000Z");
  });
});

describe("Préavis aux partenaires existants", () => {
  it("seul un compte ancien sans offre ni abonnement est prévenu, avec SES taux, une notification et un e-mail", async () => {
    const anciens = new Date(Date.now() + 30 * JOUR);
    await PricingConfig.updateOne({ key: "global" }, { $set: {
      "commissions.standard": DEFAULT_PRICING_CONFIG.commissions.standard, "commissions.premium": DEFAULT_PRICING_CONFIG.commissions.premium,
      "commissions.gratuitDepuis": new Date(Date.now() - JOUR), "commissions.gratuitAnciensDepuis": anciens,
      foundingPartner: DEFAULT_PRICING_CONFIG.foundingPartner,
    } }, { upsert: true });

    const loueur = await compteAncien({ firstName: "Karim" });
    const nouveau = await createUser({ role: "partenaire", partnerActivity: "loueur" });
    const abonne = await compteAncien();
    await donnerPalier(abonne, "business");
    const fondateur = await compteAncien();
    await rendreFondateur(fondateur);
    const test = await compteAncien({ isTestAccount: true });

    const r = await envoyerPreavisGrilleGratuite();
    expect(r).toMatchObject({ prevenus: 1, emails: 1 });

    const n = await Notification.find({ type: "conditions_tarifaires" }).lean();
    expect(n.map((x) => String(x.user))).toEqual([String(loueur._id)]);
    expect(n[0].lien).toBe("/profile?onglet=formule");
    expect(n[0].message).toContain("Location 10 % → 15 %");
    expect(n[0].message).not.toMatch(/Chauffeur/); // métier du partenaire seulement
    expect(n[0].message).toContain("Vos réservations déjà conclues gardent leur taux");

    expect(envoyes).toHaveLength(1);
    expect(envoyes[0].to).toBe(loueur.email);
    expect(envoyes[0].html).toContain("Karim");
    expect(envoyes[0].html).toContain("vos taux actuels restent valables jusqu'au");
    expect(envoyes[0].html).toContain("Offre Partenaire Fondateur");
    for (const u of [nouveau, abonne, fondateur, test]) {
      expect(envoyes.some((m) => m.to === u.email)).toBe(false);
    }
  });

  it("texte : sans offre ouverte, seul l'Espace Pro est proposé", () => {
    const t = textePreavis({
      commissions: { actuelle: { location: 0.1 }, future: { location: 0.15 }, aPartirDu: "2027-07-01T00:00:00Z" },
      metiers: ["location"], offreOuverte: false,
    });
    expect(t.titre).toBe("Votre commission évolue le 01/07/2027");
    expect(t.message).toContain("Pour garder vos taux actuels : l'Espace Pro.");
  });
});

describe("Préavis envoyé 30 jours avant, une seule fois", () => {
  const poser = (anciens) => PricingConfig.updateOne({ key: "global" }, { $set: {
    "commissions.standard": DEFAULT_PRICING_CONFIG.commissions.standard, "commissions.premium": DEFAULT_PRICING_CONFIG.commissions.premium,
    "commissions.gratuitDepuis": new Date(Date.now() - JOUR), "commissions.gratuitAnciensDepuis": anciens,
    foundingPartner: DEFAULT_PRICING_CONFIG.foundingPartner,
  } }, { upsert: true });

  it("rien avant J-30 ; à J-30 tous les concernés une fois ; jamais deux fois ; rien après la date", async () => {
    const loueur = await compteAncien();

    await poser(new Date(Date.now() + 60 * JOUR));
    expect(await preavisGrilleGratuiteSiEcheance()).toMatchObject({ envoye: false, raison: "trop_tot" });
    expect(await Notification.countDocuments({ type: "conditions_tarifaires" })).toBe(0);
    expect(envoyes).toHaveLength(0);

    await poser(new Date(Date.now() + 29 * JOUR));
    expect(await preavisGrilleGratuiteSiEcheance()).toMatchObject({ envoye: true, prevenus: 1, emails: 1 });
    expect(await preavisGrilleGratuiteSiEcheance()).toMatchObject({ envoye: false, raison: "deja_envoye" });
    expect(await Notification.countDocuments({ type: "conditions_tarifaires", user: loueur._id })).toBe(1);
    expect(envoyes).toHaveLength(1);

    await poser(new Date(Date.now() - JOUR));
    expect(await preavisGrilleGratuiteSiEcheance()).toMatchObject({ envoye: false, raison: "date_passee" });
  });
});
