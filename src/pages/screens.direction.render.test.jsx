import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import { DirectionSection } from "./admin/sections/DirectionSection.jsx";
import BandeauActivation from "../components/BandeauActivation/BandeauActivation";

// Tableau de bord de direction et activation (2026-10-28) : une donnée non
// mesurée s'affiche « indisponible », et les cinq notions économiques restent
// séparées.

const DIRECTION = {
  periode: {}, partenaires: { inscrits: 12, verifies: 7, actives: 4, suspendus: 1, delaiMoyenReponseMin: null },
  offresDisponibles: { location: 30, vente: 5, chauffeurs: 2, activites: 11, pieces: 0, trade: 3, total: 51 },
  demandes: { reservations: 0, parType: {}, demandesEssai: 0, demandesEssaiQualifiees: 0, transactionsTrade: 0, logistiqueSoumises: 0, logistiqueQualifiees: 0 },
  delaisReponseMin: { reservations: null, demandesEssai: null, logistiquePremiereReponseH: null },
  conversions: { reservationVersFinalisee: null, demandeEssaiVersVente: null, tradeVersFinalisee: null, logistiqueVersConclue: null },
  transactionsFinalisees: {}, volumeAffaires: { reservations: { USD: 300 }, ventes: {}, trade: {}, logistiqueDeclaree: {} },
  commissionsCalculees: { USD: 50 }, commissionsEncaissees: { USD: 20 }, commissionsParStatut: { confirmed: 1, paid: 1 }, revenuLogistique: 0,
  coutsExploitation: null, coutAcquisition: null, resultatEstime: null, nonMesure: ["Coûts d'exploitation : aucune dépense enregistrée."],
  annulations: { reservations: 0, trade: 0, logistique: 0, litigesLogistique: 0 }, remboursements: { nombre: 0, montants: {} }, activiteParMois: [],
};

describe("Direction et activation", () => {
  it("le tableau de bord sépare volume, commissions calculées et encaissées, et dit « indisponible »", async () => {
    simulerApi({ routes: { "/api/analytics/direction": { direction: DIRECTION }, "/api/analytics/activation": { partenaires: [] } } });
    const { container } = renderPage(<DirectionSection headers={{ Authorization: "Bearer x" }} />, { route: "/admin" });
    expect(await screen.findByText(/Économie — cinq notions séparées/)).toBeTruthy();
    expect(container.textContent).toMatch(/1\. Volume d'affaires.*300 USD/);
    expect(container.textContent).toMatch(/2\. Revenu brut de commission.*50 USD/);
    expect(container.textContent).toMatch(/3\. Commissions effectivement encaissées.*20 USD/);
    expect(container.textContent).toMatch(/5\. Résultat économique estiméindisponible/);
    expect(screen.getAllByText("indisponible").length).toBeGreaterThan(3);
  });

  it("suivi commercial : loueurs actifs, complétude et villes (audit du 2026-12-06)", async () => {
    const commercial = {
      partenaires: { reels: 25, actifs7j: 1, actifs30j: 3 },
      annoncesLocation: { total: 338, avecCaution: 8, sansCaution: 330, reservationInstantanee: 0, partCompletePct: 2.4 },
      demandes: { reservations7j: 0, reservations30j: 0, demandesEssai30j: 0 },
      parVille: [{ ville: "Marrakech", pays: "MA", annonces: 106, disponibles: 100, avecCaution: 0, reservationInstantanee: 0, loueurs: 1, loueursActifs7j: 0, demandes7j: 0, demandes30j: 0 }],
      semaines: [{ semaine: "2026-11-30", inscriptionsClients: 1, inscriptionsPartenaires: 1, reservations: 0, avis: 0 }],
    };
    simulerApi({ routes: { "/api/analytics/direction": { direction: DIRECTION, commercial }, "/api/analytics/activation": { partenaires: [] } } });
    const { container } = renderPage(<DirectionSection headers={{ Authorization: "Bearer x" }} />, { route: "/admin" });
    expect(await screen.findByText(/Suivi commercial — location/)).toBeTruthy();
    expect(container.textContent).toMatch(/… avec caution8 \(2\.4 %\)/);
    expect(container.textContent).toMatch(/Marrakech \(MA\)106100/);
  });

  it("usage des espaces partenaire : rubriques ouvertes et rubriques à 0 (étape 5, 2026-12-09)", async () => {
    const usage = { jours: 90, depuis: "2026-09-11", premiereMesure: "2026-12-09", espaces: [
      { espace: "mon-espace", partenaires: 2, rubriques: [{ rubrique: "commandes", ouvertures: 5, partenaires: 2 }] },
      { espace: "outils-avances", partenaires: 0, rubriques: [{ rubrique: "leads", ouvertures: 0, partenaires: 0 }] },
    ] };
    simulerApi({ routes: { "/api/analytics/direction": { direction: DIRECTION }, "/api/analytics/activation": { partenaires: [] }, "/api/analytics/espaces-partenaire": usage } });
    const { container } = renderPage(<DirectionSection headers={{ Authorization: "Bearer x" }} />, { route: "/admin" });
    expect(await screen.findByText(/Usage des espaces partenaire \(90 derniers jours\)/)).toBeTruthy();
    expect(container.textContent).toMatch(/Mon espace2 partenairesCommandes 5 \(2\)/);
    expect(container.textContent).toMatch(/Outils avancés0 partenaireLeads 0 \(0\)/);
  });

  it("le partenaire vérifié voit ce qui lui manque pour être activé", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    simulerApi({ user: p, routes: { "/api/users/me/activation": { activation: {
      statut: "verifie", offres: { total: 0 }, premieresDemandes: {},
      manquants: [{ code: "offresExploitables", libelle: "Au moins une offre approuvée, disponible et chiffrée" }],
    } } } });
    renderPage(<BandeauActivation token="t" styles={{}} />, { route: "/vendor/dashboard" });
    expect(await screen.findByText(/Presque activé/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /au moins une offre approuvée/ }).getAttribute("href")).toBe("/vendor/publish");
  });

  it("un compte activé reste affiché même si le backend renvoie des champs absents", async () => {
    const p = utilisateurTest("partenaire");
    connecter(p);
    simulerApi({ user: p, routes: { "/api/users/me/activation": { activation: {
      statut: "active",
      premieresDemandes: {},
      manquants: undefined,
    } } } });
    renderPage(<BandeauActivation token="t" styles={{}} />, { route: "/vendor/dashboard" });
    expect(await screen.findByText(/Compte activé/)).toBeTruthy();
    expect(screen.getByText(/0 offre en ligne · 0 demande reçue, 0 traitée/i)).toBeTruthy();
  });

  it("un compte non partenaire (admin sur le tableau de bord) n'interroge pas l'activation", async () => {
    const a = utilisateurTest("admin");
    connecter(a);
    simulerApi({ user: a });
    const espion = vi.spyOn(globalThis, "fetch");
    renderPage(<BandeauActivation token="t" styles={{}} partenaire={false} />, { route: "/vendor/dashboard" });
    await new Promise((r) => setTimeout(r, 20));
    expect(espion.mock.calls.some(([u]) => String(u).includes("/me/activation"))).toBe(false);
    espion.mockRestore();
  });
});
