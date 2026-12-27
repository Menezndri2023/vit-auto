// Pièces qu'un partenaire peut avoir à fournir, avec leur libellé et la page
// où les déposer. Source unique (services/validationPartenaire.js les exige,
// utils/publishingGate.js les cite dans un refus de publication, les relances
// les listent). Sans dépendance : importable partout sans cycle.
//
// Lot C (21/12/2026) : le registre se dépose sur place dans « Mon dossier »
// (/vendor/dossier). Le représentant d'une entreprise passe par la
// vérification d'identité (/kyc, pièce + selfie) depuis le 23/12/2026 : une
// photo de pièce déposée au dossier ne prouvait pas qui tient le compte.
export const DOCUMENTS_PARTENAIRE = {
  contact:               { libelle: "Adresse e-mail ou numéro de téléphone confirmé", lien: "/profile" },
  permis:                { libelle: "Permis de conduire", lien: "/vendor?type=chauffeur" },
  cv:                    { libelle: "CV", lien: "/vendor?type=chauffeur" },
  identite:              { libelle: "Pièce d'identité et selfie (vérification d'identité)", lien: "/kyc" },
  registre:              { libelle: "Registre de commerce (RCCM, patente ou équivalent)", lien: "/vendor/dossier" },
  identite_representant: { libelle: "Pièce d'identité et selfie du représentant légal (vérification d'identité)", lien: "/kyc" },
};

// ── CV d'un chauffeur : exigé seulement s'il est proposé au mois ou à
// l'embauche (exploitant, 24/12/2026). Une course, un transfert ou une
// journée n'en ont pas besoin ; un employeur qui engage un chauffeur pour des
// mois, si. Source unique : création et modification de fiche, contrôle
// automatique, dossier du partenaire, demande d'embauche.
export function cvRequis(fiche) {
  return !!(fiche?.proposeEmploi || Number(fiche?.tarifMois) > 0 || fiche?.miseADisposition?.active);
}

// ── Libellés selon l'entité (exploitant, 24/12/2026) ──────────────────────
// Une société de transport lisait « Permis de conduire » et « CV » comme des
// pièces demandées à son gérant (retour d'une société de Rabat, 24/12) : ce
// sont celles de ses chauffeurs, jointes à leur fiche. Le gérant, lui, ne
// fait vérifier que son identité, une fois.
const ENTITES_SOCIETE = new Set(["entreprise", "concessionnaire"]); // « professionnel » = indépendant, il conduit lui-même
const LIBELLES_SOCIETE = {
  permis:                "Permis de conduire de vos chauffeurs (joint à la fiche de chaque chauffeur)",
  cv:                    "CV des chauffeurs proposés au mois ou à l'embauche (joint à leur fiche)",
  identite_representant: "Identité du gérant ou représentant légal (pièce + selfie, une seule fois)",
};
const LIBELLES_PARTICULIER = {
  cv: "CV (si vous vous proposez au mois ou à l'embauche)",
};

export function estSociete(user) {
  return ENTITES_SOCIETE.has(user?.entityType || user?.sellerType || "");
}

/** Pièce avec le libellé adapté à l'entité du partenaire. */
export function pieceDocument(code, user = null) {
  const base = DOCUMENTS_PARTENAIRE[code];
  if (!base) return null;
  const societe = estSociete(user);
  const propre = societe ? LIBELLES_SOCIETE[code] : LIBELLES_PARTICULIER[code];
  // `variante` : quel libellé a été retenu, pour que le site le traduise
  // (doc.<code>[.<variante>]) ; le texte français reste la référence.
  return { code, ...base, libelle: propre || base.libelle, ...(propre ? { variante: societe ? "societe" : "particulier" } : {}) };
}
