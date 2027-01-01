import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import { oublierOutils } from "../../hooks/useOutils";
import VendorDashboard from "../../pages/VendorDashboard";

// Un seul espace partenaire (exploitant, 01/01/2027) : les rubriques des
// anciennes pages « Ma flotte » (/partner-pms) et « Outils Pro » (/vendor/pro)
// sont des onglets de Mon espace, groupe « Outils Pro ».
const ATTENTE = { timeout: 5000 };
const LEAD = { _id: "l1", status: "nouveau", urgency: "urgent", buyer: { name: "Karim" }, vehicle: { make: "Dacia" }, createdAt: "2026-12-20T10:00:00Z" };
const PRO_OUVERT = { statut: "plan", plan: "business", outils: { maFlotte: { ouvert: true }, crmLeadsDevis: { ouvert: true }, showroom: { ouvert: true } } };

function ouvrir({ route, lang = "fr", extra = {}, routes = {} }) {
  localStorage.setItem("vit_lang", lang);
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", firstName: "Sara", ...extra });
  connecter(p);
  simulerApi({ user: p, routes: {
    "/api/subscriptions/outils": PRO_OUVERT,
    "/api/pms/leads/l1": LEAD,
    "/api/pms/leads": { leads: [LEAD], total: 1 },
    "/api/partner/businesses": { businesses: [] },
    ...routes,
  } });
  return renderPage(<VendorDashboard />, { route, path: "/vendor/dashboard" });
}
const barre = () => document.querySelector("nav");

describe("Mon espace — groupe Outils Pro", () => {
  beforeEach(() => oublierOutils());
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("les six outils sont des onglets de Mon espace, après la séparation", async () => {
    ouvrir({ route: "/vendor/dashboard?tab=prospects", extra: { partnerActivity: "loueur" } });
    expect(await screen.findByText("Karim", undefined, ATTENTE)).toBeTruthy();
    const nav = within(barre());
    expect(nav.getByText("Outils Pro")).toBeTruthy();
    for (const nom of [/Prospects et devis/, /Vitrine/, /Statistiques/, /Équipe/, /^API/, /Assistance/]) {
      expect(nav.getByRole("button", { name: nom }), String(nom)).toBeTruthy();
    }
    // Plus aucun lien vers les anciennes pages.
    expect(document.querySelector('a[href^="/vendor/pro"], a[href^="/partner-pms"]')).toBeNull();
    // Vocabulaire unique (01/01/2027) : « prospects », jamais « lead(s) ».
    expect(document.querySelector("[data-outil-pro]").textContent).not.toMatch(/\blead/i);
    // Sous-vues des prospects.
    for (const nom of ["Mes prospects", "Devis"]) expect(screen.getByRole("button", { name: nom })).toBeTruthy();
    // Plus de vue « Résumé » : une seule vue des statistiques (01/01/2027).
    expect(screen.queryByRole("button", { name: "Résumé" })).toBeNull();
  });

  it("en arabe : liste des prospects traduite (statut, urgence, filtres)", async () => {
    ouvrir({ route: "/vendor/dashboard?tab=prospects", lang: "ar", extra: { partnerActivity: "loueur" } });
    expect(await screen.findByText("Karim", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("إدارة العملاء المحتملين")).toBeTruthy();
    expect(screen.getByText("عاجل!")).toBeTruthy();
    expect(within(barre()).getByText("أدوات Pro")).toBeTruthy();
    expect(screen.queryByText("Mes prospects")).toBeNull();
  });

  it("formule gratuite : le verrou Outils Pro montre ce que l'outil contient, le cadenas est sur l'onglet", async () => {
    ouvrir({ route: "/vendor/dashboard?tab=vitrine", extra: { partnerActivity: "loueur" },
      routes: { "/api/subscriptions/outils": { statut: "gratuit", plan: "free", outils: { maFlotte: { ouvert: false, planRequis: "business" } } } } });
    const panneau = await screen.findByRole("region", { name: /Outils Pro — prospects, devis et vitrine/ }, ATTENTE);
    // Contenu exact (relevé du 01/01/2027) : plus de « Ma flotte » ni d'outils retirés.
    expect(panneau.textContent).not.toMatch(/Ma flotte|Journal des véhicules|Vue d'ensemble de votre parc/);
    expect(within(panneau).getByRole("link", { name: /Pro/ }).getAttribute("href")).toBe("/plans");
    const onglet = within(barre()).getByRole("button", { name: /Vitrine/ });
    expect(within(onglet).getByLabelText(/Pro/)).toBeTruthy();
  });

  it("chauffeur : ni prospects ni API", async () => {
    ouvrir({ route: "/vendor/dashboard?tab=statistiques", extra: { partnerActivity: "chauffeur" } });
    await screen.findByRole("button", { name: /Vitrine/ }, ATTENTE);
    const nav = within(barre());
    expect(nav.queryByRole("button", { name: /Prospects et devis/ })).toBeNull();
    expect(nav.queryByRole("button", { name: /^API/ })).toBeNull();
    expect(nav.getByRole("button", { name: /Vitrine/ })).toBeTruthy();
    expect(nav.getByRole("button", { name: /Assistance/ })).toBeTruthy();
    // Sans prospects, pas de tendance des prospects dans ses statistiques.
    await new Promise((r) => setTimeout(r, 100));
    expect(document.querySelector("[data-tendances-prospects]")).toBeNull();
  });

  it("notification « nouveau prospect » (?lead=) : la fiche du prospect s'ouvre", async () => {
    ouvrir({ route: "/vendor/dashboard?tab=prospects&lead=l1", extra: { partnerActivity: "vendeur" } });
    // La fiche ouverte a un bouton de fermeture « ✕ » en plus de la liste.
    expect(await screen.findByRole("button", { name: "✕" }, ATTENTE)).toBeTruthy();
  });
});
