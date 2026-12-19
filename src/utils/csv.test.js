import { describe, it, expect } from "vitest";
import { versCsv, lireCsv } from "./csv";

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

describe("lireCsv", () => {
  it("point-virgule, BOM, guillemets, point-virgule et retour à la ligne dans un champ", () => {
    const t = '﻿entreprise;ville;adresse\r\nAtlas;Marrakech;"Rue 1; lot ""A""\nGuéliz"\r\n\r\nTanger Rent;Tanger;\r\n';
    expect(lireCsv(t)).toEqual([
      { entreprise: "Atlas", ville: "Marrakech", adresse: 'Rue 1; lot "A"\nGuéliz' },
      { entreprise: "Tanger Rent", ville: "Tanger", adresse: "" },
    ]);
  });
  it("virgule détectée sur l'en-tête, noms de colonnes normalisés", () => {
    expect(lireCsv("Entreprise,Fiche Google\nA,https://x")).toEqual([{ entreprise: "A", fiche_google: "https://x" }]);
  });
  it("garde anti-formule de versCsv retirée à la relecture", () => {
    expect(lireCsv("nom;note\n'=HYPERLINK(x);3")).toEqual([{ nom: "=HYPERLINK(x)", note: "3" }]);
  });
  it("fichier vide", () => { expect(lireCsv("")).toEqual([]); });
});
