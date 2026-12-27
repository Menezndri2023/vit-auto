import { libelleOu } from "./localeLangue";

// Libellés envoyés par le serveur pour l'espace partenaire, traduits par leur
// code (src/i18n/espacePartenaire.js). Le texte français du serveur reste
// affiché quand le code est inconnu : une pièce ajoutée côté serveur n'apparaît
// jamais vide.

/** Pièce demandée : { code, libelle, variante? } (server/constants/documentsPartenaire.js). */
export const libellePiece = (t, piece) => {
  if (!piece) return "";
  const cle = `doc.${piece.code}${piece.variante ? `.${piece.variante}` : ""}`;
  return libelleOu(t, cle, piece.libelle || piece.code || "");
};

/** Critère d'activation manquant : { code, libelle } (server/services/activationPartenaire.js). */
export const libelleCritere = (t, critere) => libelleOu(t, `ba.c.${critere?.code}`, String(critere?.libelle || "").toLowerCase());

/** Métier du partenaire (clé de SECTEUR_LABELS). */
export const libelleMetier = (t, code, repli) => libelleOu(t, `met.${code}`, repli || code);
