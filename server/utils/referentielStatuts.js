import { identiteVerifieeDe } from "./publishingGate.js";

// ══════════════════════════════════════════════════════════════════════════════
// RÉFÉRENTIEL UNIQUE DES STATUTS (exploitant, 23/12/2026 — « STRUCTURONS »)
// ══════════════════════════════════════════════════════════════════════════════
// Quatre systèmes disaient chacun « vérifié » à leur façon : le badge
// bronze/argent/or/vérifié (User.certificationBadge), la certification en huit
// niveaux (PartnerCertification), le niveau de confiance (PartnerVerification.
// trustLevel) et l'autorisation provisoire de publier. Un partenaire pouvait
// être « or » sans identité vérifiée, « vérifié » sans aucune pièce de son
// métier. Il n'en reste qu'un, lu partout :
//
//  • compte vérifié      — l'identité de la personne (pièce + selfie) est
//                          validée : `identiteVerifieeDe` ;
//  • partenaire vérifié  — les pièces exigées pour SON métier et SON entité
//                          sont réunies (services/validationPartenaire.js) ;
//  • entreprise vérifiée — badge facultatif : registre de commerce contrôlé ;
//  • fondateur           — badge commercial de l'offre Founding Partner ; il
//                          ne dispense d'aucune vérification.
//
// Les anciens champs restent en base (aucune donnée supprimée) ; plus rien ne
// les lit pour décider ni pour afficher.

// Champs à sélectionner pour calculer le référentiel d'un compte.
export const CHAMPS_REFERENTIEL = "role kycStatus identity.status validationPartenaire.statut validationPartenaire.entrepriseVerifiee isFounder";

export function statutPartenaire(user) {
  const partenaire = user?.role === "partenaire";
  return {
    compteVerifie:      identiteVerifieeDe(user),
    partenaireVerifie:  partenaire && user?.validationPartenaire?.statut === "valide",
    entrepriseVerifiee: partenaire && user?.validationPartenaire?.entrepriseVerifiee === true,
    fondateur:          partenaire && !!user?.isFounder,
  };
}

// Distinction la plus haute d'un partenaire, pour le classement de la vitrine
// et son sous-titre. Aucune distinction sans partenaire vérifié : un badge
// commercial ou un registre ne remplacent pas les pièces du métier.
export function badgeReferentiel(user) {
  const s = statutPartenaire(user);
  if (!s.partenaireVerifie) return "none";
  if (s.fondateur) return "fondateur";
  if (s.entrepriseVerifiee) return "entreprise_verifiee";
  return "verifie";
}

export const LIBELLE_BADGE = {
  fondateur:           "Partenaire Fondateur",
  entreprise_verifiee: "Entreprise vérifiée",
  verifie:             "Partenaire vérifié",
};
