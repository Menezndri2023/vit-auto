// Lignes « Bon à savoir » rendues traduisibles (2026-12-27).
//
// Chaque ligne garde son texte français (champ `fr`, renvoyé tel quel dans
// `bonASavoir` comme avant : application mobile installée, e-mails, tests),
// et porte en plus un code `c`, ses valeurs `v` et d'éventuels compléments
// `plus` (« , puis 5 DH / km », « (franchise 3 000 DH) »…). Le site traduit
// `bas.<c>` dans la langue du visiteur et retombe sur `fr` si le code lui est
// inconnu. Les textes saisis par le partenaire (remarques, point de
// rendez-vous, VIN, documents) passent tels quels dans `v`.

/** Une ligne : code, valeurs, texte français complet, compléments éventuels. */
export function ligne(c, v, fr, plus) {
  const l = { c, fr };
  if (v && Object.keys(v).length) l.v = v;
  if (plus?.length) l.plus = plus;
  return l;
}

/** Complément d'une ligne (pas de texte français : il est déjà dans `fr`). */
export const complement = (c, v) => (v && Object.keys(v).length ? { c, v } : { c });

/** Textes français, dans l'ordre (ancien format `bonASavoir`). */
export const textes = (lignes) => lignes.map((l) => l.fr);

/** Codes et valeurs, même ordre que `textes` (format `bonASavoirDetail`). */
export const details = (lignes) => lignes.map(({ c, v, plus }) => ({ c, ...(v ? { v } : {}), ...(plus ? { plus } : {}) }));
