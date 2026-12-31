// Locale du navigateur pour la langue du site (dates, nombres, noms de pays).
// Le chinois du site est le chinois simplifié.
export const localeDe = (lang) => (lang === "zh" ? "zh-Hans" : lang === "fr" || !lang ? "fr-FR" : lang);

/** Date dans la langue du visiteur ; « — » si absente. */
export const dateLangue = (d, lang, opts = { day: "numeric", month: "short", year: "numeric" }) =>
  (d ? new Date(d).toLocaleDateString(localeDe(lang), opts) : "—");

/** Nom de pays dans la langue du visiteur (navigateur) ; nom français en repli. */
export function nomPaysLangue(code, lang, nomFr) {
  if (!code) return nomFr || "—";
  if (lang === "fr" || !lang) return nomFr || code;
  try { return new Intl.DisplayNames([localeDe(lang)], { type: "region" }).of(code) || nomFr || code; } catch { return nomFr || code; }
}

/** Libellé traduit par sa clé ; texte français (ou du serveur) si la clé est inconnue. */
export const libelleOu = (t, cle, repli) => { const x = t(cle); return x === cle ? repli : x; };

// Nom d'une devise dans la langue de la page (Intl) ; en français, le nom
// d'origine (« Dirham marocain ») est gardé tel quel.
export function nomDeviseLangue(code, lang, nomFr) {
  if (lang === "fr" || !lang) return nomFr;
  try { return new Intl.DisplayNames([localeDe(lang)], { type: "currency" }).of(code) || nomFr; } catch { return nomFr; }
}

// Pluriel à la française (singulier jusqu'à 1) : la clé `${cle}Un` porte le
// singulier, `cle` le pluriel ; sans variante singulière, la clé seule.
export function pluriel(t, cle, n, params = {}) {
  const p = { n, ...params };
  if (Number(n) > 1) return t(cle, p);
  const un = t(`${cle}Un`, p);
  return un === `${cle}Un` ? t(cle, p) : un;
}
