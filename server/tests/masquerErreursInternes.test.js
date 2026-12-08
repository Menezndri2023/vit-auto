import { describe, it, expect, vi, afterEach } from "vitest";
import express from "express";
import request from "supertest";
import logger from "../utils/logger.js";
import masquerErreursInternes, { nettoyerCorpsErreur } from "../middleware/masquerErreursInternes.js";

// Audit du 07/12/2026 (B-12) : 24 réponses 500 renvoyaient le texte brut de
// l'exception (Mongoose, pilote MongoDB, service tiers) dans `error`.

const FUITE = 'E11000 duplicate key error collection: vitauto.users index: email_1 dup key: { email: "x@y.z" }';

function app(statut, corps) {
  const a = express();
  a.use(masquerErreursInternes);
  a.get("/x", (_req, res) => res.status(statut).json(corps));
  return a;
}

afterEach(() => vi.restoreAllMocks());

describe("masquerErreursInternes", () => {
  it("retire le détail technique d'une réponse 500 et garde le message destiné à l'utilisateur", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const r = await request(app(500, { message: "Erreur ouverture du ticket.", error: FUITE })).get("/x");
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ message: "Erreur ouverture du ticket." });
    expect(JSON.stringify(r.body)).not.toContain("E11000");
  });

  it("journalise le détail retiré, avec la route", async () => {
    const espion = vi.spyOn(logger, "error").mockImplementation(() => {});
    await request(app(500, { message: "x", error: FUITE })).get("/x?jeton=secret");
    expect(espion).toHaveBeenCalledWith(expect.stringContaining("500"), expect.objectContaining({ error: FUITE, route: "GET /x" }));
  });

  it("conserve un code d'erreur stable (contrat d'API)", async () => {
    const r = await request(app(500, { error: "erreur_interne", message: "Erreur interne." })).get("/x");
    expect(r.body).toEqual({ error: "erreur_interne", message: "Erreur interne." });
  });

  it("ne touche ni aux 4xx ni aux 503 rédigés pour le client, ni aux succès", () => {
    for (const s of [200, 400, 404, 409, 503]) {
      const corps = { message: "m", error: "texte libre avec espaces" };
      expect(nettoyerCorpsErreur(s, corps).corps).toBe(corps);
    }
  });

  it("supporte un corps sans objet (tableau, texte, null)", () => {
    for (const c of [null, "texte", [1, 2]]) expect(nettoyerCorpsErreur(500, c).corps).toBe(c);
  });
});
