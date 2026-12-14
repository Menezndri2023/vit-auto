import { describe, it, expect, vi } from "vitest";
import { dispatch } from "../queue/index.js";
import { avertirDepassementsQuota, depassementsDeQuota, TITRE_AVERTISSEMENT_QUOTA } from "../services/avertissementQuota.js";
import Notification from "../models/Notification.js";
import { EMAIL_COMPTE_DEMO } from "../services/demo/annoncesDemo.js";
import { createUser, createVehicleDoc, donnerPalier, rendreFondateur } from "./helpers/fixtures.js";

// Exploitant, 14/12/2026 : les partenaires déjà au-delà du quota de leur
// formule sont prévenus UNE fois : application, e-mail et WhatsApp.
const flotte = async (owner, n, type = "location") => {
  for (let i = 0; i < n; i++) await createVehicleDoc({ owner, type, title: `Voiture ${i}` });
};

describe("Avertissement unique des partenaires au-delà du quota", () => {
  it("prévient seulement le partenaire gratuit au-delà de 5 annonces, sur les trois canaux", async () => {
    const audela = await createUser({ role: "partenaire", firstName: "Karim", partnerActivity: "loueur" });
    const pile = await createUser({ role: "partenaire", partnerActivity: "loueur" });
    const pro = await createUser({ role: "partenaire", partnerActivity: "loueur" });
    const fondateur = await createUser({ role: "partenaire", partnerActivity: "loueur" });
    const test = await createUser({ role: "partenaire", partnerActivity: "loueur", isTestAccount: true });
    await flotte(audela._id, 7);
    await flotte(pile._id, 5);
    await flotte(pro._id, 7);
    await donnerPalier(pro, "business");
    await flotte(fondateur._id, 7);
    await rendreFondateur(fondateur);
    await flotte(test._id, 7);
    const demo = await createUser({ role: "partenaire", partnerActivity: "loueur", email: EMAIL_COMPTE_DEMO });
    await flotte(demo._id, 7);

    const wa = vi.spyOn(dispatch, "nouvelleDemandePartenaire").mockResolvedValue();
    const n = await avertirDepassementsQuota();
    expect(n).toBe(1);

    const notifs = await Notification.find({ titre: TITRE_AVERTISSEMENT_QUOTA }).lean();
    expect(notifs).toHaveLength(1);
    const [notif] = notifs;
    expect(String(notif.user)).toBe(String(audela._id));
    // E-mail : le filet de Notification part (pas de skipEmail).
    expect(notif.skipEmail).toBe(false);
    // WhatsApp : modèle approuvé, au seul partenaire concerné.
    expect(wa).toHaveBeenCalledTimes(1);
    const [cible, params] = wa.mock.calls[0];
    expect(String(cible)).toBe(String(audela._id));
    expect(params.reference).toBe("Mes annonces");
    expect(params.detail).toContain("7 annonces actives en Location pour 5 incluses");
    expect(params.detail).toContain("rien n'est retiré");
    expect(params.detail.length).toBeLessThanOrEqual(300);
    wa.mockRestore();
    expect(notif.lien).toBe("/vendor/dashboard?tab=annonces");
    expect(notif.message).toContain("Bonjour Karim,");
    expect(notif.message).toContain("5 avec l'Espace Gratuit, 100 avec l'Espace Pro");
    expect(notif.message).toContain("Vous avez aujourd'hui 7 annonces actives en Location");
    expect(notif.message).toContain("rien n'est retiré");
    expect(notif.message).toContain("vit-auto.com/plans");
    // Offre Partenaire ≠ vérification : le message n'en parle pas.
    expect(notif.message).not.toMatch(/vérifi|fondateur|founding/i);
  });

  it("compte les annonces par secteur (un secteur à 4, l'autre à 6 → un seul dépassement)", async () => {
    const p = await createUser({ role: "partenaire", partnerActivity: "loueur", partnerActivities: ["vendeur"] });
    await flotte(p._id, 4, "location");
    await flotte(p._id, 6, "vente");
    const liste = await depassementsDeQuota();
    const pour = liste.filter((d) => String(d.user) === String(p._id));
    expect(pour).toEqual([expect.objectContaining({ secteur: "vendeur", actives: 6, quota: 5 })]);
  });
});
