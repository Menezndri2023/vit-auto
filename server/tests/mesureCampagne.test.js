import { describe, it, expect } from "vitest";
import MesureCampagne from "../models/MesureCampagne.js";
import { compterEtapeCampagne, entonnoirCampagnes } from "../services/mesureCampagne.js";
import { createUser } from "./helpers/fixtures.js";

// Entonnoir des campagnes de recrutement (23/12/2026) : compteurs anonymes.
const MAINTENANT = new Date("2026-12-23T12:00:00Z");

describe("Compteur des campagnes", () => {
  it("compte chaque étape par jour, campagne et source, valeurs nettoyées", async () => {
    await compterEtapeCampagne({ etape: "visite", utm_campaign: "Recrutement-Loisirs", utm_source: "Meta" }, MAINTENANT);
    await compterEtapeCampagne({ etape: "visite", utm_campaign: "recrutement-loisirs", utm_source: "meta" }, MAINTENANT);
    await compterEtapeCampagne({ etape: "clic_inscription", utm_campaign: "recrutement-loisirs", utm_source: "meta" }, MAINTENANT);
    const lignes = await MesureCampagne.find({}).sort({ etape: 1 }).lean();
    expect(lignes.map((l) => [l.jour, l.campagne, l.source, l.etape, l.n])).toEqual([
      ["2026-12-23", "recrutement-loisirs", "meta", "clic_inscription", 1],
      ["2026-12-23", "recrutement-loisirs", "meta", "visite", 2],
    ]);
  });

  it("sans campagne ou avec une étape inconnue : rien n'est compté", async () => {
    expect(await compterEtapeCampagne({ etape: "visite", utm_source: "meta" }, MAINTENANT)).toBe(false);
    expect(await compterEtapeCampagne({ etape: "piratage", utm_campaign: "x" }, MAINTENANT)).toBe(false);
    expect(await compterEtapeCampagne({ etape: "visite", utm_campaign: { $gt: "" } }, MAINTENANT)).toBe(false);
    expect(await MesureCampagne.countDocuments()).toBe(0);
  });

  it("entonnoir : visites → « S'inscrire » → formulaire → comptes créés, par campagne", async () => {
    for (const etape of ["visite", "visite", "visite", "clic_inscription", "formulaire"]) {
      await compterEtapeCampagne({ etape, utm_campaign: "recrutement-location", utm_source: "meta" }, MAINTENANT);
    }
    await compterEtapeCampagne({ etape: "visite", utm_campaign: "recrutement-pieces", utm_source: "meta" }, MAINTENANT);
    await createUser({ role: "partenaire", origineInscription: { from: "partenaires", utmSource: "meta", utmCampaign: "recrutement-location" } });
    await createUser({ role: "partenaire", origineInscription: { from: "partenaires" } });
    const e = await entonnoirCampagnes({ depuis: new Date("2026-12-01T00:00:00Z") });
    expect(e).toEqual([
      { campagne: "recrutement-location", source: "meta", visite: 3, clic_inscription: 1, formulaire: 1, partenaires: 1, clients: 0 },
      { campagne: "recrutement-pieces", source: "meta", visite: 1, clic_inscription: 0, formulaire: 0, partenaires: 0, clients: 0 },
    ]);
  });
});
