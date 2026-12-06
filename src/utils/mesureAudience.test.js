import { describe, it, expect } from "vitest";
import { adresseMesuree, demarrerMesureAudience } from "./mesureAudience";

// Mesure d'audience (2026-12-06) : jamais de jeton ni de donnée privée envoyée,
// et rien chargé hors du domaine de production.
describe("adresseMesuree", () => {
  it("garde le chemin et les seuls paramètres utm", () => {
    expect(adresseMesuree("https://vit-auto.com/location-voiture/marrakech?utm_source=riad&ville=x&token=abc"))
      .toBe("https://vit-auto.com/location-voiture/marrakech?utm_source=riad");
  });

  it("n'envoie jamais une page privée (jeton, réservation, paiement)", () => {
    for (const u of [
      "https://vit-auto.com/reset-password?token=secret",
      "https://vit-auto.com/verify-email?token=secret",
      "https://vit-auto.com/booking/123",
      "https://vit-auto.com/payment/success?session=1",
      "https://vit-auto.com/essai/REF-123",
    ]) expect(adresseMesuree(u)).toBeNull();
  });

  it("adresse illisible : rien", () => {
    expect(adresseMesuree(undefined)).toBeNull();
  });
});

describe("demarrerMesureAudience", () => {
  const faux = (hostname) => {
    const ajoutes = [];
    return {
      ajoutes,
      location: { hostname },
      document: { createElement: () => ({ dataset: {} }), head: { appendChild: (s) => ajoutes.push(s) } },
    };
  };

  it("ne charge rien hors production (local, aperçus Vercel)", () => {
    for (const h of ["localhost", "vit-auto-git-x.vercel.app", "127.0.0.1"]) {
      const w = faux(h);
      expect(demarrerMesureAudience(w)).toBe(false);
      expect(w.ajoutes).toHaveLength(0);
    }
  });

  it("en production : script du site lui-même, filtre posé avant tout envoi", () => {
    const w = faux("vit-auto.com");
    expect(demarrerMesureAudience(w)).toBe(true);
    expect(w.ajoutes[0].src).toBe("/_vercel/insights/script.js");
    const [nom, filtre] = w.vaq[0];
    expect(nom).toBe("beforeSend");
    expect(filtre({ url: "https://vit-auto.com/reset-password?token=x" })).toBeNull();
    expect(filtre({ url: "https://vit-auto.com/catalogue?q=dacia" })).toEqual({ url: "https://vit-auto.com/catalogue" });
  });
});
