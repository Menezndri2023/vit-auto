import { describe, it, expect } from "vitest";
import { retenirOrigineSession, origineSession, lienAvecOrigine, lireOrigine, metierDeCampagne } from "./origineInscription";

// Stockage de session simulé (même interface que window.sessionStorage).
const memoire = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const META = "?utm_source=meta&utm_medium=paid&utm_campaign=recrutement-location";

describe("Origine d'inscription gardée pour la session", () => {
  it("retient les utm d'arrivée, premier contact seulement", () => {
    const s = memoire();
    retenirOrigineSession(META, s);
    retenirOrigineSession("?utm_source=google&utm_campaign=autre", s);
    expect(origineSession(s)).toEqual({ utm_source: "meta", utm_medium: "paid", utm_campaign: "recrutement-location" });
  });

  it("sans utm à l'arrivée, rien n'est retenu", () => {
    const s = memoire();
    retenirOrigineSession("?q=duster", s);
    expect(origineSession(s)).toEqual({});
  });

  it("le lien d'inscription reprend l'origine de la session quand l'adresse n'en a plus", () => {
    const s = memoire();
    retenirOrigineSession(META, s);
    expect(lienAvecOrigine("/register?role=partenaire", "partenaires", "", s))
      .toBe("/register?role=partenaire&from=partenaires&utm_source=meta&utm_medium=paid&utm_campaign=recrutement-location");
  });

  it("les utm présents dans l'adresse priment sur la session", () => {
    const s = memoire();
    retenirOrigineSession(META, s);
    expect(lienAvecOrigine("/register", "partenaires", "?utm_source=linkedin", s)).toBe("/register?from=partenaires&utm_source=linkedin");
  });

  it("l'inscription envoie from + utm de la session", () => {
    const s = memoire();
    retenirOrigineSession(META, s);
    expect(lireOrigine(new URLSearchParams("role=partenaire"), s))
      .toEqual({ utm_source: "meta", utm_medium: "paid", utm_campaign: "recrutement-location" });
    expect(lireOrigine(new URLSearchParams("from=partenaires"), memoire())).toEqual({ from: "partenaires" });
    expect(lireOrigine(new URLSearchParams(""), memoire())).toBeUndefined();
  });

  it("stockage refusé (navigation privée) : aucune erreur", () => {
    const refuse = { getItem: () => { throw new Error("refusé"); }, setItem: () => { throw new Error("refusé"); } };
    expect(() => retenirOrigineSession(META, refuse)).not.toThrow();
    expect(origineSession(refuse)).toEqual({});
    expect(lireOrigine(new URLSearchParams("from=partenaires"), refuse)).toEqual({ from: "partenaires" });
  });
});

// 26/12/2026 : les e-mails nomment la campagne d'après le secteur CRM ; seuls
// les noms courts des publicités étaient reconnus (chauffeurs vus « Loueur »).
describe("Métier de la campagne d'arrivée", () => {
  it.each([
    ["recrutement-location", "loueur"],
    ["recrutement-location-de-voitures", "loueur"],
    ["recrutement-chauffeur-prive", "chauffeur"],
    ["recrutement-vente-de-vehicules", "vendeur"],
    ["recrutement-pieces-detachees", "pieces"],
    ["recrutement-loisirs", "loisirs"],
    ["recrutement-pieces", "pieces"],
  ])("%s → %s", (campagne, metier) => {
    expect(metierDeCampagne(`?utm_campaign=${campagne}`, memoire())).toBe(metier);
  });

  it("campagne sans métier reconnaissable, ou hors recrutement : aucun", () => {
    expect(metierDeCampagne("?utm_campaign=recrutement-partenaires", memoire())).toBeNull();
    expect(metierDeCampagne("?utm_campaign=promo-location-ete", memoire())).toBeNull();
    expect(metierDeCampagne("", memoire())).toBeNull();
  });
});
