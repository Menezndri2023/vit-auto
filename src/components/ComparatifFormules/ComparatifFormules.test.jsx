import { describe, it, expect, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import ComparatifFormules from "./ComparatifFormules";

// Comparatif des formules (lot S2, 31/12/2026) : chaque case vient des
// constantes des verrous ; la colonne Fondateur vaut celle du Pro.
const ligne = (nom) => screen.getByRole("rowheader", { name: nom }).closest("tr");
const cases = (tr) => within(tr).getAllByRole("cell");
const inclus = (td) => !!within(td).queryByLabelText("Inclus");

describe("Comparatif des formules", () => {
  beforeEach(() => { localStorage.clear(); simulerApi(); });

  it("Gratuit → Pro → Premium : outils passés au Pro fermés au Gratuit, API au Premium seul", () => {
    renderPage(<ComparatifFormules />);
    const entetes = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(entetes.slice(1, 4).map((x) => x.replace("Recommandé", ""))).toEqual(["Gratuit", "Pro", "Premium"]);
    for (const nom of ["Vitrine à partager : lien court, QR code", "Ma flotte : parc, prospects, devis, showroom", "Fichier clients et confirmation automatique", "Plusieurs entreprises"]) {
      expect(cases(ligne(nom)).map(inclus), nom).toEqual([false, true, true]);
    }
    expect(cases(ligne("Accès API")).map(inclus)).toEqual([false, false, true]);
    expect(cases(ligne("Import de vos annonces par fichier")).map(inclus)).toEqual([true, true, true]);
    expect(cases(ligne("Annonces actives par métier")).map((td) => td.textContent)).toEqual(["5", "100", "Illimitées"]);
    expect(screen.queryByText("Offre Fondateur")).toBeNull();
  });

  it("l'import par fichier est présent pour chaque métier qui publie des annonces, chauffeur compris", () => {
    const { unmount } = renderPage(<ComparatifFormules secteur="loueur" />);
    expect(screen.getByRole("rowheader", { name: "Import de vos annonces par fichier" })).toBeInTheDocument();
    unmount();
    // L'exportateur importe ses annonces export par fichier (même outil que la flotte).
    const exp = renderPage(<ComparatifFormules secteur="exportateur" />);
    expect(screen.getByRole("rowheader", { name: "Import de vos annonces par fichier" })).toBeInTheDocument();
    exp.unmount();
    // Loisirs : import des activités par fichier (lot I2, 31/12) ; chauffeur : profils par fichier (lot I4, 01/01/2027).
    const loisirs = renderPage(<ComparatifFormules secteur="loisirs" />);
    expect(screen.getByRole("rowheader", { name: "Import de vos annonces par fichier" })).toBeInTheDocument();
    loisirs.unmount();
    renderPage(<ComparatifFormules secteur="chauffeur" />);
    expect(screen.getByRole("rowheader", { name: "Import de vos annonces par fichier" })).toBeInTheDocument();
  });

  it("offre ouverte : 4ᵉ colonne Fondateur, identique au Pro", () => {
    renderPage(<ComparatifFormules fondateur={{ mois: 12 }} />);
    expect(screen.getByRole("columnheader", { name: /Offre Fondateur/ })).toHaveTextContent("Pro offert 12 mois");
    const vitrine = cases(ligne("Vitrine à partager : lien court, QR code")).map(inclus);
    expect(vitrine).toEqual([false, true, true, true]);
    expect(cases(ligne("Accès API")).map(inclus)).toEqual([false, false, true, false]);
  });
});
