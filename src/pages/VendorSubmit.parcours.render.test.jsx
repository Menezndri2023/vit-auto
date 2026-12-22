import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorSubmit from "./VendorSubmit";

// Parcours véhicule en 4 étapes (exploitant, 2026-12-22) : le véhicule → bon
// à savoir → prix et disponibilité → photos et aperçu. L'identité et le type
// ne sont plus des étapes : résumés repliables en tête de la 1re étape.
const IDENTITE = { typePubliant: "particulier", prenom: "Salma", nom: "Bennani", telephone: "+212600000000", ville: "Casablanca", adresse: "Maarif" };

function monter(extraBrouillon = {}, userExtra = { partnerActivity: "loueur" }) {
  const p = utilisateurTest("partenaire", { id: "u-parcours", kycStatus: "VERIFIE", ...userExtra });
  localStorage.setItem("vit_vendor_draft_v1_u-parcours", JSON.stringify({ formatSaisie: 2, identity: IDENTITE, ...extraBrouillon }));
  connecter(p);
  simulerApi({ user: p });
  renderPage(<VendorSubmit />, { route: "/vendor/submit", path: "/vendor/submit" });
}

afterEach(() => localStorage.clear());

describe("Publication véhicule — parcours en 4 étapes", () => {
  it("loueur seul : type choisi d'office, identité résumée, 4 étapes", async () => {
    monter();
    expect(await screen.findByText(/Étape 1 sur 4 — Le véhicule/)).toBeTruthy();
    const span = (re) => screen.findByText((_, el) => el?.tagName === "SPAN" && re.test(el.textContent || ""));
    expect(await span(/^Publié par/)).toHaveTextContent("Publié par Salma Bennani · +212600000000 · Casablanca");
    expect(await span(/^Annonce :/)).toHaveTextContent("Location de véhicule");
    expect(screen.queryByText("Votre identité")).toBeNull();
    for (const l of ["Le véhicule", "Bon à savoir", "Prix et disponibilité", "Photos et aperçu"]) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    // « Modifier » rouvre les coordonnées.
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(await screen.findByText(/Votre identité/)).toBeTruthy();
  });

  it("étape 2 = règles affichées au client, étape 3 = prix ; le contrôle suit la page", async () => {
    monter({ adType: "location", formatEtapes: 2, step: 2, vehicle: { title: "Dacia Duster", marque: "Dacia", modele: "Duster" } });
    expect(await screen.findByText(/Étape 2 sur 4 — Bon à savoir/)).toBeTruthy();
    expect(screen.getByText("Bon à savoir pour le client")).toBeTruthy();
    expect(screen.getByText("Kilométrage *")).toBeTruthy();
    expect(screen.queryByText("Prix par jour *")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Suivant/ }));
    expect(await screen.findByText("Précisez le kilométrage : illimité ou limité")).toBeTruthy();
    expect(screen.queryByText("Prix/jour requis")).toBeNull();
    expect(screen.getByText(/Étape 2 sur 4/)).toBeTruthy();
  });

  it("ancien brouillon (étape 5 « Tarification ») : rouvert sur « Bon à savoir »", async () => {
    monter({ adType: "location", step: 5, vehicle: { title: "Dacia Duster", marque: "Dacia", modele: "Duster" } });
    expect(await screen.findByText(/Étape 2 sur 4 — Bon à savoir/)).toBeTruthy();
  });

  it("compte multi-métiers sans type : le choix s'affiche ; le chauffeur a aussi 4 étapes", async () => {
    monter({}, {});
    expect(await screen.findByText("Quel service souhaitez-vous proposer ?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Service chauffeur/ }));
    expect(await screen.findByText(/Étape 1 sur 4 — Le chauffeur/)).toBeTruthy();
    expect(screen.getByText("Profil chauffeur")).toBeTruthy();
  });
});

describe("Publication chauffeur — parcours en 4 étapes (22/12/2026)", () => {
  it("chauffeur seul : type choisi d'office, identité résumée, étapes du métier", async () => {
    monter({}, { partnerActivity: "chauffeur" });
    expect(await screen.findByText(/Étape 1 sur 4 — Le chauffeur/)).toBeTruthy();
    expect(screen.getByText("Profil chauffeur")).toBeTruthy();
    for (const l of ["Zone et disponibilité", "Tarifs", "Photo, pièces et aperçu"]) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    expect(screen.queryByText("Votre identité")).toBeNull();
  });

  it("ancien brouillon chauffeur en 7 étapes : l'étape 5 (tarifs) rouvre la page 3", async () => {
    monter({ adType: "chauffeur", step: 5 }, { partnerActivity: "chauffeur" });
    expect(await screen.findByText(/Étape 3 sur 4 — Tarifs/)).toBeTruthy();
  });

  it("brouillon du 22/12 (formatEtapes 2, chauffeur encore en 7) : l'étape 6 rouvre la page 4", async () => {
    monter({ adType: "chauffeur", formatEtapes: 2, step: 6 }, { partnerActivity: "chauffeur" });
    expect(await screen.findByText(/Étape 4 sur 4 — Photo, pièces et aperçu/)).toBeTruthy();
  });
});
