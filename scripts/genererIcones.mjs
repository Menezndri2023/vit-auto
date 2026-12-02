#!/usr/bin/env node
// Régénère le favicon et les icônes d'application depuis la géométrie unique
// du symbole (src/components/Logo/vaGeometrie.js) — `npm run icones`.
//
// Fond marine plein, symbole blanc et orange (comme l'icône d'application
// officielle) : iOS remplit en noir les coins transparents, d'où le fond plein.
// Les PNG sont rendus par Chromium (celui de Playwright, déjà utilisé par
// scripts/verifierLocalement.mjs) ; chemin forçable par CHROMIUM_PATH.
import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { chromium } from "playwright-core";
import { VA_A_BANDE, VA_A_JAMBE, VA_POINTILLES, VA_V, MARINE, ORANGE } from "../src/components/Logo/vaGeometrie.js";

const racine = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const symbole = (blanc) => `<g stroke-linejoin="round" stroke-width="2.6">`
  + `<path fill="${ORANGE}" stroke="${ORANGE}" d="${VA_V}"/>`
  + `<path fill="${blanc}" stroke="${blanc}" d="${VA_A_BANDE}"/>`
  + `<path fill="${blanc}" stroke="${blanc}" d="${VA_A_JAMBE}"/></g>`
  + `<g fill="${blanc}">${VA_POINTILLES.map((d) => `<path d="${d}"/>`).join("")}</g>`;

// Carré de 236 unités, symbole centré à `part` de la largeur.
const carre = (part, rayon = 0) => {
  const l = 236 * part, h = 100 * part;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 236 236">`
    + `<rect width="236" height="236" rx="${rayon}" fill="${MARINE}"/>`
    + `<g transform="translate(${(236 - l) / 2} ${(236 - h) / 2}) scale(${part})">${symbole("#ffffff")}</g></svg>`;
};

// Favicon vectoriel (coins arrondis : affiché tel quel dans les onglets).
fs.writeFileSync(path.join(racine, "public", "favicon.svg"),
  `<!-- Généré par scripts/genererIcones.mjs depuis src/components/Logo/vaGeometrie.js — ne pas modifier à la main. -->\n${carre(0.84, 52)}\n`);

function trouverChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const dossier = process.platform === "darwin" ? path.join(homedir(), "Library", "Caches", "ms-playwright") : path.join(homedir(), ".cache", "ms-playwright");
  if (!fs.existsSync(dossier)) return null;
  for (const d of fs.readdirSync(dossier).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
    for (const rel of [["chrome-mac-x64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"], ["chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"], ["chrome-linux", "chrome"]]) {
      const p = path.join(dossier, d, ...rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

const exe = trouverChromium();
if (!exe) { console.error("Chromium introuvable : npx playwright install chromium, ou CHROMIUM_PATH=…"); process.exit(1); }
const navigateur = await chromium.launch({ executablePath: exe });
const page = await navigateur.newPage();
const rendre = async (taille, nom, part) => {
  // Fenêtre plus grande que l'icône et SVG en bloc : à taille égale, le SVG
  // affiché en ligne créait un défilement et la capture dédoublait le symbole.
  await page.setViewportSize({ width: taille + 64, height: taille + 64 });
  await page.setContent(`<html><body style="margin:0;overflow:hidden">${carre(part).replace("<svg ", `<svg style="display:block" width="${taille}" height="${taille}" `)}</body></html>`);
  await page.screenshot({ path: path.join(racine, "public", "icons", nom), clip: { x: 0, y: 0, width: taille, height: taille } });
};
for (const t of [72, 96, 128, 144, 152, 192, 384, 512]) await rendre(t, `icon-${t}x${t}.png`, 0.8);
// Icône « maskable » : le symbole tient dans la zone sûre (80 % central).
await rendre(512, "icon-maskable-512x512.png", 0.62);
await navigateur.close();
console.log("favicon.svg et 9 icônes régénérés.");
