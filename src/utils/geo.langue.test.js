import { describe, it, expect, afterEach } from "vitest";
import { messageErreurPosition } from "./geo";
import { nomDeviseLangue } from "./localeLangue";

// Messages de position et noms de devises dans la langue de la page (31/12/2026).
describe("langue des messages de position et des devises", () => {
  afterEach(() => { document.documentElement.lang = ""; });

  it("message de position selon <html lang>, français par défaut", () => {
    document.documentElement.lang = "es";
    expect(messageErreurPosition({ code: 1 })).toMatch(/^Ubicación denegada/);
    document.documentElement.lang = "";
    expect(messageErreurPosition({ code: 1 })).toMatch(/^Localisation refusée/);
    document.documentElement.lang = "en";
    expect(messageErreurPosition({ code: 3 })).not.toMatch(/position met trop de temps/);
  });

  it("nom de devise traduit hors du français, nom d'origine en français", () => {
    expect(nomDeviseLangue("MAD", "fr", "Dirham marocain")).toBe("Dirham marocain");
    expect(nomDeviseLangue("MAD", "en", "Dirham marocain")).toMatch(/Moroccan Dirham/i);
    expect(nomDeviseLangue("EUR", "es", "Euro")).toMatch(/euro/i);
  });
});
