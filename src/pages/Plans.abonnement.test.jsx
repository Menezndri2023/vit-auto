import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import { _reinitialiserCacheOffre } from "../hooks/useOffrePartenaire";
import Plans from "./Plans";

// Demande d'abonnement aux formules normales (28/12/2026) : client orienté vers
// la page Partenaires, erreur en rouge, renouvellement dans les 30 derniers jours.
const ATTENTE = { timeout: 5000 };
const dans = (jours) => new Date(Date.now() + jours * 864e5).toISOString();

function partenaire(routes) {
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur" });
  connecter(p);
  simulerApi({ user: p, routes });
  renderPage(<Plans />, { route: "/plans", path: "/plans" });
}

describe("Page Tarifs — demande d'abonnement", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("client connecté : les formules payantes renvoient vers « Devenir partenaire »", async () => {
    const c = utilisateurTest("client");
    connecter(c);
    simulerApi({ user: c });
    renderPage(<Plans />, { route: "/plans", path: "/plans" });
    const boutons = await screen.findAllByRole("button", { name: "Devenir partenaire" }, ATTENTE);
    expect(boutons.length).toBe(2);
    expect(screen.queryByRole("button", { name: /Choisir Pro/ })).toBeNull();
  });

  it("erreur du serveur : bandeau d'alerte, pas de bandeau de réussite", async () => {
    partenaire({ "/api/subscriptions/outils": { plan: "free", statut: "plan", outils: {} } });
    // Refus du serveur (400) sur la commande ; le reste passe par le simulateur.
    const simule = globalThis.fetch;
    globalThis.fetch = vi.fn((url, ...rest) => (String(url).includes("/activate-plan")
      ? Promise.resolve({ ok: false, status: 400, json: async () => ({ message: "Code promo invalide." }) })
      : simule(url, ...rest)));
    await screen.findByRole("button", { name: /Votre formule/ }, ATTENTE);
    const pro = screen.getAllByRole("button", { name: /Choisir Pro|Demander l'activation/ }).find((b) => !b.disabled);
    fireEvent.click(pro);
    const alerte = await screen.findByRole("alert", undefined, ATTENTE);
    expect(alerte.textContent).toBe("Code promo invalide.");
    expect(screen.queryByRole("status")).toBeNull();
  });

  // Fenêtre de renouvellement : J-7 (exploitant, 01/01/2027 ; 30 jours avant).
  it("abonné Pro qui expire dans 5 jours : « Renouveler ma formule » et sa date de fin", async () => {
    partenaire({ "/api/subscriptions/outils": { plan: "business", statut: "plan", abonnement: { plan: "business", jusquau: dans(5), essai: false }, outils: {} } });
    const b = await screen.findByRole("button", { name: "Renouveler ma formule" }, ATTENTE);
    expect(b).not.toBeDisabled();
    expect(screen.getByText(/le renouvellement s'ajoute à cette date, sans perdre un jour/)).toBeTruthy();
  });

  it("abonné Pro qui expire dans 10 jours : pas encore de renouvellement", async () => {
    partenaire({ "/api/subscriptions/outils": { plan: "business", statut: "plan", abonnement: { plan: "business", jusquau: dans(10), essai: false }, outils: {} } });
    expect(await screen.findByRole("button", { name: /Votre formule/ }, ATTENTE)).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Renouveler ma formule" })).toBeNull();
  });

  it("Fondateur avec Premium payé : le Premium est sa formule, plus proposé à la commande", async () => {
    partenaire({ "/api/subscriptions/outils": { plan: null, statut: "fondateur", abonnement: { plan: "exportateur", jusquau: dans(200), essai: false }, outils: {} } });
    expect(await screen.findByRole("button", { name: /Votre formule/ }, ATTENTE)).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Choisir Premium/ })).toBeNull();
  });
});
