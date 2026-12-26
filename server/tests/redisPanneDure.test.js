// Panne Redis « dure » (26/12/2026) : le compte Upstash suspendu répondait
// « temporarily rate-limited », message que le détecteur ne connaissait pas —
// les 9 workers ont bouclé sur Redis une semaine durant (5 100 erreurs Sentry).
// Reconnu comme panne dure, il met les workers en pause ; les envois passent
// par le repli synchrone de queue/index.js (aucun e-mail ni WhatsApp perdu).
import { describe, it, expect, vi } from "vitest";
import logger from "../utils/logger.js";
import { noteRedisError, isConnectionHardBroken } from "../queue/connection.js";

describe("détection d'une panne Redis dure", () => {
  it.each([
    "ERR Your database has been temporarily rate-limited, please contact support@upstash.com for further details.",
    "ERR max requests limit exceeded. Limit: 10000, Usage: 10000",
    "ERR max number of clients reached",
    "OOM command not allowed when used memory > 'maxmemory'",
  ])("« %s » met les workers en pause", (message) => {
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    expect(noteRedisError(new Error(message))).toBe(true);
    expect(isConnectionHardBroken()).toBe(true);
    vi.restoreAllMocks();
  });

  it("une erreur réseau passagère n'est pas une panne dure (ioredis se reconnecte seul)", () => {
    expect(noteRedisError(new Error("connect ECONNREFUSED 127.0.0.1:6379"))).toBe(false);
  });
});
