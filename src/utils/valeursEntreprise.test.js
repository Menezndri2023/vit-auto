import { describe, it, expect } from "vitest";
import { valeursEntreprise } from "./valeursEntreprise";

const compte = { firstName: "Youssef", lastName: "Benali", email: "y@ex.ma", phone: "+212600000001", country: "MA", business: { rccm: "RC-CASA-3924" } };

describe("Dossier partenaire pré-rempli depuis l'inscription", () => {
  it("dossier vide : RC, pays, e-mail, téléphone et contact repris du compte", () => {
    const v = valeursEntreprise({}, compte);
    expect(v.registrationNumber).toBe("RC-CASA-3924");
    expect(v.registrationCountry).toBe("Maroc");
    expect(v.email).toBe("y@ex.ma");
    expect(v.phone).toBe("+212600000001");
    expect(v.mainContact).toBe("Youssef Benali");
  });
  it("une valeur déjà saisie dans le dossier n'est jamais remplacée", () => {
    const v = valeursEntreprise({ registrationNumber: "RC-RABAT-1", email: "pro@ex.ma" }, compte);
    expect(v.registrationNumber).toBe("RC-RABAT-1");
    expect(v.email).toBe("pro@ex.ma");
  });
  it("sans compte : champs vides, aucun plantage", () => {
    expect(valeursEntreprise(undefined, null).legalName).toBe("");
  });
});
