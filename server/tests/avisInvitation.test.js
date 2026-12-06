import { describe, it, expect } from "vitest";
import { creerInvitation, mesInvitations, lireInvitation, deposerAvisInvite } from "../controllers/avisInvitationController.js";
import { getPublicProfile } from "../controllers/usersController.js";
import { getReviews, getShowcaseReviews } from "../controllers/reviewController.js";
import AvisInvitation from "../models/AvisInvitation.js";
import Review from "../models/Review.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Exploitant, 2026-12-06 : le loueur invite les clients qu'il a servis hors du
// site à le noter. Lien personnel à usage unique ; avis marqué « hors site ».

async function invitation(loueur, repere = "") {
  const { req, res } = mockReqRes({ user: loueur, body: { repere } });
  await creerInvitation(req, res);
  expect(res.statusCode, JSON.stringify(res.body)).toBe(201);
  const jeton = res.body.lien.split("/avis/")[1];
  return { jeton, body: res.body };
}

async function deposer(user, jeton, body) {
  const { req, res } = mockReqRes({ user, params: { jeton }, body });
  await deposerAvisInvite(req, res);
  return res;
}

describe("Invitations à noter un loueur (clients hors site)", () => {
  it("parcours complet : lien → avis publié, marqué hors site, compté dans la note du loueur, loueur prévenu", async () => {
    const loueur = await createUser({ role: "partenaire", country: "MA" });
    await User.updateOne({ _id: loueur._id }, { "business.companyName": "Atlas Location" });
    const client = await createUser({ role: "client" });

    const { jeton, body } = await invitation({ ...loueur.toObject(), business: { companyName: "Atlas Location" } }, "Karim, Clio du 12/11");
    expect(body.lien).toMatch(/\/avis\/[A-Za-z0-9_-]{32}$/);
    expect(body.loueur).toBe("Atlas Location");

    // Page publique du lien : nom du loueur, jamais le repère.
    {
      const { req, res } = mockReqRes({ params: { jeton } });
      await lireInvitation(req, res);
      expect(res.body).toMatchObject({ statut: "en_attente", loueur: { nom: "Atlas Location" } });
      expect(JSON.stringify(res.body)).not.toMatch(/Karim/);
    }

    const r = await deposer(client, jeton, { note: 5, commentaire: "Voiture propre, remise à l'heure à l'aéroport." });
    expect(r.statusCode, JSON.stringify(r.body)).toBe(201);

    const avis = await Review.findOne({ reviewer: client._id }).lean();
    expect(avis).toMatchObject({ targetType: "partner", origine: "hors_site", note: 5 });
    expect(String(avis.targetId)).toBe(String(loueur._id));
    expect(avis.booking).toBeUndefined();

    // Liste publique des avis du loueur : l'origine est exposée (mention à l'écran).
    {
      const { req, res } = mockReqRes({ query: { targetType: "partner", targetId: String(loueur._id) } });
      await getReviews(req, res);
      expect(res.body.reviews.map((x) => x.origine)).toEqual(["hors_site"]);
    }
    // Page d'accueil : signalé comme hors site.
    {
      const { req, res } = mockReqRes({ query: {} });
      await getShowcaseReviews(req, res);
      const sienne = res.body.reviews.find((x) => String(x._id) === String(avis._id));
      expect(sienne?.horsSite).toBe(true);
    }
    // Note globale du loueur : compte désormais les avis sur l'agence.
    {
      const { req, res } = mockReqRes({ params: { id: String(loueur._id) } });
      await getPublicProfile(req, res);
      expect(res.body.rating).toEqual({ average: 5, count: 1 });
    }
    // Loueur prévenu, et son tableau de bord montre l'avis reçu.
    const notif = await Notification.findOne({ user: loueur._id, type: "new_review" }).lean();
    expect(notif?.lien).toBe("/vendor/dashboard?tab=clients");
    {
      const { req, res } = mockReqRes({ user: loueur });
      await mesInvitations(req, res);
      expect(res.body.invitations).toHaveLength(1);
      expect(res.body.invitations[0]).toMatchObject({ statut: "utilisee", repere: "Karim, Clio du 12/11", lien: null, avis: { note: 5 } });
    }
  });

  it("un lien ne sert qu'une fois, et un client ne note un loueur qu'une fois", async () => {
    const loueur = await createUser({ role: "partenaire" });
    const a = await createUser({ role: "client" });
    const b = await createUser({ role: "client" });
    const { jeton } = await invitation(loueur);

    expect((await deposer(a, jeton, { note: 4 })).statusCode).toBe(201);
    expect((await deposer(b, jeton, { note: 1 })).statusCode).toBe(409);

    // Un second lien du même loueur ne permet pas au même client de renoter.
    const { jeton: j2 } = await invitation(loueur);
    expect((await deposer(a, j2, { note: 1 })).statusCode).toBe(409);
    // … et ce second lien reste utilisable par un autre client.
    expect((await deposer(b, j2, { note: 3 })).statusCode).toBe(201);
    expect(await Review.countDocuments({ targetId: loueur._id })).toBe(2);
  });

  it("deux envois simultanés sur le même lien ne créent qu'un avis", async () => {
    const loueur = await createUser({ role: "partenaire" });
    const a = await createUser({ role: "client" });
    const b = await createUser({ role: "client" });
    const { jeton } = await invitation(loueur);
    const codes = (await Promise.all([deposer(a, jeton, { note: 5 }), deposer(b, jeton, { note: 5 })])).map((r) => r.statusCode).sort();
    expect(codes).toEqual([201, 409]);
    expect(await Review.countDocuments({ targetId: loueur._id })).toBe(1);
  });

  it("refus : propre agence, lien expiré, note invalide, client qui crée un lien", async () => {
    const loueur = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client" });
    const { jeton } = await invitation(loueur);

    expect((await deposer(loueur, jeton, { note: 5 })).statusCode).toBe(403);
    expect((await deposer(client, jeton, { note: 6 })).statusCode).toBe(400);
    expect((await deposer(client, jeton, { note: 0 })).statusCode).toBe(400);

    await AvisInvitation.updateOne({ jeton }, { expireLe: new Date(Date.now() - 1000) });
    expect((await deposer(client, jeton, { note: 5 })).statusCode).toBe(410);
    expect((await deposer(client, "inexistant", { note: 5 })).statusCode).toBe(404);

    const { req, res } = mockReqRes({ user: client, body: {} });
    await creerInvitation(req, res);
    expect(res.statusCode).toBe(403);
    expect(await Review.countDocuments({ targetId: loueur._id })).toBe(0);
  });

  it("les avis sur réservation restent uniques par commande malgré l'index partiel", async () => {
    await Review.init();
    const client = await createUser({ role: "client" });
    const cible = await createUser({ role: "partenaire" });
    const booking = new Review.base.Types.ObjectId();
    await Review.create({ booking, reviewer: client._id, targetType: "partner", targetId: cible._id, note: 4 });
    await expect(Review.create({ booking, reviewer: client._id, targetType: "partner", targetId: cible._id, note: 2 }))
      .rejects.toMatchObject({ code: 11000 });
    // Un avis « site » sans réservation reste refusé.
    await expect(Review.create({ reviewer: client._id, targetType: "partner", targetId: cible._id, note: 2 }))
      .rejects.toThrow(/booking/);
  });
});
