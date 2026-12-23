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
// La règle :
//  • un particulier publie dès que son identité est vérifiée (KYC) ;
//  • un professionnel/une entreprise doit être certifié ;
//  • l'offre Founding Partner ne dispense de rien (2026-12-15) : elle est
//    commerciale et temporaire, la vérification reste obligatoire pour tous ;
//  • une autorisation provisoire, à durée limitée, peut ouvrir la publication
//    à un professionnel non encore certifié — sans lui donner de badge, et
//    jamais sans l'identité vérifiée de la personne responsable (23/12/2026).

// L'autorisation provisoire ne couvre QUE la certification d'entité, jamais le
// KYC d'identité d'un particulier. Les deux ne pèsent pas le même risque :
// l'un atteste d'une entreprise, l'autre de la personne physique responsable.
//
// `until: null` = aucune échéance : l'autorisation court jusqu'à ce qu'on la
// retire explicitement. C'est une décision de l'exploitant, pas un oubli — le
// champ `granted` porte l'octroi, `until` seulement sa fin éventuelle.
export function autorisationProvisoireActive(user, now = new Date()) {
  const a = user?.provisionalPublishing;
  if (!a?.granted) return false;
  if (!a.until) return true;
  return new Date(a.until).getTime() > now.getTime();
}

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
export function refusDePublication(user, action = "publier une annonce", now = new Date()) {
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

  // Badge et autorisation provisoire ne couvrent QUE l'entité, jamais
  // l'identité de la personne responsable (exploitant, 23/12/2026) : trois
  // entreprises publiaient de nouvelles annonces grâce à une autorisation
  // « sans fin » sans que l'identité de leur représentant ait jamais été
  // vérifiée. Leurs annonces déjà en ligne restent publiées (aucun retrait
  // automatique) ; seule la publication d'une NOUVELLE offre attend.
  if (identiteVerifiee) {
    if (user.certificationBadge && user.certificationBadge !== "none") return null;
    if (autorisationProvisoireActive(user, now)) return null;
  } else if (!manquants.some((m) => m.code === "identite" || m.code === "identite_representant")) {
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
