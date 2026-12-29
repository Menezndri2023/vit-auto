import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderPage } from "../../../test/renderPage";
import PmsPartnersSection from "./PmsPartnersSection.jsx";
import VueEnsembleSection from "./VueEnsembleSection.jsx";

// Audit de l'administration du 29/12/2026 : l'onglet Vitrines n'affichait
// que les showrooms de l'espace pro (0 en production) — « je ne vois aucune
// vitrine alors que j'ai des partenaires ». Il liste désormais la page
// publique de chaque partenaire réel et ce qu'un visiteur y trouve.
const VITRINES = [
  { _id: "p1", prenom: "Karim", nom: "Atlas", email: "karim@atlas.ma", telephone: "+212600000001", entreprise: "Atlas Location", metier: "loueur", pays: "MA",
    isFounder: true, validationPartenaire: { statut: "valide" }, isActive: true, statut: "active", manquants: [],
    offres: { vehicules: 12, chauffeurs: 0, activites: 1, pieces: 0, annoncesExport: 0, total: 13 }, demandesRecues: 4,
    formule: { code: "business", libelle: "Pro", origine: "fondateur", jusqua: "2027-12-20T12:00:00.000Z" },
    derniereConnexion: "2026-12-28T10:00:00.000Z", adresse: "/p/atlas-location", adresseCourte: true, showroom: null },
  { _id: "p2", prenom: "Sara", nom: "Bennani", email: "sara@exemple.ma", telephone: "", entreprise: null, metier: "loisirs", pays: "MA",
    isFounder: false, validationPartenaire: { statut: "a_completer" }, isActive: true, statut: "inscrit",
    manquants: [{ code: "verifie", libelle: "Documents vérifiés" }, { code: "offresExploitables", libelle: "Au moins une offre" }],
    offres: { vehicules: 0, chauffeurs: 0, activites: 0, pieces: 0, annoncesExport: 0, total: 0 }, demandesRecues: 0,
    formule: { code: "free", libelle: "Gratuit", origine: "gratuit", jusqua: null },
    derniereConnexion: null, adresse: "/partner/p2", adresseCourte: false, showroom: null },
];
const RESUME = { partenaires: 2, avecOffresEnLigne: 1, sansOffre: 1, offresEnLigne: 13, adressesCourtes: 1, showrooms: 0, parFormule: { gratuit: 1, fondateur: 1 } };
const props = (sur = {}) => ({
  adminToggleShowroom: vi.fn(), loadPMSAdmin: vi.fn(), openTrustOverview: vi.fn(), pmsFilter: "all", pmsLoading: false,
  pmsShowrooms: [], pmsStats: { totalShowrooms: 0, publishedShowrooms: 0, totalLeads: 0, wonLeads: 0, totalQuotes: 0, acceptedQuotes: 0 },
  setPmsFilter: vi.fn(), vitrines: VITRINES, vitrinesResume: RESUME, vitrinesErreur: null, ...sur,
});

describe("Onglet Vitrines partenaires", () => {
  it("liste chaque partenaire réel, ses offres en ligne et le lien de sa page publique", () => {
    renderPage(<PmsPartnersSection {...props()} />);
    const table = screen.getByTestId("table-vitrines");
    const lignes = within(table).getAllByRole("row");
    expect(lignes).toHaveLength(3);
    expect(within(lignes[1]).getByText("Atlas Location")).toBeTruthy();
    expect(within(lignes[1]).getByText("12 véhicules · 1 loisir")).toBeTruthy();
    expect(within(lignes[1]).getByText("Fondateur")).toBeTruthy();
    expect(within(lignes[1]).getByRole("link", { name: /Ouvrir la vitrine/ }).getAttribute("href")).toBe("/p/atlas-location");
    expect(within(lignes[2]).getByText("Vitrine vide")).toBeTruthy();
    expect(within(lignes[2]).getByText("2 critères manquants")).toBeTruthy();
    expect(within(lignes[2]).getByRole("link", { name: /Ouvrir la vitrine/ }).getAttribute("href")).toBe("/partner/p2");
    expect(screen.queryByText("Aucun showroom partenaire pour le moment.")).toBeNull();
  });

  it("formule en vigueur de chaque partenaire et répartition (29/12/2026)", () => {
    renderPage(<PmsPartnersSection {...props()} />);
    const lignes = within(screen.getByTestId("table-vitrines")).getAllByRole("row");
    expect(within(lignes[1]).getByText("Offre Fondateur")).toBeTruthy();
    expect(within(lignes[1]).getByText("Pro offert jusqu'au 20/12/2027")).toBeTruthy();
    expect(within(lignes[2]).getByText("Sans abonnement")).toBeTruthy();
    expect(screen.getByTestId("repartition-formules").textContent).toBe("Formules en vigueur : 1 Gratuit · 1 Offre Fondateur (Pro offert)");
    fireEvent.click(screen.getByRole("button", { name: "Offre Fondateur" }));
    expect(screen.queryByText("Sara Bennani")).toBeNull();
  });

  it("filtre « Vitrine vide » et recherche ; le dossier s'ouvre depuis la ligne", () => {
    const p = props();
    renderPage(<PmsPartnersSection {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Vitrine vide" }));
    expect(screen.queryByText("Atlas Location")).toBeNull();
    expect(screen.getByText("Sara Bennani")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Toutes (2)" }));
    fireEvent.change(screen.getByLabelText("Rechercher un partenaire"), { target: { value: "atlas" } });
    expect(screen.queryByText("Sara Bennani")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le dossier partenaire" }));
    expect(p.openTrustOverview).toHaveBeenCalledWith(expect.objectContaining({ _id: "p1", firstName: "Karim" }));
  });

  it("une erreur de chargement se dit, elle ne ressemble pas à « aucun partenaire »", () => {
    renderPage(<PmsPartnersSection {...props({ vitrines: [], vitrinesResume: null, vitrinesErreur: "Accès refusé" })} />);
    expect(screen.getByRole("alert").textContent).toMatch(/Vitrines indisponibles : Accès refusé/);
  });
});

describe("Vue d'ensemble : chiffres réels", () => {
  it("annonce les comptes de test et le compte de démonstration exclus", () => {
    const stats = {
      users: { total: 31, clients: 9, partenaires: 21, admins: 1, blocked: 0, newThisMonth: 3 },
      vehicles: { approved: 406, pending: 28, rejected: 0, total: 434 }, drivers: { total: 0 },
      bookings: { total: 2, completed: 1, cancelled: 0, newThisMonth: 2, byType: [] },
      revenue: { parDevise: [], byMonth: [] }, exclus: { comptesTest: 12, annoncesDemo: 55 },
    };
    renderPage(<VueEnsembleSection canSeeTab={() => true} stats={stats} ieRequests={[]} ieRequestsTotal={0} maxRev={1} revByMonth={[]} setActiveTab={vi.fn()}
      disputedBk={0} pendingActivities={0} pendingDrivers={0} pendingIe={0} pendingImp={0} pendingInv={0} pendingKyc={0} pendingReports={0} pendingSub={0} pendingSvcReq={0} pendingValidationTotal={0} />);
    expect(screen.getByText("Véhicules publiés")).toBeTruthy();
    expect(screen.getByTestId("exclus-vue-ensemble").textContent)
      .toBe("Chiffres réels : hors 12 comptes de test et hors compte de démonstration (55 véhicules de démonstration).");
  });
});
