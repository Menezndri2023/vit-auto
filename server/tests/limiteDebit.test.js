import { describe, it, expect, afterEach } from "vitest";
import express from "express";
import request from "supertest";

// Fenêtre d'une heure (audit 2026-12-16) : à 60 s, le compteur en mémoire se
// remettait à zéro en plein test quand la machine était chargée (suite
// complète) — [200, 200, 200, 200, 429] au lieu de [200, 200, 200, 429, 429].
// La durée de la fenêtre n'est pas ce qu'on teste ici.
const FENETRE = 60 * 60 * 1000;
import limiteDebit, { facteurRelais, viaVercel, estLecture } from "../utils/limiteDebit.js";

// Constat en production du 08/12/2026 : toutes les clés des limiteurs étaient
// des adresses Cloudflare à 1 hit — `trust proxy 1` prenait l'adresse du
// serveur Cloudflare, et aucun plafond n'était jamais atteint. Chaîne réelle
// vue par l'API sur Render : X-Forwarded-For = [ce que le client a mis…,
// adresse connectée à Cloudflare (ajoutée par Cloudflare), serveur Cloudflare
// (ajouté par le répartiteur de Render)].

const CLIENT = "105.66.4.114";
const CLOUDFLARE = "172.71.147.10";

function app({ limite = 3, sauts = 2 } = {}) {
  const a = express();
  a.set("trust proxy", sauts);
  a.use(limiteDebit({ windowMs: FENETRE, max: limite, standardHeaders: true, legacyHeaders: false }));
  a.get("/x", (req, res) => res.json({ ip: req.ip }));
  return a;
}

const appel = (a, { xff = `${CLIENT}, ${CLOUDFLARE}`, vercel = false } = {}) => {
  const r = request(a).get("/x").set("X-Forwarded-For", xff);
  return vercel ? r.set("x-vercel-forwarded-for", "1.2.3.4") : r;
};

afterEach(() => { delete process.env.FACTEUR_RELAIS_VERCEL; });

describe("Adresse du client derrière Cloudflare + Render (trust proxy 2)", () => {
  it("req.ip est l'adresse connectée à Cloudflare, pas le serveur Cloudflare", async () => {
    const r = await appel(app());
    expect(r.body.ip).toBe(CLIENT);
  });

  it("un X-Forwarded-For forgé par le client ne change pas l'adresse retenue", async () => {
    const r = await appel(app(), { xff: `6.6.6.6, ${CLIENT}, ${CLOUDFLARE}` });
    expect(r.body.ip).toBe(CLIENT);
  });

  it("avec l'ancien réglage (1), c'était le serveur Cloudflare : le défaut corrigé", async () => {
    const r = await appel(app({ sauts: 1 }));
    expect(r.body.ip).toBe(CLOUDFLARE);
  });
});

describe("limiteDebit — plafond par client", () => {
  it("bloque au-delà du plafond, même si Cloudflare change de serveur à chaque requête", async () => {
    const a = app({ limite: 3 });
    const statuts = [];
    for (let i = 0; i < 5; i++) {
      // Serveur Cloudflare différent à chaque fois, comme en production.
      statuts.push((await appel(a, { xff: `${CLIENT}, 172.71.147.${i + 1}` })).status);
    }
    expect(statuts).toEqual([200, 200, 200, 429, 429]);
  });

  it("deux clients distincts ont chacun leur compteur", async () => {
    const a = app({ limite: 1 });
    expect((await appel(a, { xff: `41.1.1.1, ${CLOUDFLARE}` })).status).toBe(200);
    expect((await appel(a, { xff: `41.2.2.2, ${CLOUDFLARE}` })).status).toBe(200);
    expect((await appel(a, { xff: `41.1.1.1, ${CLOUDFLARE}` })).status).toBe(429);
  });
});

describe("limiteDebit — trafic relayé par Vercel (adresse partagée par beaucoup de visiteurs)", () => {
  it("le plafond est multiplié par 20 par défaut", async () => {
    const a = app({ limite: 2 });
    const r = await appel(a, { vercel: true });
    expect(r.status).toBe(200);
    expect(Number(r.headers["ratelimit-limit"])).toBe(40);
  });

  it("hors Vercel, le plafond reste celui d'une personne", async () => {
    const r = await appel(app({ limite: 2 }));
    expect(Number(r.headers["ratelimit-limit"])).toBe(2);
  });

  it("le facteur est réglable, et une valeur invalide retombe sur 20", () => {
    process.env.FACTEUR_RELAIS_VERCEL = "50";
    expect(facteurRelais()).toBe(50);
    process.env.FACTEUR_RELAIS_VERCEL = "abc";
    expect(facteurRelais()).toBe(20);
    process.env.FACTEUR_RELAIS_VERCEL = "0";
    expect(facteurRelais()).toBe(20);
  });

  it("reconnaît Vercel par ses en-têtes", () => {
    expect(viaVercel({ headers: { "x-vercel-forwarded-for": "1.2.3.4" } })).toBe(true);
    expect(viaVercel({ headers: { "x-vercel-id": "cdg1::abc" } })).toBe(true);
    expect(viaVercel({ headers: {} })).toBe(false);
  });

  it("un plafond fourni sous forme de fonction est respecté puis multiplié", async () => {
    const a = express();
    a.set("trust proxy", 2);
    a.use(limiteDebit({ windowMs: FENETRE, limit: () => 7, standardHeaders: true, legacyHeaders: false }));
    a.get("/x", (_req, res) => res.json({}));
    const sans = await request(a).get("/x").set("X-Forwarded-For", `${CLIENT}, ${CLOUDFLARE}`);
    const avec = await request(a).get("/x").set("X-Forwarded-For", `41.9.9.9, ${CLOUDFLARE}`).set("x-vercel-id", "cdg1::x");
    expect(Number(sans.headers["ratelimit-limit"])).toBe(7);
    expect(Number(avec.headers["ratelimit-limit"])).toBe(140);
  });
});

// 14/12/2026 : le limiteur des dépôts KYC/certification (20/heure) comptait
// aussi les LECTURES — statut KYC, liste admin, badge public : 429 au 21e
// affichage. Seules les écritures comptent désormais.
describe("Limiteur de dépôts : les lectures ne comptent pas", () => {
  const appDepots = () => {
    const a = express();
    a.set("trust proxy", 2);
    a.use(limiteDebit({ windowMs: FENETRE, max: 2, skip: estLecture }));
    a.get("/statut", (req, res) => res.json({ ok: true }));
    a.post("/depot", (req, res) => res.json({ ok: true }));
    return a;
  };
  const xff = `${CLIENT}, ${CLOUDFLARE}`;

  it("vingt lectures de suite passent, puis les dépôts restent plafonnés", async () => {
    const a = appDepots();
    for (let i = 0; i < 20; i++) expect((await request(a).get("/statut").set("X-Forwarded-For", xff)).status).toBe(200);
    const depots = [];
    for (let i = 0; i < 3; i++) depots.push((await request(a).post("/depot").set("X-Forwarded-For", xff)).status);
    expect(depots).toEqual([200, 200, 429]);
  });

  it("estLecture : GET, HEAD et OPTIONS seulement", () => {
    expect(["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].map((method) => estLecture({ method }))).toEqual([true, true, true, false, false, false, false]);
  });
});
