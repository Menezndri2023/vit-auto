import { describe, it, expect } from "vitest";
import { statutPartenaire, badgeReferentiel, LIBELLE_BADGE } from "../utils/referentielStatuts.js";

// Référentiel unique des statuts (exploitant, 23/12/2026) : quatre notions,
// une seule source, et l'ancien badge n'en fait plus partie.
const partenaire = (over = {}) => ({ role: "partenaire", kycStatus: "EN_ATTENTE", validationPartenaire: { statut: "a_completer" }, ...over });

describe("référentiel unique des statuts", () => {
  it("compte vérifié = identité vérifiée (KYC ou pièce), pour tout compte", () => {
    expect(statutPartenaire({ role: "client", kycStatus: "VERIFIE" }).compteVerifie).toBe(true);
    expect(statutPartenaire(partenaire({ identity: { status: "verified" } })).compteVerifie).toBe(true);
    expect(statutPartenaire(partenaire()).compteVerifie).toBe(false);
  });

  it("partenaire vérifié = pièces du métier réunies, jamais l'ancien badge", () => {
    expect(statutPartenaire(partenaire({ validationPartenaire: { statut: "valide" } })).partenaireVerifie).toBe(true);
    expect(statutPartenaire(partenaire({ certificationBadge: "or", kycStatus: "VERIFIE" })).partenaireVerifie).toBe(false);
    // Un client n'est jamais « partenaire vérifié », même avec un statut résiduel.
    expect(statutPartenaire({ role: "client", validationPartenaire: { statut: "valide" } }).partenaireVerifie).toBe(false);
  });

  it("Fondateur et entreprise vérifiée sont des badges, sans valeur sans partenaire vérifié", () => {
    const fondateurNonVerifie = partenaire({ isFounder: true, validationPartenaire: { statut: "a_completer", entrepriseVerifiee: true } });
    expect(statutPartenaire(fondateurNonVerifie)).toEqual({ compteVerifie: false, partenaireVerifie: false, entrepriseVerifiee: true, fondateur: true });
    expect(badgeReferentiel(fondateurNonVerifie)).toBe("none");
  });

  it("distinction la plus haute : fondateur, puis entreprise vérifiée, puis vérifié", () => {
    expect(badgeReferentiel(partenaire({ isFounder: true, validationPartenaire: { statut: "valide", entrepriseVerifiee: true } }))).toBe("fondateur");
    expect(badgeReferentiel(partenaire({ validationPartenaire: { statut: "valide", entrepriseVerifiee: true } }))).toBe("entreprise_verifiee");
    expect(badgeReferentiel(partenaire({ validationPartenaire: { statut: "valide" } }))).toBe("verifie");
    expect(badgeReferentiel(null)).toBe("none");
    expect(LIBELLE_BADGE[badgeReferentiel(partenaire({ validationPartenaire: { statut: "valide" } }))]).toBe("Partenaire vérifié");
  });
});
