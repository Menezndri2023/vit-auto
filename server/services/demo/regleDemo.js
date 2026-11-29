// Annonces de démonstration (exploitant, 2026-11-29) : « les retirer dès
// qu'il y a de vraies annonces ». Règle appliquée à CHAQUE recherche
// publique : s'il existe au moins une annonce réelle pour ces critères (pays,
// service, filtres), les démonstrations sont exclues ; sinon, seules elles
// s'affichent, avec leur badge. Une vraie annonce publiée retire donc les
// démonstrations à l'instant, sans tâche ni suppression.
export const SANS_DEMO = { demo: { $ne: true } };

export async function appliquerRegleDemo(Model, filter) {
  const reel = await Model.exists({ ...filter, ...SANS_DEMO });
  return { ...filter, demo: reel ? { $ne: true } : true };
}
