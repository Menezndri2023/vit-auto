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

// Lecture d'un fichier CSV (19/12/2026, import de prospects du CRM) :
// séparateur « ; » (Excel français) ou « , » détecté sur l'en-tête, guillemets
// et retours à la ligne entre guillemets, marque BOM retirée. Rend une liste
// d'objets indexés par les noms de colonnes (en minuscules, espaces → « _ »).
export function lireCsv(texte) {
  const brut = String(texte || "").replace(/^\uFEFF/, "");
  const premiere = brut.split(/\r?\n/, 1)[0] || "";
  const sep = (premiere.match(/;/g) || []).length >= (premiere.match(/,/g) || []).length ? ";" : ",";
  const lignes = [];
  let champ = "", ligne = [], guillemets = false;
  for (let i = 0; i < brut.length; i++) {
    const c = brut[i];
    if (guillemets) {
      if (c === '"' && brut[i + 1] === '"') { champ += '"'; i++; }
      else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && brut[i + 1] === "\n") i++;
      ligne.push(champ); lignes.push(ligne); ligne = []; champ = "";
    } else champ += c;
  }
  if (champ !== "" || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  const nonVides = lignes.filter((l) => l.some((v) => v.trim() !== ""));
  if (!nonVides.length) return [];
  const entetes = nonVides[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  // Une cellule exportée par versCsv « '=… » (garde anti-formule) retrouve sa valeur.
  const valeur = (v) => { const s = (v ?? "").trim(); return /^'[=+\-@]/.test(s) ? s.slice(1) : s; };
  return nonVides.slice(1).map((l) => Object.fromEntries(entetes.map((h, i) => [h, valeur(l[i])])));
}
