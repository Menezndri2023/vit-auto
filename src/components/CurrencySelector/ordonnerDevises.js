// Ordre du sélecteur de devise : le dirham en tête (« le Maroc d'abord »),
// puis les devises les plus demandées, puis les autres par ordre alphabétique.
const EN_TETE = ["MAD", "EUR", "USD", "XOF"];

export function ordonnerDevises(liste) {
  const rang = (c) => { const i = EN_TETE.indexOf(c.code); return i === -1 ? EN_TETE.length : i; };
  return [...liste].sort((a, b) => rang(a) - rang(b) || a.code.localeCompare(b.code));
}
