// Miroir front de server/utils/ficheLeasing.js (2026-12-13) : lignes
// « Bon à savoir » d'une offre de leasing ou de crédit, mêmes libellés que le
// serveur ; montants formatés par l'appelant, dans la devise de l'annonce.
export const MENTION_RESERVE = "Sous réserve d'acceptation du dossier par l'organisme financeur.";

export function resumeOffreFinancement(o, produit, montant = (x) => String(x)) {
  if (!o) return [];
  const l = [];
  if (o.organisme) l.push(`Organisme financeur : ${o.organisme}`);
  if (o.fraisDossier === 0) l.push("Sans frais de dossier");
  else if (o.fraisDossier > 0) l.push(`Frais de dossier : ${montant(o.fraisDossier)}`);
  if (produit === "leasing") {
    if (o.optionAchat != null) l.push(`Option d'achat en fin de contrat : ${montant(o.optionAchat)}`);
    if (o.kmAnnuel) l.push(`Kilométrage inclus : ${o.kmAnnuel.toLocaleString("fr-FR")} km par an${o.prixKmSup != null ? ` (km supplémentaire : ${montant(o.prixKmSup)})` : ""}`);
  }
  if (l.length) l.push(MENTION_RESERVE);
  return l;
}

export const ANCIENNETES = [
  ["moins_1_an", "Moins d'un an"],
  ["1_3_ans", "De 1 à 3 ans"],
  ["plus_3_ans", "Plus de 3 ans"],
];
