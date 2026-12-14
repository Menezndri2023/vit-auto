// ── Statut d'identité RÉEL (14/12/2026) ────────────────────────────────────
//
// L'ancien formulaire posait identity.status = "pending" dès qu'un numéro de
// pièce était saisi, même sans aucune photo : le profil affichait « en
// attente » et l'admin voyait un dossier à valider alors que rien n'avait
// été joint (cas réel : un partenaire inscrit le 16/09, numéro seul).
//
// Une identité n'est « en attente » qu'avec le selfie ET au moins une face de
// la pièce. Sinon elle est « non fournie ». Les données ne sont pas
// modifiées : la correction se fait à la lecture.

export const identiteComplete = (identity) =>
  !!identity?.selfie && !!(identity?.frontImage || identity?.backImage);

// Filtre MongoDB équivalent, pour la file d'attente de l'admin.
export const FILTRE_IDENTITE_EN_ATTENTE = {
  "identity.status": "pending",
  "identity.selfie": { $nin: [null, ""] },
  $or: [{ "identity.frontImage": { $nin: [null, ""] } }, { "identity.backImage": { $nin: [null, ""] } }],
};

// `undefined` = champ non chargé (projection) : on ne rétrograde jamais sur
// une information absente, seulement sur des photos réellement vides.
export function statutIdentite(identity) {
  const statut = identity?.status || "not_submitted";
  if (statut !== "pending") return statut;
  const charge = identity && identity.selfie !== undefined && (identity.frontImage !== undefined || identity.backImage !== undefined);
  if (!charge) return statut;
  return identiteComplete(identity) ? "pending" : "not_submitted";
}
