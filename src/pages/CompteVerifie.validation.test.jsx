import { describe, it, expect } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import { PerformanceSection } from "./PartnerPMSDashboard";
import BandeauValidation from "../components/BandeauValidation/BandeauValidation";

// Plainte du 2026-10-10 : un loueur VALIDÉ (documents complets) voyait encore
// la certification « non commencée », des critères « En attente » et le badge
// VERIFIED verrouillé, et croyait qu'on lui demandait toujours de se faire
// vérifier. Ces écrans suivent désormais la validation calculée par le
// serveur (/api/users/me/validation).

const VALIDE = { validation: { statut: "valide", exiges: [], manquants: [] } };
const A_COMPLETER = { validation: { statut: "a_completer", exiges: [], manquants: [{ code: "registre", libelle: "Registre de commerce", lien: "/partner-certification" }] } };
const ATTENTE = { timeout: 5000 };
const partenaire = utilisateurTest("partenaire", { kycStatus: "VERIFIE", entityType: "entreprise" });

const ouvrir = (element, route, path, validation, routes = {}) => {
  connecter(partenaire);
  // En production, PartnerRoute attend l'utilisateur avant de monter la page ;
  // ici il est posé d'emblée, sans quoi le PMS redirige vers la connexion.
  try { localStorage.setItem("vit-auto-user", JSON.stringify(partenaire)); } catch { /* stockage indisponible */ }
  simulerApi({ user: partenaire, routes: { "/api/users/me/validation": validation, ...routes } });
  renderPage(element, { route, path });
};

describe("Partenaire validé : plus aucune démarche affichée comme due", () => {
  // Un seul espace partenaire (01/01/2027) : la page « Mon Entreprise » de
  // l'ancienne « Ma flotte » (liens seulement) est retirée ; la vérification se
  // lit dans Mon espace › Statistiques, encart du score de confiance.
  const PERF = { "/api/pms/performance": { score: 80, completionRate: 90, conversionRate: 20, quoteRate: 50, cancellationRate: 5, totalOrders: 3, completed: 2, cancelled: 0, leadsTotal: 2, leadsWon: 1, quotesTotal: 1, quotesAccepted: 1 } };

  it("score de confiance : compte vérifié pour un partenaire validé", async () => {
    ouvrir(<PerformanceSection token="jeton-de-test" user={partenaire} />, "/vendor/dashboard?tab=statistiques", "/vendor/dashboard", VALIDE, PERF);
    await waitFor(() => expect(screen.getByText(/Compte vérifié : vos documents sont complets/)).toBeInTheDocument(), ATTENTE);
    expect(screen.queryByRole("link", { name: /Compléter mon dossier/ })).toBeNull();
    // Taux d'annulation réel (5 %), plus « 100 − taux » (relevé du 01/01/2027).
    const carte = screen.getByText(/Taux d'annulation/).parentElement;
    expect(carte.textContent).toMatch(/^5%/);
  });

  it("score de confiance : renvoi au dossier tant que des pièces manquent", async () => {
    ouvrir(<PerformanceSection token="jeton-de-test" user={partenaire} />, "/vendor/dashboard?tab=statistiques", "/vendor/dashboard", A_COMPLETER, PERF);
    const lien = await screen.findByRole("link", { name: /Compléter mon dossier/ }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/vendor/dossier");
    expect(screen.queryByText(/Compte vérifié : vos documents sont complets/)).toBeNull();
  });

  it("bandeau de validation ne plante pas si le backend renvoie un statut incomplet", async () => {
    connecter(partenaire);
    simulerApi({ user: partenaire, routes: { "/api/users/me/validation": { validation: { statut: "a_completer", exiges: [], manquants: undefined } } } });
    renderPage(<BandeauValidation token="t" styles={{}} />, { route: "/vendor/dashboard" });
    expect(screen.queryByText(/Compte à valider|Publication ouverte|Dossier suspendu/i)).toBeNull();
  });
});
