import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import { _reinitialiserCacheOffre } from "../../hooks/useOffrePartenaire";
import MaFormule from "./MaFormule";

// 2026-12-12 : un partenaire gratuit déjà vérifié n'avait plus aucun accès à
// l'Offre Partenaire. La carte « Ma formule » le lui donne tant qu'elle est ouverte.
const ATTENTE = { timeout: 5000 };

function afficher(statut, available) {
  simulerApi({ routes: { "/api/partner-onboarding/availability": { available, finInscriptions: "2027-06-30T23:59:59Z" } } });
  renderPage(<MaFormule statut={statut} plan={statut === "abonne" ? "business" : undefined} />, { route: "/vendor/dashboard", path: "/vendor/dashboard" });
}

describe("Carte « Ma formule » — accès à l'Offre Partenaire", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("gratuit, offre ouverte : lien vers le dossier de l'offre", async () => {
    afficher("gratuit", true);
    const lien = await screen.findByRole("link", { name: /Rejoindre l'Offre Partenaire/ }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/partner-onboarding");
    expect(screen.getByRole("link", { name: /Passer à l'Espace Pro/ })).toBeInTheDocument();
  });

  it("gratuit, offre fermée : plus de lien", async () => {
    afficher("gratuit", false);
    await waitFor(() => expect(screen.queryByRole("link", { name: /Rejoindre l'Offre Partenaire/ })).toBeNull(), ATTENTE);
    // Laisse la réponse arriver avant de conclure.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("link", { name: /Rejoindre l'Offre Partenaire/ })).toBeNull();
  });

  it("abonné ou fondateur : jamais proposé", async () => {
    afficher("abonne", true);
    await screen.findByRole("link", { name: /Voir la formule Premium/ }, ATTENTE);
    expect(screen.queryByRole("link", { name: /Rejoindre l'Offre Partenaire/ })).toBeNull();
  });
});

// Grille gratuit dès maintenant (lot 3, 23/12/2026) : un nouveau compte paie
// déjà 15 % ; la carte montre ce qu'il paierait avec l'Espace Pro et quand le
// Pro se rembourse.
describe("Carte « Ma formule » — gratuit qui paie déjà la grille gratuit", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("taux actuels, taux avec l'Espace Pro et seuil de rentabilité, sans grille future", async () => {
    simulerApi({ routes: { "/api/partner-onboarding/availability": { available: true, finInscriptions: "2027-06-30T23:59:59Z" } } });
    renderPage(<MaFormule statut="gratuit" activites={["loueur"]} prixPro={{ montant: 199, devise: "MAD" }}
      commissions={{ actuelle: { location: 0.15, chauffeur: 0.15 }, avecPro: { location: 0.1, chauffeur: 0.1 } }} />, { route: "/profile", path: "/profile" });
    const carte = await waitFor(() => { const c = document.querySelector("[data-ma-formule=gratuit]"); expect(c).not.toBeNull(); return c; }, ATTENTE);
    expect(carte.textContent).toMatch(/Votre commissionLocation\s*15 %/);
    expect(carte.textContent).toMatch(/Avec l'Espace ProLocation\s*10 %/);
    expect(carte.textContent).not.toMatch(/À partir du/);
    expect(carte.textContent).not.toMatch(/Chauffeur/);
    expect(carte.textContent).toMatch(/Le Pro \(199 DH par mois\) se rembourse dès 3\s980 DH de locations par mois/);
  });
});

// Échéance (exploitant, 01/01/2027) : une formule s'arrête à sa date de fin
// sans renouvellement — avertissement et bouton à J-7 (formule payée), à J-30
// (Offre Partenaire Fondateur, relais du Pro).
describe("Carte « Ma formule » — échéance proche", () => {
  beforeEach(() => _reinitialiserCacheOffre());
  const dans = (j) => new Date(Date.now() + j * 864e5).toISOString();
  function carte(statut, finLe) {
    simulerApi({ routes: { "/api/partner-onboarding/availability": { available: false } } });
    renderPage(<MaFormule statut={statut} plan={statut === "abonne" ? "business" : undefined} finLe={finLe} />, { route: "/profile", path: "/profile" });
  }

  it("abonné à 5 jours : avertissement et « Renouveler ma formule » vers /plans", async () => {
    carte("abonne", dans(4.5));
    const lien = await screen.findByRole("link", { name: /Renouveler ma formule/ }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/plans");
    expect(screen.getByRole("status").textContent).toMatch(/dans 5 jours\. Sans renouvellement, elle s'arrête à cette date/);
  });

  it("abonné à 1 jour : singulier", async () => {
    carte("abonne", dans(0.5));
    expect((await screen.findByRole("status", {}, ATTENTE)).textContent).toMatch(/dans 1 jour\./);
  });

  it("abonné à 20 jours : rien", async () => {
    carte("abonne", dans(20));
    await screen.findByRole("link", { name: /Voir la formule Premium/ }, ATTENTE);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("link", { name: /Renouveler/ })).toBeNull();
  });

  it("Fondateur à 20 jours : avertissement et « Commander la formule Pro »", async () => {
    carte("offre", dans(19.5));
    expect(await screen.findByRole("link", { name: /Commander la formule Pro/ }, ATTENTE)).toBeInTheDocument();
    expect(screen.getByRole("status").textContent).toMatch(/prendra le relais à cette date/);
  });

  it("Fondateur à 60 jours : rien", async () => {
    carte("offre", dans(60));
    await screen.findByRole("link", { name: /outils Pro|Outils Pro/i }, ATTENTE);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

// Reconduction automatique (exploitant, 01/01/2027).
describe("Carte « Ma formule » — reconduction automatique", () => {
  beforeEach(() => _reinitialiserCacheOffre());
  const dans = (j) => new Date(Date.now() + j * 864e5).toISOString();
  function carte(props) {
    simulerApi({ routes: { "/api/partner-onboarding/availability": { available: false } } });
    renderPage(<MaFormule statut="abonne" plan="business" {...props} />, { route: "/profile", path: "/profile" });
  }

  it("active, à 5 jours : « se renouvelle », ni avertissement de fin ni « Renouveler »", async () => {
    const changer = vi.fn();
    carte({ finLe: dans(4.5), renouvellementAuto: true, onRenouvellement: changer });
    const b = await screen.findByRole("button", { name: "Arrêter le renouvellement" }, ATTENTE);
    expect(document.querySelector("[data-renouvellement]").textContent).toMatch(/Renouvellement automatique le/);
    expect(document.querySelector("[data-echeance]")).toBeNull();
    expect(screen.queryByRole("link", { name: /Renouveler ma formule/ })).toBeNull();
    fireEvent.click(b);
    expect(changer).toHaveBeenCalledWith(false);
  });

  it("arrêtée, à 5 jours : avertissement de fin, « Renouveler » et « Réactiver »", async () => {
    const changer = vi.fn();
    carte({ finLe: dans(4.5), renouvellementAuto: false, onRenouvellement: changer });
    fireEvent.click(await screen.findByRole("button", { name: "Réactiver le renouvellement" }, ATTENTE));
    expect(changer).toHaveBeenCalledWith(true);
    expect(document.querySelector("[data-renouvellement]").textContent).toMatch(/s'arrêtera le/);
    expect(screen.getByRole("link", { name: /Renouveler ma formule/ })).toBeInTheDocument();
  });
});
