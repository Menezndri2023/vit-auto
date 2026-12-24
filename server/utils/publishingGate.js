import { DOCUMENTS_PARTENAIRE } from "../constants/documentsPartenaire.js";

// ══════════════════════════════════════════════════════════════════════════════
// DROIT DE PUBLIER — garde unique
// ══════════════════════════════════════════════════════════════════════════════
// La même règle était recopiée à CINQ endroits : création de véhicule, de
// chauffeur, d'activité de loisir, import de flotte, publication de showroom.
// Cinq copies d'une règle de sécurité, c'est quatre qui suivent une évolution
// et une qui ne la suit pas — et la cinquième est un trou qu'aucun test
// existant ne montre, puisque chaque contrôleur teste le sien.
//
// La règle (référentiel unique, utils/referentielStatuts.js — 23/12/2026) :
//  • un particulier publie dès que son identité est vérifiée (KYC) ;
//  • un professionnel/une entreprise publie quand il est PARTENAIRE VÉRIFIÉ :
//    les pièces de son métier et de son entité sont réunies, identité de la
//    personne responsable comprise ;
//  • l'offre Founding Partner ne dispense de rien (2026-12-15) ;
//  • l'ancien badge bronze/argent/or/vérifié et l'autorisation provisoire ne
//    dispensent plus de rien non plus : un badge « or » sans identité, une
//    autorisation « sans fin » sans aucune pièce, c'est ce que l'exploitant a
//    demandé de retirer. Les annonces déjà en ligne restent publiées (aucun
//    retrait automatique) ; seule une NOUVELLE offre attend.

// « avant de publier » mais « avant d'importer » : l'élision devant voyelle.
// Les cinq messages d'origine étaient écrits à la main et l'avaient chacun ;
// une phrase composée mécaniquement la perd, et « avant de importer » se
// remarque immédiatement dans un message d'erreur montré à un partenaire.
// Identité vérifiée — UNE règle pour tout le site (exploitant, 23/12/2026) :
// le KYC validé (kycStatus) OU la pièce d'identité validée (identity.status).
// Deux comptes avaient l'un sans l'autre, et la fiche chauffeur ne lisait que
// le second quand les annonces lisaient le premier.
export const identiteVerifieeDe = (user) => user?.kycStatus === "VERIFIE" || user?.identity?.status === "verified";

const avantDe = (action) => (/^[aeiouyâàéèêëîïôöûü]/i.test(action) ? `avant d'${action}` : `avant de ${action}`);

// Renvoie `null` quand la publication est permise, sinon le refus prêt à être
// renvoyé tel quel : `{ code, message }`. `action` complète la phrase
// « … avant de <action>. » — c'est la seule chose qui variait entre les cinq
// copies.
export function refusDePublication(user, action = "publier une annonce") {
  if (!user || user.role !== "partenaire") return null;
  // Partenaire validé : les pièces exigées pour SON métier et SON entité sont
  // réunies (services/validationPartenaire.js) — rien d'autre à demander.
  if (user.validationPartenaire?.statut === "valide") return null;

  const identiteVerifiee = identiteVerifieeDe(user);
  if (user.sellerType === "particulier") {
    if (!identiteVerifiee) {
      return {
        code: "KYC_REQUIRED",
        message: `Complétez votre vérification d'identité (pièce d'identité + selfie) ${avantDe(action)}.`,
      };
    }
    return null;
  }

  // Lot C (21/12/2026) : le refus dit exactement ce qui manque et où le
  // déposer (pièces calculées par services/validationPartenaire.js), au lieu
  // d'un renvoi générique vers une « vérification partenaire ».
  const manquants = (user.validationPartenaire?.manquants || [])
    .filter((c) => DOCUMENTS_PARTENAIRE[c])
    .map((c) => ({ code: c, ...DOCUMENTS_PARTENAIRE[c] }));

  // L'identité de la personne responsable figure toujours dans la liste
  // quand elle n'est pas vérifiée, même si le calcul des pièces date d'avant.
  if (!identiteVerifiee && !manquants.some((m) => m.code === "identite" || m.code === "identite_representant")) {
    const entite = user.entityType || user.sellerType;
    const code = ["entreprise", "concessionnaire"].includes(entite) ? "identite_representant" : "identite";
    manquants.unshift({ code, ...DOCUMENTS_PARTENAIRE[code] });
  }
  return {
    code: "CERTIFICATION_REQUIRED",
    message: manquants.length
      ? `Pour ${action}, il vous reste à fournir : ${manquants.map((m) => m.libelle).join(", ")}.`
      : `Complétez votre vérification partenaire ${avantDe(action)}.`,
    manquants,
  };
}
