// Export CSV lisible par Excel en français (2026-12-10, statistiques Direction).
//  · séparateur « ; » (Excel FR lit la virgule comme décimale) ;
//  · BOM UTF-8 : accents corrects à l'ouverture ;
//  · une cellule qui commence par = + - @ est préfixée d'une apostrophe
//    (injection de formule : un nom de partenaire « =HYPERLINK(…) »).
const cellule = (v) => {
  if (v == null) return "";
  // Décimale à la française (Excel FR) : 2,5 et non 2.5.
  if (typeof v === "number") return Number.isFinite(v) ? String(v).replace(".", ",") : "";
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** colonnes : [[clé ou fonction, intitulé], …] */
export function versCsv(lignes, colonnes) {
  const entete = colonnes.map(([, titre]) => cellule(titre)).join(";");
  const corps = (lignes || []).map((l) => colonnes.map(([c]) => cellule(typeof c === "function" ? c(l) : l?.[c])).join(";"));
  return [entete, ...corps].join("\r\n");
}

export function telechargerCsv(nomFichier, contenu) {
  const blob = new Blob(["﻿" + contenu], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomFichier; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
