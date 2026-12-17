// Noms affichés des packs d'accompagnement import (exploitant, 2026-12-16).
// Les codes Silver / Gold / Platinum restent ceux des dossiers et de la grille
// des prix par pays ; Executive, ancien pack sur devis, est fondu dans
// « Clé en main » (les dossiers qui le portent l'affichent sous ce nom).
const CLES = { Silver: "ie.pack.Silver", Gold: "ie.pack.Gold", Platinum: "ie.pack.Platinum", Executive: "ie.pack.Platinum" };
const FR = { Silver: "Essentiel", Gold: "Accompagné", Platinum: "Clé en main", Executive: "Clé en main" };

export function nomPack(code, t) {
  if (!code) return "";
  const cle = CLES[code];
  if (!cle) return code;
  if (typeof t === "function") {
    const v = t(cle);
    if (v && v !== cle) return v;
  }
  return FR[code];
}
