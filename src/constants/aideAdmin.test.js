import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { AIDE_ONGLETS } from "./aideAdmin";

// Lot 5 (2026-12-10) : chaque onglet du menu d'administration a son aide.
// Un onglet ajouté sans aide fait échouer ce test.
const source = readFileSync(join(globalThis.process.cwd(), "src/pages/AdminPanel.jsx"), "utf8");
const menu = source.slice(source.indexOf("const NAV_GROUPS_ALL = ["), source.indexOf("const NAV_GROUPS = NAV_GROUPS_ALL"));
const cles = [...menu.matchAll(/\{ key: "([a-z_]+)"/g)].map((m) => m[1]);

describe("Aide des onglets d'administration", () => {
  it("le menu est bien lu (au moins 40 onglets)", () => {
    expect(cles.length).toBeGreaterThanOrEqual(40);
  });
  it("chaque onglet du menu a une aide complète (à quoi il sert + ce qu'on y fait)", () => {
    const manquants = cles.filter((k) => !AIDE_ONGLETS[k]?.role || !AIDE_ONGLETS[k]?.action);
    expect(manquants).toEqual([]);
  });
  it("aucune aide orpheline (onglet disparu du menu)", () => {
    expect(Object.keys(AIDE_ONGLETS).filter((k) => !cles.includes(k))).toEqual([]);
  });
});
