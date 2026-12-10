import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import Catalogue from "./Catalogue";

// Incident du 2026-09-11, reproduit ici.
//
// Les 345 annonces publiées étaient au Maroc et en France. Le catalogue ne
// passe aucun pays à l'API — il charge tout et filtre CÔTÉ CLIENT. Pour un
// visiteur en Côte d'Ivoire, ce filtre vidait la page entière : ni véhicule,
// ni image, rien. De sa fenêtre, le site était cassé.
//
// Le filtre pays est un confort, pas une règle : quand il ne laisse rien
// passer, l'international vaut mieux qu'une page blanche — et il faut le DIRE,
// sans quoi le visiteur croit à une erreur.

const vehicule = (id, country, titre) => ({
  _id: id, id, title: titre, titre, type: "location", mode: "Louer",
  pricePerDay: 60, prix: 60, country, ville: "Casablanca",
  images: [`https://ik.imagekit.io/vitauto/${id}.jpg`],
  status: "approved", available: true,
});

// Règle de l'exploitant (2026-10-09) : le visiteur ne voit QUE les annonces de
// son pays ; un pays vide affiche l'état vide qui le dit et propose
// l'international (plus de repli automatique).
describe("Catalogue — pays du visiteur seulement", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });

  // Place le visiteur dans un pays donné : le choix de la visite en cours,
  // lu par CurrencyContext au montage.
  const visiteurEn = (code) => {
    try { sessionStorage.setItem("vit_pays_choisi", code); } catch { /* stockage indisponible */ }
  };

  const verifier = (nom) => {
    const plantages = erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e));
    expect(plantages, `${nom} a levé une exception :\n${plantages.join("\n---\n")}`).toEqual([]);
    expect(screen.queryByText(/Une erreur s'est produite/i), `${nom} : ErrorBoundary`).toBeNull();
  };

  it("pays du visiteur vide : aucune annonce étrangère, l'état vide le dit et propose l'international", async () => {
    // Le cas de l'incident du 2026-09-11 : visiteur en Côte d'Ivoire, annonces
    // au Maroc et en France. La page n'est pas blanche : elle explique.
    visiteurEn("CI");
    simulerApi({
      routes: {
        "/api/vehicles": { vehicles: [vehicule("a", "MA", "Dacia Logan"), vehicule("b", "FR", "Peugeot 208")], total: 2, pages: 1 },
      },
    });
    const { container } = renderPage(<Catalogue />, { route: "/catalogue" });

    expect(await screen.findByText(/Aucune annonce dans votre pays/i)).toBeTruthy();
    verifier("Catalogue pays vide");
    expect(container.textContent).not.toMatch(/Dacia Logan|Peugeot 208/);
  });

  it("ne dit rien quand il y a des annonces du pays du visiteur", async () => {
    visiteurEn("MA");
    simulerApi({
      routes: {
        "/api/vehicles": { vehicles: [vehicule("a", "MA", "Dacia locale")], total: 1, pages: 1 },
      },
    });
    const { container } = renderPage(<Catalogue />, { route: "/catalogue" });
    expect(await screen.findByText(/Dacia locale/)).toBeTruthy();
    verifier("Catalogue local");
    expect(container.textContent).not.toMatch(/Aucune annonce dans votre pays/i);
  });

  // Constaté le 2026-12-09 : /catalogue?type=… sans résultat disait « Aucune
  // annonce dans votre pays » au Maroc (330 annonces) et proposait
  // l'international. Un FILTRE vide n'est pas un PAYS vide.
  it("filtre sans résultat dans un pays qui a des annonces : propose de retirer les filtres, pas l'international", async () => {
    visiteurEn("MA");
    simulerApi({
      routes: {
        "/api/vehicles": { vehicles: [vehicule("a", "MA", "Dacia locale")], total: 1, pages: 1 },
      },
    });
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?type=Cabriolet", path: "/catalogue" });
    await screen.findAllByText(/Voir tous les véhicules|Aucun véhicule/i);
    verifier("Catalogue filtre vide");
    expect(container.textContent).not.toMatch(/Aucune annonce dans votre pays/i);
  });
});

describe("Catalogue — carte chauffeur", () => {
  it("expérience saisie en texte libre et vérifications affichées", async () => {
    try { sessionStorage.setItem("vit_pays_choisi", "MA"); } catch { /* rien */ }
    simulerApi({
      routes: {
        "/api/vehicles": { vehicles: [], total: 0, pages: 1 },
        "/api/drivers": [{
          _id: "d1", firstName: "Karim", lastName: "Test", country: "MA", ville: "Casablanca", status: "approved",
          title: "Chauffeur", experience: "10 ans...", identityVerified: true, licenseVerified: true, langues: ["Français"],
        }],
      },
    });
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?mode=Chauffeur", path: "/catalogue" });
    expect(await screen.findByText(/Karim Test/)).toBeTruthy();
    expect(container.textContent).toMatch(/10 ans d'expérience/);
    expect(container.textContent).not.toMatch(/ans\.\.\. ans/);
    expect(container.textContent).toMatch(/Identité et permis vérifiés/);
  });

  // 2026-12-10 : un loueur-chauffeur avait publié sa voiture et ne se voyait
  // pas dans « Chauffeurs » — ce mode ne montrait que les profils Driver.
  it("montre aussi les voitures de location proposées avec chauffeur (et elles seules)", async () => {
    try { sessionStorage.setItem("vit_pays_choisi", "MA"); } catch { /* rien */ }
    simulerApi({
      routes: {
        "/api/vehicles": { vehicles: [
          { ...vehicule("v1", "MA", "Changan avec chauffeur"), withDriver: true },
          { ...vehicule("v2", "MA", "Dacia sans chauffeur"), withDriver: false },
        ], total: 2, pages: 1 },
        "/api/drivers": [],
      },
    });
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?mode=Chauffeur", path: "/catalogue" });
    expect((await screen.findAllByText(/Changan avec chauffeur/, {}, { timeout: 4000 })).length).toBeGreaterThan(0);
    expect(container.textContent).toMatch(/Voitures avec chauffeur/);
    expect(container.textContent).not.toMatch(/Dacia sans chauffeur/);
    expect(container.textContent).not.toMatch(/Aucun chauffeur disponible/);
  });
});

// Entrée « Parts Trade » de la page Import/Export (2026-10-27) :
// /catalogue?mode=Pieces&vente=import n'affiche que les pièces importées à la
// commande.
describe("Catalogue — pièces filtrées par mode de vente", () => {
  const piece = (id, saleMode, title) => ({
    _id: id, id, title, category: "FREINAGE", saleMode, price: 40, country: "MA", ville: "Casablanca",
    images: [`https://ik.imagekit.io/vitauto/${id}.jpg`], status: "approved", available: true,
  });

  it("?vente=import ne montre que les pièces importées, bouton présélectionné", async () => {
    try { sessionStorage.setItem("vit_pays_choisi", "MA"); } catch { /* stockage indisponible */ }
    simulerApi({
      routes: {
        // GET /api/parts renvoie un TABLEAU (partController.getParts).
        "/api/parts": [piece("p1", "direct", "Plaquettes en stock"), piece("p2", "import", "Disques importés")],
        "/api/vehicles": { vehicles: [], total: 0, pages: 1 },
      },
    });
    const { container } = renderPage(<Catalogue />, { route: "/catalogue?mode=Pieces&vente=import", path: "/catalogue" });

    expect(await screen.findByText(/Disques importés/, {}, { timeout: 4000 })).toBeTruthy();
    expect(container.textContent).not.toMatch(/Plaquettes en stock/);
    expect(screen.getByRole("button", { name: /Importées à la commande/ }).getAttribute("aria-pressed")).toBe("true");
  });
});
