import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import { _reinitialiserCacheOffre } from "../hooks/useOffrePartenaire";
import { lienAvecOrigine, lireOrigine, nettoyerValeurOrigine, signalerEtapeCampagne } from "../utils/origineInscription";
import Partenaires from "./Partenaires";

// Version courte de la page (2026-12-16) et suivi de l'origine des inscriptions.
const ATTENTE = { timeout: 5000 };
const OUVERTE = { "/api/partner-onboarding/availability": { available: true, finInscriptions: "2027-06-30T23:59:59Z" } };

function afficher(route = "/partenaires") {
  simulerApi({ routes: OUVERTE });
  renderPage(<Partenaires />, { route, path: "/partenaires" });
}

describe("Page Partenaires — version courte", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("héros à un seul bouton, 3 arguments, 4 étapes, sans les blocs retirés", async () => {
    afficher();
    await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
    const hero = document.querySelector("header");
    expect(hero.querySelectorAll("a")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
    expect(document.querySelectorAll("ol > li")).toHaveLength(4);
    expect(screen.queryByText(/Qui peut devenir partenaire/)).toBeNull();
    expect(screen.queryByText(/Tableau de bord partenaire professionnel/)).toBeNull();
    expect(screen.queryByText(/SERVICE EXCLUSIF/)).toBeNull();
    // Les deux blocs retirés restent accessibles par un lien simple.
    expect(document.querySelector('a[href="/vendor/dashboard"]')).not.toBeNull();
    expect(document.querySelector('a[href="/import-export"]')).not.toBeNull();
  });

  it("devise du pays, jamais « la devise de chaque visiteur »", async () => {
    afficher();
    await screen.findByText(/dans la devise de votre pays/, undefined, ATTENTE);
    expect(screen.queryByText(/devise de chaque visiteur/)).toBeNull();
  });

  it("tableau des commissions : taux actuel et Espace Gratuit, par métier", async () => {
    afficher();
    const ligne = (await screen.findByRole("rowheader", { name: "Location" }, ATTENTE)).closest("tr");
    expect([...ligne.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["10 %", "15 %"]);
    const vente = screen.getByRole("rowheader", { name: "Vente" }).closest("tr");
    expect([...vente.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["2 %", "3 %"]);
    const logistique = screen.getByRole("rowheader", { name: "Logistique et transport" }).closest("tr");
    expect([...logistique.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["0 %", "0 %"]);
    expect(screen.getByRole("columnheader", { name: /^Espace Gratuit$/ })).toBeTruthy();
  });

  it("chaque lien d'inscription porte from=partenaires et recopie les utm_* d'arrivée", async () => {
    afficher("/partenaires?utm_source=Facebook&utm_campaign=lancement%20maroc&autre=x");
    await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
    const liens = [...document.querySelectorAll('a[href^="/register"]')].map((a) => a.getAttribute("href"));
    expect(liens).toHaveLength(3); // héros, offre, appel final
    for (const l of liens) expect(l).toBe("/register?role=partenaire&from=partenaires&utm_source=facebook&utm_campaign=lancement-maroc");
  });

  it("venu de la publicité « loisirs » : accroche loisirs et métier présélectionné dans le lien (23/12)", async () => {
    afficher("/partenaires?utm_source=meta&utm_medium=paid&utm_campaign=recrutement-loisirs");
    await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Quad, jet-ski, excursions/);
    expect(screen.getByText(/Touristes et locaux découvrent vos activités/)).toBeTruthy();
    const liens = [...document.querySelectorAll('a[href^="/register"]')].map((a) => a.getAttribute("href"));
    expect(liens).toHaveLength(3);
    for (const l of liens) expect(l).toBe("/register?role=partenaire&activite=loisirs&from=partenaires&utm_source=meta&utm_medium=paid&utm_campaign=recrutement-loisirs");
  });

  it("venu de l'e-mail « chauffeur privé » : accroche chauffeur, métier chauffeur, sa ligne de commission en avant (26/12)", async () => {
    afficher("/partenaires?utm_source=email&utm_campaign=recrutement-chauffeur-prive");
    await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Chauffeurs privés/);
    const liens = [...document.querySelectorAll('a[href^="/register"]')].map((a) => a.getAttribute("href"));
    expect(liens).toHaveLength(3);
    for (const l of liens) expect(l).toContain("activite=chauffeur");
    const ligne = screen.getByRole("rowheader", { name: /Chauffeur/ }).closest("tr");
    expect(ligne.className).toMatch(/ligneMetier/);
    expect(screen.queryByText(/LOI \+ Accord/)).toBeNull();
  });

  it("campagne inconnue : accroche générale, aucun métier imposé", async () => {
    afficher("/partenaires?utm_campaign=autre-chose");
    await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Rejoignez la plateforme automobile/);
    expect(document.querySelector('a[href*="activite="]')).toBeNull();
  });

  it("partenaire connecté : aucun lien d'inscription, le héros mène à son espace", async () => {
    const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE" });
    connecter(p);
    simulerApi({ user: p, routes: OUVERTE });
    renderPage(<Partenaires />, { route: "/partenaires", path: "/partenaires" });
    await screen.findByRole("link", { name: /Rejoindre l'Offre Partenaire/ }, ATTENTE);
    expect(document.querySelector('a[href^="/register"]')).toBeNull();
    expect(document.querySelector("header a").getAttribute("href")).toBe("/vendor/dashboard");
  });
});

describe("utils/origineInscription", () => {
  it("nettoie une valeur : minuscules, caractères sûrs, 60 au plus, vide → null", () => {
    expect(nettoyerValeurOrigine(" Insta Gram!! ")).toBe("insta-gram");
    expect(nettoyerValeurOrigine("")).toBeNull();
    expect(nettoyerValeurOrigine(null)).toBeNull();
    expect(nettoyerValeurOrigine("x".repeat(80))).toHaveLength(60);
  });

  it("lien : garde les paramètres de base, ignore les paramètres étrangers", () => {
    expect(lienAvecOrigine("/register?role=partenaire", "partenaires", "?utm_medium=email&ref=AB12"))
      .toBe("/register?role=partenaire&from=partenaires&utm_medium=email");
  });

  it("lecture : undefined sans origine, sinon les seules clés présentes", () => {
    expect(lireOrigine(new URLSearchParams("role=partenaire"))).toBeUndefined();
    expect(lireOrigine(new URLSearchParams("role=partenaire&from=partenaires&utm_source=fb")))
      .toEqual({ from: "partenaires", utm_source: "fb" });
  });
});

describe("Entonnoir des campagnes (23/12)", () => {
  beforeEach(() => { _reinitialiserCacheOffre(); window.sessionStorage.clear(); });

  it("visite comptée une seule fois par onglet, appui sur « S'inscrire » compté", async () => {
    const envois = [];
    const beacon = vi.fn((url, blob) => { envois.push(url); blob.text().then((t) => envois.push(JSON.parse(t))); return true; });
    vi.stubGlobal("navigator", { ...navigator, sendBeacon: beacon });
    try {
      afficher("/partenaires?utm_source=meta&utm_campaign=recrutement-location");
      await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
      expect(signalerEtapeCampagne("visite", "?utm_campaign=recrutement-location")).toBe(false); // déjà comptée
      fireEvent.click(document.querySelector("header a"));
      await vi.waitFor(() => expect(envois.filter((e) => typeof e === "object").map((e) => e.etape)).toEqual(["visite", "clic_inscription"]));
      expect(envois[0]).toBe("/api/analytics/campagne");
      expect(envois.find((e) => typeof e === "object")).toEqual({ etape: "visite", utm_campaign: "recrutement-location", utm_source: "meta" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sans campagne : rien n'est envoyé", async () => {
    const beacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { ...navigator, sendBeacon: beacon });
    try {
      afficher("/partenaires");
      await screen.findByText(/AU CHOIX · OUVERTE JUSQU'AU/i, undefined, ATTENTE);
      expect(beacon).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
