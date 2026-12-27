import { describe, it, expect } from "vitest";
import { refusDePublication, identiteVerifieeDe } from "../utils/publishingGate.js";

// Droit de publier — la règle qui existait en CINQ exemplaires (véhicule,
// chauffeur, activité de loisir, import de flotte, showroom) et n'était testée
// qu'à travers les contrôleurs qui la recopiaient. Une évolution appliquée à
// quatre d'entre eux laissait un trou dans le cinquième, sans qu'aucun test
// existant ne le montre.
//
// Référentiel unique (23/12/2026) : l'ancien badge bronze/argent/or/vérifié et
// l'autorisation provisoire ne dispensent plus de rien. Seul le partenaire
// vérifié (pièces du métier réunies) ou le particulier à l'identité vérifiée
// publie.

const partenaire = (over = {}) => ({
  role: "partenaire",
  sellerType: "entreprise",
  certificationBadge: "none",
  kycStatus: "EN_ATTENTE",
  isFounder: false,
  provisionalPublishing: { granted: false, until: null },
  ...over,
});

describe("Droit de publier — règles historiques", () => {
  it("laisse passer un client ou un admin : la règle ne les concerne pas", () => {
    expect(refusDePublication({ role: "client" })).toBeNull();
    expect(refusDePublication({ role: "admin" })).toBeNull();
    expect(refusDePublication(null)).toBeNull();
  });

  // 2026-12-15 : l'offre Fondateur (commerciale, temporaire) ne dispense plus
  // de la vérification, obligatoire pour tous les partenaires.
  it("ne dispense plus le Founding Partner : la vérification reste exigée", () => {
    expect(refusDePublication(partenaire({ isFounder: true, sellerType: "particulier" })).code).toBe("KYC_REQUIRED");
    expect(refusDePublication(partenaire({ isFounder: true, sellerType: "entreprise" })).code).toBe("CERTIFICATION_REQUIRED");
    expect(refusDePublication(partenaire({ isFounder: true, sellerType: "particulier", kycStatus: "VERIFIE" }))).toBeNull();
  });

  it("exige le KYC d'un particulier, et rien de plus", () => {
    expect(refusDePublication(partenaire({ sellerType: "particulier" })).code).toBe("KYC_REQUIRED");
    expect(refusDePublication(partenaire({ sellerType: "particulier", kycStatus: "VERIFIE" }))).toBeNull();
  });

  it("exige la certification d'une entreprise ou d'un professionnel", () => {
    for (const t of ["entreprise", "professionnel", null]) {
      expect(refusDePublication(partenaire({ sellerType: t })).code, `sellerType=${t}`).toBe("CERTIFICATION_REQUIRED");
    }
    expect(refusDePublication(partenaire({ validationPartenaire: { statut: "valide" } }))).toBeNull();
  });

  // 23/12/2026 : l'ancien badge ne dispense plus de rien, même avec l'identité.
  it("l'ancien badge (vérifié, or, fondateur…) n'ouvre plus la publication", () => {
    for (const b of ["verifie", "or", "argent", "bronze", "fondateur", "premium"]) {
      expect(refusDePublication(partenaire({ certificationBadge: b, kycStatus: "VERIFIE" })).code, b).toBe("CERTIFICATION_REQUIRED");
    }
    const r = refusDePublication(partenaire({ certificationBadge: "verifie" }));
    expect(r.manquants.map((m) => m.code)).toEqual(["identite_representant"]);
  });

  it("identité vérifiée = KYC validé OU pièce d'identité validée, partout la même règle", () => {
    expect(identiteVerifieeDe({ kycStatus: "VERIFIE" })).toBe(true);
    expect(identiteVerifieeDe({ identity: { status: "verified" } })).toBe(true);
    expect(identiteVerifieeDe({ kycStatus: "EN_ATTENTE", identity: { status: "not_submitted" } })).toBe(false);
    expect(identiteVerifieeDe(null)).toBe(false);
    expect(refusDePublication(partenaire({ sellerType: "particulier", identity: { status: "verified" } }))).toBeNull();
  });

  it("compose le message avec l'action demandée — c'est tout ce qui variait entre les cinq copies", () => {
    // Identité vérifiée, rien de nommé à fournir : la phrase générique.
    const verifie = partenaire({ kycStatus: "VERIFIE" });
    expect(refusDePublication(verifie, "importer une flotte").message).toMatch(/avant d'importer une flotte\.$/);
    expect(refusDePublication(verifie, "publier votre showroom").message).toMatch(/avant de publier votre showroom\.$/);
  });
});

describe("Droit de publier — autorisation provisoire retirée (23/12/2026)", () => {
  it("une autorisation, même sans échéance et avec l'identité vérifiée, n'ouvre plus rien", () => {
    const u = partenaire({ kycStatus: "VERIFIE", provisionalPublishing: { granted: true, until: null } });
    expect(refusDePublication(u).code).toBe("CERTIFICATION_REQUIRED");
  });

  it("l'identité du représentant est toujours nommée quand elle manque, sans doublon", () => {
    const u = partenaire({ provisionalPublishing: { granted: true, until: null }, validationPartenaire: { statut: "a_completer", manquants: [] } });
    const r = refusDePublication(u);
    expect(r.manquants).toEqual([{ code: "identite_representant", libelle: "Identité du gérant ou représentant légal (pièce + selfie, une seule fois)", lien: "/kyc", variante: "societe" }]);
    // Un professionnel : sa propre pièce, pas celle d'un représentant.
    const pro = refusDePublication(partenaire({ sellerType: "professionnel", entityType: "professionnel" }));
    expect(pro.manquants.map((m) => m.code)).toEqual(["identite"]);
    const deja = refusDePublication(partenaire({ validationPartenaire: { statut: "a_completer", manquants: ["identite_representant"] } }));
    expect(deja.manquants.map((m) => m.code)).toEqual(["identite_representant"]);
  });

  it("ne dispense JAMAIS un particulier de sa vérification d'identité", () => {
    const u = partenaire({ sellerType: "particulier", provisionalPublishing: { granted: true, until: null } });
    expect(refusDePublication(u).code).toBe("KYC_REQUIRED");
  });

  it("refus : la pièce qui manque est nommée, avec la page où la déposer (lot C, 21/12)", () => {
    const r = refusDePublication(partenaire({ sellerType: "entreprise", validationPartenaire: { statut: "a_completer", manquants: ["identite_representant", "inconnu"] } }), "importer une flotte");
    expect(r.code).toBe("CERTIFICATION_REQUIRED");
    expect(r.message).toBe("Pour importer une flotte, il vous reste à fournir : Identité du gérant ou représentant légal (pièce + selfie, une seule fois).");
    expect(r.manquants).toEqual([{ code: "identite_representant", libelle: "Identité du gérant ou représentant légal (pièce + selfie, une seule fois)", lien: "/kyc", variante: "societe" }]);
  });
});
