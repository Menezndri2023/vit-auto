import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import DossierPartenaire from "./DossierPartenaire.jsx";

vi.mock("../../../context/CurrencyContext", () => ({
  useCurrency: () => ({ formatLiteral: (m, d) => `${m} ${d}` }),
}));

// Dossier partenaire unique (13/12/2026) — cas réel du chauffeur dont les
// pièces étaient éparpillées entre l'Offre et sa fiche chauffeur.
const dossier = {
  profil: {
    nom: "Isaac Test", email: "isaac@vitauto-fixtures.fr", telephone: "+212600000000", pays: "MA", ville: null,
    actif: true, inscritLe: "2026-12-10T10:00:00Z", contactConfirme: true, entiteLibelle: "Particulier",
    metiers: [{ code: "chauffeur", libelle: "Chauffeur" }], formule: { code: "free", libelle: "Gratuit" },
    offrePartenaire: false, entreprises: [],
  },
  validation: {
    statut: "a_completer", statutLibelle: "À compléter",
    piecesExigees: [{ code: "contact", libelle: "Contact", fournie: true }, { code: "cv", libelle: "CV", fournie: false }],
    manquantes: [{ code: "cv", libelle: "CV" }],
  },
  etapes: [
    { code: "identite", libelle: "Vérification d'identité", onglet: "kyc", etat: "non_requis", detail: "Non exigée pour ce profil" },
    { code: "chauffeur_1", libelle: "Profil chauffeur — Isaac Test", onglet: "chauffeurs", etat: "a_traiter", detail: "En attente de la décision d'un administrateur" },
    { code: "offre_1", libelle: "Offre Partenaire (VA-FP-1)", onglet: "founding_partners", etat: "en_cours", detail: "Lettre d'intention envoyée", onboardingId: "o1", renvoyable: true },
  ],
  pieces: [
    { source: "offre", sourceLibelle: "Dossier de l'Offre Partenaire", onglet: "founding_partners", libelle: "Pièce du particulier — passeport", visible: true, url: "https://cdn.example.test/passeport.jpg", format: "image" },
    { source: "chauffeur", sourceLibelle: "Fiche chauffeur", onglet: "chauffeurs", libelle: "Permis de conduire — recto", visible: true, url: "https://cdn.example.test/permis.pdf", format: "pdf" },
    { source: "kyc", sourceLibelle: "Vérification d'identité", onglet: "kyc", libelle: "Selfie de vérification", visible: false, raison: "Pièce réservée aux postes qui traitent cette source." },
  ],
  annonces: [{ type: "chauffeurs", libelle: "Profils chauffeur", onglet: "chauffeurs", total: 1, parStatut: { pending: 1 } }],
  activite: {
    reservations: { total: 0, aTraiter: 0, enCours: 0, terminees: 0, annulees: 0, contestees: 0 },
    transactionsImportExport: 0, litigesOuverts: 1,
    facturesImpayees: [{ devise: "MAD", nombre: 1, reste: 200 }, { devise: "EUR", nombre: 1, reste: 20 }],
  },
};

const ouvrir = (props = {}) => {
  const p = { onFermer: vi.fn(), onAller: vi.fn(), onRenvoyerOffre: vi.fn(), ...props };
  render(<DossierPartenaire cible={{ _id: "u1", firstName: "Isaac" }} dossier={dossier} chargement={false} {...p} />);
  return p;
};

describe("Dossier partenaire (admin)", () => {
  it("affiche les pièces de toutes les sources, masque celles hors du poste, liste ce qui manque", () => {
    ouvrir();
    const pieces = screen.getByTestId("dossier-pieces");
    expect(within(pieces).getByRole("img", { name: "Pièce du particulier — passeport" }).getAttribute("src")).toBe("https://cdn.example.test/passeport.jpg");
    expect(within(pieces).getByText("Ouvrir le PDF").closest("a").getAttribute("href")).toBe("https://cdn.example.test/permis.pdf");
    expect(within(pieces).getByText("Pièce réservée aux postes qui traitent cette source.", { selector: "div" })).toBeTruthy();
    expect(within(pieces).queryAllByRole("img")).toHaveLength(1);
    expect(screen.getByTestId("dossier-manquantes").textContent).toBe("Pièces exigées encore absentes : CV.");
    expect(screen.getByTestId("dossier-impayes").textContent).toContain("200 MAD · 20 EUR");
  });

  it("« Traiter » ferme le dossier et ouvre l'onglet qui décide ; rien à traiter pour une pièce non exigée", () => {
    const p = ouvrir();
    const etapes = screen.getByTestId("dossier-etapes");
    const ligneIdentite = within(etapes).getByText("Vérification d'identité").closest("div").parentElement;
    expect(within(ligneIdentite).queryByRole("button")).toBeNull();
    fireEvent.click(within(etapes).getByRole("button", { name: /Traiter/ }));
    expect(p.onFermer).toHaveBeenCalled();
    expect(p.onAller).toHaveBeenCalledWith("chauffeurs");
  });

  it("renvoi du lien de signature de l'Offre et fermeture par Échap", () => {
    const p = ouvrir();
    fireEvent.click(screen.getByRole("button", { name: /Renvoyer le lien de signature/ }));
    expect(p.onRenvoyerOffre).toHaveBeenCalledWith("o1");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(p.onFermer).toHaveBeenCalled();
  });

  it("chargement puis échec : messages clairs", () => {
    const { rerender } = render(<DossierPartenaire cible={{ _id: "u1" }} dossier={null} chargement onFermer={() => {}} onAller={() => {}} />);
    expect(screen.getByText("Chargement du dossier…")).toBeTruthy();
    rerender(<DossierPartenaire cible={{ _id: "u1" }} dossier={null} chargement={false} onFermer={() => {}} onAller={() => {}} />);
    expect(screen.getByText(/n'a pas pu être chargé/)).toBeTruthy();
  });
});
