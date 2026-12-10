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

// Favicon (2026-12-10, choix de l'exploitant) : le symbole du site TEL QUEL —
// V orange, A marine, SANS fond —, comme dans l'en-tête (VitAutoMark).
// Symbole centré dans un carré, marge minimale pour qu'il reste lisible à
// 16 px. En mode sombre, le A marine disparaîtrait sur l'onglet : la version
// vectorielle le passe en blanc (les PNG ne savent pas le faire).
const VUE_FAVICON = `viewBox="-4 -72 244 244"`;
const faviconTransparent = (sombreAdaptatif) => `<svg xmlns="http://www.w3.org/2000/svg" ${VUE_FAVICON}>`
  + (sombreAdaptatif ? `<style>@media (prefers-color-scheme: dark){.a{fill:#ffffff;stroke:#ffffff}}</style>` : "")
  + symbole(MARINE).replaceAll(`fill="${MARINE}" stroke="${MARINE}"`, `class="a" fill="${MARINE}" stroke="${MARINE}"`).replace(`<g fill="${MARINE}">`, `<g class="a" fill="${MARINE}">`)
  + `</svg>`;
fs.writeFileSync(path.join(racine, "public", "favicon.svg"),
  `<!-- Généré par scripts/genererIcones.mjs depuis src/components/Logo/vaGeometrie.js — ne pas modifier à la main. -->\n${faviconTransparent(true)}\n`);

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

// ── Favicons bitmap (2026-12-10) ───────────────────────────────────────────
// Safari, les résultats Google, les favoris et Windows demandent /favicon.ico
// à la racine, quoi que déclare la page : sans ce fichier, Vercel renvoyait
// index.html et ces clients gardaient l'ANCIEN logo en mémoire. Même dessin
// que favicon.svg (symbole sans fond, A marine), en 16/32/48 px dans un .ico.
const rendreFavicon = async (taille) => {
  await page.setViewportSize({ width: taille + 64, height: taille + 64 });
  await page.setContent(`<html><body style="margin:0;overflow:hidden;background:transparent">${faviconTransparent(false).replace("<svg ", `<svg style="display:block" width="${taille}" height="${taille}" `)}</body></html>`);
  return page.screenshot({ clip: { x: 0, y: 0, width: taille, height: taille }, omitBackground: true });
};
fs.writeFileSync(path.join(racine, "public", "icons", "favicon-32x32.png"), await rendreFavicon(32));

// favicon.ico en images BITMAP 32 bits (BMP/DIB), le format historique lu par
// tous les navigateurs. La première version (2026-12-10) y rangeait des PNG :
// Chrome affichait alors le symbole DÉDOUBLÉ dans l'onglet (constaté par
// l'exploitant). Pixels lus sur un canevas : pas de dépendance de décodage.
const pixels = async (taille) => page.evaluate(async ({ svg, taille }) => {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas"); c.width = taille; c.height = taille;
  const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0, taille, taille);
  return Array.from(ctx.getImageData(0, 0, taille, taille).data);
}, { svg: faviconTransparent(false), taille });
const dib = (t, rgba) => {
  const ligneMasque = Math.ceil(t / 32) * 4;
  const h = Buffer.alloc(40);
  h.writeUInt32LE(40, 0); h.writeInt32LE(t, 4); h.writeInt32LE(t * 2, 8); // hauteur ×2 : couleurs + masque
  h.writeUInt16LE(1, 12); h.writeUInt16LE(32, 14); h.writeUInt32LE(t * t * 4 + ligneMasque * t, 20);
  const px = Buffer.alloc(t * t * 4);
  for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) {
    const s = ((t - 1 - y) * t + x) * 4, d = (y * t + x) * 4; // lignes de bas en haut, BGRA
    px[d] = rgba[s + 2]; px[d + 1] = rgba[s + 1]; px[d + 2] = rgba[s]; px[d + 3] = rgba[s + 3];
  }
  return Buffer.concat([h, px, Buffer.alloc(ligneMasque * t)]); // masque vide : l'alpha suffit
};
const images = [];
for (const t of [16, 32, 48]) images.push([t, dib(t, await pixels(t))]);
const entete = Buffer.alloc(6); entete.writeUInt16LE(0, 0); entete.writeUInt16LE(1, 2); entete.writeUInt16LE(images.length, 4);
let decalage = 6 + 16 * images.length;
const entrees = images.map(([t, img]) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(t, 0); e.writeUInt8(t, 1);
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(img.length, 8); e.writeUInt32LE(decalage, 12);
  decalage += img.length;
  return e;
});
fs.writeFileSync(path.join(racine, "public", "favicon.ico"), Buffer.concat([entete, ...entrees, ...images.map(([, img]) => img)]));
// iOS cherche aussi /apple-touch-icon.png à la racine (180 px, fond plein).
await rendre(180, "../apple-touch-icon.png", 0.8);

// ── Application mobile (Android / iOS) ─────────────────────────────────────
// Chaque image native existante est redessinée À SA TAILLE ACTUELLE (lue dans
// l'en-tête PNG) : aucune liste de tailles à tenir à jour ici.
const tailleDe = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const svgPlein = (w, h, part, { fond = MARINE, rond = false } = {}) => {
  // symbole centré, de largeur `part` × le plus petit côté
  const l = Math.min(w, h) * part, k = l / 236, hs = 100 * k;
  const fondSvg = fond ? (rond ? `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 2}" fill="${fond}"/>` : `<rect width="${w}" height="${h}" fill="${fond}"/>`) : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${fondSvg}`
    + `<g transform="translate(${(w - l) / 2} ${(h - hs) / 2}) scale(${k})">${symbole("#ffffff")}</g></svg>`;
};
const dessiner = async (fichier, svg, transparent = false) => {
  const [w, h] = tailleDe(fichier);
  await page.setViewportSize({ width: w + 64, height: h + 64 });
  await page.setContent(`<html><body style="margin:0;overflow:hidden;background:transparent">${svg(w, h)}</body></html>`);
  await page.screenshot({ path: fichier, clip: { x: 0, y: 0, width: w, height: h }, omitBackground: transparent });
};
const lister = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, String(f))).filter((f) => f.endsWith(".png")) : []);
let natives = 0;
for (const f of [...lister(path.join(racine, "android/app/src/main/res")), ...lister(path.join(racine, "ios/App/App/Assets.xcassets")), ...lister(path.join(racine, "resources"))]) {
  const nom = path.basename(f);
  if (/splash|Default@/.test(nom)) await dessiner(f, (w, h) => svgPlein(w, h, Math.min(w, h) < 600 ? 0.5 : 0.3));
  else if (nom === "ic_launcher_foreground.png") await dessiner(f, (w, h) => svgPlein(w, h, 0.9, { fond: null }), true);
  else if (nom === "ic_launcher_background.png") await dessiner(f, (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${MARINE}"/></svg>`);
  else if (nom === "ic_launcher_round.png") await dessiner(f, (w, h) => svgPlein(w, h, 0.66, { rond: true }), true);
  else if (/ic_launcher|AppIcon|^icon\.png$/.test(nom)) await dessiner(f, (w, h) => svgPlein(w, h, 0.8));
  else continue;
  natives++;
}
await navigateur.close();
console.log(`favicon.svg, favicon.ico, apple-touch-icon.png, 10 icônes web et ${natives} images de l'application mobile régénérés.`);
