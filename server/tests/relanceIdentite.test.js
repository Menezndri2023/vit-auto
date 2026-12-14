import { describe, it, expect, vi } from "vitest";
import { dispatch } from "../queue/index.js";
import { relancerIdentite, TITRE_RELANCE_IDENTITE } from "../services/relanceIdentite.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { EMAIL_COMPTE_DEMO } from "../services/demo/annoncesDemo.js";
import { createUser } from "./helpers/fixtures.js";

// Exploitant, 14/12/2026 : relance unique, trois canaux, des partenaires non
// vérifiés dont les 3 relances automatiques étaient déjà épuisées.
const relances = (user, nombre) => User.updateOne({ _id: user._id }, { $set: { "validationPartenaire.relances.nombre": nombre } });

describe("Relance unique — identité non vérifiée", () => {
  it("relance seulement le partenaire non vérifié aux relances épuisées, sur les trois canaux", async () => {
    const epuise = await createUser({ role: "partenaire", firstName: "Weidi", sellerType: "particulier", kycStatus: "EN_ATTENTE" });
    const enCycle = await createUser({ role: "partenaire", sellerType: "particulier", kycStatus: "EN_ATTENTE" });
    const verifie = await createUser({ role: "partenaire", sellerType: "particulier", kycStatus: "VERIFIE" });
    const test = await createUser({ role: "partenaire", sellerType: "particulier", kycStatus: "EN_ATTENTE", isTestAccount: true });
    const demo = await createUser({ role: "partenaire", sellerType: "particulier", kycStatus: "EN_ATTENTE", email: EMAIL_COMPTE_DEMO });
    await relances(epuise, 3);
    await relances(enCycle, 1);
    await relances(verifie, 3);
    await relances(test, 3);
    await relances(demo, 3);

    const wa = vi.spyOn(dispatch, "nouvelleDemandePartenaire").mockResolvedValue();
    const n = await relancerIdentite();
    expect(n).toBe(1);

    const notifs = await Notification.find({ titre: TITRE_RELANCE_IDENTITE }).lean();
    expect(notifs).toHaveLength(1);
    const [notif] = notifs;
    expect(String(notif.user)).toBe(String(epuise._id));
    expect(notif.skipEmail).toBe(false); // e-mail : filet de Notification
    expect(notif.lien).toBe("/vendor/dossier");
    expect(notif.message).toContain("Bonjour Weidi,");
    expect(notif.message).toContain("Il vous reste à fournir : ");
    expect(notif.message).toContain("Pièce d'identité et selfie");
    expect(notif.message).toContain("Vos annonces restent en ligne");
    expect(notif.message).toContain("vit-auto.com/vendor/dossier");
    expect(notif.message).not.toMatch(/fondateur|founding|offre partenaire/i);

    expect(wa).toHaveBeenCalledTimes(1);
    const [cible, params] = wa.mock.calls[0];
    expect(String(cible)).toBe(String(epuise._id));
    expect(params.reference).toBe("Mon dossier");
    expect(params.detail.length).toBeLessThanOrEqual(300);
    wa.mockRestore();
  });
});
