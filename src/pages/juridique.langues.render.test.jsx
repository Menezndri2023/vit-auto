import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { renderPage, simulerApi } from "../test/renderPage";
import Cookies from "./Cookies";
import MentionsLegales from "./MentionsLegales";
import CGU from "./CGU";
import Privacy from "./Privacy";
import CGV from "./CGV";
import Policies from "./Policies";
import ConditionsPartenaires from "./ConditionsPartenaires";
import FoundingPartnerLegal from "./FoundingPartnerLegal";
import { COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL } from "../constants/company";
/* global process */

// Pages juridiques traduites (30/12/2026) : hors du français, traduction
// structurée précédée de « seule la version française fait foi » ; en
// français, le texte d'origine, inchangé.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* idem */ } });

const PAGES = [
  ["cookies", Cookies, "/cookies"],
  ["mentions", MentionsLegales, "/mentions-legales"],
  ["cgu", CGU, "/cgu"],
  ["confidentialite", Privacy, "/privacy"],
  ["cgv", CGV, "/cgv"],
  ["confiance", Policies, "/politiques"],
  ["partenaires", ConditionsPartenaires, "/conditions-partenaires"],
];

describe("Pages juridiques — traductions", () => {
  it("chaque page traduite existe dans les quatre langues, avec titre, sections et liens", async () => {
    const dossier = resolve(process.cwd(), "src/i18n/juridique");
    const societe = { COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL };
    for (const page of readdirSync(dossier)) {
      const langues = readdirSync(resolve(dossier, page)).map((f) => f.replace(/\.js$/, "")).sort();
      expect(langues, page).toEqual(["ar", "en", "es", "zh"]);
      const docs = {};
      for (const l of langues) {
        const doc = (await import(`../i18n/juridique/${page}/${l}.js`)).default(societe);
        expect(doc.titre && doc.meta?.title && doc.meta?.description, `${page}/${l}`).toBeTruthy();
        expect((doc.sections || doc.onglets.flatMap((o) => o.sections)).length, `${page}/${l}`).toBeGreaterThan(0);
        docs[l] = doc;
      }
      // Même structure dans toutes les langues : aucune section oubliée.
      const forme = (d) => (d.sections || d.onglets.flatMap((o) => o.sections.map((x) => ({ ...x, id: `${o.id}:${x.id || ""}` })))).map((s) => `${(s.n || "").replace(/\D/g, "")}|${s.id || ""}|${s.blocs.map((b) => (typeof b === "string" ? "p" : b.liste ? `l${b.liste.length}` : `t${b.lignes.length}`)).join(",")}`);
      for (const l of ["ar", "es", "zh"]) expect(forme(docs[l]), `${page}/${l}`).toEqual(forme(docs.en));
      for (const l of langues) expect(JSON.stringify(docs[l]), `${page}/${l}`).not.toMatch(/s[ée]questre|escrow/i);
    }
  });

  for (const [page, Composant, route] of PAGES) {
    it(`${page} en arabe : traduction, bandeau « la version française fait foi », aucune phrase française`, async () => {
      choisirLangue("ar");
      simulerApi({ routes: {} });
      renderPage(<Composant />, { route, path: route });
      const doc = (await import(`../i18n/juridique/${page}/ar.js`)).default({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL });
      expect(await screen.findByRole("heading", { level: 1, name: doc.titre })).toBeTruthy();
      expect(screen.getByText("هذه الترجمة مقدَّمة للعلم فقط. النسخة الفرنسية وحدها هي المعتمدة قانونياً.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "قراءة النسخة الفرنسية" })).toBeTruthy();
      expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(doc.sections.length);
    });

    it(`${page} en français : texte d'origine, sans bandeau de traduction`, async () => {
      choisirLangue("fr");
      simulerApi({ routes: {} });
      renderPage(<Composant />, { route, path: route });
      expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
      expect(screen.queryByText(/version française/i)).toBeNull();
    });
  }

  it("confidentialité traduite : l'ancre #suppression-compte (Play Console) existe toujours", async () => {
    choisirLangue("es");
    simulerApi({ routes: {} });
    const { container } = renderPage(<Privacy />, { route: "/privacy", path: "/privacy" });
    expect(await screen.findByRole("heading", { level: 2, name: /Eliminar su cuenta/ })).toBeTruthy();
    expect(container.querySelector("#suppression-compte")).not.toBeNull();
  });

  it("confiance traduite : sommaire vers chaque section ; partenaires : encadré et bouton d'inscription", async () => {
    choisirLangue("en");
    simulerApi({ routes: {} });
    const { container, unmount } = renderPage(<Policies />, { route: "/politiques", path: "/politiques" });
    expect(await screen.findByRole("link", { name: "🚩 Reporting" })).toBeTruthy();
    expect(container.querySelector('a[href="#signalement"]')).not.toBeNull();
    expect(container.querySelector("#signalement")).not.toBeNull();
    unmount();
    renderPage(<ConditionsPartenaires />, { route: "/conditions-partenaires", path: "/conditions-partenaires" });
    const cta = await screen.findByRole("link", { name: "Become a partner →" });
    expect(cta.getAttribute("href")).toBe("/register?role=partenaire");
    expect(screen.getByText(/These General Partner Terms/)).toBeTruthy();
  });

  it("accord fondateur traduit : onglets, ?tab= respecté, délai de 2 h, bandeau", async () => {
    choisirLangue("ar");
    simulerApi({ routes: {} });
    renderPage(<FoundingPartnerLegal />, { route: "/founding-partner-legal?tab=agreement", path: "/founding-partner-legal" });
    expect(await screen.findByRole("tab", { name: "اتفاقية الشريك المؤسس", selected: true })).toBeTruthy();
    expect(screen.getByText(/تأكيد كل حجز أو رفضه خلال ساعتين/)).toBeTruthy();
    expect(screen.getByText("هذه الترجمة مقدَّمة للعلم فقط. النسخة الفرنسية وحدها هي المعتمدة قانونياً.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "سياسة التحقق" }));
    expect(await screen.findByRole("heading", { level: 2, name: /لماذا التحقق/ })).toBeTruthy();
  });

  it("accord fondateur en français : texte d'origine corrigé (2 h, taux réduits)", async () => {
    choisirLangue("fr");
    simulerApi({ routes: {} });
    renderPage(<FoundingPartnerLegal />, { route: "/founding-partner-legal?tab=agreement", path: "/founding-partner-legal" });
    expect(await screen.findByText(/Confirmer ou refuser chaque réservation dans les 2 heures/)).toBeTruthy();
    expect(screen.queryByText(/mêmes taux que tous les partenaires/)).toBeNull();
    expect(screen.queryByText(/version française/i)).toBeNull();
  });

  it("le bouton mène à la version française", async () => {
    choisirLangue("en");
    simulerApi({ routes: {} });
    renderPage(<Cookies />, { route: "/cookies", path: "/cookies" });
    fireEvent.click(await screen.findByRole("button", { name: "Read the French version" }));
    expect(localStorage.getItem("vit_lang")).toBe("fr");
  });
});
