import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import DossierPartenaire from "./DossierPartenaire.jsx";
import ComptesSection from "./ComptesSection";
import { correspondFormule } from "./filtreComptes.js";

vi.mock("../../../context/CurrencyContext", () => ({ useCurrency: () => ({ formatLiteral: (m, d) => `${m} ${d}` }) }));

// Fiche du compte (02/01/2027) : distinguer chaque compte — type, entités,
// métiers, formule — et tout savoir d'un compte.
const profil = (extra = {}) => ({
  nom: "Amina B.", email: "amina@exemple.ma", telephone: null, pays: "MA", ville: "Casablanca", role: "partenaire",
  actif: true, inscritLe: "2026-12-10T10:00:00Z", contactConfirme: true, entiteLibelle: "Entreprise",
  metiers: [{ code: "location", libelle: "Location" }], formule: { code: "business", libelle: "Pro" },
  offrePartenaire: true, entreprises: [{ id: "b1", nom: "Casa Loc", ville: "Casablanca", parDefaut: true }], ...extra,
});
const fiche = (extra = {}) => ({
  type: { code: "partenaire", libelle: "Partenaire", detail: "Société" }, compteTest: false, compteDemo: false,
  securite: { derniereConnexion: "2027-01-01T09:00:00Z", connexionPar: "Google", emailVerifie: true, telephoneVerifie: false, doubleAuthentification: false, parrain: null },
  formule: {
    code: "business", libelle: "Pro",
    abonnement: { code: "business", libelle: "Pro", debut: "2026-12-01T00:00:00Z", fin: "2027-06-01T00:00:00Z", essai: false, renouvellementAuto: true, dureeMois: 6 },
    suspendueImpaye: null, fondateur: { actif: true, fin: "2027-06-30T00:00:00Z", inscrit: true },
    misesEnAvant: { enCours: [{ palier: "une_7", libelle: "« À la une » 7 jours", cible: "vehicule", fin: "2027-01-08T00:00:00Z" }], creditsPack: 2, total: 3 },
  },
  finances: { soldes: [{ devise: "MAD", solde: 250, facture: 900, regle: 650 }], aFacturer: [{ devise: "MAD", montant: 49 }], enVerification: [] },
  client: { reservations: 0, enCours: 0, terminees: 0, annulees: 0, derniereReservation: null, depenses: [], pointsFidelite: 0, dossiersImport: 0 },
  ...extra,
});
const dossier = (p = profil(), f = fiche()) => ({
  profil: p, fiche: f,
  validation: { statut: "valide", statutLibelle: "Validé", piecesExigees: [], manquantes: [] },
  etapes: [], pieces: [], annonces: [],
  activite: { reservations: { total: 2, aTraiter: 0, enCours: 1, terminees: 1, annulees: 0, contestees: 0 }, transactionsImportExport: 0, litigesOuverts: 0, facturesImpayees: [] },
});
const ouvrir = (d) => { const onAller = vi.fn(); render(<DossierPartenaire cible={{ _id: "u1" }} dossier={d} chargement={false} onFermer={() => {}} onAller={onAller} />); return onAller; };

describe("Fiche du compte", () => {
  it("partenaire : type, formule, Fondateur, sécurité, mises en avant, finances", () => {
    const onAller = ouvrir(dossier());
    expect(screen.getByRole("heading", { name: /Fiche du compte — Amina B\./ })).toBeInTheDocument();
    expect(screen.getByTestId("fiche-type").textContent).toMatch(/Partenaire · Société.*Pro.*Offre Fondateur/);
    expect(screen.getByTestId("fiche-securite").textContent).toMatch(/Se connecte avecGoogle/);
    const formule = screen.getByTestId("fiche-formule").textContent;
    expect(formule).toMatch(/Pro · 6 mois/);
    expect(formule).toMatch(/Renouvellement automatiqueOui/);
    expect(formule).toMatch(/En cours jusqu'au/);
    expect(formule).toMatch(/« À la une » 7 jours/);
    expect(formule).toMatch(/Crédits « À la une » \(pack\)2/);
    const fin = screen.getByTestId("fiche-finances").textContent;
    expect(fin).toMatch(/Doit 250 MAD/);
    expect(fin).toMatch(/Sur la prochaine facture : 49 MAD/);
    fireEvent.click(screen.getByTestId("fiche-finances").querySelector("button"));
    expect(onAller).toHaveBeenCalledWith("tableau_finance");
    expect(screen.getByText(/Casa Loc — Casablanca \(principale\)/)).toBeInTheDocument();
    // Pas de section « commandes de client » sans commande.
    expect(screen.queryByTestId("fiche-client")).toBeNull();
    expect(screen.getByTestId("dossier-activite")).toBeInTheDocument();
  });

  it("client : ses commandes, sans les sections de partenaire ; finances absentes hors poste Finance", () => {
    ouvrir(dossier(profil({ role: "client", nom: "Karim" }), fiche({
      type: { code: "client", libelle: "Client", detail: null }, formule: null, finances: null,
      client: { reservations: 3, enCours: 1, terminees: 2, annulees: 0, derniereReservation: "2026-12-20T10:00:00Z", depenses: [{ devise: "MAD", montant: 1800, commandes: 2 }], pointsFidelite: 40, dossiersImport: 1 },
    })));
    expect(screen.getByTestId("fiche-type").textContent).toMatch(/^Client/);
    expect(screen.getByTestId("fiche-client").textContent).toMatch(/Réservations faites3/);
    expect(screen.getByTestId("fiche-client").textContent).toMatch(/1800 MAD/);
    expect(screen.queryByTestId("fiche-formule")).toBeNull();
    expect(screen.queryByTestId("fiche-finances")).toBeNull();
    expect(screen.queryByTestId("dossier-activite")).toBeNull();
    expect(screen.queryByTestId("dossier-etapes")).toBeNull();
  });
});

describe("Liste des comptes : pastilles et filtre par formule", () => {
  const comptes = [
    { _id: "a", firstName: "Amina", lastName: "B.", email: "a@ex.ma", role: "partenaire", isActive: true, createdAt: "2026-12-01T00:00:00Z",
      resume: { type: { detail: "Société" }, formule: { code: "business", libelle: "Pro", fondateur: true, essai: false, suspendueImpaye: false }, entreprises: 2, metiers: ["Location"], compteTest: false } },
    { _id: "b", firstName: "Bilal", lastName: "C.", email: "b@ex.ma", role: "partenaire", isActive: true, createdAt: "2026-12-01T00:00:00Z",
      resume: { type: { detail: "Indépendant" }, formule: { code: "free", libelle: "Gratuit", fondateur: false, suspendueImpaye: false }, entreprises: 0, metiers: ["Chauffeur"], compteTest: false } },
    { _id: "c", firstName: "Chama", lastName: "D.", email: "c@example.com", role: "client", isActive: true, createdAt: "2026-12-01T00:00:00Z",
      resume: { type: { detail: null }, formule: null, entreprises: 0, metiers: [], compteTest: true } },
  ];
  const rendre = (openTrustOverview = vi.fn()) => {
    render(<ComptesSection COUNTRIES_CONFIG={[]} changeRole={() => {}} deleteUser={() => {}} filteredUsers={comptes}
      loadMoreUsers={() => {}} openLoyalty={() => {}} openTrustOverview={openTrustOverview} paginate={(l) => l}
      setConfirm={() => {}} setUserCountry={() => {}} setUserPage={() => {}} setUserRole={() => {}} setUserSearch={() => {}}
      setVitrineModal={() => {}} toggleBlock={() => {}} totalPages={() => 1} updatePhone={() => {}} user={{ id: "moi" }}
      userCountry="all" userCountryOptions={[]} userPage={1} userRole="all" userSearch="" users={comptes} usersTotal={3} />);
    return openTrustOverview;
  };

  it("chaque compte porte type, formule, Fondateur, entreprises, test ; fiche ouverte depuis le nom ou le bouton", () => {
    const ouvrirFiche = rendre();
    const pastilles = [...document.querySelectorAll("[data-pastilles-compte]")].map((e) => e.textContent);
    expect(pastilles[0]).toMatch(/Société.*Pro.*Fondateur.*2 entreprises/);
    expect(pastilles[1]).toMatch(/Indépendant.*Gratuit/);
    expect(pastilles[2]).toMatch(/Compte de test/);
    fireEvent.click(screen.getAllByTitle("Ouvrir la fiche du compte")[0]);
    expect(ouvrirFiche).toHaveBeenLastCalledWith(comptes[0]);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir la fiche de Chama D." }));
    expect(ouvrirFiche).toHaveBeenLastCalledWith(comptes[2]);
  });

  it("filtre par formule", () => {
    rendre();
    fireEvent.change(screen.getByLabelText("Filtrer par formule"), { target: { value: "fondateur" } });
    expect(screen.getByText("1 résultat")).toBeInTheDocument();
    expect(correspondFormule(comptes[0], "pro")).toBe(true);
    expect(correspondFormule(comptes[1], "free")).toBe(true);
    expect(correspondFormule(comptes[2], "free")).toBe(false);
  });
});
