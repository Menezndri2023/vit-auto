import { describe, it, expect, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import VendorDashboard from "./VendorDashboard";
import { oublierOutils } from "../hooks/useOutils";
import Plans from "./Plans";

// Outils Pro — les avantages d'abonnement réunis dans Mon espace (onglets du
// groupe « Outils Pro » depuis le 01/01/2027, un seul espace partenaire).
//
// Le cas qui compte est le PREMIER : un partenaire sans abonnement. C'est
// l'état de tous les comptes en production aujourd'hui, et l'écran doit y
// afficher un verrou lisible plutôt qu'une page blanche ou une exception —
// chaque onglet interroge une route qui lui répond 403.

describe("Espace Pro — rendu", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); oublierOutils(); });

  const verifier = (nom) => {
    const plantages = erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e));
    expect(plantages, `${nom} a levé une exception :\n${plantages.join("\n---\n")}`).toEqual([]);
    expect(screen.queryByText(/Une erreur s'est produite/i), `${nom} : ErrorBoundary déclenché`).toBeNull();
  };

  it("s'affiche pour un partenaire sans abonnement", async () => {
    connecter(utilisateurTest("partenaire"));
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard?tab=statistiques", path: "/vendor/dashboard" });
    // Les onglets sont présents dès l'ouverture : c'est ce qui donne au
    // non-abonné une raison de s'abonner.
    await screen.findByRole("button", { name: /Statistiques/ }, { timeout: 5000 });
    verifier("Outils Pro");
    const nav = within(document.querySelector("nav"));
    for (const libelle of [/Prospects et devis/, /Vitrine/, /Statistiques/, /Équipe/, /^API/, /Assistance/]) {
      expect(nav.getByRole("button", { name: libelle })).toBeTruthy();
    }
    // Une seule vue des statistiques (01/01/2027) : tendance des prospects et
    // score de confiance sous les statistiques d'annonces.
    expect(await screen.findByText("Vos prospects : pays et évolution", undefined, { timeout: 5000 })).toBeTruthy();
  });

  it("s'affiche pour un partenaire abonné, sans exception", async () => {
    simulerApi({
      user: utilisateurTest("partenaire"),
      routes: {
        "/api/subscriptions/me": { subscription: { plan: "exportateur" }, includedBoosts: { total: 6, utilises: 0, restants: 6 } },
        "/api/subscriptions/insights": { annonces: [], resume: null },
      },
    });
    connecter(utilisateurTest("partenaire"));
    renderPage(<VendorDashboard />, { route: "/vendor/dashboard?tab=equipe", path: "/vendor/dashboard" });
    await screen.findByRole("button", { name: /Équipe/ }, { timeout: 5000 });
    verifier("Outils Pro abonné");
  });

  it("la page Tarifs n'annonce plus de fonctionnalité « bientôt »", () => {
    // Les quatre derniers avantages « en préparation » sont construits. Laisser
    // le pictogramme 🔜 sur la page de vente ferait douter d'un produit livré —
    // et ce test tombera si l'un d'eux repasse en attente sans que la grille
    // soit revue.
    connecter(utilisateurTest("partenaire"));
    const { container } = renderPage(<Plans />, { route: "/plans" });
    verifier("Tarifs");
    expect(container.textContent).not.toMatch(/🔜/);
    expect(container.textContent).toMatch(/Accès API/);
    expect(container.textContent).toMatch(/accès utilisateurs/);
    // Les paliers d'incitation doivent être annoncés, sinon ils n'incitent
    // personne : construits mais invisibles, ils ne valent rien.
    // Import/Export : les demandes des clients sont traitées par VIT AUTO, plus vendues aux partenaires (2026-10-07).
    expect(container.textContent).not.toMatch(/Demandes clients/);
    expect(container.textContent).toMatch(/places en vitrine d'accueil/);
    expect(container.textContent).toMatch(/Bilan mensuel/);
  });
});
