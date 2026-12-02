/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { VA_V, VA_A_BANDE, VA_A_JAMBE, VA_AXE_ROUTE, LAMBDA } from "../components/Logo/vaGeometrie";

// L'écran de chargement immédiat (index.html, avant le code) et l'écran de
// démarrage React (SplashScreen.jsx) doivent montrer le MÊME symbole, sinon le
// passage de l'un à l'autre saute aux yeux. index.html ne peut rien importer :
// ses tracés sont recopiés — ce test refuse qu'ils divergent de
// src/components/Logo/vaGeometrie.js, la source unique du logo.
const html = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
const favicon = fs.readFileSync(path.join(process.cwd(), "public", "favicon.svg"), "utf8");

describe("écran de chargement immédiat", () => {
  it("reprend exactement la géométrie du symbole", () => {
    for (const [nom, d] of Object.entries({ VA_V, VA_A_BANDE, VA_A_JAMBE, VA_AXE_ROUTE, LAMBDA })) {
      expect(html, `${nom} absent ou différent dans index.html`).toContain(`d="${d}"`);
    }
  });

  it("vit dans #root (React le remplace) et ne contient aucun script (CSP)", () => {
    const racine = html.slice(html.indexOf('<div id="root">'), html.indexOf("</style>", html.indexOf('<div id="root">')));
    expect(racine).toContain('class="va-charge"');
    expect(racine).not.toMatch(/<script|on[a-z]+=/i);
  });

  it("le favicon est généré depuis la même géométrie", () => {
    expect(favicon).toContain(VA_V);
    expect(favicon).toContain(VA_A_BANDE);
  });
});
