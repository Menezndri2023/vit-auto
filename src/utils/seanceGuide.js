// Lien de séance du guide (lot Loisirs, 24/12/2026).
//
// Le guide ouvre son lien de séance une fois sur son téléphone ; quand il
// scanne ensuite un billet avec l'appareil photo, le téléphone ouvre
// /billet/:jeton, une autre page. Le jeton de séance est donc gardé ici pour
// que cette page sache, sans compte, au nom de quelle séance valider.
// Il expire avec le lien (le lendemain de la fin de la séance).
const CLE = "vitauto:seance-guide";
const UN_JOUR = 24 * 3600 * 1000;

export function memoriserSeance(jeton, dateFin) {
  try {
    const fin = dateFin ? new Date(dateFin).getTime() : Date.now();
    localStorage.setItem(CLE, JSON.stringify({ jeton, jusqua: fin + UN_JOUR }));
  } catch { /* stockage indisponible (navigation privée) : le scan demandera la connexion */ }
}

export function seanceMemorisee() {
  try {
    const v = JSON.parse(localStorage.getItem(CLE) || "null");
    if (!v?.jeton || !(v.jusqua > Date.now())) return null;
    return v.jeton;
  } catch { return null; }
}

export function oublierSeance() {
  try { localStorage.removeItem(CLE); } catch { /* rien à faire */ }
}
