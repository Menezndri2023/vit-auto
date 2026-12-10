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

// 2026-12-10 : l'ancien logo restait affiché après la refonte — /favicon.ico
// n'existait pas (Vercel renvoyait index.html) et les icônes gardaient la même
// adresse. Chaque icône déclarée doit exister, être versionnée, et le .ico
// doit être un vrai fichier ICO (pas du HTML).
describe("favicons déclarés", () => {
  const liens = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)].map((m) => m[1]);

  it("toutes les icônes déclarées existent et portent une version", () => {
    expect(liens.length).toBeGreaterThanOrEqual(3);
    for (const href of liens) {
      expect(href, `${href} sans ?v=`).toMatch(/\?v=\d+$/);
      const fichier = path.join(process.cwd(), "public", href.split("?")[0]);
      expect(fs.existsSync(fichier), `${fichier} absent`).toBe(true);
    }
  });

  // Chrome affichait le symbole DÉDOUBLÉ quand le .ico contenait des PNG :
  // les images doivent être des bitmaps 32 bits (en-tête DIB de 40 octets,
  // hauteur doublée pour le masque).
  it("favicon.ico : 3 bitmaps 32 bits (16, 32, 48), aucun PNG", () => {
    const b = fs.readFileSync(path.join(process.cwd(), "public", "favicon.ico"));
    expect([b.readUInt16LE(0), b.readUInt16LE(2), b.readUInt16LE(4)]).toEqual([0, 1, 3]);
    const tailles = [0, 1, 2].map((i) => b[6 + 16 * i]);
    expect(tailles).toEqual([16, 32, 48]);
    for (let i = 0; i < 3; i++) {
      const debut = b.readUInt32LE(6 + 16 * i + 12);
      expect(b.subarray(debut + 1, debut + 4).toString()).not.toBe("PNG");
      expect(b.readUInt32LE(debut)).toBe(40);
      expect([b.readInt32LE(debut + 4), b.readInt32LE(debut + 8), b.readUInt16LE(debut + 14)]).toEqual([tailles[i], tailles[i] * 2, 32]);
    }
  });

  // 2026-12-10 : la version « sans fond » était illisible dans un onglet (bande
  // de ~6 px, A marine invisible sur fond sombre). Pastille marine pleine.
  it("favicon.svg : pastille marine pleine, A blanc lisible sur tout onglet", () => {
    expect(favicon).toMatch(/viewBox="0 0 236 236"><rect width="236" height="236" rx="\d+" fill="#0f1b3f"\/>/);
    expect(favicon).toContain(`fill="#ffffff" stroke="#ffffff" d="${VA_A_BANDE}"`);
  });

  // Bord gauche de la pastille opaque dans le .ico 32 px (et non transparent).
  it("favicon.ico : le centre de l'image 32 px est opaque (fond plein)", () => {
    const b = fs.readFileSync(path.join(process.cwd(), "public", "favicon.ico"));
    const debut = b.readUInt32LE(6 + 16 + 12) + 40;
    const alpha = b[debut + (16 * 32 + 2) * 4 + 3];
    expect(alpha).toBe(255);
  });

  it("le .ico n'est déclaré qu'en 32 px, pour que Chrome préfère le SVG", () => {
    expect(html).toMatch(/<link rel="icon" href="\/favicon\.ico\?v=\d+" sizes="32x32" \/>/);
    expect(html).toMatch(/<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg\?v=\d+" \/>/);
  });
});
