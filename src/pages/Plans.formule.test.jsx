import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import { _reinitialiserCacheOffre } from "../hooks/useOffrePartenaire";
import Plans from "./Plans";

// 2026-12-12 : la carte Gratuit affichait « Plan actuel » à tout le monde,
// visiteur compris. Le bouton suit désormais la formule réelle du compte.
const ATTENTE = { timeout: 5000 };

function bouton(nom) {
  return screen.findByRole("button", { name: nom }, ATTENTE);
}

function partenaire(outils) {
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", partnerActivity: "loueur" });
  connecter(p);
  const api = simulerApi({ user: p, routes: { "/api/subscriptions/outils": outils } });
  renderPage(<Plans />, { route: "/plans", path: "/plans" });
  return api;
}

describe("Page Tarifs — bouton selon la formule", () => {
  beforeEach(() => _reinitialiserCacheOffre());

  it("visiteur : « Commencer gratuitement », aucune formule marquée", async () => {
    simulerApi();
    renderPage(<Plans />, { route: "/plans", path: "/plans" });
    const b = await bouton(/Commencer gratuitement/);
    expect(b).not.toBeDisabled();
    expect(screen.queryByText("Plan actuel")).toBeNull();
    expect(screen.queryByText("Votre formule")).toBeNull();
  });

  it("partenaire gratuit : « Votre formule » sur la carte Gratuit, le Pro reste proposé", async () => {
    partenaire({ plan: "free", statut: "plan", outils: {} });
    expect(await bouton(/Votre formule/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Commencer gratuitement/ })).toBeNull();
    // Pro et Premium restent cliquables (« Choisir … » ou « Demander l'activation »).
    expect(screen.getAllByRole("button", { name: /Choisir Pro|Demander l'activation/ }).some((b) => !b.disabled)).toBe(true);
  });

  it("abonné Pro : Gratuit inclus, Pro = sa formule, Premium proposé", async () => {
    partenaire({ plan: "business", statut: "plan", outils: {} });
    expect(await bouton(/Votre formule/)).toBeDisabled();
    expect(screen.getByRole("button", { name: /Inclus dans votre formule/ })).toBeDisabled();
  });

  it("Offre Partenaire en cours : le Pro est marqué « offert »", async () => {
    partenaire({ plan: null, statut: "fondateur", outils: {} });
    expect(await bouton(/Offert par votre Offre Partenaire/)).toBeDisabled();
  });

  it("client connecté : jamais d'appel aux routes d'abonnement", async () => {
    const c = utilisateurTest("client");
    connecter(c);
    const api = simulerApi({ user: c });
    renderPage(<Plans />, { route: "/plans", path: "/plans" });
    await bouton(/Commencer gratuitement/);
    await waitFor(() => expect(api.appels.some((u) => u.includes("/api/auth/me"))).toBe(true), ATTENTE);
    expect(api.appels.some((u) => u.includes("/api/subscriptions/"))).toBe(false);
  });
});
