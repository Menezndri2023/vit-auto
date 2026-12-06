import { describe, it, expect } from "vitest";
import Review from "../models/Review.js";
import AvisInvitation from "../models/AvisInvitation.js";
import { retirerAnciensIndexAvis } from "../utils/indexAvis.js";
import { creerInvitation, deposerAvisInvite } from "../controllers/avisInvitationController.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Production, 06/12 : la collection des avis portait encore l'index unique
// booking_1_reviewer_1 (ancien schéma). On le recrée ici pour reproduire la
// base réelle, puis on vérifie que la migration le retire.
async function lien(loueur) {
  const { req, res } = mockReqRes({ user: loueur, body: {} });
  await creerInvitation(req, res);
  return res.body.lien.split("/avis/")[1];
}

describe("Migration des anciens index d'avis", () => {
  it("retire booking_1_reviewer_1 : un client peut alors noter deux loueurs hors site", async () => {
    await Review.init();
    await Review.collection.createIndex({ booking: 1, reviewer: 1 }, { unique: true, name: "booking_1_reviewer_1" });

    const retires = await retirerAnciensIndexAvis(Review);
    expect(retires).toEqual(["booking_1_reviewer_1"]);
    const noms = (await Review.collection.indexes()).map((i) => i.name);
    expect(noms).not.toContain("booking_1_reviewer_1");
    expect(noms).toEqual(expect.arrayContaining(["un_avis_par_commande_et_cible", "un_avis_hors_site_par_loueur", "une_invitation_un_avis"]));

    const client = await createUser({ role: "client" });
    for (const loueur of [await createUser({ role: "partenaire" }), await createUser({ role: "partenaire" })]) {
      const { req, res } = mockReqRes({ user: client, params: { jeton: await lien(loueur) }, body: { note: 5 } });
      await deposerAvisInvite(req, res);
      expect(res.statusCode, JSON.stringify(res.body)).toBe(201);
    }
    expect(await Review.countDocuments({ reviewer: client._id })).toBe(2);
    expect(await AvisInvitation.countDocuments({ utiliseeLe: { $ne: null } })).toBe(2);

    // Rejouée, elle ne retire plus rien.
    expect(await retirerAnciensIndexAvis(Review)).toEqual([]);
  });
});
