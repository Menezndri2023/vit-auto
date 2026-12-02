/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PAGES, genererPage } from "../../scripts/pagesStatiques.mjs";
import { LANGUES } from "../i18n/langueUrl.js";

// Les pages publiques pré-remplies (scripts/pagesStatiques.mjs) sont ce que
// lisent les robots qui n'exécutent pas le JavaScript : moteurs de réponse,
// aperçus de liens. On vérifie la VALEUR de ce qu'ils lisent, page par page.
const gabarit = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
const texte = (html) => html.slice(html.indexOf('<main class="va-statique"'), html.indexOf("</main>"));

describe("pages publiques pré-remplies", () => {
  for (const page of PAGES) {
    for (const { code, htmlLang, dir } of LANGUES) {
      const prefixe = code === "fr" ? "" : `/${code}`;
      const adresse = `https://vit-auto.com${page.route === "/" ? prefixe : prefixe + page.route}`;
      it(`${prefixe}${page.route} : langue, canonical, hreflang, contenu`, () => {
        const html = genererPage(gabarit, page, code);
        expect(html).toContain(`<html lang="${htmlLang}" dir="${dir}"`);
        expect(html).toContain(`<link rel="canonical" href="${adresse}" />`);
        expect(html).toContain(`<meta property="og:url"         content="${adresse}" />`);
        // Cinq langues + x-default, chacune une seule fois.
        expect(html.match(/rel="alternate" hreflang=/g)).toHaveLength(LANGUES.length + 1);
        const corps = texte(html);
        expect(corps).toMatch(/<h1>[^<]{2,}<\/h1>/);
        expect(corps.length).toBeGreaterThan(800);
        // Aucune clé brute (« part.h1a ») à la place du texte.
        expect(corps).not.toMatch(/>\s*[a-z]+\.[a-zA-Z0-9.]+\s*</);
        // Le contenu précède l'écran de chargement, qui reste intact.
        expect(html.indexOf('class="va-statique"')).toBeLessThan(html.indexOf('class="va-charge"'));
        expect(corps).not.toMatch(/<script/i);
      });
    }
  }

  it("la FAQ porte un JSON-LD FAQPage dont chaque question a sa réponse", () => {
    const html = genererPage(gabarit, PAGES.find((p) => p.route === "/faq"), "fr");
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@type":"FAQPage".*?)<\/script>/)[1]);
    expect(ld.mainEntity.length).toBeGreaterThanOrEqual(20);
    for (const q of ld.mainEntity) {
      expect(q.name.length).toBeGreaterThan(5);
      expect(q.acceptedAnswer.text.length).toBeGreaterThan(20);
    }
  });

  it("aucune promesse interdite dans le texte servi aux robots", () => {
    for (const page of PAGES) {
      for (const { code } of LANGUES) {
        const corps = texte(genererPage(gabarit, page, code)).toLowerCase();
        expect(corps, `${code} ${page.route}`).not.toMatch(/séquestre|escrow|valeur (juridique|légale)|garantie satisfaction|vous êtes débité|28 pays|20\+ pays/);
      }
    }
  });
});
