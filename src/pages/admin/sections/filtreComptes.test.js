import { describe, it, expect } from "vitest";
import { compteCorrespondAuFiltre, metiersDuCompte } from "./filtreComptes.js";

// Bug réel (19/12/2026) : le filtre « Chauffeurs » de l'onglet Comptes testait
// role === "chauffeur", rôle qui n'existe pas → toujours 0 résultat, alors que
// 28 fiches chauffeur étaient publiées.
const loueurChauffeur = { _id: "a", role: "partenaire", partnerActivity: "loueur", partnerActivities: ["chauffeur"] };
const sansMetier      = { _id: "b", role: "partenaire", partnerActivity: null };
const client          = { _id: "c", role: "client" };

describe("Comptes : filtre par rôle ou par métier", () => {
  it("garde le filtre par rôle de compte", () => {
    expect(compteCorrespondAuFiltre(client, "client")).toBe(true);
    expect(compteCorrespondAuFiltre(sansMetier, "client")).toBe(false);
    expect(compteCorrespondAuFiltre(client, "all")).toBe(true);
  });
  it("trouve les partenaires par métier principal ou additionnel", () => {
    expect(compteCorrespondAuFiltre(loueurChauffeur, "metier:loueur")).toBe(true);
    expect(compteCorrespondAuFiltre(loueurChauffeur, "metier:chauffeur")).toBe(true);
    expect(compteCorrespondAuFiltre(loueurChauffeur, "metier:pieces")).toBe(false);
  });
  it("compte comme chauffeur un compte qui publie une fiche chauffeur sans métier déclaré", () => {
    expect(compteCorrespondAuFiltre(sansMetier, "metier:chauffeur")).toBe(false);
    expect(compteCorrespondAuFiltre(sansMetier, "metier:chauffeur", new Set(["b"]))).toBe(true);
    expect(compteCorrespondAuFiltre(client, "metier:loueur", new Set(["c"]))).toBe(false);
  });
  it("affiche les métiers déclarés d'un partenaire, sans doublon", () => {
    expect(metiersDuCompte(loueurChauffeur)).toEqual(["Loueur", "Chauffeur"]);
    expect(metiersDuCompte({ role: "partenaire", partnerActivity: "loueur", partnerActivities: ["loueur"] })).toEqual(["Loueur"]);
    expect(metiersDuCompte(client)).toEqual([]);
  });
});
