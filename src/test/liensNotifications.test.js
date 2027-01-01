/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ONGLETS_OUTILS_PRO } from "../constants/espacePartenaire";

// 2026-12-10 — audit des espaces partenaires : cinq notifications menaient à
// des pages inexistantes (« /vendor-dashboard », « /support/<id> », l'onglet
// « leads » du tableau de bord) et deux portaient un type absent de la liste
// du modèle Notification — elles échouaient sans bruit et le partenaire
// n'apprenait jamais que son annonce était publiée. Ce test relit le code
// serveur et refuse tout lien vers une route, un onglet ou un type inconnus.

const racine = process.cwd();
const lire = (f) => fs.readFileSync(path.join(racine, f), "utf8");

function fichiersServeur(dossier = "server") {
  const sortie = [];
  for (const e of fs.readdirSync(path.join(racine, dossier), { withFileTypes: true })) {
    if (["node_modules", "tests", "scripts", "coverage"].includes(e.name)) continue;
    const rel = path.join(dossier, e.name);
    if (e.isDirectory()) sortie.push(...fichiersServeur(rel));
    else if (e.name.endsWith(".js")) sortie.push(rel);
  }
  return sortie;
}
const SERVEUR = fichiersServeur().map((f) => [f, lire(f)]);

// Routes déclarées dans App.jsx (paramètres « :id » et « * » compris).
const ROUTES = [...lire("src/App.jsx").matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);
const routeExiste = (chemin) => ROUTES.some((r) => {
  if (r === "*") return false;
  const a = r.split("/").filter(Boolean), b = chemin.split("/").filter(Boolean);
  if (a.at(-1) === "*") return b.length >= a.length - 1 && a.slice(0, -1).every((s, i) => s.startsWith(":") || s === b[i]);
  return a.length === b.length && a.every((s, i) => s.startsWith(":") || s === b[i]);
});

// Onglets réellement affichés par les pages qui lisent ?tab= / ?onglet=.
const ongletsRendus = (f) => new Set([...lire(f).matchAll(/activeTab === "([a-z_]+)"/g)].map((m) => m[1]));
const ONGLETS = {
  // Groupe « Outils Pro » (01/01/2027) : onglets rendus par OutilsProEspace.
  "/vendor/dashboard": { param: "tab", ids: new Set([...ongletsRendus("src/pages/VendorDashboard.jsx"), ...ONGLETS_OUTILS_PRO]) },
  "/admin": { param: "tab", ids: ongletsRendus("src/pages/AdminPanel.jsx") },
};

// Liens littéraux « lien: "…" » / « lien: `…` » et 4e argument de notifyAdmins.
const LIENS = [];
for (const [f, src] of SERVEUR) {
  for (const m of src.matchAll(/lien:\s*(["'`])(\/[^"'`]*)\1/g)) LIENS.push([f, m[2]]);
  for (const m of src.matchAll(/notifyAdmins\(\s*"[^"]*",[\s\S]{0,400}?,\s*(["'`])(\/[^"'`]*)\1\s*\)/g)) LIENS.push([f, m[2]]);
}

describe("liens des notifications serveur", () => {
  it("en trouve suffisamment pour que le test ait un sens", () => {
    expect(LIENS.length).toBeGreaterThan(60);
    expect(ROUTES.length).toBeGreaterThan(50);
  });

  it("chaque lien mène à une route déclarée dans App.jsx", () => {
    const casses = LIENS
      .map(([f, l]) => [f, l.replace(/\$\{[^}]+\}/g, "x").split(/[?#]/)[0]])
      .filter(([, chemin]) => !routeExiste(chemin));
    expect(casses).toEqual([]);
  });

  it("chaque onglet demandé (?tab=, ?onglet=) existe dans la page", () => {
    const casses = [];
    for (const [f, l] of LIENS) {
      const [chemin, requete = ""] = l.split("?");
      const regle = ONGLETS[chemin];
      if (!regle) continue;
      const valeur = new URLSearchParams(requete).get(regle.param);
      if (valeur && !/\$\{/.test(valeur) && !regle.ids.has(valeur)) casses.push([f, l]);
    }
    expect(casses).toEqual([]);
  });

  it("aucun ancien lien mort ne revient", () => {
    const tout = LIENS.map(([, l]) => l).join("\n");
    expect(tout).not.toMatch(/\/vendor-dashboard|\/support\/|tab=leads/);
    // Un seul espace partenaire (01/01/2027) : plus de lien vers les anciennes
    // pages « Outils Pro » et « Ma flotte » (elles ne font que rediriger).
    expect(tout).not.toMatch(/\/vendor\/pro\b|\/partner-pms/);
  });
});

describe("types des notifications", () => {
  const enumNotif = (() => {
    const src = lire("server/models/Notification.js");
    const bloc = src.slice(src.indexOf("enum: ["), src.indexOf("required: true", src.indexOf("enum: [")));
    return new Set([...bloc.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
  })();

  it("chaque type écrit par Notification.create / notifyAdmins figure dans le modèle", () => {
    const inconnus = [];
    for (const [f, src] of SERVEUR) {
      for (const m of src.matchAll(/Notification\.create\(\s*\{([\s\S]{0,600}?)\}\s*\)/g)) {
        const t = m[1].match(/\btype:\s*([^,\n]+)/);
        if (!t) continue;
        for (const [, v] of t[1].replace(/[!=]==?\s*"[^"]*"/g, "").matchAll(/"([a-z_]+)"/g)) if (!enumNotif.has(v)) inconnus.push([f, v]);
      }
      for (const m of src.matchAll(/notifyAdmins\(\s*"([a-z_]+)"/g)) if (!enumNotif.has(m[1])) inconnus.push([f, m[1]]);
    }
    expect(inconnus).toEqual([]);
  });
});
