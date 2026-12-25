import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Le robot WhatsApp répond d'abord avec la base de l'assistant du site
// (gratuit, 5 langues). Le serveur est déployé seul : il en garde une copie,
// qui doit rester identique à l'original. Si ce test échoue :  npm run assistant:copier
describe("Base de l'assistant — copie serveur identique au site", () => {
  it.each(["moteur.js", "connaissances.js"])("%s", (f) => {
    const site = readFileSync(new URL(`../../src/components/Chat/assistant/${f}`, import.meta.url), "utf-8");
    const serveur = readFileSync(new URL(`../services/assistantSite/${f}`, import.meta.url), "utf-8");
    expect(serveur === site, `copie serveur de ${f} périmée : lancez « npm run assistant:copier »`).toBe(true);
  });
});
