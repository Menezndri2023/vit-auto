import { describe, it, expect } from "vitest";
import { createBooking, reglerEcheance, consulterEcheancier } from "../controllers/bookingController.js";
import { updateDriver, createDriver } from "../controllers/driverController.js";
import Booking from "../models/Booking.js";
import Driver from "../models/Driver.js";
import Subscription from "../models/Subscription.js";
import {
  ajouterMois, remiseApplicable, montantContrat,
  construireEcheancier, statutEcheance, resteAEncaisser,
} from "../services/miseADisposition.js";
import { createUser, createDriverDoc, donnerPalier } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// ── Mise à disposition longue durée (2026-09-27) ───────────────────────────
//
// Ce qui existait déjà : le tarif au mois (2026-09-16) et l'unité « mois » à
// la réservation. Un client pouvait donc réserver six mois — mais il les
// payait d'un bloc, et douze mois coûtaient exactement douze fois un mois.
// Aucune entreprise ne signe à ces conditions, et le chauffeur n'avait aucun
// levier pour transformer des missions ponctuelles en revenu récurrent.
//
// L'outil ajoute donc DEUX choses, et deux seulement : une remise par palier
// d'engagement, et un échéancier mensuel. Le rail de paiement est intact.
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };

const OFFRE = {
  active: true, dureeMinMois: 3, dureeMaxMois: 12,
  paliers: [{ aPartirDeMois: 6, remisePourcent: 10 }, { aPartirDeMois: 12, remisePourcent: 20 }],
};

async function chauffeurSousContrat(offre = OFFRE, driverOverrides = {}) {
  // ⚠️ Depuis le 2026-09-27 l'immunité ne couvre plus les outils : configurer
  // une mise à disposition demande un palier Business RÉEL. `isFounder: true`
  // n'y suffit pas — `fondateurActif` lit un dossier PartnerOnboarding.
  const owner = await createUser({ role: "partenaire", isFounder: true });
  await donnerPalier(owner, "business");
  const driver = await createDriverDoc({ owner: owner._id, tarifMois: 1000, ...driverOverrides });
  await Driver.updateOne({ _id: driver._id }, { $set: { miseADisposition: offre } });
  return { owner, driver: await Driver.findById(driver._id) };
}

const reserver = async (driver, chauffeur) => {
  const client = await createUser({ role: "client", emailVerified: true });
  const { req, res } = mockReqRes({
    user: client,
    body: {
      type: "chauffeur", clientInfo,
      documents: { identity: { type: "cni", frontImage: IMG } },
      driverId: driver._id.toString(), chauffeur,
    },
  });
  await createBooking(req, res);
  return { res, client };
};

describe("Mise à disposition — calcul du contrat", () => {
  it("le palier le plus long atteint l'emporte, les paliers ne sont pas supposés triés", () => {
    const offre = { paliers: [{ aPartirDeMois: 12, remisePourcent: 20 }, { aPartirDeMois: 6, remisePourcent: 10 }] };
    expect(remiseApplicable(offre, 3)).toBeNull();
    expect(remiseApplicable(offre, 6).remisePourcent).toBe(10);
    expect(remiseApplicable(offre, 11).remisePourcent).toBe(10);
    expect(remiseApplicable(offre, 12).remisePourcent).toBe(20);
  });

  it("un palier sans remise réelle est ignoré plutôt que refusé", () => {
    // Une saisie à 0 % est une erreur, jamais une intention : l'appliquer
    // afficherait au client une « remise » qui ne baisse rien.
    expect(remiseApplicable({ paliers: [{ aPartirDeMois: 6, remisePourcent: 0 }] }, 12)).toBeNull();
  });

  it("la mensualité est arrondie AVANT d'être multipliée : pas de reliquat de centimes", () => {
    // 333,33 × 3 = 999,99 et non 1 000 : c'est la mensualité que le client
    // paie chaque mois, donc c'est elle qui fait foi. L'inverse laisserait un
    // centime orphelin sur la dernière échéance, que personne ne sait
    // expliquer au client.
    const driver = { tarifMois: 1000, miseADisposition: { paliers: [{ aPartirDeMois: 3, remisePourcent: 66.667 }] } };
    const devis = montantContrat(driver, 3);
    expect(devis.mensualite).toBe(333.33);
    expect(devis.total).toBe(999.99);
  });

  it("sans offre, le contrat vaut exactement tarif × durée", () => {
    const devis = montantContrat({ tarifMois: 1000 }, 12);
    expect(devis.total).toBe(12000);
    expect(devis.remisePourcent).toBe(0);
  });
});

describe("Mise à disposition — échéancier", () => {
  it("une échéance par mois, la première à la prise d'effet", () => {
    const e = construireEcheancier({ debut: new Date("2027-03-10T09:00:00.000Z"), dureeMois: 3, mensualite: 900 });
    expect(e.map((x) => x.numero)).toEqual([1, 2, 3]);
    expect(e[0].dateEcheance.getUTCMonth()).toBe(2);
    expect(e[1].dateEcheance.getUTCMonth()).toBe(3);
    expect(e[2].dateEcheance.getUTCMonth()).toBe(4);
  });

  it("le 31 janvier + 1 mois tombe au 28 février, jamais au 3 mars", () => {
    // Le débordement natif de JavaScript ferait purement SAUTER l'échéance
    // de février — un mois facturé qui n'apparaît nulle part.
    expect(ajouterMois(new Date(2027, 0, 31), 1).getMonth()).toBe(1);
    expect(ajouterMois(new Date(2027, 0, 31), 1).getDate()).toBe(28);
    expect(ajouterMois(new Date(2028, 0, 31), 1).getDate()).toBe(29); // 2028 bissextile
  });

  it("le supplément de zone est porté par la PREMIÈRE échéance, jamais réparti", () => {
    const e = construireEcheancier({ debut: new Date("2027-03-01"), dureeMois: 3, mensualite: 900, supplementInitial: 50 });
    expect(e[0].montant).toBe(950);
    expect(e[1].montant).toBe(900);
  });

  it("une échéance à venir devient due à sa date, et réglée reste réglée", () => {
    const b = { status: "confirmed" };
    const futur = { dateEcheance: new Date("2099-01-01") };
    const passe = { dateEcheance: new Date("2020-01-01") };
    expect(statutEcheance(futur, b)).toBe("a_venir");
    expect(statutEcheance(passe, b)).toBe("due");
    expect(statutEcheance({ ...passe, regleeLe: new Date() }, b)).toBe("reglee");
  });

  it("annuler la commande éteint ce qui restait dû, sans effacer ce qui fut réglé", () => {
    // Le statut est CALCULÉ : sans cela, il faudrait penser à parcourir les
    // échéances à chaque annulation — l'oubli classique.
    const annulee = { status: "cancelled" };
    expect(statutEcheance({ dateEcheance: new Date("2020-01-01") }, annulee)).toBe("annulee");
    expect(statutEcheance({ dateEcheance: new Date("2020-01-01"), regleeLe: new Date() }, annulee)).toBe("reglee");
  });
});

describe("Mise à disposition — à la réservation", () => {
  it("douze mois d'engagement déclenchent la remise, et la somme des échéances vaut le total", async () => {
    const { driver } = await chauffeurSousContrat();
    const { res } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 12 });
    expect(res.statusCode).toBe(201);

    // 1 000 − 20 % = 800 par mois, soit 9 600 au lieu de 12 000.
    const contrat = res.body.booking.chauffeur.contrat;
    expect(contrat.remisePourcent).toBe(20);
    expect(contrat.mensualite).toBe(800);
    expect(res.body.booking.montantBase).toBe(9600);

    // L'invariant qui compte : l'échéancier DÉCOUPE le montant, il ne s'y ajoute pas.
    expect(contrat.echeances).toHaveLength(12);
    const somme = contrat.echeances.reduce((s, e) => s + e.montant, 0);
    expect(Math.round(somme * 100) / 100).toBe(res.body.booking.montantBase);
  });

  it("sous la durée minimale, rien ne change : ni contrat, ni remise", async () => {
    const { driver } = await chauffeurSousContrat();
    const { res } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 2 });
    expect(res.statusCode).toBe(201);
    expect(res.body.booking.montantBase).toBe(2000);
    expect(res.body.booking.chauffeur.contrat?.dureeMois ?? null).toBeNull();
  });

  it("offre inactive : le tarif au mois continue de fonctionner comme avant", async () => {
    // Règle du chantier : un outil de palier n'enlève JAMAIS ce qui était
    // déjà gratuit. Le tarif au mois existe depuis le 2026-09-16.
    const { driver } = await chauffeurSousContrat({ ...OFFRE, active: false });
    const { res } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 6 });
    expect(res.statusCode).toBe(201);
    expect(res.body.booking.montantBase).toBe(6000);
    expect(res.body.booking.chauffeur.contrat?.dureeMois ?? null).toBeNull();
  });

  it("au-delà de la durée maximale, le contrat est refusé plutôt que silencieusement raccourci", async () => {
    const { driver } = await chauffeurSousContrat();
    const { res } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 24 });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("CONTRACT_TOO_LONG");
  });

  it("le supplément de zone s'ajoute une fois au contrat, pas à chaque mois", async () => {
    const { driver } = await chauffeurSousContrat();
    await Driver.updateOne({ _id: driver._id }, { $set: { zonesTarifaires: [{ nom: "Aéroport", supplement: 50 }] } });
    const frais = await Driver.findById(driver._id);
    const { res } = await reserver(frais, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 6, zone: "Aéroport", destination: "Hôtel Atlas" });
    expect(res.statusCode).toBe(201);
    // 1 000 − 10 % = 900 × 6 = 5 400, + 50 une seule fois.
    expect(res.body.booking.montantBase).toBe(5450);
    expect(res.body.booking.chauffeur.contrat.echeances[0].montant).toBe(950);
  });
});

describe("Mise à disposition — règlement des échéances", () => {
  it("le partenaire constate un règlement, et le reste à encaisser baisse d'autant", async () => {
    const { owner, driver } = await chauffeurSousContrat();
    const { res } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 6 });
    const id = res.body.booking._id.toString();

    const { req: r1, res: s1 } = mockReqRes({ user: owner, params: { id, numero: "1" }, body: { moyenPaiement: "virement" } });
    await reglerEcheance(r1, s1);
    expect(s1.statusCode).toBe(200);
    expect(s1.body.echeances[0].statut).toBe("reglee");

    const apres = await Booking.findById(id);
    expect(resteAEncaisser(apres)).toBe(4500); // 5 400 − 900
  });

  it("une échéance déjà réglée ne se règle pas deux fois", async () => {
    const { owner, driver } = await chauffeurSousContrat();
    const { res } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 6 });
    const id = res.body.booking._id.toString();
    const regler = async () => {
      const { req, res: r } = mockReqRes({ user: owner, params: { id, numero: "1" }, body: {} });
      await reglerEcheance(req, r);
      return r;
    };
    expect((await regler()).statusCode).toBe(200);
    expect((await regler()).statusCode).toBe(409);
  });

  it("un tiers ne peut ni lire ni régler l'échéancier d'un contrat qui n'est pas le sien", async () => {
    const { driver } = await chauffeurSousContrat();
    const { res } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 6 });
    const id = res.body.booking._id.toString();
    const intrus = await createUser({ role: "partenaire" });

    const { req: r1, res: s1 } = mockReqRes({ user: intrus, params: { id, numero: "1" }, body: {} });
    await reglerEcheance(r1, s1);
    expect(s1.statusCode).toBe(403);

    const { req: r2, res: s2 } = mockReqRes({ user: intrus, params: { id } });
    await consulterEcheancier(r2, s2);
    expect(s2.statusCode).toBe(403);
  });

  it("le client lit son échéancier mais ne le règle pas lui-même", async () => {
    const { driver } = await chauffeurSousContrat();
    const { res, client } = await reserver(driver, { date: "2027-03-01T09:00:00.000Z", unite: "mois", quantite: 6 });
    const id = res.body.booking._id.toString();

    const { req: r1, res: s1 } = mockReqRes({ user: client, params: { id } });
    await consulterEcheancier(r1, s1);
    expect(s1.statusCode).toBe(200);
    expect(s1.body.echeances).toHaveLength(6);

    const { req: r2, res: s2 } = mockReqRes({ user: client, params: { id, numero: "1" }, body: {} });
    await reglerEcheance(r2, s2);
    expect(s2.statusCode).toBe(403);
  });
});

describe("Mise à disposition — verrou de palier", () => {
  // ⚠️ Ces tests avançaient l'horloge au-delà de l'immunité de lancement,
  // faute de quoi ils passaient au vert SANS RIEN VÉRIFIER. Décision de
  // l'exploitant du 2026-09-27 : l'immunité ne couvre plus les outils, le
  // verrou est actif maintenant. L'horloge simulée n'est donc plus nécessaire,
  // et les tests vérifient enfin la règle réellement servie en production.
  const activer = async (user, driver, offre) => {
    const { req, res } = mockReqRes({
      user, params: { id: driver._id.toString() },
      body: { miseADisposition: offre, profilePhoto: driver.profilePhoto },
    });
    await updateDriver(req, res);
    return res;
  };

  it("un partenaire sans le palier ne peut pas activer l'offre", async () => {
    // `isFounder: false` et aucun abonnement : le compte est au palier gratuit.
    const owner = await createUser({ role: "partenaire" });
    const driver = await createDriverDoc({ owner: owner._id, tarifMois: 1000 });
    const res = await activer(owner, driver, OFFRE);
    expect(res.statusCode).toBe(403);
    expect(res.body.feature).toBe("miseADisposition");
  });

  it("le palier Business l'ouvre, le gratuit ne l'ouvre pas", async () => {
    const owner = await createUser({ role: "partenaire" });
    const driver = await createDriverDoc({ owner: owner._id, tarifMois: 1000 });
    await donnerPalier(owner, "business");
    const res = await activer(owner, driver, OFFRE);
    expect(res.statusCode).toBe(200);
  });

  it("le tarif au mois, lui, reste GRATUIT : seul le contrat est vendu", async () => {
    // Ce qui est offert n'a aucune entrée dans FEATURE_MIN_PLAN, donc aucune
    // garde ne le ferme. Le tarif au mois existe depuis le 2026-09-16 et le
    // verrou ne doit pas le reprendre : c'est la remise d'engagement et
    // l'échéancier qui s'achètent, pas le fait de louer au mois.
    const owner = await createUser({ role: "partenaire" });
    const driver = await createDriverDoc({ owner: owner._id, tarifMois: 1000 });
    const { req, res } = mockReqRes({
      user: owner, params: { id: driver._id.toString() },
      body: { tarifMois: 1200, profilePhoto: driver.profilePhoto },
    });
    await updateDriver(req, res);
    expect(res.statusCode).toBe(200);
    expect((await Driver.findById(driver._id)).tarifMois).toBe(1200);
  });

  it("désactiver reste libre : on n'enferme pas un partenaire dans une promesse", async () => {
    const owner = await createUser({ role: "partenaire" });
    const driver = await createDriverDoc({ owner: owner._id, tarifMois: 1000 });
    await Driver.updateOne({ _id: driver._id }, { $set: { miseADisposition: OFFRE } });
    const res = await activer(owner, await Driver.findById(driver._id), { ...OFFRE, active: false });
    expect(res.statusCode).toBe(200);
    expect((await Driver.findById(driver._id)).miseADisposition.active).toBe(false);
  });

  it("pas de tarif au mois, pas d'offre : un contrat sans prix n'est pas un contrat", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true });
    await donnerPalier(owner, "business");
    const driver = await createDriverDoc({ owner: owner._id, tarifMois: null });
    const res = await activer(owner, driver, OFFRE);
    expect(res.statusCode).toBe(400);
  });

  it("un palier de remise au-delà de la durée maximale est refusé", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true });
    await donnerPalier(owner, "business");
    const driver = await createDriverDoc({ owner: owner._id, tarifMois: 1000 });
    const res = await activer(owner, driver, { ...OFFRE, dureeMaxMois: 6, paliers: [{ aPartirDeMois: 12, remisePourcent: 20 }] });
    expect(res.statusCode).toBe(400);
  });
});

describe("Outils saisis dès la PUBLICATION", () => {
  // ⚠️ Trou réel trouvé le 2026-09-27 en câblant les écrans : les
  // normaliseurs n'étaient appelés qu'à l'ÉDITION. Un partenaire saisissait
  // ses zones ou son offre au formulaire de publication et elles
  // disparaissaient sans un mot — le champ n'était pas déclaré dans la
  // création, donc Mongoose l'ignorait. Écriture perdue en silence.
  const publier = async (user, corps) => {
    const { req, res } = mockReqRes({ user, body: {
      firstName: "Ama", lastName: "Koné", title: "Chauffeur pro",
      profilePhoto: IMG, cv: "https://cdn.example.test/cv.pdf",
      disponibilite: "Temps plein", zone: "Abidjan", experience: "5 ans",
      tarifHeure: 100, tarifMois: 1000,
      horaires: { jours: ["lun", "sam"] }, inclus: { carburant: false, peage: false, parking: false },
      identityDocument: { type: "cni", frontImage: IMG },
      licenseDocument: { frontImage: IMG },
      ...corps,
    } });
    await createDriver(req, res);
    return res;
  };

  it("l'offre saisie à la publication est bien enregistrée", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true, sellerType: "particulier" });
    await donnerPalier(owner, "business");
    const res = await publier(owner, { miseADisposition: OFFRE });
    expect(res.statusCode).toBe(201);
    const driver = await Driver.findById(res.body.driver?._id || res.body._id);
    expect(driver.miseADisposition.active).toBe(true);
    expect(driver.miseADisposition.paliers).toHaveLength(2);
  });

  it("les zones tarifaires saisies à la publication sont bien enregistrées", async () => {
    const owner = await createUser({ role: "partenaire", isFounder: true, sellerType: "particulier" });
    await donnerPalier(owner, "individuel_plus");
    const res = await publier(owner, { zonesTarifaires: [{ nom: "Aéroport", supplement: 50 }] });
    expect(res.statusCode).toBe(201);
    const driver = await Driver.findById(res.body.driver?._id || res.body._id);
    expect(driver.zonesTarifaires).toHaveLength(1);
    expect(driver.zonesTarifaires[0].supplement).toBe(50);
  });

  it("le verrou de palier s'applique AUSSI à la publication", async () => {
    // Plus besoin d'avancer l'horloge : le verrou est actif en production
    // depuis le 2026-09-27.
    const owner = await createUser({ role: "partenaire", sellerType: "particulier" });
    const res = await publier(owner, { miseADisposition: OFFRE });
    expect(res.statusCode).toBe(403);
    expect(res.body.feature).toBe("miseADisposition");
  });
});
