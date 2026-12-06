// Anciens index uniques de la collection des avis (2026-12-06).
//
// Deux index hérités d'anciennes versions du schéma, sans filtre :
// - booking_1_reviewer_1 : un seul avis par réservation et par auteur. Il
//   empêchait un client de noter à la fois le véhicule et l'agence d'une même
//   réservation, et, pour les avis hors site (sans réservation), de noter plus
//   d'un loueur sur tout le site ;
// - booking_1_reviewer_1_targetType_1 : remplacé par l'index partiel
//   « un_avis_par_commande_et_cible » (voir models/Review.js).
// Aucun des deux n'est déclaré dans le schéma : Mongoose ne les retire jamais
// seul.
export const ANCIENS_INDEX_AVIS = ["booking_1_reviewer_1", "booking_1_reviewer_1_targetType_1"];

export async function retirerAnciensIndexAvis(Review) {
  const presents = (await Review.collection.indexes().catch(() => [])).map((i) => i.name);
  const retires = [];
  for (const nom of ANCIENS_INDEX_AVIS) {
    if (presents.includes(nom)) {
      await Review.collection.dropIndex(nom);
      retires.push(nom);
    }
  }
  await Review.createIndexes();
  return retires;
}
