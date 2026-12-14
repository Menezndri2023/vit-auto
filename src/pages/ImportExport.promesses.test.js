import { describe, it, expect } from "vitest";
import IMPORT_EXPORT from "../i18n/importExport.js";

// Promesses ramenées au réel (exploitant, 14/12/2026) : VIT AUTO ne finance ni
// n'assure lui-même, et la conciergerie est 7j/7, pas 24 h/24.
describe("Pack Executive — promesses réelles", () => {
  it("financement & assurance = orientation, dans les 5 langues", () => {
    const e = IMPORT_EXPORT["ie.svc.financeIns"];
    expect(e.fr).toBe("Orientation financement & assurance");
    expect(e.en).toMatch(/^Guidance/);
    expect(e.es).toMatch(/^Orientación/);
    expect(Object.keys(e).sort()).toEqual(["ar", "en", "es", "fr", "zh"]);
  });
  it("conciergerie 7j/7, jamais 24 h/24", () => {
    const e = IMPORT_EXPORT["ie.svc.concierge"];
    for (const v of Object.values(e)) expect(v).not.toMatch(/24/);
  });
});
