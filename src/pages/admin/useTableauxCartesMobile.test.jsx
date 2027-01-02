import { describe, it, expect } from "vitest";
import { useRef, useState } from "react";
import { render, fireEvent, waitFor } from "@testing-library/react";
import useTableauxCartesMobile, { etiqueterTableau } from "./useTableauxCartesMobile.js";

// Tableaux en cartes sur téléphone (02/01/2027) : chaque cellule reçoit le
// titre de sa colonne ; colonnes fusionnées et titres déjà posés respectés.
const html = (s) => { const d = document.createElement("div"); d.innerHTML = s; return d.querySelector("table"); };

describe("Étiquetage des tableaux", () => {
  it("titre de colonne sur chaque cellule, décalage des colonnes fusionnées, cellule fusionnée sans titre", () => {
    const t = html(`<table><thead><tr><th>Compte</th><th colspan="2">Montants</th><th>Actions</th></tr></thead>
      <tbody><tr><td>Amina</td><td>10</td><td>20</td><td data-label="Garder">x</td></tr><tr><td colspan="4">Détail</td></tr></tbody></table>`);
    expect(etiqueterTableau(t)).toBe(true);
    const c = t.tBodies[0].rows[0].cells;
    expect([...c].map((td) => td.getAttribute("data-label"))).toEqual(["Compte", "Montants", "Montants", "Garder"]);
    expect(t.tBodies[0].rows[1].cells[0].hasAttribute("data-label")).toBe(false);
    expect(t.hasAttribute("data-cartes-mobile")).toBe(true);
  });

  it("tableau sans en-tête : laissé tel quel", () => {
    const t = html("<table><tbody><tr><td>a</td></tr></tbody></table>");
    expect(etiqueterTableau(t)).toBe(false);
    expect(t.hasAttribute("data-cartes-mobile")).toBe(false);
  });

  it("lignes ajoutées après le chargement : étiquetées à leur tour", async () => {
    function Banc() {
      const ref = useRef(null);
      const [lignes, setLignes] = useState([]);
      useTableauxCartesMobile(ref);
      return (
        <div ref={ref}>
          <button onClick={() => setLignes(["Amina", "Bilal"])}>charger</button>
          <table><thead><tr><th>Nom</th></tr></thead><tbody>{lignes.map((l) => <tr key={l}><td>{l}</td></tr>)}</tbody></table>
        </div>
      );
    }
    const { container, getByText } = render(<Banc />);
    fireEvent.click(getByText("charger"));
    await waitFor(() => expect(container.querySelectorAll('td[data-label="Nom"]')).toHaveLength(2));
  });
});
