import { describe, it, expect } from "vitest";
import { convertirSaisie, deviseDeSaisie, montantDeSaisie } from "./saisieDevise";

const TAUX = { USD: 1, MAD: 9.9174, EUR: 0.92, XOF: 603 };
const rateFromUSD = (c) => TAUX[c];

describe("convertirSaisie — changer de devise convertit, ne réinterprète pas", () => {
  it("19 000 USD passés en MAD restent le même prix (bug du 2026-12-02 : 19 000 MAD)", () => {
    expect(convertirSaisie("19000", "USD", "MAD", rateFromUSD)).toBe("188430.6");
  });
  it("aller-retour MAD → EUR → MAD sans dérive notable", () => {
    const eur = convertirSaisie("500", "MAD", "EUR", rateFromUSD);
    expect(Number(convertirSaisie(eur, "EUR", "MAD", rateFromUSD))).toBeCloseTo(500, 0);
  });
  it("saisie vide, invalide ou même devise : rendue telle quelle", () => {
    expect(convertirSaisie("", "USD", "MAD", rateFromUSD)).toBe("");
    expect(convertirSaisie("abc", "USD", "MAD", rateFromUSD)).toBe("abc");
    expect(convertirSaisie("42", "MAD", "MAD", rateFromUSD)).toBe("42");
  });
});

describe("deviseDeSaisie — le dirham par défaut, jamais le dollar", () => {
  it("devise de saisie connue d'abord", () => {
    expect(deviseDeSaisie({ deviseSaisie: "EUR", deviseAnnonce: "MAD" })).toBe("EUR");
  });
  it("puis devise de l'annonce, puis celle du pays", () => {
    expect(deviseDeSaisie({ deviseAnnonce: "XOF" })).toBe("XOF");
    expect(deviseDeSaisie({ pays: "FR", COUNTRIES_CONFIG: [{ code: "FR", currency: "EUR" }] })).toBe("EUR");
  });
  it("rien de connu : MAD", () => {
    expect(deviseDeSaisie({})).toBe("MAD");
    expect(deviseDeSaisie()).toBe("MAD");
  });
});

describe("montantDeSaisie — ouverture d'un formulaire de modification", () => {
  it("montant exact saisi, dans sa devise : affiché tel quel", () => {
    expect(montantDeSaisie({ saisi: 450, usd: 45.37, deviseSaisie: "MAD", devise: "MAD", rateFromUSD })).toBe("450");
  });
  it("annonce ancienne sans saisie notée : le prix USD est CONVERTI en dirhams", () => {
    expect(montantDeSaisie({ saisi: null, usd: 19000, deviseSaisie: null, devise: "MAD", rateFromUSD })).toBe("188430.6");
  });
  it("prix nul ou absent : champ vide", () => {
    expect(montantDeSaisie({ saisi: null, usd: 0, devise: "MAD", rateFromUSD })).toBe("");
    expect(montantDeSaisie({ saisi: null, usd: null, devise: "MAD", rateFromUSD })).toBe("");
  });
});
