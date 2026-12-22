import { describe, it, expect } from "vitest";
import { horsPlageEnvoi, HEURE_FIN_ENVOI } from "../utils/plageEnvoi.js";

// Plage des envois automatiques (22/12/2026) : lundi → samedi, début → 18 h.
describe("horsPlageEnvoi", () => {
  it("dimanche, trop tôt, trop tard ; dans la plage sinon", () => {
    expect(HEURE_FIN_ENVOI).toBe(18);
    expect(horsPlageEnvoi(new Date("2026-12-20T12:00:00Z"), 10)).toBe("dimanche");
    expect(horsPlageEnvoi(new Date("2026-12-21T09:59:00Z"), 10)).toBe("trop tôt");
    expect(horsPlageEnvoi(new Date("2026-12-21T10:00:00Z"), 10)).toBeNull();
    expect(horsPlageEnvoi(new Date("2026-12-21T17:59:00Z"), 11)).toBeNull();
    expect(horsPlageEnvoi(new Date("2026-12-21T18:00:00Z"), 11)).toBe("trop tard");
    expect(horsPlageEnvoi(new Date("2026-12-22T20:38:00Z"), 11)).toBe("trop tard");
    expect(horsPlageEnvoi(new Date("2026-12-26T11:30:00Z"), 11)).toBeNull(); // samedi
  });
});
