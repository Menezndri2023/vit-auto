import { describe, it, expect } from "vitest";
import { versCsv } from "./csv";

describe("versCsv", () => {
  it("séparateur ; , guillemets échappés, formule neutralisée, vide pour null", () => {
    const csv = versCsv([{ a: "Rent; Car", b: 'dit "ok"', c: "=HYPERLINK(1)", d: null }, { a: "x", b: 2.5, c: -3, d: 0 }],
      [["a", "Nom"], ["b", "Texte"], ["c", "Valeur"], [(l) => l.d, "D"]]);
    expect(csv.split("\r\n")).toEqual([
      "Nom;Texte;Valeur;D",
      '"Rent; Car";"dit ""ok""";\'=HYPERLINK(1);',
      "x;2,5;-3;0",
    ]);
  });
});
