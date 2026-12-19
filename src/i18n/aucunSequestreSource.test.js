import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import process from "node:process";

// ── Aucun séquestre promis dans les écrans codés en dur (exploitant, 2026-10-31 / 2026-12-19) ──
//
// i18n.promessesPaiement.test.js garde les fichiers de traduction ; ce test garde
// les textes écrits directement dans les composants. La page de suivi import-export
// annonçait encore « compte d'entiercement (Escrow) » jusqu'au 19/12/2026.
// Les commentaires et les identifiants (in_escrow, sequestreActif…) sont ignorés.

const RACINE = join(process.cwd(), "src");
const PARTOUT = /entiercement|argent bloqué|fonds (bloqués|retenus|conservés)|compte (d'escrow|séquestre)/i;
// L'admin peut nommer l'ancien circuit suspendu (« Ancien séquestre — suspendu ») ;
// les écrans publics, jamais.
const PUBLIC = /séquestr|\(escrow\)|escrow account/i;

const fichiers = (dir) => readdirSync(dir).flatMap((nom) => {
  const chemin = join(dir, nom);
  if (statSync(chemin).isDirectory()) return fichiers(chemin);
  return /\.(jsx?|tsx?)$/.test(nom) && !/\.test\./.test(nom) ? [chemin] : [];
});

const sansCommentaires = (code) => code
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "")
  .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

describe("aucun séquestre dans les textes codés en dur", () => {
  it("aucun composant ne promet un séquestre ou des fonds bloqués", () => {
    const trouves = [];
    for (const f of fichiers(RACINE)) {
      const rel = relative(RACINE, f);
      if (rel.startsWith("i18n")) continue; // gardé par i18n.promessesPaiement.test.js
      const admin = /^pages[\\/](admin[\\/]|AdminPanel)/.test(rel);
      sansCommentaires(readFileSync(f, "utf8")).split("\n").forEach((ligne, i) => {
        if (PARTOUT.test(ligne) || (!admin && PUBLIC.test(ligne))) trouves.push(`${rel}:${i + 1} ${ligne.trim().slice(0, 120)}`);
      });
    }
    expect(trouves).toEqual([]);
  });
});
