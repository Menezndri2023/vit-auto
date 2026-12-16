// Origine d'une inscription (2026-12-16) : d'où vient un nouveau partenaire ?
//
// La page /partenaires ajoute `from=partenaires` à ses liens d'inscription et
// y recopie les paramètres `utm_*` de l'adresse par laquelle le visiteur est
// arrivé (campagne, publication, e-mail). Register.jsx relit ces paramètres et
// les envoie une seule fois avec la création du compte ; le serveur les range
// sur le compte, et le tableau de Direction compte les inscriptions par origine.
//
// Rien n'est conservé dans le navigateur : ni cookie, ni stockage local. Un
// visiteur qui quitte le parcours d'inscription perd simplement l'origine.

export const PARAMS_ORIGINE = ["from", "utm_source", "utm_medium", "utm_campaign"];

/** Valeur courte, en minuscules, limitée à [a-z0-9._-] ; vide → null. */
export function nettoyerValeurOrigine(v) {
  const s = String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return s || null;
}

/**
 * Lien d'inscription qui porte l'origine : `base` (ex. « /register?role=partenaire »),
 * `from` (la page qui envoie), et les `utm_*` présents dans `search`.
 */
export function lienAvecOrigine(base, from, search = "") {
  const [chemin, requete = ""] = base.split("?");
  const params = new URLSearchParams(requete);
  const f = nettoyerValeurOrigine(from);
  if (f) params.set("from", f);
  const entrants = new URLSearchParams(search);
  for (const cle of PARAMS_ORIGINE.slice(1)) {
    const v = nettoyerValeurOrigine(entrants.get(cle));
    if (v) params.set(cle, v);
  }
  const qs = params.toString();
  return qs ? `${chemin}?${qs}` : chemin;
}

/** Origine lue dans l'adresse de la page d'inscription, ou undefined si aucune. */
export function lireOrigine(searchParams) {
  const origine = {};
  for (const cle of PARAMS_ORIGINE) {
    const v = nettoyerValeurOrigine(searchParams.get(cle));
    if (v) origine[cle] = v;
  }
  return Object.keys(origine).length ? origine : undefined;
}
