import { describe, it, expect } from "vitest";
import PartnerOnboarding, { typePartenaireDuMetier } from "../models/PartnerOnboarding.js";
import { createUser } from "./helpers/fixtures.js";

// Taxi Confort Maroc (01/01/2027) : un chauffeur enregistré « concessionnaire »,
// valeur par défaut gardée faute d'avoir cliqué la carte « Type de partenaire ».
describe("Type de partenaire aligné sur le métier", () => {
  it("la valeur par défaut suit le métier ; un type spécialisé choisi reste", () => {
    expect(typePartenaireDuMetier("chauffeur", "concessionnaire")).toBe("chauffeur_professionnel");
    expect(typePartenaireDuMetier("loueur", "concessionnaire")).toBe("agence_location");
    expect(typePartenaireDuMetier("vendeur", "concessionnaire")).toBe("concessionnaire");
    expect(typePartenaireDuMetier("chauffeur", "assurance")).toBe("assurance");
    expect(typePartenaireDuMetier(null, "concessionnaire")).toBe("concessionnaire");
  });

  it("un dossier chauffeur créé sans type est enregistré « chauffeur professionnel »", async () => {
    const u = await createUser({ role: "partenaire", country: "MA" });
    const doc = await PartnerOnboarding.create({ userId: u._id, activity: "chauffeur", country: "MA" });
    expect(doc.partnerType).toBe("chauffeur_professionnel");
  });
});
