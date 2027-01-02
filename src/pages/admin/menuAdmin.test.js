import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MENU_ADMIN, ENTREE_DE_ONGLET, construireMenu } from "./menuAdmin";

// Menu à 29 entrées (exploitant, 14/12/2026) : aucun des 50 onglets ne doit
// disparaître ni apparaître deux fois. « Certifications » (huit niveaux) est
// retiré le 23/12/2026 — référentiel unique des statuts. « Tableau de bord
// financier » ajouté le 02/01/2027 (lot F4), sous-onglet de Finance › Factures.
const source = readFileSync(join(globalThis.process.cwd(), "src/pages/AdminPanel.jsx"), "utf8");
const catalogue = source.slice(source.indexOf("const NAV_GROUPS_ALL = ["), source.indexOf("const ONGLETS_ADMIN ="));
const cles = [...catalogue.matchAll(/\{ key: "([a-z_]+)"/g)].map((m) => m[1]);
const entrees = MENU_ADMIN.flatMap((g) => g.entrees);
const membres = entrees.flatMap((e) => e.membres.map((m) => (Array.isArray(m) ? m[0] : m)));

describe("Menu d'administration à 29 entrées", () => {
  it("29 entrées, 9 rubriques", () => {
    expect(entrees).toHaveLength(29);
    expect(MENU_ADMIN).toHaveLength(9);
  });
  it("chacun des 51 onglets est dans exactement une entrée", () => {
    expect(cles.length).toBe(51);
    expect(cles).not.toContain("certification");
    expect([...membres].sort()).toEqual([...cles].sort());
    expect(new Set(membres).size).toBe(membres.length);
    for (const k of cles) expect(ENTREE_DE_ONGLET[k], k).toBeTruthy();
  });
  it("droits du poste : une entrée ne montre que les sous-onglets permis, sa pastille les additionne", () => {
    const onglets = Object.fromEntries(cles.map((k) => [k, { label: k, icon: null, badge: 0 }]));
    onglets.catalogue.badge = 3; onglets.chauffeurs.badge = 2; onglets.pieces.badge = 4;
    const posteCatalogue = construireMenu(onglets, (k) => ["catalogue", "chauffeurs", "activites"].includes(k));
    expect(posteCatalogue).toHaveLength(1);
    const [annonces] = posteCatalogue[0].items;
    expect(annonces.id).toBe("annonces");
    expect(annonces.membres.map((m) => m.key)).toEqual(["catalogue", "chauffeurs", "activites"]);
    expect(annonces.badge).toBe(5); // pièces (4) non visible pour ce poste
    expect(annonces.key).toBe("catalogue");
  });
});
