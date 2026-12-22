// Parcours de publication en étapes (22/12/2026).

/**
 * Étape à afficher en premier parmi des erreurs : la plus petite étape qui
 * porte une erreur, sinon null. `pageDe` donne l'étape d'une clé d'erreur.
 */
export const premiereEtapeEnErreur = (erreurs, pageDe) => {
  const pages = Object.keys(erreurs).map((k) => pageDe[k] || 1);
  return pages.length ? Math.min(...pages) : null;
};
