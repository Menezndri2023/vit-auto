// Référentiel unique des statuts — miroir de server/utils/referentielStatuts.js
// (exploitant, 23/12/2026). Pour les écrans d'administration, qui reçoivent
// le compte brut : la distinction la plus haute, ou aucune.
//
// L'ancien badge bronze/argent/or/vérifié (certificationBadge) n'est plus lu.
export function badgeReferentiel(u) {
  if (!u || u.role && u.role !== "partenaire") return "none";
  if (u.validationPartenaire?.statut !== "valide") return "none";
  if (u.isFounder) return "fondateur";
  if (u.validationPartenaire?.entrepriseVerifiee === true) return "entreprise_verifiee";
  return "verifie";
}

export const STATUT_REFERENTIEL_CFG = {
  fondateur:           { label: "Fondateur",           color: "#d97706", bg: "#fef3c7" },
  entreprise_verifiee: { label: "Entreprise vérifiée", color: "#1e3a6e", bg: "#eef1f8" },
  verifie:             { label: "Vérifié",             color: "#16a34a", bg: "#dcfce7" },
};

export const statutReferentielCfg = (u) => STATUT_REFERENTIEL_CFG[badgeReferentiel(u)] || null;
