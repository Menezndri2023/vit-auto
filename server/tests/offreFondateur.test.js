import { describe, it, expect } from "vitest";
import { etatOffre, modifierOffre, OffreError } from "../services/offreFondateur.js";
import PricingConfig from "../models/PricingConfig.js";

// Offre Partenaire (2026-12-11) : fermeture automatique au 30/06/2027,
// interrupteur de l'admin général pour fermer plus tôt ou reconduire.
const rejet = async (p) => { try { await p; } catch (e) { return e; } throw new Error("aurait dû échouer"); };

describe("Offre Partenaire — ouverte, échue, fermée, reconduite", () => {
  it("ouverte par défaut jusqu'au 30/06/2027 inclus, fermée automatiquement le lendemain", async () => {
    expect((await etatOffre(new Date("2027-06-30T12:00:00Z"))).ouverte).toBe(true);
    const apres = await etatOffre(new Date("2027-07-01T08:00:00Z"));
    expect(apres).toMatchObject({ ouverte: false, raison: "echue" });
  });

  it("l'interrupteur ferme l'offre avant sa date, puis la rouvre", async () => {
    const now = new Date("2027-01-15T10:00:00Z");
    expect(await modifierOffre({ ouverte: false }, now)).toMatchObject({ ouverte: false, raison: "fermee" });
    const relu = await PricingConfig.findOne({ key: "global" }).lean();
    expect(relu.offreFondateur.ouverte).toBe(false); // vraiment écrit (Mongoose strict)
    expect((await modifierOffre({ ouverte: true }, now)).ouverte).toBe(true);
  });

  it("reconduire une offre échue exige une nouvelle date à venir, valable jusqu'à la fin du jour", async () => {
    const now = new Date("2027-08-01T10:00:00Z");
    expect((await rejet(modifierOffre({ ouverte: true }, now)))).toBeInstanceOf(OffreError);
    expect((await rejet(modifierOffre({ ouverte: true, finInscriptions: "2027-07-15" }, now))).status).toBe(400);
    const e = await modifierOffre({ ouverte: true, finInscriptions: "2027-12-31" }, now);
    expect(e.ouverte).toBe(true);
    expect(e.finInscriptions.toISOString()).toBe("2027-12-31T23:59:59.000Z");
    expect((await etatOffre(new Date("2028-01-01T00:00:01Z"))).ouverte).toBe(false);
  });

  it("refuse une demande sans état explicite", async () => {
    expect((await rejet(modifierOffre({}))).status).toBe(400);
  });
});
